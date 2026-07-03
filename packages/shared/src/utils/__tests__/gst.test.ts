import { describe, it, expect } from 'vitest'
import { gstStateCode, isInterState, splitGst } from '../gst'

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
