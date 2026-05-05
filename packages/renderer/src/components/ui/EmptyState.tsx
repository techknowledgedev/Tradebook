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
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-color)' }}>
        <Icon size={26} style={{ color: 'var(--text-muted)' }} />
      </div>
      <h3 className="mb-1 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>{title}</h3>
      {message && <p className="mb-4 max-w-xs text-sm" style={{ color: 'var(--text-muted)' }}>{message}</p>}
      {action}
    </div>
  )
}
