ALTER TABLE sale_invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR';
--> statement-breakpoint
ALTER TABLE sale_invoices ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0;
--> statement-breakpoint
ALTER TABLE purchase_invoices ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR';
--> statement-breakpoint
ALTER TABLE purchase_invoices ADD COLUMN exchange_rate REAL NOT NULL DEFAULT 1.0;
