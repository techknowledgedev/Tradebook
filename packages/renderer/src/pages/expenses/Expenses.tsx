import { useState } from 'react'
import { useForm }  from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }        from 'zod'
import { Plus, Trash2, Receipt, Paperclip } from 'lucide-react'
import { trpc }     from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency, parseAmount, fmtDate, todayISO, firstDayOfMonth } from '@tradebook/shared'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Pagination    from '@/components/ui/Pagination'
import EmptyState    from '@/components/ui/EmptyState'
import Spinner       from '@/components/ui/Spinner'
import Modal         from '@/components/ui/Modal'
import AttachmentPanel from '@/components/ui/AttachmentPanel'


const categorySchema = z.object({
  name:  z.string().min(1, 'Required').max(100),
  color: z.string().default('#6366f1'),
})
type CategoryForm = z.infer<typeof categorySchema>

// Server schema: categoryId?, description, amount(int), paidAt, method, reference
const expenseSchema = z.object({
  categoryId:  z.number().int().positive({ message: 'Select a category' }),
  description: z.string().min(1, 'Required').max(200),
  amount:      z.string().min(1),
  paidAt:      z.string().min(1, 'Required'),
  method:      z.enum(['cash', 'card', 'bank_transfer', 'cheque']).default('cash'),
  reference:   z.string().max(100).default(''),
})
type ExpenseForm = z.infer<typeof expenseSchema>

const COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#8b5cf6', '#14b8a6']

