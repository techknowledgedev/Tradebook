import { createClient }     from '@libsql/client'
import { drizzle }          from 'drizzle-orm/libsql'
import { migrate }          from 'drizzle-orm/libsql/migrator'
import { resolve, join }    from 'path'
import { fileURLToPath }    from 'url'
import bcrypt               from 'bcryptjs'
const { hash } = bcrypt
import * as schema          from '@tradebook/shared/schema/tables'
import { users, settings, branches } from '@tradebook/shared/schema/tables'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null

export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!_db) throw new Error('Database not initialised')
  return _db
}

export async function initDb(): Promise<void> {
  const url = process.env['DATABASE_URL'] ?? `file:${join(process.cwd(), 'data', 'tradebook.db')}`

  const client = createClient({ url })
  _db = drizzle(client, { schema })

  const migrationsFolder = resolve(process.cwd(), 'migrations')
  await migrate(_db, { migrationsFolder }).catch((err) =>
    console.warn('[DB] Migrations failed:', err),
  )

  // The drizzle journal only tracks the base migrations; later hand-written SQL
  // files are applied here as idempotent patches (same mechanism as desktop).
  await applySchemaPatches(client)

  await seedDefaults(_db)
  console.log(`[DB] Ready - ${redactDatabaseUrl(url)}`)
}

