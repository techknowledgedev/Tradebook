import { useState }    from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm }     from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }           from 'zod'
import { ArrowLeft, ArrowUpDown, Package } from 'lucide-react'
import { trpc }        from '@/trpc'
import { useUIStore }  from '@/stores/ui.store'
import { formatCurrency, fmtDateTime } from '@tradebook/shared'
import Modal     from '@/components/ui/Modal'
import Badge     from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import Spinner   from '@/components/ui/Spinner'
import Pagination from '@/components/ui/Pagination'

const adjustSchema = z.object({
  type:     z.enum(['adjustment_in', 'adjustment_out']),
  quantity: z.string().min(1),
  notes:    z.string().max(500).default(''),
})
type AdjustForm = z.infer<typeof adjustSchema>

const typeLabel: Record<string, { label: string; variant: 'green' | 'red' | 'blue' | 'yellow' | 'gray' | 'indigo' | 'orange' }> = {
  purchase:        { label: 'Purchase',    variant: 'blue'   },
  sale:            { label: 'Sale',        variant: 'indigo' },
  adjustment_in:   { label: 'Adj In',      variant: 'green'  },
  adjustment_out:  { label: 'Adj Out',     variant: 'red'    },
  return_in:       { label: 'Return In',   variant: 'yellow' },
  opening:         { label: 'Opening',     variant: 'gray'   },
}

export default function InventoryDetail() {
  const { productId } = useParams<{ productId: string }>()
  const navigate  = useNavigate()
  const addToast  = useUIStore((s) => s.addToast)
  const utils     = trpc.useUtils()
  const id        = parseInt(productId ?? '0', 10)

  const [page, setPage]           = useState(1)
  const [adjustOpen, setAdjustOpen] = useState(false)

  const { data: product, isLoading: loadingProduct } = trpc.products.byId.useQuery(
    { id }, { enabled: id > 0 },
  )
  const { data: txData, isLoading: loadingTx } = trpc.inventory.transactions.useQuery(
    { page, perPage: 30, productId: id, search: '', sortBy: 'createdAt', sortDir: 'desc' },
    { enabled: id > 0 },
  )

  const txRows  = txData?.rows ?? []
  const txTotal = txData?.total ?? 0

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<AdjustForm>({
    resolver: zodResolver(adjustSchema),
    defaultValues: { type: 'adjustment_in' },
  })

  const adjustMut = trpc.products.adjust.useMutation({
    onSuccess: () => {
      utils.products.byId.invalidate({ id })
      utils.inventory.transactions.invalidate()
      setAdjustOpen(false)
      reset()
      addToast({ type: 'success', title: 'Stock adjusted' })
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const onSubmit = (d: AdjustForm) => {
    adjustMut.mutate({
      productId: id,
      type:      d.type,
      quantity:  parseFloat(d.quantity),
      notes:     d.notes,
    })
  }

  if (loadingProduct) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!product) return <div className="p-6 text-slate-400">Product not found.</div>

  const isLow = product.quantity <= (product.minStock ?? 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate('/inventory')} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1">
          <h2 className="text-xl font-bold text-white">{product.name}</h2>
          <p className="text-xs text-slate-500 font-mono">{product.sku}{product.barcode ? ` · ${product.barcode}` : ''}</p>
        </div>
        <button
          onClick={() => setAdjustOpen(true)}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
        >
          <ArrowUpDown size={16} /> Adjust Stock
        </button>
      </div>

      {/* Product stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400 mb-1">Current Stock</p>
          <p className={`text-3xl font-bold tabular-nums ${isLow ? 'text-yellow-400' : 'text-white'}`}>{product.quantity}</p>
          <p className="text-xs text-slate-500 mt-1">{product.unit}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400 mb-1">Min Stock Level</p>
          <p className="text-2xl font-bold text-slate-300 tabular-nums">{product.minStock ?? 0}</p>
          <p className="text-xs text-slate-500 mt-1">{isLow ? '⚠ Below minimum' : '✓ Adequate'}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400 mb-1">Cost Price</p>
          <p className="text-2xl font-bold text-white tabular-nums">{formatCurrency(product.costPrice ?? 0, 'Rs.')}</p>
          <p className="text-xs text-slate-500 mt-1">per {product.unit}</p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <p className="text-xs text-slate-400 mb-1">Stock Value</p>
          <p className="text-2xl font-bold text-indigo-400 tabular-nums">{formatCurrency((product.costPrice ?? 0) * product.quantity, 'Rs.')}</p>
          <p className="text-xs text-slate-500 mt-1">at cost</p>
        </div>
      </div>

      {/* Transaction history */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wide">Stock Movement History</h3>
          <span className="text-xs text-slate-500">{txTotal} transaction{txTotal !== 1 ? 's' : ''}</span>
        </div>

        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-900 border-b border-slate-800">
                <th className="text-left px-4 py-3 font-medium text-slate-400">Type</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Qty Change</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Balance After</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {loadingTx && (
                <tr><td colSpan={5} className="text-center py-12"><Spinner /></td></tr>
              )}
              {!loadingTx && txRows.length === 0 && (
                <tr><td colSpan={5}><EmptyState icon={Package} title="No transactions yet" message="Stock movements will appear here" /></td></tr>
              )}
              {txRows.map((row) => {
                const info = typeLabel[row.type] ?? { label: row.type, variant: 'gray' as const }
                return (
                  <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                    <td className="px-4 py-3"><Badge label={info.label} variant={info.variant} /></td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <span className={row.quantity > 0 ? 'text-emerald-400 font-medium' : 'text-red-400 font-medium'}>
                        {row.quantity > 0 ? '+' : ''}{row.quantity}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-300 font-medium">{row.balanceAfter}</td>
                    <td className="px-4 py-3 text-slate-400 text-xs">{fmtDateTime(row.createdAt)}</td>
                    <td className="px-4 py-3 text-slate-500 text-xs truncate max-w-[180px]">{row.notes ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {txTotal > 30 && (
          <Pagination page={page} perPage={30} total={txTotal} onPage={setPage} />
        )}
      </div>

      {/* Adjust Modal */}
      <Modal open={adjustOpen} onClose={() => { setAdjustOpen(false); reset() }} title={`Adjust Stock — ${product.name}`} size="sm">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="bg-slate-800/60 rounded-lg px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-slate-400">Current Stock</span>
            <span className={`text-xl font-bold tabular-nums ${isLow ? 'text-yellow-400' : 'text-white'}`}>{product.quantity} {product.unit}</span>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Adjustment Type *</label>
            <div className="grid grid-cols-2 gap-2">
              {(['adjustment_in', 'adjustment_out'] as const).map((t) => (
                <label key={t} className="flex items-center gap-2 p-3 rounded-lg border border-slate-700 cursor-pointer hover:border-indigo-500 transition-colors">
                  <input type="radio" {...register('type')} value={t} className="accent-indigo-500" />
                  <span className="text-sm text-slate-300">{t === 'adjustment_in' ? '📥 Stock In' : '📤 Stock Out'}</span>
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
            <button type="button" onClick={() => { setAdjustOpen(false); reset() }} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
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
