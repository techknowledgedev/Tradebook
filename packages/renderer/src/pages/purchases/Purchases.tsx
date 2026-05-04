import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver }  from '@hookform/resolvers/zod'
import { z }            from 'zod'
import { Plus, Trash2, ShoppingBag, X, Eye } from 'lucide-react'
import { trpc }         from '@/trpc'
import { useUIStore }   from '@/stores/ui.store'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import { formatCurrency, fmtDate, parseAmount, formatAmount, todayISO } from '@tradebook/shared'
import Modal         from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Pagination    from '@/components/ui/Pagination'
import Badge, { statusVariant } from '@/components/ui/Badge'
import EmptyState    from '@/components/ui/EmptyState'
import Spinner       from '@/components/ui/Spinner'
import SearchInput   from '@/components/ui/SearchInput'

// ── Line item sub-schema (display amounts) ──────────────────────────────────
const lineSchema = z.object({
  productId:   z.number().int().positive().optional(),
  productName: z.string().min(1, 'Required'),
  sku:         z.string().min(1, 'Required'),
  unit:        z.string().default('pcs'),
  quantity:    z.string().min(1),
  costPrice:   z.string().min(1),
  discount:    z.string().default('0'),
  taxRate:     z.string().default('0'),
})

const invoiceSchema = z.object({
  supplierId:   z.number().int().positive().optional(),
  invoiceDate:  z.string().min(1, 'Required'),
  supplierRef:  z.string().max(100).default(''),
  notes:        z.string().max(1000).default(''),
  amountPaid:   z.string().default('0'),
  paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']).default('cash'),
  currency:     z.string().length(3).default('INR'),
  exchangeRate: z.string().default('1'),
  items:        z.array(lineSchema).min(1, 'Add at least one item'),
})
type InvoiceForm = z.infer<typeof invoiceSchema>

