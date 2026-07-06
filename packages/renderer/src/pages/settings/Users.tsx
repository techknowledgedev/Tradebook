import { useState } from 'react'
import { useForm }  from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z }        from 'zod'
import { Plus, UserX, UserCheck, KeyRound, Users, Pencil } from 'lucide-react'
import { trpc }     from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { fmtDateTime } from '@tradebook/shared'
import Modal         from '@/components/ui/Modal'
import ConfirmDialog from '@/components/ui/ConfirmDialog'
import Badge         from '@/components/ui/Badge'
import EmptyState    from '@/components/ui/EmptyState'
import Spinner       from '@/components/ui/Spinner'

const createSchema = z.object({
  username:    z.string().min(3).max(50).regex(/^[a-z0-9_]+$/, 'Lowercase letters, numbers and _ only'),
  password:    z.string().min(8, 'At least 8 characters'),
  displayName: z.string().min(1, 'Required').max(100),
  role:        z.enum(['owner', 'admin', 'cashier', 'viewer']),
})
type CreateForm = z.infer<typeof createSchema>

const pwSchema = z.object({ newPassword: z.string().min(8, 'At least 8 characters') })
type PwForm = z.infer<typeof pwSchema>

const editSchema = z.object({
  displayName: z.string().min(1, 'Required').max(100),
  role:        z.enum(['owner', 'admin', 'cashier', 'viewer']),
})
type EditForm = z.infer<typeof editSchema>

const ROLE_VARIANT: Record<string, 'indigo' | 'blue' | 'yellow' | 'gray'> = {
  owner: 'indigo', admin: 'blue', cashier: 'yellow', viewer: 'gray',
}

