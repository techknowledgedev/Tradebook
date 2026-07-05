import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import qrcode from 'qrcode-generator'
import {
  amountInWords, lineGross, lineTaxable, distinctTaxRates, taxBreakup, splitInvoiceTax,
} from './invoiceMath'

/** 'print' returns a data-URI with an embedded auto-print action (for hidden-iframe printing) */
type PdfOutputMode = 'save' | 'datauristring' | 'print'

function finishPdf(doc: jsPDF, filename: string, output: PdfOutputMode): string | void {
  if (output === 'print') {
    doc.autoPrint()
    return doc.output('datauristring') as string
  }
  if (output === 'datauristring') return doc.output('datauristring') as string
  doc.save(filename)
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(paisa: number, symbol: string): string {
  return `${symbol} ${(Math.abs(paisa) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// ── UPI QR helper ─────────────────────────────────────────────────────────────
function makeUpiQrDataUrl(upiId: string, payeeName: string, amountPaisa: number, note: string): string | null {
  try {
    const upiString = `upi://pay?pa=${upiId}&pn=${encodeURIComponent(payeeName)}&am=${(amountPaisa / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`
    const qr = qrcode(0, 'M')
    qr.addData(upiString)
    qr.make()
    return qr.createDataURL(3, 0)
  } catch { return null }
}

// ── Invoice PDF ───────────────────────────────────────────────────────────────
export interface InvoiceLineItem {
  productName:    string
  sku:            string
  unit:           string
  quantity:       number
  unitPrice:      number  // paisa
  discountPercent?: number  // 0-100
  discountAmount: number  // paisa
  taxRate?:       number  // percent, e.g. 18
  taxAmount:      number  // paisa
  lineTotal:      number  // paisa — net after discount, including tax
  hsnCode?:       string
  serialNumbers?: string  // comma-separated serial/IMEI numbers
}

export interface InvoicePdfData {
  type:            'sale' | 'purchase'
  invoiceNo:       string
  invoiceDate:     string
  dueDate?:        string
  partyName?:      string
  partyCompanyName?: string
  partyAddress?:   string
  partyPhone?:     string
  partyTaxId?:     string
  partyPan?:       string
  paymentMethod?:  string
  subtotal:        number
  discountAmount:  number
  taxAmount:       number
  total:           number
  amountPaid:      number
  status:          string
  notes?:          string
  items:           InvoiceLineItem[]
  // Inter-state supply (seller/buyer GSTIN states differ) — tax shown as IGST instead of CGST+SGST
  interState?:     boolean
  // E-invoice (IRP) references
  irn?:            string
  ackNo?:          string
  ewayBillNo?:     string
  // Multi-currency: if currency is not INR, total is shown in that currency too
  currency?:       string   // 'INR' | 'USD' | ...
  exchangeRate?:   number   // 1 foreign unit = exchangeRate INR
  // For purchase orders — supplier bank details shown in bank section
  partyBankName?:          string
  partyBankAccount?:       string
  partyBankIfsc?:          string
  partyBankBranch?:        string
}

export interface BusinessInfo {
  name?:              string
  address?:           string
  phone?:             string
  email?:             string
  taxId?:             string
  udyamNumber?:       string
  currencySymbol?:    string
  invoiceTerms?:      string
  invoiceFooter?:     string  // short footer line on invoice
  upiId?:             string  // UPI ID for QR code
  logo?:              string  // base64 data URL
  bankName?:          string
  bankAccountNumber?: string
  bankIfscCode?:      string
  bankBranch?:        string
  // Template customisation
  invoiceTemplate?:   string  // classic|modern|minimal|compact|elegant|custom (default: classic)
  invoiceAccentColor?: string  // hex e.g. '#8B7355'
  invoiceFont?:       'helvetica' | 'courier' | 'times'  // default: helvetica
  // JSON-serialised InvoiceLayoutConfig — used when invoiceTemplate === 'custom'
  invoiceLayout?:     string
}

// ── Invoice layout system ─────────────────────────────────────────────────────
// A template = a colour palette + a layout preset. The 'custom' template lets the
// user toggle each component and reorder the post-table sections.

export type InvoiceSection = 'taxBreakup' | 'bank' | 'terms'

export interface InvoiceLayoutConfig {
  /** Logo placement in the header; QR code takes the opposite corner */
  logoPosition:       'left' | 'right' | 'none'
  /** UPI "Scan to Pay" QR on sale invoices */
  showUpiQr:          boolean
  /** Override the title strip text ('' = "TAX INVOICE" / "PURCHASE ORDER") */
  titleText:          string
  /** Items-table column toggles */
  showHsnColumn:      boolean
  showDiscountColumn: boolean
  showTaxColumn:      boolean
  /** Summary strip: amount-in-words block on the left side */
  showAmountInWords:  boolean
  /** Section visibility */
  showTaxBreakup:     boolean
  showBankDetails:    boolean
  showSignatory:      boolean
  showTerms:          boolean
  showFooter:         boolean
  /** Render order of the post-table sections */
  sectionOrder:       InvoiceSection[]
}

export const DEFAULT_INVOICE_LAYOUT: InvoiceLayoutConfig = {
  logoPosition:       'left',
  showUpiQr:          true,
  titleText:          '',
  showHsnColumn:      true,
  showDiscountColumn: true,
  showTaxColumn:      true,
  showAmountInWords:  true,
  showTaxBreakup:     true,
  showBankDetails:    true,
  showSignatory:      true,
  showTerms:          true,
  showFooter:         true,
  sectionOrder:       ['taxBreakup', 'bank', 'terms'],
}

/** Layout presets per template. Palettes are resolved separately. */
export const TEMPLATE_LAYOUTS: Record<string, Partial<InvoiceLayoutConfig>> = {
  classic: {},
  modern:  {},
  minimal: { showTaxBreakup: false, showUpiQr: false },
  // Compact: dense retail counter bill — no HSN/statutory extras, no bank block
  compact: { showHsnColumn: false, showTaxBreakup: false, showBankDetails: false, showAmountInWords: false, showTerms: false },
  // Elegant: logo on the right, statutory sections in classic order
  elegant: { logoPosition: 'right' },
  custom:  {},
}

/** Colour palettes: [accent, tableHead, altRow] per template */
const TEMPLATE_PALETTES: Record<string, [[number, number, number], [number, number, number], [number, number, number]] | null> = {
  classic: null,  // null = derive from user accent colour
  modern:  [[30, 58, 138],  [219, 234, 254], [239, 246, 255]],
  minimal: [[55, 65, 81],   [249, 250, 251], [255, 255, 255]],
  compact: [[51, 65, 85],   [241, 245, 249], [255, 255, 255]],
  elegant: [[88, 28, 135],  [243, 232, 255], [250, 245, 255]],
  custom:  null,
}

/** Merge template preset + user JSON overrides into a full layout config. */
export function resolveInvoiceLayout(template: string | undefined, layoutJson: string | undefined): InvoiceLayoutConfig {
  const tpl    = template && TEMPLATE_LAYOUTS[template] ? template : 'classic'
  const preset = TEMPLATE_LAYOUTS[tpl] ?? {}
  let overrides: Partial<InvoiceLayoutConfig> = {}
  if (tpl === 'custom' && layoutJson) {
    try {
      const parsed = JSON.parse(layoutJson) as Partial<InvoiceLayoutConfig>
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) overrides = parsed
    } catch { /* invalid JSON — fall back to defaults */ }
  }
  const merged = { ...DEFAULT_INVOICE_LAYOUT, ...preset, ...overrides }
  // Sanitise sectionOrder: keep known sections, append any missing ones
  const valid: InvoiceSection[] = ['taxBreakup', 'bank', 'terms']
  const order = (Array.isArray(merged.sectionOrder) ? merged.sectionOrder : []).filter((s): s is InvoiceSection => valid.includes(s as InvoiceSection))
  for (const s of valid) if (!order.includes(s)) order.push(s)
  merged.sectionOrder = order
  return merged
}

/**
 * Generate a GST Tax Invoice PDF matching the print invoice layout.
 *
 * Layout (top → bottom):
 *   - Company header: logo left (absolute), business info centered
 *   - "TAX INVOICE" title strip
 *   - 2-col grid: Invoice meta (left) | Bill To (right)
 *   - Items table: # | Description | HSN | Qty+Unit | Rate | Amount | Discount | Taxable Value
 *   - Summary strip: Amount in words (left) | Tax breakdown (right)
 *   - Bank Details (left) | Authorised Signatory (right)
 *   - Terms & Conditions row
 */
