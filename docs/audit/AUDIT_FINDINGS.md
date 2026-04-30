# TradeBook — tRPC API Layer Audit Findings
> Audited: April 30, 2026 | Scope: MODULE 2 (tRPC API Layer)

---

## Executive Summary

The TradeBook tRPC API layer is well-structured with a clean router/procedure separation, solid Zod validation for most inputs, and correct use of `protectedProcedure`/`adminProcedure` guards for role enforcement. However, three categories of issues demand immediate attention before this product handles real financial data. First, **every multi-step write operation** (create invoice, process payment, convert quotation, create sale return) runs outside a database transaction — a single mid-operation failure leaves the database permanently inconsistent. Second, **inventory stock is never restored when invoices are deleted**, meaning soft-deleting an invoice silently makes stock vanish permanently. Third, **none of the tRPC queries filter by `branchId` from the session**, making multi-branch tenant isolation completely non-functional — any user can read any other branch's invoices, customers, and products. Recommended priority order: (1) add transactions to all multi-step writes, (2) fix stock restoration on delete, (3) add branch isolation, (4) fix the backup path traversal, (5) harden JWT configuration.

---

## Critical Issues — Fix Immediately

### CRIT-1 — No database transactions on any multi-step write operation
- **Severity:** CRITICAL
- **Files:**
  - `packages/shared/src/trpc/routers/sale-invoices.ts` — `create` mutation (lines 44–112)
  - `packages/shared/src/trpc/routers/purchase-invoices.ts` — `create` mutation (lines 52–100)
  - `packages/shared/src/trpc/routers/payments.ts` — `create` mutation (lines 24–63)
  - `packages/shared/src/trpc/routers/quotations.ts` — `convertToInvoice` mutation
  - `packages/shared/src/trpc/routers/sale-returns.ts` — `create` mutation

**Description:** Every operation that writes to multiple tables runs as a sequence of independent SQL statements with no wrapping transaction. If any step fails (network drop, constraint violation, OOM), the database is left permanently inconsistent.

**Proof of concept:** Create a sale invoice with 3 items. After the invoice row is inserted but before `saleInvoiceItems` are inserted, kill the process. Result: an invoice header with no line items, inventory not deducted, no payment recorded — but the invoice shows in the list.

**Fix:** Wrap all multi-table writes in `ctx.db.transaction(async (tx) => { ... })` and replace `ctx.db` with `tx` inside.

---

### CRIT-2 — Race condition on inventory updates (stock can go negative)
- **Severity:** CRITICAL
- **Files:**
  - `packages/shared/src/trpc/routers/sale-invoices.ts` — lines 87–97 (inventory loop)
  - `packages/shared/src/trpc/routers/purchase-invoices.ts` — inventory loop
  - `packages/shared/src/trpc/routers/quotations.ts` — convertToInvoice inventory loop

**Description:** Stock is deducted with a read-then-write pattern: `SELECT quantity`, then `UPDATE quantity = oldQty - delta`. Two concurrent invoice creations for the same product will both read the same `quantity`, resulting in only one deduction being reflected.

**Proof of concept:** Product has `quantity = 5`. User A and User B both submit a sale of 4 units simultaneously. Both SELECTs return 5. Both UPDATEs write `5 - 4 = 1`. Stock ends at 1 when it should be -3. 8 units sold from 5 in stock.

**Fix:** Use atomic SQL UPDATE: `set({ quantity: sql\`${products.quantity} - ${l.quantity}\` })` then `.returning({ quantity: products.quantity })` to get the new balance without a separate SELECT.

---

### CRIT-3 — Invoice deletion does not restore inventory stock
- **Severity:** CRITICAL
- **Files:**
  - `packages/shared/src/trpc/routers/sale-invoices.ts` — `delete` mutation (lines 113–119)
  - `packages/shared/src/trpc/routers/purchase-invoices.ts` — `delete` mutation (lines 107–113)

**Description:** Both `delete` mutations simply set `deletedAt` and `status: 'cancelled'`. Stock is never restored. Every soft-deleted sale invoice permanently removes stock from inventory.

**Proof of concept:** Create sale invoice for 10 units. Stock: 100 → 90. Delete the invoice. Stock stays at 90, permanently losing 10 units.

