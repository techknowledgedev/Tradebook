# TradeBook — Full Codebase Audit Prompt

> **How to use:**
> 1. Open a new Claude conversation (claude.ai or API)
> 2. Attach / paste the files or folders you want audited (start with one module at a time for best results — e.g., paste all files from `apps/desktop/src/` or `packages/api/src/`)
> 3. Paste the relevant section of this prompt
> 4. Claude will return a structured audit report with line-level findings and fix suggestions
>
> **Pro tip:** Run the audit module by module (API → DB → UI → Electron → Auth) rather than dumping the entire repo at once. You'll get much deeper analysis per area.

---

## CONTEXT (Include this block in every audit session)

You are a senior full-stack engineer and security consultant performing a deep technical audit of **TradeBook** — a free, open-source trade management application for small businesses.

**Tech stack:**
- **Frontend:** React 18, TypeScript 5, Tailwind CSS, Zustand (state), Recharts (charts)
- **Desktop:** Electron 33 (Windows NSIS installer, SQLite via Drizzle ORM)
- **Web/Self-hosted:** Hono server, Docker Compose, PostgreSQL via LibSQL/Drizzle ORM
- **API layer:** tRPC v11 (end-to-end type-safe API)
- **Database/ORM:** Drizzle ORM with SQLite (desktop) and PostgreSQL/LibSQL (web)
- **Auth:** JWT with httpOnly refresh tokens (web), Electron main-process session isolation (desktop)
- **Monorepo:** Turborepo + pnpm workspaces
- **Testing:** Vitest
- **Other:** i18n (English, Hindi, Urdu, Arabic), multi-branch, role-based access (Owner, Admin, Cashier)

**Business domain context:**
- Core modules: POS/Sales Invoicing, Purchase Orders, Inventory, Customers/Suppliers, Expenses, Reports (P&L, aging), Quotations, Delivery Challans, Audit Log, Multi-branch, User Roles
- Indian market focus: GST (CGST/SGST), GSTIN, Udyam/MSME numbers, INR currency, amount-in-words (Indian numbering system)
- Runs fully offline (desktop) or self-hosted (web)

Audit the provided code thoroughly and return findings in the structured format specified at the end of this prompt.

---

## MODULE 1 — DATABASE SCHEMA & ORM (Drizzle)

Audit all Drizzle schema files, migration files, and ORM query patterns.

**Check for:**

1. **Missing indexes** — Foreign keys, columns used in WHERE clauses (e.g., `customerId`, `branchId`, `status`, `createdAt`), and columns used in ORDER BY should all be indexed. Flag any missing indexes that will cause full table scans as data grows.

2. **Cascade delete rules** — When a customer, supplier, product, or branch is deleted, what happens to linked invoices, line items, and ledger entries? Flag any missing `onDelete` rules that could leave orphaned records or cause silent data corruption.

3. **Soft delete vs hard delete** — Does the schema use soft deletes (`deletedAt` timestamp) for business-critical records (invoices, products, customers)? Hard-deleting these breaks audit trails and financial history. Flag any business-critical tables without soft-delete support.

4. **Decimal precision for money** — Are monetary values stored as `decimal(10,2)` or similar, or as floating-point (`real`, `float`, `number`)? Floating-point money is a serious bug in financial software. Flag every column storing price, amount, tax, discount, or balance.

5. **Migration safety** — Review migration files for: destructive operations (`DROP COLUMN`, `DROP TABLE`) without safety checks, missing `IF EXISTS` guards, and migrations that alter column types on tables with existing data.

6. **N+1 query patterns** — In tRPC route handlers that list invoices/products/customers, check if related data (line items, customer name, branch name) is fetched in a loop rather than a single JOIN query. Flag every N+1 pattern found.

7. **Transaction usage** — Operations that must be atomic (creating an invoice + deducting stock + recording a ledger entry) should be wrapped in a database transaction. Flag any multi-step write operations that are NOT inside a transaction block.

8. **Schema drift between SQLite and PostgreSQL** — TradeBook supports both SQLite (desktop) and PostgreSQL (web). Flag any Drizzle schema definitions or raw SQL that use SQLite-specific syntax incompatible with PostgreSQL (e.g., `INTEGER PRIMARY KEY AUTOINCREMENT` vs `SERIAL`, boolean handling, date functions).

