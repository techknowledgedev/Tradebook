import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Purchases from '../Purchases'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    purchaseInvoices: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
    },
    suppliers: {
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

describe('Purchases Page (Phase 4.7)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockReturnValue(vi.fn())
    vi.mocked(trpc.useUtils).mockReturnValue({
      purchaseInvoices: { list: { invalidate: vi.fn() } },
    } as any)

    vi.mocked(trpc.purchaseInvoices.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.purchaseInvoices.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.suppliers.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.products.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 } } as any)
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 } } as any)
  })

  const renderPurchases = () =>
    render(<BrowserRouter><Purchases /></BrowserRouter>)

  it('renders Purchases title and invoice count', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderPurchases()
    expect(screen.getByText('Purchases')).toBeInTheDocument()
    expect(screen.getByText('0 invoices')).toBeInTheDocument()
  })

  it('displays purchase invoice list', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, invoiceNo: 'PI-001', invoiceDate: '2024-01-15', supplierId: null, total: 50000, cashPaid: 50000, status: 'paid', deletedAt: null },
        { id: 2, invoiceNo: 'PI-002', invoiceDate: '2024-01-16', supplierId: null, total: 30000, cashPaid: 0, status: 'confirmed', deletedAt: null },
      ], total: 2 }, isLoading: false,
    } as any)

    renderPurchases()
    expect(screen.getByText('PI-001')).toBeInTheDocument()
    expect(screen.getByText('PI-002')).toBeInTheDocument()
  })

  it('"New Purchase" button opens modal', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderPurchases()
    fireEvent.click(screen.getByRole('button', { name: /new purchase/i }))
    expect(screen.getByText(/new purchase invoice/i)).toBeInTheDocument()
  })

  it('shows empty state when no purchases', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderPurchases()
    expect(screen.getByText(/no purchase invoices yet/i)).toBeInTheDocument()
  })

  it('shows loading state while fetching', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: undefined, isLoading: true,
    } as any)

    renderPurchases()
    const table = screen.getByRole('table')
    expect(table.innerHTML).toContain('animate-spin')
  })

  it('search input is rendered', () => {
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderPurchases()
    expect(screen.getByPlaceholderText(/search/i)).toBeInTheDocument()
  })
})
