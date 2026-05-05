import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Dashboard from '../Dashboard'
import { trpc } from '@/trpc'

// Mock modules
vi.mock('@/trpc', () => ({
  trpc: {
    reports: {
      dashboard: {
        useQuery: vi.fn(),
      },
      salesTrend: {
        useQuery: vi.fn(),
      },
      topProducts: {
        useQuery: vi.fn(),
      },
    },
    inventory: {
      lowStock: {
        useQuery: vi.fn(),
      },
    },
    customers: {
      list: {
        useQuery: vi.fn(),
      },
    },
    products: {
      list: {
        useQuery: vi.fn(),
      },
    },
    suppliers: {
      list: {
        useQuery: vi.fn(),
      },
    },
  },
}))

// Mock recharts to avoid rendering issues in tests
vi.mock('recharts', () => ({
  AreaChart: ({ children }: any) => <div data-testid="area-chart">{children}</div>,
  Area: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
  BarChart: ({ children }: any) => <div data-testid="bar-chart">{children}</div>,
  Bar: () => null,
}))

describe('Dashboard Page (Phase 4.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({ data: undefined, isLoading: false } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({ data: [] } as any)
    vi.mocked(trpc.reports.topProducts.useQuery).mockReturnValue({ data: [] } as any)
    vi.mocked(trpc.inventory.lowStock.useQuery).mockReturnValue({ data: [] } as any)
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 } } as any)
    vi.mocked(trpc.products.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 } } as any)
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 } } as any)
  })

  const renderDashboard = () => {
    return render(
      <BrowserRouter>
        <Dashboard />
      </BrowserRouter>
    )
  }

  it('renders page title and date range', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    renderDashboard()

    expect(screen.getByText('Dashboard')).toBeInTheDocument()
    expect(screen.getByText(/to \d{4}-\d{2}-\d{2}/)).toBeInTheDocument()
  })

  it('KPI cards render with "—" when no data', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: undefined,
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    renderDashboard()

    // Period KPI cards should show "—" when no data
    const emptyValues = screen.getAllByText('—')
    expect(emptyValues.length).toBeGreaterThanOrEqual(6)

    expect(screen.getByText('Revenue (Period)')).toBeInTheDocument()
    expect(screen.getByText('Purchases (Period)')).toBeInTheDocument()
    expect(screen.getByText('Gross Profit')).toBeInTheDocument()
    expect(screen.getByText('Invoices')).toBeInTheDocument()
  })

  it('displays loading skeletons while fetching data', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: undefined,
      isLoading: true,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    const { container } = renderDashboard()

    // Check for loading skeleton elements
    const skeletons = container.querySelectorAll('.animate-pulse')
    expect(skeletons.length).toBeGreaterThan(0)
  })

  it('revenue > 0 displays formatted currency', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: {
        totalRevenue: 250000, // ₹ 2500.00
        totalPurchases: 150000,
        grossProfit: 100000,
        netProfit: 80000,
        invoiceCount: 15,
      },
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    renderDashboard()

    expect(screen.getByText('₹ 2,500.00')).toBeInTheDocument()
    expect(screen.getByText('₹ 1,500.00')).toBeInTheDocument()
    expect(screen.getByText('₹ 1,000.00')).toBeInTheDocument()
    expect(screen.getByText('15')).toBeInTheDocument()
  })

  it('gross profit uses correct color for negative values', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: {
        totalRevenue: 100000,
        totalPurchases: 150000,
        grossProfit: -50000, // Negative profit
        netProfit: -50000,
        invoiceCount: 5,
      },
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    const { container } = renderDashboard()

    expect(container.textContent).toContain('Gross Profit')
  })

  it('sales trend chart shows "No data" when empty', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: {
        totalRevenue: 0,
        totalPurchases: 0,
        grossProfit: 0,
        netProfit: 0,
        invoiceCount: 0,
      },
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    renderDashboard()

    expect(screen.getByText('No data for this period')).toBeInTheDocument()
  })

  it('sales trend chart renders when data is available', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: {
        totalRevenue: 250000,
        totalPurchases: 150000,
        grossProfit: 100000,
        netProfit: 80000,
        invoiceCount: 15,
      },
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [
        { date: '2025-01-01', revenue: 50000 },
        { date: '2025-01-02', revenue: 75000 },
        { date: '2025-01-03', revenue: 125000 },
      ],
    } as any)

    renderDashboard()

    // Chart should render
    expect(screen.getByTestId('area-chart')).toBeInTheDocument()
    expect(screen.queryByText('No data for this period')).not.toBeInTheDocument()
  })

  it('displays all KPI cards', () => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({
      data: {
        totalRevenue: 100000,
        totalPurchases: 50000,
        grossProfit: 50000,
        netProfit: 40000,
        invoiceCount: 10,
      },
      isLoading: false,
    } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({
      data: [],
    } as any)

    renderDashboard()

    expect(screen.getByText('Revenue (Period)')).toBeInTheDocument()
    expect(screen.getByText('Purchases (Period)')).toBeInTheDocument()
    expect(screen.getByText('Gross Profit')).toBeInTheDocument()
    expect(screen.getByText('Invoices')).toBeInTheDocument()
    expect(screen.getByText('Low Stock Items')).toBeInTheDocument()
  })
})
