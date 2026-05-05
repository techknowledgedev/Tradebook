# TradeBook Full Codebase Audit

Audited: 2026-05-04  
Scope: Database/ORM, tRPC API, authentication/security, React frontend, Electron desktop, business logic, code quality

## Executive Summary

TradeBook has a solid TypeScript foundation, shared Zod validators, lazy-loaded React routes, transaction coverage on the highest-risk invoice/payment flows, and integer paisa storage for monetary values. The remaining top risks are branch/tenant isolation gaps, financial write paths that still allow overpayment or cross-branch access by ID, and a web auth model that stores bearer tokens in localStorage while the refresh-token helper is not actually wired into a cookie rotation flow. The database schema is SQLite/LibSQL-oriented and has almost no explicit secondary indexes, so reports and list screens will slow down as invoice, product, and audit-log volume grows. Electron is mostly hardened (`contextIsolation`, `sandbox`, `nodeIntegration: false`), but backup restore and some IPC entry points trust renderer-supplied identifiers or payloads too much. Recommended priority order: fix branch isolation and branch assignment, harden auth token storage/refresh, add missing financial validation, add indexes, then close frontend i18n/accessibility gaps.

## Critical Issues - Fix Immediately

### CRIT-1 - Branch users can read, update, or delete records by ID outside their branch

- Severity: CRITICAL
- Files and lines:
  - `packages/shared/src/trpc/routers/sale-invoices.ts:34`
  - `packages/shared/src/trpc/routers/sale-invoices.ts:145`
  - `packages/shared/src/trpc/routers/purchase-invoices.ts:36`
  - `packages/shared/src/trpc/routers/purchase-invoices.ts:131`
  - `packages/shared/src/trpc/routers/payments.ts:9`
  - `packages/shared/src/trpc/routers/payments.ts:23`
- Description: List endpoints add `ctx.user.branchId` filters, but `byId`, `delete`, and payment endpoints only filter by the caller-supplied invoice ID. A cashier assigned to Branch A can request or mutate Branch B invoices if they know or guess IDs.
- Proof of concept: Log in as a user with `branchId = 1`, then call `saleInvoices.byId({ id: <branch-2-invoice-id> })`; the query at `sale-invoices.ts:38-39` only checks `id` and `deletedAt`.
- Recommended fix:

```ts
const branchGuard =
  ctx.user.branchId !== null ? eq(saleInvoices.branchId, ctx.user.branchId) : undefined

const [invoice] = await ctx.db
  .select()
  .from(saleInvoices)
  .where(and(eq(saleInvoices.id, input.id), isNull(saleInvoices.deletedAt), branchGuard))
  .limit(1)
```

Apply the same guard before payment listing/creation and purchase invoice by-ID/delete flows.

### CRIT-2 - New sales and purchases are not assigned to the authenticated user's branch

- Severity: CRITICAL
- Files and lines:
  - `packages/shared/src/schema/validators.ts:175`
  - `packages/shared/src/trpc/routers/sale-invoices.ts:75`
  - `packages/shared/src/trpc/routers/purchase-invoices.ts:64`
- Description: The create schemas do not accept a branch, and the insert payload spreads `header` without setting `branchId`. Branch-scoped users therefore create invoices with `branch_id = NULL`, which makes those invoices visible to global/owner reports and invisible to non-owner branch filters.
- Proof of concept: A Branch A cashier creates a POS sale. `createSaleInvoiceSchema` has no `branchId`, and the insert at `sale-invoices.ts:75-83` does not set one, so `sale_invoices.branch_id` remains null.
- Recommended fix:

```ts
const branchId = ctx.user.branchId
if (branchId === null) {
  throw new TRPCError({ code: 'BAD_REQUEST', message: 'Select a branch before creating an invoice' })
}

const [invoice] = await tx.insert(saleInvoices).values({
  ...header,
  branchId,
  invoiceNo: `TEMP-${randomUUID()}`,
  subtotal,
  discountAmount,
  taxAmount,
  total,
  amountPaid,
  createdBy: ctx.user.id,
}).returning()
```

For owner/admin users, accept a branch picker but validate the requested branch server-side.

### CRIT-3 - Invoice creation allows overpayment before the payment router's cap runs

- Severity: CRITICAL
- Files and lines:
  - `packages/shared/src/trpc/routers/sale-invoices.ts:70`
  - `packages/shared/src/trpc/routers/sale-invoices.ts:126`
  - `packages/shared/src/trpc/routers/purchase-invoices.ts:60`
  - `packages/shared/src/trpc/routers/purchase-invoices.ts:112`
