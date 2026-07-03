-- Migration: HSN code on purchase items + e-invoice references on sale invoices
-- Desktop migration 0016

-- purchase_invoice_items: HSN code (parity with sale_invoice_items)
ALTER TABLE purchase_invoice_items ADD COLUMN hsn_code TEXT DEFAULT '';

-- sale_invoices: e-invoice (IRP) references
ALTER TABLE sale_invoices ADD COLUMN irn          TEXT DEFAULT '';
ALTER TABLE sale_invoices ADD COLUMN ack_no       TEXT DEFAULT '';
ALTER TABLE sale_invoices ADD COLUMN eway_bill_no TEXT DEFAULT '';
