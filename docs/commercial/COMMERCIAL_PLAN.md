# TradeBook — Commercial Plan

**Model:** Open Core · Free base app (MIT) · Premium features unlocked via license key · Custom dev via patch system  
**Last Updated:** April 2026  
**Status:** Planning / Pre-implementation

---

## 1. Revenue Streams

| Stream | Type | Charge |
|---|---|---|
| Premium Feature License | One-time per feature | ₹999/feature |
| Premium Bundle License | One-time all-features | ₹4,999 |
| Custom Feature Development | One-time or recurring (scoped) | ₹2,999+ per feature |
| Deployment & Setup | One-time service | ₹1,999 |
| White-labeling / Branding | One-time service | ₹3,999 |
| Staff Training | Per session | ₹999/session |
| Maintenance Plan | Recurring monthly | ₹999/month |

---

## 2. Premium Features (License-Gated)

All premium features ship inside the main app binary, locked behind an RSA-signed license key. No second installer required for the user — they paste a key into Settings → License.

### Feature Registry

| Feature ID | Name | Price | Status |
|---|---|---|---|
| `whatsapp` | WhatsApp Invoice Sharing | ₹999 | Planned |
| `sms` | SMS Payment Reminders | ₹999 | Planned |
| `barcode` | Barcode Scanner Integration | ₹999 | In Progress |
| `analytics` | Advanced Reports & Analytics | ₹999 | Implemented |
| `quotations` | Quotation Module | ₹999 | Implemented |
| `templates` | Custom Invoice Templates | ₹999 | Planned |
| `csv-import` | Bulk Product CSV Import | ₹999 | Planned |
| `multi-currency` | Multi-Currency per Invoice | ₹999 | Planned |
| `cloud-backup` | Cloud Backup (Google Drive) | ₹999 | Planned |
| `recurring` | Recurring Invoices | ₹999 | Planned |
| `gst-filing` | GST / Tax Filing Reports | ₹999 | Planned |

### Bundle Pricing

| Bundle | Includes | Price |
|---|---|---|
| Essential Pack | whatsapp + sms + barcode | ₹2,499 (save ₹498) |
| Business Pack | Essential + analytics + quotations + templates + csv-import | ₹4,999 (save ₹995) |
| All-Inclusive | All 10 features | ₹4,999 (save ₹4,991) |

---

## 3. License System Architecture

### Model: Bundle (Recommended)

All premium code lives **inside the main app**. Features are gated at both the React UI layer and the tRPC backend layer. No dynamic loading, no separate plugin file — full TypeScript type safety preserved.

```
TradeBook-3.x.0-x64.exe
└── app.asar
    ├── Free features        ← always accessible
    ├── Premium feature code ← present but locked
    └── license.ts           ← validates JWT → unlocks features[]
```

### License Key Format

A license key is an **RSA-256 signed JWT** containing:

```json
{
  "customerId": "cust_abc123",
  "email": "owner@shop.com",
  "features": ["whatsapp", "barcode", "analytics"],
  "seats": 1,
  "expiresAt": null,
  "machineId": null,
  "issuedAt": "2026-04-28T00:00:00Z",
  "iss": "tradebook-licenses"
}
```

- `features: ["all"]` = All-Inclusive bundle  
- `expiresAt: null` = lifetime (no expiry)  
- `machineId: null` = not hardware-bound (recommended for simplicity)  
- Signed with **2048-bit RSA private key** kept only on the activation server  
- Verified with **embedded public key** in the app binary (safe to include in open source)

### Key Files to Build

```
packages/
  desktop/src/main/
    license.ts          ← RSA-JWT validator + machine ID
    license-store.ts    ← read/write key from encrypted electron-store

  renderer/src/
    stores/licenseStore.ts     ← Zustand store, loaded at app start
    hooks/useLicense.ts        ← hasFeature(license, 'whatsapp') helper
    pages/settings/License.tsx ← Settings → License page (enter/view key)

  shared/src/trpc/middleware/
    requireFeature.ts   ← tRPC middleware: throws FORBIDDEN if feature missing
```

