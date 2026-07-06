import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import PurchaseDetail from '../PurchaseDetail'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    purchaseInvoices: {
      byId:   { useQuery: vi.fn() },
      delete: { useMutation: vi.fn() },
    },
    payments: {
      listByPurchase: { useQuery: vi.fn() },
      create:         { useMutation: vi.fn() },
    },
    suppliers: { list: { useQuery: vi.fn() } },
    settings:  { get:  { useQuery: vi.fn() } },
    attachments: {
      list:   { useQuery: vi.fn(() => ({ data: [], isLoading: false })) },
      upload: { useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })) },
      delete: { useMutation: vi.fn(() => ({ mutate: vi.fn(), isPending: false })) },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))
vi.mock('@/utils/pdfExport', () => ({ generateInvoicePdf: vi.fn() }))

const mockInvoice = {
  id: 1,
  invoiceNo: 'PO-2024-0001',
  invoiceDate: '2024-01-15',
  status: 'confirmed',
  supplierId: 1,
  paymentMethod: 'cash',
  subtotal: 80000,
  discountAmount: 0,
  taxAmount: 0,
  shippingCost: 0,
  total: 80000,
  amountPaid: 0,
  notes: null,
  items: [
    {
      id: 1, productId: 1, productName: 'Supply Item', sku: 'SUP001', unit: 'pcs',
      quantity: 4, costPrice: 20000, discountAmount: 0, taxAmount: 0, taxRate: 0,
      lineTotal: 80000,
    },
  ],
}

const mockSuppliers = {
  rows: [{ id: 1, name: 'Acme Supplier', phone: '999-9999', address: '456 St', taxId: null }],
  total: 1,
}

describe('PurchaseDetail Page (Phase 4.8)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({
      purchaseInvoices: { byId: { invalidate: vi.fn() }, list: { invalidate: vi.fn() } },
      payments:         { listByPurchase: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.purchaseInvoices.delete.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.payments.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.payments.listByPurchase.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({ data: mockSuppliers, isLoading: false } as any)
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({ data: { currencySymbol: '₹', businessName: 'Test Biz' }, isLoading: false } as any)
  })

  const renderPage = (id = '1') =>
    render(
      <MemoryRouter initialEntries={[`/purchases/${id}`]}>
        <Routes>
          <Route path="/purchases/:id" element={<PurchaseDetail />} />
        </Routes>
      </MemoryRouter>
    )

  it('renders purchase invoice number', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    const headings = screen.getAllByText('PO-2024-0001')
    expect(headings.length).toBeGreaterThan(0)
  })

  it('shows line item product name', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    const items = screen.getAllByText('Supply Item')
    expect(items.length).toBeGreaterThan(0)
  })

  it('shows Record Payment button', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    expect(screen.getByRole('button', { name: /record payment/i })).toBeInTheDocument()
  })

  it('opens Record Payment modal', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: mockInvoice, isLoading: false } as any)
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /record payment/i }))
    expect(screen.queryAllByRole('button', { name: /cancel/i }).length).toBeGreaterThan(0)
  })

  it('shows loading spinner while fetching', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })

  it('shows not found message for missing invoice', () => {
    vi.mocked(trpc.purchaseInvoices.byId.useQuery).mockReturnValue({ data: undefined, isLoading: false } as any)
    renderPage()
    expect(screen.getByText(/invoice not found/i)).toBeInTheDocument()
  })
})
