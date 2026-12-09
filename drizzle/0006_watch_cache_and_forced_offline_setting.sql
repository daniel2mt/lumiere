ALTER TABLE `settings` ADD COLUMN `force_offline` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
CREATE TABLE `watch_cache` (
	`item_id` integer PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`fetched_at` integer NOT NULL
);
