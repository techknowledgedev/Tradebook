import { describe, it, expect } from 'vitest'
import {
  loginSchema,
  paginationSchema,
  createProductSchema,
  updateProductSchema,
  createSaleInvoiceSchema,
  createPurchaseInvoiceSchema,
  createPaymentSchema,
  createSaleReturnSchema,
  updateSettingsSchema,
} from '../validators'

// ── Helper ──────────────────────────────────────────────────────────────────
const validLineItem = {
  productId:    1,
  productName:  'Widget',
  sku:          'WGT-001',
  unit:         'pcs',
  quantity:     2,
  sellingPrice: 5000,
  costPrice:    3000,
  discountAmount: 0,
  taxRate:      0,
  sortOrder:    0,
}

// ── loginSchema ──────────────────────────────────────────────────────────────
describe('loginSchema', () => {
  it('passes with valid credentials', () => {
    expect(() => loginSchema.parse({ username: 'admin', password: 'pass' })).not.toThrow()
  })
  it('fails on empty password', () => {
    expect(() => loginSchema.parse({ username: 'admin', password: '' })).toThrow()
  })
  it('fails on empty username', () => {
    expect(() => loginSchema.parse({ username: '', password: 'pass' })).toThrow()
  })
  it('trims username whitespace', () => {
    const result = loginSchema.parse({ username: '  admin  ', password: 'pass' })
    expect(result.username).toBe('admin')
  })
})

// ── paginationSchema ─────────────────────────────────────────────────────────
describe('paginationSchema', () => {
  it('applies defaults', () => {
    const result = paginationSchema.parse({})
    expect(result.page).toBe(1)
    expect(result.perPage).toBe(25)
    expect(result.sortDir).toBe('desc')
  })
  it('fails on page = 0', () => {
    expect(() => paginationSchema.parse({ page: 0 })).toThrow()
  })
  it('fails on perPage > 500', () => {
    expect(() => paginationSchema.parse({ perPage: 501 })).toThrow()
  })
})

// ── createProductSchema ──────────────────────────────────────────────────────
describe('createProductSchema', () => {
  const valid = {
    sku:          'PROD-001',
    name:         'Test Product',
    costPrice:    1000,
    sellingPrice: 2000,
  }
  it('passes with valid product', () => {
    expect(() => createProductSchema.parse(valid)).not.toThrow()
  })
  it('fails on negative costPrice', () => {
    expect(() => createProductSchema.parse({ ...valid, costPrice: -1 })).toThrow()
  })
  it('fails on empty SKU', () => {
    expect(() => createProductSchema.parse({ ...valid, sku: '' })).toThrow()
  })
  it('fails on empty name', () => {
    expect(() => createProductSchema.parse({ ...valid, name: '' })).toThrow()
  })
})

// ── createSaleInvoiceSchema ──────────────────────────────────────────────────
describe('createSaleInvoiceSchema', () => {
  const valid = {
    invoiceDate: '2025-01-15',
    items: [validLineItem],
  }
  it('passes with valid invoice', () => {
    expect(() => createSaleInvoiceSchema.parse(valid)).not.toThrow()
  })
  it('fails with empty items array', () => {
    expect(() => createSaleInvoiceSchema.parse({ ...valid, items: [] })).toThrow()
  })
  it('fails with invalid date format', () => {
    expect(() => createSaleInvoiceSchema.parse({ ...valid, invoiceDate: '15-01-2025' })).toThrow()
  })
  it('defaults amountPaid to 0', () => {
    const result = createSaleInvoiceSchema.parse(valid)
    expect(result.amountPaid).toBe(0)
  })
})

// ── createPurchaseInvoiceSchema ──────────────────────────────────────────────
describe('createPurchaseInvoiceSchema', () => {
  const valid = {
    invoiceDate: '2025-01-15',
    items: [{ ...validLineItem }],
  }
  it('passes with valid purchase invoice', () => {
    expect(() => createPurchaseInvoiceSchema.parse(valid)).not.toThrow()
  })
  it('fails with empty items', () => {
    expect(() => createPurchaseInvoiceSchema.parse({ ...valid, items: [] })).toThrow()
  })
})

// ── createPaymentSchema ──────────────────────────────────────────────────────
describe('createPaymentSchema', () => {
  const valid = {
    referenceType: 'sale' as const,
    referenceId:   1,
    amount:        5000,
    paidAt:        '2025-01-15',
  }
  it('passes a valid payment', () => {
    expect(() => createPaymentSchema.parse(valid)).not.toThrow()
  })
  it('fails on amount = 0', () => {
    expect(() => createPaymentSchema.parse({ ...valid, amount: 0 })).toThrow()
  })
  it('fails on negative amount', () => {
    expect(() => createPaymentSchema.parse({ ...valid, amount: -100 })).toThrow()
  })
  it('fails on invalid referenceType', () => {
    expect(() => createPaymentSchema.parse({ ...valid, referenceType: 'expense' })).toThrow()
  })
})

// ── createSaleReturnSchema ───────────────────────────────────────────────────
describe('createSaleReturnSchema', () => {
  it('passes with valid return', () => {
    const valid = {
      invoiceId: 1,
      returnDate: '2025-01-15',
      reason: 'damaged',
      items: [{ productId: 1, productName: 'Widget', sku: 'WGT-001', unit: 'pcs', quantity: 1, unitPrice: 5000 }],
    }
    expect(() => createSaleReturnSchema.parse(valid)).not.toThrow()
  })
  it('fails with empty items', () => {
    expect(() => createSaleReturnSchema.parse({
      invoiceId: 1, returnDate: '2025-01-15', reason: '', items: [],
    })).toThrow()
  })
})

// ── updateSettingsSchema ─────────────────────────────────────────────────────
describe('updateSettingsSchema', () => {
  it('accepts partial update', () => {
    expect(() => updateSettingsSchema.parse({ businessName: 'Acme Corp' })).not.toThrow()
  })
  it('accepts empty update (all optional)', () => {
    expect(() => updateSettingsSchema.parse({})).not.toThrow()
  })
  it('fails on invalid email', () => {
    expect(() => updateSettingsSchema.parse({ businessEmail: 'not-an-email' })).toThrow()
  })
  it('accepts empty string email', () => {
    // empty string is a valid "no email" value
    expect(() => updateSettingsSchema.parse({ businessEmail: '' })).not.toThrow()
  })
  it('fails on invalid theme', () => {
    expect(() => updateSettingsSchema.parse({ theme: 'neon' })).toThrow()
  })
})
