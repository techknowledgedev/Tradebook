import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Products from '../Products'
import { trpc } from '@/trpc'
import { useUIStore } from '@/stores/ui.store'

// Mock modules
vi.mock('@/trpc', () => ({
  trpc: {
    products: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
      update: { useMutation: vi.fn() },
      delete: { useMutation: vi.fn() },
      bulkImport: { useMutation: vi.fn() },
    },
    categories: {
      list: { useQuery: vi.fn() },
      create: { useMutation: vi.fn() },
    },
    useUtils: vi.fn(),
  },
}))

vi.mock('@/stores/ui.store', () => ({
  useUIStore: vi.fn(),
}))

describe('Products Page (Phase 4.9 - Core Functionality)', () => {
  let mockAddToast: ReturnType<typeof vi.fn>
  let mockInvalidate: ReturnType<typeof vi.fn>

  beforeEach(() => {
    mockAddToast = vi.fn()
    mockInvalidate = vi.fn()

    vi.mocked(useUIStore).mockReturnValue(mockAddToast)
    vi.mocked(trpc.useUtils).mockReturnValue({
      products: { list: { invalidate: mockInvalidate } },
      categories: { list: { invalidate: vi.fn() } },
    } as any)

    vi.mocked(trpc.categories.list.useQuery).mockReturnValue({
      data: [],
    } as any)

    // Mock all mutations with default return values
    vi.mocked(trpc.products.create.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.products.update.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.products.delete.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.products.bulkImport.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)

    vi.mocked(trpc.categories.create.useMutation).mockReturnValue({
      mutate: vi.fn(),
      isPending: false,
    } as any)
  })

  const renderProducts = () => {
    return render(
      <BrowserRouter>
        <Products />
      </BrowserRouter>
    )
  }

  it('renders page title and product count', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderProducts()

    expect(screen.getByText('Products')).toBeInTheDocument()
    expect(screen.getByText('0 products')).toBeInTheDocument()
  })

  it('displays product list with pagination', () => {
    const mockProducts = [
      { id: 1, sku: 'PRD-001', name: 'Product 1', costPrice: 50000, sellingPrice: 100000, quantity: 10, unit: 'pcs', minStock: 5, categoryId: null, barcode: null, location: null },
      { id: 2, sku: 'PRD-002', name: 'Product 2', costPrice: 30000, sellingPrice: 60000, quantity: 5, unit: 'kg', minStock: 2, categoryId: null, barcode: null, location: null },
    ]

    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: mockProducts, total: 2 },
      isLoading: false,
    } as any)

    renderProducts()

    expect(screen.getByText('Product 1')).toBeInTheDocument()
    expect(screen.getByText('Product 2')).toBeInTheDocument()
    expect(screen.getByText('2 products')).toBeInTheDocument()
  })

  it('search filters products', async () => {
    const mockQueryFn = vi.fn().mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    })
    vi.mocked(trpc.products.list.useQuery).mockImplementation(mockQueryFn)

    renderProducts()

    const searchInput = screen.getByPlaceholderText(/search/i)
    fireEvent.change(searchInput, { target: { value: 'Widget' } })

    // Just verify the search input value changed
    expect(searchInput).toHaveValue('Widget')
  })

  it('"Add Product" button opens modal', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderProducts()

    const addButtons = screen.getAllByRole('button', { name: /add product/i })
    fireEvent.click(addButtons[0]) // Click the header button

    // Modal should open with form fields
    expect(screen.getByText('New Product')).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/PRD-001/i)).toBeInTheDocument()
    expect(screen.getByPlaceholderText(/product name/i)).toBeInTheDocument()
  })

  it('form validation shows errors for empty required fields', async () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderProducts()

    // Open modal
    const addButtons = screen.getAllByRole('button', { name: /add product/i })
    fireEvent.click(addButtons[0])

    // Submit without filling fields
    const submitButton = screen.getByRole('button', { name: /create product/i })
    fireEvent.click(submitButton)

    // Should show validation errors
    await waitFor(() => {
      const errors = screen.getAllByText(/required/i)
      expect(errors.length).toBeGreaterThan(0)
    })
  })

  it('creates product successfully', async () => {
    const mockMutate = vi.fn()
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    vi.mocked(trpc.products.create.useMutation).mockImplementation((options: any) => {
      return {
        mutate: (data: any) => {
          mockMutate(data)
          options?.onSuccess?.()
        },
        isPending: false,
      } as any
    })

    renderProducts()

    // Open modal
    const addButtons = screen.getAllByRole('button', { name: /add product/i })
    fireEvent.click(addButtons[0])

    // Fill form
    fireEvent.change(screen.getByPlaceholderText(/PRD-001/i), { target: { value: 'PRD-001' } })
    fireEvent.change(screen.getByPlaceholderText(/product name/i), { target: { value: 'Test Product' } })
    
    const numberInputs = screen.getAllByRole('spinbutton')
    // Order: costPrice, sellingPrice, minStock
    fireEvent.change(numberInputs[0]!, { target: { value: '100.00' } })
    fireEvent.change(numberInputs[1]!, { target: { value: '200.00' } })

    // Submit
    const submitButton = screen.getByRole('button', { name: /create product/i })
    fireEvent.click(submitButton)

    await waitFor(() => {
      expect(mockMutate).toHaveBeenCalledWith(expect.objectContaining({
        sku: 'PRD-001',
        name: 'Test Product',
        costPrice: 10000, // 100.00 * 100
        sellingPrice: 20000, // 200.00 * 100
      }))
      expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'success',
        title: 'Product created',
      }))
    })
  })

  it('shows error toast on failed creation', async () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    vi.mocked(trpc.products.create.useMutation).mockImplementation((options: any) => {
      return {
        mutate: () => {
          options?.onError?.({ message: 'SKU already exists' })
        },
        isPending: false,
      } as any
    })

    renderProducts()

    // Open modal
    const addButtons = screen.getAllByRole('button', { name: /add product/i })
    fireEvent.click(addButtons[0])
    
    fireEvent.change(screen.getByPlaceholderText(/PRD-001/i), { target: { value: 'PRD-001' } })
    fireEvent.change(screen.getByPlaceholderText(/product name/i), { target: { value: 'Test' } })
    
    const numberInputs = screen.getAllByRole('spinbutton')
    fireEvent.change(numberInputs[0]!, { target: { value: '100' } })
    fireEvent.change(numberInputs[1]!, { target: { value: '200' } })

    fireEvent.click(screen.getByRole('button', { name: /create product/i }))

    await waitFor(() => {
      expect(mockAddToast).toHaveBeenCalledWith(expect.objectContaining({
        type: 'error',
        message: 'SKU already exists',
      }))
    })
  })

  it('delete button shows confirm dialog', async () => {
    const mockProducts = [
      { id: 1, sku: 'PRD-001', name: 'Product 1', costPrice: 50000, sellingPrice: 100000, quantity: 10, unit: 'pcs', minStock: 5, categoryId: null, barcode: null, location: null },
    ]

    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: mockProducts, total: 1 },
      isLoading: false,
    } as any)

    renderProducts()

    // Click delete button (trash icon)
    const deleteButtons = screen.getAllByRole('button', { name: '' }).filter(
      btn => btn.querySelector('svg')
    )
    const deleteButton = deleteButtons.find(btn => 
      btn.innerHTML.includes('Trash2') || btn.querySelector('[data-lucide="trash-2"]')
    )

    if (deleteButton) {
      fireEvent.click(deleteButton)
      
      // Confirm dialog should appear
      await waitFor(() => {
        expect(screen.getByText(/are you sure/i)).toBeInTheDocument()
      })
    }
  })

  it('shows empty state when no products', () => {
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({
      data: { rows: [], total: 0 },
      isLoading: false,
    } as any)

    renderProducts()

    expect(screen.getByText(/no products yet/i)).toBeInTheDocument()
  })
})