9. **Audit log completeness** — The roadmap mentions an audit log. Verify: are ALL write operations (create, update, delete) on financial records (invoices, payments, stock adjustments) captured? Flag any mutations that bypass the audit log.

10. **Opening balance handling** — Customer and supplier opening balances are a feature. Verify these are stored correctly and are included in aging/balance calculations — a common source of off-by-one errors.

---

## MODULE 2 — tRPC API LAYER

Audit all tRPC router files, procedures, and middleware.

**Check for:**

1. **Missing authentication middleware** — Every tRPC procedure that accesses business data must go through an auth middleware that validates the JWT/session. Flag any `publicProcedure` that should be `protectedProcedure`, and any `protectedProcedure` that does not validate the user's branch access.

2. **Missing authorization / tenant isolation** — In a multi-branch setup, every database query MUST filter by `branchId` from the authenticated user's session — not from the request input. Flag any query where `branchId` is taken from user-supplied input (`ctx.input.branchId`) rather than the verified session (`ctx.session.branchId`). This is a critical data leakage bug.

3. **Input validation gaps** — All tRPC input schemas should use Zod for strict validation. Flag: missing `.min()` / `.max()` on numeric fields (price, quantity, discount), missing `.trim()` on string fields, missing `.email()` on email fields, missing enum validation on status fields.

4. **Negative value vulnerabilities** — Can a user create an invoice with a negative price or quantity? Can a discount exceed 100%? Can a payment amount exceed the invoice total? These are exploitable bugs in financial software. Flag any missing validation on numeric business fields.

5. **Error handling & information leakage** — tRPC errors should return user-friendly messages, not raw database error strings (which can leak table names, column names, and query structure). Flag any catch blocks that return raw errors to the client.

6. **Pagination on list endpoints** — Do all list procedures (list invoices, list products, list customers) implement cursor-based or offset pagination? Fetching all records without a limit will crash the app when data grows. Flag any unbounded queries.

7. **Rate limiting** — Is there any rate limiting on auth endpoints (login, refresh token)? On the web portal, repeated login attempts with no rate limit is a brute-force vulnerability. Flag if absent.

8. **Soft-delete awareness in queries** — If soft deletes are used, every `findMany` / `findFirst` query must include a `WHERE deletedAt IS NULL` filter. Flag any queries that might return deleted records.

9. **Stock deduction logic** — When an invoice is created, stock should be deducted. When an invoice is deleted or a sale return is processed, stock should be restored. Audit the stock mutation logic for all these cases: new invoice, edit invoice (quantity changed), delete invoice, sale return. Flag any case where stock is not correctly adjusted.

10. **GST calculation accuracy** — CGST and SGST are each half of the total GST rate. Verify the tax calculation logic: is tax calculated on the pre-discount price or post-discount price? Is rounding applied per line item or on the total? Rounding errors compound across many line items. Flag any inconsistency.

11. **Concurrent modification** — If two users on the web portal create invoices simultaneously for the same product, can stock go negative? Check for optimistic locking, pessimistic locking, or any race condition protection on inventory updates.

---

## MODULE 3 — AUTHENTICATION & SECURITY

Audit auth flows, JWT handling, session management, and security posture.

**Check for:**

1. **JWT secret strength and storage** — Is the JWT secret loaded from an environment variable (correct) or hardcoded in source (critical bug)? Is it at least 256-bit entropy? Flag any hardcoded secrets, weak defaults like `"secret"` or `"changeme"`, or secrets committed to version control.

2. **Refresh token rotation** — Is the refresh token rotated on each use (one-time use)? Reusable refresh tokens are a security risk. Flag if refresh tokens are not invalidated after use.

3. **Refresh token storage (web)** — Refresh tokens should be in httpOnly, Secure, SameSite=Strict cookies. Flag if they are stored in localStorage or returned in the response body for the client to store.

4. **Token expiry** — What is the access token TTL? It should be short (5–15 minutes). What is the refresh token TTL? Flag if access tokens are long-lived (hours/days) with no rotation mechanism.

