import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import POS from '../POS'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    products: {
      list: { useQuery: vi.fn() },
      findByBarcode: { fetch: vi.fn() },
    },
    settings: {
      get: { useQuery: vi.fn() },
    },
    saleInvoices: {
      create:     { useMutation: vi.fn() },
      list:       { invalidate: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({ useUIStore: vi.fn() }))

const mockProducts = [
  { id: 1, name: 'Product A', sku: 'PRD001', unit: 'pcs', sellingPrice: 10000, quantity: 50 },
  { id: 2, name: 'Product B', sku: 'PRD002', unit: 'pcs', sellingPrice: 5000, quantity: 0 },
]

describe('POS Page (Phase 4.14)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockImplementation((sel: any) => {
      const store = { addToast: vi.fn() }
      return sel ? sel(store) : store
    })
    vi.mocked(trpc.useUtils).mockReturnValue({
      saleInvoices: { list: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.saleInvoices.create.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({ data: { defaultTaxRate: 0, currencySymbol: '₹' } } as any)
  })

  const renderPage = () => render(<BrowserRouter><POS /></BrowserRouter>)

  it('renders Point of Sale title', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: mockProducts, total: 2 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Point of Sale')).toBeInTheDocument()
  })

  it('shows product grid', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: mockProducts, total: 2 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Product A')).toBeInTheDocument()
    expect(screen.getByText('Product B')).toBeInTheDocument()
  })

  it('shows out of stock label for zero-quantity product', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: mockProducts, total: 2 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Out of stock')).toBeInTheDocument()
  })

  it('shows cart is empty initially', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: mockProducts, total: 2 }, isLoading: false } as any)
    renderPage()
    expect(screen.getByText('Cart is empty')).toBeInTheDocument()
  })

  it('adds product to cart on click', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: mockProducts, total: 2 }, isLoading: false } as any)
    renderPage()
    // Click "Product A" button
    fireEvent.click(screen.getByText('Product A').closest('button')!)
    // Cart should no longer be empty
    expect(screen.queryByText('Cart is empty')).not.toBeInTheDocument()
  })

  it('shows loading spinner', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: undefined, isLoading: true } as any)
    renderPage()
    const spinners = document.querySelectorAll('.animate-spin')
    expect(spinners.length).toBeGreaterThan(0)
  })
})
