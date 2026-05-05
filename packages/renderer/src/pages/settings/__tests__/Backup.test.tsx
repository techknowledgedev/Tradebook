import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Backup from '../Backup'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    backup: {
      list:    { useQuery: vi.fn() },
      create:  { useMutation: vi.fn() },
      restore: { useMutation: vi.fn() },
    },
    settings: {
      get: { useQuery: vi.fn() },
    },
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))

describe('Backup Page (Phase 4.19)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({ data: {}, isLoading: false } as any)
    vi.mocked(trpc.backup.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.backup.restore.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderPage = () => render(<BrowserRouter><Backup /></BrowserRouter>)

  it('renders Backup & Restore title', () => {
    vi.mocked(trpc.backup.list.useQuery).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() } as any)
    renderPage()
    expect(screen.getByText(/backup & restore/i)).toBeInTheDocument()
  })

  it('shows Create Backup button', () => {
    vi.mocked(trpc.backup.list.useQuery).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() } as any)
    renderPage()
    expect(screen.getByRole('button', { name: /create backup now/i })).toBeInTheDocument()
  })

  it('shows web-only notice banner', () => {
    vi.mocked(trpc.backup.list.useQuery).mockReturnValue({ data: [], isLoading: false, refetch: vi.fn() } as any)
    renderPage()
    expect(screen.getByText(/electron desktop app/i)).toBeInTheDocument()
  })
})