export function generateInvoicePdf(invoice: InvoicePdfData, business: BusinessInfo, size: 'a4' | 'a5' = 'a4', output: PdfOutputMode = 'save'): string | void {
  const isA5     = size === 'a5'
  const fontFace = business.invoiceFont ?? 'helvetica'
  const doc      = new jsPDF('p', 'mm', size)
  // Apply the selected font face to all subsequent setFont calls
  const _origSF  = doc.setFont.bind(doc)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(doc as any).setFont = (name: string, style?: string) => _origSF(fontFace, style)
  const W      = isA5 ? 148 : 210
  const margin = isA5 ? 10 : 14
  const sym    = business.currencySymbol ?? '₹'

  // ── Template palette + layout config ────────────────────────────────────────
  const tpl         = business.invoiceTemplate ?? 'classic'
  const L           = resolveInvoiceLayout(tpl, business.invoiceLayout)
  const accentHex   = business.invoiceAccentColor ?? '#8B7355'
  const hexToRgb    = (h: string): [number, number, number] => {
    const v = h.replace('#', '')
    return [parseInt(v.slice(0,2),16), parseInt(v.slice(2,4),16), parseInt(v.slice(4,6),16)]
  }
  const accent      = hexToRgb(accentHex)
  const palette     = TEMPLATE_PALETTES[tpl] ?? null
  // classic/custom derive from the user accent colour; others use fixed palettes
  const BROWN: [number, number, number] = palette ? palette[0] : accent
  const BEIGE: [number, number, number] = palette ? palette[1] : [232, 213, 183]
  const CREAM: [number, number, number] = palette ? palette[2] : [245, 240, 232]
  const BLACK: [number, number, number] = [0, 0, 0]
  const DARK:  [number, number, number] = [34, 34, 34]
  const MUTED: [number, number, number] = [85, 85, 85]

  // ── Font sizes (A5 scaled to ~80 %) ──
  const sc      = isA5 ? 0.80 : 1.0
  const nameFs  = Math.round(16 * sc)   // business name
  const smallFs = Math.round(8  * sc)   // address / contact
  const titleFs = Math.round(11 * sc)   // "Tax Invoice" strip
  const metaFs  = Math.round(7.5 * sc)  // invoice meta rows
  const bodyFs  = Math.round(8  * sc)   // table body
  const headFs  = Math.round(7.5 * sc)  // table header

  const cW    = W - margin * 2   // content width
  const midX  = margin + cW / 2  // vertical center divider

  doc.setDrawColor(...BROWN)
  doc.setLineWidth(0.3)

  let y = margin

  // ─── Company Header ────────────────────────────────────────────────────────
  // Logo top-left, UPI "Scan to Pay" QR top-right — both the same size, aligned.
  const logoSz      = isA5 ? 16 : 22
  const headerPadT  = isA5 ? 2 : 3
  const isPurchase  = invoice.type === 'purchase'

  // Logo placement per layout config; the QR takes the opposite corner
  const showLogo = L.logoPosition !== 'none' && !!business.logo
  const logoX    = L.logoPosition === 'right' ? W - margin - logoSz : margin
  if (showLogo) {
    try { doc.addImage(business.logo!, 'auto' as 'PNG', logoX, y + headerPadT, logoSz, logoSz) }
    catch { /* unsupported format — skip */ }
  }

  // UPI QR — only on sale invoices (a buyer pays us, not our supplier)
  let qrColBottom = y
  if (!isPurchase && business.upiId && L.showUpiQr) {
    const qrImg = makeUpiQrDataUrl(business.upiId, business.name || '', invoice.total, `Invoice ${invoice.invoiceNo}`)
    if (qrImg) {
      const qrX = (showLogo && L.logoPosition === 'right') ? margin : W - margin - logoSz
      doc.addImage(qrImg, 'PNG', qrX, y + headerPadT, logoSz, logoSz)
      doc.setFontSize(isA5 ? 5.5 : 6.5)
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
      doc.text('Scan to Pay (UPI)', qrX + logoSz / 2, y + headerPadT + logoSz + (isA5 ? 2.5 : 3), { align: 'center' })
      qrColBottom = y + headerPadT + logoSz + (isA5 ? 3.5 : 4.5)
    }
  }

  // Business name — centered
  doc.setFontSize(nameFs)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BLACK)
  const nameLineY = y + headerPadT + nameFs * 0.36
  doc.text(business.name || 'Business', W / 2, nameLineY, { align: 'center' })

  let hdrY = nameLineY + nameFs * 0.28
  doc.setFontSize(smallFs)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...DARK)

  if (business.address) {
    hdrY += smallFs * 0.44
    doc.text(`Address: ${business.address}`, W / 2, hdrY, { align: 'center' })
  }
  if (business.phone) { hdrY += smallFs * 0.44; doc.text(`Contact: ${business.phone}`, W / 2, hdrY, { align: 'center' }) }
  if (business.email) { hdrY += smallFs * 0.44; doc.text(`Email: ${business.email}`, W / 2, hdrY, { align: 'center' }) }

  // Track the bottom-most Y of the logo column (logo + GSTIN/Udyam text beneath it)
  let logoColBottom = y   // will stay at y if no logo
  if (!showLogo) {
    // No logo — GSTIN/Udyam go in the centred text block
    if (business.taxId)       { hdrY += smallFs * 0.44; doc.text(`GSTIN: ${business.taxId}`, W / 2, hdrY, { align: 'center' }) }
    if (business.udyamNumber) { hdrY += smallFs * 0.44; doc.text(`Udyam: ${business.udyamNumber}`, W / 2, hdrY, { align: 'center' }) }
  } else {
    // Print GSTIN/Udyam in small text under the logo image, aligned to the logo's side
    const subFs = smallFs * 0.82
    const lineH = subFs * 0.5   // ~4mm per line — generous spacing so text is clearly visible
    let logoSubY = y + headerPadT + logoSz + lineH
    const subX     = L.logoPosition === 'right' ? W - margin : margin
    const subAlign = L.logoPosition === 'right' ? 'right' as const : 'left' as const
    doc.setFontSize(subFs)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...MUTED)
    if (business.taxId) {
      doc.text(`GSTIN: ${business.taxId}`, subX, logoSubY, { align: subAlign })
      logoSubY += lineH
    }
    if (business.udyamNumber) {
      doc.text(`Udyam: ${business.udyamNumber}`, subX, logoSubY, { align: subAlign })
      logoSubY += lineH
    }
    doc.setFontSize(smallFs)
    doc.setTextColor(...DARK)
    logoColBottom = logoSubY + 2   // bottom of logo column including sub-text
  }

  // Ensure header box is tall enough to contain the text column, logo column AND QR column
  y = Math.max(hdrY + 4, logoColBottom, qrColBottom)

  // ── Page-break guard: start a new page when a block won't fit ──
  const pageH = isA5 ? 210 : 297
  const ensureSpace = (h: number): void => {
    if (y + h > pageH - margin) { doc.addPage(); y = margin }
  }

  // Separator under header
  doc.setDrawColor(...BROWN)
  doc.setLineWidth(0.6)
  doc.line(margin, y, W - margin, y)
  doc.setLineWidth(0.3)
  y += 0.6

  // ─── Title Strip ("Tax Invoice" / "Purchase Order") ────────────────────────
  const titleH = isA5 ? 6 : 7.5
  doc.setFillColor(...CREAM)
  doc.rect(margin, y, cW, titleH, 'F')
  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, titleH, 'S')
  doc.setFontSize(titleFs)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BLACK)
  doc.text(L.titleText || (isPurchase ? 'PURCHASE ORDER' : 'TAX INVOICE'), W / 2, y + titleH * 0.67, { align: 'center' })
  y += titleH

  // ─── Invoice Meta / Bill To 2-col grid ────────────────────────────────────
  const metaLabelW = isA5 ? 24 : 30
  const rowH = isA5 ? 4.5 : 5.2

  const leftRows: [string, string][] = [
    [isPurchase ? 'PO No:' : 'Invoice No:',     invoice.invoiceNo],
    [isPurchase ? 'PO Date:' : 'Invoice Date:', invoice.invoiceDate],
    ...(invoice.dueDate        ? [['Due Date:',       invoice.dueDate]                          as [string, string]] : []),
    ...(invoice.paymentMethod  ? [['Payment Mode:',   invoice.paymentMethod.replace(/_/g, ' ')] as [string, string]] : []),
    ['Payment Status:', invoice.status.toUpperCase()],
    // E-invoice references (shown only when registered on the IRP portal)
    ...(invoice.irn        ? [['IRN:',         invoice.irn]        as [string, string]] : []),
    ...(invoice.ackNo      ? [['Ack No:',      invoice.ackNo]      as [string, string]] : []),
    ...(invoice.ewayBillNo ? [['E-Way Bill:',  invoice.ewayBillNo] as [string, string]] : []),
  ]
  // PAN is shown only when there is no GSTIN (GSTIN already embeds the PAN)
  const rightRows: [string, string][] = invoice.partyName ? [
    ['Name:',    invoice.partyName],
    ...(invoice.partyCompanyName ? [['Company:', invoice.partyCompanyName] as [string, string]] : []),
    ...(invoice.partyAddress     ? [['Address:', invoice.partyAddress]     as [string, string]] : []),
    ...(invoice.partyPhone       ? [['Mobile:',  invoice.partyPhone]       as [string, string]] : []),
    ...(invoice.partyTaxId
      ? [['GSTIN:', invoice.partyTaxId] as [string, string]]
      : (invoice.partyPan ? [['PAN:', invoice.partyPan] as [string, string]] : [])),
  ] : []

  // Pre-wrap values so multi-line entries (e.g. address) get real row height
  doc.setFontSize(metaFs)
  const leftValW  = midX - margin - metaLabelW - 4
  const rightValW = W - margin - metaLabelW - midX - 4
  const wrapRows = (rows: [string, string][], valW: number): [string, string[]][] =>
    rows.map(([label, value]) => [label, doc.splitTextToSize(value, valW) as string[]])
  const leftWrapped  = wrapRows(leftRows, leftValW)
  const rightWrapped = wrapRows(rightRows, rightValW)
  const lineH = rowH * 0.72
  const colH = (rows: [string, string[]][]): number =>
    rows.reduce((h, [, lines]) => h + rowH + Math.max(0, lines.length - 1) * lineH, 0)
  const metaGridH = Math.max(colH(leftWrapped), colH(rightWrapped) + rowH) + rowH * 0.6

  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, metaGridH, 'S')
  doc.line(midX, y, midX, y + metaGridH)

  let leftY = y + rowH * 0.9
  for (const [label, lines] of leftWrapped) {
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(label, margin + 2, leftY)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(lines, margin + 2 + metaLabelW, leftY)
    leftY += rowH + Math.max(0, lines.length - 1) * lineH
  }

  let rightY = y + rowH * 0.7
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...BROWN)
  doc.text(isPurchase ? 'Supplier' : 'Bill To', midX + 2, rightY)
  rightY += rowH
  for (const [label, lines] of rightWrapped) {
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(label, midX + 2, rightY)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(lines, midX + 2 + metaLabelW, rightY)
    rightY += rowH + Math.max(0, lines.length - 1) * lineH
  }
  y += metaGridH

  // ─── Items Table ───────────────────────────────────────────────────────────
  // Base columns: # | Description | HSN | Qty | Rate/Unit | Amount | Disc% | Tax% | Subtotal
  // HSN / Disc% / Tax% columns are toggled by the layout config; hidden-column
  // width flows into the Description column automatically (it has no fixed width).
  // Amount = rate × qty (no tax); Subtotal = Amount − discount (taxable value).
  const cwMap = isA5
    ? { sno: 5, hsn: 12, qty: 11, rate: 15, amt: 16, disc: 9,  taxp: 9,  sub: 16 }
    : { sno: 7, hsn: 16, qty: 15, rate: 21, amt: 22, disc: 12, taxp: 12, sub: 22 }

  interface ItemCol {
    header: string
    width?: number
    align:  'left' | 'center' | 'right'
    cell:   (item: InvoiceLineItem, i: number) => string
  }
  const buildNameCell = (item: InvoiceLineItem): string => {
    const serials = item.serialNumbers
      ? item.serialNumbers.split(',').map((s) => s.trim()).filter(Boolean).join('\n')
      : ''
    return serials ? `${item.productName}\n${serials}` : item.productName
  }
  const itemCols: ItemCol[] = [
    { header: '#',                   width: cwMap.sno,  align: 'center', cell: (_it, i) => String(i + 1) },
    { header: 'Product Description',                    align: 'left',   cell: (it) => buildNameCell(it) },
    ...(L.showHsnColumn ? [{ header: 'HSN', width: cwMap.hsn, align: 'center', cell: (it) => it.hsnCode ?? '' } as ItemCol] : []),
    { header: 'Qty',                 width: cwMap.qty,  align: 'center', cell: (it) =>
      (it.quantity % 1 === 0 ? String(it.quantity) : it.quantity.toFixed(2)) + (it.unit ? ' ' + it.unit : '') },
    { header: 'Rate/Unit',           width: cwMap.rate, align: 'right',  cell: (it) => fmt(it.unitPrice, sym) },
    { header: 'Amount',              width: cwMap.amt,  align: 'right',  cell: (it) => fmt(lineGross(it), sym) },
    ...(L.showDiscountColumn ? [{ header: 'Disc%', width: cwMap.disc, align: 'right', cell: (it) =>
      it.discountPercent && it.discountPercent > 0 ? `${it.discountPercent}%`
        : (it.discountAmount > 0 ? fmt(it.discountAmount, sym) : '—') } as ItemCol] : []),
    ...(L.showTaxColumn ? [{ header: 'Tax%', width: cwMap.taxp, align: 'right', cell: (it) =>
      it.taxRate && it.taxRate > 0 ? `${it.taxRate}%` : '—' } as ItemCol] : []),
    { header: 'Subtotal',            width: cwMap.sub,  align: 'right',  cell: (it) => fmt(lineTaxable(it), sym) },
  ]
  const columnStyles: Record<number, { cellWidth: number }> = {}
  itemCols.forEach((col, idx) => { if (col.width) columnStyles[idx] = { cellWidth: col.width } })

  autoTable(doc, {
    startY: y,
    head: [itemCols.map((c) => c.header)],
    body: invoice.items.map((item, i) => itemCols.map((c) => c.cell(item, i))),
    headStyles: {
      fillColor:  BEIGE,
      textColor:  BLACK,
      fontStyle:  'bold',
      fontSize:   headFs,
      valign:     'middle',
    },
    bodyStyles:         { fontSize: bodyFs, textColor: DARK },
    alternateRowStyles: { fillColor: CREAM },
    columnStyles,
    didParseCell: (data) => {
      data.cell.styles.halign = itemCols[data.column.index]?.align ?? 'left'
    },
    tableLineColor: BROWN,
    tableLineWidth: 0.3,
    margin: { left: margin, right: margin },
    didDrawPage: (info) => {
      if (info.pageNumber > 1) {
        doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
        doc.text(`${business.name || 'Invoice'}  ·  #${invoice.invoiceNo}  (continued)`, margin, 8)
        doc.setTextColor(...BLACK)
      }
    },
  })

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

  // ─── Summary Strip ─────────────────────────────────────────────────────────
  const taxableSubtotal = invoice.subtotal - invoice.discountAmount
  const interState = invoice.interState ?? false
  const { cgst, sgst, igst } = splitInvoiceTax(invoice.taxAmount, interState)

  // Distinct tax rates across line items — if uniform, show the % inline;
  // an HSN/rate-wise breakup table follows whenever tax applies (Tally style).
  const distinctRates = distinctTaxRates(invoice.items)
  const uniformRate   = distinctRates.length === 1 ? distinctRates[0] : null

  // Multi-currency: show foreign currency equivalent if applicable
  const foreignCurrency = invoice.currency && invoice.currency !== 'INR' ? invoice.currency : null
  const fxRate = invoice.exchangeRate && invoice.exchangeRate > 0 ? invoice.exchangeRate : 1
  const fmtForeign = (paisa: number): string => {
    const foreignAmt = paisa / 100 / fxRate
    return `${foreignCurrency} ${foreignAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  const gstRows: [string, string, boolean][] = interState
    ? [[uniformRate ? `Add: IGST @ ${uniformRate}%` : 'Add: IGST', fmt(igst, sym), false]]
    : [
        [uniformRate ? `Add: CGST @ ${uniformRate / 2}%` : 'Add: CGST', fmt(cgst, sym), false],
        [uniformRate ? `Add: SGST @ ${uniformRate / 2}%` : 'Add: SGST', fmt(sgst, sym), false],
      ]
  const taxRows: [string, string, boolean][] = [
    ['Total Amount before Tax', fmt(taxableSubtotal, sym), false],
    ...gstRows,
    ['Grand Total', fmt(invoice.total, sym), true],
    ...(foreignCurrency ? [
      [`Grand Total (${foreignCurrency} @ ${fxRate})`, fmtForeign(invoice.total), false] as [string, string, boolean],
    ] : []),
  ]

  const sRowH  = isA5 ? 4.5 : 5.2
  const sumH   = (taxRows.length + 0.6) * sRowH + (isA5 ? 2 : 3)

  ensureSpace(sumH)
  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, sumH, 'S')
  doc.line(midX, y, midX, y + sumH)

  // Left — amount in words + paid/balance
  if (L.showAmountInWords) {
    let wY = y + (isA5 ? 4 : 5)
    doc.setFontSize(isA5 ? 6.5 : 7.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text('Total Invoice Amount in Words:', margin + 2, wY)
    wY += isA5 ? 3.5 : 4
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(doc.splitTextToSize(amountInWords(invoice.total), midX - margin - 4), margin + 2, wY)
  }

  if (invoice.amountPaid > 0) {
    const pY = y + sumH - (isA5 ? 7 : 9)
    doc.setFontSize(isA5 ? 6.5 : 7.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(`Amount Paid: ${fmt(invoice.amountPaid, sym)}`, margin + 2, pY)
    const bal = invoice.total - invoice.amountPaid
    if (bal > 0) doc.text(`Balance Due: ${fmt(bal, sym)}`, margin + 2, pY + (isA5 ? 3.5 : 4.5))
  }

  // Right — tax breakdown
  let taxY = y + sRowH * 0.8
  const rColW = W - margin - midX
  for (const [label, value, bold] of taxRows) {
    if (bold) {
      doc.setFillColor(...CREAM)
      doc.rect(midX, taxY - sRowH * 0.75, rColW, sRowH, 'F')
    }
    doc.setFontSize(isA5 ? 6.5 : 7.5)
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setTextColor(...(bold ? BLACK : MUTED))
    doc.text(label, midX + 2, taxY)
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setTextColor(...DARK)
    doc.text(value, W - margin - 2, taxY, { align: 'right' })
    taxY += sRowH
  }
  y += sumH

  // ─── HSN / rate-wise Tax Breakup (Tally style) — whenever tax applies ──────
  // Doubles as the statutory HSN summary: one row per (HSN code, GST rate).
  const drawTaxBreakup = (): void => {
    if (!L.showTaxBreakup || invoice.taxAmount <= 0) return
    const breakup = taxBreakup(invoice.items, interState)
    if (breakup.length > 0) {
      const totTaxable = breakup.reduce((s, r) => s + r.taxable, 0)
      const head = interState
        ? [['HSN/SAC', 'Taxable Value', 'IGST Rate', 'IGST Amount', 'Total Tax']]
        : [['HSN/SAC', 'Taxable Value', 'CGST Rate', 'CGST Amount', 'SGST Rate', 'SGST Amount', 'Total Tax']]
      const body = breakup.map((r) => interState
        ? [r.hsnCode, fmt(r.taxable, sym), `${r.taxRate}%`, fmt(r.igst, sym), fmt(r.totalTax, sym)]
        : [r.hsnCode, fmt(r.taxable, sym), `${r.taxRate / 2}%`, fmt(r.cgst, sym), `${r.taxRate / 2}%`, fmt(r.sgst, sym), fmt(r.totalTax, sym)])
      body.push(interState
        ? ['Total', fmt(totTaxable, sym), '', fmt(igst, sym), fmt(invoice.taxAmount, sym)]
        : ['Total', fmt(totTaxable, sym), '', fmt(cgst, sym), '', fmt(sgst, sym), fmt(invoice.taxAmount, sym)])

      ensureSpace((body.length + 2) * (isA5 ? 4.5 : 5.5))
      autoTable(doc, {
        startY: y,
        head,
        body,
        headStyles: { fillColor: BEIGE, textColor: BLACK, fontStyle: 'bold', fontSize: isA5 ? 6 : 7, halign: 'right' },
        bodyStyles: { fontSize: isA5 ? 6 : 7, textColor: DARK, halign: 'right' },
        columnStyles: { 0: { halign: 'left' } },
        didParseCell: (data) => {
          if (data.column.index === 0) data.cell.styles.halign = 'left'
          if (data.section === 'body' && data.row.index === body.length - 1) data.cell.styles.fontStyle = 'bold'
        },
        tableLineColor: BROWN,
        tableLineWidth: 0.3,
        margin: { left: margin, right: margin },
      })
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY
    }
  }

  // ─── Bank Details + Signatory ──────────────────────────────────────────────
  // For purchase orders: show supplier bank details. For sales: show business bank details.
  const drawBankAndSignatory = (): void => {
    if (!L.showBankDetails && !L.showSignatory) return
    const bankRows: [string, string][] = isPurchase
    ? [
        ...(invoice.partyBankAccount ? [['Supplier A/C No.:', invoice.partyBankAccount] as [string, string]] : []),
        ...(invoice.partyBankName    ? [['Bank Name:',        invoice.partyBankName]    as [string, string]] : []),
        ...(invoice.partyBankBranch  ? [['Branch Name:',      invoice.partyBankBranch]  as [string, string]] : []),
        ...(invoice.partyBankIfsc    ? [['IFSC Code:',        invoice.partyBankIfsc]    as [string, string]] : []),
      ]
    : [
        ...(business.bankAccountNumber ? [['Bank A/C No.:', business.bankAccountNumber] as [string, string]] : []),
        ...(business.bankName          ? [['Bank Name:',    business.bankName]           as [string, string]] : []),
        ...(business.bankBranch        ? [['Branch Name:',  business.bankBranch]         as [string, string]] : []),
        ...(business.bankIfscCode      ? [['IFSC Code:',    business.bankIfscCode]       as [string, string]] : []),
      ]

    const bRowH  = isA5 ? 4 : 5
    const bankH  = Math.max((bankRows.length + 1.5) * bRowH + (isA5 ? 5 : 7), isA5 ? 20 : 26)

    ensureSpace(bankH)
    doc.setDrawColor(...BROWN)
    doc.rect(margin, y, cW, bankH, 'S')
    const both = L.showBankDetails && L.showSignatory
    if (both) doc.line(midX, y, midX, y + bankH)
    const sigX = both ? midX : margin   // signatory takes the whole box when solo

    if (L.showBankDetails) {
      doc.setFontSize(isA5 ? 7 : 8.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
      doc.text(isPurchase ? 'Supplier Bank Details' : 'Bank Details', margin + 2, y + (isA5 ? 4 : 5))
      let bY = y + (isA5 ? 8 : 10)
      const bankLabelW = isA5 ? 18 : 24
      doc.setFontSize(isA5 ? 6.5 : 8)
      for (const [label, value] of bankRows) {
        doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
        doc.text(label, margin + 2, bY)
        doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
        doc.text(value, margin + 2 + bankLabelW, bY)
        bY += bRowH
      }
      if (bankRows.length === 0) {
        doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
        doc.text('—', margin + 2, bY)
      }
    }

    if (L.showSignatory) {
      doc.setFontSize(isA5 ? 7 : 8.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
      doc.text(`For ${business.name || 'Company'}`, sigX + 2, y + (isA5 ? 4 : 5))
      doc.setFontSize(isA5 ? 6.5 : 8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
      doc.text('Certified that the particulars given above', sigX + 2, y + (isA5 ? 9 : 11))
      doc.text('are true and correct', sigX + 2, y + (isA5 ? 13 : 16))

      // Signature line
      const sigY = y + bankH - (isA5 ? 5 : 7)
      doc.setDrawColor(...BROWN); doc.setLineWidth(0.3)
      doc.line(sigX + 2, sigY, W - margin - 2, sigY)
      doc.setFontSize(isA5 ? 6.5 : 8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
      doc.text('Authorised Signatory', sigX + 2, sigY + (isA5 ? 3 : 4))
    }

    y += bankH
  }

  // ─── Terms & Conditions (box grows with the text — no bleed) ──────────────
  const drawTerms = (): void => {
    if (!L.showTerms) return
    const termsText = [business.invoiceTerms, invoice.notes].filter(Boolean).join('  ·  ')
    if (!termsText) return
    {
    const termsFs     = isA5 ? 6.5 : 7.5
    doc.setFontSize(termsFs)
    doc.setFont('helvetica', 'bold')
    const termsLabelTxt = 'Terms & Conditions: '
    const termsLabelW   = doc.getTextWidth(termsLabelTxt)
    doc.setFont('helvetica', 'normal')
    const termsLines  = doc.splitTextToSize(termsText, cW - termsLabelW - 7) as string[]
    const termsLineH  = termsFs * 0.3528 * 1.15   // pt → mm at jsPDF's default line-height factor
    const termsPad    = isA5 ? 2.5 : 3
    const termsH      = Math.max(isA5 ? 8 : 10, termsLines.length * termsLineH + termsPad * 2)

    ensureSpace(termsH)
    doc.setDrawColor(...BROWN)
    doc.rect(margin, y, cW, termsH, 'S')
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    const firstLineY = y + termsPad + termsLineH * 0.75
    doc.text(termsLabelTxt, margin + 2, firstLineY)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    doc.text(termsLines, margin + 5 + termsLabelW, firstLineY)
    y += termsH
    }
  }

  // ─── Render post-table sections in the configured order ───────────────────
  const sectionDraw: Record<InvoiceSection, () => void> = {
    taxBreakup: drawTaxBreakup,
    bank:       drawBankAndSignatory,
    terms:      drawTerms,
  }
  for (const section of L.sectionOrder) sectionDraw[section]()

  // ─── Invoice Footer line ───────────────────────────────────────────────────
  if (L.showFooter) {
    const footerLine = business.invoiceFooter ?? 'Thank you for your business!'
    doc.setFontSize(isA5 ? 7 : 8)
    doc.setFont('helvetica', 'italic'); doc.setTextColor(...MUTED)
    doc.text(footerLine, W / 2, y + (isA5 ? 4 : 5), { align: 'center' })
  }

  return finishPdf(doc, `${invoice.invoiceNo}.pdf`, output)
}


// ── Report PDF ────────────────────────────────────────────────────────────────
export interface ReportColumn {
  header:  string
  key:     string
  align?:  'left' | 'right' | 'center'
  width?:  number
  format?: (v: string | number | null | undefined) => string
}

export function generateReportPdf(
  title:        string,
  subtitle:     string,
  columns:      ReportColumn[],
  data:         Record<string, string | number | null | undefined>[],
  summary:      { label: string; value: string }[] = [],
  businessName  = '',
  logo?:        string,
): void {
  const landscape  = columns.length > 6
  const doc        = new jsPDF(landscape ? 'l' : 'p', 'mm', 'a4')
  const W          = landscape ? 297 : 210
  const pageH      = landscape ? 210 : 297
  const margin     = 14
  const preparedOn = new Date().toLocaleDateString('en-PK', { year: 'numeric', month: 'long', day: 'numeric' })

  // Set default draw color to very light gray (prevents black borders)
  doc.setDrawColor(240, 244, 248)  // slate-100 (nearly invisible)
  doc.setLineWidth(0.1)

  // ── Header band ───────────────────────────────────────────────────────────
  // Left navy stripe + accent top bar
  doc.setFillColor(15, 23, 42)       // slate-950
  doc.rect(0, 0, W, 30, 'F')
  doc.setFillColor(99, 102, 241)     // indigo-500 accent stripe
  doc.rect(0, 0, 4, 30, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(14)
  doc.setFont('helvetica', 'bold')
  doc.text(title.toUpperCase(), margin + 4, 11)

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(148, 163, 184)   // slate-400
  doc.text(subtitle, margin + 4, 19)
  doc.text(`Prepared: ${preparedOn}`, margin + 4, 25)

  // Business logo (top right corner of header)
  if (logo) {
    try {
      const logoSize = 20
      const logoX    = W - margin - logoSize
      doc.addImage(logo, logoX, 4, logoSize, logoSize)
    } catch {
      // Logo rendering failed silently — continue without it
    }
  }

  // Business name (right side, below logo if present)
  if (businessName) {
    doc.setTextColor(255, 255, 255)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    const nameY = logo ? 28 : 14
    doc.text(businessName, W - margin, nameY, { align: 'right' })
  }

  // Row count
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(100, 116, 139)
  doc.text(`${data.length} record${data.length !== 1 ? 's' : ''}`, W - margin, 24, { align: 'right' })

  doc.setTextColor(0, 0, 0)

  // ── Table ─────────────────────────────────────────────────────────────────
  const colStyles: Record<string, { halign?: string; cellWidth?: number }> = {}
  columns.forEach((col, i) => {
    const s: { halign?: string; cellWidth?: number } = {}
    if (col.align)  s.halign    = col.align
    if (col.width)  s.cellWidth = col.width
    colStyles[String(i)] = s
  })

  const body: string[][] = data.map(row =>
    columns.map(col => {
      const val = row[col.key]
      if (col.format) return col.format(val)
      return val !== undefined && val !== null ? String(val) : '—'
    }),
  )

  autoTable(doc, {
    startY:  34,
    head:    [columns.map(c => c.header)],
    body,
    headStyles:         { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold', fontSize: 8, cellPadding: 3 },
    bodyStyles:         { fontSize: 7.5, textColor: [15, 23, 42], cellPadding: { top: 2.5, bottom: 2.5, left: 3, right: 3 } },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    columnStyles:       colStyles as any,
    margin:             { left: margin, right: margin },
    tableLineColor:     [226, 232, 240],
    tableLineWidth:     0.1,
    didDrawPage: (info) => {
      // Repeat business name on subsequent pages
      if (info.pageNumber > 1) {
        doc.setFontSize(8)
        doc.setFont('helvetica', 'bold')
        doc.setTextColor(100, 116, 139)
        doc.text(`${title} (cont'd)`, margin, 10)
        if (businessName) doc.text(businessName, W - margin, 10, { align: 'right' })
        doc.setTextColor(0, 0, 0)
      }
    },
  })

  // ── Summary block ─────────────────────────────────────────────────────────
  if (summary.length > 0) {
    let sy   = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8
    const bW = 90
    const bX = W - margin - bW

    // Summary box background
    const hasTotalSep = summary.length > 1
    const boxH = summary.length * 7 + 11 + (hasTotalSep ? 3 : 0)
    doc.setFillColor(248, 250, 252)
    doc.setDrawColor(226, 232, 240)
    doc.roundedRect(bX, sy - 4, bW, boxH, 2, 2, 'FD')

    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(79, 70, 229)
    doc.text('SUMMARY', bX + 4, sy + 1)
    sy += 10  // extra spacing so header separator line clears first-row text
    doc.setDrawColor(226, 232, 240)
    doc.setLineWidth(0.3)
    doc.line(bX + 4, sy - 5, bX + bW - 4, sy - 5)

    for (let idx = 0; idx < summary.length; idx++) {
      const row = summary[idx]
      if (!row) continue
      const { label, value } = row
      // Draw a separator line before the last row (grand total)
      if (hasTotalSep && idx === summary.length - 1) {
        doc.setDrawColor(203, 213, 225)
        doc.setLineWidth(0.25)
        doc.line(bX + 4, sy - 3, bX + bW - 4, sy - 3)
        sy += 3
      }
      doc.setFontSize(8.5)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(100, 116, 139)
      doc.text(label, bX + 4, sy)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(15, 23, 42)
      doc.text(value, bX + bW - 4, sy, { align: 'right' })
      sy += 7
    }
  }

  // ── Page numbers & footer ──────────────────────────────────────────────────
  const n = doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    doc.setPage(i)
    // Footer rule
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, pageH - 10, W - margin, pageH - 10)
    doc.setFontSize(7)
    doc.setTextColor(148, 163, 184)
    doc.text(`${businessName || 'TradeBook'} · ${title}`, margin, pageH - 6)
    doc.text(`Page ${i} of ${n}  ·  Generated by TradeBook`, W - margin, pageH - 6, { align: 'right' })
  }

  doc.save(`${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.pdf`)
}