- Description: `payments.create` caps payment amount, but invoice creation writes `amountPaid` directly. A client can submit `amountPaid > total`; the invoice is marked paid and a payment row is inserted for the inflated amount.
- Proof of concept: Call `saleInvoices.create` with one item totaling 10000 paisa and `amountPaid: 999999`. Line 70 keeps `999999`, line 71 marks it paid, and line 127 inserts that payment.
- Recommended fix:

```ts
if (amountPaidInput > total) {
  throw new TRPCError({
    code: 'BAD_REQUEST',
    message: `Payment exceeds invoice total. Outstanding: ${total}`,
  })
}
const amountPaid = Math.min(amountPaidInput, total)
```

Use the same validation in purchase invoice creation.

### CRIT-4 - Web auth stores bearer tokens in localStorage and has no refresh-token rotation

- Severity: CRITICAL
- Files and lines:
  - `packages/renderer/src/stores/auth.store.ts:14`
  - `packages/renderer/src/stores/auth.store.ts:28`
  - `packages/server/src/auth/jwt.ts:27`
  - `packages/server/src/index.ts:66`
- Description: Access tokens are persisted in Zustand localStorage under `tradebook-auth`. `signRefreshToken` exists but no endpoint issues it, stores it in an httpOnly cookie, or rotates it. Logout is effectively client-side only.
- Proof of concept: Any XSS or malicious browser extension can read `localStorage['tradebook-auth']` and replay the bearer token until expiry.
- Recommended fix:

```ts
// Login handler should return only user/access token, and set refresh as cookie.
setCookie(c, 'refresh_token', refreshToken, {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'Strict',
  path: '/trpc/auth.refresh',
})
```

Add `auth.refresh` with one-time token rotation backed by a DB table, and stop persisting bearer tokens in localStorage for web.

## Medium Issues - Fix Before Next Release

### MED-1 - Reports use request-supplied branch filters and omit branch filtering in several places

- Severity: MEDIUM
- Files and lines: `packages/shared/src/trpc/routers/reports.ts:17`, `reports.ts:31`, `reports.ts:41`, `reports.ts:63`, `reports.ts:125`, `reports.ts:170`, `reports.ts:204`, `reports.ts:326`
- Description: Report procedures trust `input.branchId` instead of deriving allowed branch scope from `ctx.user.branchId`; expenses and aging reports do not consistently filter by branch at all.
- Recommended fix: Create a helper like `resolveBranchFilter(ctx, input.branchId)` that allows owners to choose a branch and forces branch users to their session branch. Apply it to sales, purchases, expenses, aging, tax, inventory, and cash reports.

### MED-2 - Product and customer/supplier entities are not branch-isolated

- Severity: MEDIUM
- Files and lines: `packages/shared/src/trpc/routers/products.ts:16`, `products.ts:42`, `customers.ts:14`, `customers.ts:34`, `packages/shared/src/schema/tables.ts:123`
- Description: `products.branchId` exists, but list/create/update/delete ignore it. Customers and suppliers have no branch column at all, so branch-specific customer lists or credit exposure cannot be enforced.
- Recommended fix: Decide whether products/customers/suppliers are global or branch-owned. If branch-owned, add branch columns and filter all CRUD paths by session branch.

### MED-3 - Stock is global, not per branch

- Severity: MEDIUM
- Files and lines: `packages/shared/src/schema/tables.ts:112`, `tables.ts:123`, `packages/shared/src/trpc/routers/sale-invoices.ts:110`, `purchase-invoices.ts:95`
- Description: Product quantity is a single global column. `inventoryTransactions.branchId` exists, but stock deduction/addition updates only `products.quantity`, so multi-branch inventory can be double-counted or depleted by another branch.
- Recommended fix: Introduce `product_stock(product_id, branch_id, quantity, reserved_qty)` and update invoice, purchase, adjustment, valuation, and low-stock queries to operate per branch.

### MED-4 - No explicit secondary indexes on high-volume financial tables

