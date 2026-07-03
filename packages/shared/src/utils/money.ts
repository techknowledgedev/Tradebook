/**
 * Integer money utilities.
 * All monetary amounts are stored as integers (paisa / cents).
 * Divide by 100 for display; multiply by 100 when parsing user input.
 */

/** Convert a float rupee/dollar string to integer paisa/cents */
export function parseAmount(value: string | number): number {
  return Math.round(Number(value) * 100)
}

/** Convert integer paisa/cents to display string (no currency symbol) */
export function formatAmount(paisa: number, decimals = 2): string {
  return (paisa / 100).toFixed(decimals)
}

/** Format with currency symbol */
export function formatCurrency(
  paisa:  number,
  symbol: string  = '₹',
  locale: string  = 'en-PK',
): string {
  const amount = paisa / 100
  return `${symbol} ${amount.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Apply a discount and return the discount amount and net total */
export function applyDiscount(
  subtotal:      number,
  discountType:  'fixed' | 'percent',
  discountValue: number,
): { discountAmount: number; total: number } {
  let discountAmount = 0
  if (discountType === 'percent') {
    // discountValue is basis points: 1050 = 10.50%
    discountAmount = Math.round(subtotal * discountValue / 10_000)
  } else {
    discountAmount = discountValue
  }
  discountAmount = Math.min(discountAmount, subtotal)
  return { discountAmount, total: subtotal - discountAmount }
}

/** Calculate tax amount from subtotal and tax rate (basis points; 1050 = 10.50%) */
export function calcTax(subtotal: number, taxRateBasisPoints: number): number {
  return Math.round(subtotal * taxRateBasisPoints / 10_000)
}

type LineInput = {
  quantity:        number
  costPrice?:      number
  sellingPrice?:   number
  discountPercent?: number
  discountAmount:  number
  taxRate:         number
  productId?:      number
  productName:     string
  sku:             string
  unit:            string
  sortOrder:       number
}

/** Returns a fully calculated line item ready for DB insertion */
export function calcLineTotals(
  item:    LineInput,
  type:    'purchase' | 'sale',
  index:   number,
): {
  productId?:      number
  productName:     string
  sku:             string
  unit:            string
  quantity:        number
  costPrice?:      number
  sellingPrice?:   number
  discountPercent: number
  discountAmount:  number
  taxRate:         number
  taxAmount:       number
  lineTotal:       number
  sortOrder:       number
} {
  const unitPrice = type === 'purchase' ? (item.costPrice ?? 0) : (item.sellingPrice ?? 0)
  const gross     = Math.round(unitPrice * item.quantity)
  // % discount overrides flat amount when provided
  const discountAmount = item.discountPercent && item.discountPercent > 0
    ? Math.round(gross * item.discountPercent / 100)
    : item.discountAmount
  // MED-11: clamp net to zero so a discount can never produce a negative line total
  const net       = Math.max(0, gross - discountAmount)
  const taxAmount = calcTax(net, item.taxRate)
  const lineTotal = net + taxAmount

  return {
    productId:       item.productId,
    productName:     item.productName,
    sku:             item.sku,
    unit:            item.unit,
    quantity:        item.quantity,
    costPrice:       type === 'purchase' ? item.costPrice : undefined,
    sellingPrice:    type === 'sale'     ? item.sellingPrice : undefined,
    discountPercent: item.discountPercent ?? 0,
    discountAmount,
    taxRate:         item.taxRate,
    taxAmount,
    lineTotal,
    sortOrder:       item.sortOrder ?? index,
  }
}
