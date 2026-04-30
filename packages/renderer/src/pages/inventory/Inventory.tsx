import { useState }     from 'react'
import { useNavigate }  from 'react-router-dom'
import { useForm }      from 'react-hook-form'
import { zodResolver }  from '@hookform/resolvers/zod'
import { z }            from 'zod'
import { PackageMinus, PackagePlus, ArrowUpDown, Search, ChevronRight } from 'lucide-react'
import { trpc }         from '@/trpc'
import { useUIStore }   from '@/stores/ui.store'
import { formatCurrency } from '@tradebook/shared'
import Modal          from '@/components/ui/Modal'
import Badge          from '@/components/ui/Badge'
import EmptyState     from '@/components/ui/EmptyState'
import Spinner        from '@/components/ui/Spinner'
import Pagination     from '@/components/ui/Pagination'

const adjustSchema = z.object({
  productId: z.number().int().positive(),
  type:      z.enum(['adjustment_in', 'adjustment_out']),
  quantity:  z.string().min(1),
  notes:     z.string().max(500).default(''),
})
type AdjustForm = z.infer<typeof adjustSchema>

export default function Inventory() {
  const addToast = useUIStore((s) => s.addToast)
  const navigate = useNavigate()
  const utils    = trpc.useUtils()

  const [page, setPage]           = useState(1)
  const [search, setSearch]       = useState('')
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [adjustProduct, setAdjustProduct] = useState<{ id: number; name: string } | null>(null)

  const { data, isLoading }  = trpc.products.list.useQuery({ page, perPage: 25, search, sortBy: 'name', sortDir: 'asc' })
  const { data: lowStock }   = trpc.inventory.lowStock.useQuery()

  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  const { register, handleSubmit, reset, setValue, formState: { errors, isSubmitting } } = useForm<AdjustForm>({
    resolver: zodResolver(adjustSchema),
  })

  const adjustMut = trpc.products.adjust.useMutation({
    onSuccess: () => {
      utils.products.list.invalidate()
      utils.inventory.lowStock.invalidate()
      utils.inventory.transactions.invalidate()
      setAdjustOpen(false)
      reset()
      setAdjustProduct(null)
      addToast({ type: 'success', title: 'Stock adjusted' })
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const onSubmit = (d: AdjustForm) => {
    adjustMut.mutate({
      productId: d.productId,
      type:      d.type,
      quantity:  parseFloat(d.quantity),
      notes:     d.notes,
    })
  }

  const openAdjust = (p: { id: number; name: string }) => {
    setAdjustProduct(p)
    setValue('productId', p.id)
    setAdjustOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Inventory</h2>
          <p className="text-sm text-slate-400 mt-0.5">Current stock levels &amp; adjustments</p>
        </div>
        <button
          onClick={() => { reset(); setAdjustProduct(null); setAdjustOpen(true) }}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
        >
          <ArrowUpDown size={16} /> Adjust Stock
        </button>
      </div>

      {/* Low stock alert */}
      {(lowStock ?? []).length > 0 && (
        <div className="rounded-xl border border-yellow-500/30 bg-yellow-500/5 p-4">
          <p className="text-sm font-semibold text-yellow-400 mb-2">? Low Stock Alert — {lowStock!.length} item{lowStock!.length !== 1 ? 's' : ''}</p>
          <div className="flex flex-wrap gap-2">
            {lowStock!.map((p) => (
              <button
                key={p.id}
                onClick={() => navigate(`/inventory/${p.id}`)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 text-xs text-slate-300 hover:bg-slate-700 transition-colors"
              >
                <PackageMinus size={12} className="text-yellow-400" />
                {p.name}
                <span className="text-yellow-400 font-semibold">{p.quantity}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative w-72">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1) }}
          placeholder="Search products…"
          className="input w-full pl-9 text-sm"
        />
      </div>

      {/* Product stock table */}
      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">SKU</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Category</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Current Stock</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Min Stock</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Stock Value</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && (
              <tr><td colSpan={8} className="text-center py-12"><Spinner /></td></tr>
            )}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={8}><EmptyState icon={PackagePlus} title="No products found" message="Add products to track inventory" /></td></tr>
            )}
            {rows.map((row) => {
              const stockValue = (row.costPrice ?? 0) * row.quantity
              const isLow = row.quantity <= (row.minStock ?? 0)
              return (
                <tr
                  key={row.id}
                  className="hover:bg-slate-900/50 transition-colors cursor-pointer"
                  onClick={() => navigate(`/inventory/${row.id}`)}
                >
                  <td className="px-4 py-3">
                    <p className="text-white font-medium">{row.name}</p>
                    {row.barcode && <p className="text-xs text-slate-500">{row.barcode}</p>}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-indigo-400">{row.sku}</td>
                  <td className="px-4 py-3 text-slate-400 text-xs">{row.categoryId ?? '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <span className={`text-lg font-bold tabular-nums ${isLow ? 'text-yellow-400' : 'text-white'}`}>
                      {row.quantity}
                    </span>
                    <span className="text-xs text-slate-500 ml-1">{row.unit}</span>
                  </td>
                  <td className="px-4 py-3 text-right text-slate-500 tabular-nums">{row.minStock ?? 0}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-300">{formatCurrency(stockValue, 'Rs.')}</td>
                  <td className="px-4 py-3 text-center">
                    {isLow ? <Badge label="Low Stock" variant="red" /> : <Badge label="In Stock" variant="green" />}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 justify-end">
                      <button
                        onClick={(e) => { e.stopPropagation(); openAdjust({ id: row.id, name: row.name }) }}
                        className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors"
                        title="Adjust stock"
                      >
                        <ArrowUpDown size={14} />
                      </button>
                      <ChevronRight size={14} className="text-slate-600" />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {total > 25 && (
        <Pagination page={page} perPage={25} total={total} onPage={setPage} />
      )}

      {/* Adjust Modal */}
      <Modal open={adjustOpen} onClose={() => { setAdjustOpen(false); reset(); setAdjustProduct(null) }} title={adjustProduct ? `Adjust: ${adjustProduct.name}` : 'Stock Adjustment'} size="sm">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {!adjustProduct && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Product *</label>
              <select {...register('productId', { valueAsNumber: true })} className="input w-full">
                <option value="">Select product…</option>
                {rows.map((p) => <option key={p.id} value={p.id}>{p.name} (stock: {p.quantity})</option>)}
              </select>
              {errors.productId && <p className="text-red-400 text-xs mt-1">Required</p>}
            </div>
          )}
          {adjustProduct && (
            <input type="hidden" {...register('productId', { valueAsNumber: true })} />
          )}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Adjustment Type *</label>
            <div className="grid grid-cols-2 gap-2">
              {(['adjustment_in', 'adjustment_out'] as const).map((t) => (
                <label key={t} className="flex items-center gap-2 p-3 rounded-lg border border-slate-700 cursor-pointer hover:border-indigo-500 transition-colors">
                  <input type="radio" {...register('type')} value={t} className="accent-indigo-500" />
                  <span className="text-sm text-slate-300">{t === 'adjustment_in' ? '?? Stock In' : '?? Stock Out'}</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Quantity *</label>
            <input {...register('quantity')} type="number" step="0.01" min="0.01" className="input w-full" placeholder="0.00" />
            {errors.quantity && <p className="text-red-400 text-xs mt-1">Required</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
            <input {...register('notes')} className="input w-full" placeholder="Reason for adjustment" />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => { setAdjustOpen(false); reset(); setAdjustProduct(null) }} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button
              type="submit"
              disabled={isSubmitting || adjustMut.isPending}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
            >
              {(isSubmitting || adjustMut.isPending) && <Spinner size={14} />}
              Confirm Adjustment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
