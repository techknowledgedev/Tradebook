CREATE TABLE IF NOT EXISTS stock_transfers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_product_id INTEGER NOT NULL REFERENCES products(id),
  to_product_id INTEGER NOT NULL REFERENCES products(id),
  from_branch_id INTEGER NOT NULL REFERENCES branches(id),
  to_branch_id INTEGER NOT NULL REFERENCES branches(id),
  quantity REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed',
  notes TEXT DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS stock_transfers_from_branch_idx ON stock_transfers (from_branch_id, created_at);

CREATE INDEX IF NOT EXISTS stock_transfers_to_branch_idx ON stock_transfers (to_branch_id, created_at);
