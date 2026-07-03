

## Implementation Checklist — Status as of 2026-06-24

### Phase 1 — DB Schema + Migrations ✅ COMPLETE

- [x] `customers` table — `pan_number`, `bank_name`, `bank_account_number`, `bank_ifsc_code`, `bank_branch`
- [x] `settings` table — `upi_id`, `invoice_footer`
- [x] `sale_invoice_items` table — `discount_percent`, `serial_numbers`
- [x] `quotation_items` table — `discount_percent`, `serial_numbers`
- [x] `purchase_invoice_items` table — `serial_numbers`
- [x] `tables.ts` — all columns mirrored with `.notNull().default()`
- [x] `packages/desktop/migrations/0015_add_customer_bank_serial_qr.sql` created
- [x] `packages/server/migrations/0013_add_customer_bank_serial_qr.sql` created
- [x] Desktop `applySchemaPatches()` in `adapter.ts` updated (idempotent ALTER TABLE)

---

### Phase 2 — tRPC Routers + Validators ✅ COMPLETE

- [x] `validators.ts` — `createCustomerSchema` extended with `panNumber`, `bankName`, `bankAccountNumber`, `bankIfscCode`, `bankBranch`
- [x] `validators.ts` — `invoiceLineItemSchema` extended with `discountPercent`, `serialNumbers`
- [x] `validators.ts` — `updateSettingsSchema` extended with `upiId`, `invoiceFooter`
- [x] `validators.ts` — `quotationLineItemSchema` extended with `discountPercent`, `serialNumbers`
- [x] `sale-invoices.ts` router — item inserts include `discountPercent`, `serialNumbers`
- [x] `quotations.ts` router — `calcQuotationLineTotals` uses `discountPercent`; item inserts include both new fields
- [x] `money.ts` — `calcLineTotals` accepts `discountPercent`; overrides flat `discountAmount` when > 0

---

### Phase 3 — UI Form Changes ✅ COMPLETE

- [x] **3.1 Customer form** (`Customers.tsx`) — 3-section layout: Contact (name, company, phone×2, email, city, address), Tax (GSTIN, PAN), Bank Details (bankName, bankBranch, bankAccount, IFSC)
- [x] **3.2 Supplier form** (`Suppliers.tsx`) — `companyName` marked required (`*`) with Zod `min(1)` validation
- [x] **3.3 Settings form** (`Settings.tsx`) — "Invoice Footer Line" input + "UPI ID" input added to Invoice Settings section
- [x] **3.3 invoiceTemplate** — Premium gate removed; Classic / Modern / Minimal template selector visible to all users
- [x] **3.4 Invoice creation form** (`Sales.tsx`) — "Disc %" input replaces flat discount; "Serial / IMEI Numbers" input per line; line total recalculates client-side
- [x] **3.5 Quotation creation form** (`Quotations.tsx` + `QuotationDetail.tsx`) — "Disc %" + "Serial / IMEI Numbers" inputs per line item

---

### Phase 4 — PDF / Print Changes ✅ COMPLETE

#### 4.1 Invoice PDF (`generateInvoicePdf`)
- [x] "Bill To" label confirmed and customer address/GSTIN/PAN/Mobile rows added
- [x] `partyPan` field added to `InvoicePdfData`; shown as "PAN:" row in Bill To section
- [x] Discount column shows `discountPercent + '%'` (falls back to paisa amount if only flat discount)
- [x] Serial numbers printed below product name in items table
- [x] UPI QR code: if `businessInfo.upiId` set, generates `upi://pay?...` QR and renders bottom-right
- [x] `invoiceFooter` italic line rendered at bottom after terms
- [x] A5 80% scale factor already in place; verified

#### 4.2 Quotation PDF (`generateQuotationPdf`)
- [x] Logo rendered in header (mirrors invoice PDF header)
- [x] Template color palette applied (classic/modern/minimal from `BusinessInfo`)
- [x] Title reads "QUOTATION" ✓
- [x] Party section label changed from "Bill To" → "Buyer Details"
- [x] Discount column shows `discountPercent + '%'`
- [x] Serial numbers printed below product name
- [x] `QuotationDetail.tsx` `quotationBusinessInfo()` updated with `upiId`, `invoiceFooter`, `invoiceTemplate`, `invoiceAccentColor`, `invoiceFont`
- [x] SKU hidden (replaced by serial numbers when present)

