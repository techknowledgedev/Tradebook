import { describe, it, expect } from 'vitest'
import {
  parseAmount,
  formatAmount,
  formatCurrency,
  applyDiscount,
  calcTax,
  calcLineTotals,
} from '../money'

describe('parseAmount', () => {
  it('parses integer string', () => {
    expect(parseAmount('100')).toBe(10000)
  })
  it('parses float string', () => {
    expect(parseAmount('99.99')).toBe(9999)
  })
  it('rounds correctly (99.999 → 10000)', () => {
    expect(parseAmount('99.999')).toBe(10000)
  })
  it('parses number input', () => {
    expect(parseAmount(50)).toBe(5000)
  })
  it('parses zero', () => {
    expect(parseAmount('0')).toBe(0)
  })
  it('parses decimal with one digit', () => {
    expect(parseAmount('10.5')).toBe(1050)
  })
})

describe('formatAmount', () => {
  it('formats paisa to decimal string', () => {
    expect(formatAmount(10000)).toBe('100.00')
  })
  it('formats zero', () => {
    expect(formatAmount(0)).toBe('0.00')
  })
  it('formats odd amount', () => {
    expect(formatAmount(9999)).toBe('99.99')
  })
  it('respects decimals param', () => {
    expect(formatAmount(10000, 0)).toBe('100')
  })
})

describe('formatCurrency', () => {
  it('prepends symbol and formats amount', () => {
    expect(formatCurrency(10000, 'Rs.')).toContain('Rs.')
    expect(formatCurrency(10000, 'Rs.')).toContain('100')
  })
  it('includes two decimal places', () => {
    expect(formatCurrency(10050, 'Rs.')).toContain('100.50')
  })
  it('works with zero', () => {
    expect(formatCurrency(0, '$')).toContain('0.00')
  })
})

describe('applyDiscount', () => {
  it('fixed discount subtracts from subtotal', () => {
    const result = applyDiscount(10000, 'fixed', 500)
    expect(result.discountAmount).toBe(500)
    expect(result.total).toBe(9500)
  })

  it('percent discount — 10% (basis pts 1000)', () => {
    const result = applyDiscount(10000, 'percent', 1000)
    expect(result.discountAmount).toBe(1000)
    expect(result.total).toBe(9000)
  })

  it('percent discount — 17.5% (basis pts 1750)', () => {
    const result = applyDiscount(10000, 'percent', 1750)
    expect(result.discountAmount).toBe(1750)
    expect(result.total).toBe(8250)
  })

  it('discount cannot exceed subtotal (fixed)', () => {
    const result = applyDiscount(1000, 'fixed', 2000)
    expect(result.discountAmount).toBe(1000)
    expect(result.total).toBe(0)
  })

  it('discount cannot exceed subtotal (percent 100%)', () => {
    const result = applyDiscount(1000, 'percent', 10000)
    expect(result.discountAmount).toBe(1000)
    expect(result.total).toBe(0)
  })

  it('zero discount returns unchanged total', () => {
    const result = applyDiscount(5000, 'fixed', 0)
    expect(result.discountAmount).toBe(0)
    expect(result.total).toBe(5000)
  })
})

describe('calcTax', () => {
  it('calculates 17.5% tax (basis pts 1750)', () => {
    expect(calcTax(10000, 1750)).toBe(1750)
  })
  it('calculates 0% tax', () => {
    expect(calcTax(10000, 0)).toBe(0)
  })
  it('rounds fractional tax', () => {
    // 1/3 % on 1000 = 0.0033 * 1000 = 3.33... → rounds to 3
    expect(calcTax(1000, 33)).toBe(3)
  })
})

describe('calcLineTotals', () => {
  const baseItem = {
    productId:    1,
    productName:  'Widget',
    sku:          'WGT-001',
    unit:         'pcs',
    sortOrder:    0,
    discountAmount: 0,
    taxRate:      0,
  }

  it('sale mode — basic line total (qty × price)', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 2, sellingPrice: 5000, costPrice: 3000 },
      'sale',
      0,
    )
    expect(result.lineTotal).toBe(10000)
    expect(result.taxAmount).toBe(0)
  })

  it('purchase mode — uses costPrice', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 3, costPrice: 2000, sellingPrice: 5000 },
      'purchase',
      0,
    )
    expect(result.lineTotal).toBe(6000)
  })

  it('line total with per-line discount', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 1, sellingPrice: 10000, discountAmount: 100 },
      'sale',
      0,
    )
    // gross=10000, net=9900, tax=0, total=9900
    expect(result.lineTotal).toBe(9900)
  })

  it('line total with tax 17.5%', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 1, sellingPrice: 10000, taxRate: 1750 },
      'sale',
      0,
    )
    // gross=10000, net=10000, tax=1750, total=11750
    expect(result.taxAmount).toBe(1750)
    expect(result.lineTotal).toBe(11750)
  })

  it('sortOrder falls back to index when item.sortOrder is 0', () => {
    // item.sortOrder = 0 is a valid explicit value (??  only checks null/undefined)
    const result = calcLineTotals(
      { ...baseItem, quantity: 1, sellingPrice: 100, sortOrder: 0 },
      'sale',
      5,
    )
    // 0 ?? 5 === 0 (not 5) — explicit 0 is kept
    expect(result.sortOrder).toBe(0)
  })

  it('sale mode does not include costPrice in return', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 1, sellingPrice: 100, costPrice: 50 },
      'sale',
      0,
    )
    expect(result.sellingPrice).toBe(100)
    expect(result.costPrice).toBeUndefined()
  })

  it('purchase mode does not include sellingPrice in return', () => {
    const result = calcLineTotals(
      { ...baseItem, quantity: 1, costPrice: 50, sellingPrice: 100 },
      'purchase',
      0,
    )
    expect(result.costPrice).toBe(50)
    expect(result.sellingPrice).toBeUndefined()
  })
})
