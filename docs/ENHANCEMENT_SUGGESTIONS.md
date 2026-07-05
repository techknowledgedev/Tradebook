# TradeBook — Enhancements Delivered & Suggested Roadmap

**Date:** 03 July 2026

---

## 1. Delivered in this commit: Invoice Templates & Custom Layout Builder

Previously the three "templates" only changed colours. Now a template = **colour palette + layout preset**, and a `custom` mode exposes the layout engine directly to the user.

### Templates (Settings → Invoice Templates)

| Template | Palette | Layout character |
|----------|---------|------------------|
| Classic | User accent colour (default warm brown) | Full statutory layout — everything on |
| Modern | Blue | Full layout |
| Minimal | Grey | No HSN/GST breakup table, no UPI QR |
| **Compact** *(new)* | Slate | Dense counter bill — no HSN column, no tax breakup, no bank box, no amount-in-words, no terms |
| **Elegant** *(new)* | Purple | Full layout, logo on the right (QR moves left) |
| **Custom** *(new)* | User accent colour | Everything user-configurable (below) |

### Custom layout builder

Stored as JSON in the new `settings.invoice_layout` column (migrations `0017` desktop / `0015` server); resolved by `resolveInvoiceLayout()` in [pdfExport.ts](../packages/renderer/src/utils/pdfExport.ts).

User-selectable components & positions:

- **Logo position:** left / right / hidden (UPI QR automatically takes the opposite corner)
- **Title text override** (e.g. "BILL OF SUPPLY" for composition dealers)
- **Toggles:** UPI QR · HSN column · Discount column · Tax % column · Amount-in-words · HSN/GST tax-breakup table · Bank details · Authorised-signatory block · Terms & Conditions · Footer line
- **Section reordering:** the three post-table blocks (tax breakup, bank/signatory, terms) can be arranged in any order with ↑/↓ controls

All of it applies to PDF export, print, thermal-adjacent flows that reuse `generateInvoicePdf`, on both A4 and A5.

---

## 2. Security & platform work delivered

See [AUDIT_REPORT_03-07-2026.md](AUDIT_REPORT_03-07-2026.md) — RBAC hierarchy, expense branch isolation, safe branch delete, web security headers/CSP/HSTS, body limit, account lockout, bounded auth maps.

---

## 3. Suggested roadmap

### Near term — ✅ ALL DELIVERED (05 July 2026)

1. ✅ **Live invoice preview in Settings** — sample invoice rendered through `generateInvoicePdf` into an iframe, debounced on every template/colour/font/layout change (Settings → Invoice Templates).
2. ✅ **Per-branch invoice numbering & prefixes** — branches carry an optional `code` + per-branch sequence counter; invoices become `BR1-INV-00042` (gapless per branch), falling back to global `PREFIX-id` numbering when no code is set. Migrations 0018 (desktop) / 0016 (server).
3. ✅ **Audit log origin data on web** — request IP (`x-forwarded-for`) and user-agent threaded through the tRPC context into every audit-log insert (sales, purchases, payments, returns).
4. ✅ **Secrets encryption at rest** — `smsApiKey` / `whatsappAccessToken` are wrapped `enc:v1:…` before storage: Electron `safeStorage` (DPAPI/Keychain) on desktop, AES-256-GCM keyed from `ENCRYPTION_KEY` on the server (plaintext fallback + startup warning when unset). Legacy plaintext values keep working.
5. ✅ **GSTR-1 / GSTR-3B export** — Reports → GST Returns: B2B (per-GSTIN, rate-wise) and B2CS (consolidated) tables with CSV/JSON export, plus a GSTR-3B summary (3.1a outward, 4A5 ITC, net payable).
6. ✅ **Barcode label printing** — Products → Print Labels: per-product copies, Avery 65-up / 40-up A4 presets, CODE128 barcodes (jsbarcode), MRP or selling price.

### Medium term

7. **Desktop ↔ cloud sync** — both platforms already use LibSQL; embedded replicas (Turso-style) would give shops offline desktops that sync to a central server when online. This is the single biggest architectural unlock (multi-shop + offline).
8. **Multi-branch manager role** — users scoped to a *set* of branches (today: one or all). Requires a `user_branches` join table and swapping the scalar guard for an `inArray` check — the guard pattern is already centralised.
9. **Payment reminders automation** — recurring engine + SMS/WhatsApp integrations exist; add scheduled dunning for invoices past `dueDate` with per-customer opt-out.
10. **Cash drawer / day-close (Z-report)** — POS mode exists but there's no shift open/close with expected-vs-counted cash reconciliation; heavily requested in retail.
11. **Attachment support** — purchase bills/expense receipts as images on records (desktop: file copy into userData; web: volume storage with size limits).

### Longer term

12. **PWA/mobile companion** — the renderer is already a SPA served by Hono; a manifest + service worker gives owners a phone dashboard nearly free.
13. **E-invoice IRP integration** — fields (IRN/ack/e-way) exist for manual entry today; direct IRP API submission (via GSP) would automate it for 5 Cr+ turnover customers.
14. **Composite items / BOM** — bundles that deduct component stock (e.g. "gift hamper").
15. **Read-replica reporting** — if web deployments grow, heavy reports (P&L, aging) can hit a replica to keep tills snappy.

### Suggested priority order (remaining items)

`10 → 7 → 8 → 9 → 11 → 12 → 13 → 14 → 15`

Rationale: 10 (day-close) is the most-requested retail gap; 7 (sync) should be prototyped early because it influences every schema decision after it.
