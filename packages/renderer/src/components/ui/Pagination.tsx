import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationProps {
  page:    number
  perPage: number
  total:   number
  onPage:  (p: number) => void
}

export default function Pagination({ page, perPage, total, onPage }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / perPage))
  const from = total === 0 ? 0 : (page - 1) * perPage + 1
  const to   = Math.min(page * perPage, total)

  return (
    <div className="flex items-center justify-between pt-3 text-sm" style={{ color: 'var(--text-muted)' }}>
      <span>Showing {from}–{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className="icon-btn disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronLeft size={16} />
        </button>
        <span className="px-3 py-1 tabular-nums" style={{ color: 'var(--text-primary)' }}>{page} / {totalPages}</span>
        <button
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
          className="icon-btn disabled:pointer-events-none disabled:opacity-30"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  )
}