#### 4.3 Purchase Order PDF (`PurchaseDetail.tsx` → `generateInvoicePdf`)
- [x] `partyName` now uses `supplier.companyName` if set, falls back to `supplier.name`
- [x] Supplier address, phone, taxId passed to `partyAddress/Phone/TaxId` in PDF
- [x] Supplier bank fields (`partyBankName`, `partyBankAccount`, `partyBankIfsc`, `partyBankBranch`) passed and rendered
- [x] `InvoicePdfData` extended with `partyBank*` fields; bank section shows "Supplier Bank Details" for `type === 'purchase'`
- [x] `serialNumbers` passed through for purchase items
- [x] SKU not shown in items table (no SKU column in invoice PDF table)

---

### Phase 5 — Direct Print Font Fix ✅ COMPLETE

- [x] `packages/renderer/src/styles/globals.css` — `@media print { * { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif !important; } }` added

---

### Dependencies Added

- [x] `qrcode-generator` + `@types/qrcode-generator` installed in `@tradebook/renderer`

---

### Verification Results

| Test | Status |
|------|--------|
| `npx tsc --noEmit` (renderer) | ✅ 0 errors |
| `npx tsc --noEmit` (shared) | ✅ 0 errors |
| `npx tsc --noEmit` (server) | ✅ 0 errors |
| `pnpm build` (renderer) | ✅ Built in ~11s |

---

## Plan: Multi-Module Feature Additions (20+ Changes)

**TL;DR** — Changes touch 3 layers: (1) DB schema + migrations, (2) tRPC routers/validators, (3) UI forms and the single `pdfExport.ts` file that drives all print/PDF. All changes are additive (no destructive schema drops). Grouped into 5 phases that can each be shipped independently.

---

### Phase 1 — DB Schema + Migrations

*Foundation. All other phases depend on this.*

**1.1 — New migration file** (both migrations and migrations):
- `customers` table: add `pan_number TEXT DEFAULT ''`, `bank_name TEXT DEFAULT ''`, `bank_account_number TEXT DEFAULT ''`, `bank_ifsc_code TEXT DEFAULT ''`, `bank_branch TEXT DEFAULT ''`
- `settings` table: add `upi_id TEXT DEFAULT ''`, `invoice_footer TEXT DEFAULT 'Thank you for your business!'`
- `sale_invoice_items` table: add `discount_percent REAL DEFAULT 0`, `serial_numbers TEXT DEFAULT ''`
- `quotation_items` table: add `discount_percent REAL DEFAULT 0`, `serial_numbers TEXT DEFAULT ''`
- `purchase_invoice_items` table: add `serial_numbers TEXT DEFAULT ''`

**1.2 — tables.ts** — mirror the 5 new columns in each table definition using the same pattern as existing fields.

**Relevant files:**
- tables.ts — `customers`, `settings`, `saleInvoiceItems`, `quotationItems`, `purchaseInvoiceItems` table blocks
- `packages/desktop/migrations/0015_add_customer_bank_serial_qr.sql` *(new)*
- `packages/server/migrations/0013_add_customer_bank_serial_qr.sql` *(new, number may vary)*

---

### Phase 2 — tRPC Routers + Zod Validators

*Parallel with Phase 3. Depends on Phase 1.*

**2.1 — `customers.ts` router** — add new fields to `create` and `update` Zod schemas; include them in `byId` select and `list` output. Mirror the pattern already used in `suppliers.ts` for bank details.

**2.2 — `settings.ts` router** — add `upiId` and `invoiceFooter` to the settings `get` output and `update` input Zod schema.

**2.3 — `sale-invoices.ts` router** — add `discountPercent` and `serialNumbers` to item Zod schema in `create`/`update`. Keep `discountAmount` (computed from percent × price × qty before tax).