5. **Password hashing** — Are passwords hashed with bcrypt, argon2, or scrypt (correct), or with MD5/SHA1/plain (critical bug)? What is the work factor? Flag any weak hashing.

6. **SQL injection via Drizzle raw queries** — Does the codebase use `sql\`...\`` template literals with user-supplied values concatenated directly (vulnerable) rather than as parameters? Flag any use of `db.run(sql\`... ${userInput} ...\`)`-style raw interpolation.

7. **Electron security hardening** — For the desktop app, check:
   - Is `contextIsolation: true`? (required)
   - Is `nodeIntegration: false` in renderer? (required)
   - Is `webSecurity: true`? (must not be disabled)
   - Is `allowRunningInsecureContent: false`?
   - Is a Content Security Policy set in the main window?
   - Is `shell.openExternal()` called with user-controlled URLs without validation? (RCE risk)
   Flag any violations.

8. **Role-based access control enforcement** — Owner, Admin, Cashier roles are defined. Verify that role checks happen server-side in tRPC middleware — not just hidden in the UI. A Cashier should not be able to call delete-invoice or manage-users procedures even if they bypass the UI. Flag any procedure missing role enforcement.

9. **Sensitive data in logs** — Are there `console.log` statements that output user passwords, JWT tokens, or full request bodies? Flag any.

10. **CORS configuration (web portal)** — What is the CORS `origin` setting on the Hono server? `origin: "*"` is a vulnerability on an authenticated API. Flag if wildcard CORS is used.

11. **Docker security** — Review `docker-compose.yml` and `Dockerfile` for: running as root user (should use a non-root user), exposed ports (only necessary ports should be exposed), hardcoded secrets in environment variables in the compose file, use of `latest` tag instead of pinned versions.

---

## MODULE 4 — REACT FRONTEND

Audit React components, state management, and UI logic.

**Check for:**

1. **Uncontrolled re-renders** — In heavy list components (invoice list, product list, customer list), check for: missing `React.memo`, unstable object/function references passed as props, Zustand selectors that return new objects on every call (e.g., `useStore(s => ({ a: s.a, b: s.b }))`). These cause the entire list to re-render on every state change.

2. **Large bundle / code splitting** — Are heavy components (reports, charts, PDF preview) lazy-loaded with `React.lazy` + `Suspense`? Loading the full Recharts library or PDF renderer on app startup slows initial load. Flag any heavy dependency not behind a lazy import.

3. **Zustand store design** — Is the Zustand store overly large (single global store for everything)? This means any state change triggers subscriptions across the whole app. Flag if there is no store slicing or if business domain state (invoices, inventory, customers) is mixed with UI state (modals, filters, selected rows) in a single store.

4. **Form state management** — Are forms built with React Hook Form or similar (correct), or are they using `useState` for every field (performance issue and prone to bugs)? Flag large forms (invoice creation, product edit) that manage field state manually.

5. **Invoice line item calculations** — The UI likely recalculates subtotal, tax, discount, and total as the user types. Verify that: calculations use the same rounding logic as the server, floating-point is handled correctly (use `parseFloat(...toFixed(2))` or a library like `decimal.js`), and the displayed total matches what gets saved to the database.

6. **Table/list performance** — For tables showing 500+ invoices or products, is there any virtualization (e.g., TanStack Virtual)? Without it, rendering large lists will freeze the UI. Flag any unvirtualized list that could grow large.

7. **i18n completeness** — The app supports English, Hindi, Urdu, Arabic. Check: are all UI strings going through the i18n system, or are there hardcoded English strings? For RTL languages (Urdu, Arabic), is there a `dir="rtl"` applied to the document/container? Flag any missing RTL support.

8. **Error boundaries** — Are React Error Boundaries used around major sections (POS module, reports, invoice form)? Without them, a single component crash brings down the whole app. Flag if error boundaries are absent or only at the root level.

9. **Loading and empty states** — Do all data-fetching components handle: loading state (skeleton or spinner), empty state (no invoices yet), and error state (API failed)? Flag any component that renders `undefined` or crashes when data is absent.

