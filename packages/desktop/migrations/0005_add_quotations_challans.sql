-- Migration 0005: Add Quotations (Estimates) and Delivery Challans tables
CREATE TABLE IF NOT EXISTS quotations (
  id                      INTEGER PRIMARY KEY AUTOINCREMENT,
  quotation_no            TEXT NOT NULL UNIQUE,
  customer_id             INTEGER REFERENCES customers(id),
  branch_id               INTEGER REFERENCES branches(id),
  quotation_date          TEXT NOT NULL,
  valid_until             TEXT,
  status                  TEXT NOT NULL DEFAULT 'draft',
  subtotal                INTEGER NOT NULL DEFAULT 0,
  discount_type           TEXT NOT NULL DEFAULT 'fixed',
  discount_value          INTEGER NOT NULL DEFAULT 0,
  discount_amount         INTEGER NOT NULL DEFAULT 0,
  tax_amount              INTEGER NOT NULL DEFAULT 0,
  total                   INTEGER NOT NULL DEFAULT 0,
  notes                   TEXT DEFAULT '',
  converted_to_invoice_id INTEGER REFERENCES sale_invoices(id),
  created_by              INTEGER REFERENCES users(id),
  deleted_at              TEXT,
  version                 INTEGER NOT NULL DEFAULT 0,
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS quotation_items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  quotation_id    INTEGER NOT NULL REFERENCES quotations(id),
  product_id      INTEGER REFERENCES products(id),
  product_name    TEXT NOT NULL,
  sku             TEXT NOT NULL DEFAULT '',
  unit            TEXT NOT NULL DEFAULT 'pcs',
  quantity        REAL NOT NULL,
  selling_price   INTEGER NOT NULL,
  discount_amount INTEGER NOT NULL DEFAULT 0,
  tax_rate        INTEGER NOT NULL DEFAULT 0,
  tax_amount      INTEGER NOT NULL DEFAULT 0,
  line_total      INTEGER NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS delivery_challans (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  challan_no       TEXT NOT NULL UNIQUE,
  invoice_id       INTEGER NOT NULL UNIQUE REFERENCES sale_invoices(id),
  challan_date     TEXT NOT NULL,
  vehicle_no       TEXT DEFAULT '',
  driver_name      TEXT DEFAULT '',
  delivery_address TEXT DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'pending',
  notes            TEXT DEFAULT '',
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
