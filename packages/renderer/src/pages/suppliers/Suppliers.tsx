import { useState, useCallback } from 'react'
import { useNavigate }           from 'react-router-dom'
import { useForm }              from 'react-hook-form'
import { zodResolver }          from '@hookform/resolvers/zod'
import { z }                    from 'zod'
import { Plus, Pencil, Trash2, Truck, BookOpen, CreditCard } from 'lucide-react'
import { trpc }                 from '@/trpc'
import { useUIStore }           from '@/stores/ui.store'
import { formatCurrency }       from '@tradebook/shared'
import Modal          from '@/components/ui/Modal'
import ConfirmDialog  from '@/components/ui/ConfirmDialog'
import Pagination     from '@/components/ui/Pagination'
import SearchInput    from '@/components/ui/SearchInput'
import Badge          from '@/components/ui/Badge'
import EmptyState     from '@/components/ui/EmptyState'
import Spinner        from '@/components/ui/Spinner'

const formSchema = z.object({
  name:              z.string().min(1, 'Name required').max(100),
  companyName:       z.string().min(1, 'Company name required').max(100),
  phone:             z.string().max(30).default(''),
  phone2:            z.string().max(30).default(''),
  email:             z.string().email().max(100).or(z.literal('')).default(''),
  address:           z.string().max(500).default(''),
  city:              z.string().max(100).default(''),
  taxId:             z.string().max(50).default(''),
  creditLimit:       z.number().int().min(0).default(0),
  creditDays:        z.number().int().min(0).default(0),
  openingBalance:    z.number().int().default(0),
  notes:             z.string().max(1000).default(''),
  // Bank details
  bankName:          z.string().max(100).default(''),
  bankAccountNumber: z.string().max(50).default(''),
  bankIfscCode:      z.string().max(20).default(''),
  bankBranch:        z.string().max(100).default(''),
})
type FormData = z.infer<typeof formSchema>

