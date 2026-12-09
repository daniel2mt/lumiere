ALTER TABLE settings ADD COLUMN tmdb_api_key text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN fanart_api_key text NOT NULL DEFAULT '';
