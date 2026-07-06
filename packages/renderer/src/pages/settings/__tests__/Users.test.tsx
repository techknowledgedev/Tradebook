import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import UsersPage from '../Users'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    users: {
      list:         { useQuery: vi.fn() },
      create:       { useMutation: vi.fn() },
      update:       { useMutation: vi.fn() },
      resetPassword:{ useMutation: vi.fn() },
      toggleActive: { useMutation: vi.fn() },
    },
    branches: {
      list: { useQuery: vi.fn(() => ({ data: [], isLoading: false })) },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))

vi.mock('@tradebook/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tradebook/shared')>()
  return { ...actual, fmtDateTime: (d: string) => d }
})

const mockUsers = [
  { id: 1, username: 'admin', displayName: 'Admin User', role: 'admin', isActive: true, lastLoginAt: null },
  { id: 2, username: 'cashier1', displayName: 'Jane Cashier', role: 'cashier', isActive: true, lastLoginAt: null },
]

describe('Users Page (Phase 4.16)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({
      users: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.users.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.users.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.users.resetPassword.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.users.toggleActive.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderPage = () => render(<BrowserRouter><UsersPage /></BrowserRouter>)

  it('renders Users title', () => {
    vi.mocked(trpc.users.list.useQuery).mockReturnValue({ data: mockUsers, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Users')).toBeInTheDocument()
  })

  it('shows user list', () => {
    vi.mocked(trpc.users.list.useQuery).mockReturnValue({ data: mockUsers, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Admin User')).toBeInTheDocument()
    expect(screen.getByText('Jane Cashier')).toBeInTheDocument()
  })

  it('opens Add User modal', () => {
    vi.mocked(trpc.users.list.useQuery).mockReturnValue({ data: mockUsers, isLoading: false } as any)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /add user/i }))
    expect(screen.getByText(/cancel/i)).toBeInTheDocument()
  })

  it('shows empty state when no users', () => {
    vi.mocked(trpc.users.list.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/no users yet/i)).toBeInTheDocument()
  })

  it('shows loading spinner', () => {
    vi.mocked(trpc.users.list.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })
})
