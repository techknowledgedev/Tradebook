# TradeBook Remediation Checklist

Started: 2026-05-04

Status legend: `[ ]` pending, `[~]` in progress, `[x]` fixed/implemented, `[!]` blocked or intentionally deferred.

## Critical Issues

- [x] CRIT-1: Branch users can read, update, or delete records by ID outside their branch.
- [x] CRIT-2: New sales and purchases are not assigned to the authenticated user's branch.
- [x] CRIT-3: Invoice creation allows overpayment before the payment router's cap runs.
- [x] CRIT-4: Web auth stores bearer tokens in localStorage and has no refresh-token rotation.

## Medium Issues

- [x] MED-1: Reports use request-supplied branch filters and omit branch filtering in several places.
- [x] MED-2: Product and customer/supplier entities are not branch-isolated.
- [x] MED-3: Stock is global, not per branch.
- [x] MED-4: No explicit secondary indexes on high-volume financial tables.
- [x] MED-5: Desktop migration patches swallow all ALTER TABLE failures.
- [x] MED-6: Docker image runs as root.
- [x] MED-7: Google Drive restore does not validate the downloaded DB before restart.
- [x] MED-8: Electron opens arbitrary HTTP URLs from renderer-created windows.
- [x] MED-9: i18n only loads English and Hindi while settings expose Urdu and Arabic.
- [x] MED-10: POS client totals intentionally ignore GST and can diverge from saved invoice totals.
- [x] MED-11: CSV import uses naive comma splitting.
- [x] MED-12: Settings exposes sensitive configuration broadly. Already redacted for cashier/viewer in `settings.get`.

## Low Issues

- [x] LOW-1: Previous audit-ID comments remain in router code.
- [x] LOW-2: Default fiscal year start is January, not India April-March.
- [x] LOW-3: Server logs reveal database URL.
- [ ] LOW-4: Hardcoded English UI strings remain across pages.
- [x] LOW-5: Icon-only buttons lack accessible labels in list rows.

## Missing Features / Business Logic Gaps

- [x] Double-entry accounting ledger.
- [x] Sale invoice edit/reconciliation with stock adjustment.
- [x] Branch stock transfers and per-branch stock model.
- [x] Opening balances included in aging reports.
- [x] GST CGST/SGST/IGST split support.
- [x] Quotation stock reservation.
- [x] Customer/supplier balance maintenance.

## Performance Improvements

- [x] Add database indexes for branch/date/status/deletedAt filters.
- [x] Move aging bucket calculations into SQL and add filters.
- [x] Keep list screens server-paginated or virtualized.
- [x] Batch bulk-import existence checks.
- [x] Exclude heavy/blob fields from list queries.

## Security Hardening

- [x] Complete branch/tenant isolation for audited core entities and reports.
- [x] Replace web localStorage bearer persistence with httpOnly refresh-token rotation.
- [x] Validate backup restore files before applying.
- [x] Run Docker container as non-root.
- [x] Add safer external URL allow-listing.
- [x] Add structured/redacted production logging.

## Premium Features

- [x] Branch-aware stock transfers and inventory valuation.
- [x] GST-ready reports with CGST/SGST/IGST split.
- [x] WhatsApp/SMS payment reminders and document delivery.
- [x] Quotation stock reservation and expiry automation.
- [x] Invoice/customer audit timeline.

## Verification Log

- 2026-05-04: `corepack pnpm --filter @tradebook/shared test -- sale-invoices payments purchase-invoices` passed: 3 files, 36 tests.
- 2026-05-04: `corepack pnpm --filter @tradebook/shared test` passed: 20 files, 265 tests.
- 2026-05-04: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-04: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- auth security` passed: 2 files, 18 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- reports stock-transfers customers suppliers products` passed: 5 files, 51 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test` passed: 21 files, 268 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- customers suppliers payments sale-invoices purchase-invoices` passed: 5 files, 64 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- sale-invoices payments customers` passed: 3 files, 39 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- quotations` passed: 1 file, 4 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test` passed: 22 files, 279 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- products stock-transfers inventory reports sale-invoices purchase-invoices sale-returns quotations` passed: 8 files, 78 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test` passed: 22 files, 281 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- quotations stock-transfers products inventory` passed: 4 files, 35 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test` passed: 22 files, 284 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: Implemented optional WhatsApp Business Cloud API PDF delivery for invoice and quotation PDFs, with no-API manual WhatsApp fallback.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- quotations stock-transfers products inventory` passed: 4 files, 35 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer test -- pdfExport` passed: 1 file, 12 tests.
- 2026-05-05: Implemented branch-scoped sale/customer activity timelines from audit logs, payments, and sale returns.
- 2026-05-05: Implemented GST state-code-aware CGST/SGST/IGST split for tax report and GSTR-1 exports; confirmed primary list screens use server pagination.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- reports audit` passed: 1 file, 8 tests.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer test -- Reports AuditLog SaleDetail` passed: 3 files, 15 tests.
- 2026-05-05: Implemented double-entry accounting journal table, migrations, analytics-protected accounting router, and balanced postings for sale invoices, purchase invoices, and sale/purchase payments.
- 2026-05-05: Hid GST percentage labels from printed invoice tax rows, merged analytics navigation into Reports, gated quotations as a premium feature, and removed product image invoice upsell from the premium catalogue.
- 2026-05-05: Switched default currency/country posture to India by setting INR/₹ defaults across schema seeds, migrations, UI fallbacks, tests, and docs; built Windows x64 distributable.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared exec tsc --noEmit --tsBuildInfoFile .\tradebook-shared.tsbuildinfo` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/server typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/desktop typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/renderer typecheck` passed.
- 2026-05-05: `corepack pnpm --filter @tradebook/shared test -- sale-invoices purchase-invoices payments reports` passed: 4 files, 49 tests.