### Gating Pattern (UI)

```tsx
// In any component or page:
const license = useLicense();

{hasFeature(license, 'whatsapp') ? (
  <WhatsAppShareButton />
) : (
  <UpgradePrompt
    feature="WhatsApp Invoice Sharing"
    price="₹999"
    featureId="whatsapp"
  />
)}
```

### Gating Pattern (tRPC)

```ts
// In the premium tRPC procedure:
.use(requireFeature('whatsapp'))
.mutation(async ({ ctx, input }) => {
  // safely runs only if licensed
})
```

### Activation Flow

```
1. Customer purchases on LemonSqueezy / Razorpay
2. Webhook fires → activation server (Hono endpoint on VPS / Vercel)
3. Server generates RSA-signed JWT with purchased features[]
4. JWT emailed to customer as license key string
5. Customer opens TradeBook → Settings → License → pastes key
6. App validates JWT offline (embedded public key)
7. Features[] unlocked immediately — no restart needed
8. Key stored encrypted in electron-store
```

### Revocation (Optional)

- Online grace-period check: every 30 days, app pings activation server to confirm key not revoked
- If server unreachable, grace period continues for 30 days before prompting
- Manual revocation: mark key as revoked in activation server DB → next check blocks it

---

## 4. Custom Feature Development — Patch System

Custom features requested by paying clients are built as **patches**: a private code extension applied on top of the open-source base.

### What is a Patch?

A patch is a **private Git branch or separate private repo** that adds client-specific code to TradeBook. It is:
- Built and compiled separately (not pushed to the public GitHub repo)
- Delivered as a **custom build** of the Electron app (`TradeBook-Custom-ClientName-x64.exe`)
- Or delivered as an **ASAR patch** that replaces/extends the existing `app.asar`

### Patch Delivery Options

| Option | When to Use | How |
|---|---|---|
| **Full custom build** | Significant changes, new DB schema | New NSIS installer, replaces existing app |
| **ASAR patch** | UI-only additions, no DB changes | Replaces `resources/app.asar` only |
| **Script patch** | Config/data changes | PowerShell/Node script run once |

### Patch Development Process

```
1. Client discusses requirement → scope + price agreed in writing
2. Invoice raised and 50% advance received
3. Development starts on private branch:
   git checkout -b client/shopname-feature-name
4. Feature built, tested, and demo shared with client
5. Final 50% payment received
6. Build delivered:
   - For desktop: custom installer EXE
   - For web: Docker image or updated compose file
7. Source kept private — not merged to public repo
8. Ongoing maintenance: ₹999/month if client wants updates with future TradeBook versions
```

### Pricing (Custom Development)

| Complexity | Examples | Price Range |
|---|---|---|
| Simple | Extra report, field addition, label change | ₹2,999 – ₹4,999 |
| Medium | New module (e.g. warranty tracking, job orders) | ₹7,999 – ₹14,999 |
| Complex | Full integration (e.g. ERP sync, payment gateway) | ₹19,999 – ₹49,999 |
| Maintenance | Monthly updates, keep patch compatible with new versions | ₹999 – ₹2,999/month |

All prices are starting points. Final price agreed after requirement discussion.

### Client Isolation

Each client's custom code lives in its own private branch / repo:
```
Private GitHub org: tradebook-clients/
  shopname-warranty-module/
  retailco-crm-integration/
  wholesaler-tally-sync/
```

Custom builds are versioned with client suffix:
```
TradeBook-3.1.0-ShopName-x64.exe
```

---

## 5. Professional Services

Services are billed separately from software licenses. All services are scoped before billing.