- Severity: MEDIUM
- Files and lines: `packages/shared/src/schema/tables.ts:180`, `tables.ts:226`, `tables.ts:279`, `tables.ts:293`, `tables.ts:417`
- Description: The schema defines tables without `index(...)` callbacks. Queries repeatedly filter/order by `branchId`, `invoiceDate`, `deletedAt`, `status`, `referenceType/referenceId`, `productId`, and `createdAt`; these will become full scans.
- Recommended fix: Add indexes such as `(branch_id, deleted_at, invoice_date)`, `(customer_id)`, `(supplier_id)`, `(reference_type, reference_id)`, `(product_id, created_at)`, and `(entity, created_at)`.

### MED-5 - Desktop migration patches swallow all ALTER TABLE failures

- Severity: MEDIUM
- File and line: `packages/desktop/src/db/adapter.ts:158`
- Description: `await client.execute(stmt).catch(() => {})` ignores every error, not just duplicate-column errors. A syntax error, locked database, or permission issue can leave a partially migrated app with no visible failure.
- Recommended fix: Inspect error codes/messages and only ignore expected duplicate-column cases; log and rethrow all other errors.

### MED-6 - Docker image runs as root

- Severity: MEDIUM
- Files and lines: `Dockerfile:30`, `Dockerfile:49`
- Description: The production image never creates or switches to a non-root user.
- Recommended fix: Add a non-root `tradebook` user, chown `/app` and `/data`, then `USER tradebook`.

### MED-7 - Google Drive restore does not validate the downloaded DB before restart

- Severity: MEDIUM
- File and lines: `packages/desktop/src/main/index.ts:540`, `index.ts:550`
- Description: Restore writes arbitrary downloaded bytes to `tradebook.restore.db` and restarts. A corrupted or wrong file can brick the local DB flow on next launch.
- Recommended fix: Open the buffer as a temporary SQLite/LibSQL database, verify expected tables and migration metadata, then schedule restore.

### MED-8 - Electron opens arbitrary HTTP URLs from renderer-created windows

- Severity: MEDIUM
- File and lines: `packages/desktop/src/main/index.ts:89`, `index.ts:91`
- Description: `setWindowOpenHandler` allows any `http:` or `https:` URL to open externally. If renderer content is ever compromised, this enables phishing or unsafe external navigation.
- Recommended fix: Allow-list trusted hosts or block `http:` entirely except localhost development URLs.

### MED-9 - i18n only loads English and Hindi while settings expose Urdu and Arabic

- Severity: MEDIUM
- Files and lines: `packages/renderer/src/i18n/index.ts:9`, `packages/shared/src/schema/validators.ts:45`
- Description: Settings allow `ur` and `ar`, but `i18n` resources only include `en` and `hi`; there is also no `dir="rtl"` handling.
- Recommended fix: Add Urdu/Arabic bundles and update `document.documentElement.dir` when language is `ur` or `ar`.

### MED-10 - POS client totals intentionally ignore GST and can diverge from saved invoice totals

- Severity: MEDIUM
- Files and lines: `packages/renderer/src/pages/pos/POS.tsx:137`, `POS.tsx:160`, `packages/shared/src/utils/money.ts:85`
- Description: POS displays/submits taxRate `0` and computes `cartTotal = subtotal - discount`. If product-level tax is expected, the user sees one total while server-side invoice logic can support another.
- Recommended fix: Include product tax rate in the POS cart, use the shared `calcLineTotals` helper, and display tax breakdown before checkout.

### MED-11 - CSV import uses naive comma splitting

- Severity: MEDIUM
- File and lines: `packages/renderer/src/pages/customers/Customers.tsx:90`, `Customers.tsx:94`
- Description: `line.split(',')` breaks quoted names/addresses containing commas and can mis-map customer data.
- Recommended fix: Use a CSV parser such as Papa Parse and validate parsed rows before mutation.

### MED-12 - Settings exposes sensitive configuration broadly

- Severity: MEDIUM
- Files and lines: `packages/shared/src/schema/tables.ts:72`, `packages/shared/src/trpc/routers/settings.ts:26`
- Description: Settings contain `smsApiKey`, bank account details, and Google client ID. The `settings.get` procedure is protected, but not role-filtered.
- Recommended fix: Return redacted fields to cashier/viewer roles or split public display settings from admin-only secrets.

## Low Issues / Code Quality

### LOW-1 - Several comments encode previous audit IDs instead of explaining current behavior

- Severity: LOW
- Files: `packages/shared/src/trpc/routers/*`
- Description: Comments like `CRIT-1` and `MED-5` are useful during remediation but noisy as permanent code comments.
- Recommended fix: Replace them with behavior-oriented comments or remove when code is self-explanatory.

