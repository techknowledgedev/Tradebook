-- Migration: per-branch invoice numbering (branch code + sequence counter)
-- Desktop migration 0018

ALTER TABLE branches ADD COLUMN code        TEXT    NOT NULL DEFAULT '';
ALTER TABLE branches ADD COLUMN invoice_seq INTEGER NOT NULL DEFAULT 0;
