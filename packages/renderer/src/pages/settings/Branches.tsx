import { useState } from 'react'
import { Plus, Pencil, Trash2, Star, Building2 } from 'lucide-react'
import { trpc } from '@/trpc'
import Modal from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Badge from '@/components/ui/Badge'
import EmptyState from '@/components/ui/EmptyState'
import Spinner from '@/components/ui/Spinner'

interface BranchForm {
  name: string
  address: string
  phone: string
  code: string
  isDefault: boolean
  isActive: boolean
}

const EMPTY_FORM: BranchForm = { name: '', address: '', phone: '', code: '', isDefault: false, isActive: true }

export default function Branches() {
  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId]       = useState<number | null>(null)
  const [form, setForm]           = useState<BranchForm>(EMPTY_FORM)
  const [deleteId, setDeleteId]   = useState<number | null>(null)
  const [formError, setFormError] = useState('')

  const utils = trpc.useUtils()
  const { data: branches = [], isLoading } = trpc.branches.list.useQuery()

  const create     = trpc.branches.create.useMutation({ onSuccess: () => { utils.branches.list.invalidate(); closeModal() } })
  const update     = trpc.branches.update.useMutation({ onSuccess: () => { utils.branches.list.invalidate(); closeModal() } })
  const remove     = trpc.branches.delete.useMutation({ onSuccess: () => { utils.branches.list.invalidate(); setDeleteId(null) } })
  const setDefault = trpc.branches.setDefault.useMutation({ onSuccess: () => utils.branches.list.invalidate() })

  const openCreate = () => { setForm(EMPTY_FORM); setEditId(null); setFormError(''); setShowModal(true) }
  const openEdit   = (b: typeof branches[0]) => { setForm({ name: b.name, address: b.address ?? '', phone: b.phone ?? '', code: (b as { code?: string }).code ?? '', isDefault: b.isDefault, isActive: b.isActive }); setEditId(b.id); setFormError(''); setShowModal(true) }
  const closeModal = () => setShowModal(false)

  const handleSave = () => {
    if (!form.name.trim()) { setFormError('Branch name is required'); return }
    if (form.code && !/^[A-Za-z0-9]{1,6}$/.test(form.code)) { setFormError('Branch code must be 1-6 letters/digits'); return }
    setFormError('')
    if (editId) {
      update.mutate({ id: editId, ...form })
    } else {
      create.mutate(form)
    }
  }

  const isSaving = create.isPending || update.isPending

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Branches</h2>
          <p className="text-sm text-slate-400 mt-0.5">Manage business locations / branches</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Add Branch
        </button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size={36} /></div>
      ) : branches.length === 0 ? (
        <EmptyState icon={Building2} title="No branches yet" message="Add your first branch to get started" action={<button onClick={openCreate} className="btn-primary text-sm">Add Branch</button>} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {branches.map((b) => (
            <div key={b.id} className={`bg-slate-900 border rounded-xl p-5 ${b.isDefault ? 'border-indigo-600' : 'border-slate-800'}`}>
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${b.isDefault ? 'bg-indigo-600/20' : 'bg-slate-800'}`}>
                    <Building2 className={`w-5 h-5 ${b.isDefault ? 'text-indigo-400' : 'text-slate-400'}`} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-white">{b.name}</h3>
                      {b.isDefault && <Badge label="Default" variant="indigo" />}
                      {!b.isActive && <Badge label="Inactive" variant="gray" />}
                    </div>
                    {b.address && <p className="text-xs text-slate-400 mt-0.5">{b.address}</p>}
                    {b.phone   && <p className="text-xs text-slate-500">{b.phone}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {!b.isDefault && (
                    <button
                      onClick={() => setDefault.mutate({ id: b.id })}
                      title="Set as default"
                      className="p-2 rounded-lg text-slate-500 hover:text-amber-400 hover:bg-slate-800 transition-colors"
                    >
                      <Star className="w-4 h-4" />
                    </button>
                  )}
                  <button onClick={() => openEdit(b)} className="p-2 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 transition-colors">
                    <Pencil className="w-4 h-4" />
                  </button>
                  {!b.isDefault && (
                    <button onClick={() => setDeleteId(b.id)} className="p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-800 transition-colors">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={showModal}
        title={editId ? 'Edit Branch' : 'New Branch'}
        onClose={closeModal}
        footer={
          <div className="flex gap-3 justify-end">
            <button onClick={closeModal} className="btn-ghost">Cancel</button>
            <button onClick={handleSave} disabled={isSaving} className="btn-primary">
              {isSaving ? <Spinner size={16} /> : editId ? 'Save Changes' : 'Create Branch'}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError && <p className="text-sm text-red-400 bg-red-900/20 rounded-lg px-3 py-2">{formError}</p>}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Branch Name *</label>
            <input
              className="input w-full"
              placeholder="e.g. Main Branch, Gulberg Branch"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Address</label>
            <input
              className="input w-full"
              placeholder="Street, City"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Phone</label>
            <input
              className="input w-full"
              placeholder="+92 300 0000000"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Invoice Code</label>
            <input
              className="input w-full font-mono uppercase"
              placeholder="e.g. BR1"
              maxLength={6}
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Optional 1-6 letter/digit code. Invoices for this branch get their own sequence, e.g. <span className="font-mono">BR1-INV-00042</span>. Leave blank for global numbering.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))} className="rounded border-slate-600 bg-slate-800 text-indigo-600" />
              <span className="text-sm text-slate-300">Set as default branch</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer ml-4">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="rounded border-slate-600 bg-slate-800 text-indigo-600" />
              <span className="text-sm text-slate-300">Active</span>
            </label>
          </div>
        </div>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={deleteId !== null}
        title="Delete Branch"
        message="Are you sure you want to delete this branch? This cannot be undone."
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => deleteId && remove.mutate({ id: deleteId })}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  )
}
