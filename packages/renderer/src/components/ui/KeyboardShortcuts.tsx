import { useEffect } from 'react'
import { X } from 'lucide-react'

const SHORTCUTS = [
  { group: 'Navigation',   keys: ['G', 'D'], description: 'Go to Dashboard'     },
  { group: 'Navigation',   keys: ['G', 'S'], description: 'Go to Sales'         },
  { group: 'Navigation',   keys: ['G', 'P'], description: 'Go to Purchases'     },
  { group: 'Navigation',   keys: ['G', 'I'], description: 'Go to Inventory'     },
  { group: 'Navigation',   keys: ['G', 'C'], description: 'Go to Customers'     },
  { group: 'Navigation',   keys: ['G', 'R'], description: 'Go to Reports'       },
  { group: 'General',      keys: ['Ctrl', 'K'],   description: 'Open Command Palette' },
  { group: 'General',      keys: ['?'],            description: 'Show this help'       },
  { group: 'General',      keys: ['Esc'],          description: 'Close modals / cancel' },
  { group: 'POS',          keys: ['F2'],           description: 'Open POS'             },
  { group: 'POS',          keys: ['F10'],          description: 'Confirm sale'         },
]

const GROUPED = SHORTCUTS.reduce<Record<string, typeof SHORTCUTS>>((acc, s) => {
  ;(acc[s.group] ??= []).push(s)
  return acc
}, {})

interface Props {
  open: boolean
  onClose: () => void
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-mono bg-slate-700 text-slate-200 border border-slate-600">
      {children}
    </kbd>
  )
}

export default function KeyboardShortcuts({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-xl mx-4 p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-base font-semibold text-white">Keyboard Shortcuts</h2>
          <button onClick={onClose} className="p-1.5 text-slate-500 hover:text-white rounded-lg hover:bg-slate-800 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-5">
          {Object.entries(GROUPED).map(([group, items]) => (
            <div key={group}>
              <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{group}</h3>
              <div className="space-y-1.5">
                {items.map((item) => (
                  <div key={item.description} className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">{item.description}</span>
                    <div className="flex items-center gap-1">
                      {item.keys.map((k, i) => (
                        <span key={i} className="flex items-center gap-1">
                          {i > 0 && <span className="text-slate-600 text-xs">then</span>}
                          <Kbd>{k}</Kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-600 mt-5 text-center">Press <Kbd>?</Kbd> to toggle this overlay</p>
      </div>
    </div>
  )
}
