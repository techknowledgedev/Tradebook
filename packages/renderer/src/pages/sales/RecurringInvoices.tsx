import { useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Plus, Trash2, RotateCcw, Power, RefreshCcw } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, fmtDate, todayISO } from '@tradebook/shared'
import Spinner from '@/components/ui/Spinner'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Modal from '@/components/ui/Modal'
import { useLicense, hasFeature } from '@/hooks/useLicense'

// ── Form schema ───────────────────────────────────────────────────────────────
const itemSchema = z.object({
  productName:    z.string().min(1, 'Required'),
  sku:            z.string().default(''),
  unit:           z.string().default('pcs'),
  quantity:       z.number().positive('Must be > 0'),
  sellingPrice:   z.number().int().min(0),  // rupees as float string → parsed to paisa below
  discountAmount: z.number().int().min(0).default(0),
  taxRate:        z.number().int().min(0).max(10000).default(0),
  hsnCode:        z.string().default(''),
})

const formSchema = z.object({
  customerId:  z.number().int().positive('Select a customer'),
  frequency:   z.enum(['daily', 'weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date'),
  endDate:     z.string().optional(),
  items:       z.array(itemSchema).min(1, 'Add at least one item'),
})
type FormValues = z.infer<typeof formSchema>

// ── Badge helper ──────────────────────────────────────────────────────────────
function FreqBadge({ freq }: { freq: string }) {
  const colors: Record<string, string> = {
    daily:     'text-sky-400 bg-sky-900/30 border-sky-800/40',
    weekly:    'text-violet-400 bg-violet-900/30 border-violet-800/40',
    monthly:   'text-indigo-400 bg-indigo-900/30 border-indigo-800/40',
    quarterly: 'text-amber-400 bg-amber-900/30 border-amber-800/40',
    yearly:    'text-emerald-400 bg-emerald-900/30 border-emerald-800/40',
  }
  return (
    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border capitalize ${colors[freq] ?? ''}`}>
      {freq}
    </span>
  )
}

export default function RecurringInvoices() {
  const { payload: licensePay } = useLicense()
  const addToast = useUIStore((s) => s.addToast)
  const isUnlocked = hasFeature(licensePay, 'recurring')

  const [showCreate, setShowCreate] = useState(false)
  const [deleteId,   setDeleteId]   = useState<number | null>(null)

  const utils = trpc.useUtils()

  const { data: schedules = [], isLoading } = trpc.recurring.list.useQuery(undefined, {
    enabled: isUnlocked,
  })
  const { data: customersData } = trpc.customers.list.useQuery(
    { page: 1, perPage: 500, search: '', sortBy: 'name', sortDir: 'asc' },
    { enabled: isUnlocked },
  )
  const customers = customersData?.rows ?? []

  const createMut = trpc.recurring.create.useMutation({
    onSuccess: () => {
      utils.recurring.list.invalidate()
      setShowCreate(false)
      addToast({ type: 'success', title: 'Recurring schedule created' })
    },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const toggleMut = trpc.recurring.toggle.useMutation({
    onSuccess: () => utils.recurring.list.invalidate(),
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.recurring.delete.useMutation({
    onSuccess: () => { utils.recurring.list.invalidate(); setDeleteId(null) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const processMut = trpc.recurring.processDue.useMutation({
    onSuccess: (r) => addToast({ type: 'success', title: `Processed: ${r.generated} invoice(s) generated` }),
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const { register, handleSubmit, control, reset: resetForm, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      frequency:   'monthly',
      nextDueDate: todayISO(),
      items:       [{ productName: '', sku: '', unit: 'pcs', quantity: 1, sellingPrice: 0, discountAmount: 0, taxRate: 0, hsnCode: '' }],
    },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const onSubmit = (d: FormValues) => {
    createMut.mutate({
      ...d,
      endDate: d.endDate || undefined,
    })
  }

  if (!isUnlocked) {
    return (
      <div className="flex flex-col items-center justify-center h-80 gap-4">
        <div className="w-16 h-16 rounded-2xl bg-indigo-950/50 border border-indigo-700/30 flex items-center justify-center">
          <RotateCcw className="w-8 h-8 text-indigo-400" />
        </div>
        <div className="text-center">
          <h3 className="text-lg font-semibold text-white mb-1">Recurring Invoices</h3>
          <p className="text-sm text-slate-400">Automate repeat billing with a premium license.</p>
          <p className="text-xs text-slate-500 mt-1">Go to Settings → License to activate.</p>
        </div>
      </div>
    )
  }

  const totalRevenue = schedules.reduce((s, r) => {
    const items = r.items
    const sub = items.reduce((a, i) => a + i.sellingPrice * i.quantity - i.discountAmount, 0)
    return s + sub
  }, 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Recurring Invoices</h2>
          <p className="text-sm text-slate-400 mt-0.5">Automate repeat billing — invoices are generated on each due date</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => processMut.mutate()}
            disabled={processMut.isPending}
            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-400 bg-amber-950/30 hover:bg-amber-900/30 rounded-lg border border-amber-800/40 transition-colors disabled:opacity-50"
            title="Manually run due schedules now"
          >
            {processMut.isPending ? <Spinner size={14} /> : <RefreshCcw size={14} />}
            Run Due Now
          </button>
          <button
            onClick={() => { resetForm(); setShowCreate(true) }}
            className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors"
          >
            <Plus size={15} /> New Schedule
          </button>
        </div>
      </div>

      {/* Stats strip */}
      {schedules.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-400">Active Schedules</p>
            <p className="text-2xl font-bold text-white mt-1">{schedules.filter((s) => s.isActive).length}</p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-400">Total Schedules</p>
            <p className="text-2xl font-bold text-white mt-1">{schedules.length}</p>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <p className="text-xs text-slate-400">Recurring Revenue / Cycle</p>
            <p className="text-2xl font-bold text-indigo-400 mt-1 tabular-nums">{formatCurrency(totalRevenue, 'Rs.')}</p>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : schedules.length === 0 ? (
          <div className="py-16 text-center">
            <RotateCcw size={32} className="text-slate-700 mx-auto mb-3" />
            <p className="text-slate-400 text-sm">No recurring schedules yet</p>
            <p className="text-slate-600 text-xs mt-1">Click "New Schedule" to automate repeat billing</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-3 text-slate-400 font-medium">Customer</th>
                <th className="text-left px-4 py-3 text-slate-400 font-medium">Frequency</th>
                <th className="text-left px-4 py-3 text-slate-400 font-medium">Next Due</th>
                <th className="text-left px-4 py-3 text-slate-400 font-medium">End Date</th>
                <th className="text-right px-4 py-3 text-slate-400 font-medium">Amount</th>
                <th className="text-center px-4 py-3 text-slate-400 font-medium">Status</th>
                <th className="text-right px-4 py-3 text-slate-400 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {schedules.map((s) => {
                const amt = s.items.reduce((a, i) => a + i.sellingPrice * i.quantity - i.discountAmount, 0)
                return (
                  <tr key={s.id} className={`transition-colors hover:bg-slate-800/40 ${!s.isActive ? 'opacity-50' : ''}`}>
                    <td className="px-4 py-3 text-white font-medium">{s.customerName ?? '—'}</td>
                    <td className="px-4 py-3"><FreqBadge freq={s.frequency} /></td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums">{fmtDate(s.nextDueDate)}</td>
                    <td className="px-4 py-3 text-slate-400 tabular-nums">{s.endDate ? fmtDate(s.endDate) : '—'}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-indigo-300 font-medium">{formatCurrency(amt, 'Rs.')}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${s.isActive ? 'text-emerald-400 bg-emerald-900/30 border-emerald-800/40' : 'text-slate-500 bg-slate-800/50 border-slate-700/40'}`}>
                        {s.isActive ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => toggleMut.mutate({ id: s.id })}
                          className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition-colors"
                          title={s.isActive ? 'Pause schedule' : 'Resume schedule'}
                        >
                          <Power size={14} />
                        </button>
                        <button
                          onClick={() => setDeleteId(s.id)}
                          className="p-1.5 text-rose-400 hover:text-rose-300 rounded-lg hover:bg-rose-950/30 transition-colors"
                          title="Delete schedule"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Create modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New Recurring Schedule">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 p-1">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Customer *</label>
              <select {...register('customerId', { valueAsNumber: true })} className="input w-full">
                <option value={0}>— Select customer —</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {errors.customerId && <p className="text-red-400 text-xs mt-1">{errors.customerId.message}</p>}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Frequency *</label>
              <select {...register('frequency')} className="input w-full">
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">First Due Date *</label>
              <input {...register('nextDueDate')} type="date" className="input w-full" />
              {errors.nextDueDate && <p className="text-red-400 text-xs mt-1">{errors.nextDueDate.message}</p>}
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">End Date (optional)</label>
              <input {...register('endDate')} type="date" className="input w-full" />
            </div>
          </div>

          {/* Items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Items *</label>
              <button
                type="button"
                onClick={() => append({ productName: '', sku: '', unit: 'pcs', quantity: 1, sellingPrice: 0, discountAmount: 0, taxRate: 0, hsnCode: '' })}
                className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
              >
                <Plus size={12} /> Add item
              </button>
            </div>
            <div className="space-y-2">
              {fields.map((field, i) => (
                <div key={field.id} className="grid grid-cols-12 gap-2 items-start bg-slate-800/50 rounded-lg p-2">
                  <div className="col-span-4">
                    {i === 0 && <p className="text-[10px] text-slate-500 mb-1">Product</p>}
                    <input {...register(`items.${i}.productName`)} placeholder="Product name" className="input w-full text-xs" />
                  </div>
                  <div className="col-span-2">
                    {i === 0 && <p className="text-[10px] text-slate-500 mb-1">Qty</p>}
                    <input {...register(`items.${i}.quantity`, { valueAsNumber: true })} type="number" min="0.01" step="0.01" placeholder="1" className="input w-full text-xs" />
                  </div>
                  <div className="col-span-3">
                    {i === 0 && <p className="text-[10px] text-slate-500 mb-1">Price (Rs.)</p>}
                    <input {...register(`items.${i}.sellingPrice`, { valueAsNumber: true })} type="number" min="0" placeholder="0" className="input w-full text-xs" />
                  </div>
                  <div className="col-span-2">
                    {i === 0 && <p className="text-[10px] text-slate-500 mb-1">Tax %</p>}
                    <input {...register(`items.${i}.taxRate`, { valueAsNumber: true })} type="number" min="0" max="100" placeholder="0" className="input w-full text-xs" />
                  </div>
                  <div className="col-span-1 flex justify-center pt-1">
                    {i === 0 && <p className="text-[10px] text-slate-500 mb-1 invisible">X</p>}
                    {fields.length > 1 && (
                      <button type="button" onClick={() => remove(i)} className="text-rose-400 hover:text-rose-300 mt-1">
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {errors.items && <p className="text-red-400 text-xs">{errors.items.message}</p>}
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-slate-400 hover:text-white transition-colors">
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMut.isPending}
              className="flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
            >
              {createMut.isPending && <Spinner size={14} />}
              Create Schedule
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Recurring Schedule"
        message="This will permanently remove the recurring schedule. Invoices already generated will not be affected."
        onConfirm={() => deleteId !== null && deleteMut.mutate({ id: deleteId })}
        onCancel={() => setDeleteId(null)}
        loading={deleteMut.isPending}
      />
    </div>
  )
}