10. **Print / PDF layout** — The invoice PDF/print layout likely uses a separate CSS print stylesheet or a hidden DOM element. Check: does the print layout handle long product names without overflow? Does it correctly render the CGST/SGST breakdown? Does the logo image load correctly in print context (base64 or absolute URL required)?

11. **Accessibility in UI components** — Check custom dropdown menus, modals, and date pickers for: keyboard navigability (Tab, Escape, Enter), `aria-label` on icon buttons, focus management when modals open/close, and colour contrast on status badges (paid/partial/unpaid).

---

## MODULE 5 — ELECTRON DESKTOP APP

Audit Electron-specific code in the main process, preload scripts, and IPC handlers.

**Check for:**

1. **IPC handler input validation** — All `ipcMain.handle('...')` handlers that receive data from the renderer must validate and sanitise their inputs. The renderer is an untrusted context. Flag any IPC handler that uses renderer-supplied data directly in a database query or file system operation without validation.

2. **File system access scope** — Does the app restrict file reads/writes to the app data directory? Flag any IPC handler that allows the renderer to specify arbitrary file paths for read/write operations (path traversal vulnerability).

3. **Auto-update security** — If Electron auto-update is implemented, is the update feed verified with a code-signing certificate? Flag if updates are fetched over HTTP (not HTTPS) or if signatures are not verified.

4. **SQLite file location** — Where is the SQLite database file stored? It should be in `app.getPath('userData')`. Flag if it is stored in the app installation directory (gets wiped on update) or in a world-readable location.

5. **Backup file handling** — The backup/restore feature reads and writes `.db` or `.json` files. Verify: the restore operation validates the file format before applying it, a malformed backup file cannot crash the app or corrupt the database, and the backup is not stored in a location accessible to other apps without user consent.

6. **Memory leaks in IPC** — Are `ipcMain.handle` and `ipcMain.on` listeners registered in module scope (registered once, correct) or inside component effects/callbacks (registered multiple times, memory leak)? Flag any listener registration inside a React component or function that runs repeatedly.

7. **Window management** — Is the main `BrowserWindow` created with appropriate `webPreferences`? Confirm `contextIsolation: true`, `sandbox: true` if possible, `preload` path uses `path.join(__dirname, ...)` (not a relative string), and `devTools` is disabled in production builds.

---

## MODULE 6 — BUSINESS LOGIC BUGS

Domain-specific logic audit for a trade management / accounting application.

**Check for:**

1. **Double-entry consistency** — Every sale increases accounts receivable (or cash) and revenue. Every purchase increases inventory and accounts payable. Every payment reduces the receivable/payable. Trace through the code: are both sides of each financial entry always recorded together, inside a transaction?

2. **Sale return flow** — When a sale return is processed: (a) is the invoice status updated? (b) is stock restored? (c) is a credit note or debit memo recorded? (d) is the customer balance updated? Flag any missing step.

3. **Partial payment logic** — An invoice can have status: confirmed → partial → paid. When a partial payment is recorded: (a) is the payment amount validated to not exceed the outstanding balance? (b) is the invoice status automatically updated when total payments reach the invoice total? Flag any manual status management that could get out of sync.

4. **Customer aging buckets** — The aging report categorises outstanding balances into buckets (0–30, 31–60, 61–90, 90+ days). Verify: (a) the bucket calculation uses invoice date, not creation date, (b) partial payments reduce the outstanding correctly, (c) invoices with zero outstanding are excluded from aging.

5. **GST edge cases** — Check handling of: 0% GST items (CGST and SGST should still appear as 0.00, not be hidden), mixed-rate GST on a single invoice (e.g., some items at 5%, others at 18%), and interstate vs intrastate GST (IGST vs CGST+SGST). Flag any hardcoded tax rate or missing support for mixed rates.

6. **Discount calculation order** — Is the discount applied before or after tax? (Correct: discount on base price, then tax on discounted price.) Flag if tax is calculated on the pre-discount price.

7. **Inventory negative stock** — Can stock go negative? For some businesses this is intentional (back-order), for others it's a bug. Check: is there a setting to allow/disallow negative stock? If not allowed, is there a validation check before saving an invoice that would take stock below zero?