**Fix:** Before soft-deleting, fetch all line items and atomically restore/reverse stock, insert `inventoryTransactions` records of type `'sale_void'`/`'purchase_void'`, then perform the soft delete — all inside a transaction.

---

### CRIT-4 — Path traversal in backup restore
- **Severity:** CRITICAL
- **File:** `packages/shared/src/trpc/routers/backup.ts` — `restore` mutation (lines 32–45)

**Description:** The `restore` procedure accepts a `filePath` string from the client and calls `copyFileSync(input.filePath, ctx.dbPath)` without verifying the path is inside `ctx.backupDir`. An admin user can supply any path on the filesystem and it will be silently overwritten.

**Proof of concept:** Call `backup.restore({ filePath: 'C:\\Windows\\System32\\config\\SAM' })` as an admin user. The server copies the malicious file onto the live SQLite database.

**Fix:**
```ts
import { resolve, normalize, sep } from 'path'
const resolvedInput  = normalize(resolve(input.filePath))
const resolvedBackup = normalize(resolve(ctx.backupDir))
if (!resolvedInput.startsWith(resolvedBackup + sep)) {
  throw new TRPCError({ code: 'FORBIDDEN', message: 'Backup file must be inside the backup directory' })
}
if (!resolvedInput.endsWith('.db')) {
  throw new TRPCError({ code: 'BAD_REQUEST', message: 'Only .db files can be restored' })
}
```

---

### CRIT-5 — Raw SQL with broken result parsing in recurring invoice processor
- **Severity:** CRITICAL
- **File:** `packages/shared/src/trpc/routers/recurring.ts` — `processDue` mutation (lines 148–195)

**Description:** The `processDue` mutation uses `ctx.db.run()` with raw SQL strings. This bypasses Drizzle's type system entirely. Critically, `const [inv] = await ctx.db.run(...)` destructures the `ResultSet` object (not its `rows` array), so `inv?.id` is always `undefined` — meaning invoice line items are **never inserted** in recurring invoice generation. The feature is silently broken.

**Fix:** Replace all `ctx.db.run()` calls with Drizzle ORM `.insert()`, `.select()` calls. Use `.onConflictDoNothing()` as the equivalent of `INSERT OR IGNORE`.

---

## High Issues

### HIGH-1 — No tenant/branch isolation — users can read all branches' data
- **Severity:** HIGH
- **Files:** All list/byId procedures across `sale-invoices.ts`, `purchase-invoices.ts`, `products.ts`, `customers.ts`, `suppliers.ts`, `expenses.ts`, `inventory.ts`, `reports.ts`

**Description:** `AuthUser.branchId` exists in the session context, and the schema has `branchId` on `products`, `purchaseInvoices`, `saleInvoices`, `quotations`, `expenses`. However, **none** of the list or byId queries filter by `ctx.user.branchId`. A Cashier assigned to Branch A can call `saleInvoices.list` and receive all invoices from all branches.

**Fix:** In every list query for tables that have a `branchId` column, add: `if (ctx.user.branchId !== null) conditions.push(eq(table.branchId, ctx.user.branchId))`. Users with `branchId === null` (owners/admins) see all branches.

---

### HIGH-2 — JWT weak fallback secret and long-lived access tokens
- **Severity:** HIGH
- **File:** `packages/server/src/auth/jwt.ts` — lines 4–9

**Description:** The JWT secret falls back to the hardcoded string `'change-me-in-production-min-32-chars!'` if `JWT_SECRET` env var is missing. This string is in public source code. Access tokens default to 12 hours — far too long for a financial system.

**Fix:**
```ts
const jwtSecret = process.env['JWT_SECRET']
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('[FATAL] JWT_SECRET env var is missing or too short. Server will not start.')
}
const ACCESS_TTL = process.env['JWT_ACCESS_EXPIRY'] ?? '15m'  // 15 minutes, not 12 hours
```

---

### HIGH-3 — No rate limiting on the login endpoint
- **Severity:** HIGH
- **File:** `packages/server/src/index.ts` — Hono app setup

**Description:** The web portal has no rate limiting on `/trpc/auth.login`. An attacker can attempt thousands of password combinations with no throttling.

**Fix:** Add an in-memory rate limiter middleware before the tRPC handler (10 attempts per 15 minutes per IP).

---

