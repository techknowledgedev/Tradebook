import { useState, useEffect, useCallback } from 'react'
import { HardDrive, RefreshCw, AlertTriangle, FolderOpen, Cloud, CloudOff, CloudUpload, Trash2, RotateCcw } from 'lucide-react'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'
import { useLicense, hasFeature } from '@/hooks/useLicense'
import Spinner from '@/components/ui/Spinner'

const isElectron = !!window.__ELECTRON__

export default function Backup() {
  const addToast = useUIStore((s) => s.addToast)
  const [restorePath, setRestorePath] = useState('')
  const { payload: licensePay } = useLicense()

  const { data: backups = [], isLoading, refetch } = trpc.backup.list.useQuery()
  const { data: settingsData } = trpc.settings.get.useQuery()
  const googleClientId = (settingsData as Record<string, unknown> | undefined)?.googleClientId as string | undefined ?? ''

  // Google Drive state
  const [gdriveConnected, setGdriveConnected] = useState(false)
  const [gdriveFiles, setGdriveFiles] = useState<Array<{ id: string; name: string; createdTime: string; size?: string }>>([])
  const [gdriveLoading, setGdriveLoading] = useState(false)
  const [gdriveAuthBusy, setGdriveAuthBusy] = useState(false)
  const [gdriveUploadBusy, setGdriveUploadBusy] = useState(false)

  const checkConnection = useCallback(async () => {
    if (!isElectron || !window.api) return
    const connected = await window.api.gdriveIsConnected()
    setGdriveConnected(connected)
    if (connected && googleClientId) {
      setGdriveLoading(true)
      try {
        const files = await window.api.gdriveList(googleClientId)
        setGdriveFiles(files)
      } catch { /* ignore */ }
      setGdriveLoading(false)
    }
  }, [googleClientId])

  useEffect(() => { checkConnection() }, [checkConnection])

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

      {/* ── Google Drive Cloud Backup ─────────────────────────────────────── */}
      {isElectron && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${gdriveConnected ? 'bg-green-500/10' : 'bg-slate-700/50'}`}>
              {gdriveConnected ? <Cloud size={18} className="text-green-400" /> : <CloudOff size={18} className="text-slate-400" />}
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-white">Google Drive Cloud Backup</h3>
              <p className="text-xs text-slate-400">{gdriveConnected ? 'Connected — your DB backups will be stored in your Drive' : 'Not connected — configure your Client ID in Settings → Cloud Backup'}</p>
            </div>
            <div className={`text-xs px-2.5 py-1 rounded-full font-medium ${gdriveConnected ? 'bg-green-500/20 text-green-400' : 'bg-slate-700 text-slate-400'}`}>
              {gdriveConnected ? 'Connected' : 'Disconnected'}
            </div>
          </div>

          {!hasFeature(licensePay, 'cloud-backup') && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-xs text-amber-300">
              Cloud backup requires a premium license with the <strong>cloud-backup</strong> feature.
            </div>
          )}

          {hasFeature(licensePay, 'cloud-backup') && !googleClientId && (
            <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-3 text-xs text-blue-300">
              Add your Google Client ID in <strong>Settings → Cloud Backup</strong> to get started.
            </div>
          )}

          {hasFeature(licensePay, 'cloud-backup') && googleClientId && (
            <div className="flex gap-2 flex-wrap">
              {!gdriveConnected ? (
                <button
                  onClick={async () => {
                    setGdriveAuthBusy(true)
                    try {
                      await window.api!.gdriveAuth(googleClientId)
                      addToast({ type: 'success', title: 'Google Drive connected!' })
                      await checkConnection()
                    } catch (e) {
                      addToast({ type: 'error', title: 'Drive auth failed', message: (e as Error).message })
                    }
                    setGdriveAuthBusy(false)
                  }}
                  disabled={gdriveAuthBusy}
                  className="flex items-center gap-2 px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg disabled:opacity-50 transition-colors"
                >
                  {gdriveAuthBusy ? <Spinner size={14} /> : <Cloud size={14} />}
                  {gdriveAuthBusy ? 'Authorizing…' : 'Connect Google Drive'}
                </button>
              ) : (
                <>
                  <button
                    onClick={async () => {
                      setGdriveUploadBusy(true)
                      try {
                        const file = await window.api!.gdriveUpload(googleClientId)
                        addToast({ type: 'success', title: 'Backup uploaded', message: file.name })
                        await checkConnection()
                      } catch (e) {
                        addToast({ type: 'error', title: 'Upload failed', message: (e as Error).message })
                      }
                      setGdriveUploadBusy(false)
                    }}
                    disabled={gdriveUploadBusy}
                    className="flex items-center gap-2 px-4 py-2 text-sm bg-green-700 hover:bg-green-600 text-white rounded-lg disabled:opacity-50 transition-colors"
                  >
                    {gdriveUploadBusy ? <Spinner size={14} /> : <CloudUpload size={14} />}
                    {gdriveUploadBusy ? 'Uploading…' : 'Backup to Drive Now'}
                  </button>
                  <button
                    onClick={async () => {
                      await window.api!.gdriveDisconnect()
                      setGdriveConnected(false)
                      setGdriveFiles([])
                      addToast({ type: 'success', title: 'Disconnected from Google Drive' })
                    }}
                    className="flex items-center gap-2 px-3 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-rose-400 border border-slate-700 rounded-lg transition-colors"
                  >
                    <Trash2 size={14} /> Disconnect
                  </button>
                </>
              )}
            </div>
          )}

          {gdriveConnected && googleClientId && hasFeature(licensePay, 'cloud-backup') && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Recent Drive Backups</p>
                <button onClick={checkConnection} className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"><RefreshCw size={11} /> Refresh</button>
              </div>
              {gdriveLoading ? (
                <div className="flex items-center gap-2 text-sm text-slate-500 py-2"><Spinner size={14} /> Loading…</div>
              ) : gdriveFiles.length === 0 ? (
                <p className="text-sm text-slate-500">No backups on Drive yet. Click &quot;Backup to Drive Now&quot; to create one.</p>
              ) : (
                <ul className="space-y-1.5">
                  {gdriveFiles.map((f) => (
                    <li key={f.id} className="flex items-center justify-between px-3 py-2 bg-slate-800 rounded-lg text-sm">
                      <div>
                        <span className="text-slate-200 font-mono text-xs">{f.name}</span>
                        <span className="text-slate-500 text-xs ml-3">{new Date(f.createdTime).toLocaleString()}</span>
                        {f.size && <span className="text-slate-600 text-xs ml-2">{(parseInt(f.size) / 1024).toFixed(0)} KB</span>}
                      </div>
                      <button
                        onClick={async () => {
                          if (!confirm(`Restore from "${f.name}"? The app will restart to apply the backup.`)) return
                          try {
                            await window.api!.gdriveRestore(googleClientId, f.id)
                          } catch (e) {
                            addToast({ type: 'error', title: 'Restore failed', message: (e as Error).message })
                          }
                        }}
                        className="flex items-center gap-1 text-xs text-indigo-400 hover:text-indigo-300 transition-colors"
                      >
                        <RotateCcw size={12} /> Restore
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* ── Cloud Sync (Beta) — LibSQL embedded replica ─────────────────── */}
      {isElectron && <CloudSyncCard />}
    </div>
  )
}

/**
 * Cloud Sync (Beta): keeps the local desktop DB as an embedded replica of a
 * remote libsql/Turso database. Reads stay local; writes are forwarded to the
 * primary; a background pull runs on an interval. Requires an app restart
 * after changing the configuration.
 */
function CloudSyncCard() {
  const addToast = useUIStore((s) => s.addToast)
  const [config, setConfig]   = useState<{ url: string; hasToken: boolean; intervalSec: number } | null>(null)
  const [status, setStatus]   = useState<{ enabled: boolean; url: string; lastSyncAt: string | null; lastError: string | null } | null>(null)
  const [url, setUrl]         = useState('')
  const [token, setToken]     = useState('')
  const [busy, setBusy]       = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)

  const refresh = useCallback(async () => {
    if (!window.api) return
    const [cfg, st] = await Promise.all([window.api.syncGetConfig(), window.api.syncStatus()])
    setConfig(cfg)
    setStatus(st)
    if (cfg) setUrl(cfg.url)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const save = async () => {
    if (!window.api) return
    setBusy(true)
    const res = await window.api.syncSetConfig({ url: url.trim(), authToken: token.trim() || undefined })
    setBusy(false)
    if (!res.ok) { addToast({ type: 'error', title: 'Invalid sync config', message: res.error }); return }
    setToken('')
    addToast({ type: 'success', title: 'Sync configured', message: 'Restart TradeBook to activate cloud sync.' })
    void refresh()
  }

  const disable = async () => {
    if (!window.api) return
    if (!confirm('Disable cloud sync? The local database keeps all data; it just stops syncing. Restart required.')) return
    await window.api.syncSetConfig(null)
    setUrl(''); setToken('')
    addToast({ type: 'success', title: 'Sync disabled', message: 'Restart TradeBook to apply.' })
    void refresh()
  }

  const syncNowClick = async () => {
    if (!window.api) return
    setSyncBusy(true)
    const st = await window.api.syncNow()
    setSyncBusy(false)
    setStatus(st)
    if (st.lastError) addToast({ type: 'error', title: 'Sync failed', message: st.lastError })
    else addToast({ type: 'success', title: 'Synced with cloud' })
  }

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${status?.enabled ? 'bg-green-500/10' : 'bg-slate-700/50'}`}>
          {status?.enabled ? <Cloud size={18} className="text-green-400" /> : <CloudOff size={18} className="text-slate-400" />}
        </div>
        <div className="flex-1">
          <h3 className="font-semibold text-white">Cloud Sync <span className="text-[10px] align-middle bg-indigo-600/30 text-indigo-300 px-1.5 py-0.5 rounded-full ml-1">BETA</span></h3>
          <p className="text-xs text-slate-400">
            {status?.enabled
              ? `Replicating from ${status.url}${status.lastSyncAt ? ` · last sync ${new Date(status.lastSyncAt).toLocaleTimeString()}` : ''}`
              : 'Turn this desktop into a live replica of a libsql/Turso cloud database'}
          </p>
        </div>
        <div className={`text-xs px-2.5 py-1 rounded-full font-medium ${status?.enabled ? 'bg-green-500/20 text-green-400' : 'bg-slate-700 text-slate-400'}`}>
          {status?.enabled ? 'Active' : 'Off'}
        </div>
      </div>

      {status?.lastError && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-xs text-red-300">
          Last sync error: {status.lastError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Sync URL (libsql:// or https://)</label>
          <input className="input w-full font-mono text-sm" placeholder="libsql://your-db.turso.io" value={url} onChange={(e) => setUrl(e.target.value)} />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Auth Token {config?.hasToken && <span className="text-slate-500">(saved — leave blank to keep)</span>}</label>
          <input className="input w-full font-mono text-sm" type="password" placeholder={config?.hasToken ? '••••••••' : 'eyJhbGciOi…'} value={token} onChange={(e) => setToken(e.target.value)} />
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button onClick={save} disabled={busy || !url.trim()} className="flex items-center gap-2 px-4 py-2 text-sm bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg disabled:opacity-50 transition-colors">
          <CloudUpload size={14} /> {busy ? 'Saving…' : 'Save & Enable'}
        </button>
        {status?.enabled && (
          <button onClick={syncNowClick} disabled={syncBusy} className="flex items-center gap-2 px-4 py-2 text-sm bg-slate-700 hover:bg-slate-600 text-white rounded-lg disabled:opacity-50 transition-colors">
            <RefreshCw size={14} className={syncBusy ? 'animate-spin' : ''} /> Sync Now
          </button>
        )}
        {config && (
          <button onClick={disable} className="flex items-center gap-2 px-4 py-2 text-sm bg-red-600/20 hover:bg-red-600/30 text-red-300 rounded-lg transition-colors">
            <Trash2 size={14} /> Disable
          </button>
        )}
      </div>

      <p className="text-[11px] text-slate-500">
        Writes are forwarded to the cloud primary, so creating invoices needs connectivity while sync is on.
        Reads always work offline from the local replica. Changing this setting requires an app restart.
      </p>
    </div>
  )
}
