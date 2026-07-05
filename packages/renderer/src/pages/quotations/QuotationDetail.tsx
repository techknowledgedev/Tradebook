import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, Eye, FileDown, Printer, Send, CheckCircle, XCircle, RefreshCw, Trash2, Pencil, Plus, MessageCircle, Lock } from 'lucide-react'
import { trpc }       from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, formatAmount, parseAmount, todayISO } from '@tradebook/shared'
import Badge         from '@/components/ui/Badge'
import Spinner       from '@/components/ui/Spinner'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Modal         from '@/components/ui/Modal'
import { generateQuotationPdf } from '@/utils/pdfExport'
import { printPdfDataUri } from '@/utils/printPdf'
import PdfPreviewModal from '@/components/ui/PdfPreviewModal'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import UpgradePrompt from '@/components/ui/UpgradePrompt'

// ── Status badge ──────────────────────────────────────────────────────────────
function qtVariant(s: string): 'green' | 'blue' | 'red' | 'gray' {
  if (s === 'accepted' || s === 'converted') return 'green'
  if (s === 'sent')     return 'blue'
  if (s === 'rejected') return 'red'
  return 'gray'
}

// ── Edit form schemas ─────────────────────────────────────────────────────────
const lineSchema = z.object({
  productId:       z.number().int().positive().optional(),
  productName:     z.string().min(1, 'Required'),
  sku:             z.string().default(''),
  unit:            z.string().default('pcs'),
  quantity:        z.string().min(1),
  salePrice:       z.string().min(1),
  discountPercent: z.string().default('0'),
  taxRate:         z.string().default('0'),
  serialNumbers:   z.string().default(''),
})
const qtSchema = z.object({
  customerId:    z.number().int().positive().optional(),
  quotationDate: z.string().min(1, 'Required'),
  validUntil:    z.string().optional(),
  discountType:  z.enum(['fixed', 'percent']).default('fixed'),
  discountValue: z.string().default('0'),
  notes:         z.string().max(1000).default(''),
  items:         z.array(lineSchema).min(1, 'Add at least one item'),
})
type QtForm = z.infer<typeof qtSchema>

