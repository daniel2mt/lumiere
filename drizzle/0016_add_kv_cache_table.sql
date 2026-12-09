CREATE TABLE IF NOT EXISTS `kv_cache` (
  `key` text PRIMARY KEY NOT NULL,
  `data` text NOT NULL,
  `fetched_at` integer NOT NULL
);