### LOW-2 - Default fiscal year start is January, not India April-March

- Severity: LOW
- File and line: `packages/shared/src/schema/tables.ts:62`
- Description: The audit context says Indian-market accounting; default `fiscalYearStart` is `01-01`.
- Recommended fix: Use `04-01` as the India default or ask during onboarding.

### LOW-3 - Server logs reveal database URL

- Severity: LOW
- File and line: `packages/server/src/db/adapter.ts:32`
- Description: Startup logs print the full database URL. This is mostly safe for local file URLs but risky if remote LibSQL credentials are embedded.
- Recommended fix: Log provider/type and redacted path/host only.

### LOW-4 - Hardcoded English UI strings remain across pages

- Severity: LOW
- Files: `packages/renderer/src/pages/*`
- Description: Many headings, toast messages, buttons, and empty states are literal English strings despite i18n support.
- Recommended fix: Move user-facing strings into translation files module by module.

### LOW-5 - Icon-only buttons lack accessible labels in list rows

- Severity: LOW
- Example file and lines: `packages/renderer/src/pages/customers/Customers.tsx:185`, `Customers.tsx:186`
- Description: Edit/delete icon buttons do not include `aria-label`, making screen-reader and keyboard workflows unclear.
- Recommended fix: Add labels such as `aria-label="Edit customer"` and `aria-label="Delete customer"`.

## Missing Features / Business Logic Gaps

- Double-entry accounting is not implemented as a ledger; invoices, purchases, payments, and expenses do not post balanced accounting entries.
- Sale invoice edit/reconciliation is missing; deleted sales restore stock, but edited line quantities are not supported.
- Product stock transfers between branches are missing; current schema cannot reliably represent per-branch stock.
- Opening balances are stored on customers/suppliers, but aging reports query only invoices and do not include standalone opening balances.
- GST reporting lacks explicit IGST/interstate support; tax is stored as a single tax amount/rate per line, with no CGST/SGST/IGST split columns.
- Quotation stock reservation is not active even though `products.reservedQty` exists.
- Customer/supplier balances appear denormalized but are not consistently maintained by invoice/payment mutations.

## Performance Improvements

- Add database indexes for every branch/date/status/deletedAt filter. Estimated impact: high once invoices exceed 10k rows.
- Move aging bucket calculations into SQL and add branch/date filters. Estimated impact: high for long-running businesses.
- Virtualize large frontend tables or keep strict server pagination on every list screen. Estimated impact: medium for 500+ row views.
- Batch `bulkImport` existence checks instead of one query per row. Estimated impact: medium for CSV imports.
- Exclude large/blob fields from list queries if product images are added back to selected columns. Estimated impact: medium on slow desktop machines.

## Security Hardening Checklist

| Control | Status |
|---|---|
| Business data behind authenticated tRPC procedures | Yes, broadly |
| Server-side role enforcement | Partial: adminProcedure exists, but some financial mutations use protectedProcedure |
| Branch/tenant isolation | No: byId/delete/payment/report gaps remain |
| Zod validation | Mostly yes |
| Negative prices/quantities blocked | Mostly yes |
| Invoice creation overpayment blocked | No |
| Payment mutation overpayment blocked | Yes |
| Money stored as integer paisa | Yes |
| JWT secret hardcoded | No, server fails if missing/short |
| Short access-token default | Yes, 15m |
| Refresh token rotation | No |
| Web token storage in httpOnly cookie | No |
| Login rate limiting | Basic in-memory limiter |
| CORS wildcard avoided | Yes |
| Electron contextIsolation | Yes |
| Electron sandbox | Yes |
| Electron nodeIntegration disabled | Yes |
| External URL allow-listing | Partial |
| Backup restore validation | No |
| Docker non-root user | No |
| Structured production logging | No |

## Top 5 Premium Feature Recommendations

1. Branch-aware stock transfers and per-branch inventory valuation, because the schema already has branch concepts but needs operational inventory controls.
2. GST-ready invoice/tax reports with CGST, SGST, and IGST split, because Indian compliance is a core market differentiator.
3. Customer payment reminders over WhatsApp/SMS, because SMS settings and desktop share plumbing already exist.
4. Quotation stock reservation and expiry automation, because `reservedQty` and quotation status fields are already present.
5. Full audit timeline per invoice/customer, because `audit_logs` exists and can become a premium operational trace with relatively small UI work.

