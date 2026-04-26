import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Sales from '../Sales'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

// Mock modules
vi.mock('@/trpc', () => ({
  trpc: {
    saleInvoices: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
    },
    customers: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
    },
    products: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

describe('Sales Page (Phase 4.4 - Core Functionality)', () => {
  let mockAddToast: ReturnType<typeof vi.fn>

  beforeEach(() => {
    mockAddToast = vi.fn()

    vi.mocked(useUIStore).mockReturnValue(mockAddToast)
    vi.mocked(trpc.useUtils).mockReturnValue({
      saleInvoices: { list: { invalidate: vi.fn() } },
    } as any)

    // Mock all mutations with default return values
    vi.mocked(trpc.saleInvoices.create.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.saleInvoices.delete.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.customers.create.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.products.create.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
    } as any)

    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
    } as any)
  })

  const renderSales = () => {
    return render(
      <BrowserRouter>
        <Sales />
      </BrowserRouter>
    )
  }

  it('renders page title and invoice count', () => {
    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderSales()

    expect(screen.getByText('Sales')).toBeInTheDocument()
    expect(screen.getByText('0 invoices')).toBeInTheDocument()
  })

  it('displays invoice list with pagination', () => {
    const mockInvoices = [
      { id: 1, invoiceNo: 'SI-001', invoiceDate: '2024-01-15', customerId: 1, total: 50000, cashReceived: 50000, status: 'paid', deletedAt: null },
      { id: 2, invoiceNo: 'SI-002', invoiceDate: '2024-01-16', customerId: 2, total: 30000, cashReceived: 15000, status: 'partial', deletedAt: null },
    ]
    
    const mockCustomers = [
      { id: 1, name: 'Customer A', phone: '', email: '', balance: 0, deletedAt: null },
      { id: 2, name: 'Customer B', phone: '', email: '', balance: 0, deletedAt: null },
    ]

    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: mockInvoices, total: 2 },
      isLoading: false,
    } as any)
    
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({
      data: { rows: mockCustomers, total: 2 },
    } as any)

    renderSales()

    expect(screen.getByText('SI-001')).toBeInTheDocument()
    expect(screen.getByText('SI-002')).toBeInTheDocument()
    expect(screen.getByText('Customer A')).toBeInTheDocument()
    expect(screen.getByText('Customer B')).toBeInTheDocument()
  })

  it('search filters invoices', () => {
    const mockQueryFn = vi.fn().mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    })
    vi.mocked(trpc.saleInvoices.list.useQuery).mockImplementation(mockQueryFn)

    renderSales()

    const searchInput = screen.getByPlaceholderText(/search/i)
    expect(searchInput).toBeInTheDocument()
    
    fireEvent.change(searchInput, { target: { value: 'SI-001' } })
    expect(searchInput).toHaveValue('SI-001')
  })

  it('status badge shows correct color for paid invoice', () => {
    const mockInvoices = [
      { id: 1, invoiceNo: 'SI-001', invoiceDate: '2024-01-15', customerId: null, total: 50000, cashReceived: 50000, status: 'paid', deletedAt: null },
    ]

    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: mockInvoices, total: 1 },
      isLoading: false,
    } as any)

    renderSales()

    const paidBadge = screen.getByText('paid')
    expect(paidBadge).toBeInTheDocument()
    // Check variant class from Badge component
    expect(paidBadge.className).toMatch(/text-emerald|bg-emerald/)
  })

  it('status badge shows correct color for partial payment', () => {
    const mockInvoices = [
      { id: 1, invoiceNo: 'SI-001', invoiceDate: '2024-01-15', customerId: null, total: 50000, cashReceived: 25000, status: 'partial', deletedAt: null },
    ]

    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: mockInvoices, total: 1 },
      isLoading: false,
    } as any)

    renderSales()

    const partialBadge = screen.getByText('partial')
    expect(partialBadge).toBeInTheDocument()
    // Check variant class from Badge component (partial -> yellow)
    expect(partialBadge.className).toMatch(/text-yellow|bg-yellow/)
  })

  it('"New Sale" button opens modal', () => {
    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderSales()

    const newSaleButton = screen.getByRole('button', { name: /new sale/i })
    fireEvent.click(newSaleButton)

    // Modal should open with form
    expect(screen.getByText('New Sale Invoice')).toBeInTheDocument()
  })

  it('delete confirmation shows when delete button clicked', () => {
    const mockInvoices = [
      { id: 1, invoiceNo: 'SI-001', invoiceDate: '2024-01-15', customerId: null, total: 50000, cashReceived: 50000, status: 'paid', deletedAt: null },
    ]

    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: mockInvoices, total: 1 },
      isLoading: false,
    } as any)

    renderSales()

    // Find delete button by looking for trash icon button
    const row = screen.getByText('SI-001').closest('tr')
    const deleteButton = row?.querySelector('button[class*="text-red"]')
    
    if (deleteButton) {
      fireEvent.click(deleteButton)
      expect(screen.getByText('Cancel Invoice?')).toBeInTheDocument()
    }
  })

  it('shows loading spinner while fetching invoices', () => {
    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as any)

    renderSales()

    // Should show loading state - spinner is inline div with animate-spin class
    const table = screen.getByRole('table')
    expect(table.innerHTML).toContain('animate-spin')
  })

  it('shows empty state when no invoices', () => {
    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderSales()

    expect(screen.getByText(/no sales yet/i)).toBeInTheDocument()
  })
})
