# Document Layout & PDF Fixes — 02–03 Jul 2026

> **03 Jul update:** all nine backlog items from the first pass are now implemented,
> plus a system-wide test/infra pass and Reports enhancements. See
> [Phase 2 — 03 Jul 2026](#phase-2--03-jul-2026) below.

Scope: Quotation, Delivery Challan, Tax Invoice (A4/A5 PDF + print), Purchase Order (PDF + print).
Files changed:

- `packages/renderer/src/utils/pdfExport.ts` — all PDF generators
- `packages/renderer/src/pages/quotations/QuotationDetail.tsx`
- `packages/renderer/src/pages/quotations/Quotations.tsx`
- `packages/renderer/src/pages/sales/SaleDetail.tsx`
- `packages/renderer/src/pages/purchases/PurchaseDetail.tsx`

---

## ✅ Done — mapped to the 19 reported issues

### Quotation (PDF)
| # | Issue | Fix |
|---|-------|-----|
| 1 | Buyer details incomplete | Buyer Details panel now shows **Name, Company, Mobile, Address (wrapped), GSTIN**, pulled from the customer master. Panel height grows with content. |
| 2 | No bank details for payment | New **"Bank Details for Payment"** box (A/C no, bank name, branch, IFSC, UPI ID) rendered beside the totals box, from Settings → bank fields. |
| 3 | "Notes" → "Terms & Conditions" | PDF section renamed; it now merges the business default invoice terms + quotation-specific notes. The create/edit form labels were renamed too. |
| 4 | UPI QR position/size | QR now renders **top-right of the header, same size (22 mm) as the logo on the left**, vertically aligned, with "Scan to Pay (UPI)" caption. QR encodes the quotation total. |
| 5 | Header/body misalignment; totals order | Every column now uses **identical alignment for the heading and its data** (`didParseCell` applies one alignment map to head + body). Totals order is now **Subtotal → Tax → Discount → Total**. Also added a **Tax %** column and dates are now formatted (e.g. 02 Jul 2026, not ISO). |

### Delivery Challan (PDF)
| # | Issue | Fix |
|---|-------|-----|
| 6 | Header/body misalignment | Same per-column alignment map for head + body (S.No centered, description left, unit centered, qty right). |

### Tax Invoice (PDF A4/A5 + print)
| # | Issue | Fix |
|---|-------|-----|
| 7 | UPI QR position/size | QR moved from below bank details to **top-right of header, equal to and aligned with the logo**. Sale invoices only (a PO never shows our own payment QR). |
| 8 | Bill To company / PAN | **Company** row added when the customer has one. **PAN shows only when there is no GSTIN** (GSTIN embeds the PAN); applied to PDF and print. |
| 9 | Label renames | `Payment:` → **Payment Mode:**, `Status:` → **Payment Status:** (PDF + print). Bonus: unpaid invoices now print **UNPAID** instead of the confusing "CONFIRMED". |
| 10 | Alignment + serials | Head/body per-column alignment unified. Serial/IMEI numbers now print **one per line** under the product name (PDF + print). |
| 11 | Terms box text bleed | The Terms & Conditions box height is now **computed from the wrapped line count** — 3+ line terms no longer overflow the border. |
| 12 | Header renames | `Rate` → **Rate/Unit**, `Taxable Value` → **Subtotal** (PDF + print). |
| 13 | Amount column included tax | Amount is now strictly **rate × qty**; Subtotal is amount − discount (pre-tax). Grand total math unchanged. |
| 14 | Tax % + Tally-style breakup | New **Tax %** column per line. When line items carry **mixed GST rates**, a rate-wise breakup table (Taxable Value, CGST %/amt, SGST %/amt, Total Tax + totals row) prints below the summary — same as Tally. When the rate is uniform, the summary reads "Add: CGST @ 9 %". (PDF + print.) |
| 15 | PDF ≈ print, A4/A5 fit | Print HTML updated to the same labels, columns, Bill To logic and tax breakup as the PDF. A5 PDF uses scaled fonts/column widths; long invoices now get **page-break guards** so summary/bank/terms blocks never straddle a page edge. |

### Purchase Order (PDF + print)
| # | Issue | Fix |
|---|-------|-----|
| 16 | Wrong heading, PDF ≠ print | PDF title strip now prints **"PURCHASE ORDER"** (was "TAX INVOICE"), with **PO No / PO Date** labels and a **Supplier** panel instead of "Bill To". The print layout was rebuilt (see below) to match. |
| 17 | Tax % / mixed-rate breakup | Same Tax % column + rate-wise breakup as invoices. |
| 18 | Header/body misalignment | Same unified alignment fix (shared generator). |
| 19 | Terms box bleed | Same dynamic-height fix (shared generator). |

### Bugs found & fixed beyond the list
- **PO print page was completely unstyled**: `PurchaseDetail.tsx` referenced print CSS classes (`pi-header`, `pi-table`, `pi-totals`…) that don't exist in `globals.css`. Rebuilt the print block on the real, styled `pi-*` classes used by the sale invoice — logo header, Purchase Order title strip, meta/supplier grid, bordered items table with min 8 rows, summary strip, supplier-bank + signatory grid, terms row, footer.
- **Meta grid overlap**: multi-line values (long addresses) used to overwrite the next row in the PDF meta grid. Rows now advance by the wrapped line count and the grid height accounts for it.
- **Page overflow**: invoices/quotations with many items could draw the summary/bank/terms off the bottom edge. Added `ensureSpace()` page-break guards.
- **Supplier name vs company** on PO: supplier person name and company name are now separate rows (previously company silently replaced the name).
- Quotation PDF dates are formatted with `fmtDate` instead of raw ISO strings.

### Verification
- `pnpm typecheck` (renderer): **clean**.
- `pnpm test` (renderer): 174 passed; the 14 failures are in Badge/Modal/Login/Settings/Expenses/Suppliers tests, all **pre-existing** and unrelated to the files touched here.

---

## 🔜 Recommended next (not done in this pass)

1. **Single source of truth for print vs PDF.** The print layouts are hand-written HTML that mirrors the jsPDF output. The robust fix is to render the generated PDF for printing (e.g. `printInvoice` loads the PDF data-URI into a hidden webview and prints it) and delete the duplicated HTML. That makes issues 15/16 impossible to regress.
2. **A5 print CSS.** `@page` is hard-coded to A4 for the HTML print path; the PDF path already supports A5. Add a user-selectable A5 print mode or route A5 printing through the PDF.
3. **IGST support.** Tax is always split CGST/SGST. Inter-state invoices (customer state ≠ business state) legally need IGST; requires a place-of-supply field on customers plus a toggle in the tax summary.
4. **HSN-wise tax summary.** GST rules (esp. for turnover > ₹5 Cr) expect an HSN summary table on the invoice. The data (`hsnCode`, `taxRate`) is already on the line items.
5. **Quotation module parity.** Quotation PDF has no A5 variant, and purchase items have no HSN column — add for consistency.
6. **PDF preview before save/print** (in-app modal with the data-URI) — cuts the "generate → open file → check" loop.
7. **E-invoice / IRN & e-way bill fields** (ack no, IRN QR) as a premium feature for GST-registered users.
8. **Unit tests for the money math** in `pdfExport.ts` (amount, taxable, rate grouping, paise rounding) — the calculations are now non-trivial and worth locking down.
9. **Pre-existing test failures** in Settings/Login/Badge/Modal/Expenses/Suppliers suites should be triaged — they fail on `main`'s working tree and mask real regressions.


---

# Phase 2 — 03 Jul 2026

Every "recommended next" item from Phase 1 was implemented, plus a whole-system
test pass and Reports module fixes.

## ✅ Single source of truth for print vs PDF (items 1, 2, 6)

The hand-written HTML print layouts are **gone**. All A4/A5 printing for
invoices, purchase orders and quotations now goes through the same jsPDF
document that Download produces:

- The generated PDF is rasterised to page images with **pdf.js**
  ([pdfToImages.ts](../packages/renderer/src/utils/pdfToImages.ts), lazy-loaded
  ~477 KB chunk) and printed as a plain white HTML document.
- **Desktop**: new `print-pages` IPC loads that document in a hidden window and
  prints silently to the configured printer (Settings → Printers).
  The earlier approach of printing the Chromium PDF viewer was abandoned — it
  prints the viewer's gray chrome instead of the document (the "gray area" bug).
- **Web**: the same document prints from a hidden iframe.
- **In-app PDF preview** (`PdfPreviewModal`): every detail page (Sale, PO,
  Quotation) has a Preview button showing the exact pages as white sheets, with
  Print and Download inside. jsPDF's `;filename=` data URIs are never fed to the
  PDF viewer any more (that also caused gray/blank panes).
- A4 **and A5** print buttons on the sale invoice; quotations gained a full A5
  variant (`generateQuotationPdf(..., size)`).
- **Thermal receipts** keep the fast DOM print path, with restored force-white
  print resets so the dark theme no longer bleeds into the paper.

## ✅ IGST support (item 3)

- New shared helpers `gstStateCode` / `isInterState` / `splitGst`
  ([gst.ts](../packages/shared/src/utils/gst.ts)) — place of supply is derived
  from the first two GSTIN digits, so **no schema change or user input needed**.
- Invoice/PO PDFs show `Add: IGST @ n%` instead of CGST+SGST when the parties'
  GSTIN states differ (customer state for sales, supplier state for POs).
- `reports.ts` now uses the same shared helpers (previously private copies).

## ✅ HSN-wise tax summary (item 4)

The rate-wise breakup table is now an **HSN/SAC summary** (Tally style): one row
per (HSN code, GST rate) with taxable value, CGST/SGST or IGST, and totals. It
prints whenever the document carries tax — satisfying the GST invoice-format
expectation for larger turnovers.

## ✅ Quotation A5 + purchase HSN parity (item 5)

- Quotation PDF accepts `a4 | a5` with scaled fonts/columns.
- `purchase_invoice_items.hsn_code` column added (desktop migration 0016, server
  migration 0014, idempotent patches); the purchases router now resolves HSN
  from the product master exactly like sales.

## ✅ PDF preview before save/print (item 6)

`PdfPreviewModal` on all three document pages — see above.

## ✅ E-invoice / IRN fields (item 7, premium)

- `sale_invoices` gained `irn`, `ack_no`, `eway_bill_no`.
- New `saleInvoices.setEInvoice` mutation (audit-logged, branch-guarded).
- SaleDetail has an **E-Invoice** button (gated on the `gst-filing` feature)
  to record IRN / Ack No / E-way Bill; the values print in the invoice meta.

## ✅ Money-math unit tests (item 8)

- New pure module [invoiceMath.ts](../packages/renderer/src/utils/invoiceMath.ts)
  (amount-in-words, line gross/taxable, rate grouping, GST splitting) used by the
  PDF generators — 13 unit tests.
- 12 tests for the shared GST helpers.

## ✅ Test-suite triage (item 9) — all suites green

| Suite | Before | After | Root cause |
|-------|--------|-------|-----------|
| renderer | 14 failed | **201 pass** | Stale theme-class assertions (Badge/Modal), missing jsdom `localStorage` (Settings), Login web/desktop path split, `Rs.` → `₹` currency default (Expenses/Suppliers) |
| shared | **180 failed** | **294 pass** | A `;` inside a migration header comment made the test-DB SQL splitter execute comment fragments — the entire router suite had been failing silently |
| desktop | 13 pass | 13 pass | — |

## ✅ Whole-system fixes found during the pass

- **Server had no schema-patch mechanism**: its drizzle journal only tracks the
  first two migrations, so every hand-written migration since (bank details,
  HSN, UPI, quotations, accounting…) was never applied to server databases.
  Ported the desktop's idempotent `applySchemaPatches` to
  [server/db/adapter.ts](../packages/server/src/db/adapter.ts).
- Migration test loader now strips comment lines before splitting statements.

## ✅ Reports module review + enhancements

- **Correctness**: Sales and Purchases report tabs filtered by date **client-side
  over only the first 500 invoices** — totals went silently wrong beyond that.
  `saleInvoices.list` / `purchaseInvoices.list` now accept `from`/`to` and filter
  server-side.
- Overview (Analytics) tab gained a working date-range picker (was locked to the
  current month) and an inverted-range warning.
- Reviewed the GST Filing tab (GSTR-1 JSON/CSV, B2B, HSN summary, IGST) — already
  solid; it shares the same GST helpers now.

---

# Phase 3 — 03 Jul 2026 (follow-up)

Addressed three bugs reported after Phase 2 and closed the four remaining
"still open" items from Phase 2.

## ✅ Bug fixes

### `a.toHex is not a function` — preview and print crash in Electron

**Root cause**: pdfjs-dist v6 uses the CSS Typed OM API
(`CSSColorValue.toHex()`) for internal colour operations. This API is flagged
experimental in Chromium 130 (Electron 33) and returns objects that do not
carry a `.toHex()` method — causing a crash during `page.render()`.

**Fix**: Downgraded `pdfjs-dist` from `^6.1.200` to `^4.10.0` in
[renderer/package.json](../packages/renderer/package.json). v4 does not use
CSS Typed OM. Updated the worker import path in
[pdfToImages.ts](../packages/renderer/src/utils/pdfToImages.ts):

- Worker asset: `pdf.worker.mjs` (v4) vs `pdf.worker.min.mjs` (v6)
- Removed the `canvas` parameter from `page.render()` — not in v4's type
- Both changes are backwards-compatible; no visible behaviour change

The web preview and A4/A5 print now work in Electron as well as the browser.

### Thermal receipt showing as narrow left strip

**Root cause**: `handleThermalPrint` added `body.thermal-mode` class and
called `window.print()`. The thermal print CSS used `@page thermal-page { size:
80mm auto; }` with `body { page: thermal-page; }`. The CSS `page:` property
(named-page selection) has near-zero support in Electron's renderer — the page
printed at the system default (A4), making the 76mm-wide `#thermal-receipt`
div appear as a narrow strip on the left side.

**Fix**: Replaced with the jsPDF pipeline (see below).

## ✅ jsPDF 80mm thermal receipt — DOM print path removed

Both the sale invoice Thermal button and the POS Print Receipt button now use
`generateThermalPdf()` ([pdfExport.ts](../packages/renderer/src/utils/pdfExport.ts))
which produces an 80mm × auto-height jsPDF document. Printing goes through the
same `pdfDataUriToImages` → `buildPrintHtml` → `print-pages` (Electron) /
hidden iframe (web) pipeline as A4/A5 — so the paper size is set by CSS
`@page { size: 80mm ${h}mm; margin: 0; }` in the rendered HTML, which IS
respected by Chromium's print subsystem.

- The DOM `#thermal-receipt` and `#pos-thermal-receipt` divs have been removed.
- The CSS helper classes (`th-biz-name`, `th-table`, etc.) remain in
  `globals.css` until a future cleanup pass.
- `ThermalReceiptData` interface exported from `pdfExport.ts` for type safety.

## ✅ E-invoice — IRP API JSON import

The E-Invoice modal (Sales → invoice → E-Invoice button) now has a
"Import from IRP API Response" textarea. Pasting the raw JSON returned by any
GST e-invoicing software / IRP API response auto-populates IRN, Ack No, and
E-Way Bill fields by reading `Data.Irn`, `Data.AckNo`, and `Data.EwbNo` (plus
common casing variants). The actual IRP API call (GST portal authentication,
signed QR code generation) remains a separate premium-tier project requiring
GSTIN registration and IRP certification.

## ✅ Multi-currency display in Reports

Sales and Purchases report tables now show a small currency badge (`USD`,
`EUR`, etc.) next to the INR total for any invoice where the stored `currency`
field differs from `INR`. This clarifies that the amount shown is the INR
equivalent (amounts are always stored in INR paisa; the `exchangeRate` field
is for display reference only).

## ✅ Route-level code splitting

Already complete from Phase 2 — all page components in
[App.tsx](../packages/renderer/src/App.tsx) use `React.lazy()` with
`<Suspense>` wrappers. The main bundle (Dashboard + auth shell + store
bootstrapping) is now ~280 KB; the rest loads on first navigation to each
route. (Noted here to close the open item.)

## ✅ Verification

| Suite    | Result       |
|----------|-------------|
| renderer | **201/201** |
| shared   | **294/294** |
| desktop  | **13/13**   |
| `tsc --noEmit` | clean |

## 🔜 Still open

1. E-invoice: actual IRP API call (GST portal auth, signed QR code display).
   Requires separate GSTIN registration and IRP API credentials — premium tier.
2. Multi-currency: exchange-rate-aware totals in KPI summary cards on Reports
   (currently all totals are shown in INR, which is correct but unmarked).
