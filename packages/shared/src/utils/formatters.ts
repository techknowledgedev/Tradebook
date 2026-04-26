import { format, parseISO, isValid } from 'date-fns'

/** Format an ISO date string to a display date (e.g. "15 Jan 2025") */
export function fmtDate(isoDate: string | null | undefined, fmt = 'dd MMM yyyy'): string {
  if (!isoDate) return '—'
  const d = parseISO(isoDate)
  return isValid(d) ? format(d, fmt) : '—'
}

/** Format an ISO datetime string to "dd MMM yyyy, HH:mm" */
export function fmtDateTime(isoDate: string | null | undefined): string {
  return fmtDate(isoDate, 'dd MMM yyyy, HH:mm')
}

/** Return today's date as YYYY-MM-DD */
export function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

/** Return first day of current month as YYYY-MM-DD */
export function firstDayOfMonth(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`
}

/** Format large integer amounts with K / M / B suffixes */
export function fmtCompact(paisa: number): string {
  const n = paisa / 100
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000)     return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000)         return `${(n / 1_000).toFixed(1)}K`
  return n.toFixed(2)
}

/** Pluralise a word */
export function pluralise(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural
}
