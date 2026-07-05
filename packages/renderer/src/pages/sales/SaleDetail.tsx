import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Eye, FileDown, Printer, Trash2, Plus, RotateCcw, Receipt, Truck, MessageCircle, BellRing, Lock, Clock3, FileCheck2 } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, parseAmount, todayISO, isInterState } from '@tradebook/shared'
import Badge, { statusVariant } from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Spinner from '@/components/ui/Spinner'
import PdfPreviewModal from '@/components/ui/PdfPreviewModal'
import { generateInvoicePdf, generateChallanPdf, generateThermalPdf, type ThermalReceiptData } from '@/utils/pdfExport'
import { printPdfDataUri } from '@/utils/printPdf'
import { useLicense, hasFeature } from '@/hooks/useLicense'

const paymentSchema = z.object({
  amount:    z.string().min(1, 'Required'),
  method:    z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']),
  paidAt:    z.string().min(1, 'Required'),
  reference: z.string().default(''),
  notes:     z.string().default(''),
})
type PaymentForm = z.infer<typeof paymentSchema>

export default function SaleDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate  = useNavigate()
  const addToast  = useUIStore((s) => s.addToast)
  const invoiceId = parseInt(id ?? '0', 10)
  const utils     = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  const [showPay, setShowPay] = useState(false)
  const [showCancel, setShowCancel] = useState(false)
  const [showChallanModal, setShowChallanModal] = useState(false)
  const [challanEditMode, setChallanEditMode]   = useState(false)
  const [challanForm, setChallanForm] = useState({ challanDate: todayISO(), vehicleNo: '', driverName: '', deliveryAddress: '', notes: '' })
  const [previewUri, setPreviewUri]   = useState<string | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [showEInvoice, setShowEInvoice] = useState(false)
  const [eInvoiceForm, setEInvoiceForm] = useState({ irn: '', ackNo: '', ewayBillNo: '' })

  const { data: invoice, isLoading } = trpc.saleInvoices.byId.useQuery(
    { id: invoiceId }, { enabled: invoiceId > 0 },
  )
  const { data: pmts = [] } = trpc.payments.listBySale.useQuery(
    { invoiceId }, { enabled: invoiceId > 0 },
  )
  const { data: customers } = trpc.customers.list.useQuery({ page: 1, perPage: 200, search: '', sortBy: 'name', sortDir: 'asc' })
  const { data: settings  } = trpc.settings.get.useQuery()
  const { data: existingChallan } = trpc.deliveryChallans.byInvoiceId.useQuery({ invoiceId }, { enabled: invoiceId > 0 })
  const { data: timeline = [] } = trpc.auditLogs.saleTimeline.useQuery({ invoiceId }, { enabled: invoiceId > 0 })

  const invoiceBusinessInfo = () => ({
    name:               settings?.businessName    ?? '',
    address:            settings?.businessAddress  ?? '',
    phone:              settings?.businessPhone    ?? '',
    email:              settings?.businessEmail    ?? '',
    taxId:              settings?.businessTaxId    ?? '',
    udyamNumber:        (settings as Record<string, unknown>)?.udyamNumber as string | undefined || undefined,
    currencySymbol:     settings?.currencySymbol   ?? '₹',
    invoiceTerms:       settings?.invoiceTerms     ?? '',
    logo:               (settings as { businessLogoBase64?: string })?.businessLogoBase64 ?? undefined,
    bankName:           (settings as Record<string, unknown>)?.bankName          as string | undefined || undefined,
    bankAccountNumber:  (settings as Record<string, unknown>)?.bankAccountNumber as string | undefined || undefined,
    bankIfscCode:       (settings as Record<string, unknown>)?.bankIfscCode      as string | undefined || undefined,
    bankBranch:         (settings as Record<string, unknown>)?.bankBranch        as string | undefined || undefined,
    upiId:              (settings as Record<string, unknown>)?.upiId             as string | undefined || undefined,
    invoiceFooter:      (settings as Record<string, unknown>)?.invoiceFooter     as string | undefined || 'Thank you for your business!',
    invoiceTemplate:    (settings as Record<string, unknown>)?.invoiceTemplate   as string | undefined || 'classic',
    invoiceAccentColor: (settings as Record<string, unknown>)?.invoiceAccentColor as string | undefined || undefined,
    invoiceFont:        (settings as Record<string, unknown>)?.invoiceFont        as 'helvetica' | 'courier' | 'times' | undefined || 'helvetica',
    invoiceLayout:      (settings as Record<string, unknown>)?.invoiceLayout      as string | undefined || undefined,
  })

  const invoicePdfData = (inv: NonNullable<typeof invoice>, customer?: { name?: string | null; companyName?: string | null; address?: string | null; phone?: string | null; taxId?: string | null; panNumber?: string | null }) => ({
    type:           'sale' as const,
    invoiceNo:      inv.invoiceNo,
    invoiceDate:    fmtDate(inv.invoiceDate),
    dueDate:        inv.dueDate ? fmtDate(inv.dueDate) : undefined,
    partyName:      customer?.name ?? undefined,
    partyCompanyName: (customer as Record<string, unknown>)?.companyName as string || undefined,
    partyAddress:   customer?.address ?? undefined,
    partyPhone:     customer?.phone ?? undefined,
    partyTaxId:     customer?.taxId ?? undefined,
    partyPan:       (customer as Record<string, unknown>)?.panNumber as string ?? undefined,
    paymentMethod:  inv.paymentMethod,
    subtotal:       inv.subtotal,
    discountAmount: inv.discountAmount,
    taxAmount:      inv.taxAmount,
    total:          inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount,
    amountPaid:     inv.amountPaid,
    status:         Math.max(0, inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount - inv.amountPaid) <= 0 ? 'paid' as const : inv.amountPaid > 0 ? 'partial' as const : 'unpaid' as const,
    notes:          inv.notes ?? undefined,
    currency:       (inv as Record<string, unknown>).currency as string | undefined ?? 'INR',
    exchangeRate:   (inv as Record<string, unknown>).exchangeRate as number | undefined ?? 1,
    // IGST when the customer's GSTIN state differs from ours
    interState:     isInterState(settings?.businessTaxId, customer?.taxId),
    irn:            (inv as Record<string, unknown>).irn        as string | undefined || undefined,
    ackNo:          (inv as Record<string, unknown>).ackNo      as string | undefined || undefined,
    ewayBillNo:     (inv as Record<string, unknown>).ewayBillNo as string | undefined || undefined,
    items:          inv.items.map((item) => ({
      productName:     item.productName,
      sku:             item.sku,
      unit:            item.unit,
      quantity:        item.quantity,
      unitPrice:       item.sellingPrice,
      discountPercent: (item as Record<string, unknown>).discountPercent as number ?? 0,
      discountAmount:  item.discountAmount,
      taxRate:         ((item as Record<string, unknown>).taxRate as number ?? 0) / 100,  // basis points → percent
      taxAmount:       item.taxAmount,
      lineTotal:       item.lineTotal,
      hsnCode:         (item as Record<string, unknown>).hsnCode as string ?? '',
      serialNumbers:   (item as Record<string, unknown>).serialNumbers as string ?? '',
    })),
  })

  const createChallanMut = trpc.deliveryChallans.create.useMutation({
    onSuccess: () => { utils.deliveryChallans.byInvoiceId.invalidate({ invoiceId }); setShowChallanModal(false); addToast({ type: 'success', title: 'Delivery challan created' }) },
    onError:   (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const updateChallanMut = trpc.deliveryChallans.update.useMutation({
    onSuccess: () => { utils.deliveryChallans.byInvoiceId.invalidate({ invoiceId }); setShowChallanModal(false); addToast({ type: 'success', title: 'Challan updated' }) },
    onError:   (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const handleDownloadPdf = (size: 'a4' | 'a5' = 'a4') => {
    if (!invoice) return
    const customer = customers?.rows.find((c) => c.id === invoice.customerId)
    generateInvoicePdf(invoicePdfData(invoice, customer), invoiceBusinessInfo(), size)
  }

  // jsPDF 80mm thermal — goes through the same pipeline as A4/A5 (no DOM print)
  const handleThermalPrint = async () => {
    if (!invoice) return
    const thermalData: ThermalReceiptData = {
      businessName:    settings?.businessName ?? 'Business',
      businessAddress: settings?.businessAddress ?? undefined,
      businessPhone:   settings?.businessPhone ?? undefined,
      businessTaxId:   settings?.businessTaxId ?? undefined,
      udyamNumber:     (settings as Record<string, unknown>)?.udyamNumber as string | undefined || undefined,
      receiptTitle:    'TAX INVOICE',
      invoiceNo:       invoice.invoiceNo,
      invoiceDate:     fmtDate(invoice.invoiceDate),
      customerName:    customer?.name ?? undefined,
      paymentMethod:   invoice.paymentMethod ?? undefined,
      items:           invoice.items.map((i) => ({
        name:      i.productName,
        qty:       i.quantity,
        unit:      i.unit,
        unitPrice: i.sellingPrice,
        lineTotal: i.lineTotal,
      })),
      discountAmount:  invoice.discountAmount,
      taxAmount:       invoice.taxAmount,
      grandTotal:      derivedTotal,
      amountPaid:      invoice.amountPaid,
      balance:         balance > 0 ? balance : undefined,
      currencySymbol:  currSym,
      terms:           settings?.invoiceTerms ?? undefined,
      interState:      isInterState(settings?.businessTaxId, customer?.taxId),
    }
    const dataUri = generateThermalPdf(thermalData, 'datauristring') as string
    const printer = localStorage.getItem('thermalPrinter') ?? undefined
    const result  = await printPdfDataUri(dataUri, printer)
    if (!result.success) addToast({ type: 'error', title: 'Print failed', message: result.error })
  }

  // Print the same PDF that Download/Preview produce — one layout, no drift
  const handleInvoicePrint = async (size: 'a4' | 'a5' = 'a4') => {
    if (!invoice) return
    const customer = customers?.rows.find((c) => c.id === invoice.customerId)
    const dataUri = generateInvoicePdf(invoicePdfData(invoice, customer), invoiceBusinessInfo(), size, 'print') as string
    const printer = localStorage.getItem('invoicePrinter') ?? undefined
    const result  = await printPdfDataUri(dataUri, printer || undefined)
    if (!result.success) addToast({ type: 'error', title: 'Print failed', message: result.error })
  }

  const handlePreview = (size: 'a4' | 'a5' = 'a4') => {
    if (!invoice) return
    const customer = customers?.rows.find((c) => c.id === invoice.customerId)
    setPreviewUri(generateInvoicePdf(invoicePdfData(invoice, customer), invoiceBusinessInfo(), size, 'datauristring') as string)
    setPreviewOpen(true)
  }

  const eInvoiceMut = trpc.saleInvoices.setEInvoice.useMutation({
    onSuccess: () => {
      utils.saleInvoices.byId.invalidate({ id: invoiceId })
      setShowEInvoice(false)
      addToast({ type: 'success', title: 'E-invoice details saved' })
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const handleShareWhatsApp = async (inv: NonNullable<typeof invoice>, cust: { phone?: string | null; name?: string | null; address?: string | null; taxId?: string | null } | undefined) => {
    const phone   = cust?.phone ?? ''
    const bal = Math.max(0, inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount - inv.amountPaid)
    const currSym = settings?.currencySymbol ?? '₹'
    const status  = bal <= 0 ? 'fully paid' : inv.amountPaid > 0 ? `partial (balance ${currSym} ${(bal / 100).toFixed(2)})` : 'unpaid'
    const biz     = settings?.businessName ? `\n${settings.businessName}` : ''
    const total   = (inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount) / 100
    const msg     = `Dear ${cust?.name ?? 'Customer'},\n\nYour invoice *${inv.invoiceNo}* dated ${fmtDate(inv.invoiceDate)} for *${currSym} ${total.toFixed(2)}* is *${status}*.\n\nThank you for your business!${biz}`
    const s = settings as Record<string, unknown> | undefined
    const mode = s?.whatsappMode as string | undefined
    const phoneNumberId = s?.whatsappPhoneNumberId as string | undefined || ''
    const accessToken = s?.whatsappAccessToken as string | undefined || ''
    if (mode === 'cloud_api' && phoneNumberId && accessToken && window.api?.sendWhatsAppDocument) {
      const pdfBase64 = generateInvoicePdf(invoicePdfData(inv, cust), invoiceBusinessInfo(), 'a4', 'datauristring') as string
      const result = await window.api.sendWhatsAppDocument({
        phoneNumberId,
        accessToken,
        to: phone,
        filename: `${inv.invoiceNo}.pdf`,
        caption: msg,
        pdfBase64,
      })
      if (result.ok) {
        addToast({ type: 'success', title: 'WhatsApp sent', message: `Invoice PDF sent to ${phone}` })
        return
      }
      addToast({ type: 'error', title: 'WhatsApp API failed', message: result.error ?? 'Opening manual WhatsApp instead.' })
    }
    await window.api?.shareWhatsApp(phone, msg)
  }

  const handleSendSmsReminder = async (inv: NonNullable<typeof invoice>, cust: { phone?: string | null; name?: string | null } | undefined) => {
    if (!window.api?.sendSms) {
      addToast({ type: 'error', title: 'SMS not available', message: 'SMS is only available in the desktop app.' })
      return
    }
    const smsApiKey  = (settings as Record<string, unknown>)?.smsApiKey  as string | undefined || ''
    const smsSenderId = (settings as Record<string, unknown>)?.smsSenderId as string | undefined || 'TRDBOK'
    const tpl        = (settings as Record<string, unknown>)?.smsTemplate  as string | undefined || 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}.'
    if (!smsApiKey) {
      addToast({ type: 'error', title: 'SMS not configured', message: 'Add your Fast2SMS API key in Settings → SMS Gateway.' })
      return
    }
    const phone    = cust?.phone ?? ''
    const bal      = Math.max(0, inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount - inv.amountPaid)
    const currSym  = settings?.currencySymbol ?? '₹'
    const totalPaisa = inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount
    const status   = bal <= 0 ? 'paid' : inv.amountPaid > 0 ? 'partially paid' : 'unpaid'
    const msg      = tpl
      .replace(/\{\{name\}\}/g,    cust?.name ?? 'Customer')
      .replace(/\{\{invoice\}\}/g, inv.invoiceNo)
      .replace(/\{\{amount\}\}/g,  `${currSym} ${(totalPaisa / 100).toFixed(2)}`)
      .replace(/\{\{status\}\}/g,  status)
      .replace(/\{\{balance\}\}/g, `${currSym} ${(bal / 100).toFixed(2)}`)
    const result = await window.api.sendSms({ apiKey: smsApiKey, senderId: smsSenderId, phone, message: msg })
    if (result.ok) {
      addToast({ type: 'success', title: 'SMS sent', message: `Reminder sent to ${phone}` })
    } else {
      addToast({ type: 'error', title: 'SMS failed', message: result.error ?? 'Unknown error' })
    }
  }

  const cancelMut = trpc.saleInvoices.delete.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Invoice cancelled' })
      utils.saleInvoices.list.invalidate()
      navigate('/sales')
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const paymentMut = trpc.payments.create.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Payment recorded' })
      utils.saleInvoices.byId.invalidate({ id: invoiceId })
      utils.saleInvoices.list.invalidate()
      utils.payments.listBySale.invalidate({ invoiceId })
      setShowPay(false)
      form.reset()
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const form = useForm<PaymentForm>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { method: 'cash', paidAt: todayISO() },
  })

  const onSubmitPayment = (d: PaymentForm) => {
    paymentMut.mutate({
      referenceType: 'sale',
      referenceId:   invoiceId,
      amount:        parseAmount(d.amount),
      method:        d.method,
      paidAt:        d.paidAt,
      reference:     d.reference,
      notes:         d.notes,
    })
  }

  if (isLoading) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!invoice) return <div className="p-6 text-slate-400">Invoice not found.</div>

  // Re-derive total from line items so old invoices (created before the discount-calculation fix)
  // show the correct post-discount amount instead of the formerly-stored pre-discount value.
  const derivedTotal   = invoice.items.reduce((s, i) => s + i.lineTotal, 0) - invoice.discountAmount
  const balance        = Math.max(0, derivedTotal - invoice.amountPaid)
  const currSym        = settings?.currencySymbol ?? '₹'
  const customer       = customers?.rows.find((c) => c.id === invoice.customerId)

  return (
    <div className="page">
      <div id="screen-invoice" className="space-y-3">
      {/* ── Invoice info bar ─────────────────────────────────────────── */}
      <div className="card flex items-center gap-3 px-4 py-3">
        <button onClick={() => navigate('/sales')} className="icon-btn shrink-0"><ArrowLeft size={18} /></button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>{invoice.invoiceNo}</h2>
            <Badge label={invoice.status} variant={statusVariant(invoice.status)} />
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {fmtDate(invoice.invoiceDate)}
            {customer && <span className="text-slate-500"> · {customer.name}</span>}
          </p>
        </div>
        <div className="hidden items-center divide-x shrink-0 md:flex" style={{ borderColor: 'var(--border-subtle)' }}>
          {[
            { label: 'Total',   value: formatCurrency(derivedTotal, currSym),       color: 'text-white' },
            { label: 'Paid',    value: formatCurrency(invoice.amountPaid, currSym), color: 'text-emerald-400' },
            { label: 'Balance', value: formatCurrency(balance, currSym),            color: balance > 0 ? 'text-amber-400' : 'text-slate-500' },
          ].map((s) => (
            <div key={s.label} className="px-4 text-right">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide">{s.label}</p>
              <p className={`text-sm font-bold tabular-nums ${s.color}`}>{s.value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Action toolbar ───────────────────────────────────────────── */}
      <div className="filter-bar">
        {/* PDF group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">PDF</span>
        {hasFeature(licensePay, 'data-export') ? (
          <button onClick={() => handleDownloadPdf('a4')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors">
            <FileDown size={13} /> A4
          </button>
        ) : (
          <button disabled className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-800/50 rounded-lg cursor-not-allowed" title="Requires premium">
            <Lock size={13} /> A4
          </button>
        )}
        {hasFeature(licensePay, 'data-export') ? (
          <button onClick={() => handleDownloadPdf('a5')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors">
            <FileDown size={13} /> A5
          </button>
        ) : (
          <button disabled className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-800/50 rounded-lg cursor-not-allowed" title="Requires premium">
            <Lock size={13} /> A5
          </button>
        )}
        <button onClick={() => handlePreview('a4')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-600 hover:bg-slate-500 rounded-lg transition-colors" title="Preview the exact PDF before printing or sharing">
          <Eye size={13} /> Preview
        </button>
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Print group — prints the generated PDF (same as preview/download) */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Print</span>
        <button onClick={() => handleInvoicePrint('a4')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors">
          <Printer size={13} /> A4
        </button>
        <button onClick={() => handleInvoicePrint('a5')} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors">
          <Printer size={13} /> A5
        </button>
        <button onClick={handleThermalPrint} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-teal-600 hover:bg-teal-500 rounded-lg transition-colors">
          <Receipt size={13} /> Thermal
        </button>
        {hasFeature(licensePay, 'gst-filing') && (
          <button
            onClick={() => {
              setEInvoiceForm({
                irn:        (invoice as unknown as Record<string, unknown>).irn        as string ?? '',
                ackNo:      (invoice as unknown as Record<string, unknown>).ackNo      as string ?? '',
                ewayBillNo: (invoice as unknown as Record<string, unknown>).ewayBillNo as string ?? '',
              })
              setShowEInvoice(true)
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-cyan-700 hover:bg-cyan-600 rounded-lg transition-colors"
            title="Record IRN / Ack No / E-way bill from the GST portal"
          >
            <FileCheck2 size={13} /> E-Invoice
          </button>
        )}
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Communication group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Send</span>
        {hasFeature(licensePay, 'whatsapp') ? (
          <button onClick={() => handleShareWhatsApp(invoice, customer)} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-green-600 hover:bg-green-500 rounded-lg transition-colors" title="Share via WhatsApp">
            <MessageCircle size={13} /> WhatsApp
          </button>
        ) : (
          <button disabled className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 bg-slate-800/50 rounded-lg border border-slate-700/50 cursor-not-allowed" title="Requires premium">
            <MessageCircle size={13} /> WhatsApp
          </button>
        )}
        {hasFeature(licensePay, 'sms') ? (
          <button onClick={() => handleSendSmsReminder(invoice, customer)} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors" title="Send SMS reminder">
            <BellRing size={13} /> SMS
          </button>
        ) : (
          <button disabled className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-500 bg-slate-800/50 rounded-lg border border-slate-700/50 cursor-not-allowed" title="Requires premium">
            <BellRing size={13} /> SMS
          </button>
        )}
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Delivery group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Delivery</span>
        {existingChallan ? (
          <>
            <button
              onClick={() => {
                setChallanForm({
                  challanDate:     existingChallan.challanDate,
                  vehicleNo:       existingChallan.vehicleNo ?? '',
                  driverName:      existingChallan.driverName ?? '',
                  deliveryAddress: existingChallan.deliveryAddress ?? '',
                  notes:           existingChallan.notes ?? '',
                })
                setChallanEditMode(true)
                setShowChallanModal(true)
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-600 hover:bg-slate-500 rounded-lg transition-colors"
            >
              <Truck size={13} /> Edit Challan
            </button>
            <button
              onClick={() => {
                const biz = { name: settings?.businessName ?? '', address: settings?.businessAddress ?? '', phone: settings?.businessPhone ?? '' }
                generateChallanPdf(
                  { challanNo: existingChallan.challanNo, challanDate: existingChallan.challanDate, vehicleNo: existingChallan.vehicleNo, driverName: existingChallan.driverName, deliveryAddress: existingChallan.deliveryAddress, invoiceNo: invoice.invoiceNo, notes: existingChallan.notes },
                  (existingChallan.items ?? []).map((i) => ({ productName: i.productName, sku: i.sku, unit: i.unit, quantity: i.quantity })),
                  biz,
                )
              }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-600 hover:bg-slate-500 rounded-lg transition-colors"
            >
              <Truck size={13} /> Print Challan
            </button>
          </>
        ) : (
          invoice.status !== 'cancelled' && (
            <button
              onClick={() => { setChallanEditMode(false); setChallanForm({ challanDate: todayISO(), vehicleNo: '', driverName: '', deliveryAddress: '', notes: '' }); setShowChallanModal(true) }}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-600 hover:bg-slate-500 rounded-lg transition-colors"
            >
              <Truck size={13} /> Create Challan
            </button>
          )
        )}
        {/* Primary actions pushed to the right */}
        {invoice.status !== 'cancelled' && invoice.status !== 'returned' && (
          <>
            <div className="w-px h-5 bg-slate-700 mx-1.5" />
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setShowPay(true)} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
                <Plus size={13} /> Record Payment
              </button>
              <button onClick={() => navigate(`/sales/${invoiceId}/return`)} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors">
                <RotateCcw size={13} /> Return
              </button>
              <button onClick={() => setShowCancel(true)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-900/20 transition-colors">
                <Trash2 size={14} />
              </button>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left: invoice detail */}
        <div className="lg:col-span-2 space-y-4">

          {/* Line items */}
          <div className="table-wrap overflow-x-auto">
            <table className="data-table min-w-[720px]">
              <thead>
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Qty</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Price</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Discount</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
                </tr>
              </thead>
              <tbody>
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <p className="text-white">{item.productName}</p>
                      <p className="text-xs text-slate-500">{item.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{item.quantity} {item.unit}</td>
                    <td className="px-4 py-3 text-right text-slate-300 tabular-nums">{formatCurrency(item.sellingPrice, '₹')}</td>
                    <td className="px-4 py-3 text-right text-slate-400 tabular-nums">{item.discountAmount > 0 ? formatCurrency(item.discountAmount, '₹') : '—'}</td>
                    <td className="px-4 py-3 text-right font-medium text-white tabular-nums">{formatCurrency(item.lineTotal, '₹')}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot style={{ backgroundColor: 'var(--bg-elevated)', borderTop: '1px solid var(--border-color)' }}>
                {invoice.discountAmount > 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-2 text-right text-slate-400 text-xs">Discount</td>
                    <td className="px-4 py-2 text-right text-rose-400 tabular-nums">−{formatCurrency(invoice.discountAmount, '₹')}</td>
                  </tr>
                )}
                {invoice.taxAmount > 0 && (
                  <>
                    <tr>
                      <td colSpan={4} className="px-4 py-2 text-right text-slate-400 text-xs">CGST</td>
                      <td className="px-4 py-2 text-right text-slate-300 tabular-nums">{formatCurrency(Math.floor(invoice.taxAmount / 2), '₹')}</td>
                    </tr>
                    <tr>
                      <td colSpan={4} className="px-4 py-2 text-right text-slate-400 text-xs">SGST</td>
                      <td className="px-4 py-2 text-right text-slate-300 tabular-nums">{formatCurrency(invoice.taxAmount - Math.floor(invoice.taxAmount / 2), '₹')}</td>
                    </tr>
                  </>
                )}
                <tr>
                  <td colSpan={4} className="px-4 py-3 text-right font-semibold text-slate-300">Grand Total</td>
                  <td className="px-4 py-3 text-right font-bold text-white tabular-nums">{formatCurrency(derivedTotal, '₹')}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {invoice.notes && (
            <div className="card card-pad">
              <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Notes</p>
              <p className="text-sm text-slate-300">{invoice.notes}</p>
            </div>
          )}
        </div>

        {/* Right: payment history + customer info */}
        <div className="space-y-4">
          {/* Customer card */}
          {customer && (
            <div className="card card-pad">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-2">Customer</p>
              <p className="text-sm font-semibold text-white">{customer.name}</p>
              {customer.phone && <p className="text-xs text-slate-400 mt-0.5">{customer.phone}</p>}
              {customer.address && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{customer.address}</p>}
            </div>
          )}
          {/* Activity timeline */}
          <div className="card card-pad">
            <div className="flex items-center gap-2 mb-4">
              <Clock3 size={15} className="text-indigo-400" />
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Activity Timeline</h3>
            </div>
            {timeline.length === 0 ? (
              <p className="text-slate-500 text-xs py-2">No timeline activity yet.</p>
            ) : (
              <div className="space-y-3">
                {timeline.slice(0, 8).map((item) => (
                  <div key={item.id} className="flex gap-3">
                    <span className={`mt-1 h-2 w-2 rounded-full shrink-0 ${item.type === 'payment' ? 'bg-emerald-400' : item.type === 'return' ? 'bg-amber-400' : 'bg-slate-400'}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm text-slate-200 truncate">{item.title}</p>
                        {item.amount !== undefined && <span className="text-xs tabular-nums text-slate-400 shrink-0">{formatCurrency(item.amount, currSym)}</span>}
                      </div>
                      <p className="text-xs text-slate-500">{fmtDate(item.createdAt)}{item.user ? ` · ${item.user}` : ''}{item.description ? ` · ${item.description}` : ''}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {/* Payment history */}
          <div className="card overflow-hidden">
            <div className="card-header">
              <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Payment History</h3>
              {invoice.status !== 'cancelled' && invoice.status !== 'returned' && (
                <button onClick={() => setShowPay(true)} className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">+ Add</button>
              )}
            </div>
            {pmts.length === 0 ? (
              <p className="text-slate-500 text-xs px-4 py-4">No payments recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-800">
                {pmts.map((p) => (
                  <div key={p.id} className="px-4 py-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white tabular-nums">{formatCurrency(p.amount, currSym)}</span>
                      <Badge label={p.method.replace('_', ' ')} variant="blue" />
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{fmtDate(p.paidAt)}{p.reference ? ` · ${p.reference}` : ''}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal open={showPay} onClose={() => setShowPay(false)} title="Record Payment" size="sm">
        <form onSubmit={form.handleSubmit(onSubmitPayment)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Amount *</label>
            <input {...form.register('amount')} placeholder="0.00" className="input w-full" />
            {form.formState.errors.amount && <p className="text-red-400 text-xs mt-1">{form.formState.errors.amount.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Method</label>
            <select {...form.register('method')} className="input w-full">
              <option value="cash">Cash</option>
              <option value="card">Card</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cheque">Cheque</option>
              <option value="credit_note">Credit Note</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Date *</label>
            <input {...form.register('paidAt')} type="date" className="input w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Reference</label>
            <input {...form.register('reference')} placeholder="Cheque no, transaction ID…" className="input w-full" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowPay(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">Cancel</button>
            <button type="submit" disabled={paymentMut.isPending} className="px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors disabled:opacity-50">
              {paymentMut.isPending ? 'Saving…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={showCancel}
        onCancel={() => setShowCancel(false)}
        onConfirm={() => cancelMut.mutate({ id: invoiceId })}
        title="Cancel Invoice"
        message={`Cancel invoice ${invoice.invoiceNo}? This cannot be undone.`}
        confirmLabel="Cancel Invoice"
        loading={cancelMut.isPending}
      />

      {/* Challan Modal */}
      <Modal open={showChallanModal} onClose={() => setShowChallanModal(false)} title={challanEditMode ? 'Edit Delivery Challan' : 'Create Delivery Challan'}>
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Challan Date *</label>
              <input type="date" value={challanForm.challanDate} onChange={(e) => setChallanForm((f) => ({ ...f, challanDate: e.target.value }))} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Vehicle No.</label>
              <input type="text" value={challanForm.vehicleNo} onChange={(e) => setChallanForm((f) => ({ ...f, vehicleNo: e.target.value }))} className="input w-full" placeholder="e.g. ABC-1234" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Driver Name</label>
              <input type="text" value={challanForm.driverName} onChange={(e) => setChallanForm((f) => ({ ...f, driverName: e.target.value }))} className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Delivery Address</label>
              <input type="text" value={challanForm.deliveryAddress} onChange={(e) => setChallanForm((f) => ({ ...f, deliveryAddress: e.target.value }))} className="input w-full" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
            <textarea value={challanForm.notes} onChange={(e) => setChallanForm((f) => ({ ...f, notes: e.target.value }))} rows={2} className="input w-full text-sm" />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowChallanModal(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800">Cancel</button>
            <button
              onClick={() => {
                if (challanEditMode && existingChallan) {
                  updateChallanMut.mutate({ id: existingChallan.id, ...challanForm })
                } else {
                  createChallanMut.mutate({ invoiceId, ...challanForm })
                }
              }}
              disabled={createChallanMut.isPending || updateChallanMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg disabled:opacity-50"
            >
              {(createChallanMut.isPending || updateChallanMut.isPending) && <Spinner size={14} />}
              {challanEditMode ? 'Save Changes' : 'Create Challan'}
            </button>
          </div>
        </div>
      </Modal>
      </div>{/* end #screen-invoice */}

      {/* PDF preview — the exact document that will print or download */}
      <PdfPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Invoice ${invoice.invoiceNo}`}
        dataUri={previewUri}
        filename={`${invoice.invoiceNo}.pdf`}
        printerName={localStorage.getItem('invoicePrinter') ?? undefined}
        allowDownload={hasFeature(licensePay, 'data-export')}
      />

      {/* E-invoice details (IRN / Ack / E-way bill from the GST portal) */}
      <Modal open={showEInvoice} onClose={() => setShowEInvoice(false)} title="E-Invoice Details" size="sm">
        <div className="space-y-4">
          {/* Quick import: paste raw IRP API JSON response */}
          <div className="rounded-lg border border-slate-700 p-3 space-y-2 bg-slate-900/60">
            <p className="text-xs font-semibold text-slate-300">Import from IRP API Response</p>
            <p className="text-xs text-slate-500">Paste the JSON returned by your GST software / IRP API to auto-fill the fields below.</p>
            <textarea
              rows={3}
              className="input w-full font-mono text-xs resize-none"
              placeholder={'{\n  "Data": { "Irn": "...", "AckNo": "...", "EwbNo": "..." }\n}'}
              onChange={(e) => {
                const raw = e.target.value.trim()
                if (!raw) return
                try {
                  const json   = JSON.parse(raw)
                  const flat   = json.data ?? json.Data ?? json
                  const irn    = String(flat.Irn ?? flat.irn ?? flat.IRN ?? '')
                  const ackNo  = String(flat.AckNo ?? flat.ackNo ?? flat.AckNum ?? flat.Ackno ?? '')
                  const ewb    = String(flat.EwbNo ?? flat.ewbNo ?? flat.EwayBillNo ?? flat.ewayBillNo ?? '')
                  setEInvoiceForm({ irn, ackNo, ewayBillNo: ewb })
                  addToast({ type: 'success', title: 'IRP data imported', message: irn ? `IRN: ${irn.slice(0, 20)}…` : 'Fields populated from JSON' })
                } catch {
                  addToast({ type: 'error', title: 'Invalid JSON', message: 'Please paste a valid IRP API response.' })
                }
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">IRN (Invoice Reference Number)</label>
            <input value={eInvoiceForm.irn} onChange={(e) => setEInvoiceForm((f) => ({ ...f, irn: e.target.value }))}
              className="input w-full font-mono text-xs" placeholder="64-character IRN from the IRP" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Acknowledgement No.</label>
            <input value={eInvoiceForm.ackNo} onChange={(e) => setEInvoiceForm((f) => ({ ...f, ackNo: e.target.value }))}
              className="input w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">E-Way Bill No.</label>
            <input value={eInvoiceForm.ewayBillNo} onChange={(e) => setEInvoiceForm((f) => ({ ...f, ewayBillNo: e.target.value }))}
              className="input w-full" />
          </div>
          <p className="text-xs text-slate-500">These references print on the invoice PDF once saved.</p>
          <div className="flex justify-end gap-3">
            <button onClick={() => setShowEInvoice(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800">Cancel</button>
            <button onClick={() => eInvoiceMut.mutate({ id: invoiceId, ...eInvoiceForm })} disabled={eInvoiceMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg disabled:opacity-50">
              {eInvoiceMut.isPending && <Spinner size={14} />} Save
            </button>
          </div>
        </div>
      </Modal>

      {/* Thermal receipt is now generated as an 80mm jsPDF document —
          see handleThermalPrint above. DOM receipt removed. */}
    </div>
  )
}
