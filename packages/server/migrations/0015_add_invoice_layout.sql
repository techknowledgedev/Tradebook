-- Migration: custom invoice layout config (JSON) for the invoice template builder
-- Server migration 0015

ALTER TABLE settings ADD COLUMN invoice_layout TEXT NOT NULL DEFAULT '';
