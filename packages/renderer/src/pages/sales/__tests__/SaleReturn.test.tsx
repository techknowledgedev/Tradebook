import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SaleReturn from '../SaleReturn'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    saleInvoices: {
      byId: { useQuery: vi.fn() },
    },
    saleReturns: {
      create: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))

const mockInvoice = {
  id: 1,
  invoiceNo: 'INV-2024-0001',
  invoiceDate: '2024-01-15',
  status: 'confirmed',
  items: [
    { id: 1, productId: 1, productName: 'Return Item', sku: 'PRD001', unit: 'pcs', quantity: 5, sellingPrice: 20000,  lineTotal: 100000, discountAmount: 0 },
  ],
}

describe('SaleReturn Page (Phase 4.6)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({
      saleInvoices: { byId: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.saleReturns.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
  })

  const renderPage = (id = '1') =>
    render(
      <MemoryRouter initialEntries={[`/sales/${id}/return`]}>
        <Routes>
          <Route path="/sales/:id/return" element={<SaleReturn />} />
        </Routes>
      </MemoryRouter>
    )

  it('renders Create Return title', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    const headings = screen.getAllByText(/create return/i)
    expect(headings.length).toBeGreaterThan(0)
  })

  it('shows invoice number in subtitle', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/INV-2024-0001/)).toBeInTheDocument()
  })

  it('shows line item from invoice', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Return Item')).toBeInTheDocument()
  })

  it('shows loading spinner', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })

  it('shows not found for missing invoice', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/invoice not found/i)).toBeInTheDocument()
  })
})
