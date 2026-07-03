import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Expenses from '../Expenses'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    expenses: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
      categories: {
        list: { useQuery: vi.fn() },
        create: { useMutation: vi.fn() },
      },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

describe('Expenses Page (Phase 4.12)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockReturnValue(vi.fn())
    vi.mocked(trpc.useUtils).mockReturnValue({
      expenses: { list: { invalidate: vi.fn() }, categories: { list: { invalidate: vi.fn() } } },
    } as any)
    vi.mocked(trpc.expenses.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.expenses.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.expenses.categories.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.expenses.categories.list.useQuery).mockReturnValue({ data: [] } as any)
  })

  const renderExpenses = () =>
    render(<BrowserRouter><Expenses /></BrowserRouter>)

  it('renders Expenses title', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderExpenses()
    expect(screen.getByText('Expenses')).toBeInTheDocument()
  })

  it('displays expenses in a list', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, description: 'Office Rent', amount: 50000, paidAt: '2024-01-15', categoryId: null, method: 'cash', reference: '' },
        { id: 2, description: 'Electricity Bill', amount: 10000, paidAt: '2024-01-16', categoryId: null, method: 'cash', reference: '' },
      ], total: 2 }, isLoading: false,
    } as any)

    renderExpenses()
    expect(screen.getByText('Office Rent')).toBeInTheDocument()
    expect(screen.getByText('Electricity Bill')).toBeInTheDocument()
  })

  it('"Add Expense" button opens modal', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderExpenses()
    const addButtons = screen.getAllByRole('button', { name: /add expense/i })
    fireEvent.click(addButtons[0])
    // After clicking, the slide panel or form opens
    const cancelButtons = screen.queryAllByRole('button', { name: /cancel/i })
    expect(cancelButtons.length).toBeGreaterThan(0)
  })

  it('shows total amount calculated from rows', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, description: 'Rent', amount: 50000, paidAt: '2024-01-15', categoryId: null, method: 'cash', reference: '' },
        { id: 2, description: 'Electric', amount: 10000, paidAt: '2024-01-16', categoryId: null, method: 'cash', reference: '' },
      ], total: 2 }, isLoading: false,
    } as any)

    renderExpenses()
    // Total: 50000 + 10000 = 60000 paisa => ₹ 600.00 (INR is the default currency)
    expect(screen.getByText(/Total: ₹\s*600\.00/)).toBeInTheDocument()
  })

  it('shows empty state when no expenses', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderExpenses()
    expect(screen.getByText(/no expenses in this period/i)).toBeInTheDocument()
  })

  it('date range filters are present', () => {
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderExpenses()
    expect(screen.getByText(/from/i)).toBeInTheDocument()
  })
})
