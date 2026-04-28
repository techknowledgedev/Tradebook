-- Migration: Add Quotations (Estimates) and Delivery Challans tables
CREATE TABLE IF NOT EXISTS `quotations` (
  `id`                      integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `quotation_no`            text NOT NULL UNIQUE,
  `customer_id`             integer REFERENCES `customers`(`id`),
  `branch_id`               integer REFERENCES `branches`(`id`),
  `quotation_date`          text NOT NULL,
  `valid_until`             text,
  `status`                  text NOT NULL DEFAULT 'draft',
  `subtotal`                integer NOT NULL DEFAULT 0,
  `discount_type`           text NOT NULL DEFAULT 'fixed',
  `discount_value`          integer NOT NULL DEFAULT 0,
  `discount_amount`         integer NOT NULL DEFAULT 0,
  `tax_amount`              integer NOT NULL DEFAULT 0,
  `total`                   integer NOT NULL DEFAULT 0,
  `notes`                   text DEFAULT '',
  `converted_to_invoice_id` integer REFERENCES `sale_invoices`(`id`),
  `created_by`              integer REFERENCES `users`(`id`),
  `deleted_at`              text,
  `version`                 integer NOT NULL DEFAULT 0,
  `created_at`              text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  `updated_at`              text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `quotation_items` (
  `id`              integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `quotation_id`    integer NOT NULL REFERENCES `quotations`(`id`),
  `product_id`      integer REFERENCES `products`(`id`),
  `product_name`    text NOT NULL,
  `sku`             text NOT NULL DEFAULT '',
  `unit`            text NOT NULL DEFAULT 'pcs',
  `quantity`        real NOT NULL,
  `selling_price`   integer NOT NULL,
  `discount_amount` integer NOT NULL DEFAULT 0,
  `tax_rate`        integer NOT NULL DEFAULT 0,
  `tax_amount`      integer NOT NULL DEFAULT 0,
  `line_total`      integer NOT NULL,
  `sort_order`      integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `delivery_challans` (
  `id`               integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  `challan_no`       text NOT NULL UNIQUE,
  `invoice_id`       integer NOT NULL UNIQUE REFERENCES `sale_invoices`(`id`),
  `challan_date`     text NOT NULL,
  `vehicle_no`       text DEFAULT '',
  `driver_name`      text DEFAULT '',
  `delivery_address` text DEFAULT '',
  `status`           text NOT NULL DEFAULT 'pending',
  `notes`            text DEFAULT '',
  `created_by`       integer REFERENCES `users`(`id`),
  `created_at`       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  `updated_at`       text NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
