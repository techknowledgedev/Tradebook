# TradeBook v3.0.0 — Comprehensive Codebase Report

> Generated: April 21, 2026  
> Scope: Full monorepo audit — architecture, schema, features, hardcoded values, security, and dependencies

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Package Inventory & Versions](#3-package-inventory--versions)
4. [Application Routes & Pages](#4-application-routes--pages)
5. [Database Schema](#5-database-schema)
6. [API Layer (tRPC Procedures)](#6-api-layer-trpc-procedures)
7. [Hardcoded Values & Their Locations](#7-hardcoded-values--their-locations)
8. [Build & Deployment Configuration](#8-build--deployment-configuration)
9. [Security Review](#9-security-review)
10. [Known Issues & Technical Debt](#10-known-issues--technical-debt)
11. [Internationalization & Localization](#11-internationalization--localization)
12. [Key File Reference Map](#12-key-file-reference-map)

---

## 1. Project Overview

**Product:** TradeBook  
**Version:** 3.0.0  
**Type:** Unified Trade Management Platform (Desktop + Web)  
**License:** Open Source (with paid premium features planned)  
**Target Market:** Small and medium businesses — retailers, wholesalers, accountants  
**Platforms:** Windows Desktop (Electron) + Self-hosted Web Portal (Docker)  
**Runtime Requirements:** Node.js ≥ 20.0.0, pnpm ≥ 9.0.0  

### What the Software Does

TradeBook covers the full trade lifecycle:
- Point-of-Sale (POS) invoicing with receipt printing
- Purchase order management and inventory replenishment
- Product catalogue with categories, pricing tiers, and stock tracking
- Customer and supplier relationship management with ledgers
- Expense recording and categorization
- Financial reporting (Profit & Loss, Sales Trend, Top Products, Customer Aging)
- Business settings, multi-branch support, user roles, and audit logging
- Backup and restore for data safety

### Architecture Pattern

The application is a **monorepo** (Turborepo + pnpm workspaces) with four packages:

| Package | Role |
|---|---|
| `@tradebook/desktop` | Electron shell, main process, IPC, desktop-specific DB adapter |
| `@tradebook/renderer` | React 18 SPA — shared UI for both desktop and web |
| `@tradebook/server` | Hono HTTP server for web portal mode |
| `@tradebook/shared` | Drizzle schema, Zod validators, tRPC router types — shared across all packages |

---

## 2. Monorepo Structure

```
tradebook/                          Root workspace
├── packages/
│   ├── desktop/                    Electron application
│   │   ├── src/
│   │   │   ├── main/               Electron main process
│   │   │   ├── preload/            contextBridge security boundary
│   │   │   ├── trpc/               tRPC router (desktop IPC transport)
│   │   │   ├── services/           Business logic services
│   │   │   └── db/                 LibSQL adapter, migrations, seeding
│   │   ├── migrations/             SQL migration files (4 files)
│   │   └── electron-builder.yml    Packaging configuration
│   │
│   ├── renderer/                   React SPA (shared frontend)
│   │   ├── src/
│   │   │   ├── pages/              41 page components
│   │   │   ├── components/         Shared UI components
│   │   │   ├── stores/             Zustand state stores
│   │   │   ├── utils/              PDF export, helpers
│   │   │   ├── i18n/               Translation files (en, hi, ur, ar)
│   │   │   └── styles/             globals.css — Tailwind + custom overrides
│   │   └── vite.config.ts
│   │
│   ├── server/                     Hono web server
│   │   ├── src/
│   │   │   ├── index.ts            Entry point + CORS + static serving
│   │   │   ├── auth/               JWT handlers
│   │   │   └── db/                 Drizzle + LibSQL (PostgreSQL path)
│   │   └── migrations/             Server-side migrations (3 files)
│   │
│   └── shared/                     Common library
│       ├── src/
│       │   ├── schema/             Drizzle table definitions (19 tables)
│       │   ├── trpc/               tRPC router aggregation
│       │   └── utils/              Shared utility functions
│       └── vitest.config.ts
│
├── assets/icons/                   App icons (ICO, PNG variants)
├── docs/                           Documentation
├── release/                        Built installer output
├── print/                          Print template assets
├── docker-compose.yml
├── turbo.json
├── drizzle.config.ts
└── pnpm-workspace.yaml
```

---

## 3. Package Inventory & Versions

### Root Workspace
| Dependency | Version | Purpose |
|---|---|---|
| turbo | ^2.3.0 | Monorepo task orchestration |
| drizzle-kit | ^0.29.0 | Database migration tooling |
| typescript | ^5.7.0 | Type checking |
| rimraf | ^6.0.0 | Cross-platform clean |

### `@tradebook/desktop` (Electron App)
| Dependency | Version | Purpose |
|---|---|---|
| electron | ^33.0.0 | Desktop runtime (Chromium + Node.js) |
| electron-builder | ^25.0.0 | NSIS installer packaging |
| electron-vite | ^2.3.0 | Vite-based build for Electron |
| electron-updater | ^6.3.0 | Auto-update support |
| drizzle-orm | ^0.38.0 | ORM layer |
| @libsql/client | ^0.14.0 | SQLite (LibSQL) driver |
| @trpc/server | ^11.0.0 | tRPC server (IPC transport) |
| bcryptjs | ^2.4.3 | Password hashing |
| zod | ^3.24.0 | Input validation |
| @electron-toolkit/utils | ^4.0.0 | Electron utility helpers |

### `@tradebook/renderer` (React Frontend)
| Dependency | Version | Purpose |
|---|---|---|
| react | ^18.3.0 | UI framework |
| react-dom | ^18.3.0 | DOM renderer |
| react-router-dom | ^6.28.0 | Client-side routing |
| @trpc/client | ^11.0.0 | tRPC client |
| @trpc/react-query | ^11.0.0 | tRPC + React Query integration |
| @tanstack/react-query | ^5.60.0 | Server state management |
| zustand | ^5.0.0 | Client state management |
| react-hook-form | ^7.54.0 | Form management |
| zod | ^3.24.0 | Schema validation |
| lucide-react | ^0.460.0 | Icon set |
| recharts | ^2.13.0 | Charts (line, bar) |
| jspdf | ^4.2.1 | PDF generation |
| jspdf-autotable | ^5.0.7 | PDF tables |
| html2canvas | latest | DOM-to-canvas for PDF export |
| date-fns | ^4.1.0 | Date utilities |
| i18next | ^26.0.1 | Internationalization |
| react-i18next | ^17.0.1 | i18n React bindings |
| tailwindcss | ^3.4.0 | Utility CSS |

### `@tradebook/server` (Hono Server)
| Dependency | Version | Purpose |
|---|---|---|
| hono | ^4.6.0 | HTTP framework |
| @hono/node-server | ^1.13.0 | Node.js adapter for Hono |
| drizzle-orm | ^0.38.0 | ORM layer |
| @libsql/client | ^0.14.0 | LibSQL driver |
| @trpc/server | ^11.0.0 | tRPC server (HTTP transport) |
| jose | ^5.9.0 | JWT signing and verification |
| bcryptjs | ^2.4.3 | Password hashing |

### `@tradebook/shared` (Shared Library)
| Dependency | Version | Purpose |
|---|---|---|
| @trpc/server | ^11.0.0 | tRPC router definitions |
| drizzle-orm | ^0.38.0 | Schema definitions |
| @libsql/client | ^0.14.0 | Driver types |
| zod | ^3.24.0 | Validators |
| date-fns | ^4.1.0 | Date utilities |
| bcryptjs | ^2.4.3 | Hashing utilities |

---

## 4. Application Routes & Pages

### Frontend Route Tree (React Router v6)

| Route | Component | Access |
|---|---|---|
| `/login` | `auth/Login.tsx` | Public |
| `/` | `Dashboard.tsx` | Protected |
| `/pos` | `pos/POS.tsx` | Protected |
| `/sales` | `sales/Sales.tsx` | Protected |
| `/sales/:id` | `sales/SaleDetail.tsx` | Protected |
| `/sales/:id/return` | `sales/SaleReturn.tsx` | Protected |
| `/purchases` | `purchases/Purchases.tsx` | Protected |
| `/purchases/:id` | `purchases/PurchaseDetail.tsx` | Protected |
| `/products/*` | `products/Products.tsx` | Protected |
| `/customers` | `customers/Customers.tsx` | Protected |
| `/customers/:id/ledger` | `customers/CustomerLedger.tsx` | Protected |
| `/suppliers` | `suppliers/Suppliers.tsx` | Protected |
| `/suppliers/:id/ledger` | `suppliers/SupplierLedger.tsx` | Protected |
| `/inventory` | `inventory/Inventory.tsx` | Protected |
| `/inventory/:productId` | `inventory/InventoryDetail.tsx` | Protected |
| `/reports/*` | `reports/Reports.tsx` | Protected |
| `/expenses/*` | `expenses/Expenses.tsx` | Protected |
| `/settings` | `settings/Settings.tsx` | Protected |
| `*` | Redirect to `/` | — |

**Total Page Components:** 41 `.tsx` files  
**Settings sub-sections (inline panels):** Business Profile, Invoice Settings, Preferences, Branches, Users, Audit Log, Backup & Restore

---

## 5. Database Schema

### Overview
- **Engine:** SQLite via `@libsql/client` (desktop) / LibSQL server (web)  
- **ORM:** Drizzle v0.38  
- **Total Tables:** 19  
- **Money Format:** Integers in paisa/cents (divide by 100 for display)  
- **Tax Format:** Basis points — 1750 = 17.50%  
- **Date Format:** ISO-8601 strings (`YYYY-MM-DD`)

### Table Reference

#### Authentication & Configuration
| Table | Key Columns | Notes |
|---|---|---|
| `branches` | id, name, address, phone, isDefault, isActive | Multi-branch support |
| `users` | id, username, passwordHash, displayName, role, branchId, isActive, pinHash, lastLoginAt, version | Roles: owner, admin, cashier, viewer |
| `settings` | id=1 (singleton), businessName, address, phone, email, taxId, logo(BLOB), currencyCode, currencySymbol, taxLabel, defaultTaxRate, invoicePrefix, purchasePrefix, invoiceTerms, lowStockThreshold, backupPath, autoBackupEnabled, autoBackupInterval, theme, language, fiscalYearStart, posMode, bankName, bankAccountNumber, bankIfscCode, bankBranch | Single row table |

#### Inventory
| Table | Key Columns | Notes |
|---|---|---|
| `categories` | id, name(UNIQUE), description, color, sortOrder, isActive | Product grouping |
| `products` | id, sku(UNIQUE), barcode(UNIQUE), name, nameUrdu, description, categoryId, unit, costPrice, sellingPrice, wholesalePrice, mrp, taxRate, quantity(REAL), reservedQty, minStock, maxStock, location, image(BLOB), isActive, deletedAt, version, createdBy, branchId | Prices in paisa |

#### Trading Partners
| Table | Key Columns | Notes |
|---|---|---|
| `suppliers` | id, name, companyName, phone, phone2, email, address, city, taxId, creditLimit, creditDays, openingBalance, balance, notes, bankName, bankAccountNumber, bankIfscCode, bankBranch, isActive, deletedAt | Bank details added in v3 |
| `customers` | id, name, companyName, phone, phone2, email, address, city, taxId, customerType, creditLimit, creditDays, openingBalance, balance, loyaltyPoints, notes, isActive, deletedAt | Types: retail, wholesale, vip |

#### Purchasing
| Table | Key Columns | Notes |
|---|---|---|
| `purchaseInvoices` | id, invoiceNo(UNIQUE), supplierId, supplierRef, branchId, invoiceDate, dueDate, status, subtotal, discountType, discountValue, discountAmount, taxAmount, shippingCost, total, amountPaid, notes, createdBy, deletedAt, version | Status: draft, confirmed, paid, partial, cancelled |
| `purchaseInvoiceItems` | id, invoiceId, productId, productName, sku, unit, quantity(REAL), costPrice, discountAmount, taxRate, taxAmount, lineTotal, sortOrder | Line items |

#### Sales
| Table | Key Columns | Notes |
|---|---|---|
| `saleInvoices` | id, invoiceNo(UNIQUE), customerId, branchId, invoiceDate, dueDate, invoiceType, status, subtotal, discountType, discountValue, discountAmount, taxAmount, total, amountPaid, changeGiven, paymentMethod, cashReceived, notes, poReference, salesPersonId, createdBy, deletedAt, version | Types: retail, wholesale, pos |
| `saleInvoiceItems` | id, invoiceId, productId, productName, sku, unit, quantity(REAL), sellingPrice, costPrice, discountAmount, taxRate, taxAmount, lineTotal, sortOrder | costPrice added v3 (for profit calc) |
| `saleReturns` | id, returnNo(UNIQUE), invoiceId, returnDate, reason, status, total, notes, createdBy | Status: pending, processed |
| `saleReturnItems` | id, returnId, productId, productName, sku, unit, quantity(REAL), unitPrice, lineTotal | |

#### Payments & Transactions
| Table | Key Columns | Notes |
|---|---|---|
| `payments` | id, referenceType, referenceId, amount, method, reference, paidAt, notes, createdBy | Refs: sale, purchase |
| `inventoryTransactions` | id, productId, type, referenceType, referenceId, quantity(REAL), balanceAfter(REAL), unitCost, notes, branchId, createdBy | Types: purchase, sale, return_in, return_out, adjustment_in, adjustment_out, opening |

#### Expenses & Audit
| Table | Key Columns | Notes |
|---|---|---|
| `expenseCategories` | id, name(UNIQUE), icon, isActive | |
| `expenses` | id, categoryId, description, amount, paidAt, method, reference, branchId, createdBy | Amount in paisa |
| `auditLogs` | id, userId, action, entity, entityId, oldData(JSON), newData(JSON), ipAddress, userAgent, createdAt | Full change tracking |

### Migration History
| File | Changes |
|---|---|
| `0000_sturdy_starhawk.sql` | Initial schema — all core tables |
| `0001_even_penance.sql` | Indexes, constraints, version bump |
| `0002_add_cost_price_to_sale_items.sql` | Adds `cost_price` to `saleInvoiceItems` |
| `0003_add_bank_details.sql` | Adds bank fields to `settings` and `suppliers` |

---

## 6. API Layer (tRPC Procedures)

### Router Hierarchy
The `appRouter` in `packages/shared/src/trpc/router.ts` aggregates 17 sub-routers:

```
appRouter
├── auth          — Login, session, logout, change password
├── settings      — Get/update business settings
├── categories    — CRUD for product categories
├── products      — CRUD, SKU generation, stock adjustment, bulk import
├── suppliers     — CRUD with bank details
├── customers     — CRUD with credit management
├── purchaseInvoices — CRUD with item management
├── saleInvoices  — CRUD with item management
├── saleReturns   — Create and process returns
├── payments      — Record payments, list by reference
├── inventory     — Transaction log, balance queries
├── reports       — P&L, sales trend, top products, customer aging
├── expenses      — CRUD with category filtering
├── users         — CRUD (admin+ only)
├── backup        — Export database, import from file
├── branches      — CRUD for branches
└── auditLogs     — Read-only listing with filters
```

### Procedure Auth Levels
| Level | Description | Who Has It |
|---|---|---|
| `publicProcedure` | No authentication required | Everyone (login, session check) |
| `protectedProcedure` | Valid session required | All authenticated users |
| `adminProcedure` | Admin or Owner role required | admin, owner |
| `ownerProcedure` | Owner role only | owner |

### Key Endpoints
| Router | Procedure | Input | Output |
|---|---|---|---|
| auth | login | username, password | user + session token |
| auth | session | — | AuthUser or null |
| auth | logout | — | success |
| auth | changePassword | currentPassword, newPassword | success |
| products | list | page, perPage, search, sortBy, sortDir | paginated Product[] |
| products | create | sku, name, costPrice, sellingPrice, ... | Product |
| products | adjust | productId, type, quantity, notes | new stock total |
| products | bulkImport | Product[] | created count, skipped count |
| saleInvoices | create | customerId, items[], amountPaid, ... | invoiceNo |
| reports | profitLoss | dateFrom, dateTo | revenue, cogs, gross, expenses, net |
| backup | export | — | binary file |
| backup | import | file buffer | success |

---

## 7. Hardcoded Values & Their Locations

This section lists every hardcoded value found in the codebase with the file location.

### 7.1 Default Credentials

| Value | Location | Risk |
|---|---|---|
| Username: `admin` | `packages/desktop/src/db/adapter.ts` — seed function | HIGH — must change on first login |
| Password: `admin123` | `packages/desktop/src/db/adapter.ts` — seed function | HIGH — must change on first login |
| Display Name: `Administrator` | `packages/desktop/src/db/adapter.ts` — seed function | Low |
| Role: `owner` | `packages/desktop/src/db/adapter.ts` — seed function | Expected |

### 7.2 Default Business Settings

| Value | Location | Notes |
|---|---|---|
| Business Name: `My Business` | `packages/desktop/src/db/adapter.ts` — settings seed | Changed at setup |
| Currency Code: `INR` | `packages/desktop/src/db/adapter.ts` — settings seed | Indian Rupee |
| Currency Symbol: `₹` | `packages/desktop/src/db/adapter.ts` — settings seed | Rendered in all monetary fields |
| Tax Label: `Tax` | `packages/desktop/src/db/adapter.ts` — settings seed | |
| Default Tax Rate: `0` (0%) | `packages/desktop/src/db/adapter.ts` — settings seed | |
| Invoice Prefix: `INV` | `packages/desktop/src/db/adapter.ts` — settings seed | |
| Purchase Prefix: `PO` | `packages/desktop/src/db/adapter.ts` — settings seed | |
| Low Stock Threshold: `10` | `packages/desktop/src/db/adapter.ts` — settings seed | Units |
| Auto Backup Interval: `7` | `packages/desktop/src/db/adapter.ts` — settings seed | Days |
| Fiscal Year Start: `01-01` | `packages/desktop/src/db/adapter.ts` — settings seed | MM-DD format |
| Language: `en` | `packages/desktop/src/db/adapter.ts` — settings seed | |
| Theme: `dark` | `packages/desktop/src/db/adapter.ts` — settings seed | |
| POS Mode: `false` | `packages/desktop/src/db/adapter.ts` — settings seed | |

### 7.3 Default Seed Data

| Value | Location | Notes |
|---|---|---|
| Branch Name: `Main Branch` | `packages/desktop/src/db/adapter.ts` — branch seed | isDefault=true |
| Expense Categories | `packages/desktop/src/db/adapter.ts` — seed | Rent, Utilities, Salaries, Transport, etc. |

### 7.4 Electron Window Configuration

| Value | Location | Notes |
|---|---|---|
| Width: `1280` | `packages/desktop/src/main/index.ts` | Initial window width |
| Height: `800` | `packages/desktop/src/main/index.ts` | Initial window height |
| Min Width: `900` | `packages/desktop/src/main/index.ts` | Minimum resizable width |
| Min Height: `600` | `packages/desktop/src/main/index.ts` | Minimum resizable height |
| Background Color: `#0f172a` | `packages/desktop/src/main/index.ts` | Slate-950, prevents flash |
| DevTools: auto-open in dev | `packages/desktop/src/main/index.ts` | Disabled in production |

### 7.5 Database Paths

| Value | Location | Notes |
|---|---|---|
| `:memory:` | `packages/desktop/src/db/adapter.ts` | Test mode only |
| `file:<userData>/tradebook.db` | `packages/desktop/src/db/adapter.ts` | Production desktop path |
| `file:<resourcesPath>/tradebook.db` | `packages/desktop/src/db/adapter.ts` | Packaged app fallback |
| `file:/data/tradebook.db` | `packages/server/src/index.ts` | Docker container path |

### 7.6 Server / Network

| Value | Location | Notes |
|---|---|---|
| Port: `3000` | `packages/server/src/index.ts` | Default HTTP port |
| CORS Origin: `http://localhost:5173` | `packages/server/src/index.ts` | Dev frontend origin |
| CORS Origin: `http://localhost:3000` | `packages/server/src/index.ts` | Docker production fallback |
| Allowed Headers: `Content-Type, Authorization` | `packages/server/src/index.ts` | |

### 7.7 JWT / Session

| Value | Location | Notes |
|---|---|---|
| Session TTL: `12 hours` | `packages/desktop/src/trpc/context.ts` | Desktop in-memory session |
| JWT Access Token TTL: `15 minutes` | `packages/server/src/auth/` | Web portal |
| JWT Refresh Token TTL: `7 days` | `packages/server/src/auth/` | Web portal httpOnly cookie |

### 7.8 Invoice Numbering

| Value | Location | Notes |
|---|---|---|
| Format: `INV-00001` | `packages/desktop/src/services/` | 5-digit zero-padded |
| Format: `PO-00001` | `packages/desktop/src/services/` | Purchase orders |
| Format: `RET-00001` | `packages/desktop/src/services/` | Returns |

### 7.9 Validation Constraints

| Field | Constraint | Location |
|---|---|---|
| Username | 3–50 chars, `^[a-z0-9_]+$` | `packages/shared/src/schema/validators.ts` |
| Password | min 8, max 100 chars | `packages/shared/src/schema/validators.ts` |
| Product Name | 1–200 chars | `packages/shared/src/schema/validators.ts` |
| SKU | 1–50 chars | `packages/shared/src/schema/validators.ts` |
| Category Name | 1–100 chars | `packages/shared/src/schema/validators.ts` |
| Phone | max 30 chars | `packages/shared/src/schema/validators.ts` |
| Address | max 500 chars | `packages/shared/src/schema/validators.ts` |
| Tax Rate | 0–10000 bps (0–100%) | `packages/shared/src/schema/validators.ts` |

### 7.10 Enum / Dropdown Hardcoded Lists

| Enum | Values | Location |
|---|---|---|
| Payment Methods | cash, card, bank_transfer, cheque, credit_note | `packages/shared/src/schema/tables.ts` |
| Customer Types | retail, wholesale, vip | `packages/shared/src/schema/tables.ts` |
| Invoice Types | retail, wholesale, pos | `packages/shared/src/schema/tables.ts` |
| Invoice Status | draft, confirmed, paid, partial, cancelled, returned | `packages/shared/src/schema/tables.ts` |
| User Roles | owner, admin, cashier, viewer | `packages/shared/src/schema/tables.ts` |
| Inventory Tx Types | purchase, sale, return_in, return_out, adjustment_in, adjustment_out, opening | `packages/shared/src/schema/tables.ts` |
| Themes | light, dark, system | `packages/renderer/src/pages/settings/Settings.tsx` |
| Supported Languages | en, hi, ur, ar | `packages/renderer/src/i18n/` |

### 7.11 UI / Display Hardcoded Values

| Value | Location | Notes |
|---|---|---|
| App name: `TradeBook` | Multiple — App.tsx, title, sidebar | |
| Default page title: `TradeBook` | `packages/renderer/index.html` | Browser tab |
| Electron app title | `packages/desktop/src/main/index.ts` | Window title bar |
| Dashboard KPI period: last 30 days | `packages/renderer/src/pages/Dashboard.tsx` | Default date range |
| Pagination default: 20 per page | Multiple list pages | |
| Low stock badge threshold: uses settings value | Dashboard.tsx | Reads from DB |
| Chart colors | `packages/renderer/src/pages/Dashboard.tsx` | Indigo, sky, emerald hex codes |

### 7.12 Docker / Infrastructure

| Value | Location | Notes |
|---|---|---|
| App image: built from local `Dockerfile` | `docker-compose.yml` | Multi-stage Node 20 Alpine build |
| Health check: `GET /health` every 30s | `docker-compose.yml` | |
| Data volume: `/data` | `docker-compose.yml` | SQLite persistence |
| NODE_ENV: `production` | `docker-compose.yml` | |
| Required env vars: `JWT_SECRET`, `ADMIN_PASSWORD` | `docker-compose.yml` | Compose fails fast if unset |

---

## 8. Build & Deployment Configuration

### Turbo Pipeline (`turbo.json`)
| Task | Depends On | Outputs | Cached |
|---|---|---|---|
| build | ^build (deps first) | dist/**, out/**, build/** | Yes |
| dev | — | — | No (persistent) |
| typecheck | ^build | — | Yes |
| test | ^build | coverage/** | Yes |
| lint | — | — | Yes |
| clean | — | — | No |
| db:generate | — | drizzle/** | Yes |

### Root Scripts Summary
| Script | Command | Description |
|---|---|---|
| `pnpm dev` | turbo dev | Start all packages in dev mode |
| `pnpm dev:web` | turbo dev --filter=renderer --filter=server | Web only (no Electron) |
| `pnpm dev:desktop` | turbo dev --filter=desktop | Desktop only |
| `pnpm docker:web` | docker compose up -d --build | Build and start Dockerized web app |
| `pnpm docker:web:logs` | docker compose logs -f app | Follow container logs |
| `pnpm docker:web:down` | docker compose down | Stop and remove containers |
| `pnpm docker:web:config` | docker compose config | Validate compose and env interpolation |
| `pnpm build` | turbo build | Build all packages |
| `pnpm build:desktop` | turbo build --filter=desktop | Desktop build only |
| `pnpm build:installer` | build + electron-builder --win --x64 | Create Windows NSIS installer |
| `pnpm test` | turbo test | Run all Vitest suites |
| `pnpm typecheck` | turbo typecheck | TypeScript checks |
| `pnpm lint` | turbo lint | ESLint all packages |
| `pnpm db:generate` | drizzle-kit generate | Generate new migration |
| `pnpm db:migrate:desktop` | drizzle-kit migrate (desktop) | Apply desktop migrations |
| `pnpm clean` | turbo clean | Delete all build artifacts |

### Web Docker Runbook (Windows / PowerShell)
```bash
# From repo root
Copy-Item .env.example .env

# Edit .env and set at minimum:
# JWT_SECRET=<random-secret-at-least-32-chars>
# ADMIN_PASSWORD=<strong-password>

pnpm docker:web:config
pnpm docker:web
pnpm docker:web:logs
```

Open `http://localhost:3000`.

If Docker mode is not needed for local development, use `pnpm dev:web` instead.

### Electron Builder (`packages/desktop/electron-builder.yml`)
| Setting | Value |
|---|---|
| App ID | com.tradebook.app |
| Product Name | TradeBook |
| Output Directory | `../../release/` |
| Installer Format | NSIS (Windows x64) |
| Icon | `../../assets/icons/icon.ico` |
| One-Click Install | false (wizard mode) |
| Per-Machine | false (per-user default) |
| Desktop Shortcut | Created |
| Start Menu Entry | Created |
| asar | true (app code packed) |
| Extra Resources | `../../packages/desktop/migrations/**` |

### Installer Output
```
release/
├── TradeBook-3.0.0-x64.exe            Windows NSIS installer
├── TradeBook-3.0.0-x64.exe.blockmap   Delta update metadata
├── builder-debug.yml
├── builder-effective-config.yaml
└── win-unpacked/                       Portable app directory
    ├── TradeBook.exe                   Main executable
    └── resources/                      App bundle (asar + migrations)
```

### Docker Compose Services
| Service | Image | Port | Volume | Purpose |
|---|---|---|---|---|
| app | Built locally from `Dockerfile` | 3000:3000 | tradebook-data:/data | Hono API + static frontend + SQLite data |

---

## 9. Security Review

### Implemented Controls
| Area | Implementation | Status |
|---|---|---|
| Password hashing | bcryptjs, 12 rounds | ✅ Good |
| Desktop auth | In-memory session with TTL | ✅ Acceptable |
| Web auth | JWT (jose) + httpOnly refresh cookie | ✅ Good |
| SQL injection prevention | Drizzle ORM parameterized queries | ✅ Good |
| XSS prevention | React JSX escaping + DOMPurify for HTML render | ✅ Good |
| CSRF | SameSite cookie + tRPC mutation context | ✅ Adequate |
| Electron security | contextIsolation=true, sandbox=true, preload pattern | ✅ Good |
| CSP headers | default-src 'self' with limited exceptions | ✅ Present |
| CORS | Allowlist-based origins | ✅ Good |
| Input validation | Zod schemas on all tRPC inputs | ✅ Good |
| Role-based access | publicProcedure / protectedProcedure / adminProcedure | ✅ Good |

### Known Vulnerabilities / Risks
| Risk | Location | Severity | Recommendation |
|---|---|---|---|
| Default password `admin123` | adapter.ts seed | HIGH | Force password change on first login |
| passwordHash may leak in selects | routers/auth.ts | MEDIUM | Audit all SELECT queries, exclude hash field |
| Payment can reference deleted invoices | payments.ts | MEDIUM | Add `isNull(deletedAt)` guard |
| Backup import lacks file header validation | backup.ts | MEDIUM | Check SQLite magic bytes before import |
| No file size limit on CSV import | products import | LOW | Add 5MB file size limit |
| Error stack traces in log file | main process | LOW | Sanitize logs in production |
| CSP uses `unsafe-eval` and `unsafe-inline` | server headers | MEDIUM | Tighten for production if possible |

---

## 10. Known Issues & Technical Debt

From `docs/AUDIT_PLAN.md` and code review:

| Priority | Area | Issue | Status |
|---|---|---|---|
| HIGH | Reports | `grossProfit` formula may not use actual COGS from `costPrice` field | TODO |
| HIGH | Auth | `passwordHash` potentially returned in some user select queries | TODO |
| MEDIUM | Payments | No guard against creating payments for soft-deleted invoices | TODO |
| MEDIUM | Backup | Import does not validate SQLite file magic bytes header | TODO |
| LOW | CSS | Dark mode class override edge case may affect sidebar CSS vars | TODO |
| — | Architecture | v2 `if(isElectron)` hacks replaced with monorepo shared packages | DONE in v3 |

### Performance Observations
- Large invoice lists load paginated (20/page) — good
- `index.es` bundle is 361KB — recharts is the main contributor
- `pdfExport` bundle is 678KB — jsPDF + html2canvas are large
- `index` (renderer) bundle is 1.78MB — could benefit from more code splitting

---

## 11. Internationalization & Localization

### Supported Languages
| Code | Language | Script |
|---|---|---|
| `en` | English | Latin |
| `hi` | Hindi | Devanagari |
| `ur` | Urdu | Nastaliq (RTL) |
| `ar` | Arabic | Arabic (RTL) |

### Currency & Regional Settings
- Currency is fully configurable per-business (code + symbol stored in `settings`)
- Default is INR / ₹ (Indian Rupee)
- All monetary amounts stored as integers (paisa/cents) — format applied in UI
- Date format is configurable (stored in settings)
- Fiscal year start is configurable (MM-DD)

### RTL Support
- Urdu and Arabic are RTL languages
- i18next direction detection should be verified for sidebar and form layout

---

## 12. Key File Reference Map

| Purpose | File Path |
|---|---|
| Database schema (all 19 tables) | `packages/shared/src/schema/tables.ts` |
| Zod validators | `packages/shared/src/schema/validators.ts` |
| tRPC router aggregation | `packages/shared/src/trpc/router.ts` |
| Database init, migrations, seeding | `packages/desktop/src/db/adapter.ts` |
| Electron main process | `packages/desktop/src/main/index.ts` |
| contextBridge preload | `packages/desktop/src/preload/index.ts` |
| React app root + routing | `packages/renderer/src/App.tsx` |
| Global CSS (Tailwind + dark/light) | `packages/renderer/src/styles/globals.css` |
| Auth store (Zustand) | `packages/renderer/src/stores/authStore.ts` |
| PDF export utility | `packages/renderer/src/utils/pdfExport.ts` |
| Dashboard page | `packages/renderer/src/pages/Dashboard.tsx` |
| Settings page (all inline panels) | `packages/renderer/src/pages/settings/Settings.tsx` |
| Hono server entry | `packages/server/src/index.ts` |
| JWT auth handlers | `packages/server/src/auth/` |
| Electron builder config | `packages/desktop/electron-builder.yml` |
| Turbo pipeline config | `turbo.json` |
| Docker Compose | `docker-compose.yml` |
| Drizzle Kit config | `drizzle.config.ts` |
| Migration files (desktop) | `packages/desktop/migrations/*.sql` |
| Migration files (server) | `packages/server/migrations/*.sql` |
| Translation files | `packages/renderer/src/i18n/` |
| App icons | `assets/icons/` |

---

*End of Report — TradeBook v3.0.0 Codebase Audit*
