import { useState } from 'react'
import { Key, CheckCircle2, XCircle, AlertCircle, Trash2, Loader2, Clock } from 'lucide-react'
import { useLicenseStore } from '@/stores/license.store'
import { useUIStore }      from '@/stores/ui.store'

const FEATURE_LABELS: Record<string, string> = {
  whatsapp:       'WhatsApp Invoice Sharing',
  sms:            'SMS Payment Reminders',
  barcode:        'Barcode Scanner',
  analytics:      'Advanced Reports & Analytics',
  quotations:     'Quotation Module',
  templates:      'Custom Invoice Templates',
  'csv-import':   'Bulk CSV Import',
  'multi-currency': 'Multi-Currency',
  'cloud-backup': 'Cloud Backup',
  recurring:      'Recurring Invoices',
  'gst-filing':   'GST Filing Reports',
  all:            'All Features (All-Inclusive)',
}

function FeatureChip({ id }: { id: string }) {
  const label = FEATURE_LABELS[id] ?? id
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-600/20 text-indigo-300 border border-indigo-600/30">
      <CheckCircle2 size={11} />
      {label}
    </span>
  )
}

export default function LicensePanel() {
  const addToast   = useUIStore((s) => s.addToast)
  const payload    = useLicenseStore((s) => s.payload)
  const status     = useLicenseStore((s) => s.status)
  const setLicense = useLicenseStore((s) => s.setLicense)
  const clear      = useLicenseStore((s) => s.clearLicense)

  const [keyInput,    setKeyInput]    = useState('')
  const [activating,  setActivating]  = useState(false)
  const [activateErr, setActivateErr] = useState<string | null>(null)
  const [clearing,    setClearing]    = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)

  const isDesktop = Boolean(window.__ELECTRON__ && window.api?.activateLicense)

  async function handleActivate() {
    if (!keyInput.trim()) return
    setActivating(true)
    setActivateErr(null)
    try {
      const result = await window.api!.activateLicense(keyInput.trim())
      if (result.valid && result.payload) {
        setLicense(result.payload)
        setKeyInput('')
        addToast({ type: 'success', title: 'License activated', message: `Welcome, ${result.payload.email}!` })
      } else {
        setActivateErr(result.error ?? 'Invalid license key.')
      }
    } catch {
      setActivateErr('Could not validate license key. Please try again.')
    } finally {
      setActivating(false)
    }
  }

  async function handleClear() {
    setClearing(true)
    try {
      await window.api!.clearLicense()
      clear()
      setConfirmClear(false)
      addToast({ type: 'success', title: 'License removed' })
    } catch {
      addToast({ type: 'error', title: 'Error', message: 'Could not remove license.' })
    } finally {
      setClearing(false)
    }
  }

  return (
    <div className="p-6 space-y-6 max-w-2xl">
      {/* Header */}
      <div>
        <h2 className="text-lg font-semibold text-white flex items-center gap-2">
          <Key size={18} className="text-indigo-400" />
          License
        </h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Unlock premium features by entering your TradeBook license key.
        </p>
      </div>

      {/* Status card */}
      {status === 'loading' && (
        <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-800/50 border border-slate-700/50">
          <Loader2 size={18} className="animate-spin text-slate-400" />
          <span className="text-sm text-slate-400">Checking license status…</span>
        </div>
      )}

      {status !== 'loading' && payload && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-400" />
              <span className="text-sm font-semibold text-emerald-300">License Active</span>
            </div>
            <span className="text-xs text-emerald-500/70">
              {payload.expiresAt
                ? `Expires ${new Date(payload.expiresAt).toLocaleDateString()}`
                : 'Lifetime License'}
            </span>
          </div>

          {/* Grace period warning — shown when activated offline, not yet server-verified */}
          {payload.gracePeriod && (
            <div className="flex items-start gap-3 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3.5 py-3">
              <Clock size={16} className="text-amber-400 mt-0.5 shrink-0" />
              <div className="text-xs text-amber-300 space-y-0.5">
                <p className="font-semibold">Verification pending — {payload.graceDaysLeft} day{payload.graceDaysLeft !== 1 ? 's' : ''} remaining</p>
                <p className="text-amber-400/80">
                  This license was activated offline. Connect to the internet within {payload.graceDaysLeft} day{payload.graceDaysLeft !== 1 ? 's' : ''} so
                  TradeBook can verify your seat. Premium features will be locked after the grace period expires.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Customer</p>
              <p className="text-slate-200">{payload.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 uppercase tracking-wide mb-0.5">Issued</p>
              <p className="text-slate-200">{new Date(payload.issuedAt).toLocaleDateString()}</p>
            </div>
          </div>

          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide mb-2">Unlocked Features</p>
            <div className="flex flex-wrap gap-2">
              {payload.features.map((f) => <FeatureChip key={f} id={f} />)}
            </div>
          </div>

          {/* Clear license */}
          {isDesktop && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex items-center gap-2 text-xs text-slate-500 hover:text-red-400 transition-colors mt-1"
            >
              <Trash2 size={13} /> Remove license key
            </button>
          )}
          {isDesktop && confirmClear && (
            <div className="flex items-center gap-3 pt-1">
              <span className="text-xs text-slate-400">Remove license and lock premium features?</span>
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                className="text-xs text-red-400 hover:text-red-300 font-medium"
              >
                {clearing ? 'Removing…' : 'Yes, remove'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-xs text-slate-500 hover:text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {status !== 'loading' && !payload && (
        <div className="bg-slate-800/50 border border-slate-700/50 rounded-xl p-4 flex items-center gap-3">
          <XCircle size={18} className="text-slate-500" />
          <span className="text-sm text-slate-400">No active license — using free tier.</span>
        </div>
      )}

      {/* Activate form */}
      {isDesktop && (
        <div className="space-y-3">
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wide">
            Activate License Key
          </label>
          <textarea
            value={keyInput}
            onChange={(e) => { setKeyInput(e.target.value); setActivateErr(null) }}
            rows={4}
            placeholder="Paste your license key here…"
            className="input w-full resize-none font-mono text-xs leading-relaxed"
          />
          {activateErr && (
            <div className="flex items-center gap-2 text-sm text-red-400">
              <AlertCircle size={14} />
              {activateErr}
            </div>
          )}
          <button
            type="button"
            onClick={handleActivate}
            disabled={activating || !keyInput.trim()}
            className="btn-primary flex items-center gap-2"
          >
            {activating && <Loader2 size={14} className="animate-spin" />}
            {activating ? 'Validating…' : 'Activate'}
          </button>
        </div>
      )}

      {!isDesktop && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 text-sm text-amber-400">
          License activation is only available in the desktop app.
        </div>
      )}

      {/* Info */}
      <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-800">
        <p>License keys are single-use and tied to your account email.</p>
        <p>Keys work fully offline — no internet required after activation.</p>
        <p>To purchase a license, visit the TradeBook website or contact support.</p>
      </div>
    </div>
  )
}
