import { useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useForm, useFieldArray, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, parseAmount } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'

const returnItemSchema = z.object({
  productId:   z.number().int().positive().optional(),
  productName: z.string().min(1),
  sku:         z.string().min(1),
  unit:        z.string().default('pcs'),
  quantity:    z.string().min(1),
  unitPrice:   z.string().min(1),
  maxQty:      z.number().default(0),
})

const returnSchema = z.object({
  returnDate: z.string().min(1, 'Required'),
  reason:     z.string().max(500).default(''),
  notes:      z.string().max(1000).default(''),
  items:      z.array(returnItemSchema).min(1, 'Select at least one item'),
})
type ReturnForm = z.infer<typeof returnSchema>

export default function SaleReturn() {
  const { id } = useParams<{ id: string }>()
  const navigate   = useNavigate()
  const addToast   = useUIStore((s) => s.addToast)
  const invoiceId  = parseInt(id ?? '0', 10)
  const utils      = trpc.useUtils()

  const { data: invoice, isLoading } = trpc.saleInvoices.byId.useQuery(
    { id: invoiceId }, { enabled: invoiceId > 0 },
  )

  const today = new Date().toISOString().slice(0, 10)

  const { register, handleSubmit, control, setValue, formState: { errors, isSubmitting } } = useForm<ReturnForm>({
    resolver: zodResolver(returnSchema),
    defaultValues: { returnDate: today, items: [] },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })
  const watchItems = useWatch({ control, name: 'items' })

  // Initialize items from invoice once loaded
  const [initialized, setInitialized] = useState(false)
  if (invoice && !initialized) {
    setInitialized(true)
    invoice.items.forEach((item) => {
      append({
        productId:   item.productId ?? undefined,
        productName: item.productName,
        sku:         item.sku,
        unit:        item.unit,
        quantity:    '0',
        unitPrice:   String(item.sellingPrice / 100),
        maxQty:      item.quantity,
      })
    })
  }

  const totalReturn = (watchItems ?? []).reduce((s, item) => {
    const q = parseFloat(item?.quantity || '0')
    const p = parseAmount(item?.unitPrice || '0')
    return s + q * p
  }, 0)

  const createMut = trpc.saleReturns.create.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Return / credit note created' })
      utils.saleInvoices.byId.invalidate({ id: invoiceId })
      navigate(`/sales/${invoiceId}`)
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const onSubmit = (d: ReturnForm) => {
    const validItems = d.items.filter((item) => parseFloat(item.quantity) > 0)
    if (validItems.length === 0) {
      addToast({ type: 'error', title: 'No items to return', message: 'Enter a quantity > 0 for at least one item.' })
      return
    }
    createMut.mutate({
      invoiceId,
      returnDate: d.returnDate,
      reason:     d.reason,
      notes:      d.notes,
      items: validItems.map((item) => ({
        productId:   item.productId,
        productName: item.productName,
        sku:         item.sku,
        unit:        item.unit,
        quantity:    parseFloat(item.quantity),
        unitPrice:   parseAmount(item.unitPrice),
      })),
    })
  }

  if (isLoading) return <div className="flex items-center justify-center h-64"><Spinner size={32} /></div>
  if (!invoice)  return <div className="p-6 text-slate-400">Invoice not found.</div>

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(`/sales/${invoiceId}`)} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800">
          <ArrowLeft size={18} />
        </button>
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <RotateCcw size={18} className="text-amber-400" />
            Create Return / Credit Note
          </h2>
          <p className="text-sm text-slate-400">For invoice {invoice.invoiceNo} · {fmtDate(invoice.invoiceDate)}</p>
        </div>
      </div>

      <div className="bg-amber-900/20 border border-amber-800/40 rounded-xl p-4 text-sm text-amber-300">
        Enter the <strong>quantity to return</strong> for each item. Items with 0 quantity will be skipped.
        Inventory will be restored automatically.
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Return Date *</label>
            <input {...register('returnDate')} type="date" className="input w-full" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Reason</label>
            <input {...register('reason')} className="input w-full" placeholder="e.g. Defective, wrong item" />
          </div>
        </div>

        {/* Line items */}
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Product</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Sold</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Return Qty</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Unit Price</th>
                <th className="text-right px-4 py-3 font-medium text-slate-400">Return Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {fields.map((field, i) => {
                const watchItem = watchItems?.[i]
                const lineTotal = Math.round(parseFloat(watchItem?.quantity || '0') * parseAmount(watchItem?.unitPrice || '0'))
                return (
                  <tr key={field.id} className={lineTotal > 0 ? 'bg-amber-950/20' : ''}>
                    <td className="px-4 py-3">
                      <p className="text-white">{field.productName}</p>
                      <p className="text-xs text-slate-500">{field.sku}</p>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-400 text-xs">
                      {field.maxQty} {field.unit}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        {...register(`items.${i}.quantity`)}
                        type="number"
                        step="0.01"
                        min="0"
                        max={field.maxQty}
                        className="input w-20 text-right text-sm"
                      />
                    </td>
                    <td className="px-4 py-3 text-right text-slate-300 text-xs tabular-nums">
                      {formatCurrency(parseAmount(field.unitPrice) , 'Rs.')}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">
                      <span className={lineTotal > 0 ? 'text-amber-400' : 'text-slate-600'}>
                        {formatCurrency(lineTotal, 'Rs.')}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="bg-slate-900 border-t border-slate-800">
              <tr>
                <td colSpan={4} className="px-4 py-3 text-right font-semibold text-slate-300 text-sm">
                  Total Return Amount
                </td>
                <td className="px-4 py-3 text-right font-bold text-amber-400 tabular-nums">
                  {formatCurrency(Math.round(totalReturn), 'Rs.')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
          <textarea {...register('notes')} rows={2} className="input w-full resize-none" placeholder="Additional notes…" />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={() => navigate(`/sales/${invoiceId}`)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
            Cancel
          </button>
          <button type="submit" disabled={isSubmitting || createMut.isPending} className="flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-500 rounded-lg transition-colors disabled:opacity-50">
            {(isSubmitting || createMut.isPending) && <Spinner size={14} />}
            <RotateCcw size={15} /> Create Return
          </button>
        </div>
      </form>
    </div>
  )
}
