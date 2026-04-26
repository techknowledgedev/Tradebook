import { useState } from 'react'
import { HardDrive, RefreshCw, AlertTriangle, FolderOpen } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

const isElectron = !!window.__ELECTRON__

export default function Backup() {
  const addToast = useUIStore((s) => s.addToast)
  const [restorePath, setRestorePath] = useState('')

  const { data: backups = [], isLoading, refetch } = trpc.backup.list.useQuery()

  const createMut = trpc.backup.create.useMutation({
    onSuccess: () => {
      addToast({ type: 'success', title: 'Backup created' })
      refetch()
    },
    onError: (e) => addToast({ type: 'error', title: 'Backup failed', message: e.message }),
  })

  const restoreMut = trpc.backup.restore.useMutation({
    onSuccess: () => addToast({ type: 'success', title: 'Restore complete — please restart the app.' }),
    onError:   (e) => addToast({ type: 'error', title: 'Restore failed', message: e.message }),
  })

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-white">Backup & Restore</h2>
        <p className="text-sm text-slate-400 mt-1">Protect your data with regular backups.</p>
      </div>

      {/* Notice banner */}
      <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/30 rounded-xl p-4">
        <AlertTriangle size={18} className="text-amber-400 flex-shrink-0 mt-0.5" />
        <p className="text-sm text-amber-300">
          Backup and restore are available in the Electron desktop app. On the web version these features are not yet implemented.
        </p>
      </div>

      {/* Create Backup */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-indigo-500/10 flex items-center justify-center">
            <HardDrive size={18} className="text-indigo-400" />
          </div>
          <div>
            <h3 className="font-semibold text-white">Create Backup</h3>
            <p className="text-xs text-slate-400">Save a snapshot of all your data</p>
          </div>
        </div>
        <button
          onClick={() => createMut.mutate()}
          disabled={createMut.isPending}
          className="px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors disabled:opacity-50"
        >
          {createMut.isPending ? 'Creating…' : 'Create Backup Now'}
        </button>
      </div>

      {/* Restore */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-lg bg-rose-500/10 flex items-center justify-center">
            <RefreshCw size={18} className="text-rose-400" />
          </div>
          <div>
            <h3 className="font-semibold text-white">Restore from Backup</h3>
            <p className="text-xs text-slate-400">Restore will overwrite all current data</p>
          </div>
        </div>
        <div className="flex gap-3">
          <input
            value={restorePath}
            onChange={(e) => setRestorePath(e.target.value)}
            placeholder="Path to backup file…"
            className="input flex-1"
            readOnly={isElectron}
          />
          {isElectron && (
            <button
              type="button"
              onClick={async () => {
                const path = await window.api?.selectFile([{ name: 'Database Files', extensions: ['db', 'sqlite', 'sqlite3', 'bak'] }])
                if (path) setRestorePath(path)
              }}
              className="px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg border border-slate-700 transition-colors"
              title="Browse"
            >
              <FolderOpen size={16} />
            </button>
          )}
          <button
            onClick={() => restoreMut.mutate({ filePath: restorePath })}
            disabled={!restorePath || restoreMut.isPending}
            className="px-4 py-2 text-sm bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {restoreMut.isPending ? 'Restoring…' : 'Restore'}
          </button>
        </div>
      </div>

      {/* Backup list */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="font-semibold text-white mb-3">Existing Backups</h3>
        {isLoading ? (
          <p className="text-slate-500 text-sm">Loading…</p>
        ) : backups.length === 0 ? (
          <p className="text-slate-500 text-sm">No backups found.</p>
        ) : (
          <ul className="space-y-2">
            {backups.map((b, i) => (
              <li key={i} className="flex items-center justify-between px-3 py-2 bg-slate-800 rounded-lg">
                <span className="text-sm text-slate-300 font-mono">{b}</span>
                <button
                  onClick={() => { setRestorePath(b); restoreMut.mutate({ filePath: b }) }}
                  className="text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                >
                  Restore
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