export default function Expenses() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()

  const [page, setPage]     = useState(1)
  const [dateFrom, setDateFrom] = useState(firstDayOfMonth())
  const [dateTo,   setDateTo]   = useState(todayISO())
  const [catFilter, setCatFilter] = useState<number | undefined>()
  const [showAdd, setShowAdd]   = useState(false)
  const [showCat, setShowCat]   = useState(false)
  const [delTarget, setDelTarget] = useState<number | null>(null)
  const [attachTarget, setAttachTarget] = useState<{ id: number; description: string } | null>(null)

  // Server uses from/to (reportDateRangeSchema merged with paginationSchema)
  const { data, isLoading } = trpc.expenses.list.useQuery({ page, perPage: 20, from: dateFrom, to: dateTo })
  // categories.list takes no input
  const { data: cats = [] }   = trpc.expenses.categories.list.useQuery()
  // Category filter is client-side only
  const allRows = data?.rows ?? []
  const rows    = catFilter ? allRows.filter((r) => r.categoryId === catFilter) : allRows
  const total   = data?.total ?? 0

  const expForm = useForm<ExpenseForm>({ resolver: zodResolver(expenseSchema), defaultValues: { paidAt: todayISO(), method: 'cash' } })
  const catForm = useForm<CategoryForm>({ resolver: zodResolver(categorySchema), defaultValues: { color: '#6366f1' } })

  const createExp = trpc.expenses.create.useMutation({
    onSuccess: () => { utils.expenses.list.invalidate(); setShowAdd(false); expForm.reset({ paidAt: todayISO(), method: 'cash' }); addToast({ type: 'success', title: 'Expense recorded' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const createCat = trpc.expenses.categories.create.useMutation({
    onSuccess: () => { utils.expenses.categories.list.invalidate(); catForm.reset({ color: '#6366f1' }); addToast({ type: 'success', title: 'Category added' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteExp = trpc.expenses.delete.useMutation({
    onSuccess: () => { utils.expenses.list.invalidate(); setDelTarget(null); addToast({ type: 'success', title: 'Expense deleted' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const grandTotal = rows.reduce((s, r) => s + r.amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div><h2 className="text-xl font-bold text-white">Expenses</h2><p className="text-sm text-slate-400 mt-0.5">Total: {formatCurrency(grandTotal, '₹')}</p></div>
        <div className="flex gap-2">
          <button onClick={() => setShowCat(true)} className="px-3 py-2 text-sm text-slate-300 hover:text-white border border-slate-700 rounded-lg hover:border-slate-600 transition-colors">Categories</button>
          <button onClick={() => setShowAdd(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
            <Plus size={16} /> Add Expense
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">From</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="input text-xs" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">To</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="input text-xs" />
        </div>
        <select value={catFilter ?? ''} onChange={(e) => setCatFilter(e.target.value ? Number(e.target.value) : undefined)} className="input text-xs">
          <option value="">All categories</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>

      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Date</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Description</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Category</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Method</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Amount</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={6} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && <tr><td colSpan={6}><EmptyState icon={Receipt} title="No expenses in this period" /></td></tr>}
            {rows.map((row) => {
              const cat = cats.find((c) => c.id === row.categoryId)
              return (
                <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                  <td className="px-4 py-3 text-slate-300">{fmtDate(row.paidAt)}</td>
                  <td className="px-4 py-3 text-white">{row.description}</td>
                  <td className="px-4 py-3">
                    {cat && (
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-indigo-500" />
                        <span className="text-slate-300 text-xs">{cat.name}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-400 text-xs capitalize">{row.method?.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-right tabular-nums font-medium text-white">{formatCurrency(row.amount, '₹')}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button title="Attachments" onClick={() => setAttachTarget({ id: row.id, description: row.description })} className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors"><Paperclip size={14} /></button>
                      <button onClick={() => setDelTarget(row.id)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"><Trash2 size={14} /></button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {total > 20 && <Pagination page={page} perPage={20} total={total} onPage={setPage} />}

      {/* Attachments modal (bill photos / receipts) */}
      {attachTarget && (
        <Modal open onClose={() => setAttachTarget(null)} title={`Attachments — ${attachTarget.description}`} size="md">
          <AttachmentPanel entity="expense" entityId={attachTarget.id} />
        </Modal>
      )}

      {/* Add Expense Panel */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowAdd(false)} />
          <div className="relative ml-auto h-full w-full max-w-md bg-slate-900 border-l border-slate-800 p-6 overflow-y-auto">
            <h3 className="text-lg font-semibold text-white mb-5">Add Expense</h3>
            <form onSubmit={expForm.handleSubmit((d) => createExp.mutate({ categoryId: Number(d.categoryId), description: d.description, amount: parseAmount(d.amount), paidAt: d.paidAt, method: d.method, reference: d.reference }))} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Category *</label>
                <select {...expForm.register('categoryId', { setValueAs: Number })} className="input w-full">
                  <option value="">Select category…</option>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                {expForm.formState.errors.categoryId && <p className="text-red-400 text-xs mt-1">{expForm.formState.errors.categoryId.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Description *</label>
                <input {...expForm.register('description')} className="input w-full" />
                {expForm.formState.errors.description && <p className="text-red-400 text-xs mt-1">{expForm.formState.errors.description.message}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Amount *</label>
                  <input {...expForm.register('amount')} type="number" step="0.01" min="0" className="input w-full" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Date *</label>
                  <input {...expForm.register('paidAt')} type="date" className="input w-full" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Payment Method</label>
                  <select {...expForm.register('method')} className="input w-full">
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="cheque">Cheque</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">Reference</label>
                  <input {...expForm.register('reference')} className="input w-full" placeholder="Receipt #" />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowAdd(false)} className="flex-1 px-4 py-2 text-sm text-slate-300 hover:text-white border border-slate-700 rounded-lg transition-colors">Cancel</button>
                <button type="submit" disabled={createExp.isPending} className="flex-1 flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
                  {createExp.isPending && <Spinner size={14} />} Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Categories Panel */}
      {showCat && (
        <div className="fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60" onClick={() => setShowCat(false)} />
          <div className="relative ml-auto h-full w-full max-w-sm bg-slate-900 border-l border-slate-800 p-6 overflow-y-auto">
            <h3 className="text-lg font-semibold text-white mb-5">Expense Categories</h3>
            <div className="space-y-2 mb-6">
              {cats.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-slate-800">
                  <span className="w-3 h-3 rounded-full flex-shrink-0 bg-indigo-500" />
                  <span className="text-sm text-white">{c.name}</span>
                </div>
              ))}
              {cats.length === 0 && <p className="text-slate-500 text-sm">No categories yet</p>}
            </div>
            <h4 className="text-sm font-medium text-slate-300 mb-3">New Category</h4>
            <form onSubmit={catForm.handleSubmit((d) => createCat.mutate(d))} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Name *</label>
                <input {...catForm.register('name')} className="input w-full" />
                {catForm.formState.errors.name && <p className="text-red-400 text-xs mt-1">{catForm.formState.errors.name.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-2">Color</label>
                <div className="flex gap-2 flex-wrap">
                  {COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => catForm.setValue('color', c)}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${catForm.watch('color') === c ? 'border-white scale-110' : 'border-transparent'}`}
                      style={{ background: c }}
                    />
                  ))}
                </div>
              </div>
              <button type="submit" disabled={createCat.isPending} className="flex items-center gap-2 w-full justify-center px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
                {createCat.isPending && <Spinner size={14} />} Add Category
              </button>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={delTarget !== null}
        onCancel={() => setDelTarget(null)}
        onConfirm={() => delTarget && deleteExp.mutate({ id: delTarget })}
        loading={deleteExp.isPending}
        title="Delete Expense?"
        message="This action cannot be undone."
      />
    </div>
  )
}


