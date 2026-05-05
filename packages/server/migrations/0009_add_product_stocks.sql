CREATE TABLE IF NOT EXISTS product_stocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  quantity REAL NOT NULL DEFAULT 0,
  reserved_qty REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  max_stock REAL,
  location TEXT DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS product_stocks_product_branch_unique ON product_stocks (product_id, branch_id);

CREATE INDEX IF NOT EXISTS product_stocks_branch_product_idx ON product_stocks (branch_id, product_id);

CREATE INDEX IF NOT EXISTS product_stocks_branch_low_idx ON product_stocks (branch_id, quantity, min_stock);

INSERT OR IGNORE INTO product_stocks (product_id, branch_id, quantity, reserved_qty, min_stock, max_stock, location)
SELECT id, branch_id, quantity, reserved_qty, min_stock, max_stock, location
FROM products
WHERE branch_id IS NOT NULL;