/** Apply additive patches to existing databases (safe to run multiple times) */
async function applySchemaPatches(client: ReturnType<typeof createClient>): Promise<void> {
  const patches = [
    // sale_invoice_items cost_price — migration 0001
    `ALTER TABLE sale_invoice_items ADD COLUMN cost_price INTEGER NOT NULL DEFAULT 0`,
    // Bank details — migration 0002/0003
    `ALTER TABLE settings  ADD COLUMN bank_name           TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_account_number TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_ifsc_code      TEXT DEFAULT ''`,
    `ALTER TABLE settings  ADD COLUMN bank_branch         TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_name           TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_account_number TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_ifsc_code      TEXT DEFAULT ''`,
    `ALTER TABLE suppliers ADD COLUMN bank_branch         TEXT DEFAULT ''`,
    // udyam + HSN — migration 0004
    `ALTER TABLE settings           ADD COLUMN udyam_number TEXT DEFAULT ''`,
    `ALTER TABLE products           ADD COLUMN hsn_code TEXT DEFAULT ''`,
    `ALTER TABLE sale_invoice_items ADD COLUMN hsn_code TEXT DEFAULT ''`,
    // SMS + WhatsApp gateway settings
    `ALTER TABLE settings ADD COLUMN sms_api_key    TEXT DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN sms_sender_id  TEXT DEFAULT 'TRDBOK'`,
    `ALTER TABLE settings ADD COLUMN sms_template   TEXT DEFAULT 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!'`,
    `ALTER TABLE settings ADD COLUMN whatsapp_mode            TEXT NOT NULL DEFAULT 'manual'`,
    `ALTER TABLE settings ADD COLUMN whatsapp_phone_number_id TEXT DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN whatsapp_access_token    TEXT DEFAULT ''`,
    // Recurring invoices
    `CREATE TABLE IF NOT EXISTS recurring_invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER REFERENCES customers(id), frequency TEXT NOT NULL DEFAULT 'monthly', template_data TEXT NOT NULL DEFAULT '{}', next_due_date TEXT NOT NULL, end_date TEXT, is_active INTEGER NOT NULL DEFAULT 1, last_generated_at TEXT, created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    // Invoice template customisation
    `ALTER TABLE settings ADD COLUMN invoice_template     TEXT NOT NULL DEFAULT 'classic'`,
    `ALTER TABLE settings ADD COLUMN invoice_accent_color TEXT NOT NULL DEFAULT '#8B7355'`,
    `ALTER TABLE settings ADD COLUMN invoice_font         TEXT NOT NULL DEFAULT 'helvetica'`,
    `ALTER TABLE settings ADD COLUMN google_client_id     TEXT DEFAULT ''`,
    // Multi-currency
    `ALTER TABLE sale_invoices     ADD COLUMN currency      TEXT NOT NULL DEFAULT 'INR'`,
    `ALTER TABLE sale_invoices     ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0`,
    `ALTER TABLE purchase_invoices ADD COLUMN currency      TEXT NOT NULL DEFAULT 'INR'`,
    `ALTER TABLE purchase_invoices ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0`,
    // Quotations + delivery challans
    `CREATE TABLE IF NOT EXISTS quotations (id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_no TEXT NOT NULL UNIQUE, customer_id INTEGER REFERENCES customers(id), branch_id INTEGER REFERENCES branches(id), quotation_date TEXT NOT NULL, valid_until TEXT, status TEXT NOT NULL DEFAULT 'draft', subtotal INTEGER NOT NULL DEFAULT 0, discount_type TEXT NOT NULL DEFAULT 'fixed', discount_value INTEGER NOT NULL DEFAULT 0, discount_amount INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', converted_to_invoice_id INTEGER REFERENCES sale_invoices(id), created_by INTEGER REFERENCES users(id), deleted_at TEXT, version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS quotation_items (id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_id INTEGER NOT NULL REFERENCES quotations(id), product_id INTEGER REFERENCES products(id), product_name TEXT NOT NULL, sku TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT 'pcs', quantity REAL NOT NULL, selling_price INTEGER NOT NULL, discount_amount INTEGER NOT NULL DEFAULT 0, tax_rate INTEGER NOT NULL DEFAULT 0, tax_amount INTEGER NOT NULL DEFAULT 0, line_total INTEGER NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0)`,
    `CREATE TABLE IF NOT EXISTS delivery_challans (id INTEGER PRIMARY KEY AUTOINCREMENT, challan_no TEXT NOT NULL UNIQUE, invoice_id INTEGER NOT NULL UNIQUE REFERENCES sale_invoices(id), challan_date TEXT NOT NULL, vehicle_no TEXT DEFAULT '', driver_name TEXT DEFAULT '', delivery_address TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    // Branch scoping + stock infrastructure
    `ALTER TABLE customers ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
    `ALTER TABLE suppliers ADD COLUMN branch_id INTEGER REFERENCES branches(id)`,
    `CREATE TABLE IF NOT EXISTS stock_transfers (id INTEGER PRIMARY KEY AUTOINCREMENT, from_product_id INTEGER NOT NULL REFERENCES products(id), to_product_id INTEGER NOT NULL REFERENCES products(id), from_branch_id INTEGER NOT NULL REFERENCES branches(id), to_branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL, status TEXT NOT NULL DEFAULT 'completed', notes TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE TABLE IF NOT EXISTS product_stocks (id INTEGER PRIMARY KEY AUTOINCREMENT, product_id INTEGER NOT NULL REFERENCES products(id), branch_id INTEGER NOT NULL REFERENCES branches(id), quantity REAL NOT NULL DEFAULT 0, reserved_qty REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, max_stock REAL, location TEXT DEFAULT '', updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    `CREATE UNIQUE INDEX IF NOT EXISTS product_stocks_product_branch_unique ON product_stocks (product_id, branch_id)`,
    `CREATE TABLE IF NOT EXISTS accounting_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, entry_group_id TEXT NOT NULL, entry_date TEXT NOT NULL, account_code TEXT NOT NULL, account_name TEXT NOT NULL, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, reference_type TEXT NOT NULL, reference_id INTEGER NOT NULL, branch_id INTEGER REFERENCES branches(id), memo TEXT DEFAULT '', created_by INTEGER REFERENCES users(id), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`,
    // Customer bank/PAN + settings UPI/footer + per-item discount %/serials
    `ALTER TABLE customers ADD COLUMN pan_number TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_account_number TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_ifsc_code TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE customers ADD COLUMN bank_branch TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN upi_id TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE settings ADD COLUMN invoice_footer TEXT NOT NULL DEFAULT 'Thank you for your business!'`,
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
      const message = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase()
      if (!message.includes('duplicate column name') && !message.includes('already exists')) throw error
    }
  }
}

function redactDatabaseUrl(url: string): string {
  if (url.startsWith('file:')) return 'file:[redacted]'
  try {
    const parsed = new URL(url)
    if (parsed.username) parsed.username = '[redacted]'
    if (parsed.password) parsed.password = '[redacted]'
    if (parsed.pathname) parsed.pathname = '/[redacted]'
    parsed.search = ''
    return parsed.toString()
  } catch {
    return '[redacted]'
  }
}

async function seedDefaults(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const [branch] = await db.select({ id: branches.id }).from(branches).limit(1)
  if (!branch) {
    await db.insert(branches).values({ name: 'Main Branch', isDefault: true })
  }
  const [existing] = await db.select({ id: users.id }).from(users).limit(1)
  if (!existing) {
    const adminPassword = process.env['ADMIN_PASSWORD'] ?? 'admin123'
    const passwordHash  = await hash(adminPassword, 12)
    await db.insert(users).values({
      username: process.env['ADMIN_USERNAME'] ?? 'admin',
      passwordHash,
      displayName: 'Administrator',
      role: 'owner',
      isActive: true,
    })
  }
  const [existingSettings] = await db.select({ id: settings.id }).from(settings).limit(1)
  if (!existingSettings) {
    await db.insert(settings).values({ id: 1, businessName: 'My Business', currencyCode: 'INR', currencySymbol: '₹' })
  }
}
