# TradeBook v3.0 — Development Progress Log

> Updated after each phase completion or significant troubleshooting session.  
> Follows phases defined in `TradeBook_Project_Plan_v3.0.md § 13`.

---

## Session 7: License Gating Hardening + Settings Sidebar Restructure (April 29, 2026)
**Status:** ✅ Complete

### Problem
Premium features were partially gated — the Settings form showed template/SMS/cloud-backup fields
to all users without a license check. Reports Overview, Inventory, and Tax tabs made tRPC calls
without `enabled` guards, falling through to FORBIDDEN error states instead of showing proper
premium unlock prompts.

### Changes Made

#### `packages/renderer/src/pages/reports/Reports.tsx`
- **OverviewTab**: Added `useLicense()` + `hasFeature('analytics')` gate. Queries now have `{ enabled: isUnlocked }`. Shows `UpgradePrompt variant="card"` when not licensed.
- **InventoryTab**: Added `hasFeature('gst-filing')` gate + `{ enabled: isUnlocked }` on `inventoryValuation` query + early return with `UpgradePrompt`.
- **TaxTab**: Same treatment for `taxCollected` query gated on `'gst-filing'`.
- Added `import UpgradePrompt from '@/components/ui/UpgradePrompt'`.

#### `packages/renderer/src/pages/settings/Settings.tsx`
- **Sidebar restructure**: Removed `sms`, `templates`, `cloud-backup` from `NAV_SETTINGS`. Created `NAV_PREMIUM` array with `featureId` per item. Added new **⚡ Premium** sidebar section between Settings and Management. Each Premium item shows an amber lock icon (🔒) when the feature is not licensed by the current key.
- **SMS section**: Replaced static amber notice banner with `PremiumGatePanel` when `!hasFeature(licensePay, 'sms')`. Form fields only render when licensed.
- **Templates section**: Same gate on `'templates'`. Template picker + color/font controls hidden when not licensed.
- **Cloud Backup section**: Same gate on `'cloud-backup'`. Google Client ID field hidden when not licensed.
- Added `PremiumGatePanel` local helper component (same amber card style as `UpgradePrompt`, but "Activate License" button navigates to the License section in-sidebar via `setSection('license')`).
- Added `Lock` to lucide imports; added `import { useLicense, hasFeature }` and `import UpgradePrompt`.
- **Help panel**: Added "Premium Features & License" topic to `HELP_TOPICS` accordion.

### Feature Gate Summary (post-fix)

| Feature | Client Gate | Server Gate | Notes |
|---------|------------|------------|-------|
| `analytics` (Overview) | ✅ `hasFeature` + `enabled` | ✅ `requireFeature` | Fully gated |
| `gst-filing` (Inventory/Tax tabs) | ✅ `hasFeature` + `enabled` | ✅ `requireFeature` | Fully gated |
| `gst-filing` (GST Filing tab) | ✅ Shows error from server | ✅ `requireFeature` | Server error shown in tab |
| `templates` (Settings) | ✅ `PremiumGatePanel` hides form | ⚠️ No server gate | Electron desktop; acceptable |
| `sms` (Settings) | ✅ `PremiumGatePanel` hides form | ⚠️ IPC unprotected | Desktop-only; acceptable |
| `cloud-backup` (Settings) | ✅ `PremiumGatePanel` hides form | ⚠️ IPC unprotected | Desktop-only; acceptable |
| `barcode` | ✅ `hasFeature` | ✅ `requireFeature` | Fully gated |
| `csv-import` | ✅ `hasFeature` | ✅ `requireFeature` | Fully gated |
| `data-export` | ✅ `hasFeature` (all export buttons) | ⚠️ No server gate | PDF is client-side |
| `recurring` | ✅ `hasFeature` | ✅ `requireFeature` | Fully gated |
| `multi-currency` | ✅ `hasFeature` (hides selector) | ⚠️ No server gate | Desktop; acceptable |
| `whatsapp` | ✅ `hasFeature` (hides button) | ⚠️ `shell.openExternal` | Desktop; acceptable |

---

## Legend
| Symbol | Meaning |
|--------|---------|
| ✅ | Complete — acceptance criteria met |
| 🔧 | In progress |
| ⏳ | Queued — not started |
| ❌ | Blocked |

---

