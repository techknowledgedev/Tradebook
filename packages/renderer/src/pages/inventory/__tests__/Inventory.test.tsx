import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Inventory from '../Inventory'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

vi.mock('@/trpc', () => ({
  trpc: {
    products: {
      list: { useQuery: vi.fn() },
      adjust: { useMutation: vi.fn() },
    },
    inventory: {
      lowStock: { useQuery: vi.fn() },
      transactions: { invalidate: vi.fn() },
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

describe('Inventory Page (Phase 4.11)', () => {
  beforeEach(() => {
    vi.mocked(useUIStore).mockReturnValue(vi.fn())
    vi.mocked(trpc.useUtils).mockReturnValue({
      products: { list: { invalidate: vi.fn() } },
      inventory: { lowStock: { invalidate: vi.fn() }, transactions: { invalidate: vi.fn() } },
    } as any)
    vi.mocked(trpc.products.adjust.useMutation).mockReturnValue({ mutate: vi.fn(), isPending: false } as any)
    vi.mocked(trpc.inventory.lowStock.useQuery).mockReturnValue({ data: [] } as any)
  })

  const renderInventory = () =>
    render(<BrowserRouter><Inventory /></BrowserRouter>)

  it('renders Inventory title', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderInventory()
    expect(screen.getByText('Inventory')).toBeInTheDocument()
    expect(screen.getByText(/current stock levels/i)).toBeInTheDocument()
  })

  it('displays product inventory list', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [
        { id: 1, sku: 'PRD-001', name: 'Product A', costPrice: 10000, sellingPrice: 20000, quantity: 50, unit: 'pcs', minStock: 10, categoryId: null },
        { id: 2, sku: 'PRD-002', name: 'Product B', costPrice: 5000, sellingPrice: 10000, quantity: 3, unit: 'kg', minStock: 5, categoryId: null },
      ], total: 2 }, isLoading: false,
    } as any)

    renderInventory()
    expect(screen.getByText('Product A')).toBeInTheDocument()
    expect(screen.getByText('Product B')).toBeInTheDocument()
  })

  it('"Adjust Stock" button opens modal', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderInventory()
    fireEvent.click(screen.getByRole('button', { name: /adjust stock/i }))
    // Modal should open
    const cancelButtons = screen.queryAllByRole('button', { name: /cancel/i })
    expect(cancelButtons.length).toBeGreaterThan(0)
  })

  it('shows low stock alert when products below minimum', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)
    vi.mocked(trpc.inventory.lowStock.useQuery).mockReturnValue({
      data: [
        { id: 1, name: 'Low Stock Item', sku: 'LOW-001', quantity: 2, minStock: 10 },
      ],
    } as any)

    renderInventory()
    expect(screen.getByText(/low stock alert/i)).toBeInTheDocument()
    expect(screen.getByText('Low Stock Item')).toBeInTheDocument()
  })

  it('shows search input for filtering', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 }, isLoading: false,
    } as any)

    renderInventory()
    expect(screen.getByPlaceholderText(/search/i)).toBeInTheDocument()
  })
})
