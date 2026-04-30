import { useEffect }    from 'react'
import { X }            from 'lucide-react'
import { useUIStore }   from '@/stores/ui.store'

interface ToastProps {
  id:      string
  type:    'success' | 'error' | 'info' | 'warning'
  title:   string
  message?: string
}

const typeStyles = {
  success: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
  error:   'border-red-500/40     bg-red-500/10     text-red-300',
  info:    'border-blue-500/40    bg-blue-500/10    text-blue-300',
  warning: 'border-amber-500/40   bg-amber-500/10   text-amber-400',
}

export default function Toast({ id, type, title, message }: ToastProps) {
  const dismiss = useUIStore((s) => s.dismissToast)

  useEffect(() => {
    const t = setTimeout(() => dismiss(id), 5000)
    return () => clearTimeout(t)
  }, [id, dismiss])

  return (
    <div
      className={`
        pointer-events-auto flex items-start gap-3 rounded-xl border
        px-4 py-3 shadow-2xl text-sm animate-slide-up
        ${typeStyles[type]}
      `}
    >
      <div className="flex-1 min-w-0">
        <p className="font-semibold">{title}</p>
        {message && <p className="text-xs opacity-80 mt-0.5">{message}</p>}
      </div>
      <button
        onClick={() => dismiss(id)}
        className="flex-shrink-0 opacity-60 hover:opacity-100 transition-opacity"
      >
        <X size={14} />
      </button>
    </div>
  )
}