## Phase 0: Foundation
**Goal:** Monorepo running, DB connected, auth working  
**Target:** Week 1–2 · **Completed:** 2026-03-27 ✅

### Checklist
- [x] pnpm monorepo + Turborepo (`packages/shared`, `renderer`, `desktop`, `server`)
- [x] Drizzle schema — 16 tables defined (`packages/shared/src/schema/tables.ts`)
- [x] Migration generated (`packages/desktop/migrations/0000_sturdy_starhawk.sql`)
- [x] tRPC router scaffold — all 13 routers wired (`appRouter` in `shared/trpc/router.ts`)
- [x] Auth — login / logout / session / changePassword (bcrypt + JWT for web, UUID sessions for desktop)
- [x] Platform adapter (`renderer/src/platform.ts`) — IPC link (Electron) + HTTP link (web) both working
- [x] Electron shell — BrowserWindow, preload `contextBridge`, CSP headers, single-instance lock, Menu
- [x] Hono web server — tRPC handler, static SPA serve, `/health` endpoint
- [x] Docker — `Dockerfile` + `docker-compose.yml` ready
- [x] React app — HashRouter (Electron) / BrowserRouter (web), lazy routes, AppShell, Login page, dark theme

### Acceptance Criteria
- [x] `auth.login` via `http://localhost:3000/trpc/auth.login` returns JWT ✅
- [x] Renderer dev server at `http://localhost:5173` ✅
- [ ] Electron window opens and logs in *(desktop smoke-test pending)*

---

### Phase 0 Troubleshooting Log

| # | Issue | Root Cause | Fix Applied |
|---|-------|-----------|------------|
| 1 | `noUncheckedIndexedAccess` errors on count queries | `[{ count }]` destructuring unsafe | `countRows[0]?.count ?? 0` pattern in 6 routers |
| 2 | `sortBy` dynamic column lookup type error | Cast to `Record<string,unknown>` not safe | Simplified to fixed `createdAt` default |
| 3 | Invoice item insert type mismatch | `calcLineTotals` returns `costPrice?: number` (optional) but DB needs `number` | Explicit `costPrice: l.costPrice ?? 0` mapping |
| 4 | `nextInvoiceNo` function type reference error | `typeof import('../context').AppContext['db']` doesn't work for namespace | Changed to `import type { AppDB }` |
| 5 | `date-fns` not found in `@tradebook/shared` | Missing from package.json | `pnpm --filter @tradebook/shared add date-fns` |
| 6 | `observer.error(plainError)` type mismatch | tRPC v11 observer expects `TRPCClientError` | Cast to `Parameters<typeof observer.error>[0]` |
| 7 | `serveStatic.onNotFound` return type error | Hono expects `void`, not `Response` | `void c.html(...)` |
| 8 | `@vitejs/plugin-react` not found in desktop | Missing devDependency | `pnpm --filter @tradebook/desktop add -D @vitejs/plugin-react` |
| 9 | `@electron-toolkit/utils` not found in desktop | Missing devDependency | `pnpm --filter @tradebook/desktop add -D @electron-toolkit/utils` |
| 10 | `bcryptjs` named import fails at runtime | `bcryptjs` is CJS; no named exports in ESM context | Changed to `import bcrypt from 'bcryptjs'; const { compare, hash } = bcrypt` |
| 11 | `pnpm db:generate` fails — no config in shared package | Root `drizzle.config.ts` not used by sub-package script | Changed root script to `drizzle-kit generate` directly; added `drizzle-kit` to root `-w` devDeps |
| 12 | Server: `ConnectionFailed` on `tradebook.db` (error 14) | `data/` directory didn't exist | Created `packages/server/data/` directory |
| 13 | Server: `Migrations folder not found` warning | `resolve(__dirname, '../../migrations')` wrong in `tsx` watch context | Changed to `resolve(process.cwd(), 'migrations')` |
| 14 | Server: `meta/_journal.json` missing in server migrations | Only `.sql` was copied, not `meta/` subfolder | Copied full `meta/` from desktop migrations to server migrations |

---

### Phase 0 Final State

| Package | TypeScript | Runtime |
|---------|-----------|---------|
| `@tradebook/shared` | ✅ 0 errors | N/A |
| `@tradebook/server` | ✅ 0 errors | ✅ boots, DB migrated, seeds admin user |
| `@tradebook/renderer` | ✅ 0 errors | ✅ Vite dev server on :5173 |
| `@tradebook/desktop` | ✅ 0 errors | ⏳ smoke-test pending |

