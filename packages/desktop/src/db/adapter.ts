import { createClient }  from '@libsql/client'
import type { Client }   from '@libsql/client'
import { drizzle }       from 'drizzle-orm/libsql'
import { migrate }       from 'drizzle-orm/libsql/migrator'
import { join }          from 'path'
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'fs'
import { app }           from 'electron'
import bcrypt            from 'bcryptjs'
const { hash } = bcrypt
import { eq }            from 'drizzle-orm'
import * as schema       from '@tradebook/shared/schema/tables'
import { users, settings, branches } from '@tradebook/shared/schema/tables'

// Module-level singleton
let _db: ReturnType<typeof drizzle<typeof schema>> | null = null
let _dbPath = ''
let _client: Client | null = null

export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!_db) throw new Error('Database not initialised — call initDb() first')
  return _db
}

export function getDbPath(): string { return _dbPath }

// ── Cloud Sync (Beta) — LibSQL embedded replica ─────────────────────────────
// When sync.json exists in userData ({ url, authToken, intervalSec? }), the
// local SQLite file is opened as an embedded replica of a remote libsql/Turso
// database: reads stay local, writes are forwarded to the primary, and
// client.sync() pulls the latest state on an interval. Delete sync.json (via
// the Backup panel) to return to a plain local database.
export interface SyncConfig { url: string; authToken?: string; intervalSec?: number }

interface SyncStatus {
  enabled:    boolean
  url:        string
  lastSyncAt: string | null
  lastError:  string | null
}
const syncStatus: SyncStatus = { enabled: false, url: '', lastSyncAt: null, lastError: null }
let syncTimer: NodeJS.Timeout | null = null

function syncConfigPath(): string { return join(app.getPath('userData'), 'sync.json') }

