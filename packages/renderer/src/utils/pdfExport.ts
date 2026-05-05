import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

type PdfOutputMode = 'save' | 'datauristring'

// ── Helpers ───────────────────────────────────────────────────────────────────
function fmt(paisa: number, symbol: string): string {
  return `${symbol} ${(Math.abs(paisa) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// ── Amount in words (Indian number system) ────────────────────────────────────
const _pOnes = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen']
const _pTens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']
function _nw(n: number): string {
  if (n === 0) return ''
  if (n < 20) return _pOnes[n] ?? ''
  if (n < 100) return (_pTens[Math.floor(n / 10)] ?? '') + (n % 10 ? ' ' + (_pOnes[n % 10] ?? '') : '')
  if (n < 1000) return (_pOnes[Math.floor(n / 100)] ?? '') + ' Hundred' + (n % 100 ? ' ' + _nw(n % 100) : '')
  if (n < 100000) return _nw(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 ? ' ' + _nw(n % 1000) : '')
  if (n < 10000000) return _nw(Math.floor(n / 100000)) + ' Lakh' + (n % 100000 ? ' ' + _nw(n % 100000) : '')
  return _nw(Math.floor(n / 10000000)) + ' Crore' + (n % 10000000 ? ' ' + _nw(n % 10000000) : '')
}
function pdfAmountInWords(paisa: number): string {
  if (paisa === 0) return 'Zero Rupees Only'
  const rs = Math.floor(paisa / 100)
  const ps = paisa % 100
  let w = _nw(rs) + ' Rupees'
  if (ps > 0) w += ' and ' + _nw(ps) + ' Paise'
  return w + ' Only'
}

// ── Invoice PDF ───────────────────────────────────────────────────────────────
export interface InvoiceLineItem {
  productName: string
  sku:         string
  unit:        string
  quantity:    number
  unitPrice:   number  // paisa
  discountAmount: number  // paisa
  taxAmount:   number  // paisa
  lineTotal:   number  // paisa — net after discount, before tax
  hsnCode?:    string
}

export interface InvoicePdfData {
  type:            'sale' | 'purchase'
  invoiceNo:       string
  invoiceDate:     string
  dueDate?:        string
  partyName?:      string
  partyAddress?:   string
  partyPhone?:     string
  partyTaxId?:     string
  paymentMethod?:  string
  subtotal:        number
  discountAmount:  number
  taxAmount:       number
  total:           number
  amountPaid:      number
  status:          string
  notes?:          string
  items:           InvoiceLineItem[]
  // Multi-currency: if currency is not INR, total is shown in that currency too
  currency?:       string   // 'INR' | 'USD' | ...
  exchangeRate?:   number   // 1 foreign unit = exchangeRate INR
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
  logo?:              string  // base64 data URL
  bankName?:          string
  bankAccountNumber?: string
  bankIfscCode?:      string
  bankBranch?:        string
  // Template customisation
  invoiceTemplate?:   'classic' | 'modern' | 'minimal'  // default: classic
  invoiceAccentColor?: string  // hex e.g. '#8B7355'
  invoiceFont?:       'helvetica' | 'courier' | 'times'  // default: helvetica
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

  // ── Template palette (based on template + accentColor setting) ──────────────
  const tpl         = business.invoiceTemplate ?? 'classic'
  const accentHex   = business.invoiceAccentColor ?? '#8B7355'
  const hexToRgb    = (h: string): [number, number, number] => {
    const v = h.replace('#', '')
    return [parseInt(v.slice(0,2),16), parseInt(v.slice(2,4),16), parseInt(v.slice(4,6),16)]
  }
  const accent      = hexToRgb(accentHex)
  // Modern: blue tones; Minimal: gray tones; Classic: warm tones
  const BROWN: [number, number, number] = tpl === 'modern' ? [30, 58, 138] : tpl === 'minimal' ? [55, 65, 81] : accent
  const BEIGE: [number, number, number] = tpl === 'modern' ? [219, 234, 254] : tpl === 'minimal' ? [249, 250, 251] : [232, 213, 183]
  const CREAM: [number, number, number] = tpl === 'modern' ? [239, 246, 255] : tpl === 'minimal' ? [255, 255, 255] : [245, 240, 232]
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
  const logoSz      = isA5 ? 16 : 22
  const headerPadT  = isA5 ? 2 : 3

  if (business.logo) {
    try { doc.addImage(business.logo, 'auto' as 'PNG', margin, y + headerPadT, logoSz, logoSz) }
    catch { /* unsupported format — skip */ }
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
  if (!business.logo) {
    // No logo — GSTIN/Udyam go in the centred text block
    if (business.taxId)       { hdrY += smallFs * 0.44; doc.text(`GSTIN: ${business.taxId}`, W / 2, hdrY, { align: 'center' }) }
    if (business.udyamNumber) { hdrY += smallFs * 0.44; doc.text(`Udyam: ${business.udyamNumber}`, W / 2, hdrY, { align: 'center' }) }
  } else {
    // Print GSTIN/Udyam in small text under the logo image (left column), left-aligned at margin
    const subFs = smallFs * 0.82
    const lineH = subFs * 0.5   // ~4mm per line — generous spacing so text is clearly visible
    let logoSubY = y + headerPadT + logoSz + lineH
    doc.setFontSize(subFs)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...MUTED)
    if (business.taxId) {
      doc.text(`GSTIN: ${business.taxId}`, margin, logoSubY)
      logoSubY += lineH
    }
    if (business.udyamNumber) {
      doc.text(`Udyam: ${business.udyamNumber}`, margin, logoSubY)
      logoSubY += lineH
    }
    doc.setFontSize(smallFs)
    doc.setTextColor(...DARK)
    logoColBottom = logoSubY + 2   // bottom of logo column including sub-text
  }

  // Ensure header box is tall enough to contain both the text column AND the logo column
  y = Math.max(hdrY + 4, logoColBottom)

  // Separator under header
  doc.setDrawColor(...BROWN)
  doc.setLineWidth(0.6)
  doc.line(margin, y, W - margin, y)
  doc.setLineWidth(0.3)
  y += 0.6

  // ─── "Tax Invoice" Title Strip ─────────────────────────────────────────────
  const titleH = isA5 ? 6 : 7.5
  doc.setFillColor(...CREAM)
  doc.rect(margin, y, cW, titleH, 'F')
  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, titleH, 'S')
  doc.setFontSize(titleFs)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BLACK)
  doc.text('TAX INVOICE', W / 2, y + titleH * 0.67, { align: 'center' })
  y += titleH

  // ─── Invoice Meta / Bill To 2-col grid ────────────────────────────────────
  const metaLabelW = isA5 ? 22 : 28
  const rowH = isA5 ? 4.5 : 5.2

  const leftRows: [string, string][] = [
    ['Invoice No:',   invoice.invoiceNo],
    ['Invoice Date:', invoice.invoiceDate],
    ...(invoice.dueDate        ? [['Due Date:',  invoice.dueDate]                            as [string, string]] : []),
    ...(invoice.paymentMethod  ? [['Payment:',   invoice.paymentMethod.replace(/_/g, ' ')]   as [string, string]] : []),
    ['Status:',       invoice.status.toUpperCase()],
  ]
  const rightRows: [string, string][] = invoice.partyName ? [
    ['Name:',    invoice.partyName],
    ...(invoice.partyAddress ? [['Address:', invoice.partyAddress] as [string, string]] : []),
    ...(invoice.partyPhone   ? [['Phone:',   invoice.partyPhone]   as [string, string]] : []),
    ...(invoice.partyTaxId   ? [['GSTIN:',   invoice.partyTaxId]   as [string, string]] : []),
  ] : []

  const metaGridH = (Math.max(leftRows.length, rightRows.length + 1) + 0.6) * rowH
  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, metaGridH, 'S')
  doc.line(midX, y, midX, y + metaGridH)

  doc.setFontSize(metaFs)
  let leftY = y + rowH * 0.9
  for (const [label, value] of leftRows) {
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(label, margin + 2, leftY)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(doc.splitTextToSize(value, midX - margin - metaLabelW - 4), margin + 2 + metaLabelW, leftY)
    leftY += rowH
  }

  let rightY = y + rowH * 0.7
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...BROWN)
  doc.text('Bill To', midX + 2, rightY)
  rightY += rowH
  for (const [label, value] of rightRows) {
    doc.setFontSize(metaFs)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
    doc.text(label, midX + 2, rightY)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
    doc.text(doc.splitTextToSize(value, W - margin - metaLabelW - midX - 4), midX + 2 + metaLabelW, rightY)
    rightY += rowH
  }
  y += metaGridH

  // ─── Items Table ───────────────────────────────────────────────────────────
  // Columns: S.No | Description | HSN | Qty | Rate | Amount | Discount | Taxable Value
  // No SKU shown. Unit shown after quantity number.
  const cw = isA5
    ? { sno: 5, hsn: 13, qty: 12, rate: 15, amt: 15, disc: 13, tax: 15 }
    : { sno: 7, hsn: 18, qty: 16, rate: 22, amt: 22, disc: 18, tax: 22 }

  autoTable(doc, {
    startY: y,
    head: [['#', 'Product Description', 'HSN', 'Qty', 'Rate', 'Amount', 'Discount', 'Taxable Value']],
    body: invoice.items.map((item, i) => {
      const grossAmt   = item.lineTotal + item.discountAmount
      const qtyStr     = (item.quantity % 1 === 0 ? String(item.quantity) : item.quantity.toFixed(2))
                         + (item.unit ? ' ' + item.unit : '')
      return [
        String(i + 1),
        item.productName,
        item.hsnCode ?? '',
        qtyStr,
        fmt(item.unitPrice, sym),
        fmt(grossAmt, sym),
        item.discountAmount > 0 ? fmt(item.discountAmount, sym) : '—',
        fmt(item.lineTotal, sym),
      ]
    }),
    headStyles: {
      fillColor:  BEIGE,
      textColor:  BLACK,
      fontStyle:  'bold',
      fontSize:   headFs,
      halign:     'center',
    },
    bodyStyles:         { fontSize: bodyFs, textColor: DARK },
    alternateRowStyles: { fillColor: CREAM },
    columnStyles: {
      0: { cellWidth: cw.sno,  halign: 'center' },
      2: { cellWidth: cw.hsn,  halign: 'center' },
      3: { cellWidth: cw.qty,  halign: 'center' },
      4: { cellWidth: cw.rate, halign: 'right'  },
      5: { cellWidth: cw.amt,  halign: 'right'  },
      6: { cellWidth: cw.disc, halign: 'right'  },
      7: { cellWidth: cw.tax,  halign: 'right'  },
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
  const cgst = Math.floor(invoice.taxAmount / 2)
  const sgst = invoice.taxAmount - cgst

  // Multi-currency: show foreign currency equivalent if applicable
  const foreignCurrency = invoice.currency && invoice.currency !== 'INR' ? invoice.currency : null
  const fxRate = invoice.exchangeRate && invoice.exchangeRate > 0 ? invoice.exchangeRate : 1
  const fmtForeign = (paisa: number): string => {
    const foreignAmt = paisa / 100 / fxRate
    return `${foreignCurrency} ${foreignAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  const taxRows: [string, string, boolean][] = [
    ['Total Amount before Tax', fmt(taxableSubtotal, sym), false],
    ['Add: CGST', fmt(cgst, sym), false],
    ['Add: SGST', fmt(sgst, sym), false],
    ['Grand Total', fmt(invoice.total, sym), true],
    ...(foreignCurrency ? [
      [`Grand Total (${foreignCurrency} @ ${fxRate})`, fmtForeign(invoice.total), false] as [string, string, boolean],
    ] : []),
  ]

  const sRowH  = isA5 ? 4.5 : 5.2
  const sumH   = (taxRows.length + 0.6) * sRowH + (isA5 ? 2 : 3)

  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, sumH, 'S')
  doc.line(midX, y, midX, y + sumH)

  // Left — amount in words + paid/balance
  let wY = y + (isA5 ? 4 : 5)
  doc.setFontSize(isA5 ? 6.5 : 7.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Total Invoice Amount in Words:', margin + 2, wY)
  wY += isA5 ? 3.5 : 4
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...DARK)
  doc.text(doc.splitTextToSize(pdfAmountInWords(invoice.total), midX - margin - 4), margin + 2, wY)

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

  // ─── Bank Details + Signatory ──────────────────────────────────────────────
  const bankRows: [string, string][] = [
    ...(business.bankAccountNumber ? [['Bank A/C No.:', business.bankAccountNumber] as [string, string]] : []),
    ...(business.bankName          ? [['Bank Name:',    business.bankName]           as [string, string]] : []),
    ...(business.bankBranch        ? [['Branch Name:',  business.bankBranch]         as [string, string]] : []),
    ...(business.bankIfscCode      ? [['IFSC Code:',    business.bankIfscCode]       as [string, string]] : []),
  ]

  const bRowH  = isA5 ? 4 : 5
  const bankH  = Math.max((bankRows.length + 1.5) * bRowH + (isA5 ? 5 : 7), isA5 ? 20 : 26)

  doc.setDrawColor(...BROWN)
  doc.rect(margin, y, cW, bankH, 'S')
  doc.line(midX, y, midX, y + bankH)

  // Bank col
  doc.setFontSize(isA5 ? 7 : 8.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text('Bank Details', margin + 2, y + (isA5 ? 4 : 5))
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

  // Signatory col
  doc.setFontSize(isA5 ? 7 : 8.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text(`For ${business.name || 'Company'}`, midX + 2, y + (isA5 ? 4 : 5))
  doc.setFontSize(isA5 ? 6.5 : 8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Certified that the particulars given above', midX + 2, y + (isA5 ? 9 : 11))
  doc.text('are true and correct', midX + 2, y + (isA5 ? 13 : 16))

  // Signature line
  const sigY = y + bankH - (isA5 ? 5 : 7)
  doc.setDrawColor(...BROWN); doc.setLineWidth(0.3)
  doc.line(midX + 2, sigY, W - margin - 2, sigY)
  doc.setFontSize(isA5 ? 6.5 : 8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Authorised Signatory', midX + 2, sigY + (isA5 ? 3 : 4))

  y += bankH

  // ─── Terms & Conditions ────────────────────────────────────────────────────
  const termsText = [business.invoiceTerms, invoice.notes].filter(Boolean).join('  ·  ')
  if (termsText) {
    const termsH = isA5 ? 8 : 10
    doc.setDrawColor(...BROWN)
    doc.rect(margin, y, cW, termsH, 'S')
    doc.setFontSize(isA5 ? 6.5 : 7.5)
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    const termsLabelTxt = 'Terms & Conditions: '
    doc.text(termsLabelTxt, margin + 2, y + termsH * 0.58)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    const termsLabelW = doc.getTextWidth(termsLabelTxt)
    const termsLines  = doc.splitTextToSize(termsText, cW - termsLabelW - 4)
    doc.text(termsLines, margin + 5 + termsLabelW, y + termsH * 0.58)
  }

  if (output === 'datauristring') return doc.output('datauristring') as string
  doc.save(`${invoice.invoiceNo}.pdf`)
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


// ── Quotation PDF ─────────────────────────────────────────────────────────────
export interface QuotationItem {
  productName:    string
  sku:            string
  unit:           string
  quantity:       number
  sellingPrice:   number   // paisa
  discountAmount: number   // paisa
  taxAmount:      number   // paisa
  lineTotal:      number   // paisa (after discount + tax)
}

export interface QuotationPdfData {
  quotationNo:    string
  quotationDate:  string
  validUntil?:    string | null
  customerName?:  string
  subtotal:       number
  discountAmount: number
  taxAmount:      number
  total:          number
  notes?:         string | null
  items:          QuotationItem[]
}

export function generateQuotationPdf(quotation: QuotationPdfData, business: BusinessInfo, output: PdfOutputMode = 'save'): string | void {
  const doc    = new jsPDF('p', 'mm', 'a4')
  const W      = 210
  const margin = 14
  const sym    = business.currencySymbol ?? '₹'
  const cW     = W - margin * 2

  const BROWN: [number, number, number] = [139, 115, 85]
  const BEIGE: [number, number, number] = [232, 213, 183]
  const CREAM: [number, number, number] = [245, 240, 232]
  const BLACK: [number, number, number] = [0, 0, 0]
  const DARK:  [number, number, number] = [34, 34, 34]
  const MUTED: [number, number, number] = [85, 85, 85]

  doc.setDrawColor(...BROWN)
  doc.setLineWidth(0.3)

  let y = margin

  // Header
  doc.setFontSize(16); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text(business.name || 'My Business', W / 2, y + 6, { align: 'center' })
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  let hY = y + 10
  if (business.address) { doc.text(`Address: ${business.address}`, W / 2, hY, { align: 'center' }); hY += 4 }
  if (business.phone)   { doc.text(`Phone: ${business.phone}`,     W / 2, hY, { align: 'center' }); hY += 4 }
  if (business.email)   { doc.text(`Email: ${business.email}`,     W / 2, hY, { align: 'center' }); hY += 4 }
  y = hY + 2
  doc.setDrawColor(...BROWN); doc.setLineWidth(0.6)
  doc.line(margin, y, W - margin, y); doc.setLineWidth(0.3)
  y += 0.6

  // Title strip
  doc.setFillColor(...CREAM); doc.rect(margin, y, cW, 7.5, 'F')
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, 7.5, 'S')
  doc.setFontSize(11); doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLACK)
  doc.text('QUOTATION', W / 2, y + 5, { align: 'center' })
  y += 7.5

  // Meta grid
  const midX = margin + cW / 2
  const metaH = 24
  doc.setDrawColor(...BROWN); doc.rect(margin, y, cW, metaH, 'S')
  doc.line(midX, y, midX, y + metaH)
  doc.setFontSize(7.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text('Quotation No.:', margin + 2, y + 5)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  doc.text(quotation.quotationNo, margin + 32, y + 5)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text('Quotation Date:', margin + 2, y + 11)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  doc.text(quotation.quotationDate, margin + 32, y + 11)
  if (quotation.validUntil) {
    doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text('Valid Until:', margin + 2, y + 17)
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    doc.text(quotation.validUntil, margin + 32, y + 17)
  }
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
  doc.text('Bill To:', midX + 2, y + 5)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  doc.text(quotation.customerName || 'Walk-in Customer', midX + 2, y + 11)
  y += metaH

  // Items table
  autoTable(doc, {
    startY: y,
    head: [['#', 'Description', 'Qty', 'Unit', 'Unit Price', 'Discount', 'Tax', 'Total']],
    body: quotation.items.map((item, i) => [
      String(i + 1),
      `${item.productName}\n${item.sku}`,
      String(item.quantity),
      item.unit,
      fmt(item.sellingPrice, sym),
      item.discountAmount > 0 ? fmt(item.discountAmount, sym) : '—',
      item.taxAmount > 0 ? fmt(item.taxAmount, sym) : '—',
      fmt(item.lineTotal, sym),
    ]),
    styles:     { fontSize: 8, cellPadding: 2, textColor: [34, 34, 34] },
    headStyles: { fillColor: BEIGE, textColor: BLACK, fontStyle: 'bold', fontSize: 7.5 },
    columnStyles: {
      0: { cellWidth: 8 },
      2: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'right', fontStyle: 'bold' },
    },
    margin: { left: margin, right: margin },
    tableLineColor: BROWN,
    tableLineWidth: 0.2,
  })

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

  // Totals
  const totals: [string, string][] = [
    ['Subtotal', fmt(quotation.subtotal, sym)],
    ...(quotation.discountAmount > 0 ? [['Discount', `- ${fmt(quotation.discountAmount, sym)}`] as [string, string]] : []),
    ...(quotation.taxAmount > 0 ? [['Tax', fmt(quotation.taxAmount, sym)] as [string, string]] : []),
    ['Total', fmt(quotation.total, sym)],
  ]
  const totW = 80
  const totX = W - margin - totW
  doc.setDrawColor(...BROWN); doc.rect(totX, y, totW, totals.length * 6 + 4, 'S')
  let ty = y + 5
  for (const [label, value] of totals) {
    doc.setFontSize(8)
    const isTotal = label === 'Total'
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal'); doc.setTextColor(...(isTotal ? BLACK : MUTED))
    doc.text(label, totX + 3, ty)
    doc.setFont('helvetica', isTotal ? 'bold' : 'normal'); doc.setTextColor(...DARK)
    doc.text(value, W - margin - 3, ty, { align: 'right' })
    ty += 6
  }
  y = ty + 4

  // Valid until note
  if (quotation.validUntil) {
    doc.setFontSize(8); doc.setFont('helvetica', 'italic'); doc.setTextColor(...MUTED)
    doc.text(`This quotation is valid until ${quotation.validUntil}.`, margin, y)
    y += 5
  }

  // Notes
  if (quotation.notes) {
    doc.setFontSize(8); doc.setFont('helvetica', 'bold'); doc.setTextColor(...MUTED)
    doc.text('Notes:', margin, y); y += 4
    doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
    const lines = doc.splitTextToSize(quotation.notes, cW)
    doc.text(lines, margin, y); y += lines.length * 4 + 2
  }

  // Signature
  doc.setDrawColor(...BROWN); doc.line(W - margin - 60, y + 10, W - margin, y + 10)
  doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(...MUTED)
  doc.text('Authorised Signatory', W - margin - 60, y + 14)

  if (output === 'datauristring') return doc.output('datauristring') as string
  doc.save(`${quotation.quotationNo}.pdf`)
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

export function generateChallanPdf(challan: ChallanPdfData, items: ChallanItem[], business: BusinessInfo): void {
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
    headStyles: { fillColor: BEIGE, textColor: BLACK, fontStyle: 'bold', fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 12 },
      3: { halign: 'center', cellWidth: 20 },
      4: { halign: 'right',  cellWidth: 24 },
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

  doc.save(`${challan.challanNo}.pdf`)
}