---

## Shared UI Components
**Goal:** Reusable component library for all pages  
**Status:** ✅ Complete

| Component | File | Description |
|-----------|------|-------------|
| `Modal` | `components/ui/Modal.tsx` | Generic dialog, size variants (sm/md/lg/xl), Escape-to-close |
| `Badge` | `components/ui/Badge.tsx` | 7 color variants + `statusVariant()` helper |
| `Spinner` | `components/ui/Spinner.tsx` | Animated loader, size prop |
| `Pagination` | `components/ui/Pagination.tsx` | page/perPage/total/onPage |
| `ConfirmDialog` | `components/ui/ConfirmDialog.tsx` | Wraps Modal with cancel + destructive confirm |
| `SearchInput` | `components/ui/SearchInput.tsx` | Controlled search with magnifier icon |
| `EmptyState` | `components/ui/EmptyState.tsx` | Icon, title, message, optional action button |

CSS utility added: `.input` class in `globals.css` (Tailwind @apply for dark-theme form inputs)

---

## Phase 1: Products & Inventory
**Goal:** Full product CRUD with categories; stock tracking ready  
**Status:** ✅ Complete

### Delivered
- [x] Products list — searchable, sortable DataTable with pagination (`Products.tsx`)
- [x] Product CRUD — create / edit form with categories, SKU, barcode, pricing fields
- [x] In-line Category management modal (add/delete categories)
- [x] Inventory transactions table — date-range filter, stock movement history (`Inventory.tsx`)
- [x] Low-stock badge indicator
- [x] Stock adjustment modal (reason, quantity delta)

### Technical Notes
- Money stored as integers (paisa). UI uses `parseAmount()` / `formatAmount()` / `formatCurrency()`
- Product price field on server: `sellingPrice` (not `salePrice`)

---

## Phase 2: Suppliers & Purchase Invoices
**Goal:** Full purchase cycle working  
**Status:** ✅ Complete

### Delivered
- [x] Suppliers list with search, pagination, CRUD (`Suppliers.tsx`)
- [x] Purchase invoice list with pagination (`Purchases.tsx`)
- [x] Purchase invoice create form — line-item table using `useFieldArray`
- [x] Product search dropdown per line (fetches live from `products.list`)
- [x] Line totals: quantity × costPrice − discount, with basis-point tax
- [x] Invoice total auto-calculated

### Technical Notes
- `invoiceLineItemSchema` uses `costPrice` for purchase invoices
- Tax stored as basis points: `Math.round(pct * 100)`

---

## Phase 3: Customers & Sale Invoices
**Goal:** Full sales cycle  
**Status:** ✅ Complete

### Delivered
- [x] Customers list with search, pagination, CRUD; `customerType` (retail/wholesale/vip) (`Customers.tsx`)
- [x] Sale invoice list with pagination (`Sales.tsx`)
- [x] Sale invoice create form — line items with product search
- [x] Cash received / change display
- [x] `sellingPrice` field correctly mapped (not `salePrice`)

### Bug Fix
- `createSaleInvoiceSchema` has no `shippingCost` — removed from submit mapping
- Product autocomplete used `p.salePrice` (wrong) → fixed to `p.sellingPrice`

---

## Phase 4: Reports & Analytics
**Goal:** Overview dashboard + tabbed date-range reports  
**Status:** ✅ Complete

### Delivered
- [x] Dashboard KPI cards: Revenue, Purchases, Gross Profit, Invoice Count (`Dashboard.tsx`)
- [x] Sales Trend area chart using `recharts` — `reports.salesTrend` returns `{ date, revenue, count }[]`
- [x] Reports page with 4 tabs: Overview, Sales, Purchases, Expenses (`Reports.tsx`)
- [x] Overview tab: KPI summary cards + area chart + top-products table
- [x] Sales / Purchases tabs: date-filter + invoice table with total
- [x] Expenses tab: date-filter + category bar chart + expense rows

