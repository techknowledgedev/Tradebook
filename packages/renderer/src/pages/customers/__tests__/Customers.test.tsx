import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Customers from '../Customers'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    customers: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      update: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
      bulkImport: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual as any, useNavigate: () => vi.fn() }
})

describe('Customers Page (Phase 4.10)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockReturnValue(vi.fn())
    vi.mocked(trpc.useUtils).mockReturnValue({
      customers: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.customers.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.customers.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.customers.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.customers.bulkImport.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderCustomers = () =>
    render(<BrowserRouter><Customers /></BrowserRouter>)

  it('renders Customers title and count', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderCustomers()
    expect(screen.getByText('Customers')).toBeInTheDocument()
    expect(screen.getByText('0 customers')).toBeInTheDocument()
  })

  it('displays customer list', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, name: 'Alice Smith', phone: '03001234567', city: 'Karachi', email: '', customerType: 'retail', balance: 0, deletedAt: null },
        { id: 2, name: 'Bob Khan', phone: '03111234567', city: 'Lahore', email: '', customerType: 'wholesale', balance: 5000, deletedAt: null },
      ], total: 2 }, isLoading: false,
    } as any)

    renderCustomers()
    expect(screen.getByText('Alice Smith')).toBeInTheDocument()
    expect(screen.getByText('Bob Khan')).toBeInTheDocument()
  })

  it('"Add Customer" button opens modal', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderCustomers()
    const addButtons = screen.getAllByRole('button', { name: /add customer/i })
    fireEvent.click(addButtons[0])
    // After clicking, the form modal opens - Cancel button appears
    const cancelButtons = screen.queryAllByRole('button', { name: /cancel/i })
    expect(cancelButtons.length).toBeGreaterThan(0)
  })

  it('shows outstanding balance with red text for positive balance', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, name: 'Bob Khan', phone: '', city: '', email: '', customerType: 'retail', balance: 5000, deletedAt: null },
      ], total: 1 }, isLoading: false,
    } as any)

    renderCustomers()
    const balanceCell = screen.getByText(/₹ 50\.00/)
    expect(balanceCell.className).toContain('text-red')
  })

  it('shows empty state when no customers', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderCustomers()
    expect(screen.getByText(/no customers yet/i)).toBeInTheDocument()
  })

  it('delete sets confirm dialog', () => {
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, name: 'Alice Smith', phone: '', city: '', email: '', customerType: 'retail', balance: 0, deletedAt: null },
      ], total: 1 }, isLoading: false,
    } as any)

    renderCustomers()
    const row = screen.getByText('Alice Smith').closest('tr')
    const deleteBtn = row?.querySelector('button[class*="text-slate-400"]')
    const btns = row?.querySelectorAll('button')
    // Trash button is the last one in the row
    if (btns && btns.length > 0) {
      fireEvent.click(btns[btns.length - 1])
      expect(screen.getByText('Delete Customer?')).toBeInTheDocument()
    }
  })
})
