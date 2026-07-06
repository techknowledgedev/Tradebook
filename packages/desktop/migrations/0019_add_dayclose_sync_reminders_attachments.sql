-- Migration: cash sessions (day-close), user-branch sets, attachments, reminder opt-out
-- Desktop migration 0019

CREATE TABLE IF NOT EXISTS cash_sessions (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  branch_id      INTEGER REFERENCES branches(id),
  status         TEXT    NOT NULL DEFAULT 'open',
  opening_float  INTEGER NOT NULL DEFAULT 0,
  cash_sales     INTEGER NOT NULL DEFAULT 0,
  cash_purchases INTEGER NOT NULL DEFAULT 0,
  cash_expenses  INTEGER NOT NULL DEFAULT 0,
  expected_cash  INTEGER NOT NULL DEFAULT 0,
  counted_cash   INTEGER NOT NULL DEFAULT 0,
  variance       INTEGER NOT NULL DEFAULT 0,
  notes          TEXT    DEFAULT '',
  opened_by      INTEGER REFERENCES users(id),
  opened_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  closed_by      INTEGER REFERENCES users(id),
  closed_at      TEXT
);
CREATE INDEX IF NOT EXISTS cash_sessions_branch_status_idx ON cash_sessions (branch_id, status);

CREATE TABLE IF NOT EXISTS user_branches (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER NOT NULL REFERENCES users(id),
  branch_id INTEGER NOT NULL REFERENCES branches(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS user_branches_user_branch_unique ON user_branches (user_id, branch_id);
CREATE INDEX IF NOT EXISTS user_branches_user_idx ON user_branches (user_id);

CREATE TABLE IF NOT EXISTS attachments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  entity     TEXT    NOT NULL,
  entity_id  INTEGER NOT NULL,
  filename   TEXT    NOT NULL,
  mime_type  TEXT    NOT NULL,
  size       INTEGER NOT NULL DEFAULT 0,
  data       BLOB    NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS attachments_entity_idx ON attachments (entity, entity_id);

ALTER TABLE customers ADD COLUMN reminder_opt_out INTEGER NOT NULL DEFAULT 0;