// ── Thermal Receipt PDF (80 mm roll paper) ────────────────────────────────────
/**
 * Replaces the DOM print path for thermal receipts.  Output goes through the
 * same pdfDataUriToImages → buildPrintHtml → print-pages pipeline as A4/A5,
 * which avoids the gray-chrome bug and the CSS @page thermal-page limitation
 * in Electron that caused content to appear as a narrow left-side strip.
 */
export interface ThermalReceiptData {
  businessName:    string
  businessAddress?: string
  businessPhone?:  string
  businessTaxId?:  string
  udyamNumber?:    string
  /** Printed as the document title, e.g. 'TAX INVOICE' or 'POS RECEIPT' */
  receiptTitle:    string
  invoiceNo?:      string
  invoiceDate:     string
  customerName?:   string
  paymentMethod?:  string
  items: Array<{
    name:      string
    qty:       number
    unit?:     string
    unitPrice: number  // paisa
    lineTotal: number  // paisa
  }>
  discountAmount:  number   // paisa
  taxAmount:       number   // paisa (combined GST)
  grandTotal:      number   // paisa
  amountPaid?:     number   // paisa
  balance?:        number   // paisa
  cashReceived?:   number   // paisa (POS only)
  change?:         number   // paisa (POS only)
  currencySymbol:  string
  terms?:          string
  footer?:         string
  /** When true, tax prints as IGST instead of CGST + SGST */
  interState?:     boolean
}