| Service | Price | Includes |
|---|---|---|
| Installation & Setup | ₹1,999 | Remote desktop session, app install, initial config |
| Server Deployment | ₹1,999 | VPS setup, Docker Compose, domain + SSL |
| White-labeling | ₹3,999 | Custom app name, logo, color theme, installer branding |
| Data Migration | ₹2,999+ | Import from Tally, Excel, old POS — scoped per volume |
| Staff Training | ₹999/session | 1-hour remote video call, up to 5 staff |
| Code Review / Audit | ₹2,999 | Review custom patch or fork for bugs/security |
| Maintenance Plan | ₹999/month | Priority support, updates, bug fixes within 48h |

---

## 6. Payment & Delivery Stack

### Payment Collection

| Platform | Use Case | Fees |
|---|---|---|
| **LemonSqueezy** | Premium feature licenses (INR + global) | 5% + Stripe fees |
| **Razorpay** | India-specific payments, UPI, net banking | 2% per transaction |
| **Bank Transfer / UPI** | Services, custom dev (manual invoice) | 0% |

### License Key Delivery

- LemonSqueezy has built-in License Keys API — can use their keys directly OR generate custom JWT keys via webhook
- Custom JWT approach recommended: gives full control over `features[]` payload and revocation

### Activation Server

A minimal **Hono** endpoint (deploy free on Vercel or Railway):

```
POST /activate
  body: { orderId, email, productId }
  → validates order with LemonSqueezy API
  → generates RSA-signed JWT
  → emails key to customer
  → logs to DB

POST /verify
  body: { licenseKey }
  → checks key not revoked
  → returns { valid: boolean, features: string[] }

POST /revoke (admin only)
  body: { licenseKey }
  → marks key as revoked in DB
```

---

## 7. Implementation Phases

### Phase 1 — Foundation (implement now, in public repo)
- [x] `packages/desktop/src/main/license.ts` — RSA-JWT validator
- [x] `packages/desktop/src/main/license-store.ts` — file-based storage in `userData/tradebook-license.key`
- [x] `packages/renderer/src/stores/license.store.ts` — Zustand store
- [x] `packages/renderer/src/hooks/useLicense.ts` — `hasFeature()` helper
- [x] `packages/renderer/src/pages/settings/License.tsx` — key entry UI
- [x] `packages/shared/src/trpc/init.ts` — `requireFeature()` middleware factory
- [x] IPC handlers: `license:activate`, `license:status`, `license:clear`
- [x] Generate RSA keypair — private key saved to `E:/Git/tradebook-license-PRIVATE.pem` (NOT in repo)
- [x] Embed public key in `license.ts`

### Phase 2 — Gate first premium feature (barcode scanner, already in progress)
- [x] Install `@zxing/browser` + `@zxing/library` in `@tradebook/renderer`
- [x] Build `BarcodeScanner` component (camera modal, auto-detect, fill barcode field)
- [x] Build `UpgradePrompt` component (inline + card variants, link to Settings → License)
- [x] Gate scanner in `Products.tsx` behind `hasFeature(payload, 'barcode')`
- [x] Show `UpgradePrompt` inline when unlicensed user clicks scan button
- [ ] Test full license activate → unlock flow (manual — generate key in admin UI, paste into TradeBook Settings → License)

### Phase 3 — Activation server + Admin GUI (local, private repo)

**Architecture decision:** Run the activation server **locally on your machine** (not cloud-hosted), accessible only to you. This keeps costs at zero, keeps customer data fully private, and lets you run it only when needed (key generation is not a real-time operation — customers wait for email).

**Status: ✅ IMPLEMENTED** — project lives at `E:\D\tradebook-admin\`

**To start:**
```powershell
# One command — opens server in new window, UI in current:
powershell -File E:\D\tradebook-admin\start.ps1

