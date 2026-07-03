import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }          from 'zod'
import { Plus, Trash2, ClipboardList, Eye, Pencil } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { trpc }       from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, parseAmount, formatAmount, todayISO } from '@tradebook/shared'
import Modal         from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Pagination    from '@/components/ui/Pagination'
import Badge         from '@/components/ui/Badge'
import EmptyState    from '@/components/ui/EmptyState'
import Spinner       from '@/components/ui/Spinner'
import SearchInput   from '@/components/ui/SearchInput'
import UpgradePrompt from '@/components/ui/UpgradePrompt'
import { useLicense, hasFeature } from '@/hooks/useLicense'

// ── Status badge variant ──────────────────────────────────────────────────────
function qtStatus(s: string): 'green' | 'yellow' | 'blue' | 'red' | 'gray' {
  if (s === 'accepted' || s === 'converted') return 'green'
  if (s === 'sent')     return 'blue'
  if (s === 'rejected') return 'red'
  if (s === 'draft')    return 'gray'
  return 'gray'
}

// ── Form schemas ──────────────────────────────────────────────────────────────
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

// ── Line-item row component ───────────────────────────────────────────────────
function QtLineRow({ index, register, control, setValue, remove }: {
  index: number
  register: ReturnType<typeof useForm<QtForm>>['register']
  control:  ReturnType<typeof useForm<QtForm>>['control']
  setValue: ReturnType<typeof useForm<QtForm>>['setValue']
  remove:   (i: number) => void
}) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)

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
    const discAmt = Math.round(gross * dp / 100)
    const sub = gross - discAmt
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

