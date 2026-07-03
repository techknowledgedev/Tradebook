import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Suppliers from '../Suppliers'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    suppliers: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      update: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

describe('Suppliers Page (Phase 4.10 - Suppliers)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockReturnValue(vi.fn())
    vi.mocked(trpc.useUtils).mockReturnValue({
      suppliers: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.suppliers.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.suppliers.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.suppliers.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderSuppliers = () =>
    render(<BrowserRouter><Suppliers /></BrowserRouter>)

  it('renders Suppliers title and count', () => {
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderSuppliers()
    expect(screen.getByText('Suppliers')).toBeInTheDocument()
    expect(screen.getByText('0 suppliers')).toBeInTheDocument()
  })

  it('displays supplier list', () => {
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, name: 'Tech Corp', phone: '03001234567', email: 'tech@corp.com', city: 'Karachi', balance: 0, deletedAt: null },
        { id: 2, name: 'Import Co', phone: '03111234567', email: '', city: 'Lahore', balance: 20000, deletedAt: null },
      ], total: 2 }, isLoading: false,
    } as any)

    renderSuppliers()
    expect(screen.getByText('Tech Corp')).toBeInTheDocument()
    expect(screen.getByText('Import Co')).toBeInTheDocument()
  })

  it('"Add Supplier" button opens modal', () => {
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderSuppliers()
    const addButtons = screen.getAllByRole('button', { name: /add supplier/i })
    fireEvent.click(addButtons[0]!)
    const cancelButtons = screen.queryAllByRole('button', { name: /cancel/i })
    expect(cancelButtons.length).toBeGreaterThan(0)
  })

  it('shows empty state when no suppliers', () => {
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderSuppliers()
    expect(screen.getByText(/no suppliers yet/i)).toBeInTheDocument()
  })

  it('outstanding balance shown in red for positive balance', () => {
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, name: 'Import Co', phone: '', email: '', city: '', balance: 20000, deletedAt: null },
      ], total: 1 }, isLoading: false,
    } as any)

    renderSuppliers()
    // 20000 paisa => ₹ 200.00 (INR is the default currency)
    const balanceCell = screen.getByText(/₹\s*200\.00/)
    expect(balanceCell.className).toContain('text-red-400')
  })
})
