type Variant = 'green' | 'red' | 'yellow' | 'blue' | 'gray' | 'indigo' | 'orange'

const cls: Record<Variant, string> = {
  green:  'bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30',
  red:    'bg-red-500/15 text-red-400 ring-1 ring-red-500/30',
  yellow: 'bg-yellow-500/15 text-yellow-400 ring-1 ring-yellow-500/30',
  orange: 'bg-orange-500/15 text-orange-400 ring-1 ring-orange-500/30',
  blue:   'bg-blue-500/15 text-blue-400 ring-1 ring-blue-500/30',
  gray:   'bg-slate-500/15 text-slate-400 ring-1 ring-slate-500/30',
  indigo: 'bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30',
}

export default function Badge({ label, variant = 'gray' }: { label: string; variant?: Variant }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${cls[variant]}`}>
      {label}
    </span>
  )
}

/** Map invoice status strings to badge variants */
export function statusVariant(status: string): Variant {
  switch (status) {
    case 'paid':      return 'green'
    case 'partial':   return 'yellow'
    case 'confirmed': return 'blue'
    case 'draft':     return 'gray'
    case 'cancelled': return 'red'
    case 'overdue':   return 'orange'
    default:          return 'gray'
  }
}