8. **Multi-branch stock isolation** — Is product stock tracked per branch or globally? If per branch, verify that stock queries always filter by `branchId`. If a product is transferred between branches, is there a stock transfer transaction, or can the same stock be double-counted?

9. **Financial year / reporting period** — Do reports (P&L, sales summary) filter by a configurable financial year or date range? In India, the financial year runs April–March, not January–December. Flag if reports are hardcoded to calendar year or have no date range filter.

10. **Quotation → Invoice conversion** — When a quotation is accepted and converted to an invoice: (a) is stock reserved at quotation stage or only at invoice stage? (b) is the quotation status locked to prevent double-conversion? (c) are the original quotation line item prices preserved or re-fetched (price could have changed)?

---

## MODULE 7 — CODE QUALITY & MAINTAINABILITY

General code quality audit across the monorepo.

**Check for:**

1. **TypeScript strictness** — Is `"strict": true` set in `tsconfig.json`? Are there widespread `any` types, non-null assertions (`!`), or `@ts-ignore` comments? Flag the most common patterns of type unsafety.

2. **Dead code** — Identify unused exports, commented-out code blocks, unused Zustand store slices, and unused tRPC procedures. These add maintenance burden and confusion.

3. **Magic numbers and strings** — Are there hardcoded values scattered through the code (e.g., tax rates as `0.18`, status strings as `"partial"`, role names as `"cashier"`)? These should be constants or enums. Flag the most impactful instances.

4. **Test coverage gaps** — Review Vitest test files. Flag: untested utility functions (especially money calculation helpers, GST calculators, aging bucket logic), missing integration tests for critical tRPC procedures (create invoice, process payment, stock deduction), and any test that uses hardcoded data without factories/fixtures.

5. **Turborepo / monorepo structure** — Are shared packages (e.g., shared types, shared validation schemas) correctly placed in `packages/` and imported via workspace aliases? Flag any logic duplicated between the desktop app and web portal that should be in a shared package.

6. **Environment variable handling** — Is there a `.env.example` file? Are all required env vars validated at startup (e.g., using `zod` to parse `process.env`)? Flag any missing env var that causes a cryptic runtime error rather than a clear startup failure.

7. **Dependency audit** — Flag any dependencies that are: significantly outdated (major version behind), known to have security advisories, or duplicated at different versions across the monorepo (pnpm should deduplicate but check).

8. **Error handling consistency** — Is there a consistent pattern for handling async errors (try/catch, `.catch()`, tRPC error middleware)? Or are there unhandled promise rejections? Flag inconsistent patterns.

9. **Logging** — Is there structured logging (e.g., pino, winston) in the Hono server, or only `console.log`? For a self-hosted product, operators need useful logs. Flag if logging is ad-hoc or absent.

10. **Bundle size** — For the Electron app, what is the approximate installer size? For the web portal, is the frontend bundle analysed? Flag if there are obvious opportunities to reduce size (e.g., importing all of lodash instead of individual functions, full date-fns instead of tree-shaken imports).

---

## DELIVERABLE FORMAT

Return your audit as a structured Markdown report:

```
## Executive Summary
(5–6 sentences: overall code quality, top 3 risks, recommended priority order)

## Critical Issues — Fix Immediately
(Security vulnerabilities, data corruption risks, financial calculation bugs)
For each:
- Severity: CRITICAL / HIGH
- File & line number
- Description of the bug
- Proof-of-concept (how it can be triggered)
- Recommended fix with code snippet

## Medium Issues — Fix Before Next Release
For each:
- Severity: MEDIUM
- File & line number
- Description
- Recommended fix

## Low Issues / Code Quality
For each:
- Severity: LOW
- File or module
- Description
- Recommended fix

## Missing Features / Business Logic Gaps
(Things that appear absent but are needed for a correct financial system)

## Performance Improvements
(Specific, actionable — with estimated impact)

## Security Hardening Checklist
(Quick yes/no checklist of all security controls audited)

## Top 5 Premium Feature Recommendations
(Based on what you see in the codebase — what would be easiest to build and most valuable to users)
```

Be precise. Cite file paths and line numbers. Provide code fix snippets for every Critical and High finding. Do not pad with generic advice — every finding must be specific to THIS codebase.