**2.4 — `quotations.ts` router** — same item-level additions as 2.3.

**2.5 — validators.ts** — update `insertCustomerSchema`, `insertSaleInvoiceItemSchema`, `insertQuotationItemSchema` Zod types to include new fields.

**Relevant files:**
- customers.ts
- settings.ts
- sale-invoices.ts
- quotations.ts
- validators.ts

---

### Phase 3 — UI Form Changes

*Parallel with Phase 2. Depends on Phase 1.*

**3.1 — Customer form** (Customers.tsx)
- Add "PAN Number" field (text input, `panNumber`) below existing `taxId` (GSTIN)
- Add collapsible "Bank Details" section — `bankName`, `bankAccountNumber`, `bankIfscCode`, `bankBranch` — copy the exact JSX block from `Suppliers.tsx` which already has this

**3.2 — Supplier form** (Suppliers.tsx)
- Mark `companyName` with a `*` required indicator in the label
- Add required validation in the Zod form schema (`companyName: z.string().min(1)`)

**3.3 — Settings form** (Settings.tsx)
- In the "Invoice Settings" section, add a "UPI ID for Payment QR" text input (`upiId`, e.g., `yourname@paytm`)
- Add an "Invoice Footer Message" text input (`invoiceFooter`, default `Thank you for your business!`)
- The 3 template selector (`invoiceTemplate`) — verify it is visible to all users (currently Premium-gated); if gated, un-gate it or make it available on free tier

**3.4 — Invoice creation form / line items** (sales — the new sale or edit sale component)
- Item row: replace flat `discountAmount` input with a `%` discount input (`discountPercent`). Recompute `discountAmount = price × qty × (discountPercent / 100)` on change, client-side, pre-tax.
- Item row: add "Serial No." text input field per line item (`serialNumbers`), shown as a small subtext/row below the product name in the table.

**3.5 — Quotation creation form** — same serial number field per item as 3.4.

**Relevant files:**
- Customers.tsx
- Suppliers.tsx
- Settings.tsx
- sales (NewSale or SaleForm component)
- quotations (QuotationForm component)

---

### Phase 4 — PDF / Print Changes (`pdfExport.ts`)

*Biggest phase. Depends on Phases 1–2 for data. Can start structure changes independently.*

All functions live in pdfExport.ts.

**4.1 — Sales Invoice PDF (`generateInvoicePdf`)**

| Change | What to modify in `pdfExport.ts` |
|---|---|
| "Bill To" label | Confirm/change the party section label from `"To"` → `"Bill To"` |
| Customer GST/PAN/mobile/address rows | In the Bill To section, add lines for `customer.taxId` (GSTIN), `customer.panNumber`, `customer.phone`, `customer.address` after customer name |
| Discount as % | In items table: rename `Discount` column header; display `discountPercent + '%'` instead of flat amount; `discountAmount` remains the computed paisa value passed in |
| "Thank you" footer | After bank details row, add a centered italic footer line from `businessInfo.invoiceFooter` |
| A5 font/size tuning | Audit the existing 80% scale factor applied when `size === 'a5'`; fine-tune font sizes for item rows (currently may be too small) and header text |
| QR code (UPI) | If `businessInfo.upiId` is set, generate a QR code string `upi://pay?pa=<upiId>&am=<total>`, render it as a `jsPDF.addImage()` call in the bottom-right corner. Use `qrcode` npm package (already check if present, otherwise add `qrcode` or `qrcode-generator`) |
| Serial numbers in items | Below each product name in the items table, if `item.serialNumbers` is non-empty, print it in small italic text: `"S/N: SN001, SN002"` |
| Hide SKU | Remove the `sku` column from the items table; show `productName` only |

**4.2 — Quotation PDF (`generateQuotationPdf`)**

