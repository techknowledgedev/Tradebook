// GST helpers — place-of-supply and CGST/SGST vs IGST splitting.
//
// The first two digits of a GSTIN are the state code. When the seller and
// buyer GSTIN state codes both exist and differ, the supply is inter-state
// and IGST applies; otherwise the tax splits equally into CGST + SGST.
// Unregistered buyers (no GSTIN) default to intra-state (point-of-sale supply).

/** Extract the 2-digit state code from a GSTIN, or null when it isn't a valid GSTIN shape. */
export function gstStateCode(gstin?: string | null): string | null {
  const cleaned = (gstin ?? '').trim().toUpperCase()
  return /^\d{2}[A-Z0-9]{13}$/.test(cleaned) ? cleaned.slice(0, 2) : null
}

/** True when both GSTINs are valid and registered in different states. */
export function isInterState(sellerGstin?: string | null, buyerGstin?: string | null): boolean {
  const sellerState = gstStateCode(sellerGstin)
  const buyerState  = gstStateCode(buyerGstin)
  return sellerState !== null && buyerState !== null && sellerState !== buyerState
}

/** Split a tax amount (paisa) into IGST (inter-state) or an equal CGST/SGST pair. */
export function splitTaxByPlace(
  taxAmount: number,
  interState: boolean,
): { cgst: number; sgst: number; igst: number } {
  if (interState) return { cgst: 0, sgst: 0, igst: taxAmount }
  const cgst = Math.floor(taxAmount / 2)
  return { cgst, sgst: taxAmount - cgst, igst: 0 }
}

/** Split a tax amount (paisa) into CGST/SGST or IGST based on the parties' GSTIN states. */
export function splitGst(
  taxAmount: number,
  sellerGstin?: string | null,
  buyerGstin?: string | null,
): { cgst: number; sgst: number; igst: number } {
  return splitTaxByPlace(taxAmount, isInterState(sellerGstin, buyerGstin))
}

// ── GSTR return helpers ───────────────────────────────────────────────────────

/** A tax-bearing line as stored on invoice item rows (all money in paisa). */
export interface RateTaxLine {
  taxRate:   number   // BASIS POINTS: 1800 = 18%
  lineTotal: number   // paisa, inclusive of tax
  taxAmount: number   // paisa
}

/** One rate-wise bucket of a GSTR-1 return (all money in paisa). */
export interface RateWiseTaxRow {
  taxRate:      number   // percent, e.g. 18
  taxableValue: number   // paisa
  igst:         number   // paisa
  cgst:         number   // paisa
  sgst:         number   // paisa
}

/**
 * Group invoice lines by tax rate (converting basis points → percent) and split
 * each bucket's tax into IGST (inter-state) or CGST/SGST (intra-state).
 * Rows come back sorted by ascending rate.
 */
export function rateWiseTax(lines: RateTaxLine[], interState: boolean): RateWiseTaxRow[] {
  const groups = new Map<number, { taxableValue: number; taxAmount: number }>()
  for (const line of lines) {
    const g = groups.get(line.taxRate) ?? { taxableValue: 0, taxAmount: 0 }
    g.taxableValue += line.lineTotal - line.taxAmount
    g.taxAmount    += line.taxAmount
    groups.set(line.taxRate, g)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .map(([bp, g]) => ({
      taxRate:      bp / 100,
      taxableValue: g.taxableValue,
      ...splitTaxByPlace(g.taxAmount, interState),
    }))
}

/** Aggregate GST heads for a GSTR-3B table (all money in paisa). */
export interface GstHeads {
  taxableValue: number
  igst:         number
  cgst:         number
  sgst:         number
}

/**
 * Sum lines into GSTR-3B heads: inter-state tax accrues to IGST, intra-state
 * tax is pooled and split 50/50 into CGST/SGST (odd paisa goes to SGST).
 */
export function totalGstHeads(
  lines: { lineTotal: number; taxAmount: number; interState: boolean }[],
): GstHeads {
  let taxableValue = 0
  let igst = 0
  let intraTax = 0
  for (const l of lines) {
    taxableValue += l.lineTotal - l.taxAmount
    if (l.interState) igst += l.taxAmount
    else intraTax += l.taxAmount
  }
  const cgst = Math.floor(intraTax / 2)
  return { taxableValue, igst, cgst, sgst: intraTax - cgst }
}

/** GSTR-3B net tax payable per head: outward liability minus ITC, floored at 0. */
export function netGstPayable(
  outward: Pick<GstHeads, 'igst' | 'cgst' | 'sgst'>,
  itc:     Pick<GstHeads, 'igst' | 'cgst' | 'sgst'>,
): { igst: number; cgst: number; sgst: number } {
  return {
    igst: Math.max(0, outward.igst - itc.igst),
    cgst: Math.max(0, outward.cgst - itc.cgst),
    sgst: Math.max(0, outward.sgst - itc.sgst),
  }
}
