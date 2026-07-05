import jsPDF from 'jspdf'
import JsBarcode from 'jsbarcode'

// ── Types ─────────────────────────────────────────────────────────────────────
export interface LabelItem {
  name:       string
  code:       string   // barcode ?? sku
  priceLabel: string   // formatted amount without symbol, e.g. "150.00"
  copies:     number   // 0 = skip
}

export type LabelPreset = '65up' | '40up'

interface PresetSpec {
  cols:       number
  rows:       number
  labelW:     number  // mm
  labelH:     number  // mm
  marginX:    number  // mm — left/right page margin
  marginY:    number  // mm — top/bottom page margin
  gutterX:    number  // mm — horizontal gap between labels
  gutterY:    number  // mm — vertical gap between labels
}

// A4 = 210 × 297 mm
const PRESETS: Record<LabelPreset, PresetSpec> = {
  // Avery L7651-style: 5 × 13 labels of 38.1 × 21.2 mm
  '65up': { cols: 5, rows: 13, labelW: 38.1, labelH: 21.2, marginX: 4.75, marginY: 10.7, gutterX: 2.5, gutterY: 0 },
  // Edge-to-edge grid: 4 × 10 labels of 52.5 × 29.7 mm
  '40up': { cols: 4, rows: 10, labelW: 52.5, labelH: 29.7, marginX: 0, marginY: 0, gutterX: 0, gutterY: 0 },
}

// ── Barcode rendering ─────────────────────────────────────────────────────────
/** Render a CODE128 barcode into an offscreen canvas; returns a PNG data URL
 *  plus the canvas aspect ratio, or null if the code is invalid/empty. */
function makeBarcodeDataUrl(code: string): { dataUrl: string; aspect: number } | null {
  const trimmed = code.trim()
  if (!trimmed) return null
  try {
    const canvas = document.createElement('canvas')
    let ok = true
    JsBarcode(canvas, trimmed, {
      format:       'CODE128',
      displayValue: true,
      fontSize:     14,
      textMargin:   1,
      height:       40,
      width:        2,
      margin:       4,
      valid:        (v: boolean) => { ok = v },
    })
    if (!ok || canvas.width === 0 || canvas.height === 0) return null
    return { dataUrl: canvas.toDataURL('image/png'), aspect: canvas.width / canvas.height }
  } catch {
    return null
  }
}

/** Truncate text with an ellipsis so it fits within maxWidth mm at the current doc font. */
function ellipsize(doc: jsPDF, text: string, maxWidth: number): string {
  if (doc.getTextWidth(text) <= maxWidth) return text
  let t = text
  while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxWidth) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

// ── Main entry ────────────────────────────────────────────────────────────────
export function generateLabelSheetPdf(
  items: LabelItem[],
  opts: { preset: LabelPreset; currencySymbol: string },
): void {
  const spec = PRESETS[opts.preset]
  const doc  = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })

  // Expand items × copies into a flat list, skipping invalid codes.
  // Barcode images are cached per code so copies re-use one render.
  const barcodeCache = new Map<string, { dataUrl: string; aspect: number } | null>()
  const flat: Array<{ item: LabelItem; barcode: { dataUrl: string; aspect: number } }> = []
  for (const item of items) {
    const copies = Math.max(0, Math.floor(item.copies))
    if (copies === 0) continue
    if (!barcodeCache.has(item.code)) barcodeCache.set(item.code, makeBarcodeDataUrl(item.code))
    const barcode = barcodeCache.get(item.code)
    if (!barcode) {
      console.warn(`[labelPdf] Skipping "${item.name}" — invalid or empty barcode/SKU code: "${item.code}"`)
      continue
    }
    for (let c = 0; c < copies; c++) flat.push({ item, barcode })
  }

  const perPage = spec.cols * spec.rows
  const padX    = 1.5  // inner label padding, mm
  const padY    = 1.0

  flat.forEach((entry, idx) => {
    const slot = idx % perPage
    if (idx > 0 && slot === 0) doc.addPage()

    const col = slot % spec.cols
    const row = Math.floor(slot / spec.cols)
    const x   = spec.marginX + col * (spec.labelW + spec.gutterX)
    const y   = spec.marginY + row * (spec.labelH + spec.gutterY)

    const innerW = spec.labelW - padX * 2
    const innerH = spec.labelH - padY * 2

    // Vertical budget: name (~2.4mm) + barcode (rest) + price (~3mm)
    const nameFontPt  = 6
    const priceFontPt = opts.preset === '40up' ? 8 : 7
    const nameH       = 2.4
    const priceH      = priceFontPt * 0.3528 + 0.6
    const barcodeMaxH = innerH - nameH - priceH - 0.8

    // Product name — 6pt, ellipsised, centred
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(nameFontPt)
    doc.setTextColor(0, 0, 0)
    const name = ellipsize(doc, entry.item.name, innerW)
    doc.text(name, x + spec.labelW / 2, y + padY + 1.8, { align: 'center' })

    // Barcode image — centred, aspect-ratio preserved (includes code text via displayValue)
    let bw = innerW
    let bh = bw / entry.barcode.aspect
    if (bh > barcodeMaxH) { bh = barcodeMaxH; bw = bh * entry.barcode.aspect }
    const bx = x + (spec.labelW - bw) / 2
    const by = y + padY + nameH + (barcodeMaxH - bh) / 2
    doc.addImage(entry.barcode.dataUrl, 'PNG', bx, by, bw, bh)

    // Price line — bold, centred at bottom
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(priceFontPt)
    const priceLine = `${opts.currencySymbol} ${entry.item.priceLabel}`.trim()
    doc.text(priceLine, x + spec.labelW / 2, y + spec.labelH - padY - 0.6, { align: 'center' })
  })

  if (flat.length === 0) {
    console.warn('[labelPdf] No printable labels (all items skipped or zero copies)')
    return
  }

  doc.save('labels.pdf')
}
