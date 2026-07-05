import { describe, it, expect } from 'vitest'
import {
  gstStateCode, isInterState, splitGst, splitTaxByPlace,
  rateWiseTax, totalGstHeads, netGstPayable,
} from '../gst'

const MH_GSTIN = '27AAPFU0939F1ZV'  // Maharashtra (27)
const DL_GSTIN = '07AABCU9603R1ZM'  // Delhi (07)
const MH_GSTIN_2 = '27AABCU9603R1ZX'

describe('gstStateCode', () => {
  it('extracts the 2-digit state code from a valid GSTIN', () => {
    expect(gstStateCode(MH_GSTIN)).toBe('27')
    expect(gstStateCode(DL_GSTIN)).toBe('07')
  })
  it('normalises case and whitespace', () => {
    expect(gstStateCode('  27aapfu0939f1zv ')).toBe('27')
  })
  it('returns null for invalid or missing GSTINs', () => {
    expect(gstStateCode('')).toBeNull()
    expect(gstStateCode(null)).toBeNull()
    expect(gstStateCode(undefined)).toBeNull()
    expect(gstStateCode('ABCDE1234F')).toBeNull()       // PAN, not GSTIN
    expect(gstStateCode('27AAPFU0939F1Z')).toBeNull()   // 14 chars
  })
})

describe('isInterState', () => {
  it('is true when both GSTINs are valid and in different states', () => {
    expect(isInterState(MH_GSTIN, DL_GSTIN)).toBe(true)
  })
  it('is false for same-state parties', () => {
    expect(isInterState(MH_GSTIN, MH_GSTIN_2)).toBe(false)
  })
  it('defaults to intra-state when either GSTIN is missing/invalid', () => {
    expect(isInterState(MH_GSTIN, null)).toBe(false)
    expect(isInterState(undefined, DL_GSTIN)).toBe(false)
    expect(isInterState(MH_GSTIN, 'not-a-gstin')).toBe(false)
  })
})

describe('splitGst', () => {
  it('splits intra-state tax into equal CGST/SGST halves', () => {
    expect(splitGst(1800_00, MH_GSTIN, MH_GSTIN_2)).toEqual({ cgst: 900_00, sgst: 900_00, igst: 0 })
  })
  it('gives the extra paisa to SGST on odd amounts', () => {
    expect(splitGst(101, MH_GSTIN, MH_GSTIN_2)).toEqual({ cgst: 50, sgst: 51, igst: 0 })
  })
  it('assigns the full amount to IGST for inter-state supplies', () => {
    expect(splitGst(1800_00, MH_GSTIN, DL_GSTIN)).toEqual({ cgst: 0, sgst: 0, igst: 1800_00 })
  })
  it('treats unregistered buyers as intra-state', () => {
    expect(splitGst(100, MH_GSTIN, '')).toEqual({ cgst: 50, sgst: 50, igst: 0 })
  })
})

describe('splitTaxByPlace', () => {
  it('assigns the full amount to IGST when inter-state', () => {
    expect(splitTaxByPlace(500, true)).toEqual({ cgst: 0, sgst: 0, igst: 500 })
  })
  it('splits intra-state tax equally, giving the odd paisa to SGST', () => {
    expect(splitTaxByPlace(101, false)).toEqual({ cgst: 50, sgst: 51, igst: 0 })
  })
})

describe('rateWiseTax', () => {
  const lines = [
    { taxRate: 1800, lineTotal: 118_00, taxAmount: 18_00 },  // 18% — ₹100 taxable
    { taxRate: 1800, lineTotal: 236_00, taxAmount: 36_00 },  // 18% — ₹200 taxable
    { taxRate: 500,  lineTotal: 105_00, taxAmount: 5_00 },   //  5% — ₹100 taxable
    { taxRate: 0,    lineTotal: 50_00,  taxAmount: 0 },      //  0% — ₹50 taxable
  ]

  it('groups by rate, converts basis points to percent, and sorts ascending', () => {
    const rows = rateWiseTax(lines, false)
    expect(rows.map((r) => r.taxRate)).toEqual([0, 5, 18])
    expect(rows[2]).toEqual({ taxRate: 18, taxableValue: 300_00, cgst: 27_00, sgst: 27_00, igst: 0 })
    expect(rows[1]).toEqual({ taxRate: 5, taxableValue: 100_00, cgst: 2_50, sgst: 2_50, igst: 0 })
    expect(rows[0]).toEqual({ taxRate: 0, taxableValue: 50_00, cgst: 0, sgst: 0, igst: 0 })
  })

  it('puts the entire tax into IGST for inter-state supplies', () => {
    const rows = rateWiseTax(lines, true)
    expect(rows[2]).toEqual({ taxRate: 18, taxableValue: 300_00, cgst: 0, sgst: 0, igst: 54_00 })
  })

  it('gives the odd paisa of a group to SGST', () => {
    const rows = rateWiseTax([{ taxRate: 1800, lineTotal: 200, taxAmount: 101 }], false)
    expect(rows[0]).toEqual({ taxRate: 18, taxableValue: 99, cgst: 50, sgst: 51, igst: 0 })
  })

  it('returns an empty array for no lines', () => {
    expect(rateWiseTax([], false)).toEqual([])
  })
})

describe('totalGstHeads', () => {
  it('accrues inter-state tax to IGST and pools intra-state tax into CGST/SGST', () => {
    const heads = totalGstHeads([
      { lineTotal: 118_00, taxAmount: 18_00, interState: false },
      { lineTotal: 118_00, taxAmount: 18_00, interState: true },
      { lineTotal: 105_00, taxAmount: 5_00,  interState: false },
    ])
    expect(heads).toEqual({ taxableValue: 300_00, igst: 18_00, cgst: 11_50, sgst: 11_50 })
  })
  it('gives the odd paisa of the pooled intra-state tax to SGST', () => {
    const heads = totalGstHeads([{ lineTotal: 200, taxAmount: 101, interState: false }])
    expect(heads).toEqual({ taxableValue: 99, igst: 0, cgst: 50, sgst: 51 })
  })
  it('is all zeros for no lines', () => {
    expect(totalGstHeads([])).toEqual({ taxableValue: 0, igst: 0, cgst: 0, sgst: 0 })
  })
})

describe('netGstPayable', () => {
  it('subtracts ITC from the outward liability per head', () => {
    expect(netGstPayable(
      { igst: 100, cgst: 200, sgst: 200 },
      { igst: 40,  cgst: 50,  sgst: 50 },
    )).toEqual({ igst: 60, cgst: 150, sgst: 150 })
  })
  it('floors each head at zero when ITC exceeds the liability', () => {
    expect(netGstPayable(
      { igst: 10, cgst: 0, sgst: 5 },
      { igst: 40, cgst: 50, sgst: 5 },
    )).toEqual({ igst: 0, cgst: 0, sgst: 0 })
  })
})
