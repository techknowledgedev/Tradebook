import { useState } from 'react'
import { ShieldCheck, Trash2 } from 'lucide-react'
import { trpc } from '@/trpc'
import Spinner from '@/components/ui/Spinner'
import EmptyState from '@/components/ui/EmptyState'
import Pagination from '@/components/ui/Pagination'

const ACTION_COLORS: Record<string, string> = {
  create: 'text-emerald-400 bg-emerald-900/30',
  update: 'text-blue-400 bg-blue-900/30',
  delete: 'text-red-400 bg-red-900/30',
  login:  'text-indigo-400 bg-indigo-900/30',
  logout: 'text-slate-400 bg-slate-800',
}

function actionColor(action: string) {
  for (const [key, cls] of Object.entries(ACTION_COLORS)) {
    if (action.toLowerCase().includes(key)) return cls
  }
  return 'text-slate-400 bg-slate-800'
}

export default function AuditLog() {
  const [page, setPage]         = useState(1)
  const [entity, setEntity]     = useState('')
  const [action, setAction]     = useState('')
  const [showPurge, setShowPurge] = useState(false)
  const [purgeDate, setPurgeDate] = useState('')
  const PER_PAGE = 50

  const utils = trpc.useUtils()
  const { data, isLoading } = trpc.auditLogs.list.useQuery({
    page,
    perPage: PER_PAGE,
    entity: entity || undefined,
    action: action || undefined,
  })

  const purge = trpc.auditLogs.purge.useMutation({
    onSuccess: () => { utils.auditLogs.list.invalidate(); setShowPurge(false) },
  })

  const rows  = data?.rows  ?? []
  const total = data?.total ?? 0

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">Audit Log</h2>
          <p className="text-sm text-slate-400 mt-0.5">System activity and change history</p>
        </div>
        <button onClick={() => setShowPurge(true)} className="flex items-center gap-2 px-3 py-2 text-sm rounded-lg bg-slate-800 hover:bg-red-900/30 text-slate-400 hover:text-red-400 transition-colors">
          <Trash2 className="w-4 h-4" />
          Purge Old Logs
        </button>
      </div>

      {/* Filters */}
      <div className="flex gap-3">
        <input
          className="input text-sm"
          placeholder="Filter by entity (e.g. products)"
          value={entity}
          onChange={(e) => { setEntity(e.target.value); setPage(1) }}
        />
        <input
          className="input text-sm"
          placeholder="Filter by action (e.g. create)"
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1) }}
        />
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Spinner size={36} /></div>
      ) : rows.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No audit log entries" message="System activity will appear here" />
      ) : (
        <div className="rounded-xl border border-slate-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 border-b border-slate-800">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Time</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">User</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Action</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Entity</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Entity ID</th>
                <th className="text-left px-4 py-3 font-medium text-slate-400">Changes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-900/50">
                  <td className="px-4 py-3 text-xs text-slate-400 whitespace-nowrap font-mono">
                    {r.createdAt.replace('T', ' ').substring(0, 16)}
                  </td>
                  <td className="px-4 py-3 text-slate-300 text-xs">
                    {r.displayName ?? r.username ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded font-mono text-xs ${actionColor(r.action)}`}>
                      {r.action}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300 text-xs">{r.entity}</td>
                  <td className="px-4 py-3 text-slate-500 text-xs">{r.entityId ?? '—'}</td>
                  <td className="px-4 py-3 text-xs max-w-xs truncate text-slate-500">
                    {r.newData
                      ? <span title={r.newData} className="cursor-help">{r.newData.substring(0, 60)}{r.newData.length > 60 ? '…' : ''}</span>
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > PER_PAGE && (
        <Pagination page={page} total={total} perPage={PER_PAGE} onPage={setPage} />
      )}

      {/* Purge Dialog */}
      {showPurge && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="text-base font-semibold text-white mb-2">Purge Old Audit Logs</h3>
            <p className="text-sm text-slate-400 mb-4">Delete all audit log entries before a specific date. This cannot be undone.</p>
            <div className="mb-5">
              <label className="block text-xs text-slate-400 mb-1">Delete entries before:</label>
              <input type="date" value={purgeDate} onChange={(e) => setPurgeDate(e.target.value)} className="input text-sm w-full" />
            </div>
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowPurge(false)} className="btn-ghost">Cancel</button>
              <button
                onClick={() => purgeDate && purge.mutate({ before: purgeDate })}
                disabled={!purgeDate || purge.isPending}
                className="px-4 py-2 text-sm rounded-lg bg-red-600 hover:bg-red-700 text-white font-medium disabled:opacity-40"
              >
                {purge.isPending ? <Spinner size={16} /> : 'Purge Logs'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