export default function Suppliers() {
  const navigate = useNavigate()
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()

  const [page, setPage]     = useState(1)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen]       = useState(false)
  const [editId, setEditId]             = useState<number | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)

  const { data, isLoading } = trpc.suppliers.list.useQuery({ page, perPage: 20, search, sortBy: 'name', sortDir: 'asc' })

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<FormData>({ resolver: zodResolver(formSchema) })

  const createMut = trpc.suppliers.create.useMutation({
    onSuccess: () => { utils.suppliers.list.invalidate(); closeModal(); addToast({ type: 'success', title: 'Supplier created' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const updateMut = trpc.suppliers.update.useMutation({
    onSuccess: () => { utils.suppliers.list.invalidate(); closeModal(); addToast({ type: 'success', title: 'Supplier updated' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.suppliers.delete.useMutation({
    onSuccess: () => { utils.suppliers.list.invalidate(); setDeleteTarget(null); addToast({ type: 'success', title: 'Supplier deleted' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const closeModal = () => { setModalOpen(false); setEditId(null); reset() }

  const openCreate = () => {
    reset({ companyName: '', phone: '', phone2: '', email: '', address: '', city: '', taxId: '', creditLimit: 0, creditDays: 0, openingBalance: 0, notes: '', bankName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '' })
    setEditId(null); setModalOpen(true)
  }

  const openEdit = (row: NonNullable<typeof data>['rows'][number]) => {
    reset({
      name: row.name,
      companyName: row.companyName ?? '',
      phone: row.phone ?? '',
      phone2: (row as Record<string, unknown>).phone2 as string ?? '',
      email: row.email ?? '',
      address: row.address ?? '',
      city: row.city ?? '',
      taxId: (row as Record<string, unknown>).taxId as string ?? '',
      creditLimit: (row.creditLimit ?? 0) / 100,
      creditDays: row.creditDays ?? 0,
      openingBalance: (row.openingBalance ?? 0) / 100,
      notes: row.notes ?? '',
      bankName: (row as Record<string, unknown>).bankName as string ?? '',
      bankAccountNumber: (row as Record<string, unknown>).bankAccountNumber as string ?? '',
      bankIfscCode: (row as Record<string, unknown>).bankIfscCode as string ?? '',
      bankBranch: (row as Record<string, unknown>).bankBranch as string ?? '',
    })
    setEditId(row.id); setModalOpen(true)
  }

  const onSubmit = useCallback((d: FormData) => {
    // Convert rupee amounts back to paisa for storage
    const payload = {
      ...d,
      creditLimit:    Math.round(d.creditLimit * 100),
      openingBalance: Math.round(d.openingBalance * 100),
    }
    if (editId) updateMut.mutate({ id: editId, ...payload })
    else        createMut.mutate(payload)
  }, [editId, createMut, updateMut])

  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div><h2 className="text-xl font-bold text-white">Suppliers</h2><p className="text-sm text-slate-400 mt-0.5">{total} suppliers</p></div>
        <button onClick={openCreate} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
          <Plus size={16} /> Add Supplier
        </button>
      </div>

      <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Search suppliers…" className="w-64" />

      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Name</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Phone</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">City</th>
              <th className="text-right px-4 py-3 font-medium text-slate-400">Balance</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={6} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && (
              <tr><td colSpan={6}><EmptyState icon={Truck} title="No suppliers yet" message="Add your first supplier" action={<button onClick={openCreate} className="text-sm text-indigo-400 hover:text-indigo-300">Add Supplier</button>} /></td></tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                <td className="px-4 py-3">
                  <p className="font-medium text-white">{row.name}</p>
                  {row.companyName && <p className="text-xs text-slate-500">{row.companyName}</p>}
                </td>
                <td className="px-4 py-3 text-slate-300">{row.phone || '—'}</td>
                <td className="px-4 py-3 text-slate-300">{row.city || '—'}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  <span className={row.balance > 0 ? 'text-red-400' : 'text-slate-300'}>{formatCurrency(row.balance, '₹')}</span>
                </td>
                <td className="px-4 py-3 text-center"><Badge label={row.isActive ? 'Active' : 'Inactive'} variant={row.isActive ? 'green' : 'gray'} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button onClick={() => navigate(`/suppliers/${row.id}/ledger`)} className="p-1.5 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-800 transition-colors" title="Ledger"><BookOpen size={14} /></button>
                    <button onClick={() => openEdit(row)} className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"><Pencil size={14} /></button>
                    <button onClick={() => setDeleteTarget(row.id)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 20 && <Pagination page={page} perPage={20} total={total} onPage={setPage} />}

      <Modal open={modalOpen} onClose={closeModal} title={editId ? 'Edit Supplier' : 'New Supplier'} size="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Basic info */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Contact Information</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Name *</label>
                <input {...register('name')} className="input w-full" placeholder="Contact person" />
                {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Company *</label>
                <input {...register('companyName')} className="input w-full" placeholder="Business name" />
                {errors.companyName && <p className="text-red-400 text-xs mt-1">{errors.companyName.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Phone</label>
                <input {...register('phone')} className="input w-full" placeholder="+91 98765 43210" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Phone 2</label>
                <input {...register('phone2')} className="input w-full" placeholder="Alternate number" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Email</label>
                <input {...register('email')} type="email" className="input w-full" placeholder="supplier@example.com" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">GST / Tax ID</label>
                <input {...register('taxId')} className="input w-full" placeholder="e.g. 29ABCDE1234F1Z5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">City</label>
                <input {...register('city')} className="input w-full" placeholder="City" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Address</label>
                <input {...register('address')} className="input w-full" placeholder="Street address" />
              </div>
            </div>
          </div>

          {/* Credit terms */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Credit &amp; Balance</p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Credit Limit (₹)</label>
                <input {...register('creditLimit', { valueAsNumber: true })} type="number" min="0" step="0.01" className="input w-full" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Credit Days</label>
                <input {...register('creditDays', { valueAsNumber: true })} type="number" min="0" className="input w-full" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Opening Balance (₹)</label>
                <input {...register('openingBalance', { valueAsNumber: true })} type="number" step="0.01" className="input w-full" />
              </div>
            </div>
          </div>

          {/* Bank details */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <CreditCard size={13} className="text-indigo-400" />
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Bank Details</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Bank Name</label>
                <input {...register('bankName')} className="input w-full" placeholder="e.g. State Bank of India" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Branch</label>
                <input {...register('bankBranch')} className="input w-full" placeholder="Branch name" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Account Number</label>
                <input {...register('bankAccountNumber')} className="input w-full" placeholder="Account number" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">IFSC Code</label>
                <input {...register('bankIfscCode')} className="input w-full" placeholder="e.g. SBIN0001234" />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
            <textarea {...register('notes')} rows={2} className="input w-full resize-none" placeholder="Any additional notes..." />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-slate-800">
            <button type="button" onClick={closeModal} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={isSubmitting || createMut.isPending || updateMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
              {(isSubmitting || createMut.isPending || updateMut.isPending) && <Spinner size={14} />}
              {editId ? 'Save Changes' : 'Create Supplier'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate({ id: deleteTarget })}
        loading={deleteMut.isPending}
      />
    </div>
  )
}


