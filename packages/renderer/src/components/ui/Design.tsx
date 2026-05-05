import type { ElementType, ReactNode } from 'react'

function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(' ')
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost'

export function Button({
  variant = 'secondary',
  size,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'sm' }) {
  return (
    <button
      {...props}
      className={cx(
        variant === 'primary' ? 'btn-primary' : variant === 'ghost' ? 'btn-ghost' : 'btn-secondary',
        size === 'sm' && 'btn-sm',
        className,
      )}
    />
  )
}

export function IconButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={cx('icon-btn', className)} />
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('card', className)}>{children}</div>
}

export function FilterBar({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('filter-bar', className)}>{children}</div>
}

export function MetricGrid({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('metric-grid', className)}>{children}</div>
}

export function SummaryPanel({
  title,
  children,
  className,
}: {
  title?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <aside className={cx('summary-panel', className)}>
      {title && <div className="card-header"><h3 className="card-title">{title}</h3></div>}
      <div className="card-pad">{children}</div>
    </aside>
  )
}

export function FormSection({
  title,
  children,
  className,
}: {
  title: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('form-section', className)}>
      <h3 className="form-section-title">{title}</h3>
      {children}
    </section>
  )
}

export function TabBar<T extends string>({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: T; label: string }>
  active: T
  onChange: (id: T) => void
}) {
  return (
    <div className="overflow-x-auto">
      <div className="tab-bar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={cx('tab-button', active === tab.id && 'tab-button-active')}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="page-header">
      <div>
        <h2 className="page-title">{title}</h2>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="toolbar">{actions}</div>}
    </div>
  )
}

export function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'blue',
  onClick,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  icon?: ElementType
  tone?: 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'neutral'
  onClick?: () => void
}) {
  const toneClass = {
    blue: 'text-blue-600 bg-blue-500/10 border-blue-500/20',
    green: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20',
    amber: 'text-amber-600 bg-amber-500/10 border-amber-500/20',
    red: 'text-red-600 bg-red-500/10 border-red-500/20',
    violet: 'text-violet-600 bg-violet-500/10 border-violet-500/20',
    neutral: 'text-slate-500 bg-slate-500/10 border-slate-500/20',
  }[tone]

  const content = (
    <>
      {Icon && (
        <div className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border', toneClass)}>
          <Icon size={18} />
        </div>
      )}
      <div className="min-w-0">
        <p className="metric-label truncate">{label}</p>
        <div className="metric-value truncate">{value}</div>
        {sub && <p className="mt-1 truncate text-xs text-muted">{sub}</p>}
      </div>
    </>
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="metric-card flex w-full items-center gap-3 text-left hover:border-accent">
        {content}
      </button>
    )
  }

  return <div className="metric-card flex items-center gap-3">{content}</div>
}
