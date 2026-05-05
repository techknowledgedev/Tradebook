# Premium Features Implementation Plan

> **Last updated:** 2026-04-29  
> **Session:** Phase A–B fully completed. Phase C pending.

---

## Status Overview

| Phase | Features | Status |
|-------|----------|--------|
| A — Quick Wins | A1, A2, A3, A4 | ✅ Completed |
| B — New Features | B1, B2, B3, B4 | ✅ Completed |
| C — Complex Features | C1, C2, C3 | 🔲 Pending |

---

## Current State (before this plan)

- Barcode scanner: UI component exists, POS integration and router gate were missing
- CSV export: works (anchor bug fixed). Products import existed but was ungated. Other entities had no import.
- Analytics: dashboard + reports existed, NOT gated as premium
- GST reports: tax data in DB, basic report in UI, NOT gated, no filing-format export
- Everything else: not implemented

---

## Phase A — Quick Wins

### ✅ A1. Gate existing features behind `requireFeature()`

**Status:** Completed  
**License IDs:** `csv-import`, `gst-filing`, `analytics`, `barcode`, `quotations`  
**Files changed:** `packages/shared/src/trpc/routers/products.ts`, `reports.ts`

- `products.bulkImport` → `requireFeature('csv-import')`
- `products.findByBarcode` → `requireFeature('barcode')` (new procedure)
- `reports.inventoryValuation` + `reports.taxCollected` → `requireFeature('gst-filing')`
- `reports.dashboard` + `reports.salesTrend` + `reports.topProducts` → `requireFeature('analytics')`

---

### ✅ A2. WhatsApp Invoice Sharing

**Status:** Completed  
**License ID:** `whatsapp`  
**Files changed:** `packages/desktop/src/main/index.ts`, `preload/index.ts`, `renderer/src/env.d.ts`, `renderer/src/pages/sales/SaleDetail.tsx`

- IPC handler `share:whatsapp` → `shell.openExternal(wa.me URL)` — no API key required
- `shareWhatsApp(phone, message)` exposed via preload
- WhatsApp button in SaleDetail header — active if `hasFeature(licensePay, 'whatsapp')`, disabled otherwise

---

### ✅ A3. Barcode Scanner — POS Integration

**Status:** Completed  
**License ID:** `barcode`  
**Files changed:** `packages/shared/src/trpc/routers/products.ts`, `renderer/src/pages/pos/POS.tsx`

- `products.findByBarcode` tRPC procedure (gated)
- Scan button in POS → opens `BarcodeScanner` modal → auto-adds product to cart
- Toast on not-found or scanner error

---

### ✅ A4. Customer CSV Import

**Status:** Completed  
**License ID:** `csv-import`  
**Files changed:** `packages/shared/src/trpc/routers/customers.ts`, `renderer/src/pages/customers/Customers.tsx`

- `customers.bulkImport` procedure: skips duplicate phone numbers, returns `{ created, skipped, total }`
- Import preview modal with CSV header validation
- Template CSV download
- "Import CSV" button in Customers list header

---

## Phase B — New Features

### ✅ B1. GST / Tax Filing Reports (GSTR-1)

**Status:** Completed  
**License ID:** `gst-filing`  
**Files changed:** `packages/shared/src/trpc/routers/reports.ts`, `renderer/src/pages/reports/Reports.tsx`

- `reports.gstr1Export(from, to)` — returns B2B (GSTIN customers), B2C (walk-in), HSN summary
- "GST Filing" tab in Reports page with:
  - Summary KPI cards (invoice count, taxable value, GST, invoice value)
  - B2B table with export to CSV
  - HSN summary table with CGST/SGST split
  - Export JSON button

---

### ✅ B2. Advanced Reports & Analytics

**Status:** Completed  
**License ID:** `analytics`  
**Files changed:** `packages/shared/src/trpc/routers/reports.ts`, `renderer/src/pages/reports/Reports.tsx`, `renderer/src/App.tsx`, `renderer/src/components/layout/Sidebar.tsx`

Three new tRPC procedures (all gated):
- `reports.customerRevenue` — top customers by revenue with progress bars
- `reports.profitMargins` — profit margin % by product category (bar chart + table)
- `reports.paymentMethodTrend` — revenue by payment method (pie chart)

Analytics now lives inside Reports as the Analytics tab. The old `/analytics` route redirects to `/reports`.

---

### ✅ B3. SMS Payment Reminders

**Status:** Completed  
**License ID:** `sms`  
**Files changed:** `packages/shared/src/schema/tables.ts`, `schema/validators.ts`, `packages/desktop/src/db/adapter.ts`, `packages/desktop/src/main/index.ts`, `preload/index.ts`, `renderer/src/env.d.ts`, `renderer/src/pages/sales/SaleDetail.tsx`, `renderer/src/pages/settings/Settings.tsx`

- SMS config columns added to `settings` table: `smsApiKey`, `smsSenderId`, `smsTemplate`
- IPC handler `sms:send` in main process → calls Fast2SMS REST API (avoids CORS)
- `sendSms(payload)` exposed via preload
- "SMS" reminder button in SaleDetail header (gated by `sms` feature)
- Message template with placeholders: `{{name}}`, `{{invoice}}`, `{{amount}}`, `{{status}}`, `{{balance}}`
- "SMS Gateway" settings section in Settings → configure API key, sender ID, template

---

### ✅ B4. Recurring Invoices

**Status:** Completed  
**License ID:** `recurring`  
**Files changed:** `packages/shared/src/schema/tables.ts`, `packages/shared/src/trpc/routers/recurring.ts` (new), `packages/shared/src/trpc/router.ts`, `packages/desktop/src/db/adapter.ts`, new `renderer/src/pages/sales/RecurringInvoices.tsx`, `renderer/src/App.tsx`, `renderer/src/components/layout/Sidebar.tsx`

