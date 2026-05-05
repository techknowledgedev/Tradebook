import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, FileDown, Printer, Trash2, Plus, RotateCcw, Receipt, Truck, MessageCircle, BellRing, Lock, Clock3 } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, parseAmount, todayISO } from '@tradebook/shared'
import Badge, { statusVariant } from '@/components/ui/Badge'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Spinner from '@/components/ui/Spinner'
import { generateInvoicePdf, generateChallanPdf } from '@/utils/pdfExport'
import { useLicense, hasFeature } from '@/hooks/useLicense'

// ── Amount-in-words (Indian number system) ────────────────────────────────────
const _ones: string[] = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
               'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
               'Seventeen', 'Eighteen', 'Nineteen']
const _tens: string[] = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
function _nw(n: number): string {
  if (n === 0) return ''
  if (n < 20) return _ones[n] ?? ''
  if (n < 100) return (_tens[Math.floor(n / 10)] ?? '') + (n % 10 ? ' ' + (_ones[n % 10] ?? '') : '')
  if (n < 1000) return (_ones[Math.floor(n / 100)] ?? '') + ' Hundred' + (n % 100 ? ' ' + _nw(n % 100) : '')
  if (n < 100000) return _nw(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + _nw(n % 1000) : '')
  if (n < 10000000) return _nw(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 ? ' ' + _nw(n % 100000) : '')
  return _nw(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 ? ' ' + _nw(n % 10000000) : '')
}
function amountInWords(paisa: number): string {
  if (paisa === 0) return 'Zero Rupees Only'
  const rs = Math.floor(paisa / 100)
  const ps = paisa % 100
  let w = _nw(rs) + ' Rupees'
  if (ps > 0) w += ' and ' + _nw(ps) + ' Paise'
  return w + ' Only'
}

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
    invoiceTemplate:    (settings as Record<string, unknown>)?.invoiceTemplate   as 'classic' | 'modern' | 'minimal' | undefined || 'classic',
    invoiceAccentColor: (settings as Record<string, unknown>)?.invoiceAccentColor as string | undefined || undefined,
    invoiceFont:        (settings as Record<string, unknown>)?.invoiceFont        as 'helvetica' | 'courier' | 'times' | undefined || 'helvetica',
  })

  const invoicePdfData = (inv: NonNullable<typeof invoice>, customer?: { name?: string | null; address?: string | null; phone?: string | null; taxId?: string | null }) => ({
    type:           'sale' as const,
    invoiceNo:      inv.invoiceNo,
    invoiceDate:    fmtDate(inv.invoiceDate),
    dueDate:        inv.dueDate ? fmtDate(inv.dueDate) : undefined,
    partyName:      customer?.name ?? undefined,
    partyAddress:   customer?.address ?? undefined,
    partyPhone:     customer?.phone ?? undefined,
    partyTaxId:     customer?.taxId ?? undefined,
    paymentMethod:  inv.paymentMethod,
    subtotal:       inv.subtotal,
    discountAmount: inv.discountAmount,
    taxAmount:      inv.taxAmount,
    total:          inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount,
    amountPaid:     inv.amountPaid,
    status:         Math.max(0, inv.items.reduce((s, i) => s + i.lineTotal, 0) - inv.discountAmount - inv.amountPaid) <= 0 ? 'paid' as const : inv.amountPaid > 0 ? 'partial' as const : 'confirmed' as const,
    notes:          inv.notes ?? undefined,
    currency:       (inv as Record<string, unknown>).currency as string | undefined ?? 'INR',
    exchangeRate:   (inv as Record<string, unknown>).exchangeRate as number | undefined ?? 1,
    items:          inv.items.map((item) => ({
      productName:    item.productName,
      sku:            item.sku,
      unit:           item.unit,
      quantity:       item.quantity,
      unitPrice:      item.sellingPrice,
      discountAmount: item.discountAmount,
      taxAmount:      item.taxAmount,
      lineTotal:      item.lineTotal,
      hsnCode:        (item as Record<string, unknown>).hsnCode as string ?? '',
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

  const handleThermalPrint = () => {
    const printer = localStorage.getItem('thermalPrinter') ?? undefined
    document.body.classList.add('thermal-mode')
    if (window.api?.printThermal) {
      window.api.printThermal(printer || undefined).then((r) => {
        if (!r.success) addToast({ type: 'error', title: 'Print failed', message: r.error })
        document.body.classList.remove('thermal-mode')
      })
    } else {
      window.addEventListener('afterprint', () => document.body.classList.remove('thermal-mode'), { once: true })
      window.print()
    }
  }

  const handleInvoicePrint = () => {
    const printer = localStorage.getItem('invoicePrinter') ?? undefined
    if (window.api?.printInvoice) {
      window.api.printInvoice(printer || undefined).then((r) => {
        if (!r.success) addToast({ type: 'error', title: 'Print failed', message: r.error })
      })
    } else {
      window.print()
    }
  }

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
  const bizLogo        = (settings as { businessLogoBase64?: string })?.businessLogoBase64
  const customer       = customers?.rows.find((c) => c.id === invoice.customerId)
  const payStatus      = balance <= 0 ? 'paid' : invoice.amountPaid > 0 ? 'partial' : 'pending'

  return (
    <div className="space-y-4">
      <div id="screen-invoice" className="space-y-3">
      {/* ── Invoice info bar ─────────────────────────────────────────── */}
      <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
        <button onClick={() => navigate('/sales')} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 shrink-0 transition-colors"><ArrowLeft size={18} /></button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-white">{invoice.invoiceNo}</h2>
            <Badge label={invoice.status} variant={statusVariant(invoice.status)} />
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            {fmtDate(invoice.invoiceDate)}
            {customer && <span className="text-slate-500"> · {customer.name}</span>}
          </p>
        </div>
        <div className="flex items-center divide-x divide-slate-800 shrink-0">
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
      <div className="flex items-center gap-1 flex-wrap bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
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
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Print group */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Print</span>
        <button onClick={handleInvoicePrint} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors">
          <Printer size={13} /> Invoice
        </button>
        <button onClick={handleThermalPrint} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-teal-600 hover:bg-teal-500 rounded-lg transition-colors">
          <Receipt size={13} /> Thermal
        </button>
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
          <div className="rounded-xl border border-slate-800 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 border-b border-slate-800">
                <tr>
                  <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Qty</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Price</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Discount</th>
                  <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {invoice.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-900/50">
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
              <tfoot className="bg-slate-900 border-t border-slate-800">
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
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-xs text-slate-400 uppercase tracking-wide mb-1">Notes</p>
              <p className="text-sm text-slate-300">{invoice.notes}</p>
            </div>
          )}
        </div>

        {/* Right: payment history + customer info */}
        <div className="space-y-4">
          {/* Customer card */}
          {customer && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-2">Customer</p>
              <p className="text-sm font-semibold text-white">{customer.name}</p>
              {customer.phone && <p className="text-xs text-slate-400 mt-0.5">{customer.phone}</p>}
              {customer.address && <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{customer.address}</p>}
            </div>
          )}
          {/* Activity timeline */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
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
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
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

      {/* ═══════════════════════════════════════════════════════════════════
          PRINT ONLY — GST Tax Invoice (matches standard format)
          ═══════════════════════════════════════════════════════════════════ */}
      <div id="print-invoice">
        <div className="pi-page">

          {/* ── Company header ── */}
          <div className="pi-company-block">
            {bizLogo && (
              <div className="pi-company-logo-col">
                <img src={bizLogo} alt="" className="pi-company-logo" />
                {settings?.businessTaxId && <p className="pi-company-below-logo">GSTIN: {settings.businessTaxId}</p>}
                {(settings as Record<string, unknown>)?.udyamNumber ? (
                  <p className="pi-company-below-logo">Udyam: {String((settings as Record<string, unknown>).udyamNumber)}</p>
                ) : null}
              </div>
            )}
            <div className={bizLogo ? 'pi-company-text' : 'pi-company-text-full'}>
              <p className="pi-company-name">{settings?.businessName ?? 'Business'}</p>
              {settings?.businessAddress && <p className="pi-company-addr">{settings.businessAddress}</p>}
              {settings?.businessPhone && <p className="pi-company-contact">Tel: {settings.businessPhone}</p>}
              {settings?.businessEmail && <p className="pi-company-contact">{settings.businessEmail}</p>}
              {!bizLogo && settings?.businessTaxId && <p className="pi-company-tax">GSTIN: {settings.businessTaxId}</p>}
              {!bizLogo && (settings as Record<string, unknown>)?.udyamNumber ? (
                <p className="pi-company-tax">Udyam: {String((settings as Record<string, unknown>).udyamNumber)}</p>
              ) : null}
            </div>
          </div>

          {/* ── "Tax Invoice" title ── */}
          <div className="pi-title-row">Tax Invoice</div>

          {/* ── Invoice meta / Customer 2-col grid ── */}
          <div className="pi-meta-grid">
            <div className="pi-meta-left">
              <div className="pi-meta-row">
                <span className="pi-meta-label">Invoice No:</span>
                <span className="pi-meta-value">{invoice.invoiceNo}</span>
              </div>
              <div className="pi-meta-row">
                <span className="pi-meta-label">Invoice Date:</span>
                <span className="pi-meta-value">{fmtDate(invoice.invoiceDate)}</span>
              </div>
              {invoice.dueDate && (
                <div className="pi-meta-row">
                  <span className="pi-meta-label">Due Date:</span>
                  <span className="pi-meta-value">{fmtDate(invoice.dueDate)}</span>
                </div>
              )}
              <div className="pi-meta-row">
                <span className="pi-meta-label">Payment Mode:</span>
                <span className="pi-meta-value">{invoice.paymentMethod.replace(/_/g, ' ')}</span>
              </div>
              <div className="pi-meta-row">
                <span className="pi-meta-label">Status:</span>
                <span className="pi-meta-value">{payStatus.toUpperCase()}</span>
              </div>
            </div>
            <div className="pi-meta-right">
              <div className="pi-meta-row"><span className="pi-meta-label" style={{ fontWeight: 700 }}>To</span></div>
              {customer ? (
                <>
                  <div className="pi-meta-row">
                    <span className="pi-meta-label">Name:</span>
                    <span className="pi-meta-value">{customer.name}</span>
                  </div>
                  {customer.address && (
                    <div className="pi-meta-row">
                      <span className="pi-meta-label">Address:</span>
                      <span className="pi-meta-value">{customer.address}</span>
                    </div>
                  )}
                  {customer.phone && (
                    <div className="pi-meta-row">
                      <span className="pi-meta-label">Phone:</span>
                      <span className="pi-meta-value">{customer.phone}</span>
                    </div>
                  )}
                  {customer.taxId && (
                    <div className="pi-meta-row">
                      <span className="pi-meta-label">GSTIN:</span>
                      <span className="pi-meta-value">{customer.taxId}</span>
                    </div>
                  )}
                </>
              ) : (
                <div className="pi-meta-row"><span className="pi-meta-value">—</span></div>
              )}
            </div>
          </div>

          {/* ── Items table ── */}
          {(() => {
            const minRows = 8
            const emptyRows = Math.max(0, minRows - invoice.items.length)
            const cgst = Math.floor(invoice.taxAmount / 2)
            const sgst = invoice.taxAmount - cgst
            const taxableSubtotal = invoice.subtotal - invoice.discountAmount
            return (
              <table className="pi-items-table">
                <thead>
                  <tr>
                    <th style={{ width: '5%' }}>S.No</th>
                    <th style={{ width: '30%' }}>Product Description</th>
                    <th style={{ width: '10%' }}>HSN Code</th>
                    <th style={{ width: '8%' }} className="pi-center">Qty</th>
                    <th style={{ width: '12%' }} className="pi-right">Rate</th>
                    <th style={{ width: '13%' }} className="pi-right">Amount</th>
                    <th style={{ width: '10%' }} className="pi-right">Discount</th>
                    <th style={{ width: '12%' }} className="pi-right">Taxable Value</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.items.map((item, idx) => {
                    const taxable = item.sellingPrice * item.quantity - item.discountAmount
                    return (
                      <tr key={idx}>
                        <td className="pi-center">{idx + 1}</td>
                        <td>{item.productName}</td>
                        <td className="pi-center">{(item as Record<string, unknown>).hsnCode as string || ''}</td>
                        <td className="pi-center">{item.quantity}{item.unit ? ' ' + item.unit : ''}</td>
                        <td className="pi-right">{formatCurrency(item.sellingPrice, currSym)}</td>
                        <td className="pi-right">{formatCurrency(item.sellingPrice * item.quantity, currSym)}</td>
                        <td className="pi-right">{item.discountAmount > 0 ? formatCurrency(item.discountAmount, currSym) : '—'}</td>
                        <td className="pi-right">{formatCurrency(taxable, currSym)}</td>
                      </tr>
                    )
                  })}
                  {Array.from({ length: emptyRows }).map((_, i) => (
                    <tr key={`empty-${i}`} className="pi-empty">
                      <td>&nbsp;</td><td /><td /><td /><td /><td /><td /><td />
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={7} className="pi-right">Total</td>
                    <td className="pi-right">{formatCurrency(taxableSubtotal, currSym)}</td>
                  </tr>
                </tfoot>
              </table>
            )
          })()}

          {/* ── Summary strip ── */}
          {(() => {
            const cgst = Math.floor(invoice.taxAmount / 2)
            const sgst = invoice.taxAmount - cgst
            const taxableSubtotal = invoice.subtotal - invoice.discountAmount
            return (
              <div className="pi-summary-grid">
                <div className="pi-summary-left">
                  <div className="pi-summary-label">Total Invoice amount in words:</div>
                  <div style={{ fontStyle: 'italic', marginTop: '2pt', fontWeight: 600 }}>
                    {amountInWords(derivedTotal)}
                  </div>
                  {invoice.amountPaid > 0 && (
                    <div style={{ marginTop: '6pt', fontSize: '8pt' }}>
                      Amount Paid: <strong>{formatCurrency(invoice.amountPaid, currSym)}</strong>
                      {balance > 0 && <>&nbsp;&nbsp;Balance Due: <strong>{formatCurrency(balance, currSym)}</strong></>}
                    </div>
                  )}
                </div>
                <div className="pi-summary-right">
                  <div className="pi-tax-row">
                    <span>Total Amount before Tax</span>
                    <span>{formatCurrency(taxableSubtotal, currSym)}</span>
                  </div>
                  <div className="pi-tax-row">
                    <span>Add: CGST</span>
                    <span>{formatCurrency(cgst, currSym)}</span>
                  </div>
                  <div className="pi-tax-row">
                    <span>Add: SGST</span>
                    <span>{formatCurrency(sgst, currSym)}</span>
                  </div>
                  <div className="pi-grand-row">
                    <span>Grand Total</span>
                    <span>{formatCurrency(derivedTotal, currSym)}</span>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* ── Bank details + Signatory ── */}
          <div className="pi-bank-sig-grid">
            <div className="pi-bank-col">
              <div className="pi-bank-head">Bank Details</div>
              {(settings as Record<string, unknown>)?.bankAccountNumber ? (
                <div className="pi-bank-row"><span className="pi-bank-key">Bank A/C No.: </span>{String((settings as Record<string, unknown>).bankAccountNumber)}</div>
              ) : null}
              {(settings as Record<string, unknown>)?.bankName ? (
                <div className="pi-bank-row"><span className="pi-bank-key">Bank Name: </span>{String((settings as Record<string, unknown>).bankName)}</div>
              ) : null}
              {(settings as Record<string, unknown>)?.bankBranch ? (
                <div className="pi-bank-row"><span className="pi-bank-key">Branch Name: </span>{String((settings as Record<string, unknown>).bankBranch)}</div>
              ) : null}
              {(settings as Record<string, unknown>)?.bankIfscCode ? (
                <div className="pi-bank-row"><span className="pi-bank-key">Bank IFSC Code: </span>{String((settings as Record<string, unknown>).bankIfscCode)}</div>
              ) : null}
            </div>
            <div className="pi-sig-col">
              <div className="pi-sig-head">For {settings?.businessName ?? 'Company'}</div>
              <div className="pi-sig-body">
                Certified that the particulars given above<br />are true and correct
              </div>
              <div className="pi-sig-space" />
              <div style={{ fontSize: '8.5pt' }}>Authorised Signatory</div>
            </div>
          </div>

          {/* ── Terms & Notes ── */}
          {(settings?.invoiceTerms || invoice.notes) && (
            <div className="pi-terms-row">
              <span className="pi-terms-label">Terms &amp; Conditions: </span>
              {settings?.invoiceTerms}
              {invoice.notes && <>&nbsp;&nbsp;{invoice.notes}</>}
            </div>
          )}

          {/* ── Footer ── */}
          <div className="pi-footer-bar">Computer Generated Invoice</div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          THERMAL RECEIPT — narrow 80mm (shown only in thermal-mode print)
          ═══════════════════════════════════════════════════════════════════ */}
      <div id="thermal-receipt">
        {/* Business header */}
        <p className="th-biz-name">{settings?.businessName ?? 'Business'}</p>
        {settings?.businessAddress && <p className="th-biz-sub">{settings.businessAddress}</p>}
        {settings?.businessPhone && <p className="th-biz-sub">Tel: {settings.businessPhone}</p>}
        {settings?.businessTaxId && <p className="th-biz-sub">GSTIN: {settings.businessTaxId}</p>}
        {(settings as Record<string, unknown>)?.udyamNumber ? (
          <p className="th-biz-sub">Udyam: {String((settings as Record<string, unknown>).udyamNumber)}</p>
        ) : null}
        <hr className="th-divider" />

        {/* Title */}
        <p className="th-title">TAX INVOICE</p>
        <hr className="th-divider" />

        {/* Invoice meta */}
        <div className="th-meta-row"><span className="th-meta-key">Invoice #</span><span className="th-meta-val">{invoice.invoiceNo}</span></div>
        <div className="th-meta-row"><span className="th-meta-key">Date</span><span className="th-meta-val">{fmtDate(invoice.invoiceDate)}</span></div>
        {customer && <div className="th-meta-row"><span className="th-meta-key">Customer</span><span className="th-meta-val">{customer.name}</span></div>}
        {invoice.paymentMethod && <div className="th-meta-row"><span className="th-meta-key">Payment</span><span className="th-meta-val">{invoice.paymentMethod.replace(/_/g, ' ')}</span></div>}
        <hr className="th-divider" />

        {/* Items */}
        <table className="th-table">
          <thead>
            <tr>
              <th style={{ width: '45%' }}>Item</th>
              <th className="th-th-right" style={{ width: '15%' }}>Qty</th>
              <th className="th-th-right" style={{ width: '20%' }}>Rate</th>
              <th className="th-th-right" style={{ width: '20%' }}>Total</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, idx) => (
              <tr key={idx}>
                <td className="th-item-name">{item.productName}</td>
                <td className="th-td-right">{item.quantity}{item.unit ? ' ' + item.unit : ''}</td>
                <td className="th-td-right">{formatCurrency(item.sellingPrice, currSym)}</td>
                <td className="th-td-right">{formatCurrency(item.lineTotal, currSym)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="th-divider" />

        {/* Totals */}
        <div className="th-totals">
          {invoice.discountAmount > 0 && (
            <div className="th-total-row"><span>Discount</span><span className="th-total-val">- {formatCurrency(invoice.discountAmount, currSym)}</span></div>
          )}
          {invoice.taxAmount > 0 && (
            <>
              <div className="th-total-row"><span>CGST</span><span className="th-total-val">{formatCurrency(Math.floor(invoice.taxAmount / 2), currSym)}</span></div>
              <div className="th-total-row"><span>SGST</span><span className="th-total-val">{formatCurrency(invoice.taxAmount - Math.floor(invoice.taxAmount / 2), currSym)}</span></div>
            </>
          )}
          <div className="th-total-row th-grand"><span>GRAND TOTAL</span><span className="th-total-val">{formatCurrency(derivedTotal, currSym)}</span></div>
          <div className="th-total-row"><span>Amount Paid</span><span className="th-total-val">{formatCurrency(invoice.amountPaid, currSym)}</span></div>
          {balance > 0 && <div className="th-total-row"><span>Balance Due</span><span className="th-total-val">{formatCurrency(balance, currSym)}</span></div>}
        </div>
        <hr className="th-divider" />

        {/* Footer */}
        {settings?.invoiceTerms && <p className="th-footer">{settings.invoiceTerms}</p>}
        <p className="th-footer">Thank you for your business!</p>
        <p className="th-footer-sm">Powered by TradeBook</p>
      </div>
    </div>
  )
}
