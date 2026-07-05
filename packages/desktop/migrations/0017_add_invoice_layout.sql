-- Migration: custom invoice layout config (JSON) for the invoice template builder
-- Desktop migration 0017

ALTER TABLE settings ADD COLUMN invoice_layout TEXT NOT NULL DEFAULT '';
