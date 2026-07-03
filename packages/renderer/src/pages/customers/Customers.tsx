import { useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm }  from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }        from 'zod'
import { Plus, Pencil, Trash2, Users, BookOpen, Upload, CreditCard } from 'lucide-react'
import { trpc }     from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { formatCurrency } from '@tradebook/shared'
import Modal         from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Pagination    from '@/components/ui/Pagination'
import Badge         from '@/components/ui/Badge'
import EmptyState    from '@/components/ui/EmptyState'
import Spinner       from '@/components/ui/Spinner'
import SearchInput   from '@/components/ui/SearchInput'
import { Button, PageHeader } from '@/components/ui/Design'
import { parseCsv }  from '@/utils/csvParse'
import { useLicense, hasFeature } from '@/hooks/useLicense'

const customerSchema = z.object({
  name:              z.string().min(1, 'Name is required').max(200),
  companyName:       z.string().max(100).default(''),
  phone:             z.string().max(30).default(''),
  phone2:            z.string().max(30).default(''),
  email:             z.string().email().or(z.literal('')).default(''),
  address:           z.string().max(500).default(''),
  city:              z.string().max(100).default(''),
  taxId:             z.string().max(50).default(''),
  panNumber:         z.string().max(20).default(''),
  customerType:      z.enum(['retail', 'wholesale', 'vip']).default('retail'),
  notes:             z.string().max(1000).default(''),
  // Bank details
  bankName:          z.string().max(100).default(''),
  bankAccountNumber: z.string().max(50).default(''),
  bankIfscCode:      z.string().max(20).default(''),
  bankBranch:        z.string().max(100).default(''),
})
type CustomerForm = z.infer<typeof customerSchema>

const BLANK: CustomerForm = {
  name: '', companyName: '', phone: '', phone2: '', email: '',
  address: '', city: '', taxId: '', panNumber: '', customerType: 'retail', notes: '',
  bankName: '', bankAccountNumber: '', bankIfscCode: '', bankBranch: '',
}

