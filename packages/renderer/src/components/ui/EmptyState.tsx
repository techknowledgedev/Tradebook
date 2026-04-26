import type { LucideIcon } from 'lucide-react'
import { PackageSearch } from 'lucide-react'

interface EmptyStateProps {
  icon?:    LucideIcon
  title:    string
  message?: string
  action?:  React.ReactNode
}

export default function EmptyState({ icon: Icon = PackageSearch, title, message, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center mb-4">
        <Icon size={28} className="text-slate-500" />
      </div>
      <h3 className="text-base font-semibold text-white mb-1">{title}</h3>
      {message && <p className="text-sm text-slate-500 max-w-xs mb-4">{message}</p>}
      {action}
    </div>
  )
}
