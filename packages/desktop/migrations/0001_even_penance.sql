CREATE TABLE IF NOT EXISTS `sale_return_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`return_id` integer NOT NULL,
	`product_id` integer,
	`product_name` text NOT NULL,
	`sku` text NOT NULL,
	`unit` text DEFAULT 'pcs' NOT NULL,
	`quantity` real NOT NULL,
	`unit_price` integer DEFAULT 0 NOT NULL,
	`line_total` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`return_id`) REFERENCES `sale_returns`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `sale_returns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`return_no` text NOT NULL,
	`invoice_id` integer NOT NULL,
	`return_date` text NOT NULL,
	`reason` text DEFAULT '',
	`status` text DEFAULT 'processed' NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`notes` text DEFAULT '',
	`created_by` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`invoice_id`) REFERENCES `sale_invoices`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `sale_returns_return_no_unique` ON `sale_returns` (`return_no`);