export default function Customers() {
  const navigate = useNavigate()
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()
  const { payload: licensePay } = useLicense()

  const [page,   setPage]   = useState(1)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<{ id: number } & CustomerForm | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null)
  const [importPreview, setImportPreview] = useState<CustomerForm[] | null>(null)
  const [importError,   setImportError]   = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const { data, isLoading } = trpc.customers.list.useQuery({ page, perPage: 20, search, sortBy: 'name', sortDir: 'asc' })
  const rows  = data?.rows ?? []
  const total = data?.total ?? 0

  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<CustomerForm>({ resolver: zodResolver(customerSchema), defaultValues: BLANK })

  function openCreate() { reset(BLANK); setCreating(true) }
  function openEdit(row: typeof rows[number]) {
    reset({
      name: row.name, companyName: row.companyName ?? '',
      phone: row.phone ?? '', phone2: (row as Record<string, unknown>).phone2 as string ?? '',
      email: row.email ?? '', address: row.address ?? '', city: row.city ?? '',
      taxId: (row as Record<string, unknown>).taxId as string ?? '',
      panNumber: (row as Record<string, unknown>).panNumber as string ?? '',
      customerType: (row.customerType as CustomerForm['customerType']) ?? 'retail',
      notes: row.notes ?? '',
      bankName: (row as Record<string, unknown>).bankName as string ?? '',
      bankAccountNumber: (row as Record<string, unknown>).bankAccountNumber as string ?? '',
      bankIfscCode: (row as Record<string, unknown>).bankIfscCode as string ?? '',
      bankBranch: (row as Record<string, unknown>).bankBranch as string ?? '',
    })
    setEditing({ id: row.id, ...BLANK })
  }
  function closeForm() { setCreating(false); setEditing(null) }

  const createMut = trpc.customers.create.useMutation({
    onSuccess: () => { utils.customers.list.invalidate(); closeForm(); addToast({ type: 'success', title: 'Customer added' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const updateMut = trpc.customers.update.useMutation({
    onSuccess: () => { utils.customers.list.invalidate(); closeForm(); addToast({ type: 'success', title: 'Customer updated' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const deleteMut = trpc.customers.delete.useMutation({
    onSuccess: () => { utils.customers.list.invalidate(); setDeleteTarget(null); addToast({ type: 'success', title: 'Customer deleted' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  const importMut = trpc.customers.bulkImport.useMutation({
    onSuccess: (r) => {
      utils.customers.list.invalidate()
      setImportPreview(null)
      addToast({ type: 'success', title: 'Import complete', message: `${r.created} added, ${r.skipped} skipped` })
    },
    onError: (e) => addToast({ type: 'error', title: 'Import failed', message: e.message }),
  })

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImportError(null)
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const parsed = parseCsv(ev.target?.result as string)
        if (parsed.length < 2) throw new Error('CSV has no data rows')
        const headers = parsed[0]!.map((h) => h.trim().toLowerCase())
        const rows: CustomerForm[] = parsed.slice(1).map((cols) => {
          const get  = (key: string) => cols[headers.indexOf(key)] ?? ''
          return {
            name:             get('name') || 'Unknown',
            phone:            get('phone'),
            email:            get('email'),
            address:          get('address'),
            city:             get('city'),
            customerType:     (['retail','wholesale','vip'].includes(get('customertype')) ? get('customertype') : 'retail') as CustomerForm['customerType'],
            notes:            get('notes'),
            companyName:      get('companyname') || '',
            phone2:           get('phone2') || '',
            taxId:            get('taxid') || '',
            panNumber:        get('pannumber') || '',
            bankName:         '',
            bankAccountNumber: '',
            bankIfscCode:     '',
            bankBranch:       '',
          }
        }).filter((r) => r.name && r.name !== 'Unknown')
        if (rows.length === 0) throw new Error('No valid rows found')
        setImportPreview(rows)
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to parse CSV')
      }
    }
    reader.readAsText(file)
    e.target.value = ''
  }

  const downloadTemplate = () => {
    const header = 'name,phone,email,address,city,customerType,notes'
    const example = 'Rahul Sharma,9876543210,rahul@example.com,123 MG Road,Mumbai,retail,VIP customer'
    const blob = new Blob([`${header}\n${example}\n`], { type: 'text/csv' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href = url; a.download = 'customers-template.csv'
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 200)
  }

  const onSubmit = (d: CustomerForm) => {
    if (editing) updateMut.mutate({ id: editing.id, ...d })
    else createMut.mutate(d)
  }

  const typeVariant = (t?: string) => t === 'vip' ? 'indigo' : t === 'wholesale' ? 'blue' : 'gray' as const

  const isFormOpen = creating || editing !== null

  return (
    <div className="page">
      <PageHeader
        title="Customers"
        subtitle={`${total} customers`}
        actions={
        <>
          <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={handleFileChange} />
          <Button
            onClick={() => {
              if (hasFeature(licensePay, 'csv-import')) fileRef.current?.click()
              else addToast({ type: 'error', title: 'Premium Feature', message: 'CSV import requires a premium license.' })
            }}
            variant="secondary"
            className={!hasFeature(licensePay, 'csv-import') ? 'cursor-not-allowed opacity-60' : ''}
            title={hasFeature(licensePay, 'csv-import') ? 'Import customers from CSV' : 'CSV import requires a premium license'}
          >
            <Upload size={14} /> Import CSV
          </Button>
          <Button onClick={openCreate} variant="primary">
            <Plus size={16} /> Add Customer
          </Button>
        </>
        }
      />

      <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Search customers…" className="w-64" />

      <div className="table-wrap overflow-x-auto">
        <table className="data-table min-w-[760px]">
          <thead>
            <tr>
              <th>Name</th>
              <th>Phone</th>
              <th>City</th>
              <th className="text-center">Type</th>
              <th className="text-right">Balance</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading && <tr><td colSpan={6} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && <tr><td colSpan={6}><EmptyState icon={Users} title="No customers yet" action={<button onClick={openCreate} className="mt-2 text-sm text-indigo-400 hover:text-indigo-300">Add your first customer</button>} /></td></tr>}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                <td className="px-4 py-3"><p className="font-medium text-white">{row.name}</p>{row.email && <p className="text-xs text-slate-500">{row.email}</p>}</td>
                <td className="px-4 py-3 text-slate-300">{row.phone || '—'}</td>
                <td className="px-4 py-3 text-slate-300">{row.city || '—'}</td>
                <td className="px-4 py-3 text-center"><Badge label={row.customerType ?? 'retail'} variant={typeVariant(row.customerType)} /></td>
                <td className={`px-4 py-3 text-right tabular-nums font-medium ${(row.balance ?? 0) > 0 ? 'text-red-400' : 'text-slate-300'}`}>{formatCurrency(row.balance ?? 0, '₹')}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button onClick={() => navigate(`/customers/${row.id}/ledger`)} className="p-1.5 text-slate-400 hover:text-emerald-400 rounded-lg hover:bg-slate-800 transition-colors" title="Ledger" aria-label={`Open ledger for ${row.name}`}><BookOpen size={14} /></button>
                    <button onClick={() => openEdit(row)} className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors" aria-label={`Edit ${row.name}`}><Pencil size={14} /></button>
                    <button onClick={() => setDeleteTarget(row.id)} className="p-1.5 text-slate-400 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors" aria-label={`Delete ${row.name}`}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {total > 20 && <Pagination page={page} perPage={20} total={total} onPage={setPage} />}

      <Modal open={isFormOpen} onClose={closeForm} title={editing ? 'Edit Customer' : 'Add Customer'} size="lg">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
          {/* Contact info */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Contact Information</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-400 mb-1">Name *</label>
                <input {...register('name')} className="input w-full" />
                {errors.name && <p className="text-red-400 text-xs mt-1">{errors.name.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Company Name</label>
                <input {...register('companyName')} className="input w-full" placeholder="Business name" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">Type</label>
                <select {...register('customerType')} className="input w-full">
                  <option value="retail">Retail</option>
                  <option value="wholesale">Wholesale</option>
                  <option value="vip">VIP</option>
                </select>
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
                <input {...register('email')} type="email" className="input w-full" />
                {errors.email && <p className="text-red-400 text-xs mt-1">{errors.email.message}</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">City</label>
                <input {...register('city')} className="input w-full" />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-400 mb-1">Address</label>
                <textarea {...register('address')} rows={2} className="input w-full resize-none" />
              </div>
            </div>
          </div>

          {/* Tax IDs */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Tax Information</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">GSTIN</label>
                <input {...register('taxId')} className="input w-full" placeholder="e.g. 29ABCDE1234F1Z5" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">PAN Number</label>
                <input {...register('panNumber')} className="input w-full uppercase" placeholder="e.g. ABCDE1234F" />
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

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Notes</label>
            <textarea {...register('notes')} rows={2} className="input w-full resize-none" />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={closeForm} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={isSubmitting || createMut.isPending || updateMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
              {(isSubmitting || createMut.isPending || updateMut.isPending) && <Spinner size={14} />}
              {editing ? 'Save Changes' : 'Add Customer'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMut.mutate({ id: deleteTarget })}
        loading={deleteMut.isPending}
        title="Delete Customer?"
        message="This action cannot be undone."
      />

      {/* CSV Import preview modal */}
      <Modal
        open={importPreview !== null || importError !== null}
        onClose={() => { setImportPreview(null); setImportError(null) }}
        title="Import Customers from CSV"
        size="md"
      >
        <div className="space-y-4">
          {importError ? (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-4 py-3 text-sm text-red-300">{importError}</div>
          ) : importPreview && (
            <>
              <p className="text-sm text-slate-400">{importPreview.length} customers ready to import. Rows with duplicate phone numbers will be skipped.</p>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-800 text-sm">
                <table className="w-full">
                  <thead className="bg-slate-900 sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2 text-slate-400 font-medium">Name</th>
                      <th className="text-left px-3 py-2 text-slate-400 font-medium">Phone</th>
                      <th className="text-left px-3 py-2 text-slate-400 font-medium">City</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {importPreview.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 text-white">{r.name}</td>
                        <td className="px-3 py-2 text-slate-300">{r.phone || '—'}</td>
                        <td className="px-3 py-2 text-slate-300">{r.city || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between pt-1">
                <button onClick={downloadTemplate} className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">Download template CSV</button>
                <div className="flex gap-3">
                  <button onClick={() => setImportPreview(null)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
                  <button
                    onClick={() => importMut.mutate(importPreview)}
                    disabled={importMut.isPending}
                    className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors"
                  >
                    {importMut.isPending && <Spinner size={14} />}
                    Import {importPreview.length} Customers
                  </button>
                </div>
              </div>
            </>
          )}
          {importError && (
            <div className="flex justify-end gap-3">
              <button onClick={downloadTemplate} className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors">Download template CSV</button>
              <button onClick={() => setImportError(null)} className="px-4 py-2 text-sm text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">Close</button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}
