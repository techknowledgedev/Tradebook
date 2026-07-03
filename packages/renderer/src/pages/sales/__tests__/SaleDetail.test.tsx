import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import SaleDetail from '../SaleDetail'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    saleInvoices: {
      byId:        { useQuery: vi.fn() },
      delete:      { useMutation: vi.fn() },
      setEInvoice: { useMutation: vi.fn() },
      list:        { invalidate: vi.fn() },
    },
    payments: {
      listBySale: { useQuery: vi.fn() },
      create:     { useMutation: vi.fn() },
    },
    customers: { list: { useQuery: vi.fn() } },
    settings:  { get:  { useQuery: vi.fn() } },
    deliveryChallans: {
      byInvoiceId: { useQuery: vi.fn() },
      create:      { useMutation: vi.fn() },
      update:      { useMutation: vi.fn() },
    },
    auditLogs: {
      saleTimeline: { useQuery: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))
vi.mock('@/utils/pdfExport', () => ({ generateInvoicePdf: vi.fn(), generateChallanPdf: vi.fn() }))
vi.mock('@/hooks/useLicense', () => ({ useLicense: () => ({ payload: { features: ['whatsapp', 'sms'] } }), hasFeature: () => true }))

const mockInvoice = {
  id: 1,
  invoiceNo: 'INV-2024-0001',
  invoiceDate: '2024-01-15',
  dueDate: null,
  status: 'confirmed',
  customerId: 1,
  paymentMethod: 'cash',
  subtotal: 100000,
  discountAmount: 0,
  taxAmount: 0,
  total: 100000,
  amountPaid: 0,
  notes: null,
  invoiceType: 'sale',
  items: [
    {
      id: 1, productId: 1, productName: 'Test Product', sku: 'PRD001', unit: 'pcs',
      quantity: 2, sellingPrice: 50000, discountAmount: 0, taxAmount: 0, taxRate: 0,
      lineTotal: 100000,
    },
  ],
}

const mockCustomers = {
  rows: [{ id: 1, name: 'John Customer', phone: '111-1111', address: '123 St', taxId: null }],
  total: 1,
}

describe('SaleDetail Page (Phase 4.5)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({
      saleInvoices: { byId: { invalidate: vi.fn() }, list: { invalidate: vi.fn() } },
      payments:     { listBySale: { invalidate: vi.fn() } },
      deliveryChallans: { byInvoiceId: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.saleInvoices.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.saleInvoices.setEInvoice.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.payments.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.deliveryChallans.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.deliveryChallans.update.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.deliveryChallans.byInvoiceId.useQuery).mockReturnValue({ data: null, isLoading: false } as any)
    vi.mocked(trpc.auditLogs.saleTimeline.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.payments.listBySale.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({ data: mockCustomers, isLoading: false } as any)
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({ data: { currencySymbol: '₹', businessName: 'Test Biz' }, isLoading: false } as any)
  })

  const renderPage = (id = '1') =>
    render(
      <MemoryRouter initialEntries={[`/sales/${id}`]}>
        <Routes>
          <Route path="/sales/:id" element={<SaleDetail />} />
        </Routes>
      </MemoryRouter>
    )

  it('renders invoice number in heading', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    const headings = screen.getAllByText('INV-2024-0001')
    expect(headings.length).toBeGreaterThan(0)
  })

  it('shows line item product name', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    const products = screen.getAllByText('Test Product')
    expect(products.length).toBeGreaterThan(0)
  })

  it('shows Record Payment button for confirmed invoice', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument()
  })

  it('opens Record Payment modal', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /record payment/i }))
    expect(screen.queryAllByRole('button', { name: /cancel/i }).length).toBeGreaterThan(0)
  })

  it('shows loading spinner while fetching', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })

  it('shows not found message for missing invoice', () => {
    vi.mocked(trpc.saleInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/invoice not found/i)).toBeInTheDocument()
  })
})
