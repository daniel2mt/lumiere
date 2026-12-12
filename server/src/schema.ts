import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const items = sqliteTable("items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["film", "series", "anime"] }).notNull(),
  title: text("title").notNull(),
  originalTitle: text("original_title"),
  titleEn: text("title_en"),
  titleJp: text("title_jp"),
  titlePref: text("title_pref"),
  year: integer("year"),
  endYear: integer("end_year"),
  director: text("director"),
  writers: text("writers").notNull().default("[]"),
  castNames: text("cast_names").notNull().default("[]"),
  genres: text("genres").notNull().default("[]"),
  countries: text("countries").notNull().default("[]"),
  trueOriginalTitle: text("true_original_title"),
  synopsisPt: text("synopsis_pt"),
  synopsisEn: text("synopsis_en"),
  runtimeMin: integer("runtime_min"),
  imdbId: text("imdb_id"),
  tvmazeId: integer("tvmaze_id"),
  posterKey: text("poster_key"),
  posterColor: text("poster_color"),
  backdropKey: text("backdrop_key"),
  customPoster: integer("custom_poster").notNull().default(0),
  // Manual livre (dev63): typed by hand, free editing — no
  // automatic completion ever touches it (no guessed rating,
  // cover, synopsis or merge). Persisted (migration 0024) so
  // the mark survives reloads on the server surface too.
  manual: integer("manual").notNull().default(0),
  ageRatingBr: integer("age_rating_br"),
  ageRatingState: text("age_rating_state"),
  status: text("status", { enum: ["soon", "watched", "someday"] })
    .notNull()
    .default("someday"),
  favorite: integer("favorite").notNull().default(0),
  personalRating: real("personal_rating"),
  notes: text("notes").notNull().default(""),
  watchedDate: text("watched_date"),
  scores: text("scores").notNull().default("[]"),
  animType: text("anim_type"),
  seriesFormat: text("series_format"),
  dramaKind: text("drama_kind"),
  specialKind: text("special_kind"),
  shortOverride: text("short_override"),
  seriesStatus: text("series_status"),
  animeOrigin: text("anime_origin"),
  animeDemographic: text("anime_demographic"),
  animeThemes: text("anime_themes").notNull().default("[]"),
  animeType: text("anime_type"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const episodeProgress = sqliteTable("episode_progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemId: integer("item_id").notNull(),
  season: integer("season").notNull(),
  episode: integer("episode").notNull(),
  epTitle: text("ep_title"),
  epTitleAlt: text("ep_title_alt"),
  airdate: text("airdate"),
  watched: integer("watched").notNull().default(0),
  watchedAt: integer("watched_at", { mode: "timestamp_ms" }),
  rating: real("rating"),
});

export const seasonRatings = sqliteTable("season_ratings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  itemId: integer("item_id").notNull(),
  season: integer("season").notNull(),
  rating: real("rating"),
});

export const collections = sqliteTable("collections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind", { enum: ["filmography", "saga"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const collectionItems = sqliteTable("collection_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  collectionId: integer("collection_id").notNull(),
  itemId: integer("item_id").notNull(),
});

export const dismissedPrompts = sqliteTable("dismissed_prompts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  promptKey: text("prompt_key").notNull(),
});

// The app's cache limit, in MB — Daniel's ruling: the slider in
// Ajustes → Cache runs 20–300 MB and 100 MB is THE default, marked
// as "padrão" on the bar itself. Every default/fallback in the
// server reads this one constant so the standard can never drift.
export const CACHE_LIMIT_DEFAULT_MB = 100;

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  theme: text("theme").notNull().default("system"),
  language: text("language").notNull().default("pt"),
  badgeCorner: text("badge_corner").notNull().default("tl"),
  displayMode: text("display_mode").notNull().default("poster"),
  displaySize: text("display_size").notNull().default("medium"),
  sortBy: text("sort_by").notNull().default("added"),
  backupLocation: text("backup_location").notNull().default(""),
  backupSchedule: text("backup_schedule").notNull().default("off"),
  backupTime: text("backup_time").notNull().default("21:00"),
  backupLastAt: integer("backup_last_at").notNull().default(0),
  backupDue: integer("backup_due").notNull().default(0),
  tzOffsetMinutes: integer("tz_offset_minutes").notNull().default(180),
  animeTitleLang: text("anime_title_lang").notNull().default("en"),
  transitionsEnabled: integer("transitions_enabled").notNull().default(1),
  gradientEnabled: integer("gradient_enabled").notNull().default(1),
  forceOffline: integer("force_offline").notNull().default(0),
  interests: text("interests").notNull().default(""),
  colorTheme: text("color_theme").notNull().default("projector"),
  showRoulette: integer("show_roulette").notNull().default(1),
  showCollections: integer("show_collections").notNull().default(1),
  cacheLimitMb: integer("cache_limit_mb").notNull().default(CACHE_LIMIT_DEFAULT_MB),
  tmdbApiKey: text("tmdb_api_key").notNull().default(""),
  tmdbSyncedAt: integer("tmdb_synced_at").notNull().default(0),
  fanartApiKey: text("fanart_api_key").notNull().default(""),
  // Optional title database (104,070 titles + 20,077 bios):
  // -1 = never asked (balloon may appear), 1 = activated,
  // 0 = declined. The packages live on the server side; this
  // flag only records the person's choice.
  databaseEnabled: integer("database_enabled").notNull().default(-1),
});

export const watchCache = sqliteTable("watch_cache", {
  itemId: integer("item_id").primaryKey(),
  data: text("data").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
});

// Generic server-side cache for slow external lookups (localized
// titles, search results, person bios, synopsis translations):
// key → JSON payload + fetch instant. Best-effort speed layer only —
// never the user's own data.
export const kvCache = sqliteTable("kv_cache", {
  key: text("key").primaryKey(),
  data: text("data").notNull(),
  fetchedAt: integer("fetched_at").notNull(),
});

// Background jobs (bulk detection / bulk import): the client drives
// the work and persists a snapshot here as it goes, so a long
// detection or import survives the sheet closing — and even the app
// closing: on the next open the job is offered back for review or
// resumption exactly where it stopped.
export const backgroundJobs = sqliteTable("background_jobs", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("running"),
  payload: text("payload").notNull().default("{}"),
  updatedAt: integer("updated_at").notNull(),
});
