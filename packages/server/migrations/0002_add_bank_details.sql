-- Migration: Add bank details fields to suppliers and settings tables
ALTER TABLE suppliers ADD COLUMN bank_name TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE suppliers ADD COLUMN bank_account_number TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE suppliers ADD COLUMN bank_ifsc_code TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE suppliers ADD COLUMN bank_branch TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN bank_name TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN bank_account_number TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN bank_ifsc_code TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN bank_branch TEXT DEFAULT '';
