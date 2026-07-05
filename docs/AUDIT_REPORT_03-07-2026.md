# TradeBook — Comprehensive Technical & Security Audit

**Date:** 03 July 2026
**Scope:** Full monorepo — `@tradebook/shared` (tRPC routers, schema, validators), `@tradebook/server` (Hono web server), `@tradebook/desktop` (Electron main/preload), `@tradebook/renderer` (React UI)
**Method:** Manual code review against OWASP Top 10 (2021), Electron security checklist, and multi-tenant data-isolation patterns.

Legend: 🔴 Critical · 🟠 High · 🟡 Medium · 🔵 Low · ✅ **FIXED in this commit** · ⚠️ Open recommendation

---

## 1. Executive Summary

TradeBook is in good overall shape: prior audit rounds addressed session handling, timing-safe login, CSP on desktop, atomic stock mutation, and soft-deletes. This round found **14 findings** concentrated in three areas:

1. **RBAC gaps** — admins could escalate to owner; several routers skipped branch isolation.
2. **Web server hardening** — missing security headers, no body limit, no per-account lockout, unbounded in-memory auth maps.
3. **Data-lifecycle** — hard branch delete could orphan rows out of branch isolation.

Seven findings were fixed in this commit; the remainder are documented with recommended remediations.

---

## 2. Findings

### A. Authentication & Authorization

| # | Sev | Finding | Status |
|---|-----|---------|--------|
| A-1 | 🔴 | **Privilege escalation: any admin could create/promote owner accounts.** `users.create` / `users.update` were `adminProcedure` with no role hierarchy — an `admin` could create a new `owner`, promote themselves via a second account, reset an owner's password, or deactivate an owner. | ✅ Fixed: role-hierarchy guard in [users.ts](../packages/shared/src/trpc/routers/users.ts). Only `owner` can manage `owner`/`admin` accounts; users cannot change their own role; the last active owner cannot be demoted or deactivated. |
| A-2 | 🟠 | **No per-account lockout on web login.** Only per-IP rate limiting existed; `X-Forwarded-For` is attacker-controlled when the server is not behind a trusted proxy, so distributed password-spraying of one account was feasible. | ✅ Fixed: username-keyed lockout (5 failures / 15 min) in [server/index.ts](../packages/server/src/index.ts), plus rate limiting extended to `/auth/refresh`. |
| A-3 | 🟡 | **Stale claims in access JWT.** Role/branch are embedded in the 15-min access token; a demoted or deactivated user retains old privileges until expiry. Mitigated by short TTL and refresh-time revalidation (`getActiveAuthUser`). | ⚠️ Acceptable at 15 min TTL. If requirements tighten, check a `users.version` claim on privileged mutations. |
| A-4 | 🟡 | **Refresh-token store is in-memory.** All sessions are invalidated on server restart (availability issue, not confidentiality), and the map grew without bound (one entry per login, removed only on refresh/logout). | ✅ Fixed (memory): entries now carry an expiry and are swept hourly. ⚠️ Open (persistence): move to a `refresh_tokens` table for restart survival and cross-instance deployments. |
| A-5 | 🔵 | Desktop session tokens are UUIDv4 in an in-process Map with 12 h TTL and periodic cleanup — appropriate for a single-machine offline app. | OK as designed. |

### B. Branch / Multi-Tenant Isolation

| # | Sev | Finding | Status |
|---|-----|---------|--------|
| B-1 | 🟠 | **Expenses router had no branch isolation.** A cashier assigned to Branch A could list, create (unassigned), and delete expenses across every branch. `expenses.branchId` column existed but was never set or filtered. | ✅ Fixed: list filters by `ctx.user.branchId`, create stamps the user's branch, delete enforces a branch guard ([expenses.ts](../packages/shared/src/trpc/routers/expenses.ts)). |
| B-2 | 🟠 | **Hard branch delete orphaned rows out of isolation.** `branches.delete` removed the branch row while users, products, invoices, customers and suppliers still referenced it; SQLite FKs without `ON DELETE` semantics left dangling references and those rows silently escaped every branch filter. | ✅ Fixed: delete is refused while any users/products/sales/purchases/customers/suppliers reference the branch, with a count breakdown in the error; deactivation is the supported path ([branches.ts](../packages/shared/src/trpc/routers/branches.ts)). |
| B-3 | 🟡 | **Delivery challans and recurring invoices are not branch-scoped.** Challans join to invoices (which are scoped) but `list` exposes all branches' challans; recurring templates are global. | ⚠️ Open: derive challan scope from the underlying invoice's branch; stamp `branchId` on recurring templates. |
| B-4 | 🔵 | Categories and expense categories are global across branches. This appears intentional (shared taxonomy) but should be documented as such. | Documented in [MULTI_BRANCH_MULTI_USER.md](MULTI_BRANCH_MULTI_USER.md). |

### C. Web Server (Hono) — OWASP

