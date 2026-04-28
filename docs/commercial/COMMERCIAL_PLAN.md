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
| `analytics` | Advanced Analytics Dashboard | ₹999 | Planned |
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
| Business Pack | Essential + analytics + templates + csv-import | ₹3,999 (save ₹1,995) |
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
- [ ] `packages/desktop/src/main/license.ts` — RSA-JWT validator
- [ ] `packages/desktop/src/main/license-store.ts` — encrypted storage via electron-store
- [ ] `packages/renderer/src/stores/licenseStore.ts` — Zustand store
- [ ] `packages/renderer/src/hooks/useLicense.ts` — `hasFeature()` helper
- [ ] `packages/renderer/src/pages/settings/License.tsx` — key entry UI
- [ ] `packages/shared/src/trpc/middleware/requireFeature.ts` — tRPC guard
- [ ] IPC handlers: `license:activate`, `license:validate`, `license:clear`
- [ ] Generate RSA keypair — store private key securely (NOT in repo)
- [ ] Embed public key in `license.ts`

### Phase 2 — Gate first premium feature (barcode scanner, already in progress)
- [ ] Build barcode scanner behind `hasFeature(license, 'barcode')`
- [ ] Add `<UpgradePrompt>` component
- [ ] Test full license activate → unlock flow

### Phase 3 — Activation server
- [ ] Hono project on Railway / Vercel (private repo)
- [ ] LemonSqueezy webhook handler
- [ ] JWT generation with RSA private key
- [ ] Email delivery (Resend or Nodemailer)
- [ ] Revocation DB (PostgreSQL or SQLite)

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