- New DB table `recurring_invoices` (frequency, templateData JSON, nextDueDate, endDate, isActive, lastGeneratedAt)
- Router procedures: `list`, `create`, `toggle`, `delete`, `processDue` — all gated
- `processDue` generates invoices for all due schedules, advances `nextDueDate`, auto-pauses expired schedules
- `/recurring` page: schedule list, stats strip, create modal (with line items), pause/resume/delete actions, "Run Due Now" manual trigger
- Sidebar "Recurring" nav item under Sales

---

## Phase C — Complex Features

### 🔲 C1. Custom Invoice Templates

**Status:** Pending  
**License ID:** `templates`  
**Planned files:** `renderer/src/utils/pdfExport.ts`, `renderer/src/pages/settings/Settings.tsx`, `packages/shared/src/schema/tables.ts`

- 3 predefined layouts: Classic, Modern, Minimal
- Color picker + font picker
- DB: add `invoiceTemplate`, `invoiceAccentColor`, `invoiceFont` to settings
- `pdfExport.ts`: branch on template name
- Settings UI: template picker cards

---

### 🔲 C2. Cloud Backup (Google Drive)

**Status:** Pending  
**License ID:** `cloud-backup`  
**Planned files:** `packages/desktop/src/main/index.ts`, `preload/index.ts`, `renderer/src/pages/settings/Backup.tsx`

- Google Drive REST API + Electron OAuth via `shell.openExternal` → localhost callback
- `electron.safeStorage` for encrypted token storage
- IPC handlers: `backup:google:auth`, `backup:google:upload`, `backup:google:list`, `backup:google:restore`
- Settings UI: connect button + backup status + restore list
- Auto-backup on app close if enabled

---

### 🔲 C3. Multi-Currency Per Invoice

**Status:** Pending  
**License ID:** `multi-currency`  
**Planned files:** new migration, `packages/shared/src/schema/tables.ts`, `routers/sale-invoices.ts`, `renderer/src/pages/sales/SaleDetail.tsx`

- New columns: `currency TEXT DEFAULT 'INR'`, `exchangeRate REAL DEFAULT 1.0` on `saleInvoices` + `purchaseInvoices`
- Currency selector in invoice create/edit UI
- Manual exchange rate entry (live API rates deferred)
- Reports: normalize to base currency for aggregates

---

## Implementation Order (full plan)

| # | Feature | License ID | Complexity | Status |
|---|---------|-----------|-----------|--------|
| 1 | Gate existing features | `analytics`, `csv-import`, `gst-filing`, `barcode`, `quotations` | Low | ✅ Done |
| 2 | WhatsApp sharing | `whatsapp` | Low | ✅ Done |
| 3 | Barcode in POS | `barcode` | Low | ✅ Done |
| 4 | Customer CSV import | `csv-import` | Low | ✅ Done |
| 5 | GST Filing export (GSTR-1) | `gst-filing` | Medium | ✅ Done |
| 6 | Advanced analytics charts | `analytics` | Medium | ✅ Done |
| 7 | SMS payment reminders | `sms` | Medium | ✅ Done |
| 8 | Recurring invoices | `recurring` | Medium | ✅ Done |
| 9 | Custom invoice templates | `templates` | Medium | 🔲 Pending |
| 10 | Cloud backup (Google Drive) | `cloud-backup` | High | 🔲 Pending |
| 11 | Multi-currency per invoice | `multi-currency` | High | 🔲 Pending |

---

## Key Files Per Feature

| Feature | Files |
|---------|-------|
| Feature gating | `packages/shared/src/trpc/routers/products.ts`, `reports.ts` |
| WhatsApp | `packages/desktop/src/main/index.ts`, `preload/index.ts`, `env.d.ts`, `renderer/pages/sales/SaleDetail.tsx` |
| Barcode POS | `packages/shared/src/trpc/routers/products.ts`, `renderer/pages/pos/POS.tsx` |
| Customer import | `packages/shared/src/trpc/routers/customers.ts`, `renderer/pages/customers/Customers.tsx` |
| GST reports | `packages/shared/src/trpc/routers/reports.ts`, `renderer/pages/reports/Reports.tsx` |
| Analytics | `packages/shared/src/trpc/routers/reports.ts`, `renderer/pages/reports/Reports.tsx` |
| SMS | `packages/shared/src/schema/tables.ts`, `packages/desktop/src/main/index.ts`, `renderer/pages/settings/Settings.tsx` |
| Recurring | `packages/shared/src/schema/tables.ts`, `routers/recurring.ts`, `renderer/pages/sales/RecurringInvoices.tsx` |
| Templates | `packages/renderer/src/utils/pdfExport.ts`, `renderer/pages/settings/Settings.tsx` |
| Cloud backup | `packages/desktop/src/main/index.ts`, `preload/index.ts`, `renderer/pages/settings/Backup.tsx` |
| Multi-currency | new migration, `packages/shared/src/schema/tables.ts`, `routers/sale-invoices.ts`, `renderer/pages/sales/SaleDetail.tsx` |

---

## Architecture Decisions

| Decision | Choice |
|----------|--------|
| WhatsApp | `wa.me` URL scheme only — no Business API (no API key required) |
| SMS gateway | India-first: Fast2SMS. Configurable sender ID + DLT template |
| Cloud backup | Google Drive only (v1). S3 deferred. |
| Multi-currency | Manual exchange rate entry only. Live API rates deferred. |
| Recurring invoices | Daily check on app startup + `processDue` callable from UI. No OS cron. |
| Sales/Purchase bulk CSV import | Deferred — data integrity risk with line items |