### API Field Name Fixes
| Wrong | Correct | Where |
|-------|---------|-------|
| `dateFrom/dateTo` | `from/to` | reports + expenses queries |
| `data.salesTotal` | `data.totalRevenue` | dashboard KPI |
| `r.period/sales` | `r.date/revenue` | salesTrend chart |
| `p.revenue` | `p.totalRevenue` | topProducts table |
| `categories.list({ page:1 })` | `categories.list()` — no input | expenses category query |

---

## Phase 5: Settings & Users
**Goal:** Settings complete; user management  
**Status:** ✅ Complete

### Delivered
- [x] Settings page — tabbed (Business Profile, Invoice Settings, Preferences) (`Settings.tsx`)
- [x] Business profile form: name, address, phone, email, TRN, currency, footer
- [x] Invoice settings: prefix, next number, terms
- [x] Users list with role badges and active/inactive toggle (`Users.tsx`)
- [x] Create user modal — username, full name, email, role, password
- [x] Reset password modal
- [x] Toggle active / inactive

---

## Phase 6: Expenses
**Goal:** Expense tracking with categories  
**Status:** ✅ Complete

### Delivered
- [x] Expenses list — date-range filter, client-side category filter, pagination (`Expenses.tsx`)
- [x] Add expense modal — description, amount, category, date, payment method, reference
- [x] Expense categories panel — list + add new
- [x] `createExpenseSchema` fields: `paidAt` (not `expenseDate`), `method` (not `paymentMethod`), no `notes`

---

## TypeScript Status (final)

| Package | Errors |
|---------|--------|
| `@tradebook/shared` | ✅ 0 |
| `@tradebook/server` | ✅ 0 |
| `@tradebook/renderer` | ✅ 0 |

All pages implemented. Typecheck clean across all packages.

---

## Build Fix (Session 2)
**Issue:** `npm run dev` and `npm run build` failing  
**Status:** ✅ Fixed

### Root Causes & Fixes

| # | Error | Root Cause | Fix |
|---|-------|-----------|-----|
| 1 | `Could not load .../shared/src/index.ts/trpc/router` | Vite alias pointed to a **file** (`../shared/src/index.ts`); subpath imports like `@tradebook/shared/trpc/router` appended to that file path | Changed alias target to **directory** `../shared/src` in both `electron.vite.config.ts` and `renderer/vite.config.ts` |
| 2 | `index.html not found in /src/renderer` | electron-vite v2.3 with custom `root` requires explicit `rollupOptions.input` | Added `build.rollupOptions.input: resolve(__dirname, '../renderer/index.html')` to renderer section |
| 3 | Port 3000 already in use | Previous server process still running | Not a code error; kill process or use `dev:web` |

### Rule: Vite alias must point to directory for packages with subpath imports

---

## Phase 7: Payments, Detail Pages, Ledgers & POS
**Goal:** Invoice detail views, payment recording, customer/supplier ledgers, POS  
**Status:** ✅ Complete

### Delivered

#### Backend — Payments Router (`packages/shared/src/trpc/routers/payments.ts`)
- [x] `payments.listBySale({ invoiceId })` — list payments for a sale invoice
- [x] `payments.listByPurchase({ invoiceId })` — list payments for a purchase invoice
- [x] `payments.create(createPaymentSchema)` — record new payment; auto-updates invoice `amountPaid` and `status` ('paid' / 'partial' / 'unpaid')
- [x] Added `payments: paymentsRouter` to `appRouter` in `router.ts`

**`createPaymentSchema` fields:** `referenceType` (`'sale'|'purchase'`), `referenceId`, `amount` (integer paisa), `method` (`'cash'|'card'|'bank_transfer'|'cheque'|'credit_note'`), `paidAt` (YYYY-MM-DD), `reference`, `notes`

#### Sale Invoice Detail (`pages/sales/SaleDetail.tsx` — route `/sales/:id`)
- [x] Full invoice header with back navigation
- [x] 3 summary cards: Total / Amount Paid / Balance
- [x] Line items table with subtotals and discounts/tax tfoot
- [x] Payment history sidebar with method badge
- [x] Record Payment modal (amount, method, date, reference)
- [x] Cancel invoice with ConfirmDialog
- [x] Print button

#### Purchase Invoice Detail (`pages/purchases/PurchaseDetail.tsx` — route `/purchases/:id`)
- [x] Mirrors SaleDetail but uses `purchaseInvoices.byId` + `payments.listByPurchase`
- [x] Shows `costPrice` and `shippingCost` row in tfoot