# Or manually:
# Terminal 1: Push-Location E:\D\tradebook-admin\server; .\node_modules\.bin\tsx src/index.ts
# Terminal 2: Push-Location E:\D\tradebook-admin\admin-ui; .\node_modules\.bin\vite
# → open http://localhost:5173
```

**Key implementation notes:**
- Uses `@libsql/client` instead of `better-sqlite3` (avoids VS C++ Build Tools requirement)
- RSA keys: `data/private.pem` (copied from `E:\Git\tradebook-license-PRIVATE.pem`) + `data/public.pem` (auto-extracted via `node extract-pubkey.mjs`)
- DB auto-created on first server start at `data/tradebook-admin.db` (gitignored)
- SMTP configured via `server/.env` (see README.md)

#### 3A — Activation Server (Hono + SQLite, local)

```
tradebook-admin/           ← private repo, NEVER published
  server/
    src/
      index.ts             ← Hono app, listens on localhost:4000
      db.ts                ← better-sqlite3 + Drizzle schema
      routes/
        keys.ts            ← POST /generate, POST /revoke, GET /verify
        customers.ts       ← CRUD for customer records
        register.ts        ← POST /register (called by TradeBook app on activation)
      lib/
        jwt.ts             ← RSA-JWT generation using jose + private key
        email.ts           ← Nodemailer/Resend: send key to customer
    data/
      tradebook-admin.db   ← SQLite DB (gitignored)
      private.pem          ← RSA private key (gitignored, copied from safe storage)
  admin-ui/                ← React + Vite admin dashboard
    src/
      pages/
        Customers.tsx      ← customer list, search, add/edit
        Keys.tsx           ← key list, status (active/revoked), copy
        GenerateKey.tsx    ← form: pick customer + features + expiry → generate + email
        Revoke.tsx         ← search key or customer → revoke with reason
        Dashboard.tsx      ← stats: total keys, active, revoked, revenue estimate
      components/
        FeatureSelector.tsx ← checkbox grid of the 10 premium features + bundles
```

#### 3B — Database Schema (SQLite, Drizzle ORM)

```sql
customers
  id, name, email, phone, businessName, city,
  notes, createdAt, updatedAt

license_keys
  id, customerId (FK), keyHash (SHA-256 of JWT, for lookup),
  features (JSON array), seats, expiresAt (null=lifetime),
  issuedAt, revokedAt (null=active), revokeReason,
  notes, orderId (optional, for LemonSqueezy link)

machine_registrations
  id, keyId (FK), machineFingerprint, registeredAt, lastSeenAt
  (seats enforcement: reject if count(keyId) >= seats)
```

#### 3C — API Endpoints

```
POST /generate
  body: { customerId, features[], seats, expiresAt?, notes? }
  → generate RSA-JWT → store hash in DB → optionally email customer
  → return { licenseKey: "eyJ..." }

POST /register                    ← called by TradeBook app on activation
  body: { licenseKey, machineFingerprint }
  → verify JWT signature
  → count existing registrations for this key
  → if count < seats: register machine, return { ok: true, features[] }
  → if count >= seats: return { ok: false, reason: 'seat_limit_reached' }

POST /verify                      ← optional periodic re-check (every 30 days)
  body: { licenseKey, machineFingerprint }
  → check key not revoked + machine still registered
  → return { valid: boolean, features[] }

POST /revoke
  body: { licenseKey, reason }
  → set revokedAt + revokeReason in DB
  → key fails on next /verify check

GET /customers                    ← admin GUI data
GET /customers/:id
POST /customers
PUT /customers/:id

