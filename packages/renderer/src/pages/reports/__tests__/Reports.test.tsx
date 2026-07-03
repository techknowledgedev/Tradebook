import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { BrowserRouter } from 'react-router-dom'
import Reports from '../Reports'
import { trpc } from '@/trpc'

vi.mock('@/trpc', () => ({
  trpc: {
    reports: {
      dashboard:          { useQuery: vi.fn() },
      salesTrend:         { useQuery: vi.fn() },
      topProducts:        { useQuery: vi.fn() },
      profitAndLoss:      { useQuery: vi.fn() },
      customerAging:      { useQuery: vi.fn() },
      supplierAging:      { useQuery: vi.fn() },
      inventoryValuation: { useQuery: vi.fn() },
      taxCollected:       { useQuery: vi.fn() },
      dailyCash:          { useQuery: vi.fn() },
      balanceSheet:       { useQuery: vi.fn() },
    },
    saleInvoices:     { list: { useQuery: vi.fn() } },
    purchaseInvoices: { list: { useQuery: vi.fn() } },
    customers:        { list: { useQuery: vi.fn() } },
    suppliers:        { list: { useQuery: vi.fn() } },
    expenses:         { list: { useQuery: vi.fn() }, categories: { list: { useQuery: vi.fn() } } },
    settings:         { get:  { useQuery: vi.fn() } },
  },
}))

vi.mock('@/utils/csvExport', () => ({ downloadCsv: vi.fn() }))
vi.mock('@/utils/pdfExport', () => ({ generateReportPdf: vi.fn(), generateInvoicePdf: vi.fn() }))
vi.mock('@/hooks/useLicense', () => ({
  useLicense: () => ({ payload: { features: ['analytics', 'gst-filing', 'data-export'] } }),
  hasFeature: (_payload: unknown, feature: string) => ['analytics', 'gst-filing', 'data-export'].includes(feature),
}))

// Mock recharts to avoid canvas issues in jsdom
vi.mock('recharts', () => ({
  AreaChart:        ({ children }: any) => <div data-testid="area-chart">{children}</div>,
  Area:             () => null,
  BarChart:         ({ children }: any) => <div data-testid="bar-chart">{children}</div>,
  Bar:              () => null,
  PieChart:         ({ children }: any) => <div data-testid="pie-chart">{children}</div>,
  Pie:              () => null,
  Cell:             () => null,
  XAxis:            () => null,
  YAxis:            () => null,
  CartesianGrid:    () => null,
  Tooltip:          () => null,
  Legend:           () => null,
  ResponsiveContainer: ({ children }: any) => <div>{children}</div>,
}))

const mockDash = {
  totalRevenue: 50000, invoiceCount: 10, totalPurchases: 30000, totalExpenses: 5000, netProfit: 15000,
}

describe('Reports Page (Phase 4.13)', () => {
  beforeEach(() => {
    vi.mocked(trpc.reports.dashboard.useQuery).mockReturnValue({ data: mockDash, isLoading: false } as any)
    vi.mocked(trpc.reports.salesTrend.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.reports.topProducts.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.reports.profitAndLoss.useQuery).mockReturnValue({ data: null, isLoading: false } as any)
    vi.mocked(trpc.reports.customerAging.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.reports.supplierAging.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.reports.inventoryValuation.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.reports.taxCollected.useQuery).mockReturnValue({ data: null, isLoading: false } as any)
    vi.mocked(trpc.reports.dailyCash.useQuery).mockReturnValue({ data: null, isLoading: false } as any)
    vi.mocked(trpc.reports.balanceSheet?.useQuery ?? vi.fn()).mockReturnValue({ data: null, isLoading: false } as any)
    vi.mocked(trpc.saleInvoices.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    vi.mocked(trpc.purchaseInvoices.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    vi.mocked(trpc.customers.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    vi.mocked(trpc.suppliers.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    vi.mocked(trpc.expenses.list.useQuery).mockReturnValue({ data: { rows: [], total: 0 }, isLoading: false } as any)
    vi.mocked(trpc.expenses.categories.list.useQuery).mockReturnValue({ data: [], isLoading: false } as any)
    vi.mocked(trpc.settings.get.useQuery).mockReturnValue({ data: { currencySymbol: '₹', businessName: 'Test' }, isLoading: false } as any)
  })

  const renderPage = () => render(<BrowserRouter><Reports /></BrowserRouter>)

  it('renders Reports title', () => {
    renderPage()
    expect(screen.getByText('Reports')).toBeInTheDocument()
  })

  it('shows tab buttons', () => {
    renderPage()
    expect(screen.getByRole('button', { name: /analytics/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /p & l/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /sales/i })).toBeInTheDocument()
  })

  it('shows KPI cards on overview tab', () => {
    renderPage()
    // KPI cards: Sales (with "N invoices" subtitle) and Net Profit
    expect(screen.getByText(/invoices/i)).toBeInTheDocument()
    expect(screen.getByText(/net profit/i)).toBeInTheDocument()
  })

  it('switches to Sales tab', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /^sales$/i }))
    // Sales tab shows "Invoices" KPI card
    expect(screen.getByText(/^invoices$/i)).toBeInTheDocument()
  })

  it('switches to Aging tab', () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /aging/i }))
    // Aging tab renders customer/supplier aging tables
    expect(screen.getByText(/aging/i)).toBeInTheDocument()
  })
})
