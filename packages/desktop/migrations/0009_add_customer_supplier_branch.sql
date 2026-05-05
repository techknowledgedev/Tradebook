ALTER TABLE customers ADD COLUMN branch_id INTEGER REFERENCES branches(id);

ALTER TABLE suppliers ADD COLUMN branch_id INTEGER REFERENCES branches(id);

CREATE INDEX IF NOT EXISTS customers_branch_deleted_idx ON customers (branch_id, deleted_at);

CREATE INDEX IF NOT EXISTS customers_branch_phone_idx ON customers (branch_id, phone);

CREATE INDEX IF NOT EXISTS suppliers_branch_deleted_idx ON suppliers (branch_id, deleted_at);

CREATE INDEX IF NOT EXISTS suppliers_branch_phone_idx ON suppliers (branch_id, phone);
