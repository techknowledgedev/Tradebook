type Variant = 'green' | 'red' | 'yellow' | 'blue' | 'gray' | 'indigo' | 'orange'

const cls: Record<Variant, string> = {
  green:  'bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/25',
  red:    'bg-red-500/10 text-red-600 ring-1 ring-red-500/25',
  yellow: 'bg-yellow-500/10 text-yellow-700 ring-1 ring-yellow-500/25',
  orange: 'bg-orange-500/10 text-orange-600 ring-1 ring-orange-500/25',
  blue:   'bg-blue-500/10 text-blue-600 ring-1 ring-blue-500/25',
  gray:   'bg-slate-500/10 text-slate-600 ring-1 ring-slate-500/20',
  indigo: 'bg-indigo-500/10 text-indigo-600 ring-1 ring-indigo-500/25',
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