#### Customer Ledger (`pages/customers/CustomerLedger.tsx` — route `/customers/:id/ledger`)
- [x] Customer info panel (phone, email, address)
- [x] 3 summary cards: Total Billed / Total Paid / Outstanding
- [x] Invoice table with links to `/sales/:id`
- [x] tfoot totals row

#### Supplier Ledger (`pages/suppliers/SupplierLedger.tsx` — route `/suppliers/:id/ledger`)
- [x] Mirrors CustomerLedger for purchase invoices
- [x] Links to `/purchases/:id`

#### Backup & Restore (`pages/settings/Backup.tsx` — route `/settings/backup`)
- [x] Warning banner (desktop-only)
- [x] Create Backup button → `trpc.backup.create`
- [x] Backup list from `trpc.backup.list`
- [x] Restore input (file path) + confirm → `trpc.backup.restore`
- [x] Settings.tsx: "Backup & Restore" navigation button → `/settings/backup`

#### POS Mode (`pages/pos/POS.tsx` — route `/pos`)
- [x] Product search grid (2–4 col responsive)
- [x] Cart sidebar (320px) with quantity controls (+/−/×)
- [x] Checkout modal with cash input + change display
- [x] Confirm Sale → `trpc.saleInvoices.create` with `invoiceType: 'pos'`
- [x] Sidebar: POS nav item with `Monitor` icon

#### Navigation Updates
- [x] `Sales.tsx` — Added `Eye` (view) link per invoice row → `/sales/:id`
- [x] `Purchases.tsx` — Added `Eye` (view) link per invoice row → `/purchases/:id`
- [x] `Customers.tsx` — Added `BookOpen` (ledger) button per row → `/customers/:id/ledger`
- [x] `Suppliers.tsx` — Added `BookOpen` (ledger) button per row → `/suppliers/:id/ledger`
- [x] `App.tsx` — All new routes registered with lazy imports

### TypeScript Fixes in New Pages
| Error | Fix |
|-------|-----|
| `<Spinner size="lg" />` | `Spinner` only accepts `size?: number`; changed to `size={32}` |
| `<Badge variant=...>{children}</Badge>` | `Badge` uses `label` prop not children; changed to `label={...}` |
| `<Badge variant="info">` | `"info"` not a valid Variant; changed to `"blue"` |
| `<ConfirmDialog onClose={...}>` | Prop is `onCancel` not `onClose` |
| `supplier.contactPerson` | Field doesn't exist on supplier type; removed |

---

---

## Electron Runtime Errors Fix (Session 3)
**Status:** ✅ Fixed

| # | Error | Root Cause | Fix |
|---|-------|-----------|-----|
| 1 | `Could not dynamically require "@libsql/win32-x64-msvc"` | electron-vite was bundling `@libsql/client` (native module) — its dynamic `require('@libsql/${platform}-${arch}')` fails inside rollup bundle | Added `externalizeDepsPlugin({ exclude: ['@tradebook/shared'] })` to both `main` and `preload` sections of `electron.vite.config.ts`; `exclude` keeps the filesystem-aliased shared package bundled while all real node_modules load at runtime |
| 2 | `You're trying to use @trpc/server in a non-server environment` | `shared/src/index.ts` had `export { appRouter }` (value export), which pulled `router.ts → init.ts → @trpc/server` into the renderer bundle; `@trpc/server` runs `initTRPC.create()` at the top level which throws in a browser | Changed to `export type { AppRouter }` only (type-erased at compile time, zero runtime footprint) |

**Key rules learned:**
- `externalizeDepsPlugin` `exclude` list = packages that should still be bundled (because they are filesystem aliases, not real node_modules)
- `@trpc/server/observable` subpath has NO server environment guard — safe to import in renderer
- Even with tree-shaking, top-level side effects (`const t = initTRPC...create()`) survive; removing the value export from the barrel is the correct fix

---

## Phase 8: Advanced Reports
**Status:** ✅ Complete

### Backend — 6 New Report Procedures (`packages/shared/src/trpc/routers/reports.ts`)

