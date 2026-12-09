ALTER TABLE items ADD COLUMN title_en TEXT;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN title_jp TEXT;
--> statement-breakpoint
ALTER TABLE items ADD COLUMN title_pref TEXT;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN anime_title_lang TEXT NOT NULL DEFAULT 'en';
--> statement-breakpoint
ALTER TABLE episode_progress ADD COLUMN ep_title_alt TEXT;