// ── Line-item row (reused in edit form) ───────────────────────────────────────
function QtLineRow({ index, register, control, setValue, remove }: {
  index:    number
  register: ReturnType<typeof useForm<QtForm>>['register']
  control:  ReturnType<typeof useForm<QtForm>>['control']
  setValue: ReturnType<typeof useForm<QtForm>>['setValue']
  remove:   (i: number) => void
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen]     = useState(false)

  const { data: products } = trpc.products.list.useQuery(
    { page: 1, perPage: 20, search, sortBy: 'name', sortDir: 'asc' },
    { enabled: open || search.length > 0 },
  )

  const qty   = useWatch({ control, name: `items.${index}.quantity` })
  const price = useWatch({ control, name: `items.${index}.salePrice` })
  const disc  = useWatch({ control, name: `items.${index}.discountPercent` })
  const tax   = useWatch({ control, name: `items.${index}.taxRate` })

  const lineTotal = (() => {
    const q  = parseFloat(qty || '0')
    const p  = parseAmount(price || '0')
    const dp = parseFloat(disc  || '0')
    const t  = parseFloat(tax || '0') / 100
    const gross = q * p
    const sub = gross - Math.round(gross * dp / 100)
    return sub + sub * t
  })()

  return (
    <div className="border border-slate-700/60 rounded-lg p-3 bg-slate-800/20 space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex-1 relative min-w-0">
          <label className="block text-[10px] text-slate-500 mb-1">Product</label>
          <div className="relative">
            <input
              {...register(`items.${index}.productName`)}
              onChange={(e) => { setValue(`items.${index}.productName`, e.target.value); setSearch(e.target.value); setOpen(true) }}
              onFocus={() => setOpen(true)}
              className="input w-full text-sm"
              placeholder="Search product…"
              autoComplete="off"
            />
            {open && (products?.rows?.length ?? 0) > 0 && (
              <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-slate-900 border border-slate-700 rounded-lg shadow-xl max-h-48 overflow-y-auto">
                {products!.rows.map((p) => (
                  <button key={p.id} type="button"
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-800 flex justify-between items-center gap-2"
                    onClick={() => {
                      setValue(`items.${index}.productId`,   p.id)
                      setValue(`items.${index}.productName`, p.name)
                      setValue(`items.${index}.sku`,         p.sku)
                      setValue(`items.${index}.unit`,        p.unit)
                      setValue(`items.${index}.salePrice`,   formatAmount(p.sellingPrice ?? 0))
                      setOpen(false)
                    }}
                  >
                    <span className="text-white">{p.name}</span>
                    <span className="text-slate-400 text-xs shrink-0">{p.sku}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="w-20 shrink-0">
          <label className="block text-[10px] text-slate-500 mb-1">Qty</label>
          <input {...register(`items.${index}.quantity`)} type="number" min="0.01" step="0.01" className="input w-full text-sm text-right" />
        </div>
        <div className="w-20 shrink-0">
          <label className="block text-[10px] text-slate-500 mb-1">Unit</label>
          <input {...register(`items.${index}.unit`)} className="input w-full text-sm" />
        </div>
        <button type="button" onClick={() => remove(index)} className="mb-0.5 p-1.5 text-slate-500 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors self-end">
          <Trash2 size={14} />
        </button>
      </div>
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="block text-[10px] text-slate-500 mb-1">Unit Price (₹)</label>
          <input {...register(`items.${index}.salePrice`)} type="number" step="0.01" min="0" className="input w-full text-sm text-right" />
        </div>
        <div className="flex-1">
          <label className="block text-[10px] text-slate-500 mb-1">Disc %</label>
          <input {...register(`items.${index}.discountPercent`)} type="number" step="0.1" min="0" max="100" className="input w-full text-sm text-right" />
        </div>
        <div className="flex-1">
          <label className="block text-[10px] text-slate-500 mb-1">Tax Rate (%)</label>
          <input {...register(`items.${index}.taxRate`)} type="number" step="0.01" min="0" max="100" className="input w-full text-sm text-right" />
        </div>
        <div className="flex-1 text-right">
          <label className="block text-[10px] text-slate-500 mb-1">Line Total</label>
          <p className="text-sm font-semibold text-white py-2">{formatCurrency(lineTotal, '₹')}</p>
        </div>
      </div>
      <div>
        <label className="block text-[10px] text-slate-500 mb-1">Serial / IMEI Numbers (comma-separated)</label>
        <input {...register(`items.${index}.serialNumbers`)} className="input w-full text-xs" placeholder="e.g. SN001, SN002" />
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
function QuotationDetailInner() {
  const { id }   = useParams<{ id: string }>()
  const navigate = useNavigate()
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  const [deleteOpen,  setDeleteOpen]  = useState(false)
  const [convertOpen, setConvertOpen] = useState(false)
  const [editOpen,    setEditOpen]    = useState(false)
  const [invoiceDate, setInvoiceDate] = useState(todayISO())
  const [previewUri,  setPreviewUri]  = useState<string | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)

  const { data: quotation, isLoading } = trpc.quotations.byId.useQuery({ id: Number(id) })
  const { data: settings }  = trpc.settings.get.useQuery()
  const { data: customers } = trpc.customers.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })

  // ── Edit form ─────────────────────────────────────────────────────────────
  const { register, handleSubmit, control, reset, watch, setValue, formState: { errors } } = useForm<QtForm>({
    resolver: zodResolver(qtSchema),
    defaultValues: { quotationDate: todayISO(), items: [], discountType: 'fixed', discountValue: '0' },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const watchedItems        = useWatch({ control, name: 'items' })
  const watchedDiscType     = watch('discountType')
  const watchedDiscValue    = watch('discountValue')

  const editSubtotal = watchedItems.reduce((s, item) => {
    const q = parseFloat(item.quantity || '0'); const p = parseAmount(item.salePrice || '0'); const dp = parseFloat(item.discountPercent || '0')
    const gross = q * p; return s + gross - Math.round(gross * dp / 100)
  }, 0)
  const editTax = watchedItems.reduce((s, item) => {
    const q = parseFloat(item.quantity || '0'); const p = parseAmount(item.salePrice || '0'); const dp = parseFloat(item.discountPercent || '0')
    const gross = q * p; const sub = gross - Math.round(gross * dp / 100)
    return s + sub * (parseFloat(item.taxRate || '0') / 100)
  }, 0)
  const editDisc = watchedDiscType === 'percent'
    ? Math.round(editSubtotal * parseFloat(watchedDiscValue || '0') / 100)
    : parseAmount(watchedDiscValue || '0')
  const editTotal = editSubtotal - editDisc + editTax

  const openEdit = () => {
    if (!quotation) return
    reset({
      customerId:    quotation.customerId ?? undefined,
      quotationDate: quotation.quotationDate,
      validUntil:    quotation.validUntil ?? '',
      discountType:  (quotation.discountType as 'fixed' | 'percent') ?? 'fixed',
      discountValue: quotation.discountType === 'percent'
        ? (quotation.discountValue / 100).toString()
        : formatAmount(quotation.discountValue),
      notes: quotation.notes ?? '',
      items: quotation.items.map((item) => ({
        productId:       item.productId ?? undefined,
        productName:     item.productName,
        sku:             item.sku,
        unit:            item.unit,
        quantity:        String(item.quantity),
        salePrice:       formatAmount(item.sellingPrice),
        discountPercent: String((item as Record<string, unknown>).discountPercent as number ?? 0),
        taxRate:         (item.taxRate / 100).toString(),
        serialNumbers:   (item as Record<string, unknown>).serialNumbers as string ?? '',
      })),
    })
    setEditOpen(true)
  }

  const updateMut = trpc.quotations.update.useMutation({
    onSuccess: () => {
      utils.quotations.byId.invalidate({ id: Number(id) })
      utils.quotations.list.invalidate()
      setEditOpen(false)
      addToast({ type: 'success', title: 'Quotation updated' })
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const onEditSubmit = (data: QtForm) => {
    const items = data.items.map((item, i) => {
      const qty = parseFloat(item.quantity)
      const sellingPrice = parseAmount(item.salePrice)
      const dp = parseFloat(item.discountPercent || '0')
      const gross = qty * sellingPrice
      const discountAmount = Math.round(gross * dp / 100)
      return {
        productId:       item.productId,
        productName:     item.productName,
        sku:             item.sku || '',
        unit:            item.unit,
        quantity:        qty,
        sellingPrice,
        discountAmount,
        discountPercent: dp,
        taxRate:         Math.round(parseFloat(item.taxRate || '0') * 100),
        serialNumbers:   item.serialNumbers ?? '',
        sortOrder:       i,
      }
    })
    updateMut.mutate({
      id:            Number(id),
      customerId:    data.customerId,
      quotationDate: data.quotationDate,
      validUntil:    data.validUntil || undefined,
      discountType:  data.discountType,
      discountValue: data.discountType === 'percent'
        ? Math.round(parseFloat(data.discountValue) * 100)
        : parseAmount(data.discountValue),
      notes: data.notes,
      items,
    })
  }

  // ── Other mutations ───────────────────────────────────────────────────────
  const statusMut = trpc.quotations.updateStatus.useMutation({
    onSuccess: () => { utils.quotations.byId.invalidate({ id: Number(id) }); utils.quotations.list.invalidate() },
    onError:   (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.quotations.delete.useMutation({
    onSuccess: () => { navigate('/quotations'); addToast({ type: 'success', title: 'Quotation deleted' }) },
    onError:   (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const convertMut = trpc.quotations.convertToInvoice.useMutation({
    onSuccess: (result) => {
      utils.quotations.byId.invalidate({ id: Number(id) })
      addToast({ type: 'success', title: 'Invoice created', message: result.invoiceNo })
      navigate(`/sales/${result.invoiceId}`)
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  if (isLoading) return <div className="flex justify-center py-20"><Spinner /></div>
  if (!quotation) return <div className="text-slate-400 text-center py-20">Quotation not found</div>

  const isEditable = quotation.status === 'draft' || quotation.status === 'sent'
  const customer = customers?.rows.find((c) => c.id === quotation.customerId)

  const quotationBusinessInfo = () => ({
    name:               settings?.businessName    ?? 'My Business',
    address:            settings?.businessAddress ?? '',
    phone:              settings?.businessPhone   ?? '',
    email:              settings?.businessEmail   ?? '',
    taxId:              settings?.businessTaxId   ?? '',
    currencySymbol:     settings?.currencySymbol  ?? '₹',
    invoiceTerms:       settings?.invoiceTerms    ?? '',
    bankName:           (settings as Record<string, unknown>)?.bankName          as string ?? undefined,
    bankAccountNumber:  (settings as Record<string, unknown>)?.bankAccountNumber as string ?? undefined,
    bankIfscCode:       (settings as Record<string, unknown>)?.bankIfscCode      as string ?? undefined,
    bankBranch:         (settings as Record<string, unknown>)?.bankBranch        as string ?? undefined,
    invoiceFooter:      (settings as Record<string, unknown>)?.invoiceFooter  as string ?? 'Thank you for your business!',
    upiId:              (settings as Record<string, unknown>)?.upiId          as string ?? undefined,
    logo:               (settings as { businessLogoBase64?: string } | undefined)?.businessLogoBase64 ?? undefined,
    invoiceTemplate:    (settings as Record<string, unknown>)?.invoiceTemplate  as string | undefined ?? 'classic',
    invoiceAccentColor: (settings as Record<string, unknown>)?.invoiceAccentColor as string | undefined ?? undefined,
    invoiceFont:        (settings as Record<string, unknown>)?.invoiceFont        as 'helvetica' | 'courier' | 'times' | undefined ?? 'helvetica',
    invoiceLayout:      (settings as Record<string, unknown>)?.invoiceLayout      as string | undefined ?? undefined,
  })

  // Full PDF payload: quotation + buyer details + per-item tax % (stored in basis points)
  const quotationPdfData = () => ({
    ...quotation,
    quotationDate:   fmtDate(quotation.quotationDate),
    validUntil:      quotation.validUntil ? fmtDate(quotation.validUntil) : null,
    customerCompany: (customer as Record<string, unknown>)?.companyName as string || undefined,
    customerPhone:   customer?.phone   ?? undefined,
    customerAddress: customer?.address ?? undefined,
    customerTaxId:   customer?.taxId   ?? undefined,
    items: quotation.items.map((item) => ({
      ...item,
      taxRate: (item.taxRate ?? 0) / 100,   // basis points → percent
      discountPercent: (item as Record<string, unknown>).discountPercent as number ?? 0,
      serialNumbers:   (item as Record<string, unknown>).serialNumbers as string ?? '',
    })),
  })

  const handleDownload = (size: 'a4' | 'a5' = 'a4') => {
    generateQuotationPdf(quotationPdfData(), quotationBusinessInfo(), size)
  }

  const handlePreview = (size: 'a4' | 'a5' = 'a4') => {
    setPreviewUri(generateQuotationPdf(quotationPdfData(), quotationBusinessInfo(), size, 'datauristring') as string)
    setPreviewOpen(true)
  }

  const handlePrint = async (size: 'a4' | 'a5' = 'a4') => {
    const dataUri = generateQuotationPdf(quotationPdfData(), quotationBusinessInfo(), size, 'print') as string
    const printer = localStorage.getItem('invoicePrinter') ?? undefined
    const result  = await printPdfDataUri(dataUri, printer || undefined)
    if (!result.success) addToast({ type: 'error', title: 'Print failed', message: result.error })
  }

  const handleShareWhatsApp = async () => {
    const phone = customer?.phone ?? ''
    const currSym = settings?.currencySymbol ?? '₹'
    const biz = settings?.businessName ? `\n${settings.businessName}` : ''
    const msg = `Dear ${customer?.name ?? quotation.customerName ?? 'Customer'},\n\nPlease find quotation *${quotation.quotationNo}* dated ${fmtDate(quotation.quotationDate)} for *${currSym} ${(quotation.total / 100).toFixed(2)}*.${quotation.validUntil ? `\nValid until: ${fmtDate(quotation.validUntil)}` : ''}\n\nThank you!${biz}`
    const s = settings as Record<string, unknown> | undefined
    const mode = s?.whatsappMode as string | undefined
    const phoneNumberId = s?.whatsappPhoneNumberId as string | undefined || ''
    const accessToken = s?.whatsappAccessToken as string | undefined || ''
    if (mode === 'cloud_api' && phoneNumberId && accessToken && window.api?.sendWhatsAppDocument) {
      const pdfBase64 = generateQuotationPdf(quotationPdfData(), quotationBusinessInfo(), 'a4', 'datauristring') as string
      const result = await window.api.sendWhatsAppDocument({
        phoneNumberId,
        accessToken,
        to: phone,
        filename: `${quotation.quotationNo}.pdf`,
        caption: msg,
        pdfBase64,
      })
      if (result.ok) {
        addToast({ type: 'success', title: 'WhatsApp sent', message: `Quotation PDF sent to ${phone}` })
        return
      }
      addToast({ type: 'error', title: 'WhatsApp API failed', message: result.error ?? 'Opening manual WhatsApp instead.' })
    }
    await window.api?.shareWhatsApp(phone, msg)
  }

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* ── Info bar ─────────────────────────────────────────── */}
      <div className="flex items-center gap-3 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3">
        <button onClick={() => navigate('/quotations')} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 shrink-0 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base font-bold text-white">{quotation.quotationNo}</h2>
            <Badge label={quotation.status} variant={qtVariant(quotation.status)} />
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{fmtDate(quotation.quotationDate)}{quotation.validUntil ? ` · Valid until ${fmtDate(quotation.validUntil)}` : ''}</p>
        </div>
      </div>

      {/* ── Action toolbar ────────────────────────────────────────── */}
      <div className="flex items-center gap-1 flex-wrap bg-slate-900 border border-slate-800 rounded-xl px-3 py-2">
        {/* Edit - only for draft/sent */}
        {isEditable && (
          <button onClick={openEdit} className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">
            <Pencil size={13} /> Edit
          </button>
        )}
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* Status transitions */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">Status</span>
        {quotation.status === 'draft' && (
          <button onClick={() => statusMut.mutate({ id: quotation.id, status: 'sent' })} disabled={statusMut.isPending}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors disabled:opacity-50">
            <Send size={13} /> Mark Sent
          </button>
        )}
        {isEditable && (
          <>
            <button onClick={() => statusMut.mutate({ id: quotation.id, status: 'accepted' })} disabled={statusMut.isPending}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-green-600 hover:bg-green-500 rounded-lg transition-colors disabled:opacity-50">
              <CheckCircle size={13} /> Accept
            </button>
            <button onClick={() => statusMut.mutate({ id: quotation.id, status: 'rejected' })} disabled={statusMut.isPending}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors disabled:opacity-50">
              <XCircle size={13} /> Reject
            </button>
          </>
        )}
        {quotation.status === 'accepted' && (
          <button onClick={() => setConvertOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
            <RefreshCw size={13} /> Convert to Invoice
          </button>
        )}
        <div className="w-px h-5 bg-slate-700 mx-1.5" />
        {/* PDF / Print group — one generated document for preview, download and print */}
        <span className="text-[10px] font-semibold text-slate-600 uppercase tracking-wider px-1">PDF</span>
        <button onClick={() => handlePreview('a4')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-600 hover:bg-slate-500 rounded-lg transition-colors" title="Preview the exact PDF before printing or sharing">
          <Eye size={13} /> Preview
        </button>
        <button onClick={() => handleDownload('a4')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-sky-600 hover:bg-sky-500 rounded-lg transition-colors">
          <FileDown size={13} /> A4
        </button>
        <button onClick={() => handleDownload('a5')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors">
          <FileDown size={13} /> A5
        </button>
        <button onClick={() => handlePrint('a4')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors">
          <Printer size={13} /> Print
        </button>
        {hasFeature(licensePay, 'whatsapp') ? (
          <button onClick={handleShareWhatsApp}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors">
            <MessageCircle size={13} /> WhatsApp
          </button>
        ) : (
          <button disabled title="Premium feature"
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 bg-slate-800 rounded-lg cursor-not-allowed">
            <Lock size={13} /> WhatsApp
          </button>
        )}
        {/* Delete pushed right */}
        {isEditable && (
          <div className="ml-auto">
            <button onClick={() => setDeleteOpen(true)}
              className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-red-900/20 transition-colors">
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Info cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-slate-900 rounded-xl p-5 border border-slate-800">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Customer</h3>
          <p className="text-white font-medium">{quotation.customerName || 'Walk-in / No Customer'}</p>
        </div>
        <div className="bg-slate-900 rounded-xl p-5 border border-slate-800 space-y-2">
          <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Details</h3>
          <div className="flex justify-between text-sm"><span className="text-slate-400">Quotation Date</span><span className="text-white">{fmtDate(quotation.quotationDate)}</span></div>
          {quotation.validUntil && <div className="flex justify-between text-sm"><span className="text-slate-400">Valid Until</span><span className="text-white">{fmtDate(quotation.validUntil)}</span></div>}
          {quotation.convertedToInvoiceId && (
            <div className="flex justify-between text-sm">
              <span className="text-slate-400">Invoice</span>
              <button className="text-indigo-400 hover:text-indigo-300" onClick={() => navigate(`/sales/${quotation.convertedToInvoiceId}`)}>View Invoice →</button>
            </div>
          )}
        </div>
      </div>

      {/* Items table — no SKU/unit clutter, clean alignment */}
      <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead>
            <tr className="border-b border-slate-800 bg-slate-900/80">
              <th className="text-left px-4 py-3 font-medium text-slate-400 w-8">#</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400 w-14">Qty</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400 w-28">Unit Price</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400 w-24">Discount</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400 w-20">Tax</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400 w-28">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {quotation.items.map((item, i) => (
              <tr key={item.id} className="hover:bg-slate-800/30">
                <td className="px-4 py-3 text-slate-500 text-xs">{i + 1}</td>
                <td className="px-4 py-3 text-white font-medium">{item.productName}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-300">{item.quantity}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-300">{formatCurrency(item.sellingPrice, '₹')}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-400">{item.discountAmount > 0 ? `− ${formatCurrency(item.discountAmount, '₹')}` : '—'}</td>
                <td className="px-4 py-3 text-right tabular-nums text-slate-400">{item.taxAmount > 0 ? formatCurrency(item.taxAmount, '₹') : '—'}</td>
                <td className="px-4 py-3 text-right tabular-nums text-white font-semibold">{formatCurrency(item.lineTotal, '₹')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex justify-end">
        <div className="w-64 space-y-2 text-sm bg-slate-900 rounded-xl border border-slate-800 p-5">
          <div className="flex justify-between text-slate-400"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(quotation.subtotal, '₹')}</span></div>
          {quotation.discountAmount > 0 && <div className="flex justify-between text-yellow-400"><span>Discount</span><span className="tabular-nums">− {formatCurrency(quotation.discountAmount, '₹')}</span></div>}
          {quotation.taxAmount > 0 && <div className="flex justify-between text-slate-400"><span>Tax</span><span className="tabular-nums">{formatCurrency(quotation.taxAmount, '₹')}</span></div>}
          <div className="flex justify-between text-white font-bold text-base pt-2 border-t border-slate-800"><span>Total</span><span className="tabular-nums">{formatCurrency(quotation.total, '₹')}</span></div>
        </div>
      </div>

      {quotation.notes && (
        <div className="bg-slate-900 rounded-xl border border-slate-800 p-5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Terms &amp; Conditions</p>
          <p className="text-slate-300 text-sm whitespace-pre-wrap">{quotation.notes}</p>
        </div>
      )}

      {/* ── Edit Modal ────────────────────────────────────────────────────── */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={`Edit ${quotation.quotationNo}`} size="xl">
        <form onSubmit={handleSubmit(onEditSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Customer</label>
              <select {...register('customerId', { setValueAs: (v) => v ? Number(v) : undefined })} className="input w-full">
                <option value="">Walk-in / No Customer</option>
                {(customers?.rows ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Quotation Date *</label>
              <input {...register('quotationDate')} type="date" className="input w-full" />
              {errors.quotationDate && <p className="text-red-400 text-xs mt-1">{errors.quotationDate.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Valid Until</label>
              <input {...register('validUntil')} type="date" className="input w-full" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-slate-300">Items</h4>
              <button type="button"
                onClick={() => append({ productName: '', sku: '', unit: 'pcs', quantity: '1', salePrice: '0', discountPercent: '0', taxRate: '0', serialNumbers: '' })}
                className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300">
                <Plus size={12} /> Add Item
              </button>
            </div>
            <div className="space-y-2">
              {fields.map((f, idx) => <QtLineRow key={f.id} index={idx} register={register} control={control} setValue={setValue} remove={remove} />)}
              {fields.length === 0 && <p className="text-center text-slate-500 text-sm py-4">No items.</p>}
            </div>
            {errors.items && <p className="text-red-400 text-xs mt-1">{errors.items.message}</p>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400">Discount</label>
              <div className="flex gap-2">
                <select {...register('discountType')} className="input w-28">
                  <option value="fixed">₹</option>
                  <option value="percent">%</option>
                </select>
                <input {...register('discountValue')} type="number" step="0.01" min="0" className="input flex-1 text-right" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Terms &amp; Conditions</label>
              <textarea {...register('notes')} rows={2} className="input w-full text-sm" placeholder="Shown on the quotation PDF" />
            </div>
          </div>

          <div className="rounded-lg bg-slate-900 p-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-400"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(editSubtotal, '₹')}</span></div>
            {editDisc > 0 && <div className="flex justify-between text-yellow-400"><span>Discount</span><span className="tabular-nums">− {formatCurrency(editDisc, '₹')}</span></div>}
            {editTax > 0 && <div className="flex justify-between text-slate-400"><span>Tax</span><span className="tabular-nums">{formatCurrency(editTax, '₹')}</span></div>}
            <div className="flex justify-between text-white font-bold text-base pt-1 border-t border-slate-800"><span>Total</span><span className="tabular-nums">{formatCurrency(editTotal, '₹')}</span></div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800">Cancel</button>
            <button type="submit" disabled={updateMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50">
              {updateMut.isPending && <Spinner size={14} />}
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* ── Convert Modal ─────────────────────────────────────────────────── */}
      <Modal open={convertOpen} onClose={() => setConvertOpen(false)} title="Convert to Invoice">
        <div className="space-y-4">
          <p className="text-slate-300 text-sm">This will create a sale invoice and reduce inventory for all items.</p>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Invoice Date</label>
            <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="input w-full" />
          </div>
          <div className="flex justify-end gap-3">
            <button onClick={() => setConvertOpen(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800">Cancel</button>
            <button onClick={() => convertMut.mutate({ id: quotation.id, invoiceDate })} disabled={convertMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg disabled:opacity-50">
              {convertMut.isPending && <Spinner size={14} />} Convert
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => deleteMut.mutate({ id: quotation.id })}
        loading={deleteMut.isPending}
        message={`Delete ${quotation.quotationNo}? This cannot be undone.`}
      />

      {/* PDF preview — the exact document that will print or download */}
      <PdfPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Quotation ${quotation.quotationNo}`}
        dataUri={previewUri}
        filename={`${quotation.quotationNo}.pdf`}
        printerName={localStorage.getItem('invoicePrinter') ?? undefined}
      />
    </div>
  )
}

export default function QuotationDetail() {
  const { payload } = useLicense()
  if (!hasFeature(payload, 'quotations')) {
    return (
      <div className="p-6">
        <UpgradePrompt featureName="Quotation Module" featureId="quotations" price="₹999" variant="card" />
      </div>
    )
  }
  return <QuotationDetailInner />
}