| Procedure | Input | Output Summary |
|-----------|-------|---------------|
| `reports.profitAndLoss` | `{ from, to }` | `revenue`, `cogs`, `discounts`, `taxCollected`, `grossProfit`, `totalExpenses`, `netProfit`, `invoiceCount`, `monthlyBreakdown[]` |
| `reports.customerAging` | — | Sale invoices with status `confirmed\|partial`, enriched with `balance`, `daysOverdue`, `bucket` (`current\|1-30\|31-60\|61-90\|90+`) |
| `reports.supplierAging` | — | Same for purchase invoices |
| `reports.inventoryValuation` | — | Products with category, `stockValue` (qty × costPrice), `retailValue` (qty × sellingPrice), `isLowStock` |
| `reports.lowStock` | — | Products where `quantity <= minStock` |
| `reports.taxCollected` | `{ from, to }` | Grouped by (product, sku, taxRate): `rows[]`, `totalTax`, `totalSales` |

### Frontend — 4 New Report Tabs (`packages/renderer/src/pages/reports/Reports.tsx`)

| Tab | Component | Key Features |
|-----|-----------|-------------|
| P & L | `PLTab` | Date-range, income statement (Revenue → COGS → Gross Profit → Expenses → Net Profit), monthly bar chart |
| Aging | `AgingTab` | Toggle Customer (AR) / Supplier (AP); bucket summary cards; detailed invoice table with overdue days |
| Inventory | `InventoryTab` | Toggle All / Low Stock; KPI cards; table with cost vs retail value; tfoot totals |
| Tax | `TaxTab` | Date-range; KPI bar; table grouped by product/rate; tfoot summary |

Tab type expanded from `'overview'|'sales'|'purchases'|'expenses'` to 8 tabs (added `'pl'|'aging'|'inventory'|'tax'`).

### Error Boundaries (`packages/renderer/src/components/ui/ErrorBoundary.tsx`)
- [x] `ErrorBoundary` class component with `getDerivedStateFromError`, `componentDidCatch`, and a "Try again" button fallback
- [x] All 18 lazy-loaded routes in `App.tsx` wrapped with `<ErrorBoundary>`

---

## Remaining / Future Work

### Products & Inventory (Advanced)
- [x] SKU auto-generation — `products.nextSku` procedure + "refresh" button in product form ✅
- [ ] Barcode generation + label printing (ZPL/PDF) — *deferred (requires printer driver integration)*
- [x] Bulk CSV import — `products.bulkImport` procedure + "Import CSV" modal with preview ✅

### Purchase & Sales (Advanced)
- [x] Stock auto-updated on sale confirm — **already implemented** ✅
- [ ] Return / credit note — *deferred (requires schema migration)*

### Reports (Advanced)
- [ ] PDF engine (A4, business header, summary cards) — *deferred (requires react-pdf or similar)*
- [x] CSV export for every report — `downloadCsv()` utility + export button on all 8 tabs ✅
- [x] Daily Cash summary report — `reports.dailyCash` procedure + **Daily Cash** tab ✅
- [x] Balance Sheet — `reports.balanceSheet` procedure + **Balance Sheet** tab ✅

### Settings & Platform
- [x] Branches management — `branches` tRPC router (CRUD) + `pages/settings/Branches.tsx` ✅
- [x] Audit log viewer — `auditLogs` tRPC router + `pages/settings/AuditLog.tsx` (with purge) ✅

### Polish & i18n
- [x] Keyboard shortcuts + `?` help overlay — `components/ui/KeyboardShortcuts.tsx` ✅
- [x] Command palette (`Ctrl+K`) — `components/ui/CommandPalette.tsx` ✅
- [ ] i18n (react-i18next) — *deferred*
- [x] Loading skeletons — `components/ui/Skeleton.tsx` (Skeleton, TableSkeleton, CardSkeleton) ✅

---

## Session 5: Remaining Features (March 2026)
**Status:** ✅ Complete

### Backend — New tRPC Procedures

#### `products.ts` — 2 new procedures
| Procedure | Description |
|-----------|-------------|
| `products.nextSku({ prefix })` | Returns next sequential SKU like `PRD-001`, `PRD-002` |
| `products.bulkImport(rows[])` | Bulk-inserts from CSV data; skips duplicate SKUs; returns `{ created, skipped, total }` |

