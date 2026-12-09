ALTER TABLE settings ADD COLUMN transitions_enabled INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN gradient_enabled INTEGER NOT NULL DEFAULT 1;
