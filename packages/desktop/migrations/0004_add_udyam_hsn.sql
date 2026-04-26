-- Migration 0004: Add Udyam/MSME registration number to settings, HSN code to products and sale invoice items
ALTER TABLE settings ADD COLUMN udyam_number TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE products ADD COLUMN hsn_code TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE sale_invoice_items ADD COLUMN hsn_code TEXT DEFAULT '';