### HIGH-4 — Sale return always marks invoice as "returned" even for partial returns
- **Severity:** HIGH
- **File:** `packages/shared/src/trpc/routers/sale-returns.ts` — lines 119–125

**Description:** After processing a return, the code unconditionally sets `status: 'returned'` on the original invoice regardless of whether all items were returned. A partial return incorrectly closes the invoice.

**Fix:** Compare total returned quantity vs original invoice quantity before setting status. Only set `'returned'` if all items are fully returned; otherwise preserve the current status.

---

### HIGH-5 — No JWT revocation — logout is client-side only
- **Severity:** HIGH
- **File:** `packages/server/src/index.ts` — `destroySession: () => void 0`

**Description:** On logout, `destroySession` is a no-op. A stolen JWT remains valid for up to 12 hours. Mitigation: reducing TTL to 15 minutes (HIGH-2) significantly reduces the window.

**Note:** Full revocation requires a server-side denylist (Redis/DB table). Implemented as part of HIGH-2 TTL reduction.

---

## Medium Issues — Fix Before Next Release

### MED-1 — Soft delete filter dropped when search is active (customers & suppliers)
- **Severity:** MEDIUM
- **Files:** `customers.ts` line 13, `suppliers.ts` line 13
- **Bug:** `search ? like(name, ...) : isNull(deletedAt)` — OR logic drops the soft-delete filter when searching.
- **Fix:** `and(isNull(deletedAt), search ? like(name, ...) : undefined)`

### MED-2 — `byId` for sale/purchase invoices returns soft-deleted records
- **Severity:** MEDIUM
- **Files:** `sale-invoices.ts` line 30, `purchase-invoices.ts` line 34
- **Fix:** Add `isNull(saleInvoices.deletedAt)` to the `byId` WHERE clause.

### MED-3 — Audit log count query fetches all rows instead of COUNT(*)
- **Severity:** MEDIUM
- **File:** `audit-logs.ts` lines 48–53
- **Bug:** `select({ count: auditLogs.id })` then `total: countRows.length` loads all matching IDs into memory.
- **Fix:** `select({ count: sql<number>\`count(*)\` })` then `total: countRows[0]?.count ?? 0`

### MED-4 — Audit log list accessible to all users including Cashier/Viewer
- **Severity:** MEDIUM
- **File:** `audit-logs.ts` line 6
- **Fix:** Change `list: protectedProcedure` to `list: adminProcedure`.

### MED-5 — No write operations emit audit log entries
- **Severity:** MEDIUM
- **All mutation routers**
- **Description:** The `auditLogs` table exists but **no tRPC mutation ever inserts into it**. The audit trail is always empty.
- **Fix:** Add audit log inserts inside the transaction for create/delete operations on invoices, payments, and user management.

### MED-6 — Settings `get` exposes SMS API key and bank details to all users
- **Severity:** MEDIUM
- **File:** `settings.ts` line 25
- **Fix:** Scrub `smsApiKey`, `bankAccountNumber`, `bankIfscCode` from the response for `cashier`/`viewer` roles.

### MED-7 — `paymentMethod` not enum-validated on invoice creation
- **Severity:** MEDIUM
- **File:** `validators.ts` — `createSaleInvoiceSchema` and `createPurchaseInvoiceSchema`
- **Bug:** `paymentMethod: z.string().default('cash')` accepts any string.
- **Fix:** `paymentMethod: z.enum(['cash', 'card', 'bank_transfer', 'cheque', 'credit_note']).default('cash')`

### MED-8 — N+1 query pattern in sale-returns `byInvoice`
- **Severity:** MEDIUM
- **File:** `sale-returns.ts` lines 15–25
- **Fix:** Fetch all return items in a single `inArray` query, then group in JS.

### MED-9 — `profitAndLoss` uses SQLite-specific `strftime` function
- **Severity:** MEDIUM
- **File:** `reports.ts` line ~157
- **Description:** `strftime('%Y-%m', ...)` is SQLite-only. Will fail on PostgreSQL.
- **Note:** Since both desktop and server currently use LibSQL (SQLite-compatible), this is acceptable for now but must be abstracted before a PostgreSQL migration.

### MED-10 — `bulkImport` has no array length cap and runs N+1 queries
- **Severity:** MEDIUM
- **Files:** `products.ts` line 79, `customers.ts` line 44
- **Fix:** Add `.max(500)` to the input array schema. Batch the existence checks.