// ── Main component ────────────────────────────────────────────────────────────
function QuotationsInner() {
  const addToast = useUIStore((s) => s.addToast)
  const navigate = useNavigate()
  const utils    = trpc.useUtils()

  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen]   = useState(false)
  const [editId, setEditId]         = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)

  const { data, isLoading } = trpc.quotations.list.useQuery({ page, perPage: 20, search, sortBy: 'quotationDate', sortDir: 'desc' })
  const { data: customers }  = trpc.customers.list.useQuery({ page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' })

  const { register, handleSubmit, control, reset, setValue, watch, formState: { errors, isSubmitting } } = useForm<QtForm>({
    resolver: zodResolver(qtSchema),
    defaultValues: { quotationDate: todayISO(), items: [], discountType: 'fixed', discountValue: '0' },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const watchedItems         = useWatch({ control, name: 'items' })
  const watchedDiscountType  = watch('discountType')
  const watchedDiscountValue = watch('discountValue')

  const subtotal = watchedItems.reduce((sum, item) => {
    const q  = parseFloat(item.quantity || '0')
    const p  = parseAmount(item.salePrice || '0')
    const dp = parseFloat(item.discountPercent  || '0')
    const gross = q * p
    return sum + gross - Math.round(gross * dp / 100)
  }, 0)
  const taxTotal = watchedItems.reduce((sum, item) => {
    const q  = parseFloat(item.quantity || '0')
    const p  = parseAmount(item.salePrice || '0')
    const dp = parseFloat(item.discountPercent  || '0')
    const t  = parseFloat(item.taxRate || '0') / 100
    const gross = q * p
    const sub = gross - Math.round(gross * dp / 100)
    return sum + sub * t
  }, 0)
  const discountAmount = watchedDiscountType === 'percent'
    ? Math.round(subtotal * parseFloat(watchedDiscountValue || '0') / 100)
    : parseAmount(watchedDiscountValue || '0')
  const grandTotal = subtotal - discountAmount + taxTotal

  const createMut = trpc.quotations.create.useMutation({
    onSuccess: () => { utils.quotations.list.invalidate(); closeModal(); addToast({ type: 'success', title: 'Quotation created' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.quotations.delete.useMutation({
    onSuccess: () => { utils.quotations.list.invalidate(); setDeleteTarget(null); addToast({ type: 'success', title: 'Quotation deleted' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const closeModal = () => { setModalOpen(false); setEditId(null); reset({ quotationDate: todayISO(), items: [], discountType: 'fixed', discountValue: '0' }) }

  const openCreate = () => {
    reset({ quotationDate: todayISO(), validUntil: '', items: [], discountType: 'fixed', discountValue: '0', notes: '' })
    setEditId(null)
    setModalOpen(true)
  }

  const onSubmit = (data: QtForm) => {
    const items = data.items.map((item, i) => {
      const qty = parseFloat(item.quantity)
      const sellingPrice = parseAmount(item.salePrice)
      const dp = parseFloat(item.discountPercent || '0')
      const gross = qty * sellingPrice
      const discountAmount = Math.round(gross * dp / 100)
      const taxRate = Math.round(parseFloat(item.taxRate || '0') * 100)
      return {
        productId:       item.productId,
        productName:     item.productName,
        sku:             item.sku || '',
        unit:            item.unit,
        quantity:        qty,
        sellingPrice,
        discountAmount,
        discountPercent: dp,
        taxRate,
        serialNumbers:   item.serialNumbers ?? '',
        sortOrder:       i,
      }
    })
    createMut.mutate({
      customerId:    data.customerId,
      quotationDate: data.quotationDate,
      validUntil:    data.validUntil || undefined,
      discountType:  data.discountType,
      discountValue: watchedDiscountType === 'percent'
        ? Math.round(parseFloat(data.discountValue) * 100)
        : parseAmount(data.discountValue),
      notes:   data.notes,
      items,
    })
  }

  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Quotations</h2>
          <p className="text-sm text-slate-400 mt-0.5">{total} quotation{total !== 1 ? 's' : ''}</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
        >
          <Plus size={16} /> New Quotation
        </button>
      </div>

      {/* Search */}
      <div className="flex gap-3">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Search quotations…" className="w-64" />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-800 overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Quotation #</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Valid Until</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Customer</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={7} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={7}>
                  <EmptyState icon={ClipboardList} title="No quotations yet" message="Create a quotation for a customer" action={<button onClick={openCreate} className="text-sm text-indigo-400 hover:text-indigo-300">New Quotation</button>} />
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                <td className="px-4 py-3 font-mono text-white font-medium">{row.quotationNo}</td>
                <td className="px-4 py-3 text-slate-300">{fmtDate(row.quotationDate)}</td>
                <td className="px-4 py-3 text-slate-400">{row.validUntil ? fmtDate(row.validUntil) : '—'}</td>
                <td className="px-4 py-3 text-slate-300">{row.customerName || <span className="text-slate-600">Walk-in</span>}</td>
                <td className="px-4 py-3 text-right tabular-nums font-medium text-white">{formatCurrency(row.total, '₹')}</td>
                <td className="px-4 py-3 text-center">
                  <Badge label={row.status} variant={qtStatus(row.status)} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <Link to={`/quotations/${row.id}`} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors" title="View">
                      <Eye size={14} />
                    </Link>
                    {(row.status === 'draft' || row.status === 'sent') && (
                      <button
                        onClick={() => navigate(`/quotations/${row.id}`)}
                        className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors"
                        title="Edit"
                      >
                        <Pencil size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => setDeleteTarget(row.id)}
                      className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"
                      disabled={row.status === 'converted'}
                      title="Delete"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 20 && <Pagination page={page} perPage={20} total={total} onPage={setPage} />}

      {/* Create Modal */}
      <Modal open={modalOpen} onClose={closeModal} title="New Quotation" size="xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Header fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Customer</label>
              <select
                {...register('customerId', { setValueAs: (v) => v ? Number(v) : undefined })}
                className="input w-full"
              >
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

          {/* Line items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-medium text-slate-300">Items</h4>
              <button
                type="button"
                onClick={() => append({ productName: '', sku: '', unit: 'pcs', quantity: '1', salePrice: '0', discountPercent: '0', taxRate: '0', serialNumbers: '' })}
                className="flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300"
              >
                <Plus size={12} /> Add Item
              </button>
            </div>
            <div className="space-y-2">
              {fields.map((field, index) => (
                <QtLineRow key={field.id} index={index} register={register} control={control} setValue={setValue} remove={remove} />
              ))}
              {fields.length === 0 && (
                <p className="text-center text-slate-500 text-sm py-4">No items. Click "Add Item" to start.</p>
              )}
            </div>
            {errors.items && <p className="text-red-400 text-xs mt-1">{errors.items.message}</p>}
          </div>

          {/* Discount + Notes */}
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

          {/* Totals */}
          <div className="rounded-lg bg-slate-900 p-4 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-400"><span>Subtotal</span><span className="tabular-nums">{formatCurrency(subtotal, '₹')}</span></div>
            {discountAmount > 0 && <div className="flex justify-between text-yellow-400"><span>Discount</span><span className="tabular-nums">− {formatCurrency(discountAmount, '₹')}</span></div>}
            {taxTotal > 0 && <div className="flex justify-between text-slate-400"><span>Tax</span><span className="tabular-nums">{formatCurrency(taxTotal, '₹')}</span></div>}
            <div className="flex justify-between text-white font-bold text-base pt-1 border-t border-slate-800"><span>Total</span><span className="tabular-nums">{formatCurrency(grandTotal, '₹')}</span></div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeModal} className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button
              type="submit"
              disabled={isSubmitting || createMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
            >
              {(isSubmitting || createMut.isPending) && <Spinner size={14} />}
              Save Quotation
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate({ id: deleteTarget })}
        loading={deleteMut.isPending}
        message="This will delete the quotation. This action cannot be undone."
      />
    </div>
  )
}

export default function Quotations() {
  const { payload } = useLicense()
  if (!hasFeature(payload, 'quotations')) {
    return (
      <div className="p-6">
        <UpgradePrompt featureName="Quotation Module" featureId="quotations" price="₹999" variant="card" />
      </div>
    )
  }
  return <QuotationsInner />
}
