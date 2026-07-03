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

/** Split a tax amount (paisa) into CGST/SGST or IGST based on the parties' GSTIN states. */
export function splitGst(
  taxAmount: number,
  sellerGstin?: string | null,
  buyerGstin?: string | null,
): { cgst: number; sgst: number; igst: number } {
  if (isInterState(sellerGstin, buyerGstin)) {
    return { cgst: 0, sgst: 0, igst: taxAmount }
  }
  const cgst = Math.floor(taxAmount / 2)
  return { cgst, sgst: taxAmount - cgst, igst: 0 }
}