GET /keys                         ← admin GUI data
GET /keys?customerId=:id
GET /stats                        ← dashboard counts
```

#### 3D — TradeBook App Changes (client side, Option 4)

1. **On activation** (`license:activate` IPC): after local JWT verification passes, call `POST /register` with the machine fingerprint. If `ok: false`, show "Seat limit reached — contact support."
2. **Periodic check** (every 30 days): call `POST /verify` in background. If invalid, show non-blocking banner "License check failed — please reconnect to internet."
3. **Machine fingerprint**: hash of `os.hostname() + os.cpus()[0].model + os.platform()` — stable across reboots, changes on hardware swap (expected)
4. **Offline grace**: if `/register` or `/verify` times out (no internet), proceed normally — online check is advisory, not a hard gate

#### 3E — Admin GUI Features

| Page | Features |
|------|---------|
| **Dashboard** | Total customers, keys issued, keys active, keys revoked, estimated revenue (keys × ₹999) |
| **Customers** | List with search, add new customer, edit contact details, view all keys per customer |
| **Generate Key** | Select customer (or add new inline), checkbox grid for features, seats spinner, expiry picker (or lifetime), notes field, Preview JWT payload → Generate → auto-send email toggle |
| **Keys** | Table: customer, features chips, issued date, expiry, status (active/revoked), seat usage (X/Y), copy key button, revoke button |
| **Revoke** | Search by email or key prefix → one-click revoke with reason dropdown (refund/abuse/expired-custom/other) |
| **Settings** | SMTP config for email, activation server URL (what to embed in TradeBook builds) |

- [x] Hono server setup (`tradebook-admin/server/`) — `@hono/node-server`, port 4000
- [x] SQLite schema (customers, license_keys, machine_registrations) with Drizzle + `@libsql/client` (no native build required)
- [x] `POST /generate` — RSA-JWT creation with private key
- [x] `POST /register` — seat enforcement (count machines per key)
- [x] `POST /verify` — revocation check
- [x] `POST /revoke` — mark key revoked (+ `POST /unrevoke`)
- [x] Customer CRUD endpoints (GET with search, GET/:id with keys, POST, PUT, DELETE)
- [x] React + Vite admin UI (`tradebook-admin/admin-ui/`)
- [x] Dashboard page (stats: customers, total/active/revoked keys, estimated revenue)
- [x] Customers page (list with search, add/edit modal, delete)
- [x] Generate Key page (customer picker, bundle presets, feature checkboxes, seats, expiry, JWT output + copy, email toggle)
- [x] Keys page (table with seat usage X/Y, feature chips, copy, revoke/restore)
- [x] Revoke page (search by email/name/key prefix, one-click revoke with reason)
- [x] Email delivery (Nodemailer with any SMTP — Gmail app password works; configure via `.env`)
- [x] TradeBook app: `POST /register` call on activation (blocks on `seat_limit_reached` / `key_revoked`; offline grace if server unreachable)
- [x] TradeBook app: 30-day periodic `/verify` background check (sends `license:revoked` IPC event to renderer if revoked)
- [x] Machine fingerprint helper in desktop main process (`os.hostname + cpu[0].model + platform` → SHA-256)

### Phase 4 — Payment pages
- [ ] LemonSqueezy products per feature
- [ ] LemonSqueezy bundle products
- [ ] Update `docs/index.html` pricing section with buy links
- [ ] Thank-you / delivery page

### Phase 5 — First custom patch delivery
- [ ] Set up `tradebook-clients/` private GitHub org
- [ ] Document patch build process (internal)
- [ ] Create patch build script (takes base + patch branch → outputs custom installer)

---

## 8. Legal & Licensing Notes

- **Core app**: MIT License — anyone can use, fork, modify, self-host for free
- **Premium code** (inside the binary): Proprietary — not published to GitHub, not MIT
- **Client patches**: Proprietary per client — IP stays with TradeBook dev unless agreed otherwise in writing
- **License keys**: Non-transferable — tied to customer email, not resellable
- **Refund policy**: No refund after key is activated (key works offline indefinitely once issued)

### MIT Compatibility

MIT allows the core to be open source while keeping the premium code closed. The open-source community gets the full free app. Premium features are additive, not removing anything from the free tier.

The public GitHub repo will **never** contain:
- RSA private key
- Client patch code
- Activation server source
- Customer license database

---

## 9. Positioning Summary

```
Free tier  →  Full-featured for most small businesses (zero cost, always)
Premium    →  Power features for growing businesses (₹999 one-time per feature)
Services   →  Human help: setup, training, custom builds (₹999 – ₹49,999)
```

Target customer: Indian kirana shops, retailers, wholesalers, service businesses  
Primary differentiator: Free core + affordable one-time premiums vs. ₹500–₹2,000/month SaaS alternatives  
Support channel: Email + WhatsApp (direct, no ticket queue)
