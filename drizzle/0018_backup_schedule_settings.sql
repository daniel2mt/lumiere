ALTER TABLE `settings` ADD COLUMN `backup_schedule` text DEFAULT 'off' NOT NULL;
--> statement-breakpoint
ALTER TABLE `settings` ADD COLUMN `backup_time` text DEFAULT '21:00' NOT NULL;
--> statement-breakpoint
ALTER TABLE `settings` ADD COLUMN `backup_last_at` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `settings` ADD COLUMN `backup_due` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `settings` ADD COLUMN `tz_offset_minutes` integer DEFAULT 180 NOT NULL;