| # | Sev | Finding | Status |
|---|-----|---------|--------|
| C-1 | 🟠 | **No security headers.** Responses lacked CSP, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, HSTS — the SPA was frameable (clickjacking) and had no defence-in-depth against injected scripts. | ✅ Fixed: `hono/secure-headers` with a strict CSP (`script-src 'self'`, `frame-ancestors 'none'`, pdf.js `worker-src blob:`), nosniff, no-referrer, and HSTS in production ([server/index.ts](../packages/server/src/index.ts)). |
| C-2 | 🟡 | **No request body size limit.** A single oversized JSON body could exhaust memory (DoS). | ✅ Fixed: 10 MB `bodyLimit` (accommodates base64 logo uploads) returning 413. |
| C-3 | 🟡 | **Rate-limit map grew without bound** (one entry per unique IP, never swept). | ✅ Fixed: 10-minute sweep interval; refresh-token map likewise. |
| C-4 | 🟡 | **Audit log IP/user-agent never populated on web.** The `audit_logs` table has `ip_address`/`user_agent` columns but the tRPC context doesn't receive the request, so all web audit entries lack origin data. | ✅ Fixed (05-07-2026): `requestIp`/`userAgent` threaded through `createContext` into every audit-log insert. |
| C-5 | 🔵 | `X-Forwarded-For` is trusted unconditionally for rate limiting. Fine behind a reverse proxy; spoofable when exposed directly. | ⚠️ Document: deploy behind nginx/Caddy with header sanitisation (see Docker docs), or gate on a `TRUSTED_PROXY` env var. |
| C-6 | 🔵 | JWT secret is properly fail-fast (min 32 chars, no fallback) — good. Access TTL 15 min, refresh rotation with jti tracking — good. | OK. |

### D. Desktop (Electron)

| # | Sev | Finding | Status |
|---|-----|---------|--------|
| D-1 | 🟡 | **Renderer CSP allows `unsafe-inline` + `unsafe-eval` in `script-src`.** Sandbox, context isolation and node-integration-off are all correctly set, which contains the risk, but the CSP is the last line of defence against a compromised dependency. | ⚠️ Open: Vite production builds don't need `unsafe-eval`; test removing it and hash the single inline bootstrap script if needed. |
| D-2 | 🟡 | **License activation calls `http://localhost:4000`** (plain HTTP, placeholder host). Once a real activation server exists this must be HTTPS with certificate validation, else keys/fingerprints leak and responses can be forged. | ⚠️ Open: point at production HTTPS endpoint via env/config; never ship localhost. |
| D-3 | 🔵 | Renderer `console-message` lines containing "error" are appended to `error.log` — may capture sensitive values embedded in error messages. | ⚠️ Open: run messages through `sanitizeForLog` before writing. |
| D-4 | 🔵 | Preload surface is well-scoped (typed IPC, no raw `ipcRenderer` exposure); external URL allow-list on `setWindowOpenHandler`; Google Drive refresh token encrypted via `safeStorage`. | OK — good posture. |

### E. Data Integrity & Secrets

| # | Sev | Finding | Status |
|---|-----|---------|--------|
| E-1 | 🟡 | **Third-party secrets stored in plaintext in the DB** (`smsApiKey`, `whatsappAccessToken`, bank account number in `settings`). Desktop DB is a plain SQLite file; a copied backup leaks them. Role-scrubbing on `settings.get` (cashier/viewer) exists and helps. | ✅ Fixed (05-07-2026) for API secrets: `enc:v1:` envelope — desktop `safeStorage`, server AES-256-GCM via `ENCRYPTION_KEY`; plaintext fallback with startup warning. Bank account number intentionally left plaintext (printed on invoices). |
| E-2 | 🔵 | Money handled as integer paisa throughout; invoice math centralised in `invoiceMath.ts`/`money.ts` with tests — good. | OK. |
| E-3 | 🔵 | Invoice numbering `INV-{id}` is gapless only while ids are; deleting drafts leaves gaps (GST auditors may ask). | ⚠️ Open: per-fiscal-year sequence table if statutory gapless numbering is required. |

---

## 3. OWASP Top 10 (2021) Coverage Summary

| Category | Status |
|----------|--------|
| A01 Broken Access Control | ✅ Role hierarchy fixed (A-1); branch isolation extended (B-1, B-2); B-3 open |
| A02 Cryptographic Failures | bcrypt cost 12 ✔; JWT HS256 with strong secret ✔; E-1 (secrets at rest) open |
| A03 Injection | Drizzle parameterised queries throughout ✔; Zod at every boundary ✔ |
| A04 Insecure Design | Body limit added (C-2); rate-limit sweeps (C-3) |
| A05 Security Misconfiguration | Security headers added (C-1); desktop CSP partially open (D-1) |
| A06 Vulnerable Components | 16 deprecated transitive deps flagged by pnpm — schedule an upgrade pass |
| A07 Auth Failures | Account lockout added (A-2); timing-safe compare ✔; refresh rotation ✔ |
| A08 Software/Data Integrity | Electron asar integrity ✔; auto-update disabled until signing ✔ |
| A09 Logging Failures | Audit log exists; C-4 (web IP/UA) open; D-3 (log sanitisation) open |
| A10 SSRF | No user-supplied URL fetching server-side ✔ |

---

## 4. Delivered in This Commit

- **RBAC hierarchy** — owner-only management of privileged accounts, last-owner protection, self-role-change block.
- **Branch isolation** for expenses (list/create/delete) and safe branch deletion with reference counting.
- **Web hardening** — secure headers + CSP, HSTS (prod), 10 MB body limit, refresh rate limiting, per-username lockout, bounded auth maps.
- **Invoice template system** — 5 named templates + fully custom layout builder (see [ENHANCEMENT_SUGGESTIONS.md](ENHANCEMENT_SUGGESTIONS.md) §1 for details), new `settings.invoice_layout` column with migrations for both platforms.

## 5. Recommended Next Steps (priority order)

1. **E-1** Encrypt stored API secrets (moderate effort, high impact on backup leakage).
2. **C-4** Thread request IP/UA into web audit logs (small effort).
3. **B-3** Branch-scope delivery challans + recurring invoices (small effort).
4. **A-4** Persist refresh tokens in DB (small effort, enables horizontal scaling).
5. **D-1** Drop `unsafe-eval` from desktop CSP (test pass required).
6. **D-2** Production license server over HTTPS before launch.
7. Dependency upgrade pass for deprecated transitive packages.
