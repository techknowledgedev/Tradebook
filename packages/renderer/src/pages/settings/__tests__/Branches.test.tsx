import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Branches from '../Branches'
import { trpc } from '@/trpc'

vi.mock('@/trpc', () => ({
  trpc: {
    branches: {
      list:       { useQuery: vi.fn() },
      create:     { useMutation: vi.fn() },
      update:     { useMutation: vi.fn() },
      delete:     { useMutation: vi.fn() },
      setDefault: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

const mockBranches = [
  { id: 1, name: 'Main Branch', address: '123 Main St', phone: '111-1111', isDefault: true, isActive: true },
  { id: 2, name: 'City Branch', address: '456 City Ave', phone: '222-2222', isDefault: false, isActive: true },
]

describe('Branches Page (Phase 4.17)', () => {
  beforeEach(() => {
    vi.mocked(trpc.useUtils).mockReturnValue({
      branches: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.branches.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.branches.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.branches.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.branches.setDefault.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderPage = () => render(<BrowserRouter><Branches /></BrowserRouter>)

  it('renders Branches title', () => {
    vi.mocked(trpc.branches.list.useQuery).mockReturnValue({ data: mockBranches, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Branches')).toBeInTheDocument()
  })

  it('shows branch names', () => {
    vi.mocked(trpc.branches.list.useQuery).mockReturnValue({ data: mockBranches, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Main Branch')).toBeInTheDocument()
    expect(screen.getByText('City Branch')).toBeInTheDocument()
  })

  it('marks default branch with badge', () => {
    vi.mocked(trpc.branches.list.useQuery).mockReturnValue({ data: mockBranches, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Default')).toBeInTheDocument()
  })

  it('opens Add Branch modal', () => {
    vi.mocked(trpc.branches.list.useQuery).mockReturnValue({ data: mockBranches, isLoading: false } as any)
    renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: /add branch/i })[0]!)
    expect(screen.queryAllByRole('button', { name: /cancel/i }).length).toBeGreaterThan(0)
  })

  it('shows empty state when no branches', () => {
    vi.mocked(trpc.branches.list.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/no branches yet/i)).toBeInTheDocument()
  })
})
