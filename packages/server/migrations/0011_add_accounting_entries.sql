CREATE TABLE `accounting_entries` (
  `id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `entry_group_id` text NOT NULL,
  `entry_date` text NOT NULL,
  `account_code` text NOT NULL,
  `account_name` text NOT NULL,
  `debit` integer DEFAULT 0 NOT NULL,
  `credit` integer DEFAULT 0 NOT NULL,
  `reference_type` text NOT NULL,
  `reference_id` integer NOT NULL,
  `branch_id` integer REFERENCES `branches`(`id`),
  `memo` text DEFAULT '',
  `created_by` integer REFERENCES `users`(`id`),
  `created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `accounting_entries_group_idx` ON `accounting_entries` (`entry_group_id`);
--> statement-breakpoint
CREATE INDEX `accounting_entries_ref_idx` ON `accounting_entries` (`reference_type`,`reference_id`);
--> statement-breakpoint
CREATE INDEX `accounting_entries_date_idx` ON `accounting_entries` (`entry_date`,`branch_id`);