// ── Line item row with product lookup ───────────────────────────────────────
function LineRow({ index, register, control, setValue, remove }: {
  index: number
  register: ReturnType<typeof useForm<InvoiceForm>>['register']
  control:  ReturnType<typeof useForm<InvoiceForm>>['control']
  setValue: ReturnType<typeof useForm<InvoiceForm>>['setValue']
  remove:   (i: number) => void
}) {
  const [search, setSearch] = useState('')
  const [open,   setOpen]   = useState(false)
  const [showQuickCreate, setShowQuickCreate] = useState(false)
  const [qcName, setQcName] = useState('')
  const [qcSku,  setQcSku]  = useState('')
  const [qcUnit, setQcUnit] = useState('pcs')
  const [qcCost, setQcCost] = useState('0')
  const [qcSale, setQcSale] = useState('0')

  const { data: products } = trpc.products.list.useQuery(
    { page: 1, perPage: 20, search, sortBy: 'name', sortDir: 'asc' },
    { enabled: open || search.length > 0 },
  )

  const createProductMut = trpc.products.create.useMutation({
    onSuccess: (product) => {
      setValue(`items.${index}.productId`,   product!.id)
      setValue(`items.${index}.productName`, product!.name)
      setValue(`items.${index}.sku`,         product!.sku)
      setValue(`items.${index}.unit`,        product!.unit)
      setValue(`items.${index}.costPrice`,   formatAmount(product!.costPrice))
      setOpen(false)
      setShowQuickCreate(false)
    },
  })

  const qty   = useWatch({ control, name: `items.${index}.quantity` })
  const price = useWatch({ control, name: `items.${index}.costPrice` })
  const disc  = useWatch({ control, name: `items.${index}.discount` })
  const tax   = useWatch({ control, name: `items.${index}.taxRate` })
  const sku   = useWatch({ control, name: `items.${index}.sku` })

  const lineTotal = (() => {
    const q = parseFloat(qty || '0')
    const p = parseAmount(price || '0')
    const d = parseAmount(disc  || '0')
    const t = parseFloat(tax   || '0') / 100
    const subtotal = q * p - d
    return subtotal + subtotal * t
  })()

  return (
    <div className="border border-slate-700/60 rounded-lg p-3 bg-slate-800/20 space-y-2">
      {/* Row 1: Product name + Qty + Unit + Remove */}
      <div className="flex items-end gap-2">
        <div className="flex-1 relative min-w-0">
          <label className="block text-[10px] text-slate-500 mb-1">Product</label>
          <div className="relative">
            <input
              {...register(`items.${index}.productName`)}
              onChange={(e) => { setValue(`items.${index}.productName`, e.target.value); setSearch(e.target.value); setOpen(true) }}
              onFocus={() => setOpen(true)}
              className="input w-full text-sm pr-28"
              placeholder="Search product name..."
              autoComplete="off"
            />
            {sku && (
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none">
                <span className="text-[10px] text-slate-400 font-mono bg-slate-700/80 px-1.5 py-0.5 rounded truncate max-w-[120px]">{sku}</span>
              </div>
            )}
          </div>
          {open && (
            <div className="absolute top-full left-0 w-full z-50 bg-slate-800 border border-slate-700 rounded-lg shadow-xl mt-1 max-h-52 overflow-y-auto">
              {(products?.rows ?? []).map((p) => (
                <button
                  key={p.id} type="button"
                  className="w-full text-left px-3 py-2 text-xs text-slate-300 hover:bg-slate-700 transition-colors"
                  onMouseDown={() => {
                    setValue(`items.${index}.productId`,   p.id)
                    setValue(`items.${index}.productName`, p.name)
                    setValue(`items.${index}.sku`,        p.sku)
                    setValue(`items.${index}.unit`,       p.unit)
                    setValue(`items.${index}.costPrice`,  formatAmount(p.costPrice))
                    setOpen(false)
                  }}
                >
                  <span className="font-medium text-white">{p.name}</span>
                  <span className="text-slate-500 ml-2">{p.sku}</span>
                </button>
              ))}
              {search.length > 0 && !showQuickCreate && (
                <button type="button"
                  className="w-full text-left px-3 py-2 text-xs text-indigo-400 hover:bg-slate-700 border-t border-slate-700 flex items-center gap-1 transition-colors"
                  onMouseDown={(e) => { e.preventDefault(); setQcName(search); setQcSku(''); setQcUnit('pcs'); setQcCost('0'); setQcSale('0'); setShowQuickCreate(true) }}>
                  <Plus size={12} /> Create &ldquo;{search}&rdquo;
                </button>
              )}
              {showQuickCreate && (
                <div className="p-3 border-t border-slate-700 space-y-2" onMouseDown={(e) => e.preventDefault()}>
                  <p className="text-xs font-semibold text-white">Quick Create Product</p>
                  <input value={qcName} onChange={(e) => setQcName(e.target.value)} className="input w-full text-xs" placeholder="Name *" />
                  <div className="grid grid-cols-2 gap-1">
                    <input value={qcSku}  onChange={(e) => setQcSku(e.target.value)}  className="input w-full text-xs" placeholder="SKU (auto if blank)" />
                    <input value={qcUnit} onChange={(e) => setQcUnit(e.target.value)} className="input w-full text-xs" placeholder="Unit" />
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <input value={qcCost} onChange={(e) => setQcCost(e.target.value)} type="number" min="0" className="input w-full text-xs" placeholder="Cost price" />
                    <input value={qcSale} onChange={(e) => setQcSale(e.target.value)} type="number" min="0" className="input w-full text-xs" placeholder="Sale price" />
                  </div>
                  <div className="flex gap-2">
                    <button type="button"
                      disabled={!qcName.trim() || createProductMut.isPending}
                      onMouseDown={() => createProductMut.mutate({
                        name:         qcName.trim(),
                        sku:          qcSku || qcName.trim().toUpperCase().replace(/\s+/g, '-').slice(0, 20),
                        unit:         qcUnit || 'pcs',
                        costPrice:    parseAmount(qcCost),
                        sellingPrice: parseAmount(qcSale),
                        quantity: 0, minStock: 0,
                      })}
                      className="flex-1 px-2 py-1 text-xs bg-indigo-600 text-white rounded hover:bg-indigo-500 disabled:opacity-50 transition-colors">
                      {createProductMut.isPending ? '⋯' : 'Save'}
                    </button>
                    <button type="button" onMouseDown={() => setShowQuickCreate(false)} className="px-2 py-1 text-xs text-slate-400 hover:text-white rounded hover:bg-slate-700 transition-colors">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          <input {...register(`items.${index}.sku`)} type="hidden" />
        </div>
        <div className="w-24 shrink-0">
          <label className="block text-[10px] text-slate-500 mb-1">Qty</label>
          <input {...register(`items.${index}.quantity`)} type="number" step="0.01" min="0.01" className="input w-full text-sm tabular-nums" />
        </div>
        <div className="w-20 shrink-0">
          <label className="block text-[10px] text-slate-500 mb-1">Unit</label>
          <input {...register(`items.${index}.unit`)} className="input w-full text-sm text-center" />
        </div>
        <button type="button" onClick={() => remove(index)} className="p-1.5 mb-0.5 text-slate-500 hover:text-red-400 rounded transition-colors shrink-0">
          <X size={14} />
        </button>
      </div>
      {/* Row 2: Cost / Discount / Tax% / Amount */}
      <div className="grid grid-cols-4 gap-2 items-end">
        <div>
          <label className="block text-[10px] text-slate-500 mb-1">Cost Price</label>
          <input {...register(`items.${index}.costPrice`)} type="number" step="0.01" min="0" className="input w-full text-sm tabular-nums" />
        </div>
        <div>
          <label className="block text-[10px] text-slate-500 mb-1">Discount</label>
          <input {...register(`items.${index}.discount`)} type="number" step="0.01" min="0" className="input w-full text-sm tabular-nums" />
        </div>
        <div>
          <label className="block text-[10px] text-slate-500 mb-1">Tax %</label>
          <input {...register(`items.${index}.taxRate`)} type="number" step="0.01" min="0" max="100" className="input w-full text-sm tabular-nums" placeholder="0" />
        </div>
        <div>
          <label className="block text-[10px] text-slate-500 mb-1">Amount</label>
          <p className="input w-full text-sm font-semibold text-white tabular-nums bg-slate-700/40 cursor-default select-none">{formatCurrency(Math.round(lineTotal), 'Rs.')}</p>
        </div>
      </div>
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────
export default function Purchases() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  const [page, setPage]       = useState(1)
  const [search, setSearch]   = useState('')
  const [formOpen, setFormOpen]       = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)
  const [showSupCreate, setShowSupCreate] = useState(false)
  const [scName,  setScName]  = useState('')
  const [scPhone, setScPhone] = useState('')
  const [scAddr,  setScAddr]  = useState('')

  const { data, isLoading } = trpc.purchaseInvoices.list.useQuery({ page, perPage: 20, search, sortBy: 'invoiceDate', sortDir: 'desc' })
  const { data: suppliers, refetch: refetchSuppliers } = trpc.suppliers.list.useQuery({ page: 1, perPage: 200, search: '', sortBy: 'name', sortDir: 'asc' })

  const createSupplierMut = trpc.suppliers.create.useMutation({
    onSuccess: (s) => {
      refetchSuppliers()
      setValue('supplierId', s!.id)
      setShowSupCreate(false)
      setScName(''); setScPhone(''); setScAddr('')
    },
  })

  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  const { register, handleSubmit, control, reset, setValue, watch, formState: { errors, isSubmitting } } = useForm<InvoiceForm>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: { invoiceDate: todayISO(), items: [], paymentMethod: 'cash', amountPaid: '0', currency: 'INR', exchangeRate: '1' },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const watchItems = useWatch({ control, name: 'items' })
  const subtotal = (watchItems ?? []).reduce((acc, item) => {
    const q = parseFloat(item?.quantity || '0')
    const p = parseAmount(item?.costPrice || '0')
    const d = parseAmount(item?.discount  || '0')
    return acc + Math.max(0, q * p - d)
  }, 0)
  const taxTotal = (watchItems ?? []).reduce((acc, item) => {
    const q = parseFloat(item?.quantity || '0')
    const p = parseAmount(item?.costPrice || '0')
    const d = parseAmount(item?.discount  || '0')
    const t = parseFloat(item?.taxRate || '0') / 100
    return acc + Math.round(Math.max(0, q * p - d) * t)
  }, 0)
  const grandTotal = subtotal + taxTotal

  const createMut = trpc.purchaseInvoices.create.useMutation({
    onSuccess: () => { utils.purchaseInvoices.list.invalidate(); setFormOpen(false); reset(); addToast({ type: 'success', title: 'Purchase invoice created' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.purchaseInvoices.delete.useMutation({
    onSuccess: () => { utils.purchaseInvoices.list.invalidate(); setDeleteTarget(null); addToast({ type: 'success', title: 'Invoice cancelled' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const onSubmit = (d: InvoiceForm) => {
    createMut.mutate({
      supplierId:    d.supplierId,
      supplierRef:   d.supplierRef,
      invoiceDate:   d.invoiceDate,
      discountType:  'fixed',
      discountValue: 0,
      shippingCost:  0,
      notes:         d.notes,
      amountPaid:    parseAmount(d.amountPaid),
      paymentMethod: d.paymentMethod,
      currency:      d.currency,
      exchangeRate:  parseFloat(d.exchangeRate) || 1,
      items: d.items.map((item) => ({
        productId:      item.productId,
        productName:    item.productName,
        sku:            item.sku,
        unit:           item.unit,
        quantity:       parseFloat(item.quantity),
        costPrice:      parseAmount(item.costPrice),
        discountAmount: parseAmount(item.discount),
        taxRate:        Math.round(parseFloat(item.taxRate || '0') * 100),
        sortOrder:      0,
      })),
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div><h2 className="text-xl font-bold text-white">Purchases</h2><p className="text-sm text-slate-400 mt-0.5">{total} invoices</p></div>
        <button onClick={() => { reset({ invoiceDate: todayISO(), items: [], paymentMethod: 'cash', amountPaid: '0', currency: 'INR', exchangeRate: '1' }); setFormOpen(true) }} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
          <Plus size={16} /> New Purchase
        </button>
      </div>

      <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Search invoices…" className="w-64" />

      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Invoice #</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Supplier</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Total</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Paid</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={7} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={7}><EmptyState icon={ShoppingBag} title="No purchase invoices yet" /></td></tr>
            )}
            {rows.map((row) => {
              const sup = suppliers?.rows.find((s) => s.id === row.supplierId)
              return (
                <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                  <td className="px-4 py-3 font-mono text-xs text-indigo-400">{row.invoiceNo}</td>
                  <td className="px-4 py-3 text-slate-300">{fmtDate(row.invoiceDate)}</td>
                  <td className="px-4 py-3 text-slate-300">{sup?.name ?? '—'}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-white font-medium">{formatCurrency(row.total, 'Rs.')}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-300">{formatCurrency(row.amountPaid, 'Rs.')}</td>
                  <td className="px-4 py-3 text-center"><Badge label={row.status} variant={statusVariant(row.status)} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <Link to={`/purchases/${row.id}`} className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors" title="View"><Eye size={14} /></Link>
                      <button onClick={() => setDeleteTarget(row.id)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {total > 20 && <Pagination page={page} perPage={20} total={total} onPage={setPage} />}

      {/* New Invoice Modal */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="New Purchase Invoice" size="2xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Header fields */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Supplier</label>
              <div className="flex gap-2">
                <select {...register('supplierId', { setValueAs: (v) => v ? Number(v) : undefined })} className="input flex-1">
                  <option value="">Walk-in / Unknown</option>
                  {(suppliers?.rows ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <button type="button" title="Quick add supplier"
                  onClick={() => setShowSupCreate((v) => !v)}
                  className="px-2 py-1.5 text-indigo-400 hover:text-white bg-slate-800 hover:bg-indigo-600 border border-slate-700 rounded-lg text-xs transition-colors">
                  <Plus size={14} />
                </button>
              </div>
              {showSupCreate && (
                <div className="mt-2 p-3 bg-slate-800 border border-slate-700 rounded-lg space-y-2">
                  <p className="text-xs font-semibold text-white">Quick Add Supplier</p>
                  <input value={scName}  onChange={(e) => setScName(e.target.value)}  className="input w-full text-xs" placeholder="Name *" />
                  <div className="grid grid-cols-2 gap-2">
                    <input value={scPhone} onChange={(e) => setScPhone(e.target.value)} className="input w-full text-xs" placeholder="Phone" />
                    <input value={scAddr}  onChange={(e) => setScAddr(e.target.value)}  className="input w-full text-xs" placeholder="Address" />
                  </div>
                  <div className="flex gap-2">
                    <button type="button" disabled={!scName.trim() || createSupplierMut.isPending}
                      onClick={() => createSupplierMut.mutate({ name: scName.trim(), phone: scPhone, address: scAddr })}
                      className="flex-1 px-2 py-1 text-xs bg-indigo-600 text-white rounded hover:bg-indigo-500 disabled:opacity-50 transition-colors">
                      {createSupplierMut.isPending ? '⋯' : 'Save'}
                    </button>
                    <button type="button" onClick={() => setShowSupCreate(false)} className="px-2 py-1 text-xs text-slate-400 hover:text-white rounded hover:bg-slate-700 transition-colors">Cancel</button>
                  </div>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Invoice Date *</label>
              <input {...register('invoiceDate')} type="date" className="input w-full" />
              {errors.invoiceDate && <p className="text-red-400 text-xs mt-1">{errors.invoiceDate.message}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Supplier Ref</label>
              <input {...register('supplierRef')} className="input w-full" placeholder="Optional ref #" />
            </div>
          </div>

          {/* Multi-Currency (premium) */}
          {hasFeature(licensePay, 'multi-currency') && (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Currency <span className="text-indigo-400 text-[10px]">★ Premium</span></label>
                <select {...register('currency')} className="input w-full">
                  {['INR','USD','EUR','GBP','AED','SGD','CAD','AUD','JPY','CNY'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Exchange Rate <span className="text-slate-500 text-[10px]">(1 {watch('currency')} = ? INR)</span></label>
                <input {...register('exchangeRate')} type="number" step="0.0001" min="0.0001" className="input w-full" disabled={watch('currency') === 'INR'} />
              </div>
            </div>
          )}

          {/* Line items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-slate-400">Line Items</p>
              <button
                type="button"
                onClick={() => append({ productName: '', sku: '', unit: 'pcs', quantity: '1', costPrice: '0', discount: '0', taxRate: '0' })}
                className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                <Plus size={14} /> Add Line
              </button>
            </div>
            {errors.items && typeof errors.items.message === 'string' && (
              <p className="text-red-400 text-xs mb-2">{errors.items.message}</p>
            )}
            <div className="space-y-2">
              {fields.length === 0 && (
                <div className="text-center py-6 text-slate-500 text-xs border border-dashed border-slate-700 rounded-lg">
                  No items — click "+ Add Line" to begin
                </div>
              )}
              {fields.map((field, i) => (
                <LineRow key={field.id} index={i} register={register} control={control} setValue={setValue} remove={remove} />
              ))}
            </div>
          </div>

          {/* Totals + payment */}
          <div className="flex justify-end">
            <div className="w-64 text-sm">
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Subtotal</span>
                <span className="text-white tabular-nums">{formatCurrency(subtotal, 'Rs.')}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Tax</span>
                <span className="text-white tabular-nums">{formatCurrency(taxTotal, 'Rs.')}</span>
              </div>
              <div className="flex justify-between py-1.5 border-t border-slate-700 mt-1">
                <span className="font-semibold text-white">Total</span>
                <span className="font-bold text-white tabular-nums text-base">{formatCurrency(grandTotal, 'Rs.')}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Amount Paid</label>
              <input {...register('amountPaid')} type="number" step="0.01" min="0" className="input w-full" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Payment Method</label>
              <select {...register('paymentMethod')} className="input w-full">
                {['cash', 'card', 'bank_transfer', 'cheque'].map((m) => <option key={m} value={m}>{m.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
            <textarea {...register('notes')} rows={2} className="input w-full resize-none" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={isSubmitting || createMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
              {(isSubmitting || createMut.isPending) && <Spinner size={14} />}
              Save Invoice
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate({ id: deleteTarget })}
        loading={deleteMut.isPending}
        title="Cancel Invoice?"
        message="This will cancel the invoice. Inventory will not be reversed automatically."
        confirmLabel="Cancel Invoice"
      />
    </div>
  )
}


