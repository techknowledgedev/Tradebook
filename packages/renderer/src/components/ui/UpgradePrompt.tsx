import { Lock, ExternalLink } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

interface UpgradePromptProps {
  /** Display name of the locked feature */
  featureName: string
  /** Feature ID from the registry (e.g. 'barcode') */
  featureId:   string
  /** One-time price string, e.g. '₹999' */
  price?:      string
  /** 'inline' = compact banner inside a form; 'card' = standalone panel */
  variant?:    'inline' | 'card'
}

/**
 * Shown when a feature is not unlocked by the current license.
 * Provides a link to Settings → License to activate a key.
 */
export default function UpgradePrompt({
  featureName,
  featureId,
  price = '₹999',
  variant = 'inline',
}: UpgradePromptProps) {
  const navigate = useNavigate()

  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-400">
        <Lock size={13} className="shrink-0" />
        <span>
          <span className="font-semibold">{featureName}</span> requires a license ({price} one-time).{' '}
          <button
            type="button"
            onClick={() => navigate('/settings')}
            className="underline hover:text-amber-300 transition-colors inline-flex items-center gap-0.5"
          >
            Activate in Settings <ExternalLink size={10} />
          </button>
        </span>
      </div>
    )
  }

  // card variant
  return (
    <div className="flex flex-col items-center gap-4 py-8 px-6 rounded-xl border border-amber-500/25 bg-amber-500/5 text-center">
      <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/25 flex items-center justify-center">
        <Lock size={22} className="text-amber-400" />
      </div>
      <div className="space-y-1">
        <p className="font-semibold text-white">{featureName}</p>
        <p className="text-sm text-slate-400">
          This feature requires a premium license ({price} one-time, no subscription).
        </p>
        <p className="text-xs text-slate-500 font-mono">feature: {featureId}</p>
      </div>
      <button
        type="button"
        onClick={() => navigate('/settings')}
        className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-amber-300 border border-amber-500/30 rounded-lg hover:bg-amber-500/10 transition-colors"
      >
        <ExternalLink size={14} />
        Activate License in Settings
      </button>
    </div>
  )
}
