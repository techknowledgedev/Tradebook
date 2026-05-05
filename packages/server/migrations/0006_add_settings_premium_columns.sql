ALTER TABLE settings ADD COLUMN udyam_number TEXT DEFAULT '';

ALTER TABLE products ADD COLUMN hsn_code TEXT DEFAULT '';

ALTER TABLE sale_invoice_items ADD COLUMN hsn_code TEXT DEFAULT '';

ALTER TABLE settings ADD COLUMN sms_api_key TEXT DEFAULT '';

ALTER TABLE settings ADD COLUMN sms_sender_id TEXT DEFAULT 'TRDBOK';

ALTER TABLE settings ADD COLUMN sms_template TEXT DEFAULT 'Dear {{name}}, your invoice {{invoice}} of {{amount}} is {{status}}. Balance due: {{balance}}. Thank you!';

ALTER TABLE settings ADD COLUMN invoice_template TEXT NOT NULL DEFAULT 'classic';

ALTER TABLE settings ADD COLUMN invoice_accent_color TEXT NOT NULL DEFAULT '#8B7355';

ALTER TABLE settings ADD COLUMN invoice_font TEXT NOT NULL DEFAULT 'helvetica';

ALTER TABLE settings ADD COLUMN google_client_id TEXT DEFAULT '';