export default function UsersPage() {
  const addToast = useUIStore((s) => s.addToast)
  const utils    = trpc.useUtils()

  const [showCreate, setShowCreate] = useState(false)
  const [editTarget, setEditTarget] = useState<{ id: number; displayName: string; role: string } | null>(null)
  const [resetTarget, setResetTarget] = useState<number | null>(null)
  const [toggleTarget, setToggleTarget] = useState<{ id: number; active: boolean } | null>(null)

  const { data: rows = [], isLoading } = trpc.users.list.useQuery()
  const { data: branchList = [] } = trpc.branches.list.useQuery()
  const activeBranches = branchList.filter((b) => b.isActive)
  const [createBranchIds, setCreateBranchIds] = useState<number[]>([])
  const [editBranchIds, setEditBranchIds]     = useState<number[]>([])
  const toggleId = (list: number[], id: number) => list.includes(id) ? list.filter((x) => x !== id) : [...list, id]

  const createForm = useForm<CreateForm>({ resolver: zodResolver(createSchema), defaultValues: { role: 'cashier' } })
  const pwForm     = useForm<PwForm>({ resolver: zodResolver(pwSchema) })
  const editForm   = useForm<EditForm>({ resolver: zodResolver(editSchema) })

  const createMut = trpc.users.create.useMutation({
    onSuccess: () => { utils.users.list.invalidate(); setShowCreate(false); createForm.reset({ role: 'cashier' }); setCreateBranchIds([]); addToast({ type: 'success', title: 'User created' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const resetPwMut = trpc.users.resetPassword.useMutation({
    onSuccess: () => { setResetTarget(null); pwForm.reset(); addToast({ type: 'success', title: 'Password reset' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const toggleMut = trpc.users.toggleActive.useMutation({
    onSuccess: () => { utils.users.list.invalidate(); setToggleTarget(null); addToast({ type: 'success', title: 'User status updated' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })
  const updateMut = trpc.users.update.useMutation({
    onSuccess: () => { utils.users.list.invalidate(); setEditTarget(null); editForm.reset(); addToast({ type: 'success', title: 'User updated' }) },
    onError: (e) => addToast({ type: 'error', title: 'Error', message: e.message }),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div><h2 className="text-xl font-bold text-white">Users</h2><p className="text-sm text-slate-400 mt-0.5">{rows.length} users</p></div>
        <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
          <Plus size={16} /> Add User
        </button>
      </div>

      <div className="rounded-xl border border-slate-800 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-900 border-b border-slate-800">
              <th className="text-left px-4 py-3 font-medium text-slate-400">Name</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Username</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Role</th>
              <th className="text-center px-4 py-3 font-medium text-slate-400">Status</th>
              <th className="text-left px-4 py-3 font-medium text-slate-400">Last Login</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800">
            {isLoading && <tr><td colSpan={6} className="text-center py-12"><Spinner /></td></tr>}
            {!isLoading && rows.length === 0 && <tr><td colSpan={6}><EmptyState icon={Users} title="No users yet" /></td></tr>}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-900/50 transition-colors">
                <td className="px-4 py-3 font-medium text-white">{row.displayName}</td>
                <td className="px-4 py-3 font-mono text-xs text-slate-400">@{row.username}</td>
                <td className="px-4 py-3 text-center"><Badge label={row.role} variant={ROLE_VARIANT[row.role] ?? 'gray'} /></td>
                <td className="px-4 py-3 text-center"><Badge label={row.isActive ? 'Active' : 'Inactive'} variant={row.isActive ? 'green' : 'red'} /></td>
                <td className="px-4 py-3 text-xs text-slate-500">{row.lastLoginAt ? fmtDateTime(row.lastLoginAt) : 'Never'}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 justify-end">
                    <button onClick={() => { setEditTarget({ id: row.id, displayName: row.displayName, role: row.role }); setEditBranchIds(((row as Record<string, unknown>).branchIds as number[] | undefined) ?? []); editForm.reset({ displayName: row.displayName, role: row.role as EditForm['role'] }) }} title="Edit user" className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors"><Pencil size={14} /></button>
                    <button onClick={() => { setResetTarget(row.id); pwForm.reset() }} title="Reset password" className="p-1.5 text-slate-400 hover:text-yellow-400 rounded-lg hover:bg-slate-800 transition-colors"><KeyRound size={14} /></button>
                    <button onClick={() => setToggleTarget({ id: row.id, active: row.isActive })} title={row.isActive ? 'Deactivate' : 'Activate'} className="p-1.5 text-slate-400 hover:text-indigo-400 rounded-lg hover:bg-slate-800 transition-colors">
                      {row.isActive ? <UserX size={14} /> : <UserCheck size={14} />}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create User Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add User" size="sm">
        <form onSubmit={createForm.handleSubmit((d) => createMut.mutate({ ...d, branchIds: createBranchIds }))} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Display Name *</label>
            <input {...createForm.register('displayName')} className="input w-full" />
            {createForm.formState.errors.displayName && <p className="text-red-400 text-xs mt-1">{createForm.formState.errors.displayName.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Username *</label>
            <input {...createForm.register('username')} className="input w-full" placeholder="lowercase, no spaces" />
            {createForm.formState.errors.username && <p className="text-red-400 text-xs mt-1">{createForm.formState.errors.username.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Password *</label>
            <input {...createForm.register('password')} type="password" className="input w-full" />
            {createForm.formState.errors.password && <p className="text-red-400 text-xs mt-1">{createForm.formState.errors.password.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Role</label>
            <select {...createForm.register('role')} className="input w-full">
              <option value="cashier">Cashier</option>
              <option value="admin">Admin</option>
              <option value="viewer">Viewer</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Branches</label>
            <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-700/60 rounded-lg p-2">
              {activeBranches.length === 0 && <p className="text-xs text-slate-500">No branches defined.</p>}
              {activeBranches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input type="checkbox" className="rounded border-slate-600 bg-slate-700 text-indigo-500"
                    checked={createBranchIds.includes(b.id)}
                    onChange={() => setCreateBranchIds((l) => toggleId(l, b.id))} />
                  {b.name}
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">None = all branches · one = fixed branch · several = switchable set</p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={createMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
              {createMut.isPending && <Spinner size={14} />} Create User
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal open={editTarget !== null} onClose={() => { setEditTarget(null); editForm.reset() }} title="Edit User" size="sm">
        <form onSubmit={editForm.handleSubmit((d) => editTarget && updateMut.mutate({ id: editTarget.id, ...d, branchIds: editBranchIds }))} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Display Name *</label>
            <input {...editForm.register('displayName')} className="input w-full" />
            {editForm.formState.errors.displayName && <p className="text-red-400 text-xs mt-1">{editForm.formState.errors.displayName.message}</p>}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Role</label>
            <select {...editForm.register('role')} className="input w-full">
              <option value="cashier">Cashier</option>
              <option value="admin">Admin</option>
              <option value="viewer">Viewer</option>
              <option value="owner">Owner</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Branches</label>
            <div className="space-y-1.5 max-h-36 overflow-y-auto border border-slate-700/60 rounded-lg p-2">
              {activeBranches.length === 0 && <p className="text-xs text-slate-500">No branches defined.</p>}
              {activeBranches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer">
                  <input type="checkbox" className="rounded border-slate-600 bg-slate-700 text-indigo-500"
                    checked={editBranchIds.includes(b.id)}
                    onChange={() => setEditBranchIds((l) => toggleId(l, b.id))} />
                  {b.name}
                </label>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">None = all branches · one = fixed branch · several = switchable set</p>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => { setEditTarget(null); editForm.reset() }} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={updateMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg disabled:opacity-50 transition-colors">
              {updateMut.isPending && <Spinner size={14} />} Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={resetTarget !== null} onClose={() => { setResetTarget(null); pwForm.reset() }} title="Reset Password" size="sm">
        <form onSubmit={pwForm.handleSubmit((d) => resetTarget && resetPwMut.mutate({ id: resetTarget, newPassword: d.newPassword }))} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">New Password *</label>
            <input {...pwForm.register('newPassword')} type="password" className="input w-full" />
            {pwForm.formState.errors.newPassword && <p className="text-red-400 text-xs mt-1">{pwForm.formState.errors.newPassword.message}</p>}
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => { setResetTarget(null); pwForm.reset() }} className="px-4 py-2 text-sm text-slate-300 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">Cancel</button>
            <button type="submit" disabled={resetPwMut.isPending} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-yellow-600 hover:bg-yellow-500 rounded-lg disabled:opacity-50 transition-colors">
              {resetPwMut.isPending && <Spinner size={14} />} Reset Password
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={toggleTarget !== null}
        onCancel={() => setToggleTarget(null)}
        onConfirm={() => toggleTarget && toggleMut.mutate({ id: toggleTarget.id })}
        loading={toggleMut.isPending}
        title={toggleTarget?.active ? 'Deactivate User?' : 'Activate User?'}
        message={toggleTarget?.active ? 'The user will no longer be able to log in.' : 'The user will be able to log in again.'}
        confirmLabel={toggleTarget?.active ? 'Deactivate' : 'Activate'}
      />
    </div>
  )
}


