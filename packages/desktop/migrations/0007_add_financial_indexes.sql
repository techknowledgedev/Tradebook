CREATE INDEX IF NOT EXISTS products_branch_deleted_idx ON products (branch_id, deleted_at);

CREATE INDEX IF NOT EXISTS products_branch_sku_idx ON products (branch_id, sku);

CREATE INDEX IF NOT EXISTS sale_invoices_branch_date_deleted_idx ON sale_invoices (branch_id, invoice_date, deleted_at);

CREATE INDEX IF NOT EXISTS sale_invoices_branch_status_idx ON sale_invoices (branch_id, status);

CREATE INDEX IF NOT EXISTS sale_invoices_customer_deleted_idx ON sale_invoices (customer_id, deleted_at);

CREATE INDEX IF NOT EXISTS purchase_invoices_branch_date_deleted_idx ON purchase_invoices (branch_id, invoice_date, deleted_at);

CREATE INDEX IF NOT EXISTS purchase_invoices_branch_status_idx ON purchase_invoices (branch_id, status);

CREATE INDEX IF NOT EXISTS purchase_invoices_supplier_deleted_idx ON purchase_invoices (supplier_id, deleted_at);
