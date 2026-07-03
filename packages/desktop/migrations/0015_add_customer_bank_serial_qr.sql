-- Migration: add customer bank details, PAN; settings UPI + footer; item serial numbers + discount percent
-- Desktop migration 0015

-- customers: add PAN number and bank details
ALTER TABLE customers ADD COLUMN pan_number TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN bank_name TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN bank_account_number TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN bank_ifsc_code TEXT NOT NULL DEFAULT '';
ALTER TABLE customers ADD COLUMN bank_branch TEXT NOT NULL DEFAULT '';

-- settings: add UPI ID for QR code and custom invoice footer
ALTER TABLE settings ADD COLUMN upi_id TEXT NOT NULL DEFAULT '';
ALTER TABLE settings ADD COLUMN invoice_footer TEXT NOT NULL DEFAULT 'Thank you for your business!';

-- sale_invoice_items: add per-item discount percent and serial numbers
ALTER TABLE sale_invoice_items ADD COLUMN discount_percent REAL NOT NULL DEFAULT 0;
ALTER TABLE sale_invoice_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT '';

-- quotation_items: add per-item discount percent and serial numbers
ALTER TABLE quotation_items ADD COLUMN discount_percent REAL NOT NULL DEFAULT 0;
ALTER TABLE quotation_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT '';

-- purchase_invoice_items: add serial numbers
ALTER TABLE purchase_invoice_items ADD COLUMN serial_numbers TEXT NOT NULL DEFAULT '';