| Change | What to modify |
|---|---|
| Add logo | In the header section, add `doc.addImage(business.logo, ...)` mirroring the invoice PDF header |
| Title "Quotation" | Currently may say "QUOTATION" — confirm; if not, change the title strip text |
| "Buyer Details" label | Change party section label from `"Bill To"` or `"To"` → `"Buyer Details"` |
| Same format as invoice | Align layout to invoice: full business header, accent color strip, 2-col meta grid, items table, totals, notes, footer |
| Serial numbers | Same as 4.1 — print serial numbers below product name |
| Hide SKU | Remove SKU column |

**4.3 — Purchase Order PDF**

| Change | What to modify |
|---|---|
| Supplier company name visible | Ensure `partyName` uses `supplier.companyName` (if set) over `supplier.name` |
| Supplier bank details in PO | Add a bank details section to the PO PDF footer (mirror the sales invoice bank details block, using supplier bank fields instead of business bank fields) |
| Hide SKU | Remove SKU column from items table |

**Relevant files:**
- pdfExport.ts — `generateInvoicePdf()`, `generateQuotationPdf()`
- SaleDetail.tsx — `BusinessInfo` object passed to PDF
- QuotationDetail.tsx
- PurchaseDetail.tsx
- package.json — may need `qrcode` or `qrcode-generator` dependency

---

### Phase 5 — Direct Print Font Fix

*Independent of all other phases.*

**Problem:** When printing via Electron's `webContents.print()` or browser `window.print()`, the invoice HTML view uses a different font than the jsPDF output, producing a "handwritten" look.

**Root cause:** The print HTML view likely applies a system fallback font or a decorative font via CSS. The `@media print` styles need to explicitly force the correct font stack.

**Fix:**
- Locate the invoice HTML print template used for web/Electron printing — search for the component that renders when `window.print()` is called (likely a `<PrintInvoice>` or similar component, or the main `SaleDetail.tsx` render path)
- Add to its CSS / `<style>` block:
  ```css
  @media print {
    * { font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif !important; }
    body { -webkit-print-color-adjust: exact; }
  }
  ```
- In index.ts — the `print-invoice` IPC handler currently uses `margins: { marginType: 'none' }`. Verify `printBackground: true` and add `color: false` only if needed.

**Relevant files:**
- Search: src for any component containing `@media print` or `window.print`
- index.ts — `ipcMain.handle('print-invoice', ...)` at line ~205

---

### Execution Order & Parallelism

```
Phase 1 (Schema + Migrations)
    ↓
Phase 2 (Routers)  ───┐
Phase 3 (UI Forms) ───┤  (parallel)
Phase 4 (PDF)      ───┘
    ↓
Phase 5 (Print fix)   (independent, any time)
```

---

### Decisions & Scope Boundaries

**Included:**
- Serial numbers = free-text per invoice line item (comma-separated). Not a full inventory serial tracking system.
- QR code = UPI deeplink (`upi://pay?pa=...`) auto-generated from `upiId` in settings. Requires one small new npm package (`qrcode-generator`, ~8 KB, zero-dependency).
- Discount % = per-line-item change. Invoice-level discount (`discountType: 'fixed'|'percent'`) already exists and is unchanged.
- "3 templates" in settings = the `classic`/`modern`/`minimal` selector that already exists in code; needs to be verified it's accessible (not just Premium-gated) and working visually.

**Excluded (out of scope for this plan):**
- Full serial number inventory tracking (separate table per serial unit) — complex, separate feature
- WhatsApp QR code for sharing invoices
- Customer loyalty points or credit integration changes
- PO to GRN workflow changes

---

**Verification steps:**
1. Run migrations on desktop (`pnpm db:migrate:desktop`) and verify new columns appear in SQLite
2. Run `pnpm typecheck` across all packages — no type errors from new fields
3. Create a customer with PAN + bank details → save → reopen → verify fields persist
4. Create a sale invoice with % discount on an item → verify `discountAmount` = `price × qty × pct / 100` (pre-tax)
5. Open Settings → set UPI ID → generate invoice PDF → QR code appears in bottom-right corner
6. Print an invoice → font matches PDF output (Helvetica/Arial, clean)
7. Generate a quotation PDF → logo appears, title reads "Quotation", party section reads "Buyer Details"
8. Generate a PO → supplier company name + supplier bank details appear in the footer