export function loadSyncConfig(): SyncConfig | null {
  try {
    const raw = JSON.parse(readFileSync(syncConfigPath(), 'utf-8')) as SyncConfig
    if (typeof raw?.url === 'string' && /^(libsql|https|wss):\/\//.test(raw.url)) return raw
  } catch { /* absent or invalid — sync disabled */ }
  return null
}

export function saveSyncConfig(config: SyncConfig | null): void {
  if (config === null) {
    try { if (existsSync(syncConfigPath())) unlinkSync(syncConfigPath()) } catch { /* ignore */ }
  } else {
    writeFileSync(syncConfigPath(), JSON.stringify(config, null, 2))
  }
}

export function getSyncStatus(): SyncStatus { return { ...syncStatus } }

export async function syncNow(): Promise<SyncStatus> {
  if (!_client || !syncStatus.enabled) {
    return { ...syncStatus, lastError: syncStatus.enabled ? 'Database not ready' : 'Sync is not configured' }
  }
  try {
    await _client.sync()
    syncStatus.lastSyncAt = new Date().toISOString()
    syncStatus.lastError  = null
  } catch (err) {
    syncStatus.lastError = err instanceof Error ? err.message : String(err)
  }
  return { ...syncStatus }
}

export async function initDb(): Promise<void> {
  const isTest  = process.env.NODE_ENV === 'test'
  const dbPath  = isTest
    ? ':memory:'
    : join(app.getPath('userData'), 'tradebook.db')
  _dbPath = dbPath

  const syncConfig = isTest ? null : loadSyncConfig()
  if (syncConfig) {
    syncStatus.enabled = true
    syncStatus.url     = syncConfig.url
  }

  const client = createClient(
    syncConfig
      ? {
          url:       `file:${dbPath}`,
          syncUrl:   syncConfig.url,
          authToken: syncConfig.authToken || undefined,
        }
      : { url: dbPath === ':memory:' ? ':memory:' : `file:${dbPath}` },
  )
  _client = client

  // Initial pull from the remote primary (non-fatal when offline — the local
  // replica keeps serving reads; writes will fail until connectivity returns)
  if (syncConfig) {
    try {
      await client.sync()
      syncStatus.lastSyncAt = new Date().toISOString()
    } catch (err) {
      syncStatus.lastError = err instanceof Error ? err.message : String(err)
      console.warn('[DB] Initial cloud sync failed (continuing with local replica):', syncStatus.lastError)
    }
    // Periodic background sync
    const intervalMs = Math.max(30, syncConfig.intervalSec ?? 300) * 1000
    if (syncTimer) clearInterval(syncTimer)
    syncTimer = setInterval(() => { void syncNow() }, intervalMs)
    syncTimer.unref()
  }

  _db = drizzle(client, { schema })

  // Run Drizzle Kit generated migrations
  // Dev: __dirname = packages/desktop/out/main  → ../../migrations
  // Prod: migrations are in extraResources → process.resourcesPath/migrations
  const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged
  const migrationsFolder = isDev
    ? join(__dirname, '../../migrations')
    : join(process.resourcesPath, 'migrations')
  await migrate(_db, { migrationsFolder }).catch((err: Error) => {
    // Migrations folder may not exist in dev without running drizzle-kit
    if (!err.message.includes('No migrations found')) throw err
    console.warn('[DB] No migrations folder — running inline schema creation')
    return applyInlineSchema(client)
  })

  // Apply additive schema patches for existing databases (idempotent)
  await applySchemaPatches(client)

  // Seed defaults if fresh database
  await seedDefaults(_db)

  console.log(`[DB] Ready at ${dbPath}`)
}

/** Fallback: create tables directly when migrations folder is absent (dev only) */
async function applyInlineSchema(client: ReturnType<typeof createClient>): Promise<void> {
  // The full DDL is generated by drizzle-kit generate. For Phase 0 dev convenience
  // we create the essential tables inline. Run `pnpm db:generate` then rebuild for
  // migration-based flow.
  const stmts = [
    `CREATE TABLE IF NOT EXISTS branches (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      address TEXT DEFAULT '', phone TEXT DEFAULT '', is_default INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`,
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'cashier', branch_id INTEGER REFERENCES branches(id),
      is_active INTEGER NOT NULL DEFAULT 1, pin_hash TEXT,
      last_login_at TEXT, version INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`,
    `CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY DEFAULT 1, business_name TEXT NOT NULL DEFAULT 'My Business',
      business_address TEXT DEFAULT '', business_phone TEXT DEFAULT '',
      business_email TEXT DEFAULT '', business_tax_id TEXT DEFAULT '',
      business_logo BLOB, currency_code TEXT NOT NULL DEFAULT 'INR',
      currency_symbol TEXT NOT NULL DEFAULT '₹', tax_label TEXT NOT NULL DEFAULT 'Tax',
      default_tax_rate INTEGER NOT NULL DEFAULT 0, invoice_prefix TEXT NOT NULL DEFAULT 'INV',
      purchase_prefix TEXT NOT NULL DEFAULT 'PO', invoice_terms TEXT DEFAULT 'Thank you!',
      low_stock_threshold INTEGER NOT NULL DEFAULT 10, backup_path TEXT DEFAULT '',
      auto_backup_enabled INTEGER NOT NULL DEFAULT 0, auto_backup_interval INTEGER NOT NULL DEFAULT 7,
      theme TEXT NOT NULL DEFAULT 'dark', language TEXT NOT NULL DEFAULT 'en',
      fiscal_year_start TEXT NOT NULL DEFAULT '04-01', pos_mode INTEGER NOT NULL DEFAULT 0,
      sms_api_key TEXT DEFAULT '', sms_sender_id TEXT DEFAULT 'TRDBOK',
      sms_template TEXT DEFAULT 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!',
      whatsapp_mode TEXT NOT NULL DEFAULT 'manual',
      whatsapp_phone_number_id TEXT DEFAULT '',
      whatsapp_access_token TEXT DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`,
    // Additional tables (abbreviated — run drizzle-kit generate for complete DDL)
    `CREATE TABLE IF NOT EXISTS categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT DEFAULT '', color TEXT NOT NULL DEFAULT '#6366f1', sort_order INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS products (id INTEGER PRIMARY KEY AUTOINCREMENT, sku TEXT NOT NULL UNIQUE, barcode TEXT UNIQUE, name TEXT NOT NULL, name_urdu TEXT DEFAULT '', description TEXT DEFAULT '', category_id INTEGER REFERENCES categories(id), unit TEXT NOT NULL DEFAULT 'pcs', cost_price INTEGER NOT NULL DEFAULT 0, selling_price INTEGER NOT NULL DEFAULT 0, wholesale_price INTEGER NOT NULL DEFAULT 0, mrp INTEGER NOT NULL DEFAULT 0, tax_rate INTEGER, quantity REAL NOT NULL DEFAULT 0, reserved_qty REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, max_stock REAL, location TEXT DEFAULT '', image BLOB, is_active INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, version INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id), branch_id INTEGER REFERENCES branches(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS product_stocks (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id), branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL DEFAULT 0, reserved_qty REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, max_stock REAL, location TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS suppliers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, company_name TEXT DEFAULT '', phone TEXT DEFAULT '', phone2 TEXT DEFAULT '', email TEXT DEFAULT '', address TEXT DEFAULT '', city TEXT DEFAULT '', tax_id TEXT DEFAULT '', credit_limit INTEGER NOT NULL DEFAULT 0, credit_days INTEGER NOT NULL DEFAULT 0, opening_balance INTEGER NOT NULL DEFAULT 0, balance INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', branch_id INTEGER REFERENCES branches(id), is_active INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, company_name TEXT DEFAULT '', phone TEXT DEFAULT '', phone2 TEXT DEFAULT '', email TEXT DEFAULT '', address TEXT DEFAULT '', city TEXT DEFAULT '', tax_id TEXT DEFAULT '', customer_type TEXT NOT NULL DEFAULT 'retail', credit_limit INTEGER NOT NULL DEFAULT 0, credit_days INTEGER NOT NULL DEFAULT 0, opening_balance INTEGER NOT NULL DEFAULT 0, balance INTEGER NOT NULL DEFAULT 0, loyalty_points INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', branch_id INTEGER REFERENCES branches(id), is_active INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS purchase_invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, supplier_id INTEGER REFERENCES suppliers(id), supplier_ref TEXT DEFAULT '', branch_id INTEGER REFERENCES branches(id), invoice_date TEXT NOT NULL, due_date TEXT, status TEXT NOT NULL DEFAULT 'confirmed', subtotal INTEGER NOT NULL DEFAULT 0, discount_type TEXT NOT NULL DEFAULT 'fixed', discount_value INTEGER NOT NULL DEFAULT 0, discount_amount INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, shipping_cost INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, amount_paid INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), deleted_at TEXT, version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS purchase_invoice_items (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES purchase_invoices(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, cost_price INTEGER NOT NULL, discount_amount INTEGER NOT NULL DEFAULT 0, tax_rate INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS sale_invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id), branch_id INTEGER REFERENCES branches(id), invoice_date TEXT NOT NULL, due_date TEXT, invoice_type TEXT NOT NULL DEFAULT 'retail', status TEXT NOT NULL DEFAULT 'confirmed', subtotal INTEGER NOT NULL DEFAULT 0, discount_type TEXT NOT NULL DEFAULT 'fixed', discount_value INTEGER NOT NULL DEFAULT 0, discount_amount INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, amount_paid INTEGER NOT NULL DEFAULT 0, change_given INTEGER NOT NULL DEFAULT 0, payment_method TEXT NOT NULL DEFAULT 'cash', cash_received INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', po_reference TEXT DEFAULT '', sales_person_id INTEGER REFERENCES users(id), created_by INTEGER REFERENCES users(id), deleted_at TEXT, version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS sale_invoice_items (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_id INTEGER NOT NULL REFERENCES sale_invoices(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, selling_price INTEGER NOT NULL, discount_amount INTEGER NOT NULL DEFAULT 0, tax_rate INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'cash', reference TEXT DEFAULT '', paid_at TEXT NOT NULL, notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS accounting_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_group_id TEXT NOT NULL, entry_date TEXT NOT NULL, account_code TEXT NOT NULL, account_name TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL, branch_id INTEGER REFERENCES branches(id), memo TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS inventory_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id), type TEXT NOT NULL, reference_type TEXT DEFAULT '', reference_id INTEGER, quantity REAL NOT NULL, balance_after REAL NOT NULL, unit_cost INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', branch_id INTEGER REFERENCES branches(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS stock_transfers (id INTEGER PRIMARY KEY AUTOINCREMENT, from_product_id INTEGER NOT NULL REFERENCES products(id), to_product_id INTEGER NOT NULL REFERENCES products(id), from_branch_id INTEGER NOT NULL REFERENCES branches(id), to_branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL, status TEXT NOT NULL DEFAULT 'completed', notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS expense_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, icon TEXT DEFAULT '', is_active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER REFERENCES expense_categories(id), description TEXT NOT NULL, amount INTEGER NOT NULL, paid_at TEXT NOT NULL, method TEXT NOT NULL DEFAULT 'cash', reference TEXT DEFAULT '', branch_id INTEGER REFERENCES branches(id), created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS audit_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, old_data TEXT, new_data TEXT, ip_address TEXT DEFAULT '', user_agent TEXT DEFAULT '', created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE INDEX IF NOT EXISTS products_branch_deleted_idx ON products (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS products_branch_sku_idx ON products (branch_id, sku)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS product_stocks_product_branch_unique ON product_stocks (product_id, branch_id)`,
    `CREATE INDEX IF NOT EXISTS product_stocks_branch_product_idx ON product_stocks (branch_id, product_id)`,
    `CREATE INDEX IF NOT EXISTS product_stocks_branch_low_idx ON product_stocks (branch_id, quantity, min_stock)`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_group_idx ON accounting_entries (entry_group_id)`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_ref_idx ON accounting_entries (reference_type, reference_id)`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_date_idx ON accounting_entries (entry_date, branch_id)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_branch_date_deleted_idx ON sale_invoices (branch_id, invoice_date, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_branch_status_idx ON sale_invoices (branch_id, status)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_customer_deleted_idx ON sale_invoices (customer_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_branch_date_deleted_idx ON purchase_invoices (branch_id, invoice_date, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_branch_status_idx ON purchase_invoices (branch_id, status)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_supplier_deleted_idx ON purchase_invoices (supplier_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS customers_branch_deleted_idx ON customers (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS customers_branch_phone_idx ON customers (branch_id, phone)`,
    `CREATE INDEX IF NOT EXISTS suppliers_branch_deleted_idx ON suppliers (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS suppliers_branch_phone_idx ON suppliers (branch_id, phone)`,
    `CREATE INDEX IF NOT EXISTS stock_transfers_from_branch_idx ON stock_transfers (from_branch_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS stock_transfers_to_branch_idx ON stock_transfers (to_branch_id, created_at)`,
    // Sale returns (credit notes) — added in v3 patch
    `CREATE TABLE IF NOT EXISTS sale_returns (id INTEGER PRIMARY KEY AUTOINCREMENT, return_no TEXT NOT NULL UNIQUE, invoice_id INTEGER NOT NULL REFERENCES sale_invoices(id), return_date TEXT NOT NULL, reason TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'processed', total INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS sale_return_items (id INTEGER PRIMARY KEY AUTOINCREMENT, return_id INTEGER NOT NULL REFERENCES sale_returns(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, unit_price INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL DEFAULT 0)`,
  ]
  for (const stmt of stmts) {
    await client.execute(stmt)
  }
}

/** Apply additive patches to existing databases (safe to run multiple times) */
async function applySchemaPatches(client: ReturnType<typeof createClient>): Promise<void> {
  const patches = [
    `CREATE TABLE IF NOT EXISTS sale_returns (id INTEGER PRIMARY KEY AUTOINCREMENT, return_no TEXT NOT NULL UNIQUE, invoice_id INTEGER NOT NULL REFERENCES sale_invoices(id), return_date TEXT NOT NULL, reason TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'processed', total INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS sale_return_items (id INTEGER PRIMARY KEY AUTOINCREMENT, return_id INTEGER NOT NULL REFERENCES sale_returns(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL, unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, unit_price INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL DEFAULT 0)`,
    // Bank details columns — added in migration 0003; patch existing DBs idempotently
    `ALTER TABLE settings  ADD COLUMN bank_name           TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_account_number TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_ifsc_code      TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_branch         TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_name           TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_account_number TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_ifsc_code      TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_branch         TEXT DEFAULT ''`,
    // sale_invoice_items cost_price — added in migration 0002
    `ALTER TABLE sale_invoice_items ADD COLUMN cost_price INTEGER NOT NULL DEFAULT 0`,
    // udyam_number on settings + hsn_code on products/sale_invoice_items — added in migration 0004
    `ALTER TABLE settings           ADD COLUMN udyam_number TEXT DEFAULT ''`,
    `ALTER TABLE products           ADD COLUMN hsn_code TEXT DEFAULT ''`,
    `ALTER TABLE sale_invoice_items ADD COLUMN hsn_code TEXT DEFAULT ''`,
    // SMS gateway configuration — added for premium SMS feature
    `ALTER TABLE settings ADD COLUMN sms_api_key    TEXT DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN sms_sender_id  TEXT DEFAULT 'TRDBOK'`,
    `ALTER TABLE settings ADD COLUMN sms_template   TEXT DEFAULT 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!'`,
    // WhatsApp Business Cloud API configuration for PDF document delivery
    `ALTER TABLE settings ADD COLUMN whatsapp_mode            TEXT NOT NULL DEFAULT 'manual'`,
    `ALTER TABLE settings ADD COLUMN whatsapp_phone_number_id TEXT DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN whatsapp_access_token    TEXT DEFAULT ''`,
    // Recurring invoices — added for premium recurring feature
    `CREATE TABLE IF NOT EXISTS recurring_invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER REFERENCES customers(id), frequency TEXT NOT NULL DEFAULT 'monthly', template_data TEXT NOT NULL DEFAULT '{}', next_due_date TEXT NOT NULL, end_date TEXT, is_active INTEGER NOT NULL DEFAULT 1, last_generated_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    // Invoice template customisation — added for C1 premium templates feature
    `ALTER TABLE settings ADD COLUMN invoice_template     TEXT NOT NULL DEFAULT 'classic'`,
    `ALTER TABLE settings ADD COLUMN invoice_accent_color TEXT NOT NULL DEFAULT '#8B7355'`,
    `ALTER TABLE settings ADD COLUMN invoice_font         TEXT NOT NULL DEFAULT 'helvetica'`,
    // Google Drive cloud backup — added for C2 cloud backup feature
    `ALTER TABLE settings ADD COLUMN google_client_id     TEXT DEFAULT ''`,
    // Multi-currency display — added for C3 multi-currency feature
    `ALTER TABLE sale_invoices     ADD COLUMN currency      TEXT NOT NULL DEFAULT 'INR'`,
    `ALTER TABLE sale_invoices     ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0`,
    `ALTER TABLE purchase_invoices ADD COLUMN currency      TEXT NOT NULL DEFAULT 'INR'`,
    `ALTER TABLE purchase_invoices ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0`,
    // Quotations and Delivery Challans — added in migration 0005
    `CREATE TABLE IF NOT EXISTS quotations (id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_no TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id), branch_id INTEGER REFERENCES branches(id), quotation_date TEXT NOT NULL, valid_until TEXT, status TEXT NOT NULL DEFAULT 'draft', subtotal INTEGER NOT NULL DEFAULT 0, discount_type TEXT NOT NULL DEFAULT 'fixed', discount_value INTEGER NOT NULL DEFAULT 0, discount_amount INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', converted_to_invoice_id INTEGER REFERENCES sale_invoices(id), created_by INTEGER REFERENCES users(id), deleted_at TEXT, version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS quotation_items (id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_id INTEGER NOT NULL REFERENCES quotations(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, selling_price INTEGER NOT NULL, discount_amount INTEGER NOT NULL DEFAULT 0, tax_rate INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS delivery_challans (id INTEGER PRIMARY KEY AUTOINCREMENT, challan_no TEXT NOT NULL UNIQUE, invoice_id INTEGER NOT NULL UNIQUE REFERENCES sale_invoices(id), challan_date TEXT NOT NULL, vehicle_no TEXT DEFAULT '', driver_name TEXT DEFAULT '', delivery_address TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE INDEX IF NOT EXISTS products_branch_deleted_idx ON products (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS products_branch_sku_idx ON products (branch_id, sku)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_branch_date_deleted_idx ON sale_invoices (branch_id, invoice_date, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_branch_status_idx ON sale_invoices (branch_id, status)`,
    `CREATE INDEX IF NOT EXISTS sale_invoices_customer_deleted_idx ON sale_invoices (customer_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_branch_date_deleted_idx ON purchase_invoices (branch_id, invoice_date, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_branch_status_idx ON purchase_invoices (branch_id, status)`,
    `CREATE INDEX IF NOT EXISTS purchase_invoices_supplier_deleted_idx ON purchase_invoices (supplier_id, deleted_at)`,
    `ALTER TABLE customers ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
    `ALTER TABLE suppliers ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
    `CREATE INDEX IF NOT EXISTS customers_branch_deleted_idx ON customers (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS customers_branch_phone_idx ON customers (branch_id, phone)`,
    `CREATE INDEX IF NOT EXISTS suppliers_branch_deleted_idx ON suppliers (branch_id, deleted_at)`,
    `CREATE INDEX IF NOT EXISTS suppliers_branch_phone_idx ON suppliers (branch_id, phone)`,
    `CREATE TABLE IF NOT EXISTS stock_transfers (id INTEGER PRIMARY KEY AUTOINCREMENT, from_product_id INTEGER NOT NULL REFERENCES products(id), to_product_id INTEGER NOT NULL REFERENCES products(id), from_branch_id INTEGER NOT NULL REFERENCES branches(id), to_branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL, status TEXT NOT NULL DEFAULT 'completed', notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE INDEX IF NOT EXISTS stock_transfers_from_branch_idx ON stock_transfers (from_branch_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS stock_transfers_to_branch_idx ON stock_transfers (to_branch_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS product_stocks (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id), branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL DEFAULT 0, reserved_qty REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, max_stock REAL, location TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS product_stocks_product_branch_unique ON product_stocks (product_id, branch_id)`,
    `CREATE INDEX IF NOT EXISTS product_stocks_branch_product_idx ON product_stocks (branch_id, product_id)`,
    `CREATE INDEX IF NOT EXISTS product_stocks_branch_low_idx ON product_stocks (branch_id, quantity, min_stock)`,
    `INSERT OR IGNORE INTO product_stocks (product_id, branch_id, quantity, reserved_qty, min_stock, max_stock, location) SELECT id, branch_id, quantity, reserved_qty, min_stock, max_stock, location FROM products WHERE branch_id IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS accounting_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_group_id TEXT NOT NULL, entry_date TEXT NOT NULL, account_code TEXT NOT NULL, account_name TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL, branch_id INTEGER REFERENCES branches(id), memo TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_group_idx ON accounting_entries (entry_group_id)`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_ref_idx ON accounting_entries (reference_type, reference_id)`,
    `CREATE INDEX IF NOT EXISTS accounting_entries_date_idx ON accounting_entries (entry_date, branch_id)`,
    // ── 2026-06 enhancement: customer bank details + PAN ─────────────────
    `ALTER TABLE customers ADD COLUMN pan_number TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_account_number TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_ifsc_code TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_branch TEXT NOT NULL DEFAULT ''`,
    // ── 2026-06 enhancement: settings UPI ID + invoice footer ────────────
    `ALTER TABLE settings ADD COLUMN upi_id TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN invoice_footer TEXT NOT NULL DEFAULT 'Thank you for your business!'`,
    // ── 2026-06 enhancement: line-item discount % + serial numbers ───────
    `ALTER TABLE sale_invoice_items ADD COLUMN discount_percent REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE sale_invoice_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE quotation_items ADD COLUMN discount_percent REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE quotation_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE purchase_invoice_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT ''`,
    // ── 2026-07 enhancement: purchase HSN + e-invoice references ─────────
    `ALTER TABLE purchase_invoice_items ADD COLUMN hsn_code TEXT DEFAULT ''`,
    `ALTER TABLE sale_invoices ADD COLUMN irn          TEXT DEFAULT ''`,
    `ALTER TABLE sale_invoices ADD COLUMN ack_no       TEXT DEFAULT ''`,
    `ALTER TABLE sale_invoices ADD COLUMN eway_bill_no TEXT DEFAULT ''`,
    // ── 2026-07 enhancement: custom invoice layout (template builder) ────
    `ALTER TABLE settings ADD COLUMN invoice_layout TEXT NOT NULL DEFAULT ''`,
    // ── 2026-07 enhancement: per-branch invoice numbering ────────────────
    `ALTER TABLE branches ADD COLUMN code        TEXT    NOT NULL DEFAULT ''`,
    `ALTER TABLE branches ADD COLUMN invoice_seq INTEGER NOT NULL DEFAULT 0`,
    // ── 2026-07 enhancement: day-close, user-branch sets, attachments, reminders ──
    `CREATE TABLE IF NOT EXISTS cash_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, branch_id INTEGER REFERENCES branches(id), status TEXT NOT NULL DEFAULT 'open', opening_float INTEGER NOT NULL DEFAULT 0, cash_sales INTEGER NOT NULL DEFAULT 0, cash_purchases INTEGER NOT NULL DEFAULT 0, cash_expenses INTEGER NOT NULL DEFAULT 0, expected_cash INTEGER NOT NULL DEFAULT 0, counted_cash INTEGER NOT NULL DEFAULT 0, variance INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', opened_by INTEGER REFERENCES users(id), opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), closed_by INTEGER REFERENCES users(id), closed_at TEXT)`,
    `CREATE INDEX IF NOT EXISTS cash_sessions_branch_status_idx ON cash_sessions (branch_id, status)`,
    `CREATE TABLE IF NOT EXISTS user_branches (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), branch_id INTEGER NOT NULL REFERENCES branches(id))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS user_branches_user_branch_unique ON user_branches (user_id, branch_id)`,
    `CREATE INDEX IF NOT EXISTS user_branches_user_idx ON user_branches (user_id)`,
    `CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, entity_id INTEGER NOT NULL, filename TEXT NOT NULL, mime_type TEXT NOT NULL, size INTEGER NOT NULL DEFAULT 0, data BLOB NOT NULL, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE INDEX IF NOT EXISTS attachments_entity_idx ON attachments (entity, entity_id)`,
    `ALTER TABLE customers ADD COLUMN reminder_opt_out INTEGER NOT NULL DEFAULT 0`,
  ]
  for (const stmt of patches) {
    try {
      await client.execute(stmt)
    } catch (error) {
      if (!isDuplicateSchemaPatchError(error)) throw error
    }
  }
}

function isDuplicateSchemaPatchError(error: unknown): boolean {
  const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
  return message.includes('duplicate column name') || message.includes('already exists')
}

async function seedDefaults(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  // Default branch
  const [branch] = await db.select({ id: branches.id }).from(branches).limit(1)
  if (!branch) {
    await db.insert(branches).values({ name: 'Main Branch', isDefault: true })
  }

  // Default admin user
  const [existingUser] = await db.select({ id: users.id }).from(users).limit(1)
  if (!existingUser) {
    const passwordHash = await hash('admin123', 12)
    await db.insert(users).values({
      username:     'admin',
      passwordHash,
      displayName:  'Administrator',
      role:         'owner',
      isActive:     true,
    })
    console.log('[DB] Created default admin user (username: admin, password: admin123)')
    console.warn('[DB] ⚠  Change the default password immediately!')
  }

  // Default settings
  const [existingSettings] = await db.select({ id: settings.id }).from(settings).limit(1)
  if (!existingSettings) {
    await db.insert(settings).values({
      id:             1,
      businessName:   'My Business',
      currencyCode:   'INR',
      currencySymbol: '₹',
    })
  }
}