export function generateThermalPdf(data: ThermalReceiptData, output: PdfOutputMode = 'save'): string | void {
  const W  = 80          // roll paper width mm
  const ML = 3           // left/right margin
  const CW = W - ML * 2 // content width = 74 mm

  // Estimate page height — generous so content never spills to a second page.
  let ph = 30  // header
  if (data.businessAddress) ph += 4
  if (data.businessPhone)   ph += 4
  if (data.businessTaxId)   ph += 4
  if (data.udyamNumber)     ph += 4
  ph += 14                            // dividers + title
  ph += 5 * 4                         // meta rows
  ph += 8 + data.items.length * 6     // table header + rows
  ph += 8 * 5                         // up to 5 totals rows
  if (data.terms) ph += 10
  ph += 14                            // footer + bottom padding
  ph = Math.max(ph, 100)

  const doc = new jsPDF({ unit: 'mm', format: [W, ph], orientation: 'portrait' })
  let y = 4

  const fmtAmt = (p: number) =>
    `${data.currencySymbol}${(Math.abs(p) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const setStyle = (size: number, bold?: boolean) => {
    doc.setFontSize(size)
    doc.setFont('courier', bold ? 'bold' : 'normal')
    doc.setTextColor(0, 0, 0)
  }

  const dashedLine = () => {
    doc.setLineDashPattern([0.8, 0.8], 0)
    doc.setDrawColor(0)
    doc.setLineWidth(0.15)
    doc.line(ML, y, W - ML, y)
    doc.setLineDashPattern([], 0)
    y += 2.5
  }

  const solidLine = () => {
    doc.setDrawColor(0)
    doc.setLineWidth(0.3)
    doc.line(ML, y, W - ML, y)
    y += 2
  }

  // ── Business header ──────────────────────────────────────────────────────────
  setStyle(9, true)
  doc.text(data.businessName, W / 2, y, { align: 'center' })
  y += 4.5
  setStyle(7)
  if (data.businessAddress) {
    const wrapped = doc.splitTextToSize(data.businessAddress, CW)
    wrapped.forEach((l: string) => { doc.text(l, W / 2, y, { align: 'center' }); y += 3.5 })
  }
  if (data.businessPhone)  { doc.text(`Tel: ${data.businessPhone}`,   W / 2, y, { align: 'center' }); y += 3.5 }
  if (data.businessTaxId)  { doc.text(`GSTIN: ${data.businessTaxId}`, W / 2, y, { align: 'center' }); y += 3.5 }
  if (data.udyamNumber)    { doc.text(`Udyam: ${data.udyamNumber}`,   W / 2, y, { align: 'center' }); y += 3.5 }
  y += 1
  dashedLine()

  // ── Document title ───────────────────────────────────────────────────────────
  setStyle(10, true)
  doc.text(data.receiptTitle, W / 2, y, { align: 'center' })
  y += 5.5
  dashedLine()

  // ── Meta rows ────────────────────────────────────────────────────────────────
  const metaRow = (k: string, v: string) => {
    setStyle(7)
    doc.text(k, ML, y)
    doc.text(v, W - ML, y, { align: 'right' })
    y += 4
  }
  if (data.invoiceNo)     metaRow('Invoice #', data.invoiceNo)
  metaRow('Date', data.invoiceDate)
  if (data.customerName)  metaRow('Customer', data.customerName)
  if (data.paymentMethod) metaRow('Payment', data.paymentMethod.replace(/_/g, ' '))
  y += 0.5
  dashedLine()

  // ── Items table ──────────────────────────────────────────────────────────────
  autoTable(doc, {
    startY: y,
    head:   [['Item', 'Qty', 'Rate', 'Total']],
    body:   data.items.map((i) => [
      i.name + (i.unit && i.unit !== 'pcs' ? ` (${i.unit})` : ''),
      String(i.qty),
      fmtAmt(i.unitPrice),
      fmtAmt(i.lineTotal),
    ]),
    styles: {
      font:        'courier',
      fontSize:    7,
      cellPadding: 1,
      overflow:    'linebreak',
      textColor:   [0, 0, 0] as [number, number, number],
      lineColor:   [0, 0, 0] as [number, number, number],
    },
    headStyles: {
      fillColor:  [255, 255, 255] as [number, number, number],
      textColor:  [0, 0, 0] as [number, number, number],
      fontStyle:  'bold',
      lineWidth:  0.2,
    },
    bodyStyles: { fillColor: [255, 255, 255] as [number, number, number] },
    columnStyles: {
      0: { cellWidth: 34, halign: 'left' },
      1: { cellWidth: 10, halign: 'right' },
      2: { cellWidth: 15, halign: 'right' },
      3: { cellWidth: 15, halign: 'right' },
    },
    theme:      'plain',
    tableWidth: CW,
    margin:     { left: ML, right: ML },
    didDrawPage: () => {},
  })

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2
  dashedLine()

  // ── Totals ───────────────────────────────────────────────────────────────────
  const totalRow = (k: string, v: string, bold?: boolean) => {
    setStyle(bold ? 9 : 7.5, bold)
    doc.text(k, ML, y)
    doc.text(v, W - ML, y, { align: 'right' })
    y += bold ? 5 : 4
  }

  if (data.discountAmount > 0) totalRow('Discount', `- ${fmtAmt(data.discountAmount)}`)
  if (data.taxAmount > 0) {
    if (data.interState) {
      totalRow('IGST', fmtAmt(data.taxAmount))
    } else {
      totalRow('CGST', fmtAmt(Math.floor(data.taxAmount / 2)))
      totalRow('SGST', fmtAmt(data.taxAmount - Math.floor(data.taxAmount / 2)))
    }
  }
  solidLine()
  totalRow('GRAND TOTAL', fmtAmt(data.grandTotal), true)
  solidLine()
  if (data.amountPaid !== undefined)              totalRow('Amount Paid',  fmtAmt(data.amountPaid))
  if (data.balance !== undefined && data.balance > 0) totalRow('Balance Due',  fmtAmt(data.balance))
  if (data.cashReceived !== undefined)            totalRow('Cash Received', fmtAmt(data.cashReceived))
  if (data.change !== undefined && data.change > 0)   totalRow('Change',       fmtAmt(data.change))
  y += 1
  dashedLine()

  // ── Footer ───────────────────────────────────────────────────────────────────
  setStyle(7)
  if (data.terms) {
    const tLines = doc.splitTextToSize(data.terms, CW)
    tLines.forEach((l: string) => { doc.text(l, W / 2, y, { align: 'center' }); y += 3.5 })
  }
  doc.text(data.footer ?? 'Thank you for your business!', W / 2, y, { align: 'center' })
  y += 4
  setStyle(6)
  doc.text('Powered by TradeBook', W / 2, y, { align: 'center' })

  return finishPdf(doc, `receipt-${data.invoiceNo ?? 'pos'}.pdf`, output)
}

// ── Quotation PDF ─────────────────────────────────────────────────────────────
export interface QuotationItem {
  productName:     string
  sku:             string
  unit:            string
  quantity:        number
  sellingPrice:    number   // paisa
  discountPercent?: number  // 0-100
  discountAmount:  number   // paisa
  taxRate?:        number   // percent, e.g. 18
  taxAmount:       number   // paisa
  lineTotal:       number   // paisa (after discount + tax)
  serialNumbers?:  string   // comma-separated serial/IMEI numbers
}

export interface QuotationPdfData {
  quotationNo:    string
  quotationDate:  string
  validUntil?:    string | null
  customerName?:  string
  customerCompany?: string
  customerPhone?:   string
  customerAddress?: string
  customerTaxId?:   string
  subtotal:       number
  discountAmount: number
  taxAmount:      number
  total:          number
  notes?:         string | null
  items:          QuotationItem[]
}

export function generateQuotationPdf(quotation: QuotationPdfData, business: BusinessInfo, size: 'a4' | 'a5' = 'a4', output: PdfOutputMode = 'save'): string | void {
  const isA5   = size === 'a5'
  const doc    = new jsPDF('p', 'mm', size)
  const W      = isA5 ? 148 : 210
  const margin = isA5 ? 10 : 14
  const sc     = isA5 ? 0.8 : 1          // font/spacing scale for A5
  const sym    = business.currencySymbol ?? '₹'
  const cW     = W - margin * 2

  const hexToRgb = (h: string): [number, number, number] => {
    const v = h.replace('#', '')
    return [parseInt(v.slice(0,2),16), parseInt(v.slice(2,4),16), parseInt(v.slice(4,6),16)]
  }
  const tpl         = business.invoiceTemplate ?? 'classic'
  const accentHex   = business.invoiceAccentColor ?? '#8B7355'
  const BROWN: [number, number, number] = tpl === 'modern' ? [30, 58, 138] : tpl === 'minimal' ? [55, 65, 81] : hexToRgb(accentHex)
  const BEIGE: [number, number, number] = tpl === 'modern' ? [219, 234, 254] : tpl === 'minimal' ? [249, 250, 251] : [232, 213, 183]
  const CREAM: [number, number, number] = tpl === 'modern' ? [239, 246, 255] : tpl === 'minimal' ? [255, 255, 255] : [245, 240, 232]
  const BLACK: [number, number, number] = [0, 0, 0]
  const DARK:  [number, number, number] = [34, 34, 34]
  const MUTED: [number, number, number] = [85, 85, 85]

  doc.setDrawColor(...BROWN)
  doc.setLineWidth(0.3)

  let y = margin

  // Header — logo top-left, UPI QR top-right (same size, aligned), text centered
  const logoSz = isA5 ? 16 : 22
  if (business.logo) {
    try { doc.addImage(business.logo, 'auto' as 'PNG', margin, y + 2, logoSz, logoSz) }
    catch { /* skip */ }
  }
  let qrBottom = y
  if (business.upiId) {
    const qrImg = makeUpiQrDataUrl(business.upiId, business.name || '', quotation.total, `Quotation ${quotation.quotationNo}`)
    if (qrImg) {
      const qrX = W - margin - logoSz
      doc.addImage(qrImg, 'PNG', qrX, y + 2, logoSz, logoSz)
      doc.setFontSize(6.5 * sc); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
      doc.text('Scan to Pay (UPI)', qrX + logoSz / 2, y + 2 + logoSz + 3 * sc, { align: 'center' })
      qrBottom = y + 2 + logoSz + 4.5 * sc
    }
  }
  doc.setFontSize(16 * sc); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text(business.name || 'My Business', W / 2, y + 6 * sc, { align: 'center' })
  doc.setFontSize(8 * sc); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  let hY = y + 10 * sc
  if (business.address) { doc.text(`Address: ${business.address}`, W / 2, hY, { align: 'center' }); hY += 4 * sc }
  if (business.phone)   { doc.text(`Contact: ${business.phone}`,   W / 2, hY, { align: 'center' }); hY += 4 * sc }
  if (business.email)   { doc.text(`Email: ${business.email}`,     W / 2, hY, { align: 'center' }); hY += 4 * sc }
  if (business.taxId)   { doc.text(`GSTIN: ${business.taxId}`,     W / 2, hY, { align: 'center' }); hY += 4 * sc }
  y = Math.max(hY + 2, business.logo ? margin + logoSz + 4 : hY + 2, qrBottom)
  doc.setDrawColor(...BROWN); doc.setLineWidth(0.6)
  doc.line(margin, y, W - margin, y); doc.setLineWidth(0.3)
  y += 0.6

  // Page-break guard
  const pageH = isA5 ? 210 : 297
  const ensureSpace = (h: number): void => {
    if (y + h > pageH - margin) { doc.addPage(); y = margin }
  }

  // Title strip
  const titleH = 7.5 * sc
  doc.setFillColor(...CREAM); doc.rect(margin, y, cW, titleH, 'F')
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, titleH, 'S')
  doc.setFontSize(11 * sc); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text('QUOTATION', W / 2, y + titleH * 0.67, { align: 'center' })
  y += titleH

  // Meta grid — quotation meta (left) | full buyer details (right)
  const midX  = margin + cW / 2
  const rowH  = 5.2 * sc
  const labelW = isA5 ? 21 : 26

  const leftRows: [string, string][] = [
    ['Quotation No.:',  quotation.quotationNo],
    ['Quotation Date:', quotation.quotationDate],
    ...(quotation.validUntil ? [['Valid Until:', quotation.validUntil] as [string, string]] : []),
  ]
  const rightRows: [string, string][] = [
    ['Name:', quotation.customerName || 'Walk-in Customer'],
    ...(quotation.customerCompany ? [['Company:', quotation.customerCompany] as [string, string]] : []),
    ...(quotation.customerPhone   ? [['Mobile:',  quotation.customerPhone]   as [string, string]] : []),
    ...(quotation.customerAddress ? [['Address:', quotation.customerAddress] as [string, string]] : []),
    ...(quotation.customerTaxId   ? [['GSTIN:',   quotation.customerTaxId]   as [string, string]] : []),
  ]

  doc.setFontSize(7.5 * sc)
  const rightValW = W - margin - midX - labelW - 4
  const rightWrapped: [string, string[]][] = rightRows.map(([l, v]) => [l, doc.splitTextToSize(v, rightValW) as string[]])
  const wrapLineH = rowH * 0.72
  const rightColH = rightWrapped.reduce((h, [, lines]) => h + rowH + Math.max(0, lines.length - 1) * wrapLineH, 0)
  const metaH = Math.max(leftRows.length * rowH, rightColH + rowH) + rowH * 0.6

  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, metaH, 'S')
  doc.line(midX, y, midX, y + metaH)

  let lY = y + rowH * 0.9
  for (const [label, value] of leftRows) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text(label, margin + 2, lY)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    doc.text(value, margin + 2 + labelW + 6, lY)
    lY += rowH
  }

  let rY = y + rowH * 0.7
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...BROWN)
  doc.text('Buyer Details', midX + 2, rY)
  rY += rowH
  for (const [label, lines] of rightWrapped) {
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(label, midX + 2, rY)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(lines, midX + 2 + labelW, rY)
    rY += rowH + Math.max(0, lines.length - 1) * wrapLineH
  }
  y += metaH

  // Items table — header and body cells share the same per-column alignment
  const qColAligns: ('left' | 'center' | 'right')[] =
    ['center', 'left', 'center', 'center', 'right', 'right', 'right', 'right']

  autoTable(doc, {
    startY: y,
    head: [['#', 'Description', 'Qty', 'Unit', 'Rate/Unit', 'Disc%', 'Tax%', 'Total']],
    body: quotation.items.map((item, i) => {
      const serials  = item.serialNumbers
        ? item.serialNumbers.split(',').map((s) => s.trim()).filter(Boolean).join('\n')
        : ''
      const nameCell = serials ? `${item.productName}\n${serials}` : item.productName
      const discCell = item.discountPercent && item.discountPercent > 0
        ? `${item.discountPercent}%`
        : (item.discountAmount > 0 ? fmt(item.discountAmount, sym) : '—')
      return [
        String(i + 1),
        nameCell,
        String(item.quantity),
        item.unit,
        fmt(item.sellingPrice, sym),
        discCell,
        item.taxRate && item.taxRate > 0 ? `${item.taxRate}%` : '—',
        fmt(item.lineTotal, sym),
      ]
    }),
    styles:     { fontSize: 8 * sc, cellPadding: 2 * sc, textColor: [34, 34, 34] },
    headStyles: { fillColor: BEIGE, textColor: BLACK, fontStyle: 'bold', fontSize: 7.5 * sc, valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 8 * sc },
      2: { cellWidth: 12 * sc },
      3: { cellWidth: 14 * sc },
      4: { cellWidth: 24 * sc },
      5: { cellWidth: 16 * sc },
      6: { cellWidth: 14 * sc },
      7: { cellWidth: 26 * sc, fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      data.cell.styles.halign = qColAligns[data.column.index] ?? 'left'
    },
    margin: { left: margin, right: margin },
    tableLineColor: BROWN,
    tableLineWidth: 0.2,
  })

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

  // Totals — Subtotal → Tax → Discount → Total
  const totals: [string, string][] = [
    ['Subtotal', fmt(quotation.subtotal, sym)],
    ...(quotation.taxAmount > 0 ? [['Tax', fmt(quotation.taxAmount, sym)] as [string, string]] : []),
    ...(quotation.discountAmount > 0 ? [['Discount', `- ${fmt(quotation.discountAmount, sym)}`] as [string, string]] : []),
    ['Total', fmt(quotation.total, sym)],
  ]
  const totRowH = 6 * sc
  const totW = 80 * sc
  const totX = W - margin - totW
  const totH = totals.length * totRowH + 4 * sc

  // Bank details of the firm (left, beside totals) — so the buyer can pay
  const bankRows: [string, string][] = [
    ...(business.bankAccountNumber ? [['Bank A/C No.:', business.bankAccountNumber] as [string, string]] : []),
    ...(business.bankName          ? [['Bank Name:',    business.bankName]          as [string, string]] : []),
    ...(business.bankBranch        ? [['Branch Name:',  business.bankBranch]        as [string, string]] : []),
    ...(business.bankIfscCode      ? [['IFSC Code:',    business.bankIfscCode]      as [string, string]] : []),
    ...(business.upiId             ? [['UPI ID:',       business.upiId]             as [string, string]] : []),
  ]
  const bankW = cW - totW - 4
  const bankRowH = 4.5 * sc
  const bankH = bankRows.length > 0 ? bankRows.length * bankRowH + 9 * sc : 0
  ensureSpace(Math.max(totH, bankH))

  if (bankRows.length > 0) {
    doc.setDrawColor(...BROWN); doc.rect(margin, y, bankW, Math.max(bankH, totH), 'S')
    doc.setFontSize(8 * sc); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text('Bank Details for Payment', margin + 3, y + 5 * sc)
    let bY = y + 10 * sc
    doc.setFontSize(7.5 * sc)
    for (const [label, value] of bankRows) {
      doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
      doc.text(label, margin + 3, bY)
      doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
      doc.text(value, margin + 3 + 24 * sc, bY)
      bY += bankRowH
    }
  }

  doc.setDrawColor(...BROWN); doc.rect(totX, y, totW, Math.max(totH, bankRows.length > 0 ? bankH : 0), 'S')
  let ty = y + 5 * sc
  for (const [label, value] of totals) {
    doc.setFontSize(8 * sc)
    const isTotal = label === 'Total'
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal'); doc.setTextColor(...(isTotal ? BLACK : MUTED))
    doc.text(label, totX + 3, ty)
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal'); doc.setTextColor(...DARK)
    doc.text(value, W - margin - 3, ty, { align: 'right' })
    ty += totRowH
  }
  y += Math.max(totH, bankRows.length > 0 ? bankH : 0) + 4

  // Valid until note
  if (quotation.validUntil) {
    doc.setFontSize(8 * sc); doc.setFont('helvetica', 'italic'); doc.setTextColor(...MUTED)
    doc.text(`This quotation is valid until ${quotation.validUntil}.`, margin, y)
    y += 5 * sc
  }

  // Terms & Conditions (business default terms + quotation-specific notes)
  const qTermsText = [business.invoiceTerms, quotation.notes].filter(Boolean).join('  ·  ')
  if (qTermsText) {
    const qLineH = 4 * sc
    const qLines = doc.splitTextToSize(qTermsText, cW) as string[]
    ensureSpace(qLines.length * qLineH + 8 * sc)
    doc.setFontSize(8 * sc); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text('Terms & Conditions:', margin, y); y += qLineH
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    doc.text(qLines, margin, y); y += qLines.length * qLineH + 2
  }

  // Signature
  ensureSpace(18 * sc)
  doc.setDrawColor(...BROWN); doc.line(W - margin - 60 * sc, y + 10 * sc, W - margin, y + 10 * sc)
  doc.setFontSize(7 * sc); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Authorised Signatory', W - margin - 60 * sc, y + 14 * sc)

  return finishPdf(doc, `${quotation.quotationNo}.pdf`, output)
}


// ── Delivery Challan PDF ──────────────────────────────────────────────────────
export interface ChallanItem {
  productName: string
  sku:         string
  unit:        string
  quantity:    number
}

export interface ChallanPdfData {
  challanNo:       string
  challanDate:     string
  vehicleNo?:      string | null
  driverName?:     string | null
  deliveryAddress?: string | null
  invoiceNo?:      string
  notes?:          string | null
}

export function generateChallanPdf(challan: ChallanPdfData, items: ChallanItem[], business: BusinessInfo, output: PdfOutputMode = 'save'): string | void {
  const doc    = new jsPDF('p', 'mm', 'a4')
  const W      = 210
  const margin = 14
  const cW     = W - margin * 2
  const midX   = margin + cW / 2

  const BROWN: [number, number, number] = [139, 115, 85]
  const BEIGE: [number, number, number] = [232, 213, 183]
  const CREAM: [number, number, number] = [245, 240, 232]
  const BLACK: [number, number, number] = [0, 0, 0]
  const DARK:  [number, number, number] = [34, 34, 34]
  const MUTED: [number, number, number] = [85, 85, 85]

  doc.setDrawColor(...BROWN); doc.setLineWidth(0.3)
  let y = margin

  // Header
  doc.setFontSize(16); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text(business.name || 'My Business', W / 2, y + 6, { align: 'center' })
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  let hY = y + 10
  if (business.address) { doc.text(`Address: ${business.address}`, W / 2, hY, { align: 'center' }); hY += 4 }
  if (business.phone)   { doc.text(`Phone: ${business.phone}`,     W / 2, hY, { align: 'center' }); hY += 4 }
  y = hY + 2
  doc.setDrawColor(...BROWN); doc.setLineWidth(0.6)
  doc.line(margin, y, W - margin, y); doc.setLineWidth(0.3); y += 0.6

  // Title
  doc.setFillColor(...CREAM); doc.rect(margin, y, cW, 7.5, 'F')
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, 7.5, 'S')
  doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text('DELIVERY CHALLAN', W / 2, y + 5, { align: 'center' })
  y += 7.5

  // Meta
  const metaH = 28
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, metaH, 'S')
  doc.line(midX, y, midX, y + metaH)
  const leftMeta: [string, string][] = [
    ['Challan No.:', challan.challanNo],
    ['Challan Date:', challan.challanDate],
    ...(challan.invoiceNo ? [['Invoice No.:', challan.invoiceNo] as [string, string]] : []),
  ]
  const rightMeta: [string, string][] = [
    ...(challan.vehicleNo   ? [['Vehicle No.:', challan.vehicleNo]   as [string, string]] : []),
    ...(challan.driverName  ? [['Driver Name:', challan.driverName]  as [string, string]] : []),
    ...(challan.deliveryAddress ? [['Delivery To:', challan.deliveryAddress] as [string, string]] : []),
  ]
  doc.setFontSize(7.5)
  let my = y + 5
  for (const [label, value] of leftMeta) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED); doc.text(label, margin + 2, my)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK); doc.text(value, margin + 28, my)
    my += 5
  }
  my = y + 5
  for (const [label, value] of rightMeta) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED); doc.text(label, midX + 2, my)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    const wrapped = doc.splitTextToSize(value, cW / 2 - 30)
    doc.text(wrapped[0] ?? '', midX + 26, my)
    my += 5
  }
  y += metaH

  // Items table (no prices — delivery only)
  // Header and body cells share the same per-column alignment
  const chColAligns: ('left' | 'center' | 'right')[] = ['center', 'left', 'left', 'center', 'right']
  autoTable(doc, {
    startY: y,
    head: [['S.No.', 'Product Description', 'SKU', 'Unit', 'Quantity']],
    body: items.map((item, i) => [
      String(i + 1),
      item.productName,
      item.sku,
      item.unit,
      String(item.quantity),
    ]),
    styles:     { fontSize: 9, cellPadding: 3, textColor: [34, 34, 34] },
    headStyles: { fillColor: BEIGE, textColor: BLACK, fontStyle: 'bold', fontSize: 8, valign: 'middle' },
    columnStyles: {
      0: { cellWidth: 12 },
      2: { cellWidth: 30 },
      3: { cellWidth: 20 },
      4: { cellWidth: 24 },
    },
    didParseCell: (data) => {
      data.cell.styles.halign = chColAligns[data.column.index] ?? 'left'
    },
    margin: { left: margin, right: margin },
    tableLineColor: BROWN,
    tableLineWidth: 0.2,
  })

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8

  // Notes
  if (challan.notes) {
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text('Notes:', margin, y); y += 4
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    const lines = doc.splitTextToSize(challan.notes, cW)
    doc.text(lines, margin, y); y += lines.length * 4 + 4
  }

  // Signature block
  const sigH = 28
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, sigH, 'S'); doc.line(midX, y, midX, y + sigH)
  doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text('Sender\'s Signature', margin + 2, y + 5)
  doc.text('Receiver\'s Signature', midX + 2, y + 5)
  doc.setDrawColor(...BROWN); doc.setLineWidth(0.3)
  doc.line(margin + 2, y + sigH - 6, midX - 2, y + sigH - 6)
  doc.line(midX + 2, y + sigH - 6, W - margin - 2, y + sigH - 6)
  doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Name & Stamp', margin + 2, y + sigH - 2)
  doc.text('Received in good condition · Name & Stamp', midX + 2, y + sigH - 2)

  return finishPdf(doc, `${challan.challanNo}.pdf`, output)
}
