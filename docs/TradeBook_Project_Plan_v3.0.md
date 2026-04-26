# TradeBook v3.0 — Unified Web & Desktop Trade Management Platform
## Complete Greenfield Development Plan · Production-Ready · Industry-Compliant

**Document Version:** 3.0  
**Date:** March 27, 2026  
**Status:** Active Development Blueprint  
**Based on:** Lessons learned from v1.0 + v2.x implementation cycles

---

## TABLE OF CONTENTS

1. [Executive Summary](#1-executive-summary)
2. [Vision & Design Philosophy](#2-vision--design-philosophy)
3. [User Personas & Jobs-to-be-Done](#3-user-personas--jobs-to-be-done)
4. [Technology Stack](#4-technology-stack)
5. [System Architecture](#5-system-architecture)
6. [Database Schema](#6-database-schema)
7. [Feature Specification](#7-feature-specification)
8. [UX Design System](#8-ux-design-system)
9. [API Contract](#9-api-contract)
10. [Security Architecture](#10-security-architecture)
11. [PDF & Print Engine](#11-pdf--print-engine)
12. [Deployment Architecture](#12-deployment-architecture)
13. [Development Phases](#13-development-phases)
14. [Testing Strategy](#14-testing-strategy)
15. [Performance Targets](#15-performance-targets)
16. [Compliance & Standards](#16-compliance--standards)

---

## 1. EXECUTIVE SUMMARY

**TradeBook v3** is a unified trade management platform that runs identically as a **self-hosted web application** and a **native Electron desktop app** (Windows/Linux/macOS) from a single codebase.

### Core Problem Solved

Small and medium businesses (SMBs) in emerging markets manage inventory, invoices, and financial records in paper ledgers, disconnected spreadsheets, or expensive ERP systems. TradeBook replaces all three with a fast, secure, bilingual, offline-capable system that feels as good as a mobile app.

### What Makes v3 Different From v2

| Concern | v2 (Current) | v3 (New) |
|---------|-------------|---------|
| Platform | Electron-only | Web + Electron unified |
| Auth | Simple bcrypt sessions | JWT + refresh tokens; multi-user concurrent |
| Data layer | Raw better-sqlite3 | Drizzle ORM + type-safe migrations |
| API | Direct IPC calls | tRPC over HTTP + IPC transparent adapter |
| Real-time | None | WebSocket push for multi-tab/user sync |
| PDF | @react-pdf/renderer (blob worker) | React-PDF with server-side rendering fallback |
| Backup | Encrypted file | Encrypted file + optional cloud (S3/Backblaze) |
| Invoices | Basic | GST/VAT-compliant, e-invoice ready |
| POS | Basic screen | Full POS with barcode scanner, cash drawer |
| Print | `window.print()` dark screen | Dedicated print stylesheet + PDF route |
| Multi-branch | Not supported | Branch-aware data isolation |
| i18n | None | English + Hindi support |

---

## 2. VISION & DESIGN PHILOSOPHY

### 2.1 Core Principles

**1. Offline-First, Sync When Available**  
All business operations work without internet. Data lives in SQLite (desktop) or PostgreSQL (self-hosted web). When connectivity returns, background sync resolves conflicts using CRDT-inspired last-write-wins with per-field timestamps.

**2. One Codebase, Two Runtimes**  
The React frontend and tRPC API layer run identically in the browser and inside Electron's renderer. A thin adapter layer (`platform.ts`) switches between `fetch()` HTTP calls (web) and Electron IPC (desktop). No `if (isElectron)` scattered in UI code.

**3. Zero-Config Installation**  
Desktop: double-click installer, done.  
Web: `docker compose up -d`, done.  
No database setup, no connection strings, no environment variables required for basic use.

**4. Accountant-Grade Accuracy**  
All monetary values stored as integers in paisa/cents (never floats). Every financial mutation is inside a database transaction. No partial state is ever persisted. Double-entry bookkeeping principles enforced at the DB layer.

**5. Keyboard-First Power User Mode**  
Every core workflow reachable within 3 keystrokes. Command palette (`Ctrl+K`) for everything. Tab-through invoice line entry without mouse. POS mode operable with numpad only.

**6. Data Portability Always**  
Every list, every report → CSV/Excel/PDF in one click. Full database export at any time. No data lock-in.

### 2.2 Aesthetic Direction

- **Dark mode primary** (slate-950 background, slate-800 cards, indigo-500 accent)
- **Light mode fully supported** (white background, slate-100 cards)
- **Dense layout** — show maximum data without scrolling, like a professional accounting tool
- **Print layouts** — pure white, clean typography, black ink — look like professionally typeset forms
- **Color semantics** — green = money in / positive, red = money out / negative, amber = warning, indigo = primary action

---

## 3. USER PERSONAS & JOBS-TO-BE-DONE

### Persona 1: "The Shop Owner" (Primary)
- **Profile:** Runs a hardware/grocery/electronics shop, 25–55 years old, basic computer literacy
- **Device:** Windows desktop or laptop, sometimes an Android tablet at the counter
- **JTBD:**
  - Make a sale in less than 30 seconds
  - Know stock levels without counting
  - Print a professional invoice for customers
  - See if a customer owes money
  - Know end-of-day cash position
- **Pain Points:** Current tools (Excel/paper) can't track who owes what, no automatic stock deduction

### Persona 2: "The Accountant / Manager" (Secondary)
- **Profile:** Manages books for one or more businesses, 30–50 years old, proficient with Excel
- **Device:** Windows desktop, multiple monitors
- **JTBD:**
  - Run profit & loss by date range in seconds
  - Export clean Excel files for tax filing
  - Track purchase costs vs selling prices
  - Monitor which suppliers to pay this week
  - Catch discrepancies in stock vs invoices
- **Pain Points:** Month-end reporting takes days; reconciling paper invoices is error-prone

### Persona 3: "The Wholesale Trader" (Secondary)
- **Profile:** Buys in bulk, sells to shops; 35–55 years old
- **Device:** Desktop + mobile
- **JTBD:**
  - Manage large purchase orders with many SKUs
  - Print wholesale invoices with batch prices
  - Track which shop owes how much
  - Generate supplier payment summaries
- **Pain Points:** Each customer is a business; needs B2B-style invoices with tax breakdowns

### Persona 4: "The Business Owner (Remote)" (Tertiary)
- **Profile:** Owner not physically present, checks in remotely
- **Device:** Mobile browser, tablet
- **JTBD:**
  - See today's sales dashboard from phone
  - Approve refunds or discounts remotely
  - Review end-of-month reports
- **Pain Points:** Can never see real-time numbers without calling the store

---

## 4. TECHNOLOGY STACK

### 4.1 Definitive Stack (v3)

| Layer | Technology | Version | Rationale |
|-------|-----------|---------|-----------|
| **Language** | TypeScript | 5.4+ | Full-stack type safety, strict mode |
| **Frontend** | React | 19 (stable) | Concurrent rendering, Server Components ready |
| **Build** | Vite + electron-vite | 5.x | Sub-second HMR, ES modules native |
| **Desktop shell** | Electron | 33+ | Latest Chromium, V8, security improvements |
| **Styling** | Tailwind CSS v4 | 4.x | Zero-runtime, CSS-first config |
| **UI Components** | Radix UI Primitives | 2.x | Accessible, unstyled, composable |
| **Icons** | Lucide React | latest | MIT, consistent stroke-based, tree-shaken |
| **State (client)** | Zustand | 5.x | Zero boilerplate, devtools, persist middleware |
| **Forms** | React Hook Form + Zod | latest | Performance, schema-first validation |
| **API layer** | tRPC v11 | 11.x | End-to-end type-safe, supports HTTP + batch |
| **ORM** | Drizzle ORM | latest | Type-safe SQL, push migrations, lightweight |
| **DB (desktop)** | SQLite via better-sqlite3 | 11.x | Synchronous, embedded, zero-server |
| **DB (web)** | PostgreSQL | 16+ | ACID, concurrent writes, full-text search |
| **DB (migrations)** | Drizzle Kit | latest | generate/push/studio support |
| **Charts** | Recharts | 2.x | React-native, composable, accessible |
| **PDF** | @react-pdf/renderer | 4.x | JSX-based, server + browser, consistent |
| **Real-time** | Socket.IO or native WS | — | Multi-tab sync, live dashboard |
| **Auth (web)** | JWT access + refresh tokens | — | Stateless, cookie httpOnly refresh |
| **Auth (desktop)** | In-process session store | — | bcrypt + in-memory session |
| **Encryption (DB)** | Custom AES-256-GCM backup | — | Already implemented, extend to DB file |
| **Testing** | Vitest + Testing Library + Playwright | — | Unit, integration, E2E |
| **Packaging** | electron-builder | 25.x | NSIS installer, delta updates |
| **Web server** | Hono | 4.x | Ultra-fast, edge-ready, runs in Node or CF Workers |
| **Docker** | docker compose | v2 | Production web deployment |

### 4.2 Why Hono Over Express

Hono is used for the web server (non-Electron path) because:
- Sub-millisecond overhead, runs on Node.js / Bun / Cloudflare Workers / Deno
- First-class TypeScript with no `@types/*` packages needed
- tRPC integrates cleanly via `hono-trpc-adapter`
- Can serve SSR React frames for initial load performance

### 4.3 Why Drizzle Over Raw SQL

- Schema defined in TypeScript → auto-generates SQL migrations
- Query builder is typed → no string interpolation, zero SQL injection surface
- supports both SQLite and PostgreSQL with the same queries (with minor dialect differences)
- `drizzle-kit studio` = free visual DB browser during development

---

## 5. SYSTEM ARCHITECTURE

### 5.1 Runtime Modes

```
┌───────────────────────────────────────────────────────────┐
│                    SHARED FRONTEND                         │
│  React 19 + tRPC Client + Zustand + Tailwind              │
│  (compiled once, runs in both runtimes)                    │
└───────────────────────────────────────────────────────────┘
              │                           │
    ┌─────────▼──────────┐     ┌──────────▼──────────────┐
    │  ELECTRON RUNTIME  │     │     WEB RUNTIME          │
    │                    │     │                          │
    │  Preload: IPC      │     │  Hono HTTP Server        │
    │  Main: tRPC router │     │  tRPC via HTTP           │
    │  SQLite (local)    │     │  PostgreSQL (hosted)     │
    │  File system ops   │     │  S3 backups (optional)   │
    │  Native menus      │     │  WebSocket server        │
    │  Auto-updater      │     │  Nginx reverse proxy     │
    └────────────────────┘     └──────────────────────────┘
```

### 5.2 Folder Structure (v3)

```
tradebook/
├── packages/
│   ├── shared/                  # Pure TypeScript — no platform deps
│   │   ├── schema/              # Drizzle schema + Zod types
│   │   │   ├── tables.ts        # All table definitions
│   │   │   └── validators.ts    # Zod schemas for all entities
│   │   ├── trpc/
│   │   │   ├── router.ts        # Master tRPC router (all procedures)
│   │   │   ├── routers/         # Feature routers (products, invoices…)
│   │   │   └── context.ts       # tRPC context type
│   │   ├── services/            # Business logic (no DB/IPC imports)
│   │   │   ├── invoice.service.ts
│   │   │   ├── inventory.service.ts
│   │   │   └── report.service.ts
│   │   └── utils/
│   │       ├── money.ts         # Integer money arithmetic (paisa/cents)
│   │       ├── formatters.ts    # Currency/date/number formatting
│   │       └── validators.ts    # Common validation helpers
│   │
│   ├── desktop/                 # Electron-specific
│   │   ├── main/
│   │   │   ├── index.ts         # app.whenReady, BrowserWindow, tray
│   │   │   ├── menu.ts          # Application menu + shortcuts
│   │   │   └── updater.ts       # electron-updater
│   │   ├── preload/
│   │   │   └── index.ts         # contextBridge IPC bridge
│   │   ├── db/
│   │   │   ├── adapter.ts       # SQLite Drizzle adapter
│   │   │   └── migrations/      # Generated migration files
│   │   ├── trpc/
│   │   │   └── handler.ts       # IPC → tRPC handler
│   │   └── services/
│   │       ├── backup.ts        # Encrypted backup/restore
│   │       └── window-state.ts  # Persist window size/position
│   │
│   ├── server/                  # Web server (Hono)
│   │   ├── index.ts             # Entry point
│   │   ├── db/
│   │   │   ├── adapter.ts       # PostgreSQL Drizzle adapter
│   │   │   └── seed.ts          # Demo data seeder
│   │   ├── trpc/
│   │   │   └── handler.ts       # HTTP → tRPC handler
│   │   ├── auth/
│   │   │   ├── jwt.ts           # JWT issue/verify
│   │   │   └── middleware.ts    # Auth middleware for Hono
│   │   └── ws/
│   │       └── sync.ts          # WebSocket broadcast on mutations
│   │
│   └── renderer/                # React app (web + Electron renderer)
│       ├── src/
│       │   ├── main.tsx
│       │   ├── App.tsx
│       │   ├── platform.ts      # ← THE adapter: IPC or fetch
│       │   ├── trpc.ts          # tRPC React Query setup
│       │   ├── components/
│       │   │   ├── ui/          # Atomic components (Button, Input…)
│       │   │   ├── layout/      # AppShell, Header, Sidebar
│       │   │   ├── forms/       # Shared form widgets
│       │   │   ├── invoices/    # Invoice-specific components
│       │   │   └── reports/     # Report layouts + PDF templates
│       │   ├── pages/
│       │   │   ├── dashboard/
│       │   │   ├── pos/
│       │   │   ├── products/
│       │   │   ├── sales/
│       │   │   ├── purchases/
│       │   │   ├── inventory/
│       │   │   ├── customers/
│       │   │   ├── suppliers/
│       │   │   ├── reports/
│       │   │   ├── settings/
│       │   │   └── auth/
│       │   ├── stores/
│       │   ├── hooks/
│       │   └── styles/
│       └── public/
│           └── print.css        # Print-specific stylesheet
│
├── docker/
│   ├── Dockerfile
│   ├── docker-compose.yml
│   └── nginx.conf
├── electron-builder.yml
├── package.json                 # Monorepo root (pnpm workspaces)
├── turbo.json                   # Turborepo build pipeline
└── tsconfig.base.json
```

### 5.3 Platform Adapter Pattern

This is the key architectural innovation that replaces all the `if (isElectron)` hacks:

```typescript
// packages/renderer/src/platform.ts

export interface Platform {
  /** Call a tRPC procedure — implemented differently per runtime */
  call: <T>(path: string, input?: unknown) => Promise<T>
  /** Platform-specific capabilities */
  capabilities: {
    canPrint: boolean
    canSaveFile: boolean
    canOpenFile: boolean
    hasNativeMenu: boolean
  }
  /** Open native file dialog (desktop only, browser uses <input type=file>) */
  openFile?: (filter?: string) => Promise<string | null>
  /** Save a file to disk (desktop: native dialog, browser: download) */
  saveFile?: (filename: string, data: Blob) => Promise<void>
}

// Loaded at startup based on runtime detection
export const platform: Platform = window.__ELECTRON__
  ? await import('./platform.electron')
  : await import('./platform.web')
```

All UI code calls `platform.call(...)` — never `window.api.*` or `fetch(...)` directly. The tRPC client wraps this seamlessly.

---

## 6. DATABASE SCHEMA

### 6.1 Design Principles

1. **Money as integers** — all monetary columns stored in smallest currency unit (paisa, cents). Divide by 100 at display layer only.
2. **Soft deletes** — `deleted_at TIMESTAMPTZ` on all main tables; `is_deleted` boolean index for query performance.
3. **Audit trail** — every mutation records `created_by`, `updated_by`, `created_at`, `updated_at`.
4. **Optimistic concurrency** — `version INTEGER` column on mutable records for conflict detection.
5. **Branch-aware** — `branch_id` on transactional tables for multi-location support.

### 6.2 Full Schema (Drizzle TypeScript → SQLite/PostgreSQL)

```typescript
// packages/shared/schema/tables.ts

import { sqliteTable, integer, real, text, blob } from 'drizzle-orm/sqlite-core'
// (PostgreSQL uses pgTable, timestamp, serial — same shape)

// ── Core lookup tables ──────────────────────────────────────────────────────

export const branches = sqliteTable('branches', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  name:        text('name').notNull(),
  address:     text('address').default(''),
  phone:       text('phone').default(''),
  isDefault:   integer('is_default', { mode: 'boolean' }).default(true),
  createdAt:   text('created_at').notNull().default(sql`(datetime('now'))`),
})

export const users = sqliteTable('users', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  username:     text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName:  text('display_name').notNull(),
  role:         text('role', { enum: ['owner', 'admin', 'cashier', 'viewer'] }).notNull().default('cashier'),
  branchId:     integer('branch_id').references(() => branches.id),
  isActive:     integer('is_active', { mode: 'boolean' }).notNull().default(true),
  pinHash:      text('pin_hash'),
  lastLoginAt:  text('last_login_at'),
  version:      integer('version').notNull().default(0),
  createdAt:    text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:    text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const settings = sqliteTable('settings', {
  id:                  integer('id').primaryKey().default(1),  // singleton
  businessName:        text('business_name').notNull().default(''),
  businessAddress:     text('business_address').default(''),
  businessPhone:       text('business_phone').default(''),
  businessEmail:       text('business_email').default(''),
  businessTaxId:       text('business_tax_id').default(''),    // GST/NTN/VAT number
  businessLogo:        blob('business_logo'),
  currencyCode:        text('currency_code').notNull().default('PKR'),
  currencySymbol:      text('currency_symbol').notNull().default('Rs.'),
  taxLabel:            text('tax_label').notNull().default('Tax'),
  defaultTaxRate:      integer('default_tax_rate').notNull().default(0),   // stored as basis points (1750 = 17.50%)
  invoicePrefix:       text('invoice_prefix').notNull().default('INV'),
  purchasePrefix:      text('purchase_prefix').notNull().default('PO'),
  lowStockThreshold:   integer('low_stock_threshold').notNull().default(10),
  backupPath:          text('backup_path').default(''),
  autoBackupEnabled:   integer('auto_backup_enabled', { mode: 'boolean' }).default(false),
  autoBackupInterval:  integer('auto_backup_interval').default(7),         // days
  theme:               text('theme', { enum: ['light', 'dark', 'system'] }).default('dark'),
  language:            text('language', { enum: ['en', 'ur', 'ar'] }).default('en'),
  fiscalYearStart:     text('fiscal_year_start').default('01-01'),          // MM-DD
  posMode:             integer('pos_mode', { mode: 'boolean' }).default(false),
  updatedAt:           text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const categories = sqliteTable('categories', {
  id:          integer('id').primaryKey({ autoIncrement: true }),
  name:        text('name').notNull().unique(),
  description: text('description').default(''),
  color:       text('color').default('#6366f1'),
  sortOrder:   integer('sort_order').default(0),
  isActive:    integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt:   text('created_at').notNull().default(sql`(datetime('now'))`),
})

// ── Products ────────────────────────────────────────────────────────────────

export const products = sqliteTable('products', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  sku:            text('sku').notNull().unique(),
  barcode:        text('barcode').unique(),
  name:           text('name').notNull(),
  nameUrdu:       text('name_urdu').default(''),
  description:    text('description').default(''),
  categoryId:     integer('category_id').references(() => categories.id),
  unit:           text('unit').notNull().default('pcs'),
  // Money columns: stored in paisa (integer). Divide by 100 at display.
  costPrice:      integer('cost_price').notNull().default(0),      // weighted avg
  sellingPrice:   integer('selling_price').notNull().default(0),
  wholesalePrice: integer('wholesale_price').default(0),
  mrp:            integer('mrp').default(0),                       // max retail price
  taxRate:        integer('tax_rate'),                             // null = use settings default; basis points
  quantity:       real('quantity').notNull().default(0),           // REAL for decimal units (kg, ltr)
  reservedQty:    real('reserved_qty').notNull().default(0),       // locked by pending orders
  minStock:       real('min_stock').notNull().default(0),
  maxStock:       real('max_stock'),
  location:       text('location').default(''),
  image:          blob('image'),
  isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  createdBy:      integer('created_by').references(() => users.id),
  createdAt:      text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:      text('updated_at').notNull().default(sql`(datetime('now'))`),
})

// ── Suppliers ───────────────────────────────────────────────────────────────

export const suppliers = sqliteTable('suppliers', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  name:         text('name').notNull(),
  companyName:  text('company_name').default(''),
  phone:        text('phone').default(''),
  phone2:       text('phone2').default(''),
  email:        text('email').default(''),
  address:      text('address').default(''),
  city:         text('city').default(''),
  taxId:        text('tax_id').default(''),
  creditLimit:  integer('credit_limit').default(0),               // paisa
  creditDays:   integer('credit_days').default(0),
  openingBalance: integer('opening_balance').default(0),          // paisa, positive = we owe them
  balance:      integer('balance').notNull().default(0),          // current payable
  notes:        text('notes').default(''),
  isActive:     integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:    text('deleted_at'),
  createdAt:    text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:    text('updated_at').notNull().default(sql`(datetime('now'))`),
})

// ── Customers ───────────────────────────────────────────────────────────────

export const customers = sqliteTable('customers', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  name:           text('name').notNull(),
  companyName:    text('company_name').default(''),
  phone:          text('phone').default(''),
  phone2:         text('phone2').default(''),
  email:          text('email').default(''),
  address:        text('address').default(''),
  city:           text('city').default(''),
  taxId:          text('tax_id').default(''),
  customerType:   text('customer_type', { enum: ['retail', 'wholesale', 'vip'] }).default('retail'),
  creditLimit:    integer('credit_limit').default(0),
  creditDays:     integer('credit_days').default(0),
  openingBalance: integer('opening_balance').default(0),           // positive = they owe us
  balance:        integer('balance').notNull().default(0),
  loyaltyPoints:  integer('loyalty_points').notNull().default(0),
  notes:          text('notes').default(''),
  isActive:       integer('is_active', { mode: 'boolean' }).notNull().default(true),
  deletedAt:      text('deleted_at'),
  createdAt:      text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:      text('updated_at').notNull().default(sql`(datetime('now'))`),
})

// ── Purchase Invoices ────────────────────────────────────────────────────────

export const purchaseInvoices = sqliteTable('purchase_invoices', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  invoiceNo:      text('invoice_no').notNull().unique(),
  supplierId:     integer('supplier_id').references(() => suppliers.id),
  supplierRef:    text('supplier_ref').default(''),               // supplier's own invoice number
  branchId:       integer('branch_id').references(() => branches.id),
  invoiceDate:    text('invoice_date').notNull(),                  // ISO date YYYY-MM-DD
  dueDate:        text('due_date'),
  status:         text('status', { enum: ['draft', 'confirmed', 'paid', 'partial', 'cancelled'] }).notNull().default('confirmed'),
  subtotal:       integer('subtotal').notNull().default(0),        // paisa, before discount+tax
  discountType:   text('discount_type', { enum: ['fixed', 'percent'] }).default('fixed'),
  discountValue:  integer('discount_value').notNull().default(0),  // paisa or basis-points
  discountAmount: integer('discount_amount').notNull().default(0), // computed, paisa
  taxAmount:      integer('tax_amount').notNull().default(0),      // paisa
  shippingCost:   integer('shipping_cost').notNull().default(0),   // paisa
  total:          integer('total').notNull().default(0),           // paisa
  amountPaid:     integer('amount_paid').notNull().default(0),     // paisa
  notes:          text('notes').default(''),
  attachmentPath: text('attachment_path').default(''),
  createdBy:      integer('created_by').references(() => users.id),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  createdAt:      text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:      text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const purchaseInvoiceItems = sqliteTable('purchase_invoice_items', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  invoiceId:       integer('invoice_id').notNull().references(() => purchaseInvoices.id, { onDelete: 'cascade' }),
  productId:       integer('product_id').references(() => products.id),
  productName:     text('product_name').notNull(),                 // snapshot at time of invoice
  sku:             text('sku').notNull(),
  unit:            text('unit').notNull().default('pcs'),
  quantity:        real('quantity').notNull(),
  costPrice:       integer('cost_price').notNull(),               // paisa, unit cost at time
  discountAmount:  integer('discount_amount').notNull().default(0),
  taxRate:         integer('tax_rate').notNull().default(0),       // basis points
  taxAmount:       integer('tax_amount').notNull().default(0),
  lineTotal:       integer('line_total').notNull(),                // paisa
  sortOrder:       integer('sort_order').default(0),
})

// ── Sale Invoices ────────────────────────────────────────────────────────────

export const saleInvoices = sqliteTable('sale_invoices', {
  id:             integer('id').primaryKey({ autoIncrement: true }),
  invoiceNo:      text('invoice_no').notNull().unique(),
  customerId:     integer('customer_id').references(() => customers.id),
  branchId:       integer('branch_id').references(() => branches.id),
  invoiceDate:    text('invoice_date').notNull(),
  dueDate:        text('due_date'),
  invoiceType:    text('invoice_type', { enum: ['retail', 'wholesale', 'pos'] }).notNull().default('retail'),
  status:         text('status', { enum: ['draft', 'confirmed', 'paid', 'partial', 'cancelled', 'returned'] }).notNull().default('confirmed'),
  subtotal:       integer('subtotal').notNull().default(0),
  discountType:   text('discount_type', { enum: ['fixed', 'percent'] }).default('fixed'),
  discountValue:  integer('discount_value').notNull().default(0),
  discountAmount: integer('discount_amount').notNull().default(0),
  taxAmount:      integer('tax_amount').notNull().default(0),
  total:          integer('total').notNull().default(0),
  amountPaid:     integer('amount_paid').notNull().default(0),
  changeGiven:    integer('change_given').notNull().default(0),    // POS: cash returned
  paymentMethod:  text('payment_method', { enum: ['cash', 'card', 'bank_transfer', 'split', 'credit'] }).default('cash'),
  cashReceived:   integer('cash_received').notNull().default(0),
  notes:          text('notes').default(''),
  poReference:    text('po_reference').default(''),                // customer's PO number
  salesPersonId:  integer('sales_person_id').references(() => users.id),
  createdBy:      integer('created_by').references(() => users.id),
  deletedAt:      text('deleted_at'),
  version:        integer('version').notNull().default(0),
  createdAt:      text('created_at').notNull().default(sql`(datetime('now'))`),
  updatedAt:      text('updated_at').notNull().default(sql`(datetime('now'))`),
})

export const saleInvoiceItems = sqliteTable('sale_invoice_items', {
  id:              integer('id').primaryKey({ autoIncrement: true }),
  invoiceId:       integer('invoice_id').notNull().references(() => saleInvoices.id, { onDelete: 'cascade' }),
  productId:       integer('product_id').references(() => products.id),
  productName:     text('product_name').notNull(),
  sku:             text('sku').notNull(),
  unit:            text('unit').notNull().default('pcs'),
  quantity:        real('quantity').notNull(),
  sellingPrice:    integer('selling_price').notNull(),
  discountAmount:  integer('discount_amount').notNull().default(0),
  taxRate:         integer('tax_rate').notNull().default(0),
  taxAmount:       integer('tax_amount').notNull().default(0),
  lineTotal:       integer('line_total').notNull(),
  sortOrder:       integer('sort_order').default(0),
})

// ── Payments ─────────────────────────────────────────────────────────────────

export const payments = sqliteTable('payments', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  referenceType: text('reference_type', { enum: ['sale', 'purchase'] }).notNull(),
  referenceId:   integer('reference_id').notNull(),
  amount:        integer('amount').notNull(),                     // paisa, always positive
  method:        text('method', { enum: ['cash', 'card', 'bank_transfer', 'cheque', 'credit_note'] }).notNull(),
  reference:     text('reference').default(''),                   // cheque no., bank ref, etc.
  paidAt:        text('paid_at').notNull(),
  notes:         text('notes').default(''),
  createdBy:     integer('created_by').references(() => users.id),
  createdAt:     text('created_at').notNull().default(sql`(datetime('now'))`),
})

// ── Inventory ─────────────────────────────────────────────────────────────────

export const inventoryTransactions = sqliteTable('inventory_transactions', {
  id:            integer('id').primaryKey({ autoIncrement: true }),
  productId:     integer('product_id').notNull().references(() => products.id),
  type:          text('type', { enum: [
    'purchase', 'sale', 'return_in', 'return_out',
    'adjustment_in', 'adjustment_out', 'opening',
  ]}).notNull(),
  referenceType: text('reference_type').default(''),              // 'purchase_invoice', 'sale_invoice', 'adjustment'
  referenceId:   integer('reference_id'),
  quantity:      real('quantity').notNull(),                      // positive = in, negative = out
  balanceAfter:  real('balance_after').notNull(),                 // running total
  unitCost:      integer('unit_cost').notNull().default(0),       // paisa
  notes:         text('notes').default(''),
  branchId:      integer('branch_id').references(() => branches.id),
  createdBy:     integer('created_by').references(() => users.id),
  createdAt:     text('created_at').notNull().default(sql`(datetime('now'))`),
})

// ── Audit Log ─────────────────────────────────────────────────────────────────

export const auditLogs = sqliteTable('audit_logs', {
  id:         integer('id').primaryKey({ autoIncrement: true }),
  userId:     integer('user_id').references(() => users.id),
  action:     text('action').notNull(),
  entity:     text('entity').notNull(),
  entityId:   integer('entity_id'),
  oldData:    text('old_data'),                                   // JSON snapshot
  newData:    text('new_data'),                                   // JSON snapshot
  ipAddress:  text('ip_address').default(''),
  userAgent:  text('user_agent').default(''),
  createdAt:  text('created_at').notNull().default(sql`(datetime('now'))`),
})

// ── Expenses ──────────────────────────────────────────────────────────────────
// Track operational expenses (rent, utilities, salaries) not captured by purchase invoices

export const expenseCategories = sqliteTable('expense_categories', {
  id:   integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  icon: text('icon').default(''),
})

export const expenses = sqliteTable('expenses', {
  id:           integer('id').primaryKey({ autoIncrement: true }),
  categoryId:   integer('category_id').references(() => expenseCategories.id),
  description:  text('description').notNull(),
  amount:       integer('amount').notNull(),                      // paisa
  paidAt:       text('paid_at').notNull(),
  method:       text('method').default('cash'),
  reference:    text('reference').default(''),
  branchId:     integer('branch_id').references(() => branches.id),
  createdBy:    integer('created_by').references(() => users.id),
  createdAt:    text('created_at').notNull().default(sql`(datetime('now'))`),
})
```

---

## 7. FEATURE SPECIFICATION

### 7.1 Module Map

```
TradeBook
├── Auth & Users
│   ├── Login (password or PIN)
│   ├── User management (owner only)
│   ├── Role-based permissions
│   └── Audit log viewer
│
├── Dashboard
│   ├── Today's KPIs (sales, purchases, profit, cash in hand)
│   ├── Low stock alerts
│   ├── Recent invoices
│   ├── Supplier payments due this week
│   └── Quick actions (new sale, new purchase, POS)
│
├── Point of Sale (POS)
│   ├── Grid/list product browser
│   ├── Barcode scanner input
│   ├── Cart with quantity/discount editing
│   ├── Multiple payment methods (split cash + card)
│   ├── Hold / recall transaction
│   ├── Cash drawer pop command
│   └── Thermal receipt printing (80mm)
│
├── Sales
│   ├── Invoice list (filterable, sortable, paginated)
│   ├── New invoice form (searchable supplier/product)
│   ├── Invoice detail (print, PDF, edit, cancel)
│   ├── Record payment
│   ├── Return / credit note
│   └── Customer aging summary
│
├── Purchases
│   ├── Invoice list
│   ├── New invoice form
│   ├── Invoice detail
│   ├── Record payment
│   └── Supplier aging summary
│
├── Products
│   ├── Product list (grid + list views, barcode search)
│   ├── Product form (with image upload)
│   ├── Product detail (stock history, price history)
│   ├── Bulk import (CSV/Excel)
│   ├── Price list view
│   └── Barcode label printing
│
├── Inventory
│   ├── Stock overview (low stock highlighted)
│   ├── Stock adjustment (with reason)
│   ├── Stock transfer (between branches)
│   └── Transaction log
│
├── Customers
│   ├── Customer list
│   ├── Customer form
│   ├── Customer ledger (all transactions + balance)
│   └── Statement of account (printable)
│
├── Suppliers
│   ├── Supplier list
│   ├── Supplier form
│   ├── Supplier ledger
│   └── Payment schedule
│
├── Reports (all with PDF/CSV/Excel export)
│   ├── Sales Summary (by date, customer, product, region)
│   ├── Purchase Summary
│   ├── Profit & Loss Statement
│   ├── Inventory Valuation
│   ├── Low Stock Report
│   ├── Stock Movement (by product)
│   ├── Customer Aging (receivables)
│   ├── Supplier Aging (payables)
│   ├── Tax Collection Report (GST/VAT-ready)
│   ├── Daily Cash Register
│   ├── Top Products
│   ├── Expense Report
│   ├── Balance Sheet Summary
│   └── Analytics Dashboard
│
├── Settings
│   ├── Business Profile (name, address, logo, tax ID)
│   ├── General (currency, tax, fiscal year, language)
│   ├── Invoice Templates (numbering, prefix, terms)
│   ├── Backup & Restore
│   ├── Users & Roles
│   ├── Branches
│   └── Audit Log
│
└── Expenses
    ├── Record expense
    ├── Expense categories
    └── Expense report
```

### 7.2 Inline Quick-Create Pattern

Used everywhere a foreign key entity is searched. Example on any invoice form:

```
[Search: "Ahmed Elec...     ▼ ]
  ┌─────────────────────────┐
  │ Ahmed Electronics        │ ← search result
  │ Ahmed Supplies Co.       │ ← search result
  │ ─────────────────────── │
  │ + Add "Ahmed Elec..." → │ ← opens inline slide-over
  └─────────────────────────┘

Inline slide-over (non-blocking, side panel):
  Name*:    [Ahmed Electronics    ]
  Phone:    [                     ]
  Address:  [                     ]
  [Cancel]           [Save & Select]
```

This pattern eliminates the "I need to set up everything before creating an invoice" friction.

### 7.3 Invoice Form — Tab Sequence Design

Designed so a cashier can complete an entire invoice without touching the mouse:

```
Tab 1: Customer field (search/select)
Tab 2–N: For each line item:
  - Tab: Product field (search/select)
  - Tab: Quantity (default 1)
  - Tab: Unit Price (pre-filled from product)
  - Tab: Discount (default 0)
  - Enter: Add next line / Tab to next field
  - Alt+Enter: Save invoice
Tab N+1: Notes
Tab N+2: Payment method
Tab N+3: Amount paid
Enter / Ctrl+S: Save invoice
```

### 7.4 POS Mode

- Full-screen mode (F11) for dedicated terminal
- Product grid with images (configurable 3×4 to 8×6 grid)
- Quick product lookup by barcode (scan triggers search automatically)
- Pinned favorite products grid
- Numpad-only checkout: price, qty, discount, cash tendered
- Customer credit booking at POS (buy now, pay later)
- End-of-day closing report with cash reconciliation

---

## 8. UX DESIGN SYSTEM

### 8.1 Typography Scale

```css
--text-xs:   0.75rem / 1rem     /* table cells, labels, badges */
--text-sm:   0.875rem / 1.25rem /* body text, form labels */
--text-base: 1rem / 1.5rem      /* primary content */
--text-lg:   1.125rem / 1.75rem /* card titles */
--text-xl:   1.25rem / 1.75rem  /* page headers */
--text-2xl:  1.5rem / 2rem      /* KPI values */
--text-3xl:  1.875rem / 2.25rem /* hero numbers */
```

### 8.2 Color Palette

```css
/* Slate (chrome) */
--slate-950: #020617   /* page background */
--slate-900: #0f172a   /* card background */
--slate-800: #1e293b   /* elevated surface */
--slate-700: #334155   /* border */
--slate-600: #475569   /* muted border */
--slate-400: #94a3b8   /* secondary text */
--slate-200: #e2e8f0   /* primary text */
--slate-50:  #f8fafc   /* inverse text */

/* Accent */
--indigo-500: #6366f1  /* primary action */
--indigo-600: #4f46e5  /* primary hover */

/* Semantic */
--emerald-400: #34d399 /* positive / money in */
--rose-400:    #fb7185 /* negative / money out / danger */
--amber-400:   #fbbf24 /* warning / pending */
--cyan-400:    #22d3ee /* info */
--violet-400:  #a78bfa /* secondary accent */
```

### 8.3 Component Library — Priority Build Order

1. **Button** — variants: primary/secondary/ghost/danger; sizes: sm/md/lg; loading state
2. **Input** — text/number/date/search; with prefix/suffix; error state
3. **Select** — native + custom searchable variant
4. **SearchableSelect** — async fetch, keyboard navigation, quick-create footer
5. **DataTable** — sortable columns, pagination, row actions, bulk selection, empty state
6. **Card + StatCard** — base container + KPI variant with icon
7. **Badge** — status variants: success/warning/danger/neutral/info
8. **Dialog / Modal** — accessible, focus-trapped, esc to close
9. **Drawer / SlideOver** — right-sliding panel for edit forms
10. **Toast / Notification** — top-right stack, auto-dismiss, action button
11. **ConfirmDialog** — destructive action confirmation
12. **DateRangePicker** — from/to date selection with presets (today, this week, this month, this year)
13. **NumberInput** — currency formatting, step controls
14. **Switch** — accessible toggle with label
15. **Tabs** — keyboard navigable tab set (for settings, reports, etc.)

### 8.4 Responsive Breakpoints

```
mobile:  < 640px   (not primary but dashboard/reports readable)
tablet:  640-1024  (sidebar collapses, stacked cards)
desktop: 1024+     (primary target, full 2-column+ layouts)
large:   1440+     (dashboard shows more widgets, reports wider)
```

---

## 9. API CONTRACT

### 9.1 tRPC Router Structure

All procedures are typed end-to-end. Input validated with Zod. No runtime type assertions.

```typescript
// packages/shared/trpc/router.ts (abbreviated)

export const appRouter = router({
  auth: authRouter,
  products: productsRouter,
  categories: categoriesRouter,
  suppliers: suppliersRouter,
  customers: customersRouter,
  purchaseInvoices: purchaseInvoicesRouter,
  saleInvoices: saleInvoicesRouter,
  payments: paymentsRouter,
  inventory: inventoryRouter,
  expenses: expensesRouter,
  reports: reportsRouter,
  settings: settingsRouter,
  backup: backupRouter,
  users: usersRouter,
  audit: auditRouter,
  branches: branchesRouter,
})

// Example: products router
export const productsRouter = router({
  list: protectedProcedure
    .input(z.object({
      page:       z.number().int().min(1).default(1),
      pageSize:   z.number().int().min(1).max(200).default(25),
      search:     z.string().trim().max(100).optional(),
      categoryId: z.number().int().optional(),
      lowStock:   z.boolean().optional(),
      sortBy:     z.enum(['name','sku','quantity','sellingPrice']).default('name'),
      sortDir:    z.enum(['asc','desc']).default('asc'),
      isActive:   z.boolean().default(true),
    }))
    .query(async ({ ctx, input }) => {
      // Returns: PaginatedResult<Product>
    }),

  get: protectedProcedure
    .input(z.object({ id: z.number().int() }))
    .query(async ({ ctx, input }) => {
      // Returns: Product with stockHistory
    }),

  create: protectedProcedure
    .input(CreateProductSchema)    // Zod schema, shared
    .mutation(async ({ ctx, input }) => {
      // Returns: Product
    }),

  // ... update, delete, adjustStock, bulkImport, etc.
})

// Example: saleInvoices router — most complex procedure
export const saleInvoicesRouter = router({
  create: protectedProcedure
    .input(CreateSaleInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      // ALL of this runs in a single DB transaction:
      // 1. Validate each product has sufficient stock
      // 2. Auto-generate invoiceNo (thread-safe counter)
      // 3. Compute discounts, taxes, totals
      // 4. Insert saleInvoice record
      // 5. Insert all saleInvoiceItems
      // 6. Deduct stock from each product (weighted avg)
      // 7. Insert inventoryTransactions (one per line)
      // 8. Update customer.balance += total - amountPaid
      // 9. Insert payment record if amountPaid > 0
      // 10. Insert auditLog
      // Returns: { invoice, items, stockWarnings }
    }),
})
```

### 9.2 Report Queries

All reports support:
- Date range filter
- Grouping period (daily/weekly/monthly/yearly)
- Branch filter
- Export format (json/csv/pdf trigger)

```typescript
reports: {
  salesSummary:       (input: DateRangeInput) => SalesSummaryRow[]
  purchaseSummary:    (input: DateRangeInput) => PurchaseSummaryRow[]
  profitLoss:         (input: PLInput)        => PLRow[]
  inventoryValuation: (input: CategoryFilter) => InvRow[]
  customerAging:      (input: AgingInput)     => AgingRow[]
  supplierAging:      (input: AgingInput)     => AgingRow[]
  taxCollection:      (input: DateRangeInput) => TaxRow[]
  cashRegister:       (input: DateInput)      => CashRow[]
  topProducts:        (input: TopInput)       => TopRow[]
  stockMovement:      (input: StockInput)     => StockRow[]
  expenseReport:      (input: DateRangeInput) => ExpenseRow[]
  balanceSheet:       (input: DateRangeInput) => BalanceSheet
  analytics:          (input: DateRangeInput) => AnalyticsDashboard
}
```

---

## 10. SECURITY ARCHITECTURE

### 10.1 Threat Model

| Threat | Mitigation |
|--------|-----------|
| SQL Injection | Drizzle ORM — parameterized queries only; no string interpolation |
| XSS | React's JSX escaping; no `dangerouslySetInnerHTML`; strict CSP |
| CSRF | SameSite=Strict cookies; token-in-header for API calls |
| Unauthorized access | Role-based procedures; every tRPC procedure authenticated |
| Data theft (desktop) | SQLite backup file AES-256-GCM encrypted |
| Privilege escalation | Role enum checked server-side on every mutation |
| Insecure direct object reference | All queries scoped to authenticated user's branch |
| Path traversal | All file paths sanitized; no user input directly in `join()` |
| Electron shell injection | `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` |
| Main-world exposure | contextBridge only exposes typed IPC channels; no `remote` module |
| Update tampering | Signed auto-updates; signature verified before install |
| Memory secrets | DB password from env variable; never logged; cleared on exit |

### 10.2 Role Permissions Matrix

| Action | viewer | cashier | admin | owner |
|--------|--------|---------|-------|-------|
| View dashboard | ✓ | ✓ | ✓ | ✓ |
| Create sale invoice | | ✓ | ✓ | ✓ |
| Apply discount > 10% | | | ✓ | ✓ |
| Create purchase invoice | | | ✓ | ✓ |
| Cancel invoice | | | ✓ | ✓ |
| View reports | ✓ | ✓ | ✓ | ✓ |
| Export reports | | ✓ | ✓ | ✓ |
| Manage products | | | ✓ | ✓ |
| Adjust stock | | | ✓ | ✓ |
| Manage users | | | | ✓ |
| View audit log | | | ✓ | ✓ |
| Change settings | | | | ✓ |
| Backup / restore | | | | ✓ |

### 10.3 Input Sanitization

All input sanitized at the tRPC layer via Zod:

```typescript
// packages/shared/utils/sanitize.ts
export const safeText = (v: string) =>
  v.trim().replace(/<[^>]+>/g, '').slice(0, 500)

export const safeMoney = (paisa: number) =>
  Math.round(Math.abs(paisa))   // always positive integer, no NaN

// Schema example — every field explicitly bounded:
export const CreateProductSchema = z.object({
  name:          z.string().trim().min(1).max(200).transform(safeText),
  sku:           z.string().trim().min(1).max(50),
  sellingPrice:  z.number().int().nonnegative().max(99_999_999), // paisa cap
  quantity:      z.number().nonnegative().max(99_999),
  // ...
})
```

---

## 11. PDF & PRINT ENGINE

### 11.1 Architecture Decision

Two engines serve two needs:

| Use Case | Engine | Rationale |
|----------|--------|-----------|
| Invoice print (A4/Letter) | `@react-pdf/renderer` | Pixel-perfect, portable, no browser variance |
| Report download | `@react-pdf/renderer` | Consistent with invoices |
| Thermal receipt (80mm) | CSS `@media print` + `window.print()` | Lightweight, no PDF needed for POS |
| Report preview | Live React component in `print.css` media query | Instant preview in app |

### 11.2 Invoice PDF Layout (A4)

```
┌─────────────────────────────────────────────┐  ← 20mm margin all sides
│  [LOGO]   BUSINESS NAME                     │
│           Address · Phone · Tax ID          │  ← Header (dark indigo band)
│                                             │
│  INVOICE                     #INV-2026-0042 │
│  Date: 27 Mar 2026   Due: 10 Apr 2026       │
│                                             │
│  Bill To:                  Ship To:         │
│  Customer Name             (if different)   │
│  Address                                    │
│  Phone · Tax ID                             │
│                                             │
├──────┬────────────────┬──────┬───────┬──────┤  ← Table header (indigo)
│  #   │  DESCRIPTION   │  QTY │ PRICE │ AMT  │
├──────┼────────────────┼──────┼───────┼──────┤
│  1   │  Product Name  │   5  │ 1,200 │6,000 │
│      │  SKU: ABC-001  │      │       │      │
├──────┼────────────────┼──────┼───────┼──────┤
│  ... │  ...           │      │       │      │
└──────┴────────────────┴──────┴───────┴──────┘
                              Subtotal: 6,000
                              Discount:   300  (5%)
                              Tax (17%):  980
                              ─────────────────
                              TOTAL:    6,680
                              Paid:     6,680
                              Balance:      0
│                                             │
│  Payment: Cash   Notes: ________________    │
│                                             │
│  Thank you for your business!               │  ← footer
│  Powered by TradeBook                       │  ← page N of M
└─────────────────────────────────────────────┘
```

### 11.3 PDF Generation Flow (v3)

**Problem solved from v2:** Static import of `@react-pdf/renderer` caused worker initialization before CSP was active.

**v3 solution:** PDF module always loaded lazily; CSP `meta` tag in `index.html` ensures `blob:` is allowed from page load.

```typescript
// packages/renderer/src/lib/pdf.ts
export async function downloadInvoicePDF(invoice: Invoice): Promise<void> {
  // Dynamic import — module loaded on first use only
  const { pdf } = await import('@react-pdf/renderer')
  const { InvoicePDFDocument } = await import('@/components/pdf/InvoiceDocument')
  
  const blob = await pdf(<InvoicePDFDocument invoice={invoice} />).toBlob()
  
  // Works on desktop AND web — browser saves normally, Electron uses shell.openPath
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${invoice.invoiceNo}.pdf`
  a.click()
  URL.revokeObjectURL(url)
}
```

### 11.4 Thermal Receipt (80mm POS)

```css
/* public/print.css — loaded only on <link media="print"> */
@page {
  size: 80mm auto;          /* auto height for receipt roll */
  margin: 3mm;
}
.receipt-root {
  font-family: 'Courier New', monospace;
  font-size: 11px;
  width: 74mm;
}
.receipt-divider { border-top: 1px dashed #000; margin: 4px 0; }
```

---

## 12. DEPLOYMENT ARCHITECTURE

### 12.1 Desktop (Electron)

```
User installs TradeBook-Setup-x.x.x.exe
  └── Extracts to %AppData%/TradeBook
      ├── tradebook.exe              (Electron shell)
      ├── resources/
      │   └── app.asar               (all JS/HTML/CSS)
      └── User data (AppData/Roaming/TradeBook):
          ├── tradebook.db            (SQLite database)
          ├── tradebook.salt          (AES key salt)
          ├── backups/                (encrypted .tradebook-backup files)
          └── logs/                   (crash reports)

Auto-update via electron-updater:
  - Checks update server every 4h
  - Downloads in background
  - Prompts user: "Update available — Install now or on next restart"
  - Delta updates (downloads only changed bytes)
```

### 12.2 Web (Self-Hosted Docker)

```yaml
# docker-compose.yml
services:
  app:
    image: tradebook/server:latest
    ports: ["3000:3000"]
    environment:
      DATABASE_URL: postgresql://tb:${DB_PASS}@db:5432/tradebook
      JWT_SECRET: ${JWT_SECRET}
      BACKUP_DIR: /backups
    volumes:
      - app_data:/app/data
      - ./backups:/backups

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: tradebook
      POSTGRES_USER: tb
      POSTGRES_PASSWORD: ${DB_PASS}
    volumes:
      - pg_data:/var/lib/postgresql/data

  nginx:
    image: nginx:alpine
    ports: ["80:80", "443:443"]
    volumes:
      - ./nginx.conf:/etc/nginx/conf.d/default.conf
      - ./certs:/etc/ssl/certs

volumes:
  app_data:
  pg_data:
```

**Setup (web):**
```bash
# Full setup in 3 commands:
curl -sL tradebook.app/install.sh | bash   # downloads docker-compose.yml + .env template
docker compose up -d
# Open http://localhost → first-run wizard
```

### 12.3 Content Security Policy

```html
<!-- index.html — applies to ALL runtime modes -->
<meta http-equiv="Content-Security-Policy" content="
  default-src 'self' blob:;
  script-src  'self' blob: 'unsafe-eval';     <!-- blob: for PDF web worker -->
  worker-src  blob: 'self';                    <!-- required by @react-pdf/renderer -->
  style-src   'self' 'unsafe-inline' https://fonts.googleapis.com;
  img-src     'self' data: blob: file: https:;
  font-src    'self' data: https://fonts.gstatic.com;
  connect-src 'self' blob: ws: wss: https:;
  child-src   blob: 'self'
">
```

---

## 13. DEVELOPMENT PHASES

### Phase 0: Foundation (Week 1–2)

**Goal:** Monorepo running, DB connected, auth working

- [ ] pnpm monorepo setup with Turborepo (`packages/shared`, `packages/renderer`, `packages/desktop`, `packages/server`)
- [ ] Drizzle schema defined for all tables (SQLite + PostgreSQL dialect)
- [ ] Migration system verified working (`drizzle-kit push`)
- [ ] tRPC router scaffold (all routers defined, placeholder implementations)
- [ ] Auth system: login, logout, session (desktop IPC version + web JWT version)
- [ ] Platform adapter (`platform.ts`) — IPC path and HTTP path both working end-to-end
- [ ] Electron shell: BrowserWindow, preload bridge, security config, Menu
- [ ] Hono web server: static serve React app, tRPC HTTP endpoint, WebSocket
- [ ] Docker compose working (`docker compose up` starts full stack)
- [ ] Base React app: routing (React Router v7), AppShell, login page, dark/light theme

**Acceptance:** Can log in on both Electron and `localhost:3000` browser

---

### Phase 1: Products & Inventory (Week 3–4)

**Goal:** Full product CRUD with categories; stock tracking ready

- [ ] Categories CRUD (list, create, edit, delete, color picker)
- [ ] Products list: searchable/filterable DataTable with pagination
- [ ] Product form: all fields, image upload, barcode scanner input
- [ ] Product detail: stock history graph, price history
- [ ] SKU auto-generation (prefix + sequential number)
- [ ] Barcode generation + label printing (ZPL/PDF)
- [ ] Bulk CSV import with column mapping wizard
- [ ] Stock adjustment form (reason, quantity, date)
- [ ] Low stock dashboard widget
- [ ] Inventory valuation report (category-grouped)

**Acceptance:** 1000 products imported from CSV, list renders in < 200ms

---

### Phase 2: Suppliers & Purchase Invoices (Week 5–6)

**Goal:** Full purchase cycle working

- [ ] Suppliers CRUD (list, form, search)
- [ ] Supplier ledger page (all invoices + payments + balance)
- [ ] Purchase invoice list (filterable by status, supplier, date)
- [ ] Purchase invoice form:
  - Inline supplier search + quick-create
  - Line items: product search + quick-create, qty, price, discount, tax
  - Invoice-level discount (fixed or %)
  - Tax calculation (per-line or invoice-level)
  - Tab-sequence keyboard entry
  - Save as draft or confirmed
- [ ] Purchase invoice detail: print, PDF, record payment, cancel
- [ ] Payment recording: partial, full, split methods
- [ ] Stock auto-updated on invoice confirm (with transaction rollback on error)
- [ ] Supplier aging report
- [ ] Purchase summary report

**Acceptance:** Create a 10-line purchase invoice in < 60 seconds from keyboard only

---

### Phase 3: Customers & Sale Invoices (Week 7–8)

**Goal:** Full sales cycle working, including POS

- [ ] Customers CRUD (same pattern as suppliers, plus customer type, loyalty points)
- [ ] Customer ledger + statement of account (printable)
- [ ] Sale invoice form (same quality as purchase, with:)
  - Selling price pre-fill from product
  - Multi-unit support (pcs, kg, box, etc.)
  - Line-level discount
  - Credit booking
  - Cash/card/split payment
  - Change-given calculation
- [ ] Sale invoice detail: print, PDF, record payment, cancel, return/credit note
- [ ] **POS Mode:**
  - Product grid (configurable columns)
  - Barcode scan to add product
  - Numpad cart edit (qty, discount)
  - Tendered amount → change display
  - Hold/recall transactions (stored in local DB)
  - Thermal receipt printing
- [ ] Customer aging (receivables) report
- [ ] Sales summary report

**Acceptance:** POS sale completed in < 10 seconds for 3-item cart

---

### Phase 4: Reports & Analytics (Week 9–10)

**Goal:** All 14 reports working with export

- [ ] Report infrastructure: date range picker, period grouping, branch filter
- [ ] PDF engine: professional A4 layout, business header, summary cards
- [ ] CSV/Excel export for every report
- [ ] Reports:
  - Sales Summary
  - Purchase Summary
  - Profit & Loss (daily/monthly/yearly, with chart)
  - Inventory Valuation
  - Low Stock
  - Stock Movement
  - Customer Aging
  - Supplier Aging
  - Tax Collection
  - Daily Cash Register
  - Top Products (bar chart)
  - Expense Report
  - Balance Sheet Summary
  - Analytics Dashboard (KPIs + charts, YTD)
- [ ] Print layout: pure white, black ink, clean typography

**Acceptance:** P&L report for 1 year of data renders in < 500ms including chart

---

### Phase 5: Settings & Backup (Week 11)

**Goal:** Settings complete; backup/restore bulletproof

- [ ] Business profile (name, address, logo, tax ID, invoice terms)
- [ ] General settings (currency, tax rate, fiscal year, language)
- [ ] Invoice template settings (prefix, numbering, terms text)
- [ ] Backup & Restore:
  - Manual create backup (progress bar, success/fail toast)
  - Backup list (filename, date, size, version)
  - Restore from file (with confirmation dialog, automatic pre-restore safety backup)
  - Auto-backup scheduler (configurable interval, checked every 6h)
  - Optional cloud upload (S3/Backblaze, configured via bucket URL + key)
- [ ] Users & roles (owner can create/edit/deactivate users)
- [ ] Branches management (add/edit branches)
- [ ] Audit log viewer (filterable by user, action, date)

**Acceptance:** Backup created and restored with 10,000 invoices in < 60 seconds

---

### Phase 6: Polish & i18n (Week 12)

**Goal:** Production-ready UX + bilingual support

- [ ] Keyboard shortcuts complete (all documented in `?` help overlay)
- [ ] Command palette (`Ctrl+K`) — search all entities + navigate pages
- [ ] i18n setup (react-i18next): English complete, Urdu skeleton
- [ ] RTL layout support (Urdu/Arabic)
- [ ] Empty states for all lists (illustrated, with call-to-action)
- [ ] Error boundaries on all pages (friendly fallback UI)
- [ ] Loading skeletons for all data-fetching components
- [ ] Offline detection toast (web only)
- [ ] Print CSS complete for all printable pages
- [ ] Accessibility audit (keyboard navigation, screen reader labels, focus management)
- [ ] First-run wizard (new install: set business name, currency, create first user)
- [ ] Light mode fully styled and tested

**Acceptance:** WCAG 2.1 AA pass on main flows; Lighthouse score > 90

---

### Phase 7: Testing & Hardening (Week 13–14)

**Goal:** Zero P0/P1 bugs; automated test coverage > 80% on business logic

- [ ] Unit tests: all service functions (invoice creation, inventory deduction, money arithmetic)
- [ ] Integration tests: tRPC procedures with in-memory SQLite
- [ ] E2E tests (Playwright):
  - Login flow
  - Full purchase invoice cycle (create → confirm → pay)
  - Full sale invoice cycle
  - POS sale with cash payment
  - Backup and restore
  - Report generation and PDF export
- [ ] Load test: 50,000 invoices, all reports render in < 2s
- [ ] Security scan: OWASP ZAP on web endpoint
- [ ] Electron security audit: contextIsolation, preload only-need-api, no remote
- [ ] Cross-platform test: Windows 10/11, Linux (Ubuntu 22.04), macOS 14

---

### Phase 8: Release & Docs (Week 15)

**Goal:** v3.0.0 public release

- [ ] Windows installer signed (EV code signing certificate)
- [ ] Auto-update server (GitHub Releases or S3 bucket)
- [ ] Docker image published to Docker Hub
- [ ] Changelog generated
- [ ] User manual (PDF) covering all major workflows
- [ ] Video walkthrough (product demo) - 5 minutes
- [ ] Install documentation (README, wiki)
- [ ] Support email + issue tracker set up

---

## 14. TESTING STRATEGY

### 14.1 Test Pyramid

```
           ┌─────────┐
           │   E2E   │  10 tests — critical user journeys
           │(Playwright)│
          ─┴─────────┴─
         ┌─────────────┐
         │ Integration │  50 tests — tRPC procedures, DB layer
         │  (Vitest)   │
        ─┴─────────────┴─
       ┌─────────────────┐
       │   Unit Tests    │  200+ tests — services, utilities, money math
       │    (Vitest)     │
      ─┴─────────────────┴─
```

### 14.2 Critical E2E Scenarios

1. **New install → first sale**: launch → wizard → create product → POS sale → print receipt
2. **Full purchase cycle**: supplier → purchase invoice → confirm → pay → stock updated
3. **Full sales cycle**: customer → sale invoice → confirm → pay → receivable updated
4. **Stock out protection**: attempt to sell beyond stock → blocked with error
5. **Monthly close**: run P&L → export PDF → matches manual calculation
6. **Backup and restore**: create backup → delete all data → restore → verify integrity
7. **Multi-user cashier**: login as cashier → can sell → cannot access settings
8. **POS + barcode**: scan barcode → product added to cart → checkout → change calculated
9. **Concurrent invoices** (web): two browsers → create same invoice number → only one succeeds
10. **Offline recovery** (web): network drops mid-save → reconnect → data intact

---

## 15. PERFORMANCE TARGETS

| Metric | Target | Measurement |
|--------|--------|-------------|
| Cold start (desktop) | < 2.5 seconds | App ready to login |
| Invoice form open | < 100ms | Route transition |
| Product search (10k products) | < 50ms | Debounced search response |
| Invoice save (10 line items) | < 200ms | Mutation round-trip |
| P&L report (1 year daily) | < 500ms | Query + render |
| PDF generation (A4 invoice) | < 1.5 seconds | Blob ready for download |
| DataTable (1000 rows) | < 16ms frame | 60fps scroll |
| Backup (50k invoices) | < 30 seconds | Encrypted file created |
| Database size (5 years, 500/day) | < 500MB | Estimated SQLite file |

### 15.1 Performance Techniques

- All list queries are paginated; never load full tables
- DB indexes on all foreign keys + commonly filtered columns
- React Query (via tRPC) with stale-while-revalidate caching
- React.memo + useCallback on all list item renderers
- Virtual scrolling (tanstack-virtual) for lists > 200 items
- Report queries use database-side aggregation (no JS loops on large data)
- Images stored as thumbnails in DB (< 100KB); originals on disk

---

## 16. COMPLIANCE & STANDARDS

### 16.1 Financial Compliance

- **GST/VAT ready**: Tax configured per-item or invoice-level; tax report isolates input vs output tax
- **E-invoice ready**: Invoice JSON structure includes all fields required by FBR/ZATCA/GST-India APIs
- **Audit trail**: Every financial mutation is logged with before/after state; cannot be deleted
- **Fiscal year support**: Configurable fiscal year start; reports can span custom date ranges
- **Multi-currency aware**: Currency code + symbol stored on each invoice; no conversion (single currency per company)
- **Backup retention**: Encrypted backups with AES-256-GCM; metadata includes checksum + version

### 16.2 Software Standards

- **OWASP Top 10**: mitigated — see security architecture
- **WCAG 2.1 AA**: keyboard navigation, ARIA labels, color contrast ≥ 4.5:1
- **Electron security checklist**: all 15 points addressed
- **Data protection**: no telemetry; no external network calls except auto-update check (opt-in)
- **License**: MIT (free, open-source, no subscription)

### 16.3 Code Quality Gates

Every pull request must pass:
```
✓ TypeScript strict — 0 errors
✓ ESLint — 0 warnings on modified files
✓ Vitest unit tests — all pass
✓ Build — electron-vite build succeeds
✓ Bundle size check — renderer chunks < 5MB total
✓ Dependency audit — npm audit with 0 critical/high
```

---

## APPENDIX A: UI COMPONENT DECISIONS LOG

| Decision | Chosen | Rejected | Reason |
|---------|--------|---------|--------|
| Data tables | Custom + TanStack Table | AG Grid | License (MIT), bundle size, full control |
| Date picker | Custom input + date-fns | react-datepicker | Bundle size, full style control |
| Charts | Recharts | Victory, Chart.js | React-native, tree-shakable, accessible |
| PDF | @react-pdf/renderer | Puppeteer, jsPDF | JSX syntax, works in browser, no headless browser |
| Modal | Radix Dialog | react-modal | Accessibility primitives, zero style opinion |
| Drag-drop (POS grid) | @dnd-kit | react-beautiful-dnd | Maintained, accessible, touch support |
| Form validation | React Hook Form + Zod | Formik | Performance (no re-renders), schema-first |
| State | Zustand | Redux, Jotai | Zero-config, devtools, persist, no providers |

---

## APPENDIX B: KNOWN ISSUES IN v2 & HOW v3 FIXES THEM

| v2 Issue | Root Cause | v3 Fix |
|----------|-----------|--------|
| PDF fails in production (Electron) | CSP via `onHeadersReceived` not applied to `file://` | CSP meta tag in `index.html` + dynamic import |
| Backup list empty | BackupService returns `{ filename, path }`, UI expected `{ fileName, filePath }` | Drizzle + tRPC enforce single source of truth |
| Auto-backup does nothing | Toggle saved to DB but no scheduler existed | Scheduler in `main/index.ts` with 6h interval |
| Analytics links to itself | `to: '/reports'` instead of `/reports/analytics` | Typed routes (TanStack Router v1) eliminate this class of bug |
| Print → dark-themed page | `window.print()` printed the dark UI | `onPrint` prop triggers PDF generation |
| No real web mode | `window.api` crash in browser | Platform adapter + web stub |
| Money precision errors | IEEE 754 float arithmetic on prices | Integer paisa/cents throughout |
| Race condition: two sales same stock | No optimistic concurrency | `version` column + transaction retry |

---

*End of TradeBook v3.0 Project Plan*

**Next step:** Run `pnpm create tradebook-v3` scaffold script → Phase 0 begins.