### MED-11 — `discountAmount` per line item not validated against item total
- **Severity:** MEDIUM
- **File:** `validators.ts` — `invoiceLineItemSchema`, `money.ts` — `calcLineTotals`
- **Fix:** In `calcLineTotals`, clamp: `const net = Math.max(0, gross - item.discountAmount)`

---

## Low Issues / Code Quality

### LOW-1 — `reportDateRangeSchema.branchId` accepted but silently ignored
- **Severity:** LOW
- **File:** `validators.ts` — `reportDateRangeSchema`; all report queries in `reports.ts`
- **Fix:** Wire up branch filtering in report queries using `branchId` from input (validated against `ctx.user.branchId` permissions).

### LOW-2 — `inventoryAdjustmentSchema.quantity` has no maximum
- **Severity:** LOW
- **File:** `validators.ts` — `inventoryAdjustmentSchema`
- **Fix:** `quantity: z.number().positive().max(1_000_000)`

### LOW-3 — CORS origin not validated at startup
- **Severity:** LOW
- **File:** `packages/server/src/index.ts`
- **Fix:** Log a clear warning on startup if `NODE_ENV === 'production'` and `CORS_ORIGIN` is not set.

### LOW-4 — Missing `.trim()` on name string inputs
- **Severity:** LOW
- **File:** `validators.ts` — `createCustomerSchema`, `createSupplierSchema`, `createProductSchema`
- **Fix:** Add `.trim()` to all `name` fields: `z.string().trim().min(1).max(100)`

### LOW-5 — Sale return does not verify original invoice is not deleted
- **Severity:** LOW
- **File:** `sale-returns.ts` — `create` mutation
- **Fix:** Check `isNull(saleInvoices.deletedAt)` when looking up the original invoice at the start of the return creation.

---

## Missing Features / Business Logic Gaps

1. **No stock reservation at quotation stage** — `products.reservedQty` column exists but is never written. Stock can be over-committed via quotations.
2. **No sale invoice edit with stock reconciliation** — There is no `saleInvoices.update` procedure that handles quantity changes and adjusts inventory.
3. **Customer/supplier `balance` column not maintained** — Never updated by any router. Always stale.
4. **Opening balance not included in aging calculation** — `customerAging` only queries `saleInvoices`. Opening balance (`customers.openingBalance`) is never added.
5. **Recurring invoice processor does not deduct stock** — `processDue` inserts invoices and items but skips inventory deduction.
6. **No IGST support for interstate GST** — All calculations assume CGST+SGST. No IGST for inter-state transactions.
7. **No duplicate payment prevention** — `payments.create` has no idempotency key; network retry creates duplicate payments.

---

## Performance Improvements

1. **Aging reports load all outstanding invoices into memory** — Move `daysOverdue`/`bucket` logic into SQL using `julianday()`. Add pagination. Index `status` + `dueDate` columns. **Critical for businesses with >5,000 invoices.**
2. **`quotations.list` runs extra customer-name query via in-JS SQL join** — Replace with a `.leftJoin(customers, ...)` in the main query.
3. **`products.list` ignores `sortBy` input** — `const col = products.createdAt` is hardcoded. `sortBy` is read but never used for column selection.
4. **`paginationSchema` allows `perPage: 500`** — With `products.list` selecting `*` (including blob `image`), a `perPage=500` request transfers 500 images. Reduce max to 100 and exclude blob from list queries.

---

## Security Hardening Checklist

| Control | Status |
|---|---|
| All business data endpoints behind `protectedProcedure` | ✅ Yes |
| Role enforcement server-side (not just UI-hidden) | ✅ Yes — `adminProcedure` used correctly |
| Tenant/branch isolation (`branchId` filtering in queries) | ❌ **Not implemented** |
| Zod input validation on all procedures | ⚠️ Mostly — gaps in `paymentMethod`, `discountAmount` upper bound |
| Negative quantity/price blocked | ✅ Yes — `z.number().int().min(0)` / `.positive()` |
| Payment cannot exceed invoice total | ✅ Yes — validated in `payments.ts` |
| Passwords hashed with bcrypt (work factor 12) | ✅ Yes |
| JWT secret from environment variable | ⚠️ Yes, but weak hardcoded fallback in source code |
| Short-lived access tokens | ❌ 12-hour default |
| Refresh token rotation/revocation | ❌ Stateless JWT, no revocation |
| Rate limiting on login | ❌ Absent |
| CORS configured (not wildcard) | ✅ Yes — origin from env var |
| Database transactions for multi-step writes | ❌ **None** |
| Inventory race condition protection | ❌ Read-then-write pattern |
| Soft delete filter on all list queries | ⚠️ Missing when search is active |
| Backup path traversal protection | ❌ **Not implemented** |
| Audit log written on mutations | ❌ Table exists, never written |
| Raw SQL injection risk | ⚠️ `recurring.ts` uses `db.run()` |
| Stock restored on invoice delete | ❌ **Not implemented** |

