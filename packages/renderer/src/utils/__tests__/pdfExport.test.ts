/**
 * Phase 5 — PDF Generation Tests
 * Tests generateInvoicePdf and generateReportPdf using mocked jsPDF.
 * Verifies filenames, logo inclusion/exclusion, draw colors, and no-throw.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

// ── Use vi.hoisted so mocks are available before vi.mock runs (hoisting) ─────
const {
  mockSave, mockAddImage, mockSetDrawColor, mockLine, mockOutput, MockJsPDF
} = vi.hoisted(() => {
  const mockSave         = vi.fn()
  const mockAddImage     = vi.fn()
  const mockSetDrawColor = vi.fn()
  const mockLine         = vi.fn()
  const mockOutput       = vi.fn(() => 'data:application/pdf;base64,PDFDATA')

  // Regular function (not arrow) so it can be used as a constructor with `new`
  function MockJsPDF(this: Record<string, unknown>) {
    this.setDrawColor       = mockSetDrawColor
    this.setLineWidth       = vi.fn()
    this.setFillColor       = vi.fn()
    this.rect               = vi.fn()
    this.setTextColor       = vi.fn()
    this.setFontSize        = vi.fn()
    this.setFont            = vi.fn()
    this.text               = vi.fn()
    this.roundedRect        = vi.fn()
    this.addImage           = mockAddImage
    this.splitTextToSize    = vi.fn((t: string) => [t])
    this.getTextWidth       = vi.fn((t: string) => t.length * 2)
    this.line               = mockLine
    this.lastAutoTable      = { finalY: 120 }
    this.save               = mockSave
    this.output             = mockOutput
    this.getNumberOfPages   = vi.fn(() => 1)
    this.setPage            = vi.fn()
  }

  return { mockSave, mockAddImage, mockSetDrawColor, mockLine, mockOutput, MockJsPDF }
})

vi.mock('jspdf', () => ({ default: MockJsPDF }))
vi.mock('jspdf-autotable', () => ({ default: vi.fn() }))

// ── Import after mocks ────────────────────────────────────────────────────────
import {
  generateInvoicePdf,
  generateReportPdf,
  type InvoicePdfData,
  type BusinessInfo,
  type ReportColumn,
} from '../pdfExport'

// ── Fixtures ──────────────────────────────────────────────────────────────────
const INVOICE: InvoicePdfData = {
  type:          'sale',
  invoiceNo:     'INV-00042',
  invoiceDate:   '2026-04-01',
  partyName:     'Test Customer',
  subtotal:      100000,
  discountAmount: 5000,
  taxAmount:      0,
  total:          95000,
  amountPaid:     95000,
  status:         'paid',
  items: [
    {
      productName:    'Widget A',
      sku:            'WGT-001',
      unit:           'pcs',
      quantity:       2,
      unitPrice:      50000,
      discountAmount: 2500,
      taxAmount:      0,
      lineTotal:      97500,
    },
  ],
}

const BUSINESS: BusinessInfo = {
  name:           'Acme Corp',
  address:        '123 Main St',
  phone:          '0300-1234567',
  currencySymbol: '₹',
  invoiceTerms:   'Thank you!',
}

const REPORT_COLUMNS: ReportColumn[] = [
  { header: 'Date',    key: 'date' },
  { header: 'Revenue', key: 'revenue', align: 'right' },
]
const REPORT_DATA = [
  { date: '2026-04-01', revenue: 95000 },
]

// ────────────────────────────────────────────────────────────────────────────
// 5.1 Invoice PDF
// ────────────────────────────────────────────────────────────────────────────
describe('5.1 generateInvoicePdf', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not throw for valid invoice input', () => {
    expect(() => generateInvoicePdf(INVOICE, BUSINESS)).not.toThrow()
  })

  it('calls doc.save() with invoice number as filename', () => {
    generateInvoicePdf(INVOICE, BUSINESS)
    expect(mockSave).toHaveBeenCalledOnce()
    const filename = mockSave.mock.calls[0]?.[0] as string
    expect(filename).toContain('INV-00042')
    expect(filename.endsWith('.pdf')).toBe(true)
  })

  it('can return a PDF data URI without saving', () => {
    const uri = generateInvoicePdf(INVOICE, BUSINESS, 'a4', 'datauristring')
    expect(uri).toBe('data:application/pdf;base64,PDFDATA')
    expect(mockOutput).toHaveBeenCalledWith('datauristring')
    expect(mockSave).not.toHaveBeenCalled()
  })

  it('sets default draw color to the classic invoice accent', () => {
    generateInvoicePdf(INVOICE, BUSINESS)
    const firstCall = mockSetDrawColor.mock.calls[0]
    expect(firstCall).toEqual([139, 115, 85])
  })

  it('draws separator lines in the invoice accent color', () => {
    generateInvoicePdf(INVOICE, BUSINESS)
    const accentCall = mockSetDrawColor.mock.calls.find(
      (args: number[]) => args[0] === 139 && args[1] === 115 && args[2] === 85
    )
    expect(accentCall).toBeDefined()
  })

  it('calls addImage when logo (base64) is provided', () => {
    generateInvoicePdf(INVOICE, { ...BUSINESS, logo: 'data:image/png;base64,abc123' })
    expect(mockAddImage).toHaveBeenCalled()
  })

  it('does NOT call addImage when logo is absent', () => {
    generateInvoicePdf(INVOICE, { ...BUSINESS, logo: undefined })
    expect(mockAddImage).not.toHaveBeenCalled()
  })
})

// ────────────────────────────────────────────────────────────────────────────
// 5.2 Report PDF
// ────────────────────────────────────────────────────────────────────────────
describe('5.2 generateReportPdf', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not throw for valid report input', () => {
    expect(() =>
      generateReportPdf('Sales Report', 'April 2026', REPORT_COLUMNS, REPORT_DATA)
    ).not.toThrow()
  })

  it('calls doc.save() to produce a PDF file', () => {
    generateReportPdf('Sales Report', 'April 2026', REPORT_COLUMNS, REPORT_DATA)
    expect(mockSave).toHaveBeenCalledOnce()
    const filename = mockSave.mock.calls[0]?.[0] as string
    expect(filename.endsWith('.pdf')).toBe(true)
  })

  it('sets default draw color to slate-100 (no black borders)', () => {
    generateReportPdf('Inventory', 'Q1 2026', REPORT_COLUMNS, REPORT_DATA)
    const firstCall = mockSetDrawColor.mock.calls[0]
    expect(firstCall).toEqual([240, 244, 248])
  })

  it('calls addImage when logo is provided', () => {
    generateReportPdf('Tax Report', 'Jan–Mar', REPORT_COLUMNS, REPORT_DATA,
      [], 'Acme Corp', 'data:image/png;base64,xyz')
    expect(mockAddImage).toHaveBeenCalled()
  })

  it('does NOT call addImage when logo is absent', () => {
    generateReportPdf('Tax Report', 'Jan–Mar', REPORT_COLUMNS, REPORT_DATA,
      [], 'Acme Corp', undefined)
    expect(mockAddImage).not.toHaveBeenCalled()
  })
})