#### `reports.ts` — 2 new procedures
| Procedure | Input | Output |
|-----------|-------|--------|
| `reports.dailyCash({ date })` | Single date (YYYY-MM-DD) | Sales total, cash received, change given, expenses, net cash, transaction + expense detail lists |
| `reports.balanceSheet()` | — | Assets (inventory, receivables, opening balances), liabilities (payables, opening balances), equity |

#### New Routers
| File | Procedures |
|------|-----------|
| `routers/branches.ts` | `list`, `byId`, `create`, `update`, `delete`, `setDefault` |
| `routers/audit-logs.ts` | `list` (paginated, filters: from/to/action/entity/userId), `purge` (admin) |

`router.ts` updated: added `branches` and `auditLogs` routers.

### Frontend — New Pages

| Page | Route | Features |
|------|-------|---------|
| `pages/settings/Branches.tsx` | `/settings/branches` | Card grid of branches, create/edit modal, set-default star button, delete protection for default |
| `pages/settings/AuditLog.tsx` | `/settings/audit-log` | Paginated table, action/entity filters, color-coded action badges, purge old logs modal |

### Frontend — Updated Pages

| Page | Changes |
|------|---------|
| `pages/reports/Reports.tsx` | +2 new tabs (Daily Cash, Balance Sheet), CSV export button on all 8 tabs, scrollable tab bar |
| `pages/products/Products.tsx` | SKU auto-generate button (calls `nextSku`), "Import CSV" modal with file picker + preview + validation |
| `pages/settings/Settings.tsx` | Added nav links for Branches, Users, Audit Log, Backup |
| `App.tsx` | Lazy routes for `Branches` + `AuditLog`; global `Ctrl+K` / `?` key handler; `CommandPalette` + `KeyboardShortcuts` overlays |

### Frontend — New UI Components

| Component | Description |
|-----------|-------------|
| `components/ui/Skeleton.tsx` | `Skeleton`, `TableSkeleton`, `CardSkeleton` — animated pulse placeholders |
| `components/ui/KeyboardShortcuts.tsx` | `?` overlay listing all shortcuts grouped by category |
| `components/ui/CommandPalette.tsx` | `Ctrl+K` fuzzy-search command palette; 17 commands; keyboard navigation |
| `utils/csvExport.ts` | `downloadCsv(data, filename)` — client-side CSV generation and download |

### TypeScript Status (Session 5 Final)

| Package | Errors |
|---------|--------|
| `@tradebook/shared` | ✅ 0 |
| `@tradebook/server` | ✅ 0 |
| `@tradebook/renderer` | ✅ 0 |
| `@tradebook/desktop` | ✅ 0 |

Renderer Vite build: ✅ succeeds in ~10s

---

## Session 4: Runtime Fixes (March 27, 2026)
**Status:** ✅ Fixed

### Issue 1 — Login Validation Error (Web)
**Symptom:** `[{ "code": "invalid_type", "path": ["username"], "message": "Required" }, ...]` on login  
**Root Cause:** Custom `buildHttpLink` in `platform.ts` sent `{ 0: { json: input } }` (batch envelope) to `/trpc/auth.login` **without** `?batch=1`. The `fetchRequestHandler` tried to extract `{ json: rawInput }` from the root — finding only `"0"` as the key, making `username` and `password` undefined.  
**Fix:** Replaced hand-rolled `buildHttpLink` with `httpBatchLink` from `@trpc/client`. It correctly POSTs to `/trpc/<path>?batch=1` with `{"0":{"json":{...}}}` that `fetchRequestHandler` recognises as batch.

### Issue 2 — Electron Broken UI (All Tailwind Classes Missing)
**Symptom:** App showed raw unstyled HTML — no dark theme, no layout, no colours.  
**Root Cause:** `electron-vite dev` CWD = `packages/desktop`. Tailwind PostCSS auto-detects `tailwind.config.js` from CWD — not found there → empty config → zero utility classes generated.  
**Diagnostic:** `warn - The 'content' option in your Tailwind CSS configuration is missing or empty.`  
**Fix:** Added explicit `css.postcss.plugins` to the renderer section of `electron.vite.config.ts` with the absolute path to `packages/renderer/tailwind.config.js`. Added `tailwindcss` + `autoprefixer` as devDependencies in desktop.

