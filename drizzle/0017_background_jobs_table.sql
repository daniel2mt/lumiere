CREATE TABLE IF NOT EXISTS `background_jobs` (
  `id` text PRIMARY KEY NOT NULL,
  `kind` text NOT NULL,
  `status` text NOT NULL DEFAULT 'running',
  `payload` text NOT NULL DEFAULT '{}',
  `updated_at` integer NOT NULL
);