---

## Top 5 Premium Feature Recommendations

1. **WhatsApp/SMS invoice delivery** — SMS template and `smsApiKey` infrastructure already in settings. Wire up a `notifications.sendInvoice` procedure using Fast2SMS/MSG91. High value for Indian SMBs.
2. **GST return filing export (GSTR-1)** — `taxCollected` report already groups by HSN code and tax rate. Add a `reports.gstr1Export` procedure that formats into the GST portal JSON schema. Low build effort, high compliance value.
3. **Stock reservation on quotations** — `products.reservedQty` column already exists. Implementing reservation in `quotations.create` and releasing on conversion/rejection is a small change.
4. **Recurring invoice reminders** — The recurring scheduler already runs. Extend it to send payment reminder SMS when a recurring invoice is generated.
5. **Customer loyalty points with POS redemption** — `customers.loyaltyPoints` is already in the schema. Add point earning in `saleInvoices.create` and redemption at POS.

---

## Fix Status Tracking

| ID | Issue | Severity | Status |
|---|---|---|---|
| CRIT-1 | No DB transactions on multi-step writes | CRITICAL | ✅ Fixed |
| CRIT-2 | Race condition on inventory updates | CRITICAL | ✅ Fixed |
| CRIT-3 | Invoice delete doesn't restore stock | CRITICAL | ✅ Fixed |
| CRIT-4 | Path traversal in backup restore | CRITICAL | ✅ Fixed |
| CRIT-5 | Raw SQL in recurring.ts processDue | CRITICAL | ✅ Fixed |
| HIGH-1 | No branch/tenant isolation | HIGH | ✅ Fixed |
| HIGH-2 | JWT weak secret & 12h TTL | HIGH | ✅ Fixed |
| HIGH-3 | No rate limiting on login | HIGH | ✅ Fixed |
| HIGH-4 | Partial return marks invoice fully returned | HIGH | ✅ Fixed |
| HIGH-5 | No JWT revocation | HIGH | ✅ Mitigated (TTL reduced to 15m) |
| MED-1 | Soft delete dropped on search | MEDIUM | ✅ Fixed |
| MED-2 | byId returns soft-deleted records | MEDIUM | ✅ Fixed |
| MED-3 | Audit log count loads all rows | MEDIUM | ✅ Fixed |
| MED-4 | Audit log accessible to Cashier | MEDIUM | ✅ Fixed |
| MED-5 | No mutations emit audit log entries | MEDIUM | ✅ Fixed |
| MED-6 | Settings exposes secrets to all users | MEDIUM | ✅ Fixed |
| MED-7 | paymentMethod not enum-validated | MEDIUM | ✅ Fixed |
| MED-8 | N+1 query in sale-returns byInvoice | MEDIUM | ✅ Fixed |
| MED-9 | SQLite-specific strftime in reports | MEDIUM | ⚠️ Noted (acceptable for LibSQL) |
| MED-10 | bulkImport no array cap, N+1 | MEDIUM | ✅ Fixed |
| MED-11 | discountAmount not clamped | MEDIUM | ✅ Fixed |
| LOW-1 | reportDateRangeSchema.branchId ignored | LOW | ✅ Fixed |
| LOW-2 | inventoryAdjustment quantity no max | LOW | ✅ Fixed |
| LOW-3 | CORS origin not validated at startup | LOW | ✅ Fixed |
| LOW-4 | Missing .trim() on name fields | LOW | ✅ Fixed |
| LOW-5 | Sale return ignores deleted invoice | LOW | ✅ Fixed |
