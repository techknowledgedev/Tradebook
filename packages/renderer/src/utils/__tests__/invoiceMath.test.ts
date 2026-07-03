import { describe, it, expect } from 'vitest'
import {
  amountInWords, lineGross, lineTaxable, distinctTaxRates, taxBreakup, splitInvoiceTax,
} from '../invoiceMath'

describe('amountInWords (Indian numbering)', () => {
  it('handles zero', () => {
    expect(amountInWords(0)).toBe('Zero Rupees Only')
  })
  it('converts whole rupees', () => {
    expect(amountInWords(100)).toBe('One Rupees Only')
    expect(amountInWords(1234500)).toBe('Twelve Thousand Three Hundred Forty Five Rupees Only')
  })
  it('includes paise', () => {
    expect(amountInWords(150)).toBe('One Rupees and Fifty Paise Only')
  })
  it('uses lakh and crore units', () => {
    expect(amountInWords(1_00_000_00)).toBe('One Lakh Rupees Only')
    expect(amountInWords(1_00_00_000_00)).toBe('One Crore Rupees Only')
  })
})

describe('line amounts', () => {
  it('gross = rate × qty, rounded to paisa', () => {
    expect(lineGross({ unitPrice: 10050, quantity: 3 })).toBe(30150)
    expect(lineGross({ unitPrice: 999, quantity: 1.5 })).toBe(1499)   // 1498.5 → 1499
  })
  it('taxable = gross − discount', () => {
    expect(lineTaxable({ unitPrice: 10000, quantity: 2, discountAmount: 500 })).toBe(19500)
  })
})

describe('distinctTaxRates', () => {
  it('returns unique positive rates ascending', () => {
    expect(distinctTaxRates([{ taxRate: 18 }, { taxRate: 5 }, { taxRate: 18 }, { taxRate: 0 }, {}])).toEqual([5, 18])
  })
})

describe('taxBreakup', () => {
  const lines = [
    { unitPrice: 10000, quantity: 1, discountAmount: 0,   taxRate: 18, taxAmount: 1800, hsnCode: '8517' },
    { unitPrice: 20000, quantity: 2, discountAmount: 500, taxRate: 18, taxAmount: 7110, hsnCode: '8517' },
    { unitPrice: 5000,  quantity: 1, discountAmount: 0,   taxRate: 5,  taxAmount: 250,  hsnCode: '4901' },
    { unitPrice: 1000,  quantity: 1, discountAmount: 0,   taxRate: 0,  taxAmount: 0 },  // untaxed — excluded
  ]

  it('groups by HSN + rate and sums taxable/tax', () => {
    const rows = taxBreakup(lines, false)
    expect(rows).toHaveLength(2)
    const hsn8517 = rows.find((r) => r.hsnCode === '8517')!
    expect(hsn8517.taxable).toBe(10000 + 39500)
    expect(hsn8517.totalTax).toBe(8910)
  })

  it('splits intra-state tax into CGST/SGST with the odd paisa on SGST', () => {
    const rows = taxBreakup([{ unitPrice: 100, quantity: 1, discountAmount: 0, taxRate: 18, taxAmount: 101 }], false)
    expect(rows[0]).toMatchObject({ cgst: 50, sgst: 51, igst: 0 })
  })

  it('assigns everything to IGST when inter-state', () => {
    const rows = taxBreakup(lines, true)
    for (const row of rows) {
      expect(row.cgst).toBe(0)
      expect(row.sgst).toBe(0)
      expect(row.igst).toBe(row.totalTax)
    }
  })

  it('uses — for missing HSN codes', () => {
    const rows = taxBreakup([{ unitPrice: 100, quantity: 1, discountAmount: 0, taxRate: 12, taxAmount: 12 }], false)
    expect(rows[0]!.hsnCode).toBe('—')
  })
})

describe('splitInvoiceTax', () => {
  it('splits evenly intra-state', () => {
    expect(splitInvoiceTax(1800, false)).toEqual({ cgst: 900, sgst: 900, igst: 0 })
  })
  it('gives all to IGST inter-state', () => {
    expect(splitInvoiceTax(1800, true)).toEqual({ cgst: 0, sgst: 0, igst: 1800 })
  })
})
