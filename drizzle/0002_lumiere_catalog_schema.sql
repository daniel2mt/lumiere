DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  original_title TEXT,
  year INTEGER,
  end_year INTEGER,
  director TEXT,
  writers TEXT NOT NULL DEFAULT '[]',
  cast_names TEXT NOT NULL DEFAULT '[]',
  genres TEXT NOT NULL DEFAULT '[]',
  synopsis_pt TEXT,
  synopsis_en TEXT,
  runtime_min INTEGER,
  imdb_id TEXT,
  tvmaze_id INTEGER,
  poster_key TEXT,
  custom_poster INTEGER NOT NULL DEFAULT 0,
  age_rating_br INTEGER,
  status TEXT NOT NULL DEFAULT 'someday',
  favorite INTEGER NOT NULL DEFAULT 0,
  personal_rating REAL,
  notes TEXT NOT NULL DEFAULT '',
  watched_date TEXT,
  scores TEXT NOT NULL DEFAULT '[]',
  anim_type TEXT,
  series_format TEXT,
  series_status TEXT,
  anime_origin TEXT,
  anime_demographic TEXT,
  anime_themes TEXT NOT NULL DEFAULT '[]',
  anime_type TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE episode_progress (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  season INTEGER NOT NULL,
  episode INTEGER NOT NULL,
  ep_title TEXT,
  airdate TEXT,
  watched INTEGER NOT NULL DEFAULT 0,
  rating REAL
);
--> statement-breakpoint
CREATE TABLE season_ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL,
  season INTEGER NOT NULL,
  rating REAL
);
--> statement-breakpoint
CREATE TABLE collections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE collection_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  collection_id INTEGER NOT NULL,
  item_id INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE dismissed_prompts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt_key TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE settings (
  id INTEGER PRIMARY KEY,
  theme TEXT NOT NULL DEFAULT 'system',
  language TEXT NOT NULL DEFAULT 'pt',
  badge_corner TEXT NOT NULL DEFAULT 'tl',
  display_mode TEXT NOT NULL DEFAULT 'poster',
  display_size TEXT NOT NULL DEFAULT 'medium',
  sort_by TEXT NOT NULL DEFAULT 'added'
);
--> statement-breakpoint
INSERT INTO settings (id) VALUES (1);
