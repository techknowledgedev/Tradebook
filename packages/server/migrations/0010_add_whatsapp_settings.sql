ALTER TABLE settings ADD COLUMN whatsapp_mode TEXT NOT NULL DEFAULT 'manual';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN whatsapp_phone_number_id TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN whatsapp_access_token TEXT DEFAULT '';
