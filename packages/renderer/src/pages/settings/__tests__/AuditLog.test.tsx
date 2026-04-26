import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import AuditLog from '../AuditLog'
import { trpc } from '@/trpc'

vi.mock('@/trpc', () => ({
  trpc: {
    auditLogs: {
      list:  { useQuery: vi.fn() },
      purge: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

const mockRows = [
  { id: 1, action: 'create', entity: 'product', entityId: 1, userId: 1, userDisplay: 'Admin', meta: null, createdAt: '2024-01-01T10:00:00Z' },
  { id: 2, action: 'login',  entity: 'user',    entityId: 1, userId: 1, userDisplay: 'Admin', meta: null, createdAt: '2024-01-01T09:00:00Z' },
  { id: 3, action: 'delete', entity: 'expense', entityId: 5, userId: 1, userDisplay: 'Admin', meta: null, createdAt: '2024-01-01T08:00:00Z' },
]

describe('AuditLog Page (Phase 4.18)', () => {
  beforeEach(() => {
    vi.mocked(trpc.useUtils).mockReturnValue({
      auditLogs: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.auditLogs.purge.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderPage = () => render(<BrowserRouter><AuditLog /></BrowserRouter>)

  it('renders Audit Log title', () => {
    vi.mocked(trpc.auditLogs.list.useQuery).mockReturnValue({ data: { rows: mockRows, total: 3 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Audit Log')).toBeInTheDocument()
  })

  it('shows log entries', () => {
    vi.mocked(trpc.auditLogs.list.useQuery).mockReturnValue({ data: { rows: mockRows, total: 3 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('create')).toBeInTheDocument()
    expect(screen.getByText('login')).toBeInTheDocument()
  })

  it('shows empty state when no logs', () => {
    vi.mocked(trpc.auditLogs.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/no audit log entries/i)).toBeInTheDocument()
  })

  it('shows loading spinner', () => {
    vi.mocked(trpc.auditLogs.list.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })
})