### Issue 3 — `@tradebook/shared` Missing Subpath Exports
**Symptom:** `ERR_PACKAGE_PATH_NOT_EXPORTED` for `/trpc/router`, `/trpc/context`, `/schema/tables` in strict Node.js resolution.  
**Fix:** Added missing entries to `shared/package.json` `exports`:  
`./trpc/router`, `./trpc/context`, `./trpc/init`, `./schema/tables`, `./schema/validators`

### Files Changed
| File | Change |
|------|--------|
| `packages/renderer/src/platform.ts` | Replaced custom `buildHttpLink` with `httpBatchLink` from `@trpc/client` |
| `packages/desktop/electron.vite.config.ts` | Added `css.postcss` with explicit Tailwind config path |
| `packages/desktop/package.json` | Added `tailwindcss` and `autoprefixer` devDependencies |
| `packages/shared/package.json` | Added 5 missing subpath export entries |

### Login Credentials (first run)
- **Username:** `admin` — **Password:** `admin123`
- Created automatically on first `initDb()` if no users exist  
- Both web (http://localhost:3000) and Electron DB seed independently

---

## Dependency & Tooling Notes

| Item | Version | Notes |
|------|---------|-------|
| TypeScript | 5.9.3 | strict + `noUncheckedIndexedAccess` |
| Electron | 33.4.11 | contextIsolation + sandbox |
| Vite | 6.4.1 | electron-vite has unmet peer warning (non-blocking) |
| tRPC | 11.15.1 | `@trpc/server`, `@trpc/client`, `@trpc/react-query` |
| Drizzle ORM | 0.38.4 | libsql dialect |
| React | 18.3.1 | |
| Tailwind CSS | 3.4 | |
| Zustand | 5.x | with `persist` middleware |
| `bcryptjs` | CJS module | must use default import in ESM context |
| `jose` | ESM | JWT for web server |
| `date-fns` | added to shared | not in original plan deps |
| `drizzle-kit` | 0.29.x | added to workspace root for `db:generate` script |

---

## Audit Session: Full Test Coverage (April 2026)
**Status:** ✅ Complete — All testable phases done

### Final Coverage

| Package | Test Files | Tests | Framework |
|---------|-----------|-------|-----------|
| `@tradebook/shared` | 20 | 265 | Vitest (node) |
| `@tradebook/renderer` | 28 | 187 | Vitest (jsdom) + Testing Library |
| `@tradebook/desktop` | 1 | 13 | Vitest (node) |
| **TOTAL** | **49** | **465** | |

### Phase 3: Electron Main Process Tests ✅ 13 tests

**New file**: `packages/desktop/src/__tests__/bootstrap.test.ts`  
**New file**: `packages/desktop/vitest.config.ts`

Key patterns:
- `vi.mock('electron', () => ({ app: { getPath: vi.fn(), isPackaged: false }, ipcMain: { handle: vi.fn() } }))`
- Set `NODE_ENV=test` — adapter.ts uses `:memory:` SQLite when test env
- Vitest alias: regex pattern `@tradebook/shared/(.+)` → `../shared/src/$1.ts` to handle all subpath imports
- Tests: DB init, session store CRUD, IPC handler registration, valid/invalid procedure calls, auth guard

### Phase 5: PDF Generation Tests ✅ 11 tests

**New file**: `packages/renderer/src/utils/__tests__/pdfExport.test.ts`

Key patterns:
- `vi.hoisted()` to create mock constructor BEFORE `vi.mock` hoisting runs (arrow functions cannot be constructors)
- Regular function (`function MockJsPDF()`) as constructor, NOT arrow function
- Mock tracks `save()`, `addImage()`, `setDrawColor()` calls
- Tests: no-throw, filename has invoiceNo, slate-100 draw color, slate-300 separator line, logo addImage called/not-called

### Key Lessons Learned

| Issue | Root Cause | Fix |
|-------|-----------|-----|
| `vi.fn(() => makeDoc())` not a constructor | Arrow functions can't use `new` | Use `vi.hoisted()` + regular `function MockJsPDF()` |
| Desktop vitest: `Cannot find package '@tradebook/shared/schema/tables'` | Subpath imports need regex alias | `find: /^@tradebook\/shared\/(.+)$/, replacement: ../shared/src/$1.ts` |
| `auth.session` returns null (not throw) | It's a public procedure — returns `ctx.user` which is null | Test auth with `users.list` (adminProcedure) instead |
