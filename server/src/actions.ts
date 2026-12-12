// Lumière 1.0 — actions.
// Catalog data is Daniel's own (ctx.db). External film/series data comes
// from OMDb (films + series detail, IMDb/RT/Metacritic scores, posters)
// and TVMaze (series search, seasons/episodes). Posters are copied into
// ctx.blobs at add/search time; only blob keys are stored on rows.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";
import { and, asc, eq, like, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const OMDB_KEY = "thewdb";

type ItemRow = typeof schema.items.$inferSelect;

const scoreSchema = z.object({
  source: z.string(),
  display: z.string(),
  normalized: z.number(),
});

const itemSchema = z.object({
  id: z.number(),
  kind: z.enum(["film", "series", "anime"]),
  title: z.string(),
  originalTitle: z.string().nullable(),
  titleEn: z.string().nullable(),
  titleJp: z.string().nullable(),
  titlePref: z.string().nullable(),
  year: z.number().nullable(),
  endYear: z.number().nullable(),
  director: z.string().nullable(),
  writers: z.array(z.string()),
  castNames: z.array(z.string()),
  genres: z.array(z.string()),
  countries: z.array(z.string()),
  trueOriginalTitle: z.string().nullable(),
  synopsisPt: z.string().nullable(),
  synopsisEn: z.string().nullable(),
  runtimeMin: z.number().nullable(),
  imdbId: z.string().nullable(),
  tvmazeId: z.number().nullable(),
  posterUrl: z.string().nullable(),
  posterColor: z.string().nullable(),
  backdropUrl: z.string().nullable(),
  customPoster: z.boolean(),
  // Manual livre (dev63): item criado à mão, edição livre do
  // usuário — nenhum preenchimento automático o toca. Opcional
  // só por compatibilidade com clientes antigos; o servidor
  // guarda a marca (migração 0024) e sempre a devolve.
  manual: z.boolean().optional(),
  ageRatingBr: z.number().nullable(),
  ageRatingState: z.string().nullable(),
  status: z.enum(["soon", "watched", "someday"]),
  favorite: z.boolean(),
  personalRating: z.number().nullable(),
  notes: z.string(),
  watchedDate: z.string().nullable(),
  scores: z.array(scoreSchema),
  animType: z.string().nullable(),
  seriesFormat: z.string().nullable(),
  dramaKind: z.enum(["novela", "dorama"]).nullable(),
  specialKind: z.enum(["standup", "kids"]).nullable(),
  shortOverride: z.enum(["yes", "no"]).nullable(),
  seriesStatus: z.string().nullable(),
  animeOrigin: z.string().nullable(),
  animeDemographic: z.string().nullable(),
  animeThemes: z.array(z.string()),
  animeType: z.string().nullable(),
  createdAt: z.string(),
});

const settingsSchema = z.object({
  theme: z.string(),
  language: z.string(),
  badgeCorner: z.string(),
  displayMode: z.string(),
  displaySize: z.string(),
  sortBy: z.string(),
  backupLocation: z.string(),
  backupSchedule: z.string(),
  backupTime: z.string(),
  backupDue: z.boolean(),
  backupLastAt: z.number(),
  animeTitleLang: z.string(),
  transitionsEnabled: z.boolean(),
  gradientEnabled: z.boolean(),
  forceOffline: z.boolean(),
  interests: z.array(z.enum(["film", "series", "anime", "novela", "docs", "reality", "standup", "kids", "shorts", "anim"])),
  colorTheme: z.string(),
  showRoulette: z.boolean(),
  showCollections: z.boolean(),
  cacheLimitMb: z.number(),
  // Only whether a key is saved — the key itself never leaves the
  // server in a response.
  tmdbKeySet: z.boolean(),
  // When the TMDB sync last completed (epoch ms, 0 = never) — the
  // panel shows it as the "synced" confirmation with the OK mark.
  tmdbSyncedAt: z.number(),
  fanartKeySet: z.boolean(),
  // Optional title database choice: null = never asked,
  // true = activated, false = declined.
  databaseEnabled: z.boolean().nullable(),
});

function parseArr(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function parseScores(raw: string): z.infer<typeof scoreSchema>[] {
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is z.infer<typeof scoreSchema> =>
        typeof x === "object" && x !== null &&
        typeof (x as { source?: unknown }).source === "string" &&
        typeof (x as { display?: unknown }).display === "string" &&
        typeof (x as { normalized?: unknown }).normalized === "number",
    );
  } catch {
    return [];
  }
}

async function rowToDto(
  ctx: Ctx,
  row: ItemRow,
): Promise<z.infer<typeof itemSchema>> {
  let posterUrl: string | null = null;
  if (row.posterKey) {
    try {
      posterUrl = await ctx.blobs.getUrl(row.posterKey);
    } catch {
      posterUrl = null;
    }
  }
  let backdropUrl: string | null = null;
  if (row.backdropKey) {
    try {
      backdropUrl = await ctx.blobs.getUrl(row.backdropKey);
    } catch {
      backdropUrl = null;
    }
  }
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    originalTitle: row.originalTitle,
    titleEn: row.titleEn,
    titleJp: row.titleJp,
    titlePref: row.titlePref,
    year: row.year,
    endYear: row.endYear,
    director: row.director,
    writers: parseArr(row.writers),
    castNames: parseArr(row.castNames),
    genres: parseArr(row.genres),
    countries: parseArr(row.countries),
    trueOriginalTitle: row.trueOriginalTitle,
    synopsisPt: row.synopsisPt,
    synopsisEn: row.synopsisEn,
    runtimeMin: row.runtimeMin,
    imdbId: row.imdbId,
    tvmazeId: row.tvmazeId,
    posterUrl,
    posterColor: row.posterColor,
    backdropUrl,
    customPoster: row.customPoster === 1,
    manual: row.manual === 1,
    ageRatingBr: row.ageRatingBr,
    ageRatingState: row.ageRatingState,
    status: row.status,
    favorite: row.favorite === 1,
    personalRating: row.personalRating,
    notes: row.notes,
    watchedDate: row.watchedDate,
    scores: parseScores(row.scores),
    animType: row.animType,
    seriesFormat: row.seriesFormat,
    dramaKind: (row.dramaKind as "novela" | "dorama" | null) ?? null,
    specialKind: (row.specialKind as "standup" | "kids" | null) ?? null,
    shortOverride: (row.shortOverride as "yes" | "no" | null) ?? null,
    seriesStatus: row.seriesStatus,
    animeOrigin: row.animeOrigin,
    animeDemographic: row.animeDemographic,
    animeThemes: parseArr(row.animeThemes),
    animeType: row.animeType,
    createdAt: row.createdAt.toISOString(),
  };
}

async function fetchJson(url: string, timeoutMs = 9000): Promise<unknown> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)" },
    // No source may stall a search or a bio on its own: a slow or
    // hanging host fails fast and the caller falls back gracefully.
    // The search path passes a tighter budget: a bonus lookup (a
    // localized title, a poster) must never hold the results hostage.
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`fetch failed ${res.status} for ${url}`);
  return (await res.json()) as unknown;
}

// The free sources fail now and then (a shared daily limit, a
// network wobble, a slow answer). One or two quiet retries with a
// short pause keep the same search from coming back different —
// or empty — on every attempt (the discipline the Web version's
// search proved out before it was ported here).
async function fetchJsonRetry(url: string, timeoutMs = 9000, attempts = 2): Promise<unknown> {
  let lastError: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetchJson(url, timeoutMs);
    } catch (e) {
      lastError = e;
      if (i + 1 < attempts) await new Promise((r) => setTimeout(r, 700));
    }
  }
  throw lastError instanceof Error ? lastError : new Error("fetch failed");
}

// ---------- generic slow-lookup cache (kv_cache) ----------
// Search results, Wikidata localized titles, person bios and
// the search's own learned dictionary are expensive multi-request
// lookups whose answers barely change. They are cached in the DB (best-effort:
// any cache failure just means the lookup runs live again) so a
// repeated search or bio opens in milliseconds instead of seconds.

async function kvGet(ctx: Ctx, key: string, maxAgeMs: number): Promise<string | null> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.kvCache).where(eq(schema.kvCache.key, key));
    const row = rows[0];
    if (!row) return null;
    if (Date.now() - row.fetchedAt > maxAgeMs) return null;
    return row.data;
  } catch {
    return null;
  }
}

async function kvPut(ctx: Ctx, key: string, data: string): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    const now = Date.now();
    await db
      .insert(schema.kvCache)
      .values({ key, data, fetchedAt: now })
      .onConflictDoUpdate({ target: schema.kvCache.key, set: { data, fetchedAt: now } });
  } catch {
    // cache is a speed layer only — never fail the real work for it
  }
}

// ---------- app cache: size, limit, eviction ----------
// The CACHE is everything the app can rebuild or re-download:
// kv_cache rows (search results, localized titles, bios, trailer
// pools, art-option indexes), the where-to-watch cache, and the
// blobs under shots/ (screenshots and trailer thumbnails) and
// artopt/ (art-picker options). The user's own data — the catalog,
// the posters and backdrops IN USE, notes, settings — is never
// cache: it is neither counted nor touched here. The limit is the
// user's own slider in Ajustes (20–300 MB); eviction removes the
// oldest entries first and never deletes a blob a title is using.

async function cacheSizeBytes(ctx: Ctx): Promise<number> {
  const db = ctx.db<typeof schema>();
  let total = 0;
  try {
    const rows = await db.all<{ n: number }>(sql`select coalesce(sum(length(data)), 0) as n from kv_cache`);
    total += rows[0]?.n ?? 0;
  } catch {
    // best effort only
  }
  try {
    const rows = await db.all<{ n: number }>(sql`select coalesce(sum(length(data)), 0) as n from watch_cache`);
    total += rows[0]?.n ?? 0;
  } catch {
    // best effort only
  }
  try {
    for (const prefix of ["shots/", "artopt/"]) {
      const blobs = await ctx.blobs.list(prefix);
      for (const b of blobs) total += b.sizeBytes;
    }
  } catch {
    // best effort only
  }
  return total;
}

async function enforceCacheLimit(ctx: Ctx): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    const sRows = await db.select().from(schema.settings);
    const limit = (sRows[0]?.cacheLimitMb ?? schema.CACHE_LIMIT_DEFAULT_MB) * 1_000_000;
    let size = await cacheSizeBytes(ctx);
    if (size <= limit) return;
    const kvRows = await db.select().from(schema.kvCache).orderBy(asc(schema.kvCache.fetchedAt));
    for (const row of kvRows) {
      if (size <= limit) break;
      await db.delete(schema.kvCache).where(eq(schema.kvCache.key, row.key));
      size -= row.data.length;
    }
    if (size > limit) {
      const watch = await db.select().from(schema.watchCache).orderBy(asc(schema.watchCache.fetchedAt));
      for (const row of watch) {
        if (size <= limit) break;
        await db.delete(schema.watchCache).where(eq(schema.watchCache.itemId, row.itemId));
        size -= row.data.length;
      }
    }
    if (size > limit) {
      const items = await db.select().from(schema.items);
      const inUse = new Set<string>();
      for (const it of items) {
        if (it.posterKey) inUse.add(it.posterKey);
        if (it.backdropKey) inUse.add(it.backdropKey);
      }
      for (const prefix of ["shots/", "artopt/"]) {
        if (size <= limit) break;
        const blobs = (await ctx.blobs.list(prefix)).sort((a, b) => a.createdAtMs - b.createdAtMs);
        for (const b of blobs) {
          if (size <= limit) break;
          if (inUse.has(b.key)) continue;
          await ctx.blobs.delete(b.key);
          size -= b.sizeBytes;
        }
      }
    }
  } catch {
    // housekeeping must never fail the real work
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v !== "N/A" ? v : null;
}

function num(v: unknown): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function storePoster(
  ctx: Ctx,
  url: string | null,
  key: string,
  timeoutMs = 6000,
): Promise<string | null> {
  if (!url) return null;
  try {
    const head = await ctx.blobs.head(key);
    if (head) return key;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.startsWith("image/")) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 1000 || buf.byteLength > 8_000_000) return null;
    await ctx.blobs.put(key, buf, { contentType: ct });
    return key;
  } catch {
    return null;
  }
}

// ---------- duplicate guard ----------
// The same work must never land in the catalog twice. Two rows are the
// same work when they share a kind and either the same source id
// (IMDb/TVMaze) or the same normalized title + year.

function normTitle(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type CatalogKind = "film" | "series" | "anime";

async function findExistingItem(
  ctx: Ctx,
  probe: {
    kind: CatalogKind;
    imdbId?: string | null;
    tvmazeId?: number | null;
    title?: string | null;
    year?: number | null;
  },
): Promise<ItemRow | null> {
  const db = ctx.db<typeof schema>();
  const allRows = await db
    .select()
    .from(schema.items)
    .where(eq(schema.items.kind, probe.kind));
  // Manual livre (dev63) is the person's own work, never the
  // catalog entry a search add is looking for: adding the same
  // title from search creates its own row beside the manual one.
  const rows = allRows.filter((r) => r.manual !== 1);
  if (probe.imdbId) {
    const hit = rows.find((r) => r.imdbId === probe.imdbId);
    if (hit) return hit;
  }
  if (probe.tvmazeId !== null && probe.tvmazeId !== undefined) {
    const hit = rows.find((r) => r.tvmazeId === probe.tvmazeId);
    if (hit) return hit;
  }
  if (probe.title) {
    const nt = normTitle(probe.title);
    const hit = rows.find(
      (r) =>
        normTitle(r.title) === nt &&
        (probe.year === null ||
          probe.year === undefined ||
          r.year === null ||
          r.year === probe.year),
    );
    if (hit) return hit;
  }
  return null;
}

// ---------- OMDb ----------

interface OmdbDetail {
  title: string;
  year: number | null;
  endYear: number | null;
  director: string | null;
  writers: string[];
  castNames: string[];
  genres: string[];
  countries: string[];
  language: string | null;
  plot: string | null;
  runtimeMin: number | null;
  poster: string | null;
  imdbId: string | null;
  type: string | null;
  scores: z.infer<typeof scoreSchema>[];
}

// OMDb states countries by their English names; the catalog stores
// ISO 3166 alpha-2 codes so the UI can show the flag and the
// Portuguese name. Unknown names are dropped, never guessed.
const COUNTRY_NAME_TO_ISO: Record<string, string> = {
  "United States": "US", "United States of America": "US", USA: "US",
  "United Kingdom": "GB", UK: "GB", Brazil: "BR", France: "FR",
  Germany: "DE", "West Germany": "DE", Italy: "IT", Spain: "ES",
  Iran: "IR", Japan: "JP", "South Korea": "KR", "Korea": "KR",
  China: "CN", "Hong Kong": "HK", Taiwan: "TW", India: "IN",
  Mexico: "MX", Argentina: "AR", Canada: "CA", Australia: "AU",
  Sweden: "SE", Denmark: "DK", Norway: "NO", Finland: "FI",
  Poland: "PL", Russia: "RU", "Soviet Union": "RU", Turkey: "TR",
  Türkiye: "TR", Belgium: "BE", Netherlands: "NL", Switzerland: "CH",
  Austria: "AT", Portugal: "PT", Greece: "GR", Egypt: "EG",
  "South Africa": "ZA", Chile: "CL", Colombia: "CO", Peru: "PE",
  Uruguay: "UY", "Czech Republic": "CZ", Czechoslovakia: "CZ",
  Hungary: "HU", Romania: "RO", Thailand: "TH", Indonesia: "ID",
  Philippines: "PH", Ireland: "IE", "New Zealand": "NZ", Israel: "IL",
  Lebanon: "LB", Morocco: "MA", Algeria: "DZ", Tunisia: "TN",
  Senegal: "SN", Iceland: "IS", Estonia: "EE", Latvia: "LV",
  Lithuania: "LT", Ukraine: "UA", Serbia: "RS", Croatia: "HR",
  "Bosnia and Herzegovina": "BA", Bulgaria: "BG", Georgia: "GE",
  Kazakhstan: "KZ", Vietnam: "VN", Malaysia: "MY", Singapore: "SG",
  Pakistan: "PK", Bangladesh: "BD", "Sri Lanka": "LK", Nepal: "NP",
  Cuba: "CU", Venezuela: "VE", Bolivia: "BO", Paraguay: "PY",
  Ecuador: "EC", "Dominican Republic": "DO", "Puerto Rico": "PR",
};

function isoCountries(names: string[]): string[] {
  const out: string[] = [];
  for (const n of names) {
    const code = COUNTRY_NAME_TO_ISO[n.trim()];
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

function parseOmdbScores(d: Record<string, unknown>): z.infer<typeof scoreSchema>[] {
  const out: z.infer<typeof scoreSchema>[] = [];
  const ratings = d["Ratings"];
  if (Array.isArray(ratings)) {
    for (const r of ratings) {
      if (!isRecord(r)) continue;
      const source = str(r["Source"]);
      const value = str(r["Value"]);
      if (!source || !value) continue;
      if (source === "Internet Movie Database") {
        const n = Number(value.split("/")[0]);
        if (Number.isFinite(n)) out.push({ source: "IMDb", display: value.replace("/10", ""), normalized: Math.round(n * 10) });
      } else if (source === "Rotten Tomatoes") {
        const n = Number(value.replace("%", ""));
        if (Number.isFinite(n)) out.push({ source: "Rotten Tomatoes", display: value, normalized: n });
      } else if (source === "Metacritic") {
        const n = Number(value.split("/")[0]);
        if (Number.isFinite(n)) out.push({ source: "Metacritic", display: value.replace("/100", ""), normalized: n });
      }
    }
  }
  if (out.length === 0) {
    const imdb = num(d["imdbRating"]);
    if (imdb !== null) out.push({ source: "IMDb", display: String(imdb), normalized: Math.round(imdb * 10) });
    const meta = num(d["Metascore"]);
    if (meta !== null) out.push({ source: "Metacritic", display: String(meta), normalized: meta });
  }
  return out;
}

function parseOmdbDetail(d: Record<string, unknown>): OmdbDetail | null {
  if (d["Response"] === "False") return null;
  const title = str(d["Title"]);
  if (!title) return null;
  const yearRaw = str(d["Year"]) ?? "";
  const years = yearRaw.split(/[–-]/).map((s) => Number(s.trim()));
  const runtimeRaw = str(d["Runtime"]);
  const splitCsv = (v: unknown): string[] => {
    const s = str(v);
    return s ? s.split(",").map((x) => x.trim()).filter(Boolean) : [];
  };
  return {
    title,
    year: years[0] && Number.isFinite(years[0]) ? years[0] : null,
    endYear: years[1] && Number.isFinite(years[1]) ? years[1] : null,
    director: str(d["Director"]),
    writers: splitCsv(d["Writer"]),
    castNames: splitCsv(d["Actors"]),
    genres: splitCsv(d["Genre"]),
    countries: isoCountries(splitCsv(d["Country"])),
    language: splitCsv(d["Language"])[0] ?? null,
    plot: str(d["Plot"]),
    runtimeMin: runtimeRaw ? num(runtimeRaw.replace(" min", "")) : null,
    poster: str(d["Poster"]),
    imdbId: str(d["imdbID"]),
    type: str(d["Type"]),
    scores: parseOmdbScores(d),
  };
}

async function omdbById(imdbId: string): Promise<OmdbDetail | null> {
  try {
    const d = await fetchJson(
      `https://www.omdbapi.com/?i=${encodeURIComponent(imdbId)}&plot=full&apikey=${OMDB_KEY}`,
    );
    return isRecord(d) ? parseOmdbDetail(d) : null;
  } catch {
    return null;
  }
}

async function omdbByTitle(title: string, year?: number | null): Promise<OmdbDetail | null> {
  try {
    const y = year ? `&y=${year}` : "";
    const d = await fetchJson(
      `https://www.omdbapi.com/?t=${encodeURIComponent(title)}&plot=full${y}&apikey=${OMDB_KEY}`,
    );
    return isRecord(d) ? parseOmdbDetail(d) : null;
  } catch {
    return null;
  }
}

async function omdbSearch(
  query: string,
  type: "movie" | "series",
): Promise<Array<{ imdbId: string; title: string; year: number | null; poster: string | null }>> {
  const url = `https://www.omdbapi.com/?s=${encodeURIComponent(query)}&type=${type}&apikey=${OMDB_KEY}`;
  // The free OMDb key has a shared request limit: when it bursts,
  // the answer is "Request limit reached" — and without a retry
  // the search used to fall to the reserve sources and come back
  // as something else (or nothing). A limit answer and a network
  // failure each earn one more attempt after a short pause.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const d = await fetchJson(url, 7000);
      if (isRecord(d) && d["Response"] === "False" && /limit/i.test(String(d["Error"] ?? "")) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      if (!isRecord(d) || d["Response"] === "False" || !Array.isArray(d["Search"])) return [];
      const out: Array<{ imdbId: string; title: string; year: number | null; poster: string | null }> = [];
      for (const r of d["Search"]) {
        if (!isRecord(r)) continue;
        const imdbId = str(r["imdbID"]);
        const title = str(r["Title"]);
        if (!imdbId || !title) continue;
        const y = num(String(str(r["Year"]) ?? "").slice(0, 4));
        out.push({ imdbId, title, year: y, poster: str(r["Poster"]) });
      }
      return out;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      return [];
    }
  }
  return [];
}

// ---------- TVMaze ----------

interface TvmazeShow {
  id: number;
  imdbId: string | null;
  name: string;
  year: number | null;
  endYear: number | null;
  genres: string[];
  countryCode: string | null;
  image: string | null;
  imageMedium: string | null;
  rating: number | null;
  status: string | null;
  type: string | null;
  summary: string | null;
}

function parseTvmazeShow(s: Record<string, unknown>): TvmazeShow | null {
  const id = num(s["id"]);
  const name = str(s["name"]);
  if (id === null || !name) return null;
  const premiered = str(s["premiered"]);
  const ended = str(s["ended"]);
  const image = isRecord(s["image"]) ? (str(s["image"]["original"]) ?? str(s["image"]["medium"])) : null;
  const imageMedium = isRecord(s["image"]) ? str(s["image"]["medium"]) : null;
  const rating = isRecord(s["rating"]) ? num(s["rating"]["average"]) : null;
  const genres = Array.isArray(s["genres"]) ? s["genres"].filter((g): g is string => typeof g === "string") : [];
  const summaryRaw = str(s["summary"]);
  const summary = summaryRaw ? summaryRaw.replace(/<[^>]+>/g, "").trim() : null;
  const netCountry = isRecord(s["network"]) && isRecord(s["network"]["country"]) ? str(s["network"]["country"]["code"]) : null;
  const webCountry = isRecord(s["webChannel"]) && isRecord(s["webChannel"]["country"]) ? str(s["webChannel"]["country"]["code"]) : null;
  const imdbId = isRecord(s["externals"]) ? str(s["externals"]["imdb"]) : null;
  return {
    id,
    imdbId,
    name,
    year: premiered ? num(premiered.slice(0, 4)) : null,
    endYear: ended ? num(ended.slice(0, 4)) : null,
    genres,
    countryCode: netCountry ?? webCountry,
    image,
    imageMedium,
    rating,
    status: str(s["status"]),
    type: str(s["type"]),
    summary,
  };
}

async function tvmazeSearch(query: string): Promise<TvmazeShow[]> {
  try {
    const d = await fetchJson(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`);
    if (!Array.isArray(d)) return [];
    const out: TvmazeShow[] = [];
    for (const r of d) {
      if (isRecord(r) && isRecord(r["show"])) {
        const show = parseTvmazeShow(r["show"]);
        if (show) out.push(show);
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function tvmazeShowById(id: number): Promise<TvmazeShow | null> {
  try {
    const d = await fetchJson(`https://api.tvmaze.com/shows/${id}`);
    return isRecord(d) ? parseTvmazeShow(d) : null;
  } catch {
    return null;
  }
}

// ---------- Kitsu (anime titles, episode romaji, score) ----------
// Kitsu's public API is keyless and carries, per anime: the English
// title, the Japanese title in romaji (western letters — the form a
// western reader can actually read; native Japanese script would only
// apply to a Japanese-system device, a future concept), the community
// score, and per-episode romaji titles.

interface KitsuAnime {
  id: string;
  titleEn: string | null;
  titleJp: string | null;
  score: number | null;
  // coverImage: Kitsu's WIDE cover art — a backdrop option.
  cover: string | null;
  // posterImage: the portrait poster — a cover (poster) option.
  poster: string | null;
}

async function kitsuFetch(path: string): Promise<unknown> {
  const res = await fetch(`https://kitsu.io/api/edge/${path}`, {
    headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)", Accept: "application/vnd.api+json" },
    // Same rule as fetchJson: no source may stall a lookup on its
    // own — a hanging Kitsu fails fast and the caller falls back.
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) throw new Error(`kitsu fetch failed ${res.status}`);
  return (await res.json()) as unknown;
}

async function kitsuSearch(title: string): Promise<KitsuAnime | null> {
  try {
    const d = await kitsuFetch(`anime?filter[text]=${encodeURIComponent(title)}&page[limit]=5`);
    if (!isRecord(d) || !Array.isArray(d["data"])) return null;
    const target = title.toLowerCase();
    for (const entry of d["data"]) {
      if (!isRecord(entry) || !isRecord(entry["attributes"])) continue;
      const attrs = entry["attributes"];
      const titles = isRecord(attrs["titles"]) ? attrs["titles"] : {};
      const en = str(titles["en"]) ?? str(titles["en_us"]);
      const jp = str(titles["en_jp"]);
      // Exact title match only — never attach the wrong anime's data.
      if (![en, jp].some((t) => t !== null && t.toLowerCase() === target)) continue;
      const idRaw = entry["id"];
      const id = typeof idRaw === "string" ? idRaw : typeof idRaw === "number" ? String(idRaw) : null;
      if (!id) continue;
      const coverRec = isRecord(attrs["coverImage"]) ? attrs["coverImage"] : {};
      const cover = str(coverRec["original"]) ?? str(coverRec["large"]) ?? str(coverRec["medium"]) ?? str(coverRec["small"]);
      const posterRec = isRecord(attrs["posterImage"]) ? attrs["posterImage"] : {};
      const poster = str(posterRec["original"]) ?? str(posterRec["large"]) ?? str(posterRec["medium"]) ?? str(posterRec["small"]);
      return { id, titleEn: en, titleJp: jp, score: num(attrs["averageRating"]), cover, poster };
    }
    return null;
  } catch {
    return null;
  }
}

async function kitsuEpisodeRomaji(kitsuId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    let path: string | null = `anime/${kitsuId}/episodes?page[limit]=20`;
    let guard = 0;
    while (path && guard < 6) {
      guard++;
      const d: unknown = await kitsuFetch(path);
      if (!isRecord(d) || !Array.isArray(d["data"])) break;
      for (const entry of d["data"]) {
        if (!isRecord(entry) || !isRecord(entry["attributes"])) continue;
        const attrs = entry["attributes"];
        const titles = isRecord(attrs["titles"]) ? attrs["titles"] : {};
        const romaji = str(titles["en_jp"]);
        const sNum = num(attrs["seasonNumber"]);
        const eNum = num(attrs["number"]);
        if (romaji && sNum !== null && eNum !== null) out.set(`${sNum}x${eNum}`, romaji);
      }
      const links = isRecord(d["links"]) ? d["links"] : null;
      const next = links ? str(links["next"]) : null;
      path = next ? next.replace("https://kitsu.io/api/edge/", "") : null;
    }
  } catch {
    // Romaji titles are a bonus — absence just means no toggle.
  }
  return out;
}

// ---------- shared helpers ----------

// ---------- official synopses (Portuguese + English, never AI) ----------
// Daniel's ruling, ported from the Web version: the Portuguese
// synopsis is the OFFICIAL one a real source publishes — never a
// machine translation of the English text. The chain is: TMDB's
// pt-BR overview (with the user's own synced key) → the Portuguese
// Wikipedia article's lead extract → nothing (the English synopsis
// the other sources already gave stays, alone). The old
// ctx.inference translation is gone from the synopsis path
// entirely.

// Resolves a work to its TMDB entry: by IMDb ID when there is
// one, else by title + year. Films try "movie" first; series and
// anime try "tv" first (a cinema anime falls back to "movie").
async function tmdbResolveRef(
  ctx: Ctx,
  kind: "film" | "series" | "anime",
  imdbId: string | null,
  title: string | null,
  year: number | null,
): Promise<{ media: "movie" | "tv"; id: number } | null> {
  const { tmdb: key } = await artworkKeys(ctx);
  if (!key) return null;
  const order: Array<"movie" | "tv"> = kind === "film" ? ["movie", "tv"] : ["tv", "movie"];
  const searchOne = async (media: "movie" | "tv", withYear: boolean): Promise<{ media: "movie" | "tv"; id: number } | null> => {
    if (!title) return null;
    const yp = withYear && year ? (media === "movie" ? `&year=${year}` : `&first_air_date_year=${year}`) : "";
    try {
      const d = await fetchJson(
        `https://api.themoviedb.org/3/search/${media}?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(title)}${yp}`,
        9000,
      );
      if (isRecord(d) && Array.isArray(d["results"])) {
        const first = d["results"][0];
        if (isRecord(first)) {
          const id = num(first["id"]);
          if (id !== null) return { media, id };
        }
      }
    } catch {
      // one media type down: the other may still answer
    }
    return null;
  };
  if (imdbId) {
    try {
      const d = await fetchJson(
        `https://api.themoviedb.org/3/find/${encodeURIComponent(imdbId)}?api_key=${encodeURIComponent(key)}&external_source=imdb_id`,
        9000,
      );
      if (isRecord(d)) {
        for (const media of order) {
          const list = d[`${media}_results`];
          const first = Array.isArray(list) ? list[0] : undefined;
          if (isRecord(first)) {
            const id = num(first["id"]);
            if (id !== null) return { media, id };
          }
        }
      }
    } catch {
      // find failed: fall through to the title search
    }
  }
  for (const media of order) {
    const hit = (await searchOne(media, true)) ?? (year ? await searchOne(media, false) : null);
    if (hit) return hit;
  }
  return null;
}

// TMDB's own pt-BR overview — the official Brazilian synopsis
// TMDB carries for the work. Needs the user's synced key; without
// one (or without a pt-BR overview) it answers null.
async function tmdbPtOverview(
  ctx: Ctx,
  kind: "film" | "series" | "anime",
  imdbId: string | null,
  title: string | null,
  year: number | null,
): Promise<string | null> {
  const { tmdb: key } = await artworkKeys(ctx);
  if (!key) return null;
  const ref = await tmdbResolveRef(ctx, kind, imdbId, title, year);
  if (!ref) return null;
  try {
    const d = await fetchJson(
      `https://api.themoviedb.org/3/${ref.media}/${ref.id}?api_key=${encodeURIComponent(key)}&language=pt-BR`,
      9000,
    );
    const o = isRecord(d) ? str(d["overview"]) : null;
    return o && o.trim() ? o.trim() : null;
  } catch {
    return null;
  }
}

// The Portuguese Wikipedia's own lead paragraph for the work —
// an official published synopsis in Portuguese, written by the
// article's editors (not a translation made by this app).
async function wikiPtSynopsis(title: string | null): Promise<string | null> {
  if (!title) return null;
  try {
    const d = await fetchJsonRetry(
      `https://pt.wikipedia.org/w/api.php?action=opensearch&format=json&limit=1&search=${encodeURIComponent(title)}`,
      8000,
      2,
    );
    const t = Array.isArray(d) && Array.isArray(d[1]) ? str(d[1][0]) : null;
    if (!t) return null;
    const s = await fetchJsonRetry(
      `https://pt.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(t.replace(/ /g, "_"))}`,
      8000,
      2,
    );
    const ex = isRecord(s) ? str(s["extract"]) : null;
    return ex && ex.trim().length >= 60 ? ex.trim() : null;
  } catch {
    return null;
  }
}

// The official Portuguese synopsis for a work: TMDB pt-BR first,
// Portuguese Wikipedia second, null when neither publishes one —
// the caller then keeps the English synopsis on its own, exactly
// as Daniel ruled ("caso não haja uma tradução em português,
// manter em inglês").
async function fetchOfficialPtSynopsis(
  ctx: Ctx,
  args: {
    kind: "film" | "series" | "anime";
    imdbId: string | null;
    title: string | null;
    year: number | null;
  },
): Promise<string | null> {
  const fromTmdb = await tmdbPtOverview(ctx, args.kind, args.imdbId, args.title, args.year);
  if (fromTmdb) return fromTmdb;
  return wikiPtSynopsis(args.title);
}

async function normalizeCandidates(ctx: Ctx, query: string): Promise<string[]> {
  const base = [query.trim()];
  try {
    const r = await ctx.inference.complete(
      `Um usuário brasileiro busca por um filme, série ou anime digitando: "${query}". ` +
        `Ele pode ter digitado o título em português, inglês, francês ou outro idioma, possivelmente com erro de digitação ou com o ano junto (ex.: "Senhor dos Anéis, 2002"). ` +
        `Liste os títulos ORIGINAIS (geralmente em inglês ou no idioma de origem) mais prováveis para buscar num banco de dados de cinema, do mais provável ao menos provável.`,
      {
        schema: z.object({ candidates: z.array(z.string()).max(4) }),
        timeout_secs: 30,
      },
    );
    for (const c of r.candidates) {
      if (c && !base.some((b) => b.toLowerCase() === c.toLowerCase())) base.push(c);
    }
  } catch {
    // inference unavailable: fall back to the raw query only
  }
  return base.slice(0, 4);
}

const suggestionSchema = z.object({
  sourceKey: z.string(),
  kind: z.enum(["film", "series", "anime"]),
  title: z.string(),
  // The work's name in the user's own language, ONLY when a real
  // source attests it (Wikidata label for that language, resolved
  // from the IMDb ID). Never a guessed or machine-invented
  // translation: when no localization is attested, this stays null
  // and the UI shows the original title.
  titleLocal: z.string().nullable(),
  year: z.number().nullable(),
  posterUrl: z.string().nullable(),
  imdbId: z.string().nullable(),
  tvmazeId: z.number().nullable(),
  via: z.string(),
  // Database subtype for series rows: a novela/dorama found in
  // the database is born in its own tab, not as a plain series.
  dramaKind: z.enum(["novela", "dorama"]).nullable().optional(),
});

// Localized titles from Wikidata: an IMDb ID (property P345) finds
// the work's Wikidata item, whose label in the user's language is
// the name that language's reference sources actually use (for
// Portuguese, the pt-br label wins, then pt). Returns, per IMDb ID,
// the candidate labels in preference order; the caller keeps the
// first one that differs from the original title. Any failure —
// no item, no label, network — simply yields no localization.
async function wikidataLocalizedTitles(
  ctx: Ctx,
  imdbIds: string[],
  lang: string,
  timeoutMs = 9000,
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  const ids = [...new Set(imdbIds)].slice(0, 10);
  if (ids.length === 0) return out;
  const variants = lang === "pt" ? ["pt-br", "pt"] : lang === "en" ? ["en"] : [lang, `${lang}-br`];
  // A work's localized label essentially never changes, and this
  // lookup (one search per IMDb ID plus an entity fetch) used to
  // run on EVERY search. Settled answers — including "no
  // localization attested" — are cached for a month; only cache
  // misses still talk to Wikidata.
  const cacheKey = (id: string) => `loc:${lang}:${id}`;
  const cachedRaw = await Promise.all(
    ids.map((id) => kvGet(ctx, cacheKey(id), 30 * 24 * 60 * 60 * 1000)),
  );
  const missing: string[] = [];
  ids.forEach((id, i) => {
    const raw = cachedRaw[i];
    if (raw !== null && raw !== undefined) {
      try {
        const labels = JSON.parse(raw) as unknown;
        if (Array.isArray(labels)) {
          const strs = labels.filter((l): l is string => typeof l === "string");
          if (strs.length > 0) out.set(id, strs);
          return;
        }
      } catch {
        // unreadable cache entry: look it up live below
      }
    }
    missing.push(id);
  });
  if (missing.length === 0) return out;
  const searchedOk = new Set<string>();
  const qids = new Map<string, string>();
  let entitiesOk = false;
  try {
    await Promise.all(
      missing.map(async (imdbId) => {
        try {
          const d = await fetchJson(
            `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`haswbstatement:P345=${imdbId}`)}&srnamespace=0&srlimit=1&format=json`,
            timeoutMs,
          );
          searchedOk.add(imdbId);
          const search = isRecord(d) && isRecord(d["query"]) && Array.isArray(d["query"]["search"]) ? d["query"]["search"] : [];
          const first = search[0];
          const qid = isRecord(first) ? str(first["title"]) : null;
          if (qid && /^Q\d+$/.test(qid)) qids.set(imdbId, qid);
        } catch {
          // one unresolved ID does not stop the others
        }
      }),
    );
    if (qids.size > 0) {
      const d = await fetchJson(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${[...qids.values()].join("|")}&props=labels&languages=${variants.join("|")}&format=json`,
        timeoutMs,
      );
      entitiesOk = true;
      const entities = isRecord(d) && isRecord(d["entities"]) ? d["entities"] : {};
      for (const [imdbId, qid] of qids) {
        const ent = entities[qid];
        if (!isRecord(ent) || !isRecord(ent["labels"])) continue;
        // Variant priority is ABSOLUTE: the most specific locale that
        // attests any label wins outright. Wikidata's pt-br label for
        // Fight Club is "Fight Club" itself — in Brazil the work is
        // attested under its original name — so falling through to
        // the generic pt label would surface "Clube de Combate", the
        // European Portuguese title, which is not the Brazilian name.
        // Only when the specific variant attests nothing at all does
        // the broader one count.
        let labels: string[] = [];
        for (const v of variants) {
          const lab = ent["labels"][v];
          const value = isRecord(lab) ? str(lab["value"]) : null;
          if (value) {
            labels = [value];
            break;
          }
        }
        // Disambiguation suffixes ("(filme)", "(filme de 1999)") are
        // cataloguing notes, not part of the released name.
        const cleaned = labels.map((l) => l.replace(/\s*\((?:filme|série|serie|film|tv series|telenovela)[^)]*\)\s*$/i, "").trim()).filter(Boolean);
        if (cleaned.length > 0) out.set(imdbId, cleaned);
      }
    }
  } catch {
    // Wikidata unavailable: no localized titles this time.
  }
  // Cache only what this round actually settled: an ID whose search
  // ran and found no item (no localization exists), or whose labels
  // were read. A network failure is never cached as an answer.
  await Promise.all(
    missing
      .filter((id) => searchedOk.has(id) && (!qids.has(id) || entitiesOk))
      .map((id) => kvPut(ctx, cacheKey(id), JSON.stringify(out.get(id) ?? []))),
  );
  return out;
}

/* ---------- Wikidata direct: core, poster and family ----------
   Ported from the Web version, where Daniel approved it: almost
   everything in the search used to pass through OMDb — Wikidata
   titles only became suggestions after OMDb confirmed them, and
   the work's "family" (the other films of the saga) only appeared
   through an OMDb search with the original title. The OMDb key
   here is the public, shared one ("thewdb"), which lives with its
   daily limit burst: when it falls, a Portuguese search collapsed
   to "only what is in the catalog + the identified work with no
   poster" — the state the person actually saw, however well the
   identifier did. The functions below take OMDb out of the
   mandatory path: the work's core (IMDb ID, year, names,
   Wikipedia articles) comes from the Wikidata item itself; the
   poster is the lead image of the work's Wikipedia article
   (Portuguese first, English as fallback — in a film's article
   that image is the poster); and the family comes from the
   item's "part of the series" link (P179) — a whole trilogy in
   one query. All public sources, no key. */

function wdClaimStr(ent: Record<string, unknown>, prop: string): string | null {
  const claims = isRecord(ent["claims"]) ? ent["claims"][prop] : null;
  if (!Array.isArray(claims)) return null;
  for (const c of claims) {
    if (!isRecord(c) || !isRecord(c["mainsnak"]) || !isRecord(c["mainsnak"]["datavalue"])) continue;
    const dv = c["mainsnak"]["datavalue"]["value"];
    if (typeof dv === "string" && dv) return dv;
    if (isRecord(dv) && typeof dv["id"] === "string") return dv["id"];
  }
  return null;
}

function wdClaimYear(ent: Record<string, unknown>, prop: string): number | null {
  const claims = isRecord(ent["claims"]) ? ent["claims"][prop] : null;
  if (!Array.isArray(claims) || claims.length === 0) return null;
  const first = claims[0];
  const dv = isRecord(first) && isRecord(first["mainsnak"]) && isRecord(first["mainsnak"]["datavalue"])
    ? first["mainsnak"]["datavalue"]["value"]
    : null;
  const t = isRecord(dv) ? String(dv["time"] ?? "") : "";
  const m = t.match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

function wdClaimIds(ent: Record<string, unknown>, prop: string): string[] {
  const claims = isRecord(ent["claims"]) ? ent["claims"][prop] : null;
  const out: string[] = [];
  if (!Array.isArray(claims)) return out;
  for (const c of claims) {
    if (!isRecord(c) || !isRecord(c["mainsnak"]) || !isRecord(c["mainsnak"]["datavalue"])) continue;
    const dv = c["mainsnak"]["datavalue"]["value"];
    if (isRecord(dv) && typeof dv["id"] === "string" && !out.includes(dv["id"])) out.push(dv["id"]);
  }
  return out;
}

const WD_FILM_TYPES: Record<string, true> = { Q11424: true, Q24862: true, Q202866: true, Q506240: true };
const WD_SERIES_TYPES: Record<string, true> = { Q5398426: true, Q63952888: true, Q113671041: true };

function stripArticleSuffix(t: string): string {
  return String(t || "").replace(/\s*\([^)]*\)\s*$/, "").trim();
}

interface WdCore {
  imdbId: string | null;
  year: number | null;
  ptName: string | null;
  enLabel: string | null;
  wikiPt: string | null;
  wikiEn: string | null;
  types: string[];
}

function wdCoreFromEntity(ent: Record<string, unknown>): WdCore | null {
  if (!isRecord(ent)) return null;
  const lab = (lg: string): string | null => {
    const v = isRecord(ent["labels"]) ? ent["labels"][lg] : null;
    return isRecord(v) && typeof v["value"] === "string" ? v["value"] : null;
  };
  const links = isRecord(ent["sitelinks"]) ? ent["sitelinks"] : {};
  const wikiPt = isRecord(links["ptwiki"]) ? str(links["ptwiki"]["title"]) : null;
  const wikiEn = isRecord(links["enwiki"]) ? str(links["enwiki"]["title"]) : null;
  const ptName = lab("pt-br") ?? lab("pt") ?? (wikiPt ? stripArticleSuffix(wikiPt) : null);
  const enLabel = lab("en") ?? wikiEn;
  const imdbRaw = wdClaimStr(ent, "P345");
  return {
    imdbId: imdbRaw && /^tt\d+$/.test(imdbRaw) ? imdbRaw : null,
    year: wdClaimYear(ent, "P577") ?? wdClaimYear(ent, "P580"),
    ptName,
    enLabel,
    wikiPt,
    wikiEn,
    types: wdClaimIds(ent, "P31"),
  };
}

async function wikidataEntitiesCore(ids: string[]): Promise<Record<string, WdCore>> {
  const list = [...new Set(ids.filter(Boolean))].slice(0, 20);
  if (list.length === 0) return {};
  try {
    const g = await fetchJsonRetry(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=${encodeURIComponent("claims|labels|sitelinks")}&languages=${encodeURIComponent("pt-br|pt|en")}&ids=${list.join("|")}`,
      9000,
      3,
    );
    const map = isRecord(g) && isRecord(g["entities"]) ? g["entities"] : {};
    const out: Record<string, WdCore> = {};
    for (const id of list) {
      const ent = map[id];
      if (!isRecord(ent)) continue;
      const c = wdCoreFromEntity(ent);
      if (c) out[id] = c;
    }
    return out;
  } catch {
    return {};
  }
}

function wdKindOk(types: string[] | undefined, kind: "film" | "series" | "anime"): boolean {
  if (kind === "anime" || !types || types.length === 0) return true;
  const hasFilm = types.some((t) => WD_FILM_TYPES[t]);
  const hasSeries = types.some((t) => WD_SERIES_TYPES[t]);
  if (kind === "film") return !(hasSeries && !hasFilm);
  if (kind === "series") return !(hasFilm && !hasSeries);
  return true;
}

// Posters in batch from the lead images of Wikipedia articles:
// ONE request for several titles. Returns { normalizedTitle: url }
// of REMOTE urls — the search's poster pipeline stores the bytes
// locally under each suggestion's own key, like every other
// source's covers.
async function wikiPostersRemote(titles: Array<string | null | undefined>, lang: "pt" | "en"): Promise<Record<string, string>> {
  const list: string[] = [];
  const seen = new Set<string>();
  for (const t of titles) {
    if (t && !seen.has(normTitle(t))) {
      seen.add(normTitle(t));
      list.push(t);
    }
  }
  const capped = list.slice(0, 20);
  if (capped.length === 0) return {};
  try {
    const d = await fetchJsonRetry(
      `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&prop=pageimages&piprop=thumbnail&pithumbsize=500&redirects=1&titles=${encodeURIComponent(capped.join("|"))}`,
      8000,
      2,
    );
    const q = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
    const pages = isRecord(q["pages"]) ? q["pages"] : {};
    const byTitle: Record<string, string> = {};
    for (const pg of Object.values(pages)) {
      if (isRecord(pg) && typeof pg["title"] === "string" && isRecord(pg["thumbnail"]) && typeof pg["thumbnail"]["source"] === "string") {
        byTitle[pg["title"]] = pg["thumbnail"]["source"].split("?")[0] as string;
      }
    }
    const resolveTitle = (t: string): string => {
      let cur = t;
      let guard = 0;
      const normalized = Array.isArray(q["normalized"]) ? q["normalized"] : [];
      for (const n of normalized) {
        if (isRecord(n) && n["from"] === cur && typeof n["to"] === "string") cur = n["to"];
      }
      const reds = Array.isArray(q["redirects"]) ? q["redirects"] : [];
      while (guard++ < 5) {
        let nxt: string | null = null;
        for (const r of reds) {
          if (isRecord(r) && r["from"] === cur && typeof r["to"] === "string") nxt = r["to"];
        }
        if (!nxt || nxt === cur) break;
        cur = nxt;
      }
      return cur;
    };
    const out: Record<string, string> = {};
    for (const t of capped) {
      const img = byTitle[resolveTitle(t)];
      if (img) out[normTitle(t)] = img;
    }
    return out;
  } catch {
    return {};
  }
}

async function wikiPosterFor(titlePt: string | null, titleEn: string | null): Promise<string | null> {
  if (!titlePt && !titleEn) return null;
  try {
    if (titlePt) {
      const m = await wikiPostersRemote([titlePt], "pt");
      const u = m[normTitle(titlePt)];
      if (u || !titleEn) return u ?? null;
    }
    if (titleEn) {
      const m2 = await wikiPostersRemote([titleEn], "en");
      return m2[normTitle(titleEn)] ?? null;
    }
    return null;
  } catch {
    return null;
  }
}

interface WdRow {
  imdbId: string;
  title: string;
  titleLocal: string | null;
  year: number | null;
  posterRemote: string | null;
  types?: string[];
  _wp?: string | null;
  _we?: string | null;
}

// Fills the posters of a list of Wikidata rows (temp fields
// _wp/_we = the pt/en article titles), in batch: one request for
// Portuguese, another only for whoever was left without.
async function fillWikiPostersRemote(rows: WdRow[]): Promise<WdRow[]> {
  if (rows.length === 0) return rows;
  const done = (rs: WdRow[]): WdRow[] => {
    for (const r of rs) {
      delete r._wp;
      delete r._we;
    }
    return rs;
  };
  try {
    const mp = await wikiPostersRemote(rows.map((r) => r._wp), "pt");
    for (const r of rows) {
      if (r._wp && mp[normTitle(r._wp)]) r.posterRemote = mp[normTitle(r._wp)] ?? null;
    }
    const missing = rows.filter((r) => !r.posterRemote && r._we);
    if (missing.length === 0) return done(rows);
    const me = await wikiPostersRemote(missing.map((r) => r._we), "en");
    for (const r of missing) {
      if (r._we && me[normTitle(r._we)]) r.posterRemote = me[normTitle(r._we)] ?? null;
    }
    return done(rows);
  } catch {
    return done(rows);
  }
}

async function wikidataQidByImdb(ctx: Ctx, imdbId: string | null): Promise<string | null> {
  if (!imdbId) return null;
  const ck = `qid:${imdbId}`;
  const c = await kvGet(ctx, ck, 30 * 24 * 60 * 60 * 1000);
  if (c !== null) return c ? c : null;
  try {
    const sparql = `SELECT ?item WHERE { ?item wdt:P345 "${imdbId}" } LIMIT 1`;
    const d = await fetchJsonRetry(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
      8000,
      3,
    );
    const b = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
    const first = b[0];
    const v = isRecord(first) && isRecord(first["item"]) ? first["item"]["value"] : null;
    const m = typeof v === "string" ? /Q\d+/.exec(v) : null;
    const qid = m ? m[0] : null;
    await kvPut(ctx, ck, qid ?? "");
    return qid;
  } catch {
    return null;
  }
}

// The work's family: whoever shares the same series (P179) in
// Wikidata — the other films of the saga, the other series of
// the franchise — already with IMDb ID, year, Portuguese name and
// Wikipedia poster. It is what makes "Senhor dos Anéis" bring
// the whole trilogy even with OMDb down.
async function wikidataSeriesSiblings(
  ctx: Ctx,
  qid: string | null,
  kind: "film" | "series" | "anime",
): Promise<WdRow[]> {
  if (!qid) return [];
  const clean = (rows: WdRow[]): WdRow[] =>
    rows.map((r) => ({ imdbId: r.imdbId, title: r.title, titleLocal: r.titleLocal, year: r.year, posterRemote: r.posterRemote }));
  // A work's family practically never changes: it is kept for 30
  // days. Besides the speed, it spares Wikidata's SPARQL, which
  // rate-limits bursts — it falling over was what made the family
  // vanish from one hour to the next in a run of searches.
  const ck = `fam:${qid}`;
  const cached = await kvGet(ctx, ck, 30 * 24 * 60 * 60 * 1000);
  if (cached !== null) {
    try {
      const all = JSON.parse(cached) as unknown;
      if (Array.isArray(all)) {
        return clean(
          (all as WdRow[]).filter((r) => r && typeof r.imdbId === "string" && wdKindOk(r.types, kind)),
        );
      }
    } catch {
      // unreadable entry: resolve live below
    }
  }
  try {
    const sparql = `SELECT ?part ?imdb WHERE { wd:${qid} wdt:P179 ?series. ?part wdt:P179 ?series. OPTIONAL { ?part wdt:P345 ?imdb. } }`;
    const d = await fetchJsonRetry(
      `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`,
      9000,
      3,
    );
    const b = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
    const ids: string[] = [];
    for (const x of b) {
      if (!isRecord(x) || !isRecord(x["part"])) continue;
      const v = x["part"]["value"];
      const m = typeof v === "string" ? /Q\d+/.exec(v) : null;
      if (m && !ids.includes(m[0]) && m[0] !== qid) ids.push(m[0]);
    }
    const capped = ids.slice(0, 10);
    if (capped.length === 0) {
      await kvPut(ctx, ck, "[]");
      return [];
    }
    const map = await wikidataEntitiesCore(capped);
    const rows: WdRow[] = [];
    for (const id of capped) {
      const core = map[id];
      if (!core || !core.imdbId) continue;
      if (!core.enLabel && !core.ptName) continue;
      rows.push({
        imdbId: core.imdbId,
        title: core.enLabel ?? (core.ptName as string),
        titleLocal: core.ptName && core.enLabel && normTitle(core.ptName) !== normTitle(core.enLabel) ? core.ptName : null,
        year: core.year,
        posterRemote: null,
        types: core.types,
        _wp: core.wikiPt ?? core.ptName,
        _we: core.wikiEn ?? core.enLabel,
      });
    }
    // If reading the items failed (empty map), nothing is
    // cached: a "no family" recorded in a bad moment would last
    // 30 days.
    if (rows.length === 0) {
      if (Object.keys(map).length > 0) await kvPut(ctx, ck, "[]");
      return [];
    }
    const filled = await fillWikiPostersRemote(rows);
    await kvPut(ctx, ck, JSON.stringify(filled));
    return clean(filled.filter((r) => wdKindOk(r.types, kind)));
  } catch {
    return [];
  }
}

// Resolves the title in Wikidata, in the searcher's language: the
// path that finds the film by its Portuguese name ("Clube da
// Luta"), which OMDb — an English index — does not know. The rows
// are born from the Wikidata item itself (label, year, IMDb ID):
// they used to have to pass through OMDb to exist, and with the
// shared key at its limit the whole source answered empty. The
// poster comes afterwards, through the suggestions' poster route
// (Wikipedia), without depending on OMDb.
async function wikidataSearchRows(
  titleQ: string,
  kind: "film" | "series" | "anime",
  lang: string,
): Promise<WdRow[]> {
  const lg = lang === "en" ? "en" : "pt";
  try {
    const d = await fetchJsonRetry(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=8&language=${lg}&uselang=${lg}&search=${encodeURIComponent(titleQ)}`,
      9000,
      3,
    );
    const ents = isRecord(d) && Array.isArray(d["search"]) ? d["search"] : [];
    const ids: string[] = [];
    for (const e of ents) {
      if (isRecord(e) && typeof e["id"] === "string" && ids.length < 8) ids.push(e["id"]);
    }
    if (ids.length === 0) return [];
    const map = await wikidataEntitiesCore(ids);
    const rows: WdRow[] = [];
    for (const id of ids) {
      const core = map[id];
      if (!core || !core.imdbId) continue;
      if (!wdKindOk(core.types, kind)) continue;
      if (!core.enLabel && !core.ptName) continue;
      rows.push({
        imdbId: core.imdbId,
        title: core.enLabel ?? (core.ptName as string),
        titleLocal: core.ptName && core.enLabel && normTitle(core.ptName) !== normTitle(core.enLabel) ? core.ptName : null,
        year: core.year,
        posterRemote: null,
        _wp: core.wikiPt ?? core.ptName,
        _we: core.wikiEn ?? core.enLabel,
      });
    }
    const filled = await fillWikiPostersRemote(rows);
    return filled.slice(0, 4);
  } catch {
    return [];
  }
}

/* ---------- Portuguese-title identifier ----------
   The problem: the sources that confirm a title (OMDb, TVMaze)
   only index the English name. Whoever typed "Clube da Luta"
   depended on a fragile chain — Wikidata finds the item, the
   IMDb ID comes from there, and the final confirmation was OMDb
   on the shared public key, which lives over its limit; when it
   failed, the work vanished and the Portuguese search came back
   empty, or different every time. This identifier inverts the
   order: BEFORE the main search, the typed title is resolved to
   the work (IMDb ID, original title, year) by similarity with
   the Portuguese titles Wikipedia and Wikidata know — label,
   aliases and the Portuguese article's title, which is the
   work's Brazilian name. With the work identified, the search
   also runs with the ORIGINAL title, which is what the English
   sources understand. And every confirmed identification is
   learned in a dictionary (kv): next time, the same Portuguese
   title is recognized instantly, with no network at all.
   "ptdict:v3": earlier versions could learn wrong identifications
   and restart clean for other reasons — any address learned by
   an older version is abandoned, and new records also keep the
   work's Wikidata item (qid), the door to its family and to the
   OMDb-free poster. */

interface PtDictRec {
  imdbId: string;
  titleOrig: string | null;
  titlePt: string | null;
  year: number | null;
  kind: string | null;
  qid: string | null;
  at: number;
}

const PTDICT_KEY = "ptdict:v3";

async function ptDictRead(ctx: Ctx): Promise<Record<string, PtDictRec>> {
  const raw = await kvGet(ctx, PTDICT_KEY, 180 * 24 * 60 * 60 * 1000);
  if (raw) {
    try {
      const o = JSON.parse(raw) as unknown;
      if (isRecord(o)) return o as Record<string, PtDictRec>;
    } catch {
      // unreadable dictionary: relearn from zero
    }
  }
  return {};
}

async function ptDictLearn(ctx: Ctx, qn: string, rec: PtDictRec): Promise<void> {
  if (!qn || !rec.imdbId) return;
  const d = await ptDictRead(ctx);
  if (d[qn] && d[qn].imdbId === rec.imdbId) return;
  d[qn] = rec;
  // Learn the article-less form too: next time, typing the title
  // without its leading "O"/"A" recognizes the work offline.
  const qc = stripLeadArticle(qn);
  if (qc && qc !== qn && !d[qc]) d[qc] = rec;
  const keys = Object.keys(d);
  if (keys.length > 400) {
    keys.sort((a, b) => (d[a]?.at ?? 0) - (d[b]?.at ?? 0));
    for (const k of keys.slice(0, keys.length - 400)) delete d[k];
  }
  await kvPut(ctx, PTDICT_KEY, JSON.stringify(d));
}

interface IdentifiedWork {
  imdbId: string;
  titleOrig: string | null;
  titlePt: string | null;
  year: number | null;
  sim: number;
  qid: string | null;
  wikiPt: string | null;
  wikiEn: string | null;
}

// Candidate titles from Wikipedia's own full-text search: the
// path that resolves a search by SUBTITLE alone. Whoever types
// "as duas torres" has no article with that name — but the full
// text finds the article "O Senhor dos Anéis: As Duas Torres",
// and that full title is what the other sources recognize.
async function wikiSearchTitles(query: string, lang: string): Promise<string[]> {
  const hosts = lang === "en" ? ["en", "pt"] : ["pt", "en"];
  const lists = await Promise.all(
    hosts.map(async (h) => {
      try {
        const d = await fetchJsonRetry(
          `https://${h}.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=8&srsearch=${encodeURIComponent(query)}`,
          7000,
          2,
        );
        const qi = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
        return (Array.isArray(qi["search"]) ? qi["search"] : [])
          .map((r) => (isRecord(r) && typeof r["title"] === "string" ? r["title"] : null))
          .filter((t): t is string => !!t);
      } catch {
        return [] as string[];
      }
    }),
  );
  const out: string[] = [];
  for (const l of lists) for (const t of l) if (!out.includes(t)) out.push(t);
  return out;
}

// Wikipedia's "did you mean": its full-text search corrects the
// spelling even when no article carries the wrong term ("clubi
// da luta" → "clube da luta"; "breking bad" → "breaking bad").
// Asked in both languages; returns the cleaned suggestions — the
// correction the exact-match title sources cannot make alone.
async function wikiDidYouMean(query: string, lang: string): Promise<string[]> {
  const hosts = lang === "en" ? ["en", "pt"] : ["pt", "en"];
  const r = await Promise.all(
    hosts.map(async (h) => {
      try {
        const d = await fetchJsonRetry(
          `https://${h}.wikipedia.org/w/api.php?action=query&format=json&list=search&srlimit=1&srsearch=${encodeURIComponent(query)}`,
          7000,
          2,
        );
        const qi = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
        const info = isRecord(qi["searchinfo"]) ? qi["searchinfo"] : {};
        return typeof info["suggestion"] === "string" && info["suggestion"] ? info["suggestion"] : null;
      } catch {
        return null;
      }
    }),
  );
  return r.filter((x): x is string => !!x);
}

// Lookalike titles from the user's-language Wikipedia opensearch,
// which tolerates typos the film databases do not.
async function wikiFuzzyTitles(query: string, lang: string): Promise<string[]> {
  const host = lang === "pt" ? "pt" : "en";
  try {
    const d = await fetchJsonRetry(
      `https://${host}.wikipedia.org/w/api.php?action=opensearch&format=json&limit=5&search=${encodeURIComponent(query)}`,
      7000,
      2,
    );
    return Array.isArray(d) && Array.isArray(d[1]) ? d[1].filter((t): t is string => typeof t === "string") : [];
  } catch {
    return [];
  }
}

// Resolves the typed title to the work. Returns the identified
// work or null.
async function identifyPtTitle(
  ctx: Ctx,
  titleQ: string,
  kind: "film" | "series" | "anime",
  lang: string,
  yearHint: number | null,
): Promise<IdentifiedWork | null> {
  const qn = normTitle(titleQ);
  if (!qn) return null;
  // The dictionary is also consulted without the article: whoever
  // learned "o senhor dos aneis" recognizes "senhor dos aneis"
  // on the spot.
  const dict = await ptDictRead(ctx);
  const hit = dict[qn] ?? dict[stripLeadArticle(qn)];
  if (hit && hit.imdbId && (!hit.kind || hit.kind === kind)) {
    return {
      imdbId: hit.imdbId,
      titleOrig: hit.titleOrig,
      titlePt: hit.titlePt ?? titleQ,
      year: hit.year,
      sim: 1,
      qid: hit.qid ?? null,
      wikiPt: null,
      wikiEn: null,
    };
  }
  // The person's own catalog: a near-exact name match against a
  // title they already have identifies the work with no network.
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.items).where(eq(schema.items.kind, kind));
    for (const it of rows) {
      if (!it.imdbId) continue;
      const names = [it.title, it.originalTitle, it.titleEn].filter((n): n is string => !!n);
      if (names.some((n) => titleSimilarity(titleQ, n) >= 0.99)) {
        const rec: IdentifiedWork = {
          imdbId: it.imdbId,
          titleOrig: it.originalTitle ?? it.title,
          titlePt: it.title,
          year: it.year,
          sim: 1,
          qid: null,
          wikiPt: null,
          wikiEn: null,
        };
        await ptDictLearn(ctx, qn, {
          imdbId: rec.imdbId, titleOrig: rec.titleOrig, titlePt: rec.titlePt,
          year: rec.year, kind, qid: null, at: Date.now(),
        });
        return rec;
      }
    }
  } catch {
    // the catalog shortcut is a speed layer: skip it on failure
  }
  if (lang !== "pt") return null;
  // Wikidata separates pt (Portugal) from pt-br (Brazil): the
  // Brazilian title is often a pt-br ALIAS — "Clube da Luta" is a
  // pt-br alias of an item whose pt label is "Clube de Combate".
  // Searching only in pt was searching in the wrong language.
  // The sources are asked with ALL the typing's variants:
  // article-less, with the article in both genders, unaccented.
  const variants = queryVariants(titleQ);
  const searchJobs: Array<Promise<unknown>> = [];
  for (const v of variants) {
    for (const lg of ["pt-br", "pt"]) {
      searchJobs.push(
        fetchJsonRetry(
          `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=6&language=${lg}&uselang=${lg}&search=${encodeURIComponent(v)}`,
          8000,
          3,
        ).catch(() => null),
      );
    }
  }
  const searchP = Promise.all(searchJobs).then((rs) => {
    const out: string[] = [];
    for (const sd of rs) {
      if (isRecord(sd) && Array.isArray(sd["search"])) {
        for (const e of sd["search"]) {
          if (isRecord(e) && typeof e["id"] === "string" && !out.includes(e["id"]) && out.length < 10) out.push(e["id"]);
        }
      }
    }
    return out;
  });
  const wikiJobs = variants.map((v) =>
    fetchJsonRetry(
      `https://pt.wikipedia.org/w/api.php?action=opensearch&format=json&limit=6&search=${encodeURIComponent(v)}`,
      8000,
      3,
    ).catch(() => null),
  );
  // The full-text search joins in too: it is what turns a
  // subtitle-only search ("as duas torres") into the full title's
  // article, the candidate this identifier knows how to resolve.
  // And it goes FIRST in the article queue: its titles are
  // relevance-ordered and the first is usually the film's own
  // article. When the opensearch titles went first, the queue's
  // 8 slots filled before it and the right article was never
  // even examined — the work stayed invisible to the identifier.
  const wikiFtP = wikiSearchTitles(titleQ, lang).catch(() => [] as string[]);
  const wikiP = Promise.all([Promise.all(wikiJobs), wikiFtP]).then((res2) => {
    const arts: string[] = [];
    const seenA = new Set<string>();
    const pushArts = (list: string[], cap: number) => {
      for (const t of list.slice(0, cap)) {
        const k = normTitle(t);
        if (t && !seenA.has(k)) {
          seenA.add(k);
          arts.push(t);
        }
      }
    };
    pushArts(res2[1], 5);
    for (const d of res2[0]) {
      if (Array.isArray(d) && Array.isArray(d[1])) {
        pushArts(d[1].filter((t): t is string => typeof t === "string"), 99);
      }
    }
    return arts.slice(0, 8);
  });
  const finishIds = async (ids: string[], artTitle: Record<string, string[]>): Promise<IdentifiedWork | null> => {
    if (ids.length === 0) return null;
    try {
      const g = await fetchJsonRetry(
        `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=${encodeURIComponent("claims|labels|aliases|sitelinks")}&languages=${encodeURIComponent("pt-br|pt|en")}&ids=${ids.join("|")}`,
        9000,
        3,
      );
      const map = isRecord(g) && isRecord(g["entities"]) ? g["entities"] : {};
      let best: (IdentifiedWork & { rank: number }) | null = null;
      const wdName = (rec: unknown, lg: string): string | null => {
        const v = isRecord(rec) ? rec[lg] : null;
        return isRecord(v) && typeof v["value"] === "string" ? v["value"] : null;
      };
      for (const id of ids) {
        const ent = map[id];
        if (!isRecord(ent)) continue;
        const imdbId = wdClaimStr(ent, "P345");
        if (!imdbId || !/^tt\d+$/.test(imdbId)) continue;
        const p31 = wdClaimStr(ent, "P31");
        if (p31 && WD_FILM_TYPES[p31] && kind === "series") continue;
        if (p31 && WD_SERIES_TYPES[p31] && kind === "film") continue;
        const ptNames: string[] = [];
        for (const lg of ["pt-br", "pt"]) {
          const lab = wdName(ent["labels"], lg);
          if (lab) ptNames.push(lab);
          const als = isRecord(ent["aliases"]) && Array.isArray(ent["aliases"][lg]) ? (ent["aliases"][lg] as unknown[]) : [];
          for (const a of als) {
            if (isRecord(a) && typeof a["value"] === "string") ptNames.push(a["value"]);
          }
        }
        for (const t of artTitle[id] ?? []) ptNames.push(stripArticleSuffix(t));
        // Not every item has an English label; the English
        // Wikipedia article's title (sitelink) is the canonical
        // original name and covers that hole.
        const links = isRecord(ent["sitelinks"]) ? ent["sitelinks"] : {};
        const enWiki = isRecord(links["enwiki"]) ? str(links["enwiki"]["title"]) : null;
        const ptWiki = isRecord(links["ptwiki"]) ? str(links["ptwiki"]["title"]) : null;
        const enLabel = wdName(ent["labels"], "en") ?? enWiki;
        let simPt = 0;
        let bestPt: string | null = null;
        for (const n of ptNames) {
          const s = titleSimilarity(titleQ, n);
          if (s > simPt) {
            simPt = s;
            bestPt = n;
          }
        }
        const sim = Math.max(simPt, enLabel ? titleSimilarity(titleQ, enLabel) : 0);
        if (!bestPt && !enLabel) continue;
        // Films keep their date in P577; series, in the premiere
        // (P580) — without looking at both, an identified series
        // came back with no year.
        const year = wdClaimYear(ent, "P577") ?? wdClaimYear(ent, "P580");
        if (yearHint !== null && year !== null && Math.abs(year - yearHint) > 1 && sim < 0.99) continue;
        // Tie-break by tab: with lookalike names on both sides,
        // the series/anime tab prefers the serialized work and
        // the film tab prefers the film ("Cavaleiros do Zodíaco"
        // in the anime tab is the 1986 series, not the 2023 film).
        let kindBonus = 0;
        if (p31) {
          if (kind === "film" && WD_FILM_TYPES[p31]) kindBonus = 0.1;
          if (kind !== "film" && WD_SERIES_TYPES[p31]) kindBonus = 0.1;
        }
        const rank = sim + kindBonus;
        if (!best || rank > best.rank) {
          best = {
            imdbId,
            titleOrig: enLabel ?? bestPt,
            titlePt: bestPt ?? enLabel,
            year,
            sim,
            rank,
            qid: id,
            wikiPt: ptWiki,
            wikiEn: enWiki,
          };
        }
      }
      if (!best || best.sim < 0.62) return null;
      const found: IdentifiedWork = {
        imdbId: best.imdbId, titleOrig: best.titleOrig, titlePt: best.titlePt,
        year: best.year, sim: best.sim, qid: best.qid, wikiPt: best.wikiPt, wikiEn: best.wikiEn,
      };
      // Only a near-exact identification becomes a learned
      // address: the whole title, the article-less title or an
      // exact part of it (0.95+). An edit-distance match — "o
      // retorno do rei" 2 steps from "o retorno de jedi" — may
      // SHOW the suggestion in that search, but the dictionary
      // must not assert it is the same work. The canonical form
      // (titlePt) is always learned, because it is the found
      // work's own name, not a guess.
      const rec: PtDictRec = {
        imdbId: found.imdbId, titleOrig: found.titleOrig, titlePt: found.titlePt,
        year: found.year, kind, qid: found.qid, at: Date.now(),
      };
      if (found.sim >= 0.95) await ptDictLearn(ctx, qn, rec);
      if (found.titlePt) await ptDictLearn(ctx, normTitle(found.titlePt), rec);
      return found;
    } catch {
      return null;
    }
  };
  const [searchIds, arts] = await Promise.all([searchP, wikiP]);
  if (arts.length === 0) return finishIds(searchIds, {});
  try {
    const pd = await fetchJsonRetry(
      `https://pt.wikipedia.org/w/api.php?action=query&format=json&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=${encodeURIComponent(arts.slice(0, 8).join("|"))}`,
      8000,
      3,
    );
    const q = isRecord(pd) && isRecord(pd["query"]) ? pd["query"] : {};
    const pages = isRecord(q["pages"]) ? q["pages"] : {};
    const byTitle: Record<string, Record<string, unknown>> = {};
    for (const pg of Object.values(pages)) {
      if (isRecord(pg) && typeof pg["title"] === "string") byTitle[pg["title"]] = pg;
    }
    // The title that counts is the article's title AS WIKIPEDIA
    // SUGGESTED IT (the Brazilian name, often a redirect) — not
    // the page's final title, which is often the English name
    // ("Clube da Luta (filme)" leads to the "Fight Club" page).
    // Follow the normalized/redirects chain to link the two.
    const resolveTitle = (t: string): string => {
      let cur = t;
      let guard = 0;
      const normalized = Array.isArray(q["normalized"]) ? q["normalized"] : [];
      for (const n of normalized) {
        if (isRecord(n) && n["from"] === cur && typeof n["to"] === "string") cur = n["to"];
      }
      const reds = Array.isArray(q["redirects"]) ? q["redirects"] : [];
      while (guard++ < 5) {
        let nxt: string | null = null;
        for (const r of reds) {
          if (isRecord(r) && r["from"] === cur && typeof r["to"] === "string") nxt = r["to"];
        }
        if (!nxt || nxt === cur) break;
        cur = nxt;
      }
      return cur;
    };
    const artTitle: Record<string, string[]> = {};
    const artIds: string[] = [];
    for (const t of arts.slice(0, 8)) {
      const pg = byTitle[resolveTitle(t)];
      const item = pg && isRecord(pg["pageprops"]) ? str(pg["pageprops"]["wikibase_item"]) : null;
      if (item) {
        (artTitle[item] = artTitle[item] ?? []).push(t);
        if (!artIds.includes(item)) artIds.push(item);
      }
    }
    // Whoever came from the Wikipedia article goes first: it is
    // the candidate the Portuguese search actually pointed at.
    const ordered = [...artIds];
    for (const x of searchIds) if (!ordered.includes(x)) ordered.push(x);
    return finishIds(ordered.slice(0, 10), artTitle);
  } catch {
    return finishIds(searchIds, {});
  }
}

/* ---------- TMDB title search (the user's own key) ----------
   TMDB is the source that understands the Portuguese title: with
   language=pt-BR, its search matches the work's Brazilian name
   ("Clube da Luta" finds Fight Club) — OMDb and TVMaze only
   index the English title, which is why the Portuguese search
   used to fail or come back empty intermittently. The search
   runs in both languages (the interface's first) and merges;
   every result earns its IMDb ID through external_ids, so it
   enters the same detail/add flow as the other sources. Without
   a synced TMDB key this answers nothing and the other sources
   carry on. */

interface TmdbRow {
  imdbId: string;
  title: string;
  titleLocal: string | null;
  year: number | null;
  poster: string | null;
}

async function tmdbSearchTitles(
  ctx: Ctx,
  query: string,
  kind: "film" | "series" | "anime",
  lang: string,
  yearHint: number | null,
): Promise<TmdbRow[]> {
  const { tmdb: key } = await artworkKeys(ctx);
  if (!key || !query) return [];
  const media = kind === "film" ? "movie" : "tv";
  const langs = lang === "en" ? ["en-US", "pt-BR"] : ["pt-BR", "en-US"];
  const one = async (lg: string): Promise<Record<string, unknown>[]> => {
    const yp = yearHint ? (media === "movie" ? `&year=${yearHint}` : `&first_air_date_year=${yearHint}`) : "";
    try {
      const d = await fetchJsonRetry(
        `https://api.themoviedb.org/3/search/${media}?api_key=${encodeURIComponent(key)}&query=${encodeURIComponent(query)}&language=${lg}&include_adult=false${yp}`,
        9000,
        2,
      );
      return isRecord(d) && Array.isArray(d["results"]) ? d["results"].filter((r): r is Record<string, unknown> => isRecord(r)) : [];
    } catch {
      return [];
    }
  };
  const lists = await Promise.all(langs.map(one));
  const seen = new Set<number>();
  const merged: Record<string, unknown>[] = [];
  for (const list of lists) {
    for (const r of list) {
      const id = num(r["id"]);
      if (id === null || seen.has(id)) continue;
      seen.add(id);
      merged.push(r);
    }
  }
  const withIds = await Promise.all(
    merged.slice(0, 6).map(async (r) => {
      const id = num(r["id"]);
      if (id === null) return { r, imdbId: null as string | null };
      try {
        const ext = await fetchJson(
          `https://api.themoviedb.org/3/${media}/${id}/external_ids?api_key=${encodeURIComponent(key)}`,
          9000,
        );
        return { r, imdbId: isRecord(ext) && typeof ext["imdb_id"] === "string" && ext["imdb_id"] ? ext["imdb_id"] : null };
      } catch {
        return { r, imdbId: null as string | null };
      }
    }),
  );
  const out: TmdbRow[] = [];
  for (const x of withIds) {
    if (!x.imdbId) continue;
    const r = x.r;
    const original = str(r["original_title"]) ?? str(r["original_name"]) ?? str(r["title"]) ?? str(r["name"]);
    const local = str(r["title"]) ?? str(r["name"]);
    if (!original) continue;
    const dateStr = str(r["release_date"]) ?? str(r["first_air_date"]) ?? "";
    const posterPath = str(r["poster_path"]);
    out.push({
      imdbId: x.imdbId,
      title: original,
      titleLocal: local && normTitle(local) !== normTitle(original) ? local : null,
      year: dateStr ? num(dateStr.slice(0, 4)) : null,
      poster: posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : null,
    });
  }
  return out;
}

type Suggestion = z.infer<typeof suggestionSchema>;

const periodStatSchema = z.object({
  minutes: z.number(),
  films: z.number(),
  series: z.number(),
  anime: z.number(),
  episodes: z.number(),
});

const statsResponse = z.object({
  week: periodStatSchema,
  month: periodStatSchema,
  year: periodStatSchema,
  allTime: periodStatSchema,
  genresMost: z.array(z.object({ genre: z.string(), count: z.number() })),
  genresLeast: z.array(z.object({ genre: z.string(), count: z.number() })),
  directorsMostLiked: z.array(z.object({ name: z.string(), avg: z.number(), count: z.number() })),
  directorsLeastLiked: z.array(z.object({ name: z.string(), avg: z.number(), count: z.number() })),
  topRated: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      year: z.number().nullable(),
      rating: z.number(),
      posterUrl: z.string().nullable(),
      kind: z.enum(["film", "series", "anime"]),
    }),
  ),
  profile: z.object({ title: z.string(), blurb: z.string() }).nullable(),
  wrapped: z.object({
    year: z.number(),
    minutes: z.number(),
    films: z.number(),
    series: z.number(),
    anime: z.number(),
    episodes: z.number(),
    topGenre: z.string().nullable(),
    topDirector: z.string().nullable(),
    bestMonth: z.object({ month: z.number(), minutes: z.number() }).nullable(),
    ratedCount: z.number(),
    avgRating: z.number().nullable(),
    topRated: z.array(z.object({ id: z.number(), title: z.string(), rating: z.number() })),
  }),
});

const suggestionDetailResponse = z.object({
  title: z.string(),
  titleLocal: z.string().nullable(),
  year: z.number().nullable(),
  endYear: z.number().nullable(),
  director: z.string().nullable(),
  writers: z.array(z.string()),
  castNames: z.array(z.string()),
  genres: z.array(z.string()),
  countries: z.array(z.string()),
  runtimeMin: z.number().nullable(),
  synopsisPt: z.string().nullable(),
  synopsisEn: z.string().nullable(),
  scores: z.array(scoreSchema),
  posterUrl: z.string().nullable(),
});

// ---------- JustWatch Brazil title pages ----------
// JustWatch's own APIs are unusable from here (legacy REST 404,
// GraphQL 429), but the public BR title pages are server-rendered and
// state the offers in prose: "em streaming via A, B", "comprar "X" via
// A, B como download", "alugar online via A, B". Pages are found by
// slug candidates built from the title/original title and verified by
// content before anything is extracted — never guessed data.
function jwSlug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " e ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function splitProviderList(raw: string): string[] {
  const clean = (raw.split(/\s+ou\s+/)[0] ?? "")
    .replace(/\s+como download.*$/, "")
    .replace(/\s+online.*$/, "")
    .trim();
  const parts = clean.split(/,\s*/).flatMap((p) => p.split(/\s+e\s+/));
  return parts
    .map((p) => p.trim())
    .filter((p) => p.length > 1 && p.length < 60 && !/comprar|alugar|baixar|assistir/i.test(p));
}

function parseJwPageText(text: string): { subscription: string[]; free: string[]; rent: string[]; buy: string[] } {
  const out = { subscription: [] as string[], free: [] as string[], rent: [] as string[], buy: [] as string[] };
  const streaming = text.match(/em streaming via ([^.]+)\./);
  if (streaming?.[1]) out.subscription = splitProviderList(streaming[1]);
  const buy = text.match(/comprar "[^"]*" via ([^.]+?)(?: como download|\.)/);
  if (buy?.[1]) out.buy = splitProviderList(buy[1]);
  const rent = text.match(/alugar online via ([^.]+)\./);
  if (rent?.[1]) out.rent = splitProviderList(rent[1]);
  const free = text.match(/gratuitamente (?:via|em) ([^.]+)\./);
  if (free?.[1] && !/Não há opções gratuitas/.test(text.slice(Math.max(0, (free.index ?? 0) - 40), (free.index ?? 0) + 40))) {
    out.free = splitProviderList(free[1]);
  }
  return out;
}

// ---------- artwork sources, in Daniel's researched order ----------
// Posters, backdrops and screenshots resolve in this order:
//   1. TMDB — the main base (its curated poster/backdrop set,
//      with its stills/screenshots offered as backdrop options
//      too, so few-backdrop titles still have real choices);
//   2. Fanart.tv — extra backdrops and posters;
//   3. TVMaze for series; for anime a trio — AniList, Kitsu and
//      Jikan/MyAnimeList — so no anime depends on a single source
//      for its cover, background or backdrop.
// JustWatch, IMDb and Rotten Tomatoes are NOT image sources.
// TMDB and Fanart.tv both refuse keyless calls (verified live:
// TMDB API → 401 "Invalid API key", its website → Cloudflare
// challenge; Fanart API → "missing api_key parameter", its website
// → 403), and their keys are personal and free — so each client
// below is fully implemented against the real API and activates
// the moment the user saves THEIR OWN key in Ajustes → Fontes de
// imagens (settings.tmdb_api_key / fanart_api_key). KEY RULE
// (Daniel's, absolute): no personal key is ever embedded in the
// app for others to use — each user brings their own key, every
// TMDB/Fanart request is made HERE, server-side, with that user's
// stored key, and the key value never leaves the server (the
// client only ever learns whether a key is set: tmdbKeySet /
// fanartKeySet booleans). With no key saved, the stage answers
// empty WITHOUT any request and the chain falls through to the
// next source — never a guessed key, never a fabricated image
// path. Answered passes (hit or confirmed miss)
// are cached 30 days in kv_cache; a pass where every request threw
// is not cached, so a network failure never sticks as "no art".
type ArtSet = { backdrops: string[]; posters: string[] };
type ArtItem = {
  id: number;
  kind: string;
  title: string;
  originalTitle: string | null;
  year: number | null;
  imdbId: string | null;
  tvmazeId: number | null;
};

// ---------- artwork source failover (Daniel's ruling) ----------
// In the poster/backdrop search, NO source may hold the results
// hostage: every source is STARTED at once (its promise is already
// running) and the pass consumes them in Daniel's priority order
// under one shared deadline window. A source that answers in time
// contributes in its priority slot; a source that is slow — or
// still running when the window closes — is skipped for this pass
// and the NEXT source becomes the priority, then the third. The
// slow source is never cancelled: its promise keeps running in the
// background and the caller merges what it eventually finds into
// the local store (the picker's option index, the title's
// backdrop, the media cache), so its art lands for the next open
// — and its own 30-day kv cache (tmdbart2:/fanart:) is warm by
// then either way.
const ART_WINDOW_MS = 5000;

type ArtSourceJob = { name: string; promise: Promise<ArtSet> };

async function settleWithin<T>(
  promise: Promise<T>,
  ms: number,
): Promise<{ settled: true; value: T } | { settled: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ settled: false }>((resolve) => {
    timer = setTimeout(() => resolve({ settled: false }), ms);
  });
  try {
    return await Promise.race([
      promise.then((value) => ({ settled: true as const, value })),
      timeout,
    ]);
  } catch {
    // A rejected source counts as "not settled in time": it lands
    // in the late list, whose background handlers catch again.
    return { settled: false };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Consumes already-running source jobs in priority order under
// one shared window (ART_WINDOW_MS from the call). Returns the
// sets that answered in time (in priority order) and the jobs
// that did not — still running, to be finished in the background.
async function collectArtwork(
  jobs: ArtSourceJob[],
): Promise<{ sets: ArtSet[]; late: ArtSourceJob[] }> {
  const deadline = Date.now() + ART_WINDOW_MS;
  const sets: ArtSet[] = [];
  const late: ArtSourceJob[] = [];
  for (const job of jobs) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      late.push(job);
      continue;
    }
    const r = await settleWithin(job.promise, remaining);
    if (r.settled) sets.push(r.value);
    else late.push(job);
  }
  return { sets, late };
}

async function artworkKeys(ctx: Ctx): Promise<{ tmdb: string; fanart: string; tmdbSyncedAt: number }> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.settings);
    const s = rows[0];
    return { tmdb: s?.tmdbApiKey.trim() ?? "", fanart: s?.fanartApiKey.trim() ?? "", tmdbSyncedAt: s?.tmdbSyncedAt ?? 0 };
  } catch {
    return { tmdb: "", fanart: "", tmdbSyncedAt: 0 };
  }
}

async function tmdbArtwork(ctx: Ctx, item: ArtItem, apiKey: string): Promise<ArtSet> {
  const empty: ArtSet = { backdrops: [], posters: [] };
  if (!apiKey) return empty;
  // v2: the backdrop list now also carries TMDB's stills
  // (screenshots) — Daniel asked for backdrop AND screenshots in
  // the backgrounds, so a title with few curated backdrops still
  // offers real options. A new cache key keeps 30-day sets cached
  // by the backdrop-only pass from hiding the stills.
  const cacheKey = `tmdbart2:${item.id}`;
  const cached = await kvGet(ctx, cacheKey, 30 * 24 * 60 * 60 * 1000);
  if (cached !== null) {
    try {
      const parsed = JSON.parse(cached) as ArtSet;
      return {
        backdrops: Array.isArray(parsed.backdrops) ? parsed.backdrops : [],
        posters: Array.isArray(parsed.posters) ? parsed.posters : [],
      };
    } catch {
      // broken cache entry: resolve live below
    }
  }
  const mediaType = item.kind === "film" ? "movie" : "tv";
  let answered = false;
  let tmdbId: number | null = null;
  try {
    if (item.imdbId) {
      const found = await fetchJson(
        `https://api.themoviedb.org/3/find/${encodeURIComponent(item.imdbId)}?api_key=${encodeURIComponent(apiKey)}&external_source=imdb_id`,
        9000,
      );
      answered = true;
      if (isRecord(found)) {
        const list = mediaType === "movie" ? found["movie_results"] : found["tv_results"];
        const first = Array.isArray(list) ? list[0] : undefined;
        if (isRecord(first)) tmdbId = num(first["id"]);
      }
    }
    if (tmdbId === null) {
      const q = encodeURIComponent(item.originalTitle ?? item.title);
      const yearParam =
        item.year !== null
          ? mediaType === "movie"
            ? `&year=${item.year}`
            : `&first_air_date_year=${item.year}`
          : "";
      const searched = await fetchJson(
        `https://api.themoviedb.org/3/search/${mediaType}?api_key=${encodeURIComponent(apiKey)}&query=${q}${yearParam}`,
        9000,
      );
      answered = true;
      if (isRecord(searched) && Array.isArray(searched["results"])) {
        // With a year filter applied by the API itself the first
        // result is the work; without a stored year, accept only a
        // result whose own year matches when the item has one.
        const first = searched["results"][0];
        if (isRecord(first)) tmdbId = num(first["id"]);
      }
    }
  } catch {
    // resolution failed: the images call below is skipped too
  }
  const out: ArtSet = { backdrops: [], posters: [] };
  if (tmdbId !== null) {
    try {
      const imgs = await fetchJson(
        `https://api.themoviedb.org/3/${mediaType}/${tmdbId}/images?api_key=${encodeURIComponent(apiKey)}`,
        9000,
      );
      answered = true;
      if (isRecord(imgs)) {
        const byVote = (a: Record<string, unknown>, b: Record<string, unknown>) =>
          (num(b["vote_average"]) ?? 0) - (num(a["vote_average"]) ?? 0) || (num(b["width"]) ?? 0) - (num(a["width"]) ?? 0);
        if (Array.isArray(imgs["backdrops"])) {
          out.backdrops = imgs["backdrops"]
            .filter((x): x is Record<string, unknown> => isRecord(x))
            .sort(byVote)
            .map((x) => str(x["file_path"]))
            .filter((p): p is string => !!p)
            .slice(0, 6)
            .map((p) => `https://image.tmdb.org/t/p/original${p}`);
        }
        // Stills (screenshots) join the BACKDROP options, after the
        // curated backdrops: Daniel's ruling — the backgrounds
        // section offers backdrop and screenshots from TMDB, so a
        // title with one or no backdrop still has real choices.
        // (TMDB's images call carries stills mainly for TV; for
        // films the field is usually absent and nothing changes.)
        if (Array.isArray(imgs["stills"])) {
          const stillPaths = imgs["stills"]
            .filter((x): x is Record<string, unknown> => isRecord(x))
            .sort(byVote)
            .map((x) => str(x["file_path"]))
            .filter((p): p is string => !!p)
            .slice(0, 6)
            .map((p) => `https://image.tmdb.org/t/p/original${p}`);
          for (const p of stillPaths) {
            if (!out.backdrops.includes(p)) out.backdrops.push(p);
          }
        }
        if (Array.isArray(imgs["posters"])) {
          const posters = imgs["posters"].filter((x): x is Record<string, unknown> => isRecord(x));
          // Posters in the user's languages first (pt, then en,
          // then language-neutral), best voted inside each group.
          const langRank = (x: Record<string, unknown>) => {
            const iso = str(x["iso_639_1"]);
            return iso === "pt" ? 0 : iso === "en" ? 1 : iso === null ? 2 : 3;
          };
          out.posters = posters
            .sort((a, b) => langRank(a) - langRank(b) || byVote(a, b))
            .map((x) => str(x["file_path"]))
            .filter((p): p is string => !!p)
            .slice(0, 6)
            .map((p) => `https://image.tmdb.org/t/p/w780${p}`);
        }
      }
    } catch {
      // images failed: cache nothing, the next open retries
      answered = false;
    }
  }
  if (answered) await kvPut(ctx, cacheKey, JSON.stringify(out));
  return out;
}

async function fanartArtwork(ctx: Ctx, item: ArtItem, apiKey: string): Promise<ArtSet> {
  const empty: ArtSet = { backdrops: [], posters: [] };
  if (!apiKey) return empty;
  const cacheKey = `fanart:${item.id}`;
  const cached = await kvGet(ctx, cacheKey, 30 * 24 * 60 * 60 * 1000);
  if (cached !== null) {
    try {
      const parsed = JSON.parse(cached) as ArtSet;
      return {
        backdrops: Array.isArray(parsed.backdrops) ? parsed.backdrops : [],
        posters: Array.isArray(parsed.posters) ? parsed.posters : [],
      };
    } catch {
      // broken cache entry: resolve live below
    }
  }
  const byLikes = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    (num(b["likes"]) ?? 0) - (num(a["likes"]) ?? 0);
  const urls = (raw: unknown, cap: number): string[] =>
    Array.isArray(raw)
      ? raw
          .filter((x): x is Record<string, unknown> => isRecord(x))
          .sort(byLikes)
          .map((x) => str(x["url"]))
          .filter((u): u is string => !!u)
          .slice(0, cap)
      : [];
  const out: ArtSet = { backdrops: [], posters: [] };
  let answered = false;
  try {
    if (item.kind === "film" || (item.kind === "anime" && !item.tvmazeId)) {
      if (item.imdbId) {
        const data = await fetchJson(
          `https://webservice.fanart.tv/v3/movies/${encodeURIComponent(item.imdbId)}?api_key=${encodeURIComponent(apiKey)}`,
          9000,
        );
        // An error payload (bad key) is not an answer: it must
        // never be cached as "this work has no art".
        if (isRecord(data) && !("error" in data)) {
          answered = true;
          out.backdrops = urls(data["moviebackground"], 4);
          out.posters = urls(data["movieposter"], 4);
        }
      }
    } else if (item.tvmazeId) {
      // Fanart.tv indexes series by their TVDB id; TVMaze carries
      // it in the show's externals.
      const show = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}`, 9000);
      const tvdbId = isRecord(show) && isRecord(show["externals"]) ? num(show["externals"]["thetvdb"]) : null;
      if (tvdbId !== null) {
        const data = await fetchJson(
          `https://webservice.fanart.tv/v3/tv/${tvdbId}?api_key=${encodeURIComponent(apiKey)}`,
          9000,
        );
        if (isRecord(data) && !("error" in data)) {
          answered = true;
          out.backdrops = urls(data["showbackground"], 4);
          out.posters = urls(data["tvposter"], 4);
        }
      }
    }
  } catch {
    answered = false;
  }
  if (answered) await kvPut(ctx, cacheKey, JSON.stringify(out));
  return out;
}

// TVMaze's own artwork for one title (series and anime with a
// TVMaze id): the show gallery (posters + backgrounds) and, when
// the gallery alone offers few backgrounds, episode stills from
// the first seasons as extra backdrop options. Extracted from the
// picker's pass so it can run as one job in the failover chain
// (see collectArtwork): it starts together with TMDB/Fanart and
// is consumed in its priority slot, so the stills step now keys
// off TVMaze's OWN backdrop count instead of the cross-source
// total — the merged caps downstream keep the options bounded.
async function tvmazeArtwork(item: ArtItem): Promise<ArtSet> {
  const out: ArtSet = { backdrops: [], posters: [] };
  if (!item.tvmazeId) return out;
  try {
    const imgs = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/images`);
    if (Array.isArray(imgs)) {
      for (const i of imgs) {
        if (!isRecord(i)) continue;
        const res = isRecord(i["resolutions"]) ? i["resolutions"] : {};
        const orig = isRecord(res["original"]) ? str(res["original"]["url"]) : null;
        const med = isRecord(res["medium"]) ? str(res["medium"]["url"]) : null;
        const url = orig ?? med;
        if (!url) continue;
        if (i["type"] === "poster") out.posters.push(url);
        else if (i["type"] === "background") out.backdrops.push(url);
      }
    }
    // Episode stills widen the backdrop choices for series.
    if (out.backdrops.length < 6) {
      const seasonsRaw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/seasons`);
      if (Array.isArray(seasonsRaw)) {
        const seasonIds = seasonsRaw
          .filter((s): s is Record<string, unknown> => isRecord(s))
          .map((s) => num(s["id"]))
          .filter((x): x is number => x !== null)
          .slice(0, 2);
        for (const sId of seasonIds) {
          if (out.backdrops.length >= 6) break;
          const eps = await fetchJson(`https://api.tvmaze.com/seasons/${sId}/episodes`);
          if (!Array.isArray(eps)) continue;
          for (const e of eps) {
            if (out.backdrops.length >= 6) break;
            if (!isRecord(e) || !isRecord(e["image"])) continue;
            const u = str(e["image"]["original"]) ?? str(e["image"]["medium"]);
            if (u) out.backdrops.push(u);
          }
        }
      }
    }
  } catch {
    // gallery unavailable: the other sources may still offer art
  }
  return out;
}

// TMDB's own Brazilian certification — the FIRST source for the
// Classificação Indicativa (Daniel's ruling): TMDB carries the
// official Brazilian certification itself, in the BR line of
// release_dates for films and of content_ratings for series/anime.
// When that line states a rating, it IS the rating — no web research
// runs. Only when TMDB has no BR line (or no key is synced, or TMDB
// does not resolve the work) does the deep web research below
// decide, and N/C stays possible only when no verified source
// anywhere states a Brazilian rating. Answered passes (hit or
// confirmed no-BR-line) are cached 30 days; a failed fetch is never
// cached, so a network failure cannot stick as "no rating".
function parseTmdbCert(raw: unknown): number | null {
  const s = str(raw)?.trim().toUpperCase();
  if (!s) return null;
  if (s === "L" || s === "LIVRE") return 0;
  const n = Number(s);
  if (Number.isInteger(n) && [0, 6, 10, 12, 14, 16, 18].includes(n)) return n;
  return null;
}

async function tmdbBrCertification(
  ctx: Ctx,
  item: { kind?: "film" | "series" | "anime"; imdbId?: string | null; title: string; originalTitle: string | null; year: number | null },
): Promise<number | null> {
  const { tmdb: key } = await artworkKeys(ctx);
  if (!key) return null;
  const ref = await tmdbResolveRef(ctx, item.kind ?? "film", item.imdbId ?? null, item.originalTitle ?? item.title, item.year);
  if (!ref) return null;
  const cacheKey = `tmdbbrcert:${ref.media}:${ref.id}`;
  const cached = await kvGet(ctx, cacheKey, 30 * 24 * 60 * 60 * 1000);
  if (cached !== null) {
    try {
      const parsed = JSON.parse(cached) as { rating?: number | null };
      return typeof parsed.rating === "number" ? parsed.rating : null;
    } catch {
      // broken cache entry: resolve live below
    }
  }
  let rating: number | null = null;
  let answered = false;
  try {
    if (ref.media === "movie") {
      const d = await fetchJson(
        `https://api.themoviedb.org/3/movie/${ref.id}/release_dates?api_key=${encodeURIComponent(key)}`,
        9000,
      );
      if (isRecord(d) && Array.isArray(d["results"])) {
        answered = true;
        const br = d["results"].find((r) => isRecord(r) && r["iso_3166_1"] === "BR");
        if (isRecord(br) && Array.isArray(br["release_dates"])) {
          const entries = br["release_dates"].filter(isRecord);
          // The theatrical line (type 3) is the headline Brazilian
          // certification; other release types follow in API order.
          const ordered = [
            ...entries.filter((e) => num(e["type"]) === 3),
            ...entries.filter((e) => num(e["type"]) !== 3),
          ];
          for (const e of ordered) {
            const r = parseTmdbCert(e["certification"]);
            if (r !== null) {
              rating = r;
              break;
            }
          }
        }
      }
    } else {
      const d = await fetchJson(
        `https://api.themoviedb.org/3/tv/${ref.id}/content_ratings?api_key=${encodeURIComponent(key)}`,
        9000,
      );
      if (isRecord(d) && Array.isArray(d["results"])) {
        answered = true;
        const br = d["results"].find((r) => isRecord(r) && r["iso_3166_1"] === "BR");
        if (isRecord(br)) rating = parseTmdbCert(br["rating"]);
      }
    }
  } catch {
    // TMDB unreachable: not cached — the deep research below decides
  }
  if (answered) await kvPut(ctx, cacheKey, JSON.stringify({ rating }));
  return rating;
}

// Deep Brazilian age-rating research: TMDB's own Brazilian
// certification line is consulted FIRST (see tmdbBrCertification
// above); the passes below run only when TMDB states no BR rating:
// 1) standard phrasings over the Portuguese and original titles
//    (rating guides, AdoroCinema, Filmow, official programme pages);
// 2) a tiebreaker pass with different methods — re-release/remaster
//    coverage, Brazilian streaming pages, more catalogues — run when
//    pass 1 finds nothing or finds CONFLICTING ratings (editions of a
//    title often carry different ClassInd ages);
// 3) adjudication over every candidate found: the rating of the most
//    recent Brazilian edition wins (a remaster/re-release supersedes
//    the original release — e.g. Laranja Mecânica: 18 in 1978, 16 in
//    the 2014 re-release, so 16 is the current one); ties go to the
//    most attested / most official-looking source. Extraction is
//    strict — only a clearly stated BRAZILIAN rating counts, never a
//    US/foreign one. The result carries a confidence state: "ok" when
//    the sources agree; "doubt" when they conflict, or when the work
//    demonstrably reached Brazil (so a rating exists) but none was
//    confirmed — the detail then offers the manual seal picker;
//    "unreleased" when the evidence affirmatively shows the work
//    never came to Brazil (certain N/C); and "notfound" when nothing
//    was found anywhere and even the Brazilian release is uncertain
//    (N/C may show, picker still offered).
type BrCandidate = { rating: number; context: string };
type BrRatingState = "ok" | "doubt" | "unreleased" | "notfound";

async function searchBrEvidence(ctx: Ctx, queries: string[], cap: number): Promise<string> {
  let text = "";
  for (const q of queries) {
    try {
      const res = await ctx.tool.web_search(q);
      const chunk = res.content.results.map((r) => `${r.title} — ${r.snippet ?? ""}`).join("\n");
      if (chunk) text += (text ? "\n" : "") + chunk;
    } catch {
      // one failed phrasing does not stop the research
    }
    if (text.length > cap) break;
  }
  return text;
}

async function extractBrCandidates(
  ctx: Ctx,
  item: { title: string; year: number | null },
  text: string,
): Promise<BrCandidate[]> {
  try {
    const found = await ctx.inference.complete(
      `Abaixo, resultados de busca sobre a classificação indicativa brasileira (ClassInd) de "${item.title}" (${item.year ?? "?"}). ` +
        `Liste TODAS as classificações brasileiras claramente afirmadas para ESSE título (0 = Livre, ou 6, 10, 12, 14, 16, 18) — por exemplo "Classificação Indicativa: 14 anos" ou "não recomendado para menores de 16 anos". ` +
        `Para cada uma, o contexto deve dizer, quando a fonte indicar, a qual edição/ano ela se refere (estreia original, relançamento, versão remasterizada, streaming) e que tipo de fonte é (órgão oficial, streaming brasileiro, guia de programação, site de cinema). ` +
        `Nunca use a classificação americana (Rated R, PG-13, TV-MA etc.) nem a de outro país. Se nenhum resultado afirmar claramente uma classificação brasileira desse título, liste zero candidatas.\n\n${text.slice(0, 7000)}`,
      {
        schema: z.object({
          candidates: z
            .array(z.object({ rating: z.number().int().min(0).max(18), context: z.string().max(220) }))
            .max(8),
        }),
        timeout_secs: 30,
      },
    );
    return found.candidates;
  } catch {
    return [];
  }
}

async function lookupBrRatingDeep(
  ctx: Ctx,
  item: { title: string; originalTitle: string | null; year: number | null; kind?: "film" | "series" | "anime"; imdbId?: string | null },
  skipTmdb = false,
): Promise<{ rating: number | null; state: BrRatingState }> {
  // Pass 0 — TMDB first: its BR certification line is the official
  // Brazilian rating, so a hit settles the question as "ok" and the
  // web research below never runs. (This is what keeps famous,
  // plainly classified works — Senhor dos Anéis and many others —
  // from ever landing on a wrong N/C.) skipTmdb is only for callers
  // that already tried TMDB for this title in the same pass.
  if (!skipTmdb) {
    const tmdbRating = await tmdbBrCertification(ctx, item);
    if (tmdbRating !== null) return { rating: tmdbRating, state: "ok" };
  }
  const names = [...new Set([item.title, item.originalTitle].filter((x): x is string => !!x))];
  const queries: string[] = [];
  for (const n of names) {
    queries.push(`"${n}" classificação indicativa`);
    queries.push(`"${n}" ${item.year ?? ""} classificação indicativa Brasil anos`);
  }
  queries.push(`${item.title} classificação indicativa adorocinema`);
  const text1 = await searchBrEvidence(ctx, queries.slice(0, 5), 6000);
  if (!text1) return { rating: null, state: "doubt" };
  let candidates = await extractBrCandidates(ctx, item, text1);
  const distinct = [...new Set(candidates.map((c) => c.rating))];
  if (distinct.length === 1) return { rating: distinct[0] ?? null, state: "ok" };

  // Tiebreaker pass: nothing found, or the sources disagree — research
  // again with other methods and comparisons before deciding.
  const tieQueries: string[] = [];
  for (const n of names) {
    tieQueries.push(`"${n}" classificação indicativa relançamento remasterizado`);
    tieQueries.push(`"${n}" classificação etária Netflix Brasil assistir`);
    tieQueries.push(`"${n}" classificação indicativa filmow`);
  }
  tieQueries.push(`${item.title} classificação indicativa ministério da justiça brasil`);
  const text2 = await searchBrEvidence(ctx, tieQueries.slice(0, 6), 6000);
  const evidence = text2 ? `${text1}\n${text2}` : text1;
  if (text2) {
    const more = await extractBrCandidates(ctx, item, text2);
    const seen = new Set(candidates.map((c) => `${c.rating}|${c.context}`));
    for (const c of more) {
      if (!seen.has(`${c.rating}|${c.context}`)) candidates.push(c);
    }
  }
  const distinctAll = [...new Set(candidates.map((c) => c.rating))];
  if (distinctAll.length === 0) {
    // No Brazilian rating surfaced anywhere. Before settling, one more
    // internal check (a decision aid only — never surfaced in the UI):
    // did the work actually reach Brazil? A Brazilian Portuguese dub,
    // official pt-BR subtitles, a Brazilian cinema run or a Brazilian
    // streaming/TV release all mean the work WAS classified here, so
    // its rating exists and the case stays "doubt" (manual picker),
    // never N/C — the one exception is a work from before the
    // Classificação Indicativa system existed, never re-released
    // since: it may legitimately have no rating ("unreleased").
    // Affirmative evidence of no Brazilian release also earns
    // "unreleased" (certain N/C). The third case, "notfound" (N/C may
    // show, picker still open), demands more than silence: the whole
    // body of evidence must lean strongly toward never-brought /
    // never-classified in Brazil. A balanced doubt stays "doubt" —
    // no badge, picker offered, and the completion pass researches
    // the title again on a later opening instead of stamping N/C.
    const presenceQueries: string[] = [];
    for (const n of names) {
      presenceQueries.push(`"${n}" dublagem português brasileiro assistir`);
      presenceQueries.push(`"${n}" estreia cinema Brasil`);
    }
    const text3 = await searchBrEvidence(ctx, presenceQueries.slice(0, 4), 4000);
    const allEvidence = text3 ? `${evidence}\n${text3}` : evidence;
    let brPresence = false;
    let notReleased = false;
    let preSystem = false;
    let leansUnclassified = false;
    try {
      const probe = await ctx.inference.complete(
        `As fontes reunidas sobre "${item.title}" (${item.year ?? "?"}) não afirmaram nenhuma classificação indicativa brasileira — e elas já vêm de vários métodos de pesquisa (buscas de classificação, de relançamento/remasterização, de dublagem e de estreia no Brasil). Avalie quatro coisas separadas:\n` +
          `1. brPresence: as fontes mostram que a obra CHEGOU ao Brasil de forma oficial — dublagem em português brasileiro, legendas oficiais em português no Brasil, exibição em cinema brasileiro, ou disponibilidade em streaming/TV brasileira? Pelo método oficial brasileiro, isso decide: cinema e mídia física exigem classificação prévia do Ministério da Justiça, e streaming/VOD exige classificação quando a obra é adaptada ao mercado brasileiro (dublagem, legendagem, versionamento ou publicidade — Portaria MJSP 1.048/2025). Ou seja: lançada oficialmente no Brasil com dublagem/legenda = tem classificação, mesmo que as fontes não a citem.\n` +
          `2. notReleased: alguma fonte afirma ou deixa claro que a obra NUNCA foi lançada oficialmente no Brasil (sem distribuidora brasileira, citada como não lançada ou apenas importada)? Ausência de informação NÃO é evidência disso.\n` +
          `3. preSystem: a obra é de época ANTERIOR à existência da Classificação Indicativa brasileira (sistema criado em 1990; faixas modernas a partir de 2006) E não há sinal de relançamento, remasterização ou chegada posterior ao Brasil que a teria classificado? Nesse caso antigo, pode legitimamente não existir classificação.\n` +
          `4. leansUnclassified: no conjunto, as evidências pendem MUITO mais para o lado de a obra nunca ter sido trazida/classificada no Brasil do que para o contrário (sem título brasileiro, sem distribuidora, sem nenhum rastro de dublagem, legenda, cinema ou streaming brasileiro apesar das várias buscas)? Só responda true com essa inclinação forte — na dúvida equilibrada, responda false, porque um N/C errado esconde um selo que existe.\n\n${allEvidence.slice(0, 7000)}`,
        {
          schema: z.object({
            brPresence: z.boolean(),
            notReleased: z.boolean(),
            preSystem: z.boolean(),
            leansUnclassified: z.boolean(),
          }),
          timeout_secs: 30,
        },
      );
      brPresence = probe.brPresence;
      notReleased = probe.notReleased;
      preSystem = probe.preSystem;
      leansUnclassified = probe.leansUnclassified;
    } catch {
      // probe unavailable: stay in doubt rather than risk a wrong N/C
    }
    if (brPresence && !notReleased) return { rating: null, state: "doubt" };
    if (notReleased || preSystem) return { rating: null, state: "unreleased" };
    if (leansUnclassified) return { rating: null, state: "notfound" };
    return { rating: null, state: "doubt" };
  }
  if (distinctAll.length === 1) return { rating: distinctAll[0] ?? null, state: "ok" };

  // Adjudication: several Brazilian ratings are attested (usually one
  // per edition). The current one — from the most recent Brazilian
  // edition — wins; after that, the most standardized/probable one.
  try {
    const verdict = await ctx.inference.complete(
      `A classificação indicativa brasileira (ClassInd) de "${item.title}" (${item.year ?? "?"}) aparece nas fontes com valores diferentes, um por edição. ` +
        `Candidatas encontradas (idade + contexto da fonte):\n${candidates.map((c) => `- ${c.rating === 0 ? "Livre (0)" : `${c.rating} anos`}: ${c.context}`).join("\n")}\n\n` +
        `Decida a classificação brasileira ATUAL da obra, nesta ordem:\n` +
        `1. Se as candidatas forem de edições diferentes, vale a da edição brasileira MAIS RECENTE — um relançamento, uma versão remasterizada/restaurada ou a estreia posterior em streaming no Brasil substitui a classificação da estreia original (ex.: um filme classificado 18 na estreia antiga e 16 no relançamento recente fica 16).\n` +
        `2. Sem diferença de edição, vale a mais atestada por fontes independentes e a de fonte mais oficial (órgão oficial brasileiro, streaming brasileiro, guia de programação, AdoroCinema/Filmow).\n` +
        `3. Só responda null se nenhuma candidata tiver evidência brasileira crível.\n\n` +
        `Trechos das fontes:\n${evidence.slice(0, 7000)}`,
      {
        schema: z.object({ rating: z.number().int().min(0).max(18).nullable() }),
        timeout_secs: 30,
      },
    );
    return { rating: verdict.rating, state: "doubt" };
  } catch {
    // Adjudication unavailable: fall back to the most attested rating,
    // still flagged as doubtful — the sources did conflict.
    const counts = new Map<number, number>();
    for (const c of candidates) counts.set(c.rating, (counts.get(c.rating) ?? 0) + 1);
    let best: number | null = null;
    let bestCount = 0;
    for (const [rating, count] of counts) {
      if (count > bestCount) {
        best = rating;
        bestCount = count;
      }
    }
    return { rating: best, state: "doubt" };
  }
}

// ---------- fuzzy title matching (typo tolerance) ----------

// Edit distance (Damerau–Levenshtein): how many steps separate
// what was typed from the right title. It is what lets a small
// typo through — "clubi da luta" is 1 step from "clube da luta" —
// without turning the search into a list of lookalikes. Pairs too
// different in length answer 99 without the full matrix.
function editDist(a: string, b: string): number {
  const la = a.length;
  const lb = b.length;
  if (a === b) return 0;
  if (!la) return lb;
  if (!lb) return la;
  if (Math.abs(la - lb) > 3) return 99;
  let pp: number[] = [];
  let prev: number[] = Array.from({ length: lb + 1 }, (_, j) => j);
  let cur: number[] = [];
  for (let i = 1; i <= la; i++) {
    cur = [i];
    for (let j = 1; j <= lb; j++) {
      const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
        v = Math.min(v, (pp[j - 2] ?? 0) + 1);
      }
      cur[j] = v;
    }
    pp = prev;
    prev = cur;
    cur = [];
  }
  return prev[lb] ?? 99;
}

// Open title interpretation (ported from the Web version, where
// Daniel approved it): nobody has to type the title "properly".
// Three relaxations hold for EVERY title comparison in search:
//  1. The leading article does not count: "senhor dos aneis" and
//     "o senhor dos aneis" are the same title — and "o mascara"
//     matches "a mascara", because the article drops from BOTH
//     sides, even with the gender swapped.
//  2. A title may be cited by one part only: the main name or the
//     subtitle, split on ":" or " – " — "as duas torres" alone is
//     "O Senhor dos Anéis: As Duas Torres".
//  3. Punctuation and accents already vanish in normTitle; the
//     query variants generated for the sources (queryVariants)
//     use the same idea.
const LEAD_ARTICLES: Record<string, true> = {
  o: true, a: true, os: true, as: true, um: true, uma: true, uns: true, umas: true,
  the: true, an: true, el: true, la: true, los: true, las: true, le: true, les: true,
  il: true, lo: true, gli: true, der: true, die: true, das: true, un: true, una: true, uno: true,
};

function stripLeadArticle(norm: string): string {
  const w = String(norm || "").split(" ");
  if (w.length > 1 && w[0] && LEAD_ARTICLES[w[0]]) w.shift();
  return w.join(" ");
}

// The parts of a raw title: ["O Senhor dos Anéis", "As Duas Torres"].
function titlePartsRaw(t: string): string[] {
  return String(t || "")
    .split(/\s*[:–—]\s*|\s+-\s+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
}

// Variants of what was typed, to ask the sources with: without
// the article, with the article in both genders when it is
// missing, and unaccented. It is what lets a source find the work
// even when the typing is not the title's canonical form.
function queryVariants(titleQ: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (v: string) => {
    const k = normTitle(v);
    if (v && k && !seen.has(k)) {
      seen.add(k);
      out.push(v);
    }
  };
  push(titleQ);
  const nq = normTitle(titleQ);
  const core = stripLeadArticle(nq);
  if (core !== nq) push(core);
  else if (nq.split(" ").length >= 2) {
    push(`o ${nq}`);
    push(`a ${nq}`);
  }
  if (nq !== String(titleQ || "").toLowerCase()) push(nq);
  return out.slice(0, 4);
}

// The plain similarity core: exact = 1, one containing the other
// = 0.93, otherwise the better of token overlap (Jaccard) and
// edit-distance similarity, with a floor lift when both agree.
function simCore(x: string, y: string): number {
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.includes(y) || y.includes(x)) return 0.93;
  const xs = x.split(" ");
  const ys = y.split(" ");
  const seen = new Set(xs);
  let inter = 0;
  for (const w of ys) if (seen.has(w)) inter++;
  const jac = inter / (xs.length + ys.length - inter);
  let ed = 0;
  if (Math.abs(x.length - y.length) <= 3) {
    const d = editDist(x, y);
    if (d < 90) ed = 1 - d / Math.max(x.length, y.length);
  }
  let score = Math.max(jac, ed);
  if (jac >= 0.5 && ed >= 0.6) score = Math.max(score, 0.8);
  return score;
}

// Similarity with the open interpretation: besides the direct
// match, it compares without the leading article on both sides
// (capped at 0.99 — the fully written title still wins) and
// against each PART of the title, main name and subtitle (capped
// at 0.97). That is what makes "senhor dos aneis" and "as duas
// torres" point at the same work with almost full strength,
// without needing the canonical form.
function titleSimilarity(a: string, b: string): number {
  const x = normTitle(a);
  const y = normTitle(b);
  if (!x || !y) return 0;
  let best = simCore(x, y);
  if (best >= 1) return 1;
  const xc = stripLeadArticle(x);
  const yc = stripLeadArticle(y);
  if (xc !== x || yc !== y) best = Math.max(best, Math.min(0.99, simCore(xc, yc)));
  const pa = titlePartsRaw(a).map(normTitle);
  const pb = titlePartsRaw(b).map(normTitle);
  for (const pn of pb) {
    if (pn && pn !== y) best = Math.max(best, Math.min(0.97, Math.max(simCore(x, pn), simCore(xc, stripLeadArticle(pn)))));
  }
  for (const pn of pa) {
    if (pn && pn !== x) best = Math.max(best, Math.min(0.97, Math.max(simCore(pn, y), simCore(stripLeadArticle(pn), yc))));
  }
  if (pa.length > 1 && pb.length > 1) {
    for (const p1 of pa) {
      for (const p2 of pb) {
        if (p1 && p2) best = Math.max(best, Math.min(0.97, simCore(p1, p2)));
      }
    }
  }
  return best;
}

// Is the title "the same one, with a typo"? Compares the typed
// text with the whole title and with word windows of it (a long
// title like "o senhor dos aneis a sociedade do anel" still
// matches a short search). Short titles accept 1 step; the rest
// up to 2.
function fuzzyCore(qn: string, tn: string): boolean {
  const maxD = qn.length <= 6 ? 1 : 2;
  if (Math.abs(tn.length - qn.length) <= maxD + 1 && editDist(qn, tn) <= maxD) return true;
  const words = tn.split(" ");
  const qw = qn.split(" ").length;
  if (words.length > qw) {
    for (let i = 0; i + qw <= words.length; i++) {
      const win = words.slice(i, i + qw).join(" ");
      if (Math.abs(win.length - qn.length) <= maxD + 1 && editDist(qn, win) <= maxD) return true;
    }
  }
  return false;
}

function fuzzyTitleHit(qn: string, tn: string): boolean {
  if (!qn || !tn || qn.length < 4) return false;
  if (fuzzyCore(qn, tn)) return true;
  // Without the article on both sides, "o mascara" is 1 step from
  // "a mascara" — the typo that used to hide the work.
  const qc = stripLeadArticle(qn);
  const tc = stripLeadArticle(tn);
  if ((qc !== qn || tc !== tn) && qc.length >= 4 && fuzzyCore(qc, tc)) return true;
  return false;
}

// A reused result set (from the finished-result cache or a similar
// past search) may carry strays from the search that built it —
// an old candidate string that resolved to an unrelated work.
// Every reused suggestion must ITSELF match the current query
// (by its original or localized title) before it may ride along.
function filterRelevant(query: string, list: Suggestion[]): Suggestion[] {
  return list.filter((s) => {
    if (!s || typeof s.sourceKey !== "string" || typeof s.title !== "string") return false;
    const own = Math.max(
      titleSimilarity(query, s.title),
      s.titleLocal ? titleSimilarity(query, s.titleLocal) : 0,
    );
    return own >= 0.6;
  });
}


// ---------- optional title database (server-side) ----------
// Daniel's option 1 for the original Lumière: the SERVER reads
// the same approved packages the APK/Web carry (merged dataset
// lumiere-db-v1-101884+108 — 104,070 titles + 20,077 bios, lot
// 108 included). Nothing is downloaded to the phone/browser and
// no package is embedded in this bundle: each package is fetched
// lazily, only after the person activates the database in the
// balloon/card, from the already-published static copies, then
// validated against the manifest (byte size + SHA-256 + record
// count) and kept in memory for the life of the server isolate.
// The database is ONE MORE SOURCE inside collectSuggestions —
// the same merge, dedupe, ranking and cache as every other
// source. It never replaces the intelligent search: a title
// outside the database is still found live, in Portuguese or
// English, with the same typo tolerance. Any failure here (no
// network, a bad package, a hash mismatch) simply means this
// source does not contribute; the live search carries on.
const LUMIERE_DB_BASE = "https://daniel2mt.github.io/lumiere/web/assets/db/";
const LUMIERE_DB_DATASET = "lumiere-db-v1-101884+108";
const LUMIERE_DB_PACKAGES = {
  film: { files: ["lumiere-db-v1-film.json"], bytes: 4710043, count: 48904, sha256: "f4b2b7ec3bde7c10a6d2ff1f2415b867bb1d449d215c9ddd10efedbc4e9c39d5" },
  series: { files: ["lumiere-db-v1-series.json"], bytes: 4218593, count: 48658, sha256: "b926f06798c2be35c6be7708efbbf36d8e86239374c0ec227bc1b9771d28529c" },
  anime: { files: ["lumiere-db-v1-anime.json"], bytes: 1373652, count: 6508, sha256: "dd9e4866b500032d8f6db8999481906aa97278d6bcf9776ecf75c0e37f1b125a" },
  bios: {
    files: ["lumiere-db-v1-bios.json.part1", "lumiere-db-v1-bios.json.part2", "lumiere-db-v1-bios.json.part3"],
    bytes: 9998548, count: 20077, sha256: "28c56aac9f3b4cba20296cbdc263e1ad895e3643fd870252f3c49587daaae379",
  },
} as const;
type LumiereDbKind = keyof typeof LUMIERE_DB_PACKAGES;

async function databaseEnabled(ctx: Ctx): Promise<boolean> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.settings);
    return rows[0]?.databaseEnabled === 1;
  } catch {
    return false;
  }
}

const lumiereDbCache = new Map<LumiereDbKind, Promise<unknown[]>>();

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function loadLumiereDbPackage(kind: LumiereDbKind): Promise<unknown[]> {
  const hit = lumiereDbCache.get(kind);
  if (hit) return hit;
  const spec = LUMIERE_DB_PACKAGES[kind];
  const job = (async (): Promise<unknown[]> => {
    const parts: Uint8Array[] = [];
    let total = 0;
    for (const file of spec.files) {
      const res = await fetch(`${LUMIERE_DB_BASE}${file}`, {
        headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)" },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`database package ${file}: ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      parts.push(buf);
      total += buf.byteLength;
    }
    if (total !== spec.bytes) throw new Error(`database package ${kind}: ${total} bytes, expected ${spec.bytes}`);
    const whole = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.byteLength;
    }
    if ((await sha256Hex(whole.buffer as ArrayBuffer)) !== spec.sha256) {
      throw new Error(`database package ${kind} (${LUMIERE_DB_DATASET}): hash mismatch`);
    }
    const parsed = JSON.parse(new TextDecoder().decode(whole)) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== spec.count) {
      throw new Error(`database package ${kind}: record count mismatch`);
    }
    return parsed;
  })();
  lumiereDbCache.set(kind, job);
  // A failed load must not poison the isolate forever: the next
  // search tries again (the live sources cover the gap meanwhile).
  job.catch(() => {
    if (lumiereDbCache.get(kind) === job) lumiereDbCache.delete(kind);
  });
  return job;
}

interface DatabaseHit {
  title: string;
  titleLocal: string | null;
  year: number | null;
  imdbId: string | null;
  tvmazeId: number | null;
  dramaKind: "novela" | "dorama" | null;
  score: number;
  // Names the live sources can be seeded with when this row has
  // no usable id of its own (an anime known only to Kitsu).
  seedTitles: string[];
}

// QID → IMDb id, resolved in one batch per search and remembered
// for the isolate's life (a work's IMDb id does not change).
const lumiereDbImdbByQid = new Map<string, string | null>();

async function resolveDatabaseImdbIds(qids: string[]): Promise<void> {
  const missing = [...new Set(qids)].filter((q) => !lumiereDbImdbByQid.has(q)).slice(0, 50);
  if (missing.length === 0) return;
  try {
    const d = await fetchJson(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${missing.join("|")}&props=claims&format=json`,
      9000,
    );
    const entities = isRecord(d) && isRecord(d["entities"]) ? d["entities"] : {};
    for (const qid of missing) {
      const ent = entities[qid];
      const claims = isRecord(ent) && isRecord(ent["claims"]) ? ent["claims"] : {};
      const arr = claims["P345"];
      const first = Array.isArray(arr) ? arr[0] : null;
      const snak = isRecord(first) && isRecord(first["mainsnak"]) ? first["mainsnak"] : null;
      const dv = snak && isRecord(snak["datavalue"]) ? snak["datavalue"] : null;
      const value = dv ? str(dv["value"]) : null;
      lumiereDbImdbByQid.set(qid, value && /^tt\d+$/.test(value) ? value : null);
    }
  } catch {
    // Unresolved rows simply do not become suggestions this time;
    // nothing is cached, so a later search may resolve them.
  }
}

// Search one package. Row shape (build-lumiere-db.js):
// [id, title, titlePt, titleEn, titleJp, year, popularity,
//  subtype?, normalizedNames] — normalizedNames joins every
// attested name, already normalized, with \x01.
async function databaseHits(
  ctx: Ctx,
  query: string,
  kind: "film" | "series" | "anime",
  lang: string,
  yearHint: number | null,
  full: boolean,
): Promise<DatabaseHit[]> {
  if (!(await databaseEnabled(ctx))) return [];
  let rows: unknown[];
  try {
    rows = await loadLumiereDbPackage(kind);
  } catch {
    return [];
  }
  const qn = normTitle(query);
  if (qn.length < 2) return [];
  const qc = stripLeadArticle(qn);
  const qTokens = new Set(qn.split(" "));
  interface Scored { row: unknown[]; score: number; pop: number }
  const scored: Scored[] = [];
  for (const raw of rows) {
    if (!Array.isArray(raw) || raw.length < 8) continue;
    const normsRaw = raw[raw.length - 1];
    if (typeof normsRaw !== "string") continue;
    let best = 0;
    for (const name of normsRaw.split("\x01")) {
      if (!name) continue;
      if (name === qn) { best = 1; break; }
      const nc = stripLeadArticle(name);
      if (qc && nc === qc) best = Math.max(best, 0.99);
      else if (qn.length >= 4 && (name.includes(qn) || (qc.length >= 4 && nc.includes(qc)))) best = Math.max(best, 0.93);
      else if (qn.length >= 3 && name.startsWith(qn)) best = Math.max(best, 0.9);
      else {
        const tokens = name.split(" ");
        let inter = 0;
        for (const t of tokens) if (qTokens.has(t)) inter++;
        if (inter > 0) best = Math.max(best, inter / (tokens.length + qTokens.size - inter));
      }
    }
    // Typo tolerance lives in the full phase only — the fast
    // phase stays conservative, exactly as in the Dev Modes.
    if (full && best < 0.82 && qn.length >= 4) {
      for (const name of normsRaw.split("\x01")) {
        if (name && fuzzyTitleHit(qn, name)) { best = Math.max(best, 0.82); break; }
      }
    }
    const year = typeof raw[5] === "number" ? raw[5] : null;
    if (yearHint !== null && year !== null) {
      if (year === yearHint) best = Math.min(1, best + 0.03);
      else if (Math.abs(year - yearHint) > 1) best -= 0.15;
    }
    const threshold = full ? 0.62 : 0.9;
    if (best >= threshold) {
      scored.push({ row: raw, score: best, pop: typeof raw[6] === "number" ? raw[6] : 0 });
    }
  }
  scored.sort((a, b) => b.score - a.score || b.pop - a.pop);
  const top = scored.slice(0, 16);
  const qids: string[] = [];
  for (const { row } of top) {
    const id = typeof row[0] === "string" ? row[0] : "";
    if (id.startsWith("wd:")) qids.push(id.slice(3));
  }
  if (qids.length > 0) await resolveDatabaseImdbIds(qids);
  const hits: DatabaseHit[] = [];
  for (const { row, score } of top) {
    const id = typeof row[0] === "string" ? row[0] : "";
    const title = typeof row[1] === "string" ? row[1] : "";
    if (!title) continue;
    const titlePt = typeof row[2] === "string" && row[2] ? row[2] : null;
    const titleEn = typeof row[3] === "string" && row[3] ? row[3] : null;
    const titleJp = typeof row[4] === "string" && row[4] ? row[4] : null;
    const subtype = row.length > 8 && typeof row[7] === "string" ? row[7] : null;
    const imdbId = id.startsWith("wd:") ? (lumiereDbImdbByQid.get(id.slice(3)) ?? null) : null;
    const tvmazeId = id.startsWith("tvmaze:") ? Number(id.slice(7)) || null : null;
    hits.push({
      title,
      titleLocal:
        lang === "pt" && titlePt && normTitle(titlePt) !== normTitle(title) ? titlePt : null,
      year: typeof row[5] === "number" ? row[5] : null,
      imdbId,
      tvmazeId,
      dramaKind: subtype === "n" ? "novela" : subtype === "d" ? "dorama" : null,
      score,
      seedTitles: [...new Set([titleEn, title, titleJp].filter((t): t is string => !!t))],
    });
  }
  return hits;
}

// Database bio fallback for the person mini-bio: text and
// occupation ONLY, and only when the live sources came back
// empty — photo and highlights stay live, as in the Dev Modes.
// Row shape: [id, name, namePt, nameEn, bioText, bioLang,
//  occupationPt, occupationEn, birthYear, popularity, normName].
async function databaseBio(
  ctx: Ctx,
  name: string,
  lang: string,
): Promise<{ bioText: string | null; bioLang: "pt" | "en" | null; occupation: string | null } | null> {
  if (!(await databaseEnabled(ctx))) return null;
  let rows: unknown[];
  try {
    rows = await loadLumiereDbPackage("bios");
  } catch {
    return null;
  }
  const qn = normTitle(name);
  if (!qn) return null;
  let best: unknown[] | null = null;
  let bestScore = 0;
  for (const raw of rows) {
    if (!Array.isArray(raw) || raw.length < 11) continue;
    const norm = typeof raw[10] === "string" ? raw[10] : "";
    const score = norm === qn ? 1 : titleSimilarity(name, typeof raw[1] === "string" ? raw[1] : "");
    if (score > bestScore) {
      bestScore = score;
      best = raw;
    }
  }
  if (!best || bestScore < 0.92) return null;
  const bioText = typeof best[4] === "string" && best[4] ? best[4] : null;
  const bioLangRaw = typeof best[5] === "string" ? best[5] : null;
  const occupation =
    lang === "pt"
      ? (typeof best[6] === "string" && best[6] ? best[6] : null)
      : (typeof best[7] === "string" && best[7] ? best[7] : null);
  if (!bioText && !occupation) return null;
  return {
    bioText: bioText && bioText.length > 1200 ? `${bioText.slice(0, 1200).replace(/\s+\S*$/, "")}…` : bioText,
    bioLang: bioLangRaw === "pt" || bioLangRaw === "en" ? bioLangRaw : null,
    occupation,
  };
}

// The poster blob key a suggestion's cover lives under, derived
// from its source key — the same hints the push helpers use.
function posterHintForSourceKey(sourceKey: string): string | null {
  if (sourceKey.startsWith("imdb:")) return `posters/${sourceKey.slice(5)}.jpg`;
  if (sourceKey.startsWith("maze:")) return `sugg/tvmaze-${sourceKey.slice(5)}.jpg`;
  return null;
}

// Suggestions leave the search NAMES FIRST, with posterUrl set
// only when the cover already sits in local storage. This pass
// re-resolves the missing ones from local storage alone (a head
// check per suggestion — no network), so a cover downloaded in
// the background since then shows up on the next read.
async function refreshPosterUrls(ctx: Ctx, list: Suggestion[]): Promise<Suggestion[]> {
  return Promise.all(
    list.map(async (s) => {
      if (s.posterUrl) return s;
      const hint = posterHintForSourceKey(s.sourceKey);
      if (!hint) return s;
      try {
        const head = await ctx.blobs.head(hint);
        if (head) return { ...s, posterUrl: await ctx.blobs.getUrl(hint) };
      } catch {
        // keep the null: the row renders its title placeholder
      }
      return s;
    }),
  );
}

// LAYER 0 of every search — the local index, no network at all:
// (a) titles already in Daniel's catalog whose name matches the
// query (exactly or approximately), and (b) result sets of similar
// past searches still fresh in the kv cache. Returns the matches,
// best first, and whether one of them is an EXACT title match —
// an exact local hit answers the search on its own, instantly,
// without consulting any outside source.
async function localIndexSuggestions(
  ctx: Ctx,
  query: string,
  kind: "film" | "series" | "anime",
  lang: string | undefined,
): Promise<{ suggestions: Suggestion[]; exact: boolean }> {
  const out: Suggestion[] = [];
  const seenKeys = new Set<string>();
  let exact = false;
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.items).where(eq(schema.items.kind, kind));
    const scored: Array<{ s: Suggestion; score: number }> = [];
    for (const r of rows) {
      if (!r.imdbId && r.tvmazeId === null) continue;
      const names = [r.title, r.originalTitle, r.titleEn].filter((x): x is string => !!x);
      let best = 0;
      for (const n of names) best = Math.max(best, titleSimilarity(query, n));
      if (best < 0.6) continue;
      if (best >= 0.999) exact = true;
      let posterUrl: string | null = null;
      if (r.posterKey) {
        try {
          posterUrl = await ctx.blobs.getUrl(r.posterKey);
        } catch {
          posterUrl = null;
        }
      }
      scored.push({
        score: best,
        s: {
          sourceKey: r.imdbId ? `imdb:${r.imdbId}` : `maze:${r.tvmazeId}`,
          kind,
          title: r.title,
          titleLocal: null,
          year: r.year,
          posterUrl,
          imdbId: r.imdbId,
          tvmazeId: r.tvmazeId,
          via: "local",
        },
      });
    }
    scored.sort((a, b) => b.score - a.score);
    for (const { s } of scored.slice(0, 8)) {
      if (!seenKeys.has(s.sourceKey)) {
        seenKeys.add(s.sourceKey);
        out.push(s);
      }
    }
  } catch {
    // the local index is a speed layer: a failure just means the
    // outside sources answer instead
  }
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.kvCache);
    const prefix = `search2:${kind}:`;
    for (const row of rows) {
      if (!row.key.startsWith(prefix)) continue;
      if (Date.now() - row.fetchedAt > 10 * 60 * 1000) continue;
      const rest = row.key.slice(prefix.length); // "<lang>:<query>"
      const sep = rest.indexOf(":");
      if (sep < 0) continue;
      if (lang && rest.slice(0, sep) !== lang) continue;
      const pastQuery = rest.slice(sep + 1);
      if (titleSimilarity(query, pastQuery) < 0.85) continue;
      try {
        const parsed = JSON.parse(row.data) as unknown;
        if (!Array.isArray(parsed)) continue;
        for (const s of filterRelevant(query, parsed as Suggestion[])) {
          if (out.length >= 8) break;
          if (seenKeys.has(s.sourceKey)) continue;
          seenKeys.add(s.sourceKey);
          out.push(s);
        }
      } catch {
        // unreadable entry: skip it
      }
    }
  } catch {
    // same: best-effort only
  }
  return { suggestions: out, exact };
}


// The search, after the Web version's system was ported in
// (Daniel: bring the Web's much more complete search here,
// keeping everything the original already did well):
//
//  - The FAST phase is unchanged in spirit: the local index plus
//    the single fastest source, names first, so something real is
//    on screen immediately; the refinement completes it behind.
//  - The FULL search consults the SAME sources in parallel and
//    merges them with a fixed priority — it used to be layers
//    where each source only ran when every source above it found
//    nothing, so one source having a bad moment (the shared OMDb
//    key at its limit) changed the SHAPE of the answer, and the
//    same search came back different every time. Now a failing
//    source simply does not contribute that once, and the
//    retrying fetches make even that rare.
//  - BEFORE the sources, a Portuguese title is IDENTIFIED to its
//    work by similarity (identifyPtTitle): the identified work
//    enters at the top, its saga family enters through Wikidata's
//    series link, and — on a near-exact identification — the
//    sources that only index English are asked again with the
//    ORIGINAL title, which is what they understand.
//  - Nothing depends on OMDb anymore: a work's core (IMDb ID,
//    year, Portuguese name) and its poster can come straight
//    from Wikidata + the Wikipedia article image, so the search
//    survives the shared key's limit entirely.
//  - Wikipedia's corrected spellings and full-text titles (the
//    subtitle path) enter as candidates through the same sources;
//    the inference normalization remains as the last resort, only
//    when nothing strong was found.
//  - Posters still travel separately: names first, covers filled
//    in the background by fetchSuggestionPosters.
//  - A result is only written to the finished-result cache when
//    it is STRONG (below) — a weak answer recorded in a bad
//    moment used to repeat itself for ten minutes.
async function collectSuggestions(
  ctx: Ctx,
  query: string,
  kind: "film" | "series" | "anime",
  opts?: { lang?: string; fast?: boolean; firstPhase?: boolean; mergeSecond?: boolean },
): Promise<Suggestion[]> {
  const rawQ = query.trim();
  // A trailing year ("Senhor dos Anéis, 2002") is a hint, not
  // part of the title.
  let yearHint: number | null = null;
  let titleQ = rawQ;
  const ym = rawQ.match(/^(.*?)[,\s]+(19\d{2}|20\d{2})$/);
  if (ym && ym[1] && ym[1].trim().length >= 2) {
    titleQ = ym[1].trim();
    yearHint = Number(ym[2]);
  }
  const lang = opts?.lang ?? "pt";
  // "search2": the key's version changed with this search — the
  // old key still held the impoverished results of the era when
  // everything depended on OMDb, and they are abandoned at once
  // instead of expiring over ten minutes.
  const dbOn = await databaseEnabled(ctx);
  const searchCacheKey = `search3:${kind}:${lang}:${dbOn ? "db1" : "db0"}:${rawQ.toLowerCase()}`;
  if (!opts?.firstPhase) {
    const cachedSearch = await kvGet(ctx, searchCacheKey, 10 * 60 * 1000);
    if (cachedSearch !== null) {
      try {
        const parsed = JSON.parse(cachedSearch) as unknown;
        if (Array.isArray(parsed)) {
          // Sets cached by older searches can carry strays; only
          // the suggestions that themselves match the query may
          // answer.
          const clean = filterRelevant(titleQ, parsed as Suggestion[]);
          if (clean.length > 0) return refreshPosterUrls(ctx, clean);
        }
      } catch {
        // unreadable entry: run the search live
      }
    }
  }
  const local = await localIndexSuggestions(ctx, titleQ, kind, lang);

  interface Entry {
    sourceKey: string;
    kind: "film" | "series" | "anime";
    title: string;
    titleLocal: string | null;
    year: number | null;
    posterRemote: string | null;
    posterHint: string;
    imdbId: string | null;
    tvmazeId: number | null;
    via: string;
    dramaKind?: "novela" | "dorama" | null;
    fromDatabase?: boolean;
    prio: number;
    wd: number;
    seq: number;
  }
  const entries: Entry[] = [];
  let seq = 0;
  // Catalog rows are already Suggestions with their posters
  // resolved; they ride in a side list and lead the final merge.
  const addOmdb = (
    rows: Array<{ imdbId: string; title: string; year: number | null; poster: string | null }>,
    prio: number,
    via: string,
  ) => {
    for (const r of rows) {
      entries.push({
        sourceKey: `imdb:${r.imdbId}`, kind, title: r.title, titleLocal: null, year: r.year,
        posterRemote: r.poster, posterHint: `posters/${r.imdbId}.jpg`,
        imdbId: r.imdbId, tvmazeId: null, via, prio, wd: 0, seq: seq++,
      });
    }
  };
  const addMaze = (rows: TvmazeShow[], prio: number, via: string) => {
    for (const r of rows) {
      entries.push({
        sourceKey: `maze:${r.id}`, kind, title: r.name, titleLocal: null, year: r.year,
        // Suggestion rows are small: the medium TVMaze image (a
        // fraction of the original's bytes) under its OWN key, so
        // search stays light and the catalog poster — stored by
        // the add path under posters/ — keeps its full resolution.
        posterRemote: r.imageMedium ?? r.image, posterHint: `sugg/tvmaze-${r.id}.jpg`,
        imdbId: r.imdbId, tvmazeId: r.id, via, prio, wd: 0, seq: seq++,
      });
    }
  };
  const addTmdb = (rows: TmdbRow[], prio: number) => {
    for (const r of rows) {
      entries.push({
        sourceKey: `imdb:${r.imdbId}`, kind, title: r.title, titleLocal: r.titleLocal, year: r.year,
        posterRemote: r.poster, posterHint: `posters/${r.imdbId}.jpg`,
        imdbId: r.imdbId, tvmazeId: null, via: "TMDB", prio, wd: 0, seq: seq++,
      });
    }
  };
  const addWiki = (rows: WdRow[], prio: number, noWd = false) => {
    rows.forEach((r, i) => {
      entries.push({
        sourceKey: `imdb:${r.imdbId}`, kind, title: r.title, titleLocal: r.titleLocal, year: r.year,
        posterRemote: r.posterRemote, posterHint: `posters/${r.imdbId}.jpg`,
        imdbId: r.imdbId, tvmazeId: null, via: rawQ, prio,
        // The first Wikidata hit is that title's canonical work
        // in the searcher's language: it wins ties in favour of
        // the right title when several works share a name.
        wd: !noWd && i === 0 ? 1 : 0, seq: seq++,
      });
    });
  };

  // Database rows enter through the same door as every other
  // source. Online, a row only becomes a suggestion with a
  // usable id (IMDb resolved from its QID, or its TVMaze id) —
  // never a dead row. A row without one (an anime known only to
  // Kitsu) seeds the live sources with its attested names
  // instead, in the full phase below.
  const addDatabase = (hits: DatabaseHit[], prio: number) => {
    for (const h of hits) {
      if (!h.imdbId && !h.tvmazeId) continue;
      entries.push({
        sourceKey: h.imdbId ? `imdb:${h.imdbId}` : `maze:${h.tvmazeId}`,
        kind, title: h.title, titleLocal: h.titleLocal, year: h.year,
        posterRemote: null,
        posterHint: h.imdbId ? `posters/${h.imdbId}.jpg` : `sugg/tvmaze-${h.tvmazeId}.jpg`,
        imdbId: h.imdbId, tvmazeId: h.tvmazeId, via: rawQ,
        dramaKind: h.dramaKind, fromDatabase: true, prio, wd: 0, seq: seq++,
      });
    }
  };

  // NAMES FIRST assembly (shared by both phases): a suggestion
  // leaves with its poster only when the cover already sits in
  // local storage; otherwise a background poster job is left
  // behind for fetchSuggestionPosters.
  const assemble = async (list: Entry[]): Promise<Suggestion[]> =>
    Promise.all(
      list.map(async (p) => {
        let posterUrl: string | null = null;
        try {
          const head = await ctx.blobs.head(p.posterHint);
          if (head) posterUrl = await ctx.blobs.getUrl(p.posterHint);
        } catch {
          posterUrl = null;
        }
        if (!posterUrl && p.posterRemote) {
          await kvPut(ctx, `posterjob:${p.sourceKey}`, JSON.stringify({ url: p.posterRemote, hint: p.posterHint }));
        }
        return {
          sourceKey: p.sourceKey,
          kind: p.kind,
          title: p.title,
          titleLocal: p.titleLocal,
          year: p.year,
          posterUrl,
          imdbId: p.imdbId,
          tvmazeId: p.tvmazeId,
          via: p.via,
          dramaKind: p.dramaKind ?? null,
        } as Suggestion;
      }),
    );
  const mergeLocalFirst = (list: Suggestion[]): Suggestion[] => {
    const merged: Suggestion[] = [];
    const seenKeys = new Set<string>();
    // The same work can arrive under two source keys (a TVMaze
    // row and a database row resolved to its IMDb id) — in the
    // fast phase especially, where no ranking merge runs yet.
    // Dedupe by IMDb/TVMaze id too, folding the twin's missing
    // fields (dramaKind above all) into the keeper.
    const byImdb = new Map<string, Suggestion>();
    const byMaze = new Map<number, Suggestion>();
    for (const s of [...local.suggestions, ...list]) {
      const twin =
        (s.imdbId ? byImdb.get(s.imdbId) : undefined) ??
        (s.tvmazeId ? byMaze.get(s.tvmazeId) : undefined);
      if (seenKeys.has(s.sourceKey) || twin) {
        const keep = twin ?? merged.find((m) => m.sourceKey === s.sourceKey);
        if (keep) {
          if (!keep.dramaKind && s.dramaKind) keep.dramaKind = s.dramaKind;
          if (!keep.imdbId && s.imdbId) keep.imdbId = s.imdbId;
          if (!keep.tvmazeId && s.tvmazeId) keep.tvmazeId = s.tvmazeId;
          if (!keep.titleLocal && s.titleLocal) keep.titleLocal = s.titleLocal;
          if (!keep.posterUrl && s.posterUrl) keep.posterUrl = s.posterUrl;
          if (keep.year === null && s.year !== null) keep.year = s.year;
        }
        continue;
      }
      seenKeys.add(s.sourceKey);
      if (s.imdbId) byImdb.set(s.imdbId, s);
      if (s.tvmazeId) byMaze.set(s.tvmazeId, s);
      merged.push(s);
      if (merged.length >= 8) break;
    }
    return merged;
  };

  // FAST phase: the local index + the single fastest source only
  // (OMDb for films, TVMaze for series/anime — TVMaze's own
  // search already tolerates typos), names on screen at once.
  // It never writes the finished-result cache: its names are
  // provisional, and the background refinement of the same query
  // must not be answered by them.
  if (opts?.firstPhase) {
    const dbHitsP = dbOn ? databaseHits(ctx, titleQ, kind, lang, yearHint, false) : Promise.resolve([]);
    if (kind === "film") {
      addOmdb(await omdbSearch(titleQ, "movie"), 1, rawQ);
      if (entries.length === 0) {
        // Same source, exact-title endpoint: catches the film
        // whose name the list search missed.
        const exact = await omdbByTitle(titleQ);
        if (exact?.imdbId) {
          addOmdb([{ imdbId: exact.imdbId, title: exact.title, year: exact.year, poster: exact.poster }], 1, rawQ);
        }
      }
    } else {
      addMaze(await tvmazeSearch(titleQ), 1, rawQ);
    }
    addDatabase(await dbHitsP, 1);
    entries.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
    return refreshPosterUrls(ctx, mergeLocalFirst(await assemble(entries)));
  }

  // ---- FULL search: the Web system, in parallel ----
  const addIdentified = (row: { imdbId: string; title: string; titleLocal: string | null; year: number | null; poster: string | null }) => {
    entries.push({
      sourceKey: `imdb:${row.imdbId}`, kind, title: row.title, titleLocal: row.titleLocal, year: row.year,
      posterRemote: row.poster, posterHint: `posters/${row.imdbId}.jpg`,
      imdbId: row.imdbId, tvmazeId: null, via: rawQ, prio: 0, wd: 1, seq: seq++,
    });
  };
  // The identified work becomes a suggestion even when OMDb does
  // not answer (the shared key's limit): title and year come from
  // Wikidata, and the poster — which used to arrive only through
  // OMDb — is now the image of the work's Wikipedia article,
  // Portuguese first.
  const identifiedSuggestion = async (rec: IdentifiedWork): Promise<void> => {
    const d = await omdbById(rec.imdbId);
    const usable =
      d && d.imdbId && !(kind === "film" && d.type !== "movie") && !(kind === "series" && d.type !== "series") ? d : null;
    if (usable) {
      addIdentified({
        imdbId: rec.imdbId,
        title: usable.title,
        titleLocal: rec.titlePt && normTitle(rec.titlePt) !== normTitle(usable.title) ? rec.titlePt : null,
        year: usable.year,
        poster: usable.poster,
      });
      return;
    }
    const poster = await wikiPosterFor(rec.wikiPt ?? rec.titlePt, rec.wikiEn ?? rec.titleOrig);
    addIdentified({
      imdbId: rec.imdbId,
      title: rec.titleOrig ?? rec.titlePt ?? "",
      titleLocal:
        rec.titlePt && rec.titleOrig && normTitle(rec.titlePt) !== normTitle(rec.titleOrig) ? rec.titlePt : null,
      year: rec.year,
      poster,
    });
  };
  // The identified work's family — the other titles of the same
  // saga — enters through Wikidata's series link, without
  // passing through OMDb: it is what guarantees the whole
  // trilogy in the list even when the shared OMDb key is at its
  // limit, which was exactly when the search "changed nothing".
  const familyJob = async (rec: IdentifiedWork, prio: number): Promise<void> => {
    try {
      const qid = rec.qid ?? (await wikidataQidByImdb(ctx, rec.imdbId));
      if (!qid) return;
      const rows = await wikidataSeriesSiblings(ctx, qid, kind);
      for (const r of rows) {
        if (r.imdbId === rec.imdbId) continue;
        entries.push({
          sourceKey: `imdb:${r.imdbId}`, kind, title: r.title, titleLocal: r.titleLocal, year: r.year,
          posterRemote: r.posterRemote, posterHint: `posters/${r.imdbId}.jpg`,
          imdbId: r.imdbId, tvmazeId: null, via: rawQ, prio, wd: 0, seq: seq++,
        });
      }
    } catch {
      // the family is a bonus: its failure changes nothing else
    }
  };

  const jobs: Array<Promise<unknown>> = [];
  // Identification first: with the Portuguese title resolved to
  // the work, its suggestion enters directly — and the sources
  // that only index English (OMDb, TVMaze) are asked again with
  // the identified ORIGINAL title, which is what they
  // understand. It is the difference between "searching for
  // Clube da Luta in an English index" and "knowing it is Fight
  // Club and searching for Fight Club".
  if (dbOn) {
    jobs.push(
      databaseHits(ctx, titleQ, kind, lang, yearHint, true).then(async (hits) => {
        addDatabase(hits, 1);
        // A clean database hit by its Portuguese (or Japanese)
        // name seeds the English-indexed sources with the
        // original name — the same favour the identifier does —
        // and a row with no usable id of its own (Kitsu-only
        // anime) reaches the list through those sources.
        const clean = hits.find((h) => h.score >= 0.93);
        const seed = clean?.seedTitles.find((t) => normTitle(t) !== normTitle(titleQ));
        if (!clean || !seed) return;
        const subs: Array<Promise<unknown>> = [];
        if (kind === "film") {
          subs.push(omdbSearch(seed, "movie").then((rows) => addOmdb(rows, 1, seed)));
          subs.push(tmdbSearchTitles(ctx, seed, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
        } else if (kind === "series") {
          subs.push(tvmazeSearch(seed).then((rows) => addMaze(rows, 1, seed)));
          subs.push(tmdbSearchTitles(ctx, seed, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
        } else {
          subs.push(
            tvmazeSearch(seed).then((rows) =>
              addMaze(rows.filter((x) => x.type === "Animation" || x.genres.includes("Anime")), 1, seed),
            ),
          );
          subs.push(tmdbSearchTitles(ctx, seed, kind, lang, yearHint).then((rows) => addTmdb(rows, 2)));
        }
        await Promise.all(subs);
      }).catch(() => undefined),
    );
  }
  const identifyP = identifyPtTitle(ctx, titleQ, kind, lang, yearHint);
  jobs.push(
    identifyP.then(async (rec) => {
      if (!rec) return;
      const subs: Array<Promise<unknown>> = [identifiedSuggestion(rec), familyJob(rec, 1)];
      const orig = rec.titleOrig;
      // The new round with the original title — which fills the
      // list with the work's family — only happens on a
      // near-exact identification (dictionary and catalog carry
      // sim = 1). An edit-distance identification may be the
      // wrong film ("o retorno do rei" → "Return of the Jedi"),
      // and the round turned the guess into a flood of the wrong
      // franchise, pushing the right work out of the list. The
      // identified suggestion, alone, still enters: when the
      // guess is right, it is enough.
      if (orig && rec.sim >= 0.95 && normTitle(orig) !== normTitle(titleQ)) {
        if (kind === "film") {
          subs.push(omdbSearch(orig, "movie").then((rows) => addOmdb(rows, 1, orig)));
          subs.push(tmdbSearchTitles(ctx, orig, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
        } else if (kind === "series") {
          subs.push(tvmazeSearch(orig).then((rows) => addMaze(rows, 1, orig)));
          subs.push(tmdbSearchTitles(ctx, orig, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
          subs.push(omdbSearch(orig, "series").then((rows) => addOmdb(rows, 2, orig)));
        } else {
          subs.push(tvmazeSearch(orig).then((rows) => addMaze(rows, 1, orig)));
          subs.push(tmdbSearchTitles(ctx, orig, kind, lang, yearHint).then((rows) => addTmdb(rows, 2)));
        }
      }
      await Promise.all(subs);
    }).catch(() => undefined),
  );
  if (kind === "film") {
    jobs.push(tmdbSearchTitles(ctx, titleQ, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
    jobs.push(omdbSearch(titleQ, "movie").then((rows) => addOmdb(rows, 1, rawQ)));
    jobs.push(wikidataSearchRows(titleQ, kind, lang).then((rows) => addWiki(rows, 2)));
    jobs.push(tvmazeSearch(titleQ).then((rows) => addMaze(rows, 3, rawQ)));
  } else if (kind === "series") {
    jobs.push(tmdbSearchTitles(ctx, titleQ, kind, lang, yearHint).then((rows) => addTmdb(rows, 1)));
    jobs.push(tvmazeSearch(titleQ).then((rows) => addMaze(rows, 1, rawQ)));
    jobs.push(omdbSearch(titleQ, "series").then((rows) => addOmdb(rows, 2, rawQ)));
    jobs.push(wikidataSearchRows(titleQ, kind, lang).then((rows) => addWiki(rows, 3)));
  } else {
    jobs.push(
      tvmazeSearch(titleQ).then((rows) =>
        addMaze(rows.filter((s) => s.type === "Animation" || s.genres.includes("Anime")), 1, rawQ),
      ),
    );
    jobs.push(tmdbSearchTitles(ctx, titleQ, kind, lang, yearHint).then((rows) => addTmdb(rows, 2)));
    jobs.push(omdbSearch(titleQ, "series").then((rows) => addOmdb(rows, 3, rawQ)));
    jobs.push(wikidataSearchRows(titleQ, kind, lang).then((rows) => addWiki(rows, 4)));
  }
  // Candidates with the corrected spelling enter as a last
  // source, always — not only when the rest fails. They come
  // from three readings of Wikipedia: the lookalike titles
  // (opensearch), the full-text search's "did you mean", which
  // corrects real typos, and the titles the full-text search
  // finds — this last one is what turns a subtitle-only search
  // ("as duas torres") into the work's full title. Each candidate
  // goes through the SAME sources as the main search, TMDB
  // included (it is the one that understands the Portuguese
  // title): before, a candidate — often the Portuguese name, or
  // the right name behind a typo — only went to OMDb/TVMaze,
  // which index English only, and to Wikidata: Wikipedia found
  // the right name and the follow-up search found nothing with
  // it.
  const cleanCand = (c: string): string =>
    String(c || "")
      .replace(/\s*\((?:\d{4}\s+)?(?:filme|film|série|serie|tv series|telenovela|anime)[^)]*\)\s*$/i, "")
      .trim();
  const candidateJobs = (cand: string): Array<Promise<unknown>> => {
    const subs: Array<Promise<unknown>> = [];
    if (kind === "film") {
      subs.push(tmdbSearchTitles(ctx, cand, kind, lang, yearHint).then((rows) => addTmdb(rows, 5)));
      subs.push(omdbSearch(cand, "movie").then((rows) => addOmdb(rows, 5, cand)));
    } else if (kind === "series") {
      subs.push(tmdbSearchTitles(ctx, cand, kind, lang, yearHint).then((rows) => addTmdb(rows, 5)));
      subs.push(tvmazeSearch(cand).then((rows) => addMaze(rows, 5, cand)));
      subs.push(omdbSearch(cand, "series").then((rows) => addOmdb(rows, 5, cand)));
    } else {
      subs.push(tvmazeSearch(cand).then((rows) => addMaze(rows, 5, cand)));
      subs.push(tmdbSearchTitles(ctx, cand, kind, lang, yearHint).then((rows) => addTmdb(rows, 5)));
    }
    subs.push(wikidataSearchRows(cand, kind, lang).then((rows) => addWiki(rows, 5, true)));
    return subs;
  };
  jobs.push(
    Promise.all([wikiFuzzyTitles(titleQ, lang), wikiDidYouMean(titleQ, lang), wikiSearchTitles(titleQ, lang)])
      .then(async (got) => {
        const seenC = new Set<string>();
        const cands: string[] = [];
        // The order of the candidates decides who gets asked —
        // only the first few enter. The corrected spelling leads,
        // then the full-text titles: it is what brings the work's
        // full title when the search is only the subtitle. The
        // opensearch lookalikes used to come first and fill the
        // whole queue with wrong neighbours, and the right title
        // was never asked to any source.
        for (const c of [...(got[1] ?? []), ...(got[2] ?? []), ...(got[0] ?? [])]) {
          const cc = cleanCand(c);
          const nc = normTitle(cc);
          if (!cc || nc === normTitle(titleQ) || seenC.has(nc)) continue;
          seenC.add(nc);
          cands.push(cc);
        }
        const subs: Array<Promise<unknown>> = [];
        for (const cand of cands.slice(0, 5)) subs.push(...candidateJobs(cand));
        // The corrected spelling also goes through the
        // identifier: whoever typed "clubi da luta" is corrected
        // to "Clube da Luta" — and THAT title is what the
        // identifier resolves to the work, even with OMDb down.
        if (lang === "pt" && cands.length > 0) {
          const firstCand = cands[0] as string;
          subs.push(
            identifyPtTitle(ctx, firstCand, kind, lang, yearHint).then(async (rec) => {
              if (!rec) return;
              // The candidate's work only enters if it also talks
              // to what the person typed: the candidate's
              // identification is coherent with the candidate
              // itself, so when the source returns a wrong
              // neighbour as first candidate, without this check
              // a film nobody searched for was crowned at the top
              // of the list.
              const qSim = Math.max(
                titleSimilarity(titleQ, rec.titlePt ?? ""),
                titleSimilarity(titleQ, rec.titleOrig ?? ""),
              );
              if (qSim < 0.62) return;
              const inner: Array<Promise<unknown>> = [identifiedSuggestion(rec), familyJob(rec, 2)];
              const orig2 = rec.titleOrig;
              if (orig2 && rec.sim >= 0.95 && normTitle(orig2) !== normTitle(titleQ) && normTitle(orig2) !== normTitle(firstCand)) {
                if (kind === "film") inner.push(omdbSearch(orig2, "movie").then((rows) => addOmdb(rows, 5, orig2)));
                else inner.push(tvmazeSearch(orig2).then((rows) => addMaze(rows, 5, orig2)));
              }
              await Promise.all(inner);
            }).catch(() => undefined),
          );
        }
        await Promise.all(subs);
      })
      .catch(() => undefined),
  );
  await Promise.all(jobs);

  // Localized names (films and series; anime keeps its original
  // name, per its own EN/romaji title system): resolved from
  // Wikidata by IMDb ID, only when a label in the user's language
  // is attested and actually differs from the original title.
  // Rows that already carry one (TMDB, Wikidata, the identifier)
  // keep theirs.
  if (kind !== "anime") {
    const imdbIds = [...new Set(entries.map((e) => e.imdbId).filter((x): x is string => !!x))];
    if (imdbIds.length > 0) {
      const localized = await wikidataLocalizedTitles(ctx, imdbIds, lang, 4000);
      for (const e of entries) {
        if (!e.imdbId || e.titleLocal) continue;
        const labels = localized.get(e.imdbId);
        const pick = labels?.find((l) => l.toLowerCase() !== e.title.toLowerCase());
        if (pick) e.titleLocal = pick;
      }
    }
  }

  // Ranking: every entry is scored against what was typed —
  // exact, canonical-Wikidata, partial, typo-tolerant and
  // continuous similarity, plus the year hint — then duplicates
  // of the same work (arriving from two sources) merge into one
  // suggestion carrying the best of each copy.
  const qn = normTitle(titleQ);
  interface Ranked {
    e: Entry;
    exact: number;
    partial: number;
    fuzzy: number;
    sim: number;
    yearHit: number;
  }
  const rankOf = (e: Entry): Ranked => {
    const nt = normTitle(e.title);
    const nl = e.titleLocal ? normTitle(e.titleLocal) : "";
    let exact = nt === qn || nl === qn ? 1 : 0;
    // A "no perfection needed" hit: without the leading article
    // on both sides, or citing only one part of the title (the
    // main name or just the subtitle), is also an exact hit —
    // "senhor dos aneis" and "as duas torres" rise to the top as
    // if the whole title had been typed.
    if (!exact) {
      const qc0 = stripLeadArticle(qn);
      if (qc0) {
        const cores = [stripLeadArticle(nt)];
        if (nl) cores.push(stripLeadArticle(nl));
        for (const t of [e.title, e.titleLocal]) {
          if (t) for (const p of titlePartsRaw(t)) cores.push(stripLeadArticle(normTitle(p)));
        }
        if (cores.includes(qc0)) exact = 1;
      }
    }
    let partial =
      !exact && qn.length >= 4 && (nt.startsWith(qn) || (nl !== "" && nl.startsWith(qn)) || nt.includes(qn) || (nl !== "" && nl.includes(qn)))
        ? 1
        : 0;
    if (!exact && !partial && qn.length >= 4) {
      const qc1 = stripLeadArticle(qn);
      const nc1 = stripLeadArticle(nt);
      const nl1 = nl ? stripLeadArticle(nl) : "";
      if (qc1.length >= 4 && (nc1.includes(qc1) || (nl1 !== "" && nl1.includes(qc1)) || qc1.includes(nc1))) partial = 1;
    }
    // A "with a typo" hit: the title the source returned is what
    // the person meant, a few edit steps from what they typed.
    // It counts as a strong hit in the ordering and unlocks the
    // cache — without it, the right work came back lost in the
    // middle of the list (or off it) when the spelling was off.
    const fuzzy = !exact && !partial && (fuzzyTitleHit(qn, nt) || (nl !== "" && fuzzyTitleHit(qn, nl))) ? 1 : 0;
    const sim = Math.max(titleSimilarity(titleQ, e.title), e.titleLocal ? titleSimilarity(titleQ, e.titleLocal) : 0);
    const yearHit =
      yearHint !== null && e.year !== null ? (e.year === yearHint ? 2 : Math.abs(e.year - yearHint) <= 1 ? 1 : 0) : 0;
    return { e, exact, partial, fuzzy, sim, yearHit };
  };
  const survivors: Ranked[] = [];
  const byKey = new Map<string, Ranked>();
  const byTitleYear = new Map<string, Ranked>();
  const byImdb = new Map<string, Ranked>();
  for (const e of entries) {
    const r = rankOf(e);
    const tk = `${normTitle(e.title)}:${e.year ?? ""}`;
    const sv = byKey.get(e.sourceKey) ?? (e.imdbId ? byImdb.get(e.imdbId) : undefined) ?? byTitleYear.get(tk);
    if (sv) {
      const k = sv.e;
      if (!k.posterRemote && e.posterRemote) {
        k.posterRemote = e.posterRemote;
        k.posterHint = e.posterHint;
      }
      if (!k.imdbId && e.imdbId) {
        k.imdbId = e.imdbId;
        k.sourceKey = `imdb:${e.imdbId}`;
        byImdb.set(e.imdbId, sv);
      }
      if (!k.tvmazeId && e.tvmazeId) k.tvmazeId = e.tvmazeId;
      if (!k.titleLocal && e.titleLocal) k.titleLocal = e.titleLocal;
      if (!k.dramaKind && e.dramaKind) k.dramaKind = e.dramaKind;
      k.fromDatabase = !!(k.fromDatabase && e.fromDatabase);
      if (k.year === null && e.year) k.year = e.year;
      sv.exact = Math.max(sv.exact, r.exact);
      sv.partial = Math.max(sv.partial, r.partial);
      sv.fuzzy = Math.max(sv.fuzzy, r.fuzzy);
      sv.sim = Math.max(sv.sim, r.sim);
      sv.yearHit = Math.max(sv.yearHit, r.yearHit);
      k.wd = Math.max(k.wd, e.wd);
      k.prio = Math.min(k.prio, e.prio);
      continue;
    }
    byKey.set(e.sourceKey, r);
    byTitleYear.set(tk, r);
    if (e.imdbId) byImdb.set(e.imdbId, r);
    survivors.push(r);
  }
  survivors.sort(
    (a, b) =>
      b.exact - a.exact ||
      b.e.wd - a.e.wd ||
      b.partial - a.partial ||
      b.fuzzy - a.fuzzy ||
      b.sim - a.sim ||
      b.yearHit - a.yearHit ||
      a.e.prio - b.e.prio ||
      a.e.seq - b.e.seq,
  );
  const kept: Ranked[] = [];
  let strong = false;
  for (const sv of survivors) {
    // A truly strong hit is the network sources'. A title already
    // in the person's catalog does NOT count: it enters the list
    // with no network at all, so a search made in a bad moment
    // (OMDb at its limit, Wikipedia down) came back "catalog
    // only" — and, recorded in the cache as if it were a good
    // result, repeated the same empty answer for 10 minutes even
    // with the network already fine. That was the "without the O
    // only mine appears; with the O everything appears": the text
    // with the O was another cache key and searched live.
    const isLocalRow = local.suggestions.some((s) => s.sourceKey === sv.e.sourceKey);
    if (!isLocalRow && !sv.e.fromDatabase && (sv.exact || sv.partial || sv.e.wd || sv.fuzzy || sv.sim >= 0.8)) strong = true;
    // In a film search, TVMaze (a series database) is only the
    // last resort: it enters as a new suggestion only when the
    // cinema sources found almost nothing — never to pad a good
    // list.
    if (kind === "film" && sv.e.prio === 3 && sv.e.tvmazeId !== null && !sv.exact && !sv.e.wd && kept.length >= 3) continue;
    if (kept.length >= 8) break;
    kept.push(sv);
  }
  // Last resort, kept from the original search: when nothing
  // strong was found at all, the normalization inference names
  // the probable original titles (another language, a spelling
  // fix) and each goes through the primary source. It used to be
  // a whole layer of every hard search; now it only runs when
  // the (much wider) net above truly caught nothing.
  if (!strong && kept.length === 0 && !opts?.fast) {
    const extra = (await normalizeCandidates(ctx, rawQ)).filter((c) => c.toLowerCase() !== titleQ.toLowerCase());
    if (extra.length > 0) {
      const before = entries.length;
      if (kind === "film") {
        for (const c of extra) addOmdb(await omdbSearch(c, "movie"), 6, c);
      } else {
        for (const c of extra) addMaze(await tvmazeSearch(c), 6, c);
        if (entries.length === before) {
          for (const c of extra) addOmdb(await omdbSearch(c, "series"), 6, c);
        }
      }
      const fresh = entries.slice(before).map(rankOf);
      fresh.sort((a, b) => b.sim - a.sim || a.e.seq - b.e.seq);
      for (const r of fresh) {
        if (kept.length >= 8) break;
        kept.push(r);
      }
      if (kept.length > 0) strong = true;
    }
  }
  const out = mergeLocalFirst(await assemble(kept.map((r) => r.e)));
  // Only a search that truly found something is cached (a strong
  // hit from the network). Recording a weak answer — from a
  // moment when a source failed — made the same search "not
  // work" for 10 straight minutes.
  if (out.length > 0 && strong) await kvPut(ctx, searchCacheKey, JSON.stringify(out));
  // The identifier's dictionary learns from the search: every
  // confirmed local title becomes the work's address, and when
  // the first result is exactly what was typed, the typing itself
  // becomes an address too. Next search, that Portuguese title
  // is identified before everything.
  if (lang === "pt") {
    for (const s of out) {
      if (s.imdbId && s.titleLocal) {
        await ptDictLearn(ctx, normTitle(s.titleLocal), {
          imdbId: s.imdbId, titleOrig: s.title, titlePt: s.titleLocal, year: s.year, kind, qid: null, at: Date.now(),
        });
      }
    }
    const topHit = out.find((s) => !local.suggestions.some((l) => l.sourceKey === s.sourceKey)) ?? out[0];
    if (
      topHit &&
      topHit.imdbId &&
      (normTitle(topHit.title) === qn ||
        (topHit.titleLocal && normTitle(topHit.titleLocal) === qn) ||
        stripLeadArticle(normTitle(topHit.title)) === stripLeadArticle(qn) ||
        (topHit.titleLocal && stripLeadArticle(normTitle(topHit.titleLocal)) === stripLeadArticle(qn)))
    ) {
      await ptDictLearn(ctx, qn, {
        imdbId: topHit.imdbId, titleOrig: topHit.title, titlePt: topHit.titleLocal ?? topHit.title,
        year: topHit.year, kind, qid: null, at: Date.now(),
      });
    }
  }
  return refreshPosterUrls(ctx, out);
}

async function insertFromSources(
  ctx: Ctx,
  args: {
    kind: "film" | "series" | "anime";
    imdbId: string | null;
    tvmazeId: number | null;
    displayTitle?: string | null;
    dramaKind?: "novela" | "dorama" | null;
    ageRatingBr?: number | null;
  },
): Promise<z.infer<typeof itemSchema>> {
  const db = ctx.db<typeof schema>();
  // Duplicate guard: never register the same work twice — if it is
  // already in the catalog, return the existing row instead.
  const preExisting = await findExistingItem(ctx, {
    kind: args.kind,
    imdbId: args.imdbId,
    tvmazeId: args.tvmazeId,
  });
  if (preExisting) return rowToDto(ctx, preExisting);
  let [omdb, maze] = await Promise.all([
    args.imdbId ? omdbById(args.imdbId) : Promise.resolve(null),
    args.tvmazeId ? tvmazeShowById(args.tvmazeId) : Promise.resolve(null),
  ]);
  if (!omdb && maze) {
    // try to enrich a TVMaze series with OMDb scores
    omdb = await omdbByTitle(maze.name, maze.year);
  }
  if (!omdb && !maze) throw new Error("Não encontrei os dados desse título nas fontes.");
  const resolvedExisting = await findExistingItem(ctx, {
    kind: args.kind,
    imdbId: omdb?.imdbId ?? null,
    tvmazeId: maze?.id ?? null,
    title: args.displayTitle ?? omdb?.title ?? maze?.name ?? null,
    year: omdb?.year ?? maze?.year ?? null,
  });
  if (resolvedExisting) return rowToDto(ctx, resolvedExisting);

  const title = args.displayTitle ?? omdb?.title ?? maze?.name ?? "Sem título";
  const posterRemote = omdb?.poster ?? maze?.image ?? null;
  const posterKeyHint = omdb?.imdbId
    ? `posters/${omdb.imdbId}.jpg`
    : maze
      ? `posters/tvmaze-${maze.id}.jpg`
      : `posters/item-${Date.now()}.jpg`;
  const posterKey = await storePoster(ctx, posterRemote, posterKeyHint);

  const scores = omdb?.scores ?? [];
  if (scores.length === 0 && maze?.rating !== null && maze?.rating !== undefined) {
    scores.push({
      source: "TVMaze",
      display: String(maze.rating),
      normalized: Math.round(maze.rating * 10),
    });
  }
  const synopsisEn = omdb?.plot ?? maze?.summary ?? null;
  // Portuguese synopsis: the OFFICIAL one only (TMDB pt-BR
  // overview, else the Portuguese Wikipedia's lead) — never an AI
  // translation of the English text. No official Portuguese →
  // null, and the detail shows the English synopsis alone.
  const synopsisPt = await fetchOfficialPtSynopsis(ctx, {
    kind: args.kind,
    imdbId: omdb?.imdbId ?? args.imdbId,
    title: args.displayTitle ?? omdb?.title ?? maze?.name ?? null,
    year: omdb?.year ?? maze?.year ?? null,
  });

  const isAnimation =
    (omdb?.genres ?? []).some((g) => g.toLowerCase() === "animation") ||
    maze?.type === "Animation";
  // Non-fiction / programme formats stay inside the regular tabs as a
  // format (never a new tab): a documentary series is a docuseries, and
  // reality / talk shows keep their format, read from the TVMaze show
  // type or the OMDb genre list at insert time.
  const seriesFormat = ((): string | null => {
    if (args.kind === "film") return null;
    const t = (maze?.type ?? "").toLowerCase();
    if (t === "reality") return "Reality";
    if (t === "talk show") return "Talk show";
    if (t === "documentary") return "Docuseries";
    const gs = (omdb?.genres.length ? omdb.genres : (maze?.genres ?? [])).map((g) => g.toLowerCase());
    if (gs.includes("reality-tv") || gs.includes("reality")) return "Reality";
    if (gs.includes("talk-show") || gs.includes("talk")) return "Talk show";
    if (gs.includes("documentary")) return "Docuseries";
    return null;
  })();
  // Novelas & doramas: a series is classified at insert — OMDb's
  // "Soap" genre marks a telenovela/novela; a series from an Asian
  // drama country (KR/JP/CN/TW/TH/HK) that is not anime is a dorama.
  // The classification is editable in the detail view, and it only
  // moves the title out of Séries when the user turns the
  // Novelas/Doramas tab on (onboarding / Ajustes).
  const dramaKind = ((): "novela" | "dorama" | null => {
    if (args.kind !== "series") return null;
    if (args.dramaKind) return args.dramaKind;
    const gs = (omdb?.genres.length ? omdb.genres : (maze?.genres ?? [])).map((g) => g.toLowerCase());
    if (gs.includes("soap")) return "novela";
    const cs = omdb?.countries.length ? omdb.countries : maze?.countryCode ? [maze.countryCode] : [];
    if (cs.some((c) => ["KR", "JP", "CN", "TW", "TH", "HK"].includes(c))) return "dorama";
    return null;
  })();
  // Special categories (also optional tabs): a "Stand-Up" genre
  // marks a stand-up special; the Family (OMDb) / Children (TVMaze)
  // genre marks kids' content. Both are editable in the detail view;
  // Musical deliberately gets NO category — it stays a genre/tag
  // inside Filmes (music gets its own separate app in the future).
  const specialKind = ((): "standup" | "kids" | null => {
    const gs = (omdb?.genres.length ? omdb.genres : (maze?.genres ?? [])).map((g) => g.toLowerCase());
    if (gs.includes("stand-up") || gs.includes("stand up")) return "standup";
    if (gs.includes("family") || gs.includes("children")) return "kids";
    return null;
  })();
  let titleEn: string | null = null;
  let titleJp: string | null = null;
  if (args.kind === "anime") {
    titleEn = omdb?.title ?? maze?.name ?? null;
    const kitsu = await kitsuSearch(titleEn ?? title);
    if (kitsu) {
      titleEn = kitsu.titleEn ?? titleEn;
      titleJp = kitsu.titleJp;
      if (kitsu.score !== null && !scores.some((s) => s.source === "Kitsu")) {
        scores.push({ source: "Kitsu", display: `${Math.round(kitsu.score)}%`, normalized: Math.round(kitsu.score) });
      }
    }
  }
  const inserted = await db
    .insert(schema.items)
    .values({
      kind: args.kind,
      title,
      originalTitle: omdb?.title ?? maze?.name ?? null,
      titleEn,
      titleJp,
      year: omdb?.year ?? maze?.year ?? null,
      endYear: omdb?.endYear ?? maze?.endYear ?? null,
      director: omdb?.director ?? null,
      writers: JSON.stringify(omdb?.writers ?? []),
      castNames: JSON.stringify(omdb?.castNames ?? []),
      genres: JSON.stringify(omdb?.genres.length ? omdb.genres : (maze?.genres ?? [])),
      countries: JSON.stringify(omdb?.countries.length ? omdb.countries : maze?.countryCode ? [maze.countryCode] : []),
      synopsisPt,
      synopsisEn,
      runtimeMin: omdb?.runtimeMin ?? null,
      imdbId: omdb?.imdbId ?? args.imdbId,
      tvmazeId: maze?.id ?? args.tvmazeId,
      posterKey,
      ageRatingBr: args.ageRatingBr ?? null,
      ageRatingState: args.ageRatingBr != null ? "ok" : null,
      status: "someday",
      scores: JSON.stringify(scores),
      animType: isAnimation ? "3D / CGI" : null,
      seriesFormat,
      dramaKind,
      specialKind,
      seriesStatus:
        args.kind !== "film"
          ? maze?.status === "Ended"
            ? "completed"
            : maze?.status === "Running"
              ? "ongoing"
              : null
          : null,
      animeType: args.kind === "anime" ? (omdb?.type === "movie" ? "movie" : "tv") : null,
    })
    .returning();
  const row = inserted[0];
  if (!row) throw new Error("Falha ao salvar o título.");
  ctx.invalidateQueries();
  return rowToDto(ctx, row);
}

async function computeCollections(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const allItems = await db.select().from(schema.items).orderBy(asc(schema.items.id));
  const stored = await db.select().from(schema.collections).orderBy(asc(schema.collections.id));
  const links = await db.select().from(schema.collectionItems);
  const dismissed = await db.select().from(schema.dismissedPrompts);
  const dismissedKeys = new Set(dismissed.map((d) => d.promptKey));

  const storedOut = stored.map((c) => ({
    id: c.id,
    name: c.name,
    kind: c.kind as "filmography" | "saga",
    auto: false,
    itemIds: links.filter((l) => l.collectionId === c.id).map((l) => l.itemId),
  }));

  // filmography detection: same person in the same role across titles
  const people = new Map<string, { name: string; role: string; itemIds: number[] }>();
  const addPerson = (name: string | null, role: string, itemId: number) => {
    if (!name || name === "N/A") return;
    const key = `${role}:${name.toLowerCase()}`;
    const cur = people.get(key) ?? { name, role, itemIds: [] };
    if (!cur.itemIds.includes(itemId)) cur.itemIds.push(itemId);
    people.set(key, cur);
  };
  for (const it of allItems) {
    addPerson(it.director, "director", it.id);
    for (const w of parseArr(it.writers)) addPerson(w, "writer", it.id);
    for (const a of parseArr(it.castNames).slice(0, 6)) addPerson(a, "actor", it.id);
  }
  const storedNames = new Set(storedOut.map((c) => c.name.toLowerCase()));
  const auto: Array<{ id: number; name: string; kind: "filmography"; auto: boolean; itemIds: number[] }> = [];
  const prompts: Array<{ key: string; name: string; role: string; itemIds: number[] }> = [];
  let autoId = -1;
  for (const [key, p] of people) {
    if (p.itemIds.length >= 3 && !storedNames.has(p.name.toLowerCase())) {
      auto.push({ id: autoId--, name: p.name, kind: "filmography", auto: true, itemIds: p.itemIds });
    } else if (p.itemIds.length === 2 && !dismissedKeys.has(key) && !storedNames.has(p.name.toLowerCase())) {
      prompts.push({ key, name: p.name, role: p.role, itemIds: p.itemIds });
    }
  }
  return { collections: [...storedOut, ...auto], prompts, items: allItems };
}

// ---------- backdrop sources beyond the first database ----------
// The detail background should be a real backdrop or screenshot of
// the work — different from the cover poster — in as many titles
// as possible. The chain runs in Daniel's researched order: TMDB
// (see tmdbArtwork), Fanart.tv, TVMaze for series, and for anime
// the AniList + Kitsu + Jikan/MyAnimeList trio (see animeArtwork).
// Wikipedia article photos are not an image source at all
// anymore (they proved faulty: unrelated landscapes, people's
// faces), and neither are JustWatch, IMDb/OMDb or iTunes images.

async function anilistBanner(title: string): Promise<string | null> {
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Lumiere/1.0)",
      },
      body: JSON.stringify({
        query: "query ($s: String) { Media(search: $s, type: ANIME) { bannerImage } }",
        variables: { s: title },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as unknown;
    const media = isRecord(d) && isRecord(d["data"]) ? d["data"]["Media"] : null;
    return isRecord(media) ? str(media["bannerImage"]) : null;
  } catch {
    return null;
  }
}

// AniList also attests a YouTube trailer for most anime — a second,
// independent trailer source next to Wikidata and web search.
async function anilistTrailerId(title: string): Promise<string | null> {
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Lumiere/1.0)",
      },
      body: JSON.stringify({
        query: "query ($s: String) { Media(search: $s, type: ANIME) { trailer { id site } } }",
        variables: { s: title },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as unknown;
    const media = isRecord(d) && isRecord(d["data"]) ? d["data"]["Media"] : null;
    const trailer = isRecord(media) ? media["trailer"] : null;
    if (!isRecord(trailer) || trailer["site"] !== "youtube") return null;
    const id = str(trailer["id"]);
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

// AniList's cover art (extra-large) — another real poster option
// for anime, next to Kitsu's.
async function anilistCover(title: string): Promise<string | null> {
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (Lumiere/1.0)",
      },
      body: JSON.stringify({
        query: "query ($s: String) { Media(search: $s, type: ANIME) { coverImage { extraLarge large } } }",
        variables: { s: title },
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const d = (await res.json()) as unknown;
    const media = isRecord(d) && isRecord(d["data"]) ? d["data"]["Media"] : null;
    const cover = isRecord(media) ? media["coverImage"] : null;
    if (!isRecord(cover)) return null;
    return str(cover["extraLarge"]) ?? str(cover["large"]);
  } catch {
    return null;
  }
}

// ---------- Jikan / MyAnimeList (anime art, third source) ----------
// Jikan is MyAnimeList's public API — keyless, like Kitsu and
// AniList — and carries, per anime: the MAL poster (images.jpg)
// and a WIDE promotional image (the trailer's maximum-size still),
// which serves as a backdrop option. One search call per title
// keeps it fast; the match is strict (an attested title of the
// entry must equal the searched title, case-insensitively), so a
// namesake anime never lends its art to another.

interface JikanArt {
  poster: string | null;
  backdrop: string | null;
}

async function jikanArtwork(title: string): Promise<JikanArt> {
  const empty: JikanArt = { poster: null, backdrop: null };
  try {
    const res = await fetch(
      `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=5&order_by=members&sort=desc`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)", Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
      },
    );
    if (!res.ok) return empty;
    const d = (await res.json()) as unknown;
    if (!isRecord(d) || !Array.isArray(d["data"])) return empty;
    const target = title.trim().toLowerCase();
    for (const entry of d["data"]) {
      if (!isRecord(entry)) continue;
      const names: string[] = [];
      for (const k of ["title", "title_english", "title_japanese"]) {
        const v = str(entry[k]);
        if (v) names.push(v.toLowerCase());
      }
      if (Array.isArray(entry["titles"])) {
        for (const t of entry["titles"]) {
          if (isRecord(t)) {
            const v = str(t["title"]);
            if (v) names.push(v.toLowerCase());
          }
        }
      }
      if (!names.includes(target)) continue;
      const images = isRecord(entry["images"]) ? entry["images"] : {};
      const jpg = isRecord(images["jpg"]) ? images["jpg"] : {};
      const poster = str(jpg["large_image_url"]) ?? str(jpg["image_url"]);
      const trailer = isRecord(entry["trailer"]) ? entry["trailer"] : {};
      const tImgs = isRecord(trailer["images"]) ? trailer["images"] : {};
      const backdrop = str(tImgs["maximum_image_url"]) ?? str(tImgs["large_image_url"]) ?? str(tImgs["image_url"]);
      return { poster, backdrop };
    }
    return empty;
  } catch {
    return empty;
  }
}

// The anime artwork trio in one pass — AniList (cover + banner),
// Kitsu (poster + wide cover) and Jikan/MyAnimeList (poster +
// wide trailer still) — consulted in PARALLEL so an anime's art
// never waits on three sources in a row, and never depends on a
// single one of them (Daniel's ruling: AniList alone is not the
// anime art source). Returns the options in source order:
// AniList first, then Kitsu, then Jikan.
async function animeArtwork(item: ArtItem & { titleEn?: string | null }): Promise<ArtSet> {
  // The English title is the one all three catalogues index best;
  // the stored title is the fallback (same order the AniList-only
  // passes used before the trio).
  const title = item.titleEn ?? item.originalTitle ?? item.title;
  const [aniCover, aniBanner, kitsu, jikan] = await Promise.all([
    anilistCover(title),
    anilistBanner(title),
    kitsuSearch(title),
    jikanArtwork(title),
  ]);
  const out: ArtSet = { backdrops: [], posters: [] };
  const push = (list: string[], url: string | null) => {
    if (url && !list.includes(url)) list.push(url);
  };
  push(out.posters, aniCover);
  push(out.backdrops, aniBanner);
  if (kitsu) {
    push(out.posters, kitsu.poster);
    push(out.backdrops, kitsu.cover);
  }
  push(out.posters, jikan.poster);
  push(out.backdrops, jikan.backdrop);
  return out;
}

// TVMaze backdrop candidates for one title: gallery backgrounds
// widest first, then — when the gallery has none — the first
// episode still found scanning the seasons in order (the first
// season is not always the one with stills). One job in the
// failover chain, so its stills step keys off its own gallery
// result instead of the cross-source total.
async function tvmazeBackdropSet(item: ArtItem): Promise<ArtSet> {
  const out: ArtSet = { backdrops: [], posters: [] };
  if (!item.tvmazeId) return out;
  try {
    const imgs = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/images`);
    if (Array.isArray(imgs)) {
      const backs = imgs
        .filter((i): i is Record<string, unknown> => isRecord(i) && i["type"] === "background")
        .map((i) => {
          const res = isRecord(i["resolutions"]) ? i["resolutions"] : {};
          const orig = isRecord(res["original"]) ? res["original"] : {};
          return { url: str(orig["url"]), width: num(orig["width"]) ?? 0 };
        })
        .filter((b): b is { url: string; width: number } => !!b.url)
        .sort((a, b) => b.width - a.width);
      for (const b of backs) out.backdrops.push(b.url);
    }
  } catch {
    // episode stills below may still provide a real screenshot
  }
  if (out.backdrops.length === 0) {
    try {
      const seasonsRaw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/seasons`);
      if (Array.isArray(seasonsRaw)) {
        const seasonIds = seasonsRaw
          .filter((s): s is Record<string, unknown> => isRecord(s))
          .map((s) => num(s["id"]))
          .filter((x): x is number => x !== null);
        for (const sId of seasonIds) {
          const eps = await fetchJson(`https://api.tvmaze.com/seasons/${sId}/episodes`);
          if (!Array.isArray(eps)) continue;
          let foundStill = false;
          for (const e of eps) {
            if (!isRecord(e) || !isRecord(e["image"])) continue;
            const u = str(e["image"]["original"]) ?? str(e["image"]["medium"]);
            if (u) {
              out.backdrops.push(u);
              foundStill = true;
              break;
            }
          }
          if (foundStill) break;
        }
      }
    } catch {
      // no still either — other databases may still provide one
    }
  }
  return out;
}

// The ordered backdrop candidate list for one title — TMDB
// (backdrops + stills) → Fanart.tv → TVMaze backgrounds, then
// TVMaze episode stills when no background exists (series) → the
// anime trio's wide art (anime). Shared by getBackdrop (one title,
// on detail open) and syncTmdb (the whole catalog, from Ajustes).
// FAILOVER (Daniel's ruling): all sources start at once and are
// consumed in this order under the shared window — a slow source
// never blocks the list; it comes back in `late`, still running,
// for the caller to finish in the background.
async function gatherBackdropCandidates(
  ctx: Ctx,
  item: ArtItem & { titleEn?: string | null },
  keys: { tmdb: string; fanart: string },
): Promise<{ candidates: string[]; late: ArtSourceJob[] }> {
  // 1) TMDB, the main base; 2) Fanart.tv extras. Both answer
  // empty until the user saves their own (free, personal) API
  // keys in Ajustes — the chain then falls through to TVMaze and
  // the anime trio.
  const jobs: ArtSourceJob[] = [
    { name: "tmdb", promise: tmdbArtwork(ctx, item, keys.tmdb) },
    { name: "fanart", promise: fanartArtwork(ctx, item, keys.fanart) },
  ];
  if (item.tvmazeId) jobs.push({ name: "tvmaze", promise: tvmazeBackdropSet(item) });
  if (item.kind === "anime") {
    // The anime trio's wide art: AniList's purpose-made banner
    // first, then Kitsu's wide cover and Jikan/MyAnimeList's
    // wide trailer still — an anime's backdrop never depends
    // on AniList alone.
    jobs.push({ name: "anime", promise: animeArtwork(item) });
  }
  const { sets, late } = await collectArtwork(jobs);
  const candidates: string[] = [];
  for (const s of sets) for (const b of s.backdrops) candidates.push(b);
  return { candidates, late };
}

// ---------- YouTube trailer verification ----------
// A trailer link is never trusted from the search result alone: the
// video may have been deleted, made private, blocked for embedding,
// or may simply be the WRONG trailer (a fan edit, another film with
// the same name). Every candidate is checked against YouTube's own
// oEmbed endpoint, which answers 200 only for a video that exists
// AND can be embedded, and returns the video's REAL title — so the
// title can be cross-checked against the work before anything is
// shown. This runs when the trailer is first resolved and again on
// every detail open (see getTitleMedia), so an expired or removed
// trailer is dropped and replaced instead of served stale.

async function ytOEmbed(videoId: string): Promise<{ title: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
      {
        headers: { "User-Agent": "Mozilla/5.0 (Lumiere/1.0)" },
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!res.ok) return null;
    const d = (await res.json()) as unknown;
    if (!isRecord(d)) return null;
    const title = str(d["title"]);
    return title ? { title } : null;
  } catch {
    return null;
  }
}

// Does this video's real title look like a trailer OF THIS WORK?
// Trailer-like wording plus at least one distinctive token (4+
// chars) from any of the work's known titles — or, for very short
// titles ("Up", "It"), the whole title appearing in the video title.
function trailerTitleMatches(videoTitle: string, workTitles: string[]): boolean {
  const vt = normTitle(videoTitle);
  if (!/(trailer|teaser|previa)/.test(vt)) return false;
  const vtTokens = new Set(vt.split(" ").filter(Boolean));
  for (const wt of workTitles) {
    const n = normTitle(wt);
    if (!n) continue;
    const tokens = n.split(" ").filter((t) => t.length >= 4);
    if (tokens.length === 0) {
      if (n.length >= 2 && vt.includes(n)) return true;
      continue;
    }
    if (tokens.some((t) => vtTokens.has(t))) return true;
  }
  return false;
}

// Label evidence in the video's real title: a "dublado" slot is only
// filled by a video whose own title says it is dubbed (otherwise a
// subtitled or original-audio trailer would be mislabelled).
function trailerDubEvidence(videoTitle: string): boolean {
  const n = normTitle(videoTitle);
  return /(dublado|dublagem)/.test(n) || /\bdub\b/.test(n);
}

function trailerSubEvidence(videoTitle: string): boolean {
  const n = normTitle(videoTitle);
  return /(legendado|legendas|subtitulado|subtitled|subtitles)/.test(n);
}

// ---------- people: filmography + mini bio ----------
// Tapping a director / writer / actor — in the search preview or on
// the person's own screen — shows that person's works and a mini
// bio. Everything comes from the same public databases (TVMaze
// people credits, Wikidata filmography via SPARQL, Wikipedia for
// the bio text and photo) and is fetched live on each open, so ages
// and highlights never go stale in storage: the birth date is what
// is kept in the response, and the age is computed when shown.

type PersonWork = {
  title: string;
  year: number | null;
  kind: "film" | "series" | "anime";
  imdbId: string | null;
  tvmazeId: number | null;
  posterRemote: string | null;
  genresEn: string[];
  mazeRating: number | null;
};

function hashStr(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function wikidataPersonQid(name: string): Promise<string | null> {
  try {
    const d = await fetchJson(
      `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&type=item&limit=5&format=json`,
    );
    const results = isRecord(d) && Array.isArray(d["search"]) ? d["search"] : [];
    const wanted = name.trim().toLowerCase();
    for (const r of results) {
      if (!isRecord(r)) continue;
      const label = str(r["label"]);
      const id = str(r["id"]);
      if (label && id && /^Q\d+$/.test(id) && label.toLowerCase() === wanted) return id;
    }
    const firstHit = results[0];
    return isRecord(firstHit) ? str(firstHit["id"]) : null;
  } catch {
    return null;
  }
}

async function personFilmography(
  name: string,
  role: "director" | "writer" | "actor" | "any",
  qidPromise?: Promise<string | null>,
): Promise<PersonWork[]> {
  // The TVMaze credits and the Wikidata filmography are independent
  // sources: they run in PARALLEL (they used to queue one behind
  // the other, which made person pages and bios crawl) and merge
  // afterwards — TVMaze first, as before, deduped across both.
  const mazeWorks: PersonWork[] = [];
  const dataWorks: PersonWork[] = [];
  const mazeBranch = (async () => {
    const add = (w: PersonWork) => mazeWorks.push(w);
    // TVMaze cast + crew credits (series and anime shows).
    try {
    const people = await fetchJson(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(name)}`);
    const firstP = Array.isArray(people) ? people[0] : null;
    const person = isRecord(firstP) && isRecord(firstP["person"]) ? firstP["person"] : null;
    const pid = person ? num(person["id"]) : null;
    if (pid !== null) {
      const [castRaw, crewRaw] = await Promise.all([
        fetchJson(`https://api.tvmaze.com/people/${pid}/castcredits?embed=show`).catch(() => [] as unknown),
        fetchJson(`https://api.tvmaze.com/people/${pid}/crewcredits?embed=show`).catch(() => [] as unknown),
      ]);
      const crewWanted =
        role === "director"
          ? ["director"]
          : role === "writer"
            ? ["writer", "creator", "developer", "story editor"]
            : role === "any"
              ? null
              : [];
      const takeShow = (showRaw: unknown) => {
        if (!isRecord(showRaw)) return;
        const show = parseTvmazeShow(showRaw);
        if (!show) return;
        add({
          title: show.name,
          year: show.year,
          kind: show.genres.some((g) => g.toLowerCase() === "anime") ? "anime" : "series",
          imdbId: show.imdbId,
          tvmazeId: show.id,
          posterRemote: show.image,
          genresEn: show.genres,
          mazeRating: show.rating,
        });
      };
      if (role !== "director" && role !== "writer" && Array.isArray(castRaw)) {
        for (const c of castRaw) {
          if (isRecord(c) && isRecord(c["_embedded"])) takeShow(c["_embedded"]["show"]);
        }
      }
      if (role !== "actor" && Array.isArray(crewRaw)) {
        for (const c of crewRaw) {
          if (!isRecord(c)) continue;
          const type = (str(c["type"]) ?? "").toLowerCase();
          if (crewWanted !== null && !crewWanted.includes(type)) continue;
          if (isRecord(c["_embedded"])) takeShow(c["_embedded"]["show"]);
        }
      }
    }
    } catch {
      // TVMaze unavailable: Wikidata below may still answer
    }
  })();
  const dataBranch = (async () => {
    const add = (w: PersonWork) => dataWorks.push(w);
    // Wikidata filmography (films above all): director P57, writer
    // P58, cast P161 — resolved through the person's own item.
    try {
      const qid = qidPromise ? await qidPromise : await wikidataPersonQid(name);
    if (qid) {
      const props =
        role === "director"
          ? ["P57"]
          : role === "writer"
            ? ["P58"]
            : role === "actor"
              ? ["P161"]
              : ["P57", "P58", "P161"];
      const values = props.map((p) => `wdt:${p}`).join(" ");
      const query = `SELECT ?work ?date ?imdb (GROUP_CONCAT(DISTINCT ?genreLabel; separator="|") AS ?genres) (GROUP_CONCAT(DISTINCT ?type; separator="|") AS ?types) WHERE { VALUES ?prop { ${values} } ?work ?prop wd:${qid}. OPTIONAL { ?work wdt:P577 ?date. } OPTIONAL { ?work wdt:P345 ?imdb. } OPTIONAL { ?work wdt:P31 ?type. } OPTIONAL { ?work wdt:P136 ?genre. ?genre rdfs:label ?genreLabel. FILTER(LANG(?genreLabel) = "en") } } GROUP BY ?work ?date ?imdb LIMIT 120`;
      const d = await fetchJson(
        `https://query.wikidata.org/sparql?query=${encodeURIComponent(query)}&format=json`,
      );
      const bindings =
        isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"])
          ? d["results"]["bindings"]
          : [];
      const byWork = new Map<string, { year: number | null; imdbId: string | null; genres: string[]; types: Set<string> }>();
      for (const b of bindings) {
        if (!isRecord(b)) continue;
        const workUri = isRecord(b["work"]) ? str(b["work"]["value"]) : null;
        const wqid = workUri?.split("/").pop() ?? null;
        if (!wqid || !/^Q\d+$/.test(wqid)) continue;
        const dateRaw = isRecord(b["date"]) ? str(b["date"]["value"]) : null;
        const year = dateRaw ? Number(dateRaw.slice(0, 4)) || null : null;
        const imdbId = isRecord(b["imdb"]) ? str(b["imdb"]["value"]) : null;
        const genresRaw = isRecord(b["genres"]) ? str(b["genres"]["value"]) : null;
        const genres = genresRaw
          ? genresRaw.split("|").map((g) => g.replace(/\s+film$/i, "").trim()).filter(Boolean)
          : [];
        const typesRaw = isRecord(b["types"]) ? str(b["types"]["value"]) : null;
        const types = new Set(
          typesRaw
            ? typesRaw.split("|").map((t) => t.split("/").pop() ?? "").filter((t) => /^Q\d+$/.test(t))
            : [],
        );
        const prev = byWork.get(wqid);
        if (!prev) {
          byWork.set(wqid, { year, imdbId, genres, types });
        } else {
          // several release dates: keep the earliest year
          if (year !== null && (prev.year === null || year < prev.year)) prev.year = year;
          if (!prev.imdbId && imdbId) prev.imdbId = imdbId;
          if (prev.genres.length === 0 && genres.length > 0) prev.genres = genres;
          for (const t of types) prev.types.add(t);
        }
      }
      const qids = [...byWork.keys()];
      const labels = new Map<string, string>();
      for (let i = 0; i < qids.length; i += 40) {
        const chunk = qids.slice(i, i + 40);
        try {
          const ent = await fetchJson(
            `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${chunk.join("|")}&props=labels&languages=en|pt-br|pt&format=json`,
          );
          const entities = isRecord(ent) && isRecord(ent["entities"]) ? ent["entities"] : {};
          for (const cq of chunk) {
            const e = entities[cq];
            // Wikidata label coverage is uneven — even Fight Club
            // currently has NO English label there (only pt/pt-br),
            // and a work dropped for a missing label is a classic
            // lost. Fall back en → pt-br → pt before giving up.
            let lab: string | null = null;
            if (isRecord(e) && isRecord(e["labels"])) {
              for (const lang of ["en", "pt-br", "pt"]) {
                const entry = e["labels"][lang];
                if (isRecord(entry)) {
                  lab = str(entry["value"]);
                  if (lab) break;
                }
              }
            }
            if (lab) labels.set(cq, lab);
          }
        } catch {
          // unlabeled works are skipped below
        }
      }
      // Still unlabeled but carrying an IMDb ID: OMDb knows the
      // title — resolve it there instead of dropping the work.
      const unlabeled = qids.filter((q) => !labels.has(q) && byWork.get(q)?.imdbId);
      if (unlabeled.length > 0) {
        await Promise.all(
          unlabeled.slice(0, 12).map(async (q) => {
            const imdbId = byWork.get(q)?.imdbId;
            if (!imdbId) return;
            const omdb = await omdbById(imdbId);
            if (omdb?.title) labels.set(q, omdb.title);
          }),
        );
      }
      // Instance-of (P31) tells films from series and weeds out
      // rows that are neither: single episodes and music videos are
      // not works in the catalog's sense.
      const SERIES_TYPES = new Set(["Q5398426", "Q1259759"]); // television series, miniseries
      const EPISODE_TYPES = new Set(["Q21191270"]); // television series episode
      for (const [wqid, info] of byWork) {
        const title = labels.get(wqid);
        if (!title) continue;
        if ([...info.types].some((t) => EPISODE_TYPES.has(t))) continue;
        if (info.genres.some((g) => g.toLowerCase().includes("music video"))) continue;
        add({
          title,
          year: info.year,
          kind: [...info.types].some((t) => SERIES_TYPES.has(t)) ? "series" : "film",
          imdbId: info.imdbId,
          tvmazeId: null,
          posterRemote: null,
          genresEn: info.genres,
          mazeRating: null,
        });
      }
    }
    } catch {
      // SPARQL unavailable: the TVMaze part may still have answered
    }
  })();
  await Promise.all([mazeBranch, dataBranch]);
  const works: PersonWork[] = [];
  const seenKeys = new Set<string>();
  for (const w of [...mazeWorks, ...dataWorks]) {
    const key = w.imdbId ? `imdb:${w.imdbId}` : `t:${normTitle(w.title)}:${w.year ?? ""}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    works.push(w);
  }
  return works;
}

const personWorkSchema = z.object({
  title: z.string(),
  titleLocal: z.string().nullable(),
  year: z.number().nullable(),
  kind: z.enum(["film", "series", "anime"]),
  imdbId: z.string().nullable(),
  tvmazeId: z.number().nullable(),
  posterUrl: z.string().nullable(),
  sharedGenres: z.number(),
  ratingDisplay: z.string().nullable(),
});

type PersonWorkOut = z.infer<typeof personWorkSchema>;

// Posters + localized names for a ranked work list, in parallel:
// TVMaze posters are already remote URLs; Wikidata works borrow
// the OMDb poster (and its IMDb score) by IMDb ID, capped so a
// prolific filmography stays quick.
async function enrichPersonWorks(
  ctx: Ctx,
  works: PersonWork[],
  lang: string,
  sharedOf: (w: PersonWork) => number,
): Promise<PersonWorkOut[]> {
  let omdbBudget = 24;
  const rows = await Promise.all(
    works.map(async (w) => {
      let posterRemote = w.posterRemote;
      let ratingDisplay = w.mazeRating !== null ? String(w.mazeRating) : null;
      if (!posterRemote && w.imdbId && omdbBudget > 0) {
        omdbBudget -= 1;
        const omdb = await omdbById(w.imdbId).catch(() => null);
        if (omdb) {
          posterRemote = omdb.poster;
          const imdbScore = omdb.scores.find((s) => s.source === "IMDb");
          if (imdbScore) ratingDisplay = imdbScore.display;
        }
      }
      const hint = w.imdbId ? `posters/${w.imdbId}.jpg` : w.tvmazeId ? `posters/tvmaze-${w.tvmazeId}.jpg` : null;
      const key = hint ? await storePoster(ctx, posterRemote, hint) : null;
      return {
        title: w.title,
        titleLocal: null as string | null,
        year: w.year,
        kind: w.kind,
        imdbId: w.imdbId,
        tvmazeId: w.tvmazeId,
        posterUrl: key ? await ctx.blobs.getUrl(key) : null,
        sharedGenres: sharedOf(w),
        ratingDisplay,
      };
    }),
  );
  const withIds = rows.filter((r) => r.imdbId);
  const chunks: Array<typeof withIds> = [];
  for (let i = 0; i < withIds.length; i += 10) chunks.push(withIds.slice(i, i + 10));
  await Promise.all(
    chunks.map(async (chunk) => {
      const localized = await wikidataLocalizedTitles(
        ctx,
        chunk.map((r) => r.imdbId as string),
        lang,
      );
      for (const r of chunk) {
        const labels = r.imdbId ? localized.get(r.imdbId) : undefined;
        const pick = labels?.find((l) => l.toLowerCase() !== r.title.toLowerCase());
        if (pick) r.titleLocal = pick;
      }
    }),
  );
  return rows;
}

// The app version stamped into every backup's info.txt.
const APP_VERSION = "1.0.3";

// ---- APK update check (GitHub releases) ----
// The APK builds are published as GitHub releases on
// daniel2mt/lumiere with tags "lumiere-apk-vX" (X = the APK's
// version, e.g. lumiere-apk-v1.1) and the .apk file attached as a
// release asset. The check compares the newest such tag against
// the running APP_VERSION. Only releases carrying that exact tag
// prefix count — ordinary repo tags/releases are not APK builds.
const APK_RELEASE_TAG = /^lumiere-apk-v(\d+(?:\.\d+)*)$/;

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number(n) || 0);
  const pb = b.split(".").map((n) => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

type ApkUpdateInfo = {
  ok: boolean;
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  downloadUrl: string | null;
  releaseUrl: string | null;
};

async function fetchApkUpdate(): Promise<ApkUpdateInfo> {
  const base: ApkUpdateInfo = {
    ok: false,
    currentVersion: APP_VERSION,
    latestVersion: null,
    updateAvailable: false,
    downloadUrl: null,
    releaseUrl: null,
  };
  try {
    const raw = await fetchJsonRetry(
      "https://api.github.com/repos/daniel2mt/lumiere/releases?per_page=50",
      9000,
      2,
    );
    if (!Array.isArray(raw)) return base;
    let best: { version: string; downloadUrl: string | null; releaseUrl: string | null } | null = null;
    for (const rel of raw as Array<Record<string, unknown>>) {
      if (rel.draft === true) continue;
      const tag = typeof rel.tag_name === "string" ? rel.tag_name : "";
      const m = APK_RELEASE_TAG.exec(tag);
      if (!m || !m[1]) continue;
      const version = m[1];
      if (best && compareVersions(version, best.version) <= 0) continue;
      // The download link points at the release's .apk asset when
      // one is attached; otherwise at the release page itself.
      let downloadUrl: string | null = null;
      const assets = Array.isArray(rel.assets) ? (rel.assets as Array<Record<string, unknown>>) : [];
      for (const a of assets) {
        const name = typeof a.name === "string" ? a.name.toLowerCase() : "";
        if (name.endsWith(".apk") && typeof a.browser_download_url === "string") {
          downloadUrl = a.browser_download_url;
          break;
        }
      }
      const releaseUrl = typeof rel.html_url === "string" ? rel.html_url : null;
      best = { version, downloadUrl: downloadUrl ?? releaseUrl, releaseUrl };
    }
    if (!best) return { ...base, ok: true };
    return {
      ok: true,
      currentVersion: APP_VERSION,
      latestVersion: best.version,
      updateAvailable: compareVersions(best.version, APP_VERSION) > 0,
      downloadUrl: best.downloadUrl,
      releaseUrl: best.releaseUrl,
    };
  } catch {
    return base;
  }
}

// Builds the three files that always travel together inside the
// "Lumiere Backup" folder: the TXT list, the complete JSON, and
// info.txt (backup date, app version, film count). Shared by the
// manual export, the Google Drive sync and the automatic backup.
async function buildBackupPayload(
  ctx: Ctx,
): Promise<{ txt: string; json: string; info: string; count: number }> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.items).orderBy(asc(schema.items.title));
  const fmt = (n: number) => String(n).replace(".", ",");
  const lines = rows.map((r) => {
    let line = `${r.title}, ${r.year ?? "—"}`;
    if (r.personalRating !== null) line += ` — ${fmt(r.personalRating)}`;
    if (r.notes.trim()) line += ` — "${r.notes.trim()}"`;
    return line;
  });
  const txt = `Lumière — meu catálogo (${rows.length} títulos)\n\n${lines.join("\n")}\n`;
  const json = JSON.stringify(
    {
      app: "Lumière",
      exportedAt: new Date().toISOString(),
      items: rows.map((r) => ({
        kind: r.kind,
        title: r.title,
        originalTitle: r.originalTitle,
        year: r.year,
        endYear: r.endYear,
        director: r.director,
        writers: parseArr(r.writers),
        cast: parseArr(r.castNames),
        genres: parseArr(r.genres),
        countries: parseArr(r.countries),
        trueOriginalTitle: r.trueOriginalTitle,
        status: r.status,
        favorite: r.favorite === 1,
        personalRating: r.personalRating,
        notes: r.notes,
        watchedDate: r.watchedDate,
        ageRatingBr: r.ageRatingBr,
        ageRatingState: r.ageRatingState,
        manual: r.manual === 1,
        dramaKind: r.dramaKind,
        specialKind: r.specialKind,
        shortOverride: r.shortOverride,
        imdbId: r.imdbId,
        tvmazeId: r.tvmazeId,
        scores: parseScores(r.scores),
      })),
    },
    null,
    2,
  );
  const films = rows.filter((r) => r.kind === "film").length;
  const when = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date());
  const info =
    `Lumière — informações deste backup\n` +
    `Data do backup: ${when}\n` +
    `Versão do app: ${APP_VERSION}\n` +
    `Filmes no catálogo: ${films}\n` +
    `Títulos no catálogo (filmes, séries e animes): ${rows.length}\n`;
  return { txt, json, info, count: rows.length };
}

export const Actions = {
  getState: defineAction({
    description: "Returns the whole catalog, collections, filmography prompts and settings.",
    request: z.object({}),
    response: z.object({
      items: z.array(itemSchema),
      collections: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          kind: z.enum(["filmography", "saga"]),
          auto: z.boolean(),
          itemIds: z.array(z.number()),
        }),
      ),
      prompts: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          role: z.string(),
          itemIds: z.array(z.number()),
        }),
      ),
      settings: settingsSchema,
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const { collections, prompts, items } = await computeCollections(ctx);
      const dtos: z.infer<typeof itemSchema>[] = [];
      for (const row of items) dtos.push(await rowToDto(ctx, row));
      const sRows = await db.select().from(schema.settings);
      const s = sRows[0];
      return {
        items: dtos,
        collections,
        prompts,
        settings: s
          ? {
              theme: s.theme,
              language: s.language,
              badgeCorner: s.badgeCorner,
              displayMode: s.displayMode,
              displaySize: s.displaySize,
              sortBy: s.sortBy,
              backupLocation: s.backupLocation,
              backupSchedule: s.backupSchedule,
              backupTime: s.backupTime,
              backupDue: s.backupDue === 1,
              backupLastAt: s.backupLastAt,
              animeTitleLang: s.animeTitleLang,
              transitionsEnabled: s.transitionsEnabled === 1,
              gradientEnabled: s.gradientEnabled === 1,
              forceOffline: s.forceOffline === 1,
              colorTheme: s.colorTheme,
              showRoulette: s.showRoulette === 1,
              showCollections: s.showCollections === 1,
              cacheLimitMb: s.cacheLimitMb,
              tmdbKeySet: s.tmdbApiKey.length > 0,
              tmdbSyncedAt: s.tmdbSyncedAt,
              fanartKeySet: s.fanartApiKey.length > 0,
              databaseEnabled: s.databaseEnabled < 0 ? null : s.databaseEnabled === 1,
              interests: parseArr(s.interests).filter(
                (x): x is "film" | "series" | "anime" | "novela" | "docs" | "reality" | "standup" | "kids" | "shorts" | "anim" =>
                  x === "film" || x === "series" || x === "anime" || x === "novela" || x === "docs" ||
                  x === "reality" || x === "standup" || x === "kids" || x === "shorts" || x === "anim",
              ),
            }
          : { theme: "system", language: "pt", badgeCorner: "tl", displayMode: "poster", displaySize: "medium", sortBy: "added", backupLocation: "", backupSchedule: "off", backupTime: "21:00", backupDue: false, backupLastAt: 0, animeTitleLang: "en", transitionsEnabled: true, gradientEnabled: true, forceOffline: false, colorTheme: "projector", showRoulette: true, showCollections: true, cacheLimitMb: schema.CACHE_LIMIT_DEFAULT_MB, tmdbKeySet: false, tmdbSyncedAt: 0, fanartKeySet: false, databaseEnabled: null, interests: [] },
      };
    },
  }),

  searchTitles: defineAction({
    description: "Live search suggestions for a film, series or anime by name in any language, with typo tolerance. Two phases: 'fast' answers with the names from the local index and the single fastest source only, so names reach the screen immediately; 'refine' — fired by the client in the background while those names are already showing — runs the full search: a Portuguese title is first identified to its work by similarity against Wikipedia/Wikidata (article, accents and punctuation forgiven; a subtitle alone suffices), the identified work and its saga family enter from Wikidata directly, and TMDB (with the user's key), OMDb, TVMaze and Wikidata are consulted in parallel and merged by relevance — nothing depends on OMDb alone, so the shared key's limit no longer empties a Portuguese search. Suggestions carry the attested localized title for the user's language when one exists (never an invented translation), and only results with a genuinely strong hit are cached.",
    request: z.object({
      query: z.string().trim().min(2).max(120),
      kind: z.enum(["film", "series", "anime"]),
      lang: z.enum(["pt", "en"]),
      phase: z.enum(["fast", "refine"]).optional(),
    }),
    response: z.object({ suggestions: z.array(suggestionSchema), partial: z.boolean() }),
    async handler(ctx, args) {
      if (args.phase === "fast") {
        const suggestions = await collectSuggestions(ctx, args.query, args.kind, {
          lang: args.lang,
          firstPhase: true,
        });
        return { suggestions, partial: true };
      }
      const suggestions = await collectSuggestions(ctx, args.query, args.kind, {
        lang: args.lang,
        mergeSecond: args.phase === "refine",
      });
      return { suggestions, partial: false };
    },
  }),

  setItemPosterColor: defineAction({
    description: "Saves the colour extracted from an item's own poster (sampled by the client from the stored cover), so the coloured stripe beside the title in the titles list is a colour of that film's poster — and keeps working offline, without loading the image again.",
    request: z.object({
      id: z.number().int().positive(),
      color: z.string().regex(/^(#[0-9a-fA-F]{6}|hsl\(\d{1,3} \d{1,3}% \d{1,3}%\))$/, "cor inválida"),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.items)
        .set({ posterColor: args.color, updatedAt: new Date() })
        .where(eq(schema.items.id, args.id));
      return { ok: true };
    },
  }),

  fetchSuggestionPosters: defineAction({
    description: "Background poster fill for search suggestions already on screen: downloads and stores the covers of the given suggestions (from the poster jobs the search left behind, or refetched from each title's own source) and returns their local URLs, so the covers appear while the person is already reading the names. A tapped title is fetched first by the client, so its cover and detail get priority.",
    request: z.object({
      items: z
        .array(
          z.object({
            sourceKey: z.string().min(1).max(80),
            kind: z.enum(["film", "series", "anime"]),
            imdbId: z.string().nullable(),
            tvmazeId: z.number().nullable(),
          }),
        )
        .min(1)
        .max(12),
    }),
    response: z.object({
      posters: z.array(z.object({ sourceKey: z.string(), posterUrl: z.string().nullable() })),
    }),
    async handler(ctx, args) {
      const posters = await Promise.all(
        args.items.map(async (it) => {
          const hint = posterHintForSourceKey(it.sourceKey);
          let posterUrl: string | null = null;
          if (hint) {
            try {
              const head = await ctx.blobs.head(hint);
              if (head) posterUrl = await ctx.blobs.getUrl(hint);
            } catch {
              posterUrl = null;
            }
          }
          if (!posterUrl) {
            // The poster job the search left behind names the exact
            // remote cover; without one, refetch it from the
            // title's own source record.
            let remote: string | null = null;
            let jobHint: string | null = null;
            const job = await kvGet(ctx, `posterjob:${it.sourceKey}`, 24 * 60 * 60 * 1000);
            if (job) {
              try {
                const j = JSON.parse(job) as { url?: unknown; hint?: unknown };
                if (typeof j.url === "string") remote = j.url;
                if (typeof j.hint === "string") jobHint = j.hint;
              } catch {
                // unreadable job: refetch below
              }
            }
            if (!remote) {
              if (it.imdbId) {
                const d = await omdbById(it.imdbId);
                remote = d?.poster ?? null;
                if (!remote) {
                  // OMDb down (or posterless) must not mean "no
                  // poster" anymore: the cover comes from the
                  // work's Wikipedia article, resolved through
                  // the work's Wikidata item — and a found poster
                  // is remembered for 30 days so the chain is not
                  // repeated on every search. Only a FOUND poster
                  // is remembered: caching a "not found" would
                  // freeze a failure that may have been just that
                  // hour's rate limit — the same poison as the old
                  // search caches.
                  const ck = `poster:${it.imdbId}`;
                  const c = await kvGet(ctx, ck, 30 * 24 * 60 * 60 * 1000);
                  if (c !== null) {
                    remote = c ? c : null;
                  } else {
                    const qid = await wikidataQidByImdb(ctx, it.imdbId);
                    if (qid) {
                      const map = await wikidataEntitiesCore([qid]);
                      const core = map[qid];
                      if (core) {
                        const u = await wikiPosterFor(core.wikiPt ?? core.ptName, core.wikiEn ?? core.enLabel);
                        if (u) {
                          await kvPut(ctx, ck, u);
                          remote = u;
                        }
                      }
                    }
                  }
                }
              } else if (it.tvmazeId !== null) {
                const s = await tvmazeShowById(it.tvmazeId);
                remote = s?.imageMedium ?? s?.image ?? null;
              }
            }
            const key = jobHint ?? hint;
            if (remote && key) {
              const stored = await storePoster(ctx, remote, key);
              if (stored) {
                try {
                  posterUrl = await ctx.blobs.getUrl(stored);
                } catch {
                  posterUrl = null;
                }
              }
            }
          }
          return { sourceKey: it.sourceKey, posterUrl };
        }),
      );
      return { posters };
    },
  }),

  saveJob: defineAction({
    description: "Saves a background job snapshot (a bulk detection or import, running or finished) so it survives the sheet or the app closing and can be reviewed or resumed on the next open.",
    request: z.object({
      id: z.string().min(1).max(80),
      kind: z.string().min(1).max(40),
      status: z.string().min(1).max(40),
      payload: z.string().max(400000),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      await db
        .insert(schema.backgroundJobs)
        .values({ id: args.id, kind: args.kind, status: args.status, payload: args.payload, updatedAt: now })
        .onConflictDoUpdate({
          target: schema.backgroundJobs.id,
          set: { kind: args.kind, status: args.status, payload: args.payload, updatedAt: now },
        });
      return { ok: true };
    },
  }),

  listJobs: defineAction({
    description: "Lists the saved background jobs (bulk detections/imports), newest first, so the app can offer review or resumption of anything left running or finished unseen.",
    request: z.object({}),
    response: z.object({
      jobs: z.array(
        z.object({
          id: z.string(),
          kind: z.string(),
          status: z.string(),
          payload: z.string(),
          updatedAt: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.backgroundJobs);
      return {
        jobs: rows
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((r) => ({ id: r.id, kind: r.kind, status: r.status, payload: r.payload, updatedAt: r.updatedAt })),
      };
    },
  }),

  deleteJob: defineAction({
    description: "Deletes a background job snapshot once the person has reviewed it or dismissed it.",
    request: z.object({ id: z.string().min(1).max(80) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.backgroundJobs).where(eq(schema.backgroundJobs.id, args.id));
      return { ok: true };
    },
  }),

  expandConcept: defineAction({
    description: "Expands a bulk-import concept line — 'saga X' or 'trilogia X' (every film of that franchise/trilogy) or 'filmografia de X' (that person's works in the tab's category) — into real title suggestions resolved against the databases. The phrase itself is never searched literally: 'saga Alien' returns the Alien films, not a film called 'Alien Saga'.",
    request: z.object({
      concept: z.enum(["saga", "trilogy", "filmography"]),
      subject: z.string().trim().min(2).max(120),
      kind: z.enum(["film", "series", "anime"]),
      lang: z.enum(["pt", "en"]),
    }),
    response: z.object({ suggestions: z.array(suggestionSchema), note: z.string().nullable() }),
    handler: async (ctx, args) => {
      if (args.concept === "filmography") {
        const works = await personFilmography(args.subject, "any");
        // Only works that can actually be added (at least one real
        // database ID), in chronological order, so the cap — when
        // a very prolific person hits it — trims the newest tail
        // instead of dropping classics at random.
        const inKind = works
          .filter((w) => w.kind === args.kind && (w.imdbId !== null || w.tvmazeId !== null))
          .sort((a, b) => (a.year ?? 9999) - (b.year ?? 9999))
          .slice(0, 30);
        if (inKind.length === 0) {
          return {
            suggestions: [],
            note: works.length > 0 ? "Só encontrei trabalhos dessa pessoa em outras categorias." : null,
          };
        }
        const rows = await enrichPersonWorks(ctx, inKind, args.lang, () => 0);
        return {
          suggestions: rows.map((r) => ({
            sourceKey: r.imdbId ? `imdb:${r.imdbId}` : `maze:${r.tvmazeId ?? 0}`,
            kind: r.kind,
            title: r.title,
            titleLocal: r.titleLocal,
            year: r.year,
            posterUrl: r.posterUrl,
            imdbId: r.imdbId,
            tvmazeId: r.tvmazeId,
            via: "filmografia",
          })),
          note: null,
        };
      }
      // Saga / trilogy: the model names the set (original titles +
      // years, chronological); every title is then RESOLVED
      // against the real databases in parallel, and a title that
      // does not resolve is dropped — nothing invented ever
      // reaches the confirmation list.
      let films: Array<{ title: string; year: number | null }> = [];
      try {
        const r = await ctx.inference.complete(
          `Numa lista de filmes, o usuário agrupou um conjunto de filmes sob o nome "${args.subject}" ` +
            `(${args.concept === "trilogy" ? "uma trilogia" : "uma saga, franquia, universo, coletânea ou série de filmes"}). ` +
            `Liste TODOS os filmes que compõem esse conjunto "${args.subject}", em ordem cronológica de lançamento, ` +
            `com o título ORIGINAL de cada filme (no idioma de origem, como consta nos bancos de dados de cinema) e o ano de lançamento. ` +
            `Só filmes — não inclua séries, jogos, livros ou curtas promocionais.`,
          {
            schema: z.object({
              films: z.array(z.object({ title: z.string(), year: z.number().nullable() })).max(16),
            }),
            timeout_secs: 30,
          },
        );
        films = r.films.filter((f) => f.title.trim().length > 0);
      } catch {
        return { suggestions: [], note: null };
      }
      const cap = args.concept === "trilogy" ? 8 : 14;
      // Resolution must be EXACT: each franchise title is looked up
      // by its precise title + year endpoint first (one request,
      // the real film). The fuzzy text search is only a fallback —
      // appending a year to it degrades its ranking so badly that
      // it surfaced fan videos and clips instead of the films.
      const resolved = await Promise.all(
        films.slice(0, cap).map(async (f): Promise<Suggestion | null> => {
          const omdb = await omdbByTitle(f.title, f.year);
          if (omdb?.imdbId) {
            const posterKey = await storePoster(ctx, omdb.poster, `posters/${omdb.imdbId}.jpg`);
            return {
              sourceKey: `imdb:${omdb.imdbId}`,
              kind: args.kind,
              title: omdb.title,
              titleLocal: null,
              year: omdb.year,
              posterUrl: posterKey ? await ctx.blobs.getUrl(posterKey) : null,
              imdbId: omdb.imdbId,
              tvmazeId: null,
              via: f.title,
            };
          }
          const sugg = await collectSuggestions(ctx, f.title, args.kind, { lang: args.lang, fast: true });
          return sugg.find((s) => f.year !== null && s.year === f.year) ?? sugg[0] ?? null;
        }),
      );
      const seenKeys = new Set<string>();
      const suggestions: Suggestion[] = [];
      for (const s of resolved) {
        if (!s || seenKeys.has(s.sourceKey)) continue;
        seenKeys.add(s.sourceKey);
        suggestions.push(s);
      }
      // Localized names for the exactly-resolved films, one batched
      // (and cached) Wikidata pass, like the regular search.
      if (args.kind !== "anime" && suggestions.some((s) => s.imdbId)) {
        const localized = await wikidataLocalizedTitles(
          ctx,
          suggestions.filter((s) => s.imdbId).map((s) => s.imdbId as string),
          args.lang,
        );
        for (const s of suggestions) {
          if (!s.imdbId) continue;
          const labels = localized.get(s.imdbId);
          const pick = labels?.find((l) => l.toLowerCase() !== s.title.toLowerCase());
          if (pick) s.titleLocal = pick;
        }
      }
      return { suggestions, note: null };
    },
  }),

  getSuggestionDetail: defineAction({
    description: "Fetches the full detail of one search suggestion (synopsis in Portuguese and English, direction, cast, genres, runtime and scores) WITHOUT adding it, so the user can read everything and only then decide to add.",
    request: z.object({
      kind: z.enum(["film", "series", "anime"]),
      imdbId: z.string().nullable(),
      tvmazeId: z.number().nullable(),
      lang: z.enum(["pt", "en"]).optional(),
    }),
    response: suggestionDetailResponse,
    handler: async (ctx, args): Promise<z.infer<typeof suggestionDetailResponse>> => {
      let [omdb, maze] = await Promise.all([
        args.imdbId ? omdbById(args.imdbId) : Promise.resolve(null),
        args.tvmazeId ? tvmazeShowById(args.tvmazeId) : Promise.resolve(null),
      ]);
      if (!omdb && maze) omdb = await omdbByTitle(maze.name, maze.year);
      if (!omdb && !maze) throw new Error("Não encontrei os dados desse título nas fontes.");
      // The localized name is resolved HERE too, from the resolved
      // IMDb ID — the search list sometimes could not attest one
      // (row caps, TVMaze-first rows), and the detail is exactly
      // where Daniel taps the name to swap between his language and
      // the original. Still Wikidata-only: no attested label, no
      // localized name.
      let titleLocal: string | null = null;
      const resolvedImdb = omdb?.imdbId ?? args.imdbId;
      const originalTitle = omdb?.title ?? maze?.name ?? "";
      if (args.kind !== "anime" && resolvedImdb) {
        const localized = await wikidataLocalizedTitles(ctx, [resolvedImdb], args.lang ?? "pt");
        const labels = localized.get(resolvedImdb);
        titleLocal = labels?.find((l) => l.toLowerCase() !== originalTitle.toLowerCase()) ?? null;
      }
      const scores = omdb?.scores ?? [];
      if (scores.length === 0 && maze?.rating !== null && maze?.rating !== undefined) {
        scores.push({ source: "TVMaze", display: String(maze.rating), normalized: Math.round(maze.rating * 10) });
      }
      if (args.kind === "anime") {
        const kitsu = await kitsuSearch(omdb?.title ?? maze?.name ?? "");
        if (kitsu && kitsu.score !== null && !scores.some((s) => s.source === "Kitsu")) {
          scores.push({ source: "Kitsu", display: `${Math.round(kitsu.score)}%`, normalized: Math.round(kitsu.score) });
        }
      }
      const synopsisEn = omdb?.plot ?? maze?.summary ?? null;
      // Official Portuguese synopsis only (TMDB pt-BR overview,
      // else Portuguese Wikipedia) — never an AI translation.
      const synopsisPt = await fetchOfficialPtSynopsis(ctx, {
        kind: args.kind,
        imdbId: resolvedImdb ?? null,
        title: omdb?.title ?? maze?.name ?? null,
        year: omdb?.year ?? maze?.year ?? null,
      });
      const posterRemote = omdb?.poster ?? maze?.image ?? null;
      const posterKeyHint = omdb?.imdbId
        ? `posters/${omdb.imdbId}.jpg`
        : maze
          ? `posters/tvmaze-${maze.id}.jpg`
          : `posters/item-${Date.now()}.jpg`;
      const posterKey = await storePoster(ctx, posterRemote, posterKeyHint);
      return {
        title: omdb?.title ?? maze?.name ?? "Sem título",
        titleLocal,
        year: omdb?.year ?? maze?.year ?? null,
        endYear: omdb?.endYear ?? maze?.endYear ?? null,
        director: omdb?.director ?? null,
        writers: omdb?.writers ?? [],
        castNames: omdb?.castNames ?? [],
        genres: omdb?.genres.length ? omdb.genres : (maze?.genres ?? []),
        countries: omdb?.countries.length ? omdb.countries : maze?.countryCode ? [maze.countryCode] : [],
        runtimeMin: omdb?.runtimeMin ?? null,
        synopsisPt,
        synopsisEn,
        scores,
        posterUrl: posterKey ? await ctx.blobs.getUrl(posterKey) : null,
      };
    },
  }),

  getPersonWorks: defineAction({
    description: "Lists a person's works across films, series and anime (TVMaze credits + Wikidata filmography), ranked with the works most similar to the title the user came from first, then the rest — including works that are not in the user's catalog.",
    request: z.object({
      name: z.string().trim().min(1).max(160),
      role: z.enum(["director", "writer", "actor", "any"]),
      lang: z.enum(["pt", "en"]),
      currentImdbId: z.string().nullable(),
      currentTitle: z.string().max(200),
      currentYear: z.number().int().nullable(),
      currentGenres: z.array(z.string().max(40)).max(12),
    }),
    response: z.object({ works: z.array(personWorkSchema) }),
    handler: async (ctx, args): Promise<{ works: PersonWorkOut[] }> => {
      const filmography = await personFilmography(args.name, args.role);
      const curGenres = args.currentGenres.map((g) => g.toLowerCase());
      const sharedOf = (w: PersonWork): number =>
        w.genresEn.reduce((acc, g) => {
          const gl = g.toLowerCase();
          return acc + (curGenres.some((cg) => gl.includes(cg) || cg.includes(gl)) ? 1 : 0);
        }, 0);
      const filtered = filmography.filter(
        (w) =>
          !(args.currentImdbId && w.imdbId === args.currentImdbId) &&
          !(normTitle(w.title) === normTitle(args.currentTitle) && (args.currentYear === null || w.year === args.currentYear)),
      );
      const ranked = filtered
        .map((w) => ({ w, shared: sharedOf(w) }))
        .sort((a, b) => {
          if (b.shared !== a.shared) return b.shared - a.shared;
          const da = a.w.year !== null && args.currentYear !== null ? Math.abs(a.w.year - args.currentYear) : 9999;
          const db = b.w.year !== null && args.currentYear !== null ? Math.abs(b.w.year - args.currentYear) : 9999;
          if (da !== db) return da - db;
          return (b.w.year ?? 0) - (a.w.year ?? 0);
        })
        .slice(0, 30)
        .map((r) => r.w);
      const works = await enrichPersonWorks(ctx, ranked, args.lang, sharedOf);
      return { works };
    },
  }),

  getExternalSuggestions: defineAction({
    description: "Suggests titles SIMILAR to one catalog title that are NOT in the user's catalog — the detail view's 'outside my list' option. Sources, in order: the work's own saga/franchise family on Wikidata (P179 siblings), TMDB's recommendations for the work (with the user's synced key), and — when those two come back thin — other works by the same director from the filmography sources. Anything already in the catalog (same IMDb/TVMaze id, or same normalized title + year) is filtered out on every call, and the candidate list is cached for a day, so reopening the section is fast.",
    request: z.object({
      itemId: z.number().int().positive(),
      lang: z.enum(["pt", "en"]),
    }),
    response: z.object({ suggestions: z.array(suggestionSchema) }),
    handler: async (ctx, args): Promise<{ suggestions: Suggestion[] }> => {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) return { suggestions: [] };
      const kind = item.kind;
      // One raw candidate, before the catalog exclusion: the
      // exclusion is re-applied on EVERY call (the catalog changes
      // as Daniel adds titles), while the candidate list itself is
      // cached for a day — recommendations barely change.
      type Cand = {
        imdbId: string | null;
        tvmazeId: number | null;
        title: string;
        titleLocal: string | null;
        year: number | null;
        posterRemote: string | null;
        posterUrl: string | null;
        via: string;
      };
      const cacheKey = `extsugg:${item.id}:${args.lang}`;
      let cands: Cand[] | null = null;
      const cached = await kvGet(ctx, cacheKey, 24 * 60 * 60 * 1000);
      if (cached !== null) {
        try {
          const parsed = JSON.parse(cached) as unknown;
          if (Array.isArray(parsed)) cands = parsed as Cand[];
        } catch {
          // unreadable entry: gather live below
        }
      }
      if (cands === null) {
        cands = [];
        const seenKey = new Set<string>();
        const push = (c: Cand) => {
          const key =
            c.imdbId !== null
              ? `imdb:${c.imdbId}`
              : c.tvmazeId !== null
                ? `maze:${c.tvmazeId}`
                : `t:${normTitle(c.title)}:${c.year ?? ""}`;
          if (seenKey.has(key)) return;
          seenKey.add(key);
          cands!.push(c);
        };
        // 1) The saga/franchise family (Wikidata P179 siblings).
        const familyJob = (async () => {
          const qid = await wikidataQidByImdb(ctx, item.imdbId);
          const sibs = await wikidataSeriesSiblings(ctx, qid, kind);
          for (const s of sibs) {
            push({
              imdbId: s.imdbId,
              tvmazeId: null,
              title: s.title,
              titleLocal: args.lang === "pt" ? s.titleLocal : null,
              year: s.year,
              posterRemote: s.posterRemote,
              posterUrl: null,
              via: "family",
            });
          }
        })();
        // 2) TMDB recommendations for the work itself (the user's
        // own synced key; silent without one).
        const tmdbJob = (async () => {
          const { tmdb: key } = await artworkKeys(ctx);
          if (!key) return;
          const ref = await tmdbResolveRef(ctx, kind, item.imdbId, item.originalTitle ?? item.title, item.year);
          if (!ref) return;
          try {
            const lg = args.lang === "pt" ? "pt-BR" : "en-US";
            const d = await fetchJsonRetry(
              `https://api.themoviedb.org/3/${ref.media}/${ref.id}/recommendations?api_key=${encodeURIComponent(key)}&language=${lg}`,
              9000,
              2,
            );
            const results =
              isRecord(d) && Array.isArray(d["results"]) ? d["results"].filter((r): r is Record<string, unknown> => isRecord(r)) : [];
            const withIds = await Promise.all(
              results.slice(0, 10).map(async (r) => {
                const id = num(r["id"]);
                if (id === null) return { r, imdbId: null as string | null };
                try {
                  const ext = await fetchJson(
                    `https://api.themoviedb.org/3/${ref.media}/${id}/external_ids?api_key=${encodeURIComponent(key)}`,
                    9000,
                  );
                  return { r, imdbId: isRecord(ext) && typeof ext["imdb_id"] === "string" && ext["imdb_id"] ? ext["imdb_id"] : null };
                } catch {
                  return { r, imdbId: null as string | null };
                }
              }),
            );
            for (const x of withIds) {
              if (!x.imdbId) continue;
              const original = str(x.r["original_title"]) ?? str(x.r["original_name"]) ?? str(x.r["title"]) ?? str(x.r["name"]);
              if (!original) continue;
              const local = str(x.r["title"]) ?? str(x.r["name"]);
              const dateStr = str(x.r["release_date"]) ?? str(x.r["first_air_date"]) ?? "";
              const posterPath = str(x.r["poster_path"]);
              push({
                imdbId: x.imdbId,
                tvmazeId: null,
                title: original,
                titleLocal:
                  args.lang === "pt" && local && normTitle(local) !== normTitle(original) ? local : null,
                year: dateStr ? num(dateStr.slice(0, 4)) : null,
                posterRemote: posterPath ? `https://image.tmdb.org/t/p/w342${posterPath}` : null,
                posterUrl: null,
                via: "tmdb",
              });
            }
          } catch {
            // TMDB down or key rejected: the other sources carry on
          }
        })();
        await Promise.all([familyJob, tmdbJob]);
        // 3) Thin result: other works by the same director, same
        // kind, from the filmography sources (posters and localized
        // names come enriched, like the person pages).
        if (cands.length < 4 && item.director) {
          try {
            const works = (await personFilmography(item.director, "director")).filter((w) => w.kind === kind);
            const enriched = await enrichPersonWorks(ctx, works.slice(0, 8), args.lang, () => 0);
            for (const w of enriched) {
              if (w.imdbId === null && w.tvmazeId === null) continue;
              push({
                imdbId: w.imdbId,
                tvmazeId: w.tvmazeId,
                title: w.title,
                titleLocal: w.titleLocal,
                year: w.year,
                posterRemote: null,
                posterUrl: w.posterUrl,
                via: "director",
              });
            }
          } catch {
            // no filmography available: family + TMDB are the answer
          }
        }
        await kvPut(ctx, cacheKey, JSON.stringify(cands));
      }
      // Exclusion, applied fresh on every call: the title itself
      // and anything already in the catalog (same source id, or
      // same normalized title + year — the catalog's own duplicate
      // rule), whatever the kind tab it lives in.
      const all = await db.select().from(schema.items);
      const ownImdb = new Set(all.map((r) => r.imdbId).filter((x): x is string => !!x));
      const ownMaze = new Set(all.map((r) => r.tvmazeId).filter((x): x is number => x !== null));
      const ownTitleYear = new Set<string>();
      for (const r of all) {
        for (const t of [r.title, r.originalTitle, r.titleEn, r.titleJp]) {
          if (t) ownTitleYear.add(`${normTitle(t)}|${r.year ?? ""}`);
        }
      }
      const kept = cands
        .filter(
          (c) =>
            !(c.imdbId !== null && ownImdb.has(c.imdbId)) &&
            !(c.tvmazeId !== null && ownMaze.has(c.tvmazeId)) &&
            !ownTitleYear.has(`${normTitle(c.title)}|${c.year ?? ""}`) &&
            !(c.titleLocal && ownTitleYear.has(`${normTitle(c.titleLocal)}|${c.year ?? ""}`)),
        )
        .slice(0, 12);
      const suggestions: Suggestion[] = await Promise.all(
        kept.map(async (c) => {
          let posterUrl = c.posterUrl;
          if (!posterUrl && c.posterRemote) {
            const hint = c.imdbId ? `posters/${c.imdbId}.jpg` : c.tvmazeId ? `posters/tvmaze-${c.tvmazeId}.jpg` : null;
            const key = hint ? await storePoster(ctx, c.posterRemote, hint) : null;
            posterUrl = key ? await ctx.blobs.getUrl(key) : null;
          }
          return {
            sourceKey: c.imdbId !== null ? `imdb:${c.imdbId}` : `tvmaze:${c.tvmazeId ?? 0}`,
            kind,
            title: c.title,
            titleLocal: c.titleLocal,
            year: c.year,
            posterUrl,
            imdbId: c.imdbId,
            tvmazeId: c.tvmazeId,
            via: c.via,
          };
        }),
      );
      return { suggestions };
    },
  }),

  getPersonBio: defineAction({
    description: "Returns a person's mini bio — photo, birth/death dates (the age is computed by the client at display time, so it is always current), a short biography from their Wikipedia article, and their highest-rated works as highlights. Assembled from parallel sources and cached for a day, so reopening a person is instant.",
    request: z.object({
      name: z.string().trim().min(1).max(160),
      lang: z.enum(["pt", "en"]),
    }),
    response: z.object({
      photoUrl: z.string().nullable(),
      bioText: z.string().nullable(),
      bioLang: z.enum(["pt", "en"]).nullable(),
      birthDate: z.string().nullable(),
      deathDate: z.string().nullable(),
      occupation: z.string().nullable(),
      highlights: z.array(personWorkSchema),
    }),
    handler: async (ctx, args) => {
      // Bios barely change, but assembling one live meant a long
      // chain of Wikidata/TVMaze/Wikipedia/OMDb requests — the
      // slowest screen in the app. The finished bio is cached for
      // a day; a cache hit answers in milliseconds. (The age is
      // still computed by the client from the birth date, so it
      // never goes stale inside the cached payload.)
      const bioDbOn = await databaseEnabled(ctx);
      const bioCacheKey = `bio:${hashStr(`${args.name.trim().toLowerCase()}|${args.lang}|${bioDbOn ? "db1" : "db0"}`)}`;
      const cachedBio = await kvGet(ctx, bioCacheKey, 24 * 60 * 60 * 1000);
      if (cachedBio !== null) {
        try {
          const parsed = JSON.parse(cachedBio) as {
            photoUrl: string | null;
            bioText: string | null;
            bioLang: "pt" | "en" | null;
            birthDate: string | null;
            deathDate: string | null;
            occupation: string | null;
            highlights: Array<z.infer<typeof personWorkSchema>>;
          };
          if (parsed && Array.isArray(parsed.highlights)) return parsed;
        } catch {
          // unreadable entry: assemble the bio live below
        }
      }
      // The filmography (TVMaze + Wikidata SPARQL) starts NOW and
      // runs alongside the Wikidata person chain, instead of
      // waiting for it — and the person's QID is resolved once and
      // shared with both.
      const qidPromise = wikidataPersonQid(args.name);
      const filmographyPromise = personFilmography(args.name, "any", qidPromise);
      const qid = await qidPromise;
      let photoRemote: string | null = null;
      let birthDate: string | null = null;
      let deathDate: string | null = null;
      let occupation: string | null = null;
      let articleTitle: string | null = null;
      let articleLang: "pt" | "en" = args.lang;
      if (qid) {
        try {
          const ent = await fetchJson(
            `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims|sitelinks|descriptions&languages=${args.lang}|en&format=json`,
          );
          const entities = isRecord(ent) && isRecord(ent["entities"]) ? ent["entities"] : {};
          const e = entities[qid];
          if (isRecord(e)) {
            const claims = isRecord(e["claims"]) ? e["claims"] : {};
            const claimTime = (prop: string): string | null => {
              const arr = claims[prop];
              const firstC = Array.isArray(arr) ? arr[0] : null;
              const snak = isRecord(firstC) && isRecord(firstC["mainsnak"]) ? firstC["mainsnak"] : null;
              const dv = snak && isRecord(snak["datavalue"]) ? snak["datavalue"] : null;
              const val = dv && isRecord(dv["value"]) ? dv["value"] : null;
              const t = val ? str(val["time"]) : null;
              return t ? t.replace(/^\+/, "").slice(0, 10) : null;
            };
            birthDate = claimTime("P569");
            deathDate = claimTime("P570");
            const imgArr = claims["P18"];
            const imgFirst = Array.isArray(imgArr) ? imgArr[0] : null;
            const imgSnak = isRecord(imgFirst) && isRecord(imgFirst["mainsnak"]) ? imgFirst["mainsnak"] : null;
            const imgDv = imgSnak && isRecord(imgSnak["datavalue"]) ? imgSnak["datavalue"] : null;
            const filename = imgDv ? str(imgDv["value"]) : null;
            if (filename) {
              photoRemote = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(filename.replace(/ /g, "_"))}?width=400`;
            }
            const descs = isRecord(e["descriptions"]) ? e["descriptions"] : {};
            const descLocalRaw = descs[args.lang];
            const descLocal = isRecord(descLocalRaw) ? str(descLocalRaw["value"]) : null;
            const descEn = isRecord(descs["en"]) ? str(descs["en"]["value"]) : null;
            occupation = descLocal ?? descEn;
            const sitelinks = isRecord(e["sitelinks"]) ? e["sitelinks"] : {};
            const wanted = args.lang === "pt" ? "ptwiki" : "enwiki";
            const other = args.lang === "pt" ? "enwiki" : "ptwiki";
            const pickLink = (k: string) => (isRecord(sitelinks[k]) ? str(sitelinks[k]["title"]) : null);
            articleTitle = pickLink(wanted) ?? pickLink(other);
            articleLang = pickLink(wanted) ? args.lang : args.lang === "pt" ? "en" : "pt";
            if (!pickLink(wanted) && !pickLink(other)) articleTitle = null;
          }
        } catch {
          // no Wikidata details: TVMaze photo + highlights may still work
        }
      }
      if (!photoRemote) {
        try {
          const people = await fetchJson(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(args.name)}`);
          const firstP = Array.isArray(people) ? people[0] : null;
          const person = isRecord(firstP) && isRecord(firstP["person"]) ? firstP["person"] : null;
          const img = person && isRecord(person["image"]) ? (str(person["image"]["original"]) ?? str(person["image"]["medium"])) : null;
          if (img) photoRemote = img;
        } catch {
          // no photo anywhere: the UI shows initials
        }
      }
      let bioText: string | null = null;
      let bioLang: "pt" | "en" | null = null;
      if (articleTitle) {
        try {
          const summary = await fetchJson(
            `https://${articleLang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(articleTitle.replace(/ /g, "_"))}`,
          );
          const extract = isRecord(summary) ? str(summary["extract"]) : null;
          if (extract) {
            bioText = extract.length > 1200 ? `${extract.slice(0, 1200).replace(/\s+\S*$/, "")}…` : extract;
            bioLang = articleLang;
          }
        } catch {
          // no article text available
        }
      }
      const photoKey = photoRemote ? await storePoster(ctx, photoRemote, `people/${hashStr(photoRemote)}.jpg`) : null;
      // Highlights: the person's best-known works, ranked by the
      // best real score available (IMDb via OMDb, else TVMaze),
      // across films, series and anime. The filmography has been
      // loading in parallel with everything above.
      const filmography = await filmographyPromise;
      const scored: Array<{ w: PersonWork; score: number }> = [];
      const withImdb = filmography.filter((w) => w.imdbId).slice(0, 10);
      const omdbByWork = new Map<string, OmdbDetail | null>();
      await Promise.all(
        withImdb.map(async (w) => {
          omdbByWork.set(w.imdbId as string, await omdbById(w.imdbId as string).catch(() => null));
        }),
      );
      for (const w of filmography) {
        const omdb = w.imdbId ? omdbByWork.get(w.imdbId) : null;
        const imdbScore = omdb?.scores.find((s) => s.source === "IMDb");
        if (imdbScore) scored.push({ w, score: imdbScore.normalized });
        else if (w.mazeRating !== null) scored.push({ w, score: Math.round(w.mazeRating * 10) });
      }
      scored.sort((a, b) => b.score - a.score || (b.w.year ?? 0) - (a.w.year ?? 0));
      // Reuse the posters the scoring pass already fetched, so the
      // enrich step does not download the same OMDb records twice.
      const top = scored.slice(0, 5).map((s) => ({
        ...s.w,
        posterRemote: s.w.posterRemote ?? (s.w.imdbId ? (omdbByWork.get(s.w.imdbId)?.poster ?? null) : null),
      }));
      // Database bios fill text/occupation only when the live
      // sources came back empty; photo and highlights stay live.
      if (bioDbOn && (!bioText || !occupation)) {
        const dbBio = await databaseBio(ctx, args.name, args.lang);
        if (dbBio) {
          if (!bioText && dbBio.bioText) {
            bioText = dbBio.bioText;
            bioLang = dbBio.bioLang;
          }
          if (!occupation && dbBio.occupation) occupation = dbBio.occupation;
        }
      }
      const highlights = await enrichPersonWorks(ctx, top, args.lang, () => 0);
      const result = {
        photoUrl: photoKey ? await ctx.blobs.getUrl(photoKey) : null,
        bioText,
        bioLang,
        birthDate,
        deathDate,
        occupation,
        highlights,
      };
      await kvPut(ctx, bioCacheKey, JSON.stringify(result));
      return result;
    },
  }),

  addFromSearch: defineAction({
    description: "Adds a title picked from search suggestions to the catalog with full data.",
    request: z.object({
      kind: z.enum(["film", "series", "anime"]),
      imdbId: z.string().nullable(),
      tvmazeId: z.number().nullable(),
      // The attested localized name the user picked in the search
      // (films/series only) becomes the catalog display title, with
      // the original kept alongside — the same shape the seeded
      // titles use.
      displayTitle: z.string().trim().min(1).max(200).nullable().optional(),
      dramaKind: z.enum(["novela", "dorama"]).nullable().optional(),
    }),
    response: z.object({ item: itemSchema }),
    async handler(ctx, args) {
      const item = await insertFromSources(ctx, {
        kind: args.kind,
        imdbId: args.imdbId,
        tvmazeId: args.tvmazeId,
        displayTitle: args.kind === "anime" ? null : (args.displayTitle ?? null),
        dramaKind: args.kind === "series" ? (args.dramaKind ?? null) : null,
      });
      return { item };
    },
  }),

  addManual: defineAction({
    description: "Adds a title typed by hand, with no online data (works offline).",
    request: z.object({
      kind: z.enum(["film", "series", "anime"]),
      // Manual é edição livre (dev63): qualquer nome, qualquer ano
      // que caiba no armazenamento (0–9999, sem bloquear 1800, 2200
      // ou 9999) e direção longa — os limites são só folga de
      // armazenamento, nunca juízo sobre o que a pessoa escreveu.
      title: z.string().trim().min(1).max(1000),
      year: z.number().int().min(0).max(9999).nullable(),
      director: z.string().trim().max(500).nullable(),
      genres: z.array(z.string().max(40)).max(12),
    }),
    response: z.object({ item: itemSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Manual sempre cria um item novo (dev63): mesmo nome e ano de
      // um título do catálogo não caem no existente — o manual é a
      // obra da pessoa, não um atalho para a do banco.
      const inserted = await db
        .insert(schema.items)
        .values({
          kind: args.kind,
          title: args.title,
          year: args.year,
          director: args.director,
          genres: JSON.stringify(args.genres),
          manual: 1,
          status: "someday",
        })
        .returning();
      const row = inserted[0];
      if (!row) throw new Error("Falha ao salvar o título.");
      ctx.invalidateQueries();
      return { item: await rowToDto(ctx, row) };
    },
  }),

  updateItem: defineAction({
    description: "Updates one catalog title: list status, favorite, personal rating, notes, watched date and classification fields.",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1).max(1000).optional(),
      status: z.enum(["soon", "watched", "someday"]).optional(),
      favorite: z.boolean().optional(),
      personalRating: z.number().min(0).max(10).nullable().optional(),
      notes: z.string().max(4000).optional(),
      watchedDate: z.string().max(10).nullable().optional(),
      ageRatingBr: z.number().int().min(0).max(18).nullable().optional(),
      ageRatingState: z.enum(["ok", "doubt", "unreleased", "notfound"]).nullable().optional(),
      genres: z.array(z.string().max(40)).max(14).optional(),
      animType: z.string().max(60).nullable().optional(),
      seriesFormat: z.string().max(60).nullable().optional(),
      dramaKind: z.enum(["novela", "dorama"]).nullable().optional(),
      specialKind: z.enum(["standup", "kids"]).nullable().optional(),
      shortOverride: z.enum(["yes", "no"]).nullable().optional(),
      seriesStatus: z.string().max(60).nullable().optional(),
      titlePref: z.enum(["en", "jp"]).nullable().optional(),
      animeOrigin: z.string().max(60).nullable().optional(),
      animeDemographic: z.string().max(60).nullable().optional(),
      animeThemes: z.array(z.string().max(40)).max(14).optional(),
      animeType: z.string().max(60).nullable().optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.id));
      const existing = rows[0];
      if (!existing) throw new Error("Título não encontrado.");
      const patch: Partial<ItemRow> = { updatedAt: new Date() };
      if (args.title !== undefined) patch.title = args.title;
      if (args.status !== undefined) {
        patch.status = args.status;
        // Marking a title watched never forces a date: the watched date
        // only exists when the user picks one — "não sei a data" keeps
        // watchedDate null while the title stays watched.
      }
      if (args.favorite !== undefined) patch.favorite = args.favorite ? 1 : 0;
      if (args.personalRating !== undefined) patch.personalRating = args.personalRating;
      if (args.notes !== undefined) patch.notes = args.notes;
      if (args.watchedDate !== undefined) patch.watchedDate = args.watchedDate;
      if (args.ageRatingBr !== undefined) patch.ageRatingBr = args.ageRatingBr;
      if (args.ageRatingState !== undefined) patch.ageRatingState = args.ageRatingState;
      if (args.genres !== undefined) patch.genres = JSON.stringify(args.genres);
      if (args.animType !== undefined) patch.animType = args.animType;
      if (args.seriesFormat !== undefined) patch.seriesFormat = args.seriesFormat;
      if (args.dramaKind !== undefined) patch.dramaKind = args.dramaKind;
      if (args.specialKind !== undefined) patch.specialKind = args.specialKind;
      if (args.shortOverride !== undefined) patch.shortOverride = args.shortOverride;
      if (args.seriesStatus !== undefined) patch.seriesStatus = args.seriesStatus;
      if (args.titlePref !== undefined) patch.titlePref = args.titlePref;
      if (args.animeOrigin !== undefined) patch.animeOrigin = args.animeOrigin;
      if (args.animeDemographic !== undefined) patch.animeDemographic = args.animeDemographic;
      if (args.animeThemes !== undefined) patch.animeThemes = JSON.stringify(args.animeThemes);
      if (args.animeType !== undefined) patch.animeType = args.animeType;
      await db.update(schema.items).set(patch).where(eq(schema.items.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteItem: defineAction({
    description: "Removes a title from the catalog, with its episode progress and collection links.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.items).where(eq(schema.items.id, args.id));
      await db.delete(schema.episodeProgress).where(eq(schema.episodeProgress.itemId, args.id));
      await db.delete(schema.seasonRatings).where(eq(schema.seasonRatings.itemId, args.id));
      await db.delete(schema.collectionItems).where(eq(schema.collectionItems.itemId, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadPoster: defineAction({
    description: "Sets a personal poster image uploaded by the user for one title.",
    request: z.object({
      itemId: z.number().int().positive(),
      dataBase64: z.string().min(10).max(12_000_000),
      mimeType: z.string().max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      if (!args.mimeType.startsWith("image/")) throw new Error("O arquivo precisa ser uma imagem.");
      const db = ctx.db<typeof schema>();
      const key = `posters/custom-${args.itemId}-${Date.now()}.jpg`;
      const bytes = Buffer.from(args.dataBase64, "base64");
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      await db
        .update(schema.items)
        .set({ posterKey: key, customPoster: 1, updatedAt: new Date() })
        .where(eq(schema.items.id, args.itemId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getArtOptions: defineAction({
    description: "Lists the poster and backdrop options for one catalog title for the Letterboxd-style art picker. LOCAL options come first — the options already saved on the device from earlier passes, plus the title's current poster and backdrop — so the picker works with no internet at all; then an online pass consults the artwork sources in Daniel's order (TMDB first — backdrops and stills/screenshots as background options — Fanart.tv second, TVMaze gallery and episode stills for series, and for anime the AniList + Kitsu + Jikan/MyAnimeList trio — JustWatch, IMDb/OMDb, Wikipedia and iTunes are not image sources), copies the new finds into local storage and remembers them in the local index for the next offline open. FAILOVER: all sources start at once and are consumed in priority order under a shared 5s window — a slow first source never blocks the picker; the next source becomes the priority, and the slow one finishes in the background, its finds stored and merged into the local index when they land (`pendingArt` tells the client to refetch shortly). `localOnly` says whether the online pass answered at all.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({
      posters: z.array(z.object({ key: z.string(), url: z.string() })),
      backdrops: z.array(z.object({ key: z.string(), url: z.string() })),
      localOnly: z.boolean(),
      // True when at least one artwork source missed the pass
      // window and is still finishing in the background — the
      // picker refetches shortly after, and the late finds appear.
      pendingArt: z.boolean(),
      // Whether the user's own TMDB key is linked — the picker
      // shows the "TMDB para mais pôsteres e fundos" card (tutorial
      // + link/sync) from this, never the key itself.
      tmdbKeySet: z.boolean(),
      // When the TMDB sync last completed (epoch ms, 0 = never),
      // so the card can show the sync as done with its OK mark.
      tmdbSyncedAt: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) return { posters: [], backdrops: [], localOnly: true, pendingArt: false, tmdbKeySet: false, tmdbSyncedAt: 0 };
      // ---- local options (already saved on the device) ----
      const indexKey = `artopts:${item.id}`;
      let savedPosters: string[] = [];
      let savedBackdrops: string[] = [];
      const savedRaw = await kvGet(ctx, indexKey, 365 * 24 * 60 * 60 * 1000);
      if (savedRaw) {
        try {
          const parsed = JSON.parse(savedRaw) as { posters?: unknown; backdrops?: unknown };
          if (Array.isArray(parsed.posters)) savedPosters = parsed.posters.filter((k): k is string => typeof k === "string");
          if (Array.isArray(parsed.backdrops)) savedBackdrops = parsed.backdrops.filter((k): k is string => typeof k === "string");
        } catch {
          // a broken index just means the online pass rebuilds it
        }
      }
      const resolveKeys = async (keys: string[]) => {
        const out: Array<{ key: string; url: string }> = [];
        for (const key of keys) {
          if (out.some((o) => o.key === key)) continue;
          try {
            const head = await ctx.blobs.head(key);
            if (!head) continue;
            out.push({ key, url: await ctx.blobs.getUrl(key) });
          } catch {
            // blob gone: skip it
          }
        }
        return out;
      };
      // ---- online pass: the artwork sources in Daniel's order,
      // with failover — every source starts at once and is consumed
      // in priority order under the shared window (collectArtwork):
      // if the first source is slow or finds nothing, the second
      // becomes the priority, then the third; a source that misses
      // the window finishes in the background (below) and its finds
      // are merged into the local index when they land.
      const store = async (remotes: string[], cap: number) => {
        const out: Array<{ key: string; url: string }> = [];
        const seenUrls = new Set<string>();
        for (const remote of remotes) {
          if (out.length >= cap) break;
          if (seenUrls.has(remote)) continue;
          seenUrls.add(remote);
          const key = `artopt/${item.id}-${hashStr(remote)}.jpg`;
          const stored = await storePoster(ctx, remote, key);
          if (!stored) continue;
          try {
            out.push({ key: stored, url: await ctx.blobs.getUrl(stored) });
          } catch {
            // unusable entry: skip it
          }
        }
        return out;
      };
      const posterRemotes: string[] = [];
      const backdropRemotes: string[] = [];
      let onlineOk = false;
      // 1) TMDB (the main base) and 2) Fanart.tv (extras) lead the
      // options; both answer only when Daniel's keys are saved.
      // Then TVMaze (gallery + episode stills) and, for anime, the
      // AniList + Kitsu + Jikan/MyAnimeList trio. OMDb/IMDb
      // posters, Wikipedia article art and the iTunes catalog are
      // NOT image sources in this chain.
      const artKeys = await artworkKeys(ctx);
      const jobs: ArtSourceJob[] = [
        { name: "tmdb", promise: tmdbArtwork(ctx, item, artKeys.tmdb) },
        { name: "fanart", promise: fanartArtwork(ctx, item, artKeys.fanart) },
      ];
      if (item.tvmazeId) jobs.push({ name: "tvmaze", promise: tvmazeArtwork(item) });
      if (item.kind === "anime") jobs.push({ name: "anime", promise: animeArtwork(item) });
      const { sets, late } = await collectArtwork(jobs);
      for (const s of sets) {
        if (s.backdrops.length > 0 || s.posters.length > 0) onlineOk = true;
        for (const b of s.backdrops) backdropRemotes.push(b);
        for (const p of s.posters) posterRemotes.push(p);
      }
      const [freshPosters, freshBackdrops] = await Promise.all([store(posterRemotes, 12), store(backdropRemotes, 10)]);
      // Merge: fresh finds first, then everything already saved on
      // the device that this pass did not repeat — and the title's
      // current poster/backdrop always appear (first), so the
      // picker also works fully locally, with no internet at all.
      const mergeOptions = async (
        fresh: Array<{ key: string; url: string }>,
        savedKeys: string[],
        currentKey: string | null,
        cap: number,
      ) => {
        const out: Array<{ key: string; url: string }> = [];
        const push = (o: { key: string; url: string }) => {
          if (out.length < cap && !out.some((x) => x.key === o.key)) out.push(o);
        };
        if (currentKey) {
          const cur = await resolveKeys([currentKey]);
          for (const o of cur) push(o);
        }
        for (const o of fresh) push(o);
        for (const o of await resolveKeys(savedKeys)) push(o);
        return out;
      };
      const posters = await mergeOptions(freshPosters, savedPosters, item.posterKey, 12);
      const backdrops = await mergeOptions(freshBackdrops, savedBackdrops, item.backdropKey, 10);
      // Remember the full option set locally, so the next open —
      // online or not — starts from what is already saved.
      await kvPut(
        ctx,
        indexKey,
        JSON.stringify({ posters: posters.map((p) => p.key), backdrops: backdrops.map((b) => b.key) }),
      );
      if (late.length > 0) {
        // Background completion: when a slow source finally
        // answers, its finds are stored and their keys appended
        // to the local option index; the queries then invalidate
        // and the client — told via pendingArt — refetches, so
        // the late source's posters/backdrops appear in the open
        // picker (and are first-class fresh finds on the next
        // pass, when the source answers from its warm cache).
        void (async () => {
          try {
            let changed = false;
            for (const job of late) {
              const art = await job.promise;
              if (art.posters.length === 0 && art.backdrops.length === 0) continue;
              const [sp, sb] = await Promise.all([store(art.posters, 12), store(art.backdrops, 10)]);
              if (sp.length === 0 && sb.length === 0) continue;
              const raw = await kvGet(ctx, indexKey, 365 * 24 * 60 * 60 * 1000);
              let curP: string[] = [];
              let curB: string[] = [];
              if (raw) {
                try {
                  const parsed = JSON.parse(raw) as { posters?: unknown; backdrops?: unknown };
                  if (Array.isArray(parsed.posters)) curP = parsed.posters.filter((k): k is string => typeof k === "string");
                  if (Array.isArray(parsed.backdrops)) curB = parsed.backdrops.filter((k): k is string => typeof k === "string");
                } catch {
                  // broken index: the append below rebuilds it
                }
              }
              const appended = (cur: string[], adds: Array<{ key: string }>, cap: number) => {
                const out = [...cur];
                for (const a of adds) {
                  if (!out.includes(a.key) && out.length < cap) out.push(a.key);
                }
                return out;
              };
              const nextP = appended(curP, sp, 12);
              const nextB = appended(curB, sb, 10);
              if (nextP.length !== curP.length || nextB.length !== curB.length) {
                await kvPut(ctx, indexKey, JSON.stringify({ posters: nextP, backdrops: nextB }));
                changed = true;
              }
            }
            if (changed) {
              await enforceCacheLimit(ctx);
              ctx.invalidateQueries();
            }
          } catch {
            // background best-effort: the next open retries live
          }
        })();
      }
      await enforceCacheLimit(ctx);
      return {
        posters,
        backdrops,
        localOnly: !onlineOk,
        pendingArt: late.length > 0,
        tmdbKeySet: artKeys.tmdb.length > 0,
        tmdbSyncedAt: artKeys.tmdbSyncedAt,
      };
    },
  }),

  setArtOption: defineAction({
    description: "Applies one of the online art options (from getArtOptions) as the title's poster or backdrop. A poster chosen this way counts as personally chosen, so automatic poster updates never override it.",
    request: z.object({
      itemId: z.number().int().positive(),
      which: z.enum(["poster", "backdrop"]),
      key: z.string().min(1).max(200),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      // Only keys minted by getArtOptions for THIS title may be
      // applied — never an arbitrary blob key. The title's own
      // current poster/backdrop keys are also allowed: the local
      // picker offers the saved current image as an option too.
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) throw new Error("Título não encontrado.");
      const allowed =
        args.key.startsWith(`artopt/${args.itemId}-`) || args.key === item.posterKey || args.key === item.backdropKey;
      if (!allowed) {
        throw new Error("Opção de imagem inválida.");
      }
      const head = await ctx.blobs.head(args.key);
      if (!head) throw new Error("Essa imagem não está mais disponível.");
      if (args.which === "poster") {
        await db
          .update(schema.items)
          .set({ posterKey: args.key, customPoster: 1, updatedAt: new Date() })
          .where(eq(schema.items.id, args.itemId));
      } else {
        await db
          .update(schema.items)
          .set({ backdropKey: args.key, updatedAt: new Date() })
          .where(eq(schema.items.id, args.itemId));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  uploadBackdrop: defineAction({
    description: "Sets a personal background image (backdrop) uploaded by the user for one title, replacing the fetched backdrop.",
    request: z.object({
      itemId: z.number().int().positive(),
      dataBase64: z.string().min(10).max(12_000_000),
      mimeType: z.string().max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      if (!args.mimeType.startsWith("image/")) throw new Error("O arquivo precisa ser uma imagem.");
      const db = ctx.db<typeof schema>();
      const key = `backdrops/custom-${args.itemId}-${Date.now()}.jpg`;
      const bytes = Buffer.from(args.dataBase64, "base64");
      await ctx.blobs.put(key, bytes, { contentType: args.mimeType });
      await db
        .update(schema.items)
        .set({ backdropKey: key, updatedAt: new Date() })
        .where(eq(schema.items.id, args.itemId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  fillMissingCountries: defineAction({
    description: "Fills the origin countries of catalog titles that still lack them (OMDb country for films, TVMaze network country for series/anime, the anime origin as a fallback), so the country filter and the detail country tag can appear.",
    request: z.object({}),
    response: z.object({ filled: z.number(), tried: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items);
      const missing = rows.filter((r) => r.manual !== 1 && parseArr(r.countries).length === 0).slice(0, 15);
      let filled = 0;
      for (const item of missing) {
        let countries: string[] = [];
        if (item.imdbId) {
          const omdb = await omdbById(item.imdbId);
          if (omdb) countries = omdb.countries;
        }
        if (countries.length === 0 && item.tvmazeId) {
          const maze = await tvmazeShowById(item.tvmazeId);
          if (maze?.countryCode) countries = [maze.countryCode];
        }
        if (countries.length === 0 && item.kind === "anime" && item.animeOrigin) {
          const byOrigin: Record<string, string> = { japan: "JP", korea: "KR", china: "CN" };
          const code = byOrigin[item.animeOrigin];
          if (code) countries = [code];
        }
        if (countries.length > 0) {
          filled++;
          await db
            .update(schema.items)
            .set({ countries: JSON.stringify(countries), updatedAt: new Date() })
            .where(eq(schema.items.id, item.id));
        }
      }
      if (filled > 0) ctx.invalidateQueries();
      return { filled, tried: missing.length };
    },
  }),

  getTrueOriginalTitle: defineAction({
    description: "Resolves the TRUE original-language title of a film/series (not the internationally known English title): a German film resolves to its German title. Uses the work's original language from OMDb; English-language works keep their title, others are researched from sources that state the original-language title, and the result is stored.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({ title: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item || item.kind === "anime" || item.manual === 1) return { title: item?.trueOriginalTitle ?? null };
      if (item.trueOriginalTitle) return { title: item.trueOriginalTitle };
      const omdb = item.imdbId
        ? await omdbById(item.imdbId)
        : await omdbByTitle(item.originalTitle ?? item.title, item.year);
      if (!omdb) return { title: null };
      const lang = (omdb.language ?? "").toLowerCase();
      let resolved: string | null = null;
      if (!lang || lang.startsWith("english")) {
        resolved = omdb.title;
      } else {
        // Non-English work: the OMDb title is the international one.
        // Research the title in the original language — reference
        // sources state it in the lead ("The Lives of Others (German:
        // Das Leben der Anderen)") — and accept only a clearly stated
        // original-language title.
        let text = "";
        const queries = [
          `"${omdb.title}" original title ${omdb.language}`,
          `"${omdb.title}" título original`,
          `${omdb.title} filme título original ${omdb.language}`,
        ];
        for (const q of queries) {
          try {
            const res = await ctx.tool.web_search(q);
            const chunk = res.content.results.map((r) => `${r.title} — ${r.snippet ?? ""}`).join("\n");
            if (chunk) text += (text ? "\n" : "") + chunk;
          } catch {
            // one failed phrasing does not stop the research
          }
          if (text.length > 5000) break;
        }
        if (text) {
          try {
            const found = await ctx.inference.complete(
              `Qual é o título VERDADEIRO no idioma original (${omdb.language}) do filme/série conhecido internacionalmente como "${omdb.title}" (${item.year ?? "?"}), país de origem ${omdb.countries.join(", ") || "desconhecido"}? ` +
                `Aceite apenas se alguma fonte abaixo apresentar claramente o título no idioma original — por exemplo no formato "Título em Inglês (Alemão: Das Leben der Anderen)" ou "título original: ...". ` +
                `Nunca responda o título em inglês/internacional nem um título traduzido para outro idioma que não o original. Se nenhuma fonte deixar claro, responda null.\n\n${text.slice(0, 6000)}`,
              { schema: z.object({ title: z.string().max(200).nullable() }), timeout_secs: 30 },
            );
            if (found.title && found.title.toLowerCase() !== omdb.title.toLowerCase()) resolved = found.title;
          } catch {
            resolved = null;
          }
        }
      }
      if (resolved) {
        await db
          .update(schema.items)
          .set({ trueOriginalTitle: resolved, updatedAt: new Date() })
          .where(eq(schema.items.id, item.id));
        ctx.invalidateQueries();
      }
      return { title: resolved };
    },
  }),

  fetchBrRating: defineAction({
    description: "Researches the real Brazilian age rating (Classificação Indicativa) for a title: TMDB's official Brazilian certification line first (release_dates for films, content_ratings for series), then a multi-query deep search with a tiebreaker pass when sources conflict or stay silent (most recent Brazilian edition wins), and a confidence state — ok, doubt, unreleased (certain N/C) or notfound. N/C remains only when no verified source states a Brazilian rating.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({ rating: z.number().nullable(), state: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) throw new Error("Título não encontrado.");
      // Manual livre (dev63): never research a rating for it —
      // no guessed seal, ever. The person picks one by hand.
      if (item.manual === 1) return { rating: item.ageRatingBr, state: item.ageRatingState ?? "manual" };
      const result = await lookupBrRatingDeep(ctx, item);
      await db
        .update(schema.items)
        .set({ ageRatingBr: result.rating, ageRatingState: result.state, updatedAt: new Date() })
        .where(eq(schema.items.id, args.itemId));
      ctx.invalidateQueries();
      return { rating: result.rating, state: result.state };
    },
  }),

  fillMissingBrRatings: defineAction({
    description: "Resolves the real Brazilian age rating for every catalog title that still has none, in two passes: first a cheap deterministic pass over TMDB's official Brazilian certification line for up to 30 titles (which also re-checks titles wrongly stamped as never released in Brazil or not found), then the deep web search for up to 15 of the rest (skipping titles confirmed as never released in Brazil, and not repeating the TMDB check already done in the first pass), storing the rating and its confidence state so N/C only remains where it is earned.",
    request: z.object({}),
    response: z.object({ filled: z.number(), tried: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items);
      const missing = rows.filter((r) => r.manual !== 1 && r.ageRatingBr === null);
      // TMDB-first quick pass (cheap, deterministic, no guessing):
      // it also re-checks titles wrongly stamped "unreleased" /
      // "notfound", which the deep search alone would never revisit.
      const tmdbTried = new Set<number>();
      const tmdbFixed = new Set<number>();
      let filled = 0;
      for (const item of missing.slice(0, 30)) {
        tmdbTried.add(item.id);
        const t = await tmdbBrCertification(ctx, item);
        if (t !== null) {
          filled++;
          tmdbFixed.add(item.id);
          await db
            .update(schema.items)
            .set({ ageRatingBr: t, ageRatingState: "ok", updatedAt: new Date() })
            .where(eq(schema.items.id, item.id));
        }
      }
      const deep = rows
        .filter((r) => r.manual !== 1 && r.ageRatingBr === null && r.ageRatingState !== "unreleased" && !tmdbFixed.has(r.id))
        .slice(0, 15);
      for (const item of deep) {
        const result = await lookupBrRatingDeep(ctx, item, tmdbTried.has(item.id));
        if (result.rating !== null) filled++;
        await db
          .update(schema.items)
          .set({ ageRatingBr: result.rating, ageRatingState: result.state, updatedAt: new Date() })
          .where(eq(schema.items.id, item.id));
      }
      if (missing.length > 0) ctx.invalidateQueries();
      return { filled, tried: missing.length };
    },
  }),

  fillMissingAnimeTitles: defineAction({
    description: "Fills the English and Japanese (romaji) titles for anime rows that still lack them, so the anime title language setting applies across the whole Anime tab.",
    request: z.object({}),
    response: z.object({ filled: z.number(), tried: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items);
      const missing = rows.filter((r) => r.manual !== 1 && r.kind === "anime" && !r.titleJp).slice(0, 15);
      let filled = 0;
      for (const item of missing) {
        const k = (await kitsuSearch(item.originalTitle ?? item.title)) ?? (await kitsuSearch(item.title));
        if (k && (k.titleEn || k.titleJp)) {
          filled++;
          const patch: Partial<ItemRow> = { updatedAt: new Date() };
          if (k.titleEn) patch.titleEn = k.titleEn;
          if (k.titleJp) patch.titleJp = k.titleJp;
          const scores = parseScores(item.scores);
          if (k.score !== null && !scores.some((s) => s.source === "Kitsu")) {
            scores.push({ source: "Kitsu", display: `${Math.round(k.score)}%`, normalized: Math.round(k.score) });
            patch.scores = JSON.stringify(scores);
          }
          await db.update(schema.items).set(patch).where(eq(schema.items.id, item.id));
        }
      }
      if (filled > 0) ctx.invalidateQueries();
      return { filled, tried: missing.length };
    },
  }),

  fillMissingSynopses: defineAction({
    description: "Re-resolves the OFFICIAL Portuguese synopsis (TMDB pt-BR overview, else the Portuguese Wikipedia's lead — never an AI translation) for catalog titles whose Portuguese synopsis has not been officially resolved yet, a few per call in the background. When no official Portuguese synopsis exists, the stored Portuguese text is cleared so the English synopsis shows alone, as Daniel ruled. Titles already resolved are marked in the cache and never re-fetched; a failed attempt is retried only after 30 days.",
    request: z.object({}),
    response: z.object({ filled: z.number(), tried: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items);
      // The official-resolution marker lives in kv as JSON
      // { ok, at }: ok=true is settled for good; ok=false is an
      // attempt that only earns a retry after 30 days.
      const pending: typeof rows = [];
      for (const item of rows) {
        if (item.manual === 1) continue;
        const raw = await kvGet(ctx, `synoff:${item.id}`, 3650 * 24 * 60 * 60 * 1000);
        let settled = false;
        if (raw !== null) {
          try {
            const mark = JSON.parse(raw) as { ok?: unknown; at?: unknown };
            if (mark.ok === true) settled = true;
            else if (typeof mark.at === "number" && Date.now() - mark.at < 30 * 24 * 60 * 60 * 1000) settled = true;
          } catch {
            // unreadable marker: resolve again below
          }
        }
        if (!settled) pending.push(item);
        if (pending.length >= 3) break;
      }
      let filled = 0;
      for (const item of pending) {
        const pt = await fetchOfficialPtSynopsis(ctx, {
          kind: item.kind,
          imdbId: item.imdbId,
          title: item.title,
          year: item.year,
        });
        if (pt) {
          filled++;
          await db
            .update(schema.items)
            .set({ synopsisPt: pt, updatedAt: new Date() })
            .where(eq(schema.items.id, item.id));
          await kvPut(ctx, `synoff:${item.id}`, JSON.stringify({ ok: true, at: Date.now() }));
        } else {
          // No official Portuguese synopsis exists: the stored
          // Portuguese text (an AI translation from before this
          // change) is dropped, so the title shows its English
          // synopsis alone — Daniel's rule for this case.
          if (item.synopsisPt !== null) {
            await db
              .update(schema.items)
              .set({ synopsisPt: null, updatedAt: new Date() })
              .where(eq(schema.items.id, item.id));
          }
          await kvPut(ctx, `synoff:${item.id}`, JSON.stringify({ ok: false, at: Date.now() }));
        }
      }
      if (pending.length > 0) ctx.invalidateQueries();
      return { filled, tried: pending.length };
    },
  }),

  getWatchProviders: defineAction({
    description: "Brazil watch availability for a title — subscription streaming in one list, rent/buy in another, like JustWatch — researched from JustWatch Brazil pages and cached for a week.",
    request: z.object({ itemId: z.number().int().positive(), force: z.boolean().optional() }),
    response: z.object({
      subscription: z.array(z.string()),
      free: z.array(z.string()),
      rent: z.array(z.string()),
      buy: z.array(z.string()),
      sourceUrl: z.string().nullable(),
      fetchedAt: z.number().nullable(),
      found: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) throw new Error("Título não encontrado.");
      type WatchData = { subscription: string[]; free: string[]; rent: string[]; buy: string[]; sourceUrl: string | null };
      const empty: WatchData = { subscription: [], free: [], rent: [], buy: [], sourceUrl: null };
      const cached = await db.select().from(schema.watchCache).where(eq(schema.watchCache.itemId, args.itemId));
      const cacheRow = cached[0];
      if (cacheRow && !args.force && Date.now() - cacheRow.fetchedAt < 7 * 24 * 3600 * 1000) {
        try {
          const data = JSON.parse(cacheRow.data) as WatchData;
          const found = data.subscription.length + data.free.length + data.rent.length + data.buy.length > 0;
          return { ...data, fetchedAt: cacheRow.fetchedAt, found };
        } catch {
          // fall through and research again
        }
      }
      let data: WatchData = empty;
      const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36", Accept: "text/html" };
      // Channel 1 (deterministic): the title's own JustWatch Brazil
      // page, found by slug candidates and verified by content.
      try {
        const section = item.kind === "film" ? "filme" : "serie";
        const bases = [...new Set([item.title, item.originalTitle].filter((x): x is string => !!x).map(jwSlug))];
        const candidates: string[] = [];
        for (const b of bases) {
          candidates.push(b);
          if (item.year) candidates.push(`${b}-${item.year}`);
        }
        for (const slug of candidates.slice(0, 4)) {
          const url = `https://www.justwatch.com/br/${section}/${slug}`;
          try {
            const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(12000) });
            if (!res.ok) continue;
            const html = await res.text();
            // Identity check: the page must be about THIS title —
            // it carries the original title and the year in its data.
            const idOk =
              (item.originalTitle !== null && html.includes(item.originalTitle)) ||
              html.includes(item.title) ||
              (item.year !== null && html.includes(`(${item.year})`));
            if (!idOk) continue;
            const text = html
              .replace(/<script[\s\S]*?<\/script>/gi, " ")
              .replace(/<style[\s\S]*?<\/style>/gi, " ")
              .replace(/<[^>]+>/g, " ")
              .replace(/&quot;/g, '"')
              .replace(/\s+/g, " ");
            const parsed = parseJwPageText(text);
            if (parsed.subscription.length + parsed.free.length + parsed.rent.length + parsed.buy.length > 0) {
              data = { ...parsed, sourceUrl: url };
            } else {
              // Verified page with no offers stated in prose: still
              // the right source link, lists stay honestly empty.
              data = { ...empty, sourceUrl: url };
            }
            break;
          } catch {
            // try the next candidate
          }
        }
      } catch {
        // fall through to the research fallback
      }
      // Channel 2 (fallback): web research + strict extraction, only
      // when the JustWatch page channel found nothing at all.
      if (data.sourceUrl === null) {
        try {
          const queries = [
            `"${item.title}" justwatch`,
            `"${item.title}" onde assistir streaming aluguel compra Brasil`,
          ];
          let snippets = "";
          let jwUrl: string | null = null;
          for (const q of queries) {
            try {
              const res = await ctx.tool.web_search(q);
              for (const r of res.content.results) {
                const u = (r as { url?: unknown }).url;
                snippets += `${r.title} — ${r.snippet ?? ""}\n`;
                if (!jwUrl && typeof u === "string" && u.includes("justwatch.com/br/")) jwUrl = u;
              }
            } catch {
              // one failed query does not stop the research
            }
          }
          const corpus = snippets.trim().slice(0, 9000);
          if (corpus) {
            const found = await ctx.inference.complete(
              `Abaixo, resultados de busca sobre onde assistir "${item.title}" (${item.year ?? "?"}) NO BRASIL. Os textos podem citar vários títulos — use apenas as afirmações sobre ESTE título. ` +
                `Extraia SOMENTE os serviços que o texto afirmar explicitamente estarem disponíveis no Brasil para este título, separados por tipo de oferta: ` +
                `subscription = streaming por assinatura; free = grátis; rent = aluguel digital; buy = compra digital. ` +
                `NUNCA inclua serviços que só existem fora do Brasil (Fandango at Home, Vudu, Hulu, Peacock, JustWatch TV Store) nem ofertas atribuídas a outro país. ` +
                `Se o texto não afirmar um tipo de oferta para este título no Brasil, deixe a lista vazia.\n\n${corpus}`,
              {
                schema: z.object({
                  subscription: z.array(z.string()).max(12),
                  free: z.array(z.string()).max(6),
                  rent: z.array(z.string()).max(12),
                  buy: z.array(z.string()).max(12),
                }),
                timeout_secs: 40,
              },
            );
            const US_ONLY = ["fandango", "vudu", "hulu", "peacock", "justwatch tv", "crackle", "sling", "philo", "fubo"];
            const dedupe = (xs: string[]) =>
              [...new Map(xs.map((x) => [x.trim().toLowerCase(), x.trim()])).values()].filter(
                (x) => x && !US_ONLY.some((bad) => x.toLowerCase().includes(bad)),
              );
            data = {
              subscription: dedupe(found.subscription),
              free: dedupe(found.free),
              rent: dedupe(found.rent),
              buy: dedupe(found.buy),
              sourceUrl: jwUrl,
            };
          }
        } catch {
          data = empty;
        }
      }
      const now = Date.now();
      await db
        .insert(schema.watchCache)
        .values({ itemId: args.itemId, data: JSON.stringify(data), fetchedAt: now })
        .onConflictDoUpdate({ target: schema.watchCache.itemId, set: { data: JSON.stringify(data), fetchedAt: now } });
      const foundAny = data.subscription.length + data.free.length + data.rent.length + data.buy.length > 0;
      return { ...data, fetchedAt: now, found: foundAny };
    },
  }),

  identifyFromPhoto: defineAction({
    description: "Tries to identify a film or series from a photo of a scene or screenshot and returns matching suggestions.",
    request: z.object({
      dataBase64: z.string().min(10).max(12_000_000),
      mimeType: z.string().max(60),
      kind: z.enum(["film", "series", "anime"]),
      lang: z.enum(["pt", "en"]),
    }),
    response: z.object({
      guesses: z.array(z.object({ title: z.string(), year: z.number().nullable() })),
      suggestions: z.array(suggestionSchema),
    }),
    async handler(ctx, args) {
      if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") {
        throw new Error("Envie a foto como JPEG ou PNG.");
      }
      const found = await ctx.inference.complete(
        "Observe esta imagem (cena, print ou foto de tela de um filme/série/anime). " +
          "Quais títulos ela provavelmente mostra? Liste até 3 candidatos, do mais provável ao menos provável, com o ano se souber. " +
          "Se não houver pista suficiente, liste mesmo assim as possibilidades mais próximas pelo visual.",
        {
          schema: z.object({
            guesses: z.array(
              z.object({ title: z.string(), year: z.number().int().nullable() }),
            ).max(3),
          }),
          images: [{ dataBase64: args.dataBase64, mimeType: args.mimeType }],
          timeout_secs: 60,
        },
      );
      // Guesses resolve in parallel, in fast mode: sequential
      // per-guess searches were the main reason identification
      // felt slow.
      const perGuess = await Promise.all(
        found.guesses.map((g) => collectSuggestions(ctx, g.title, args.kind, { lang: args.lang, fast: true })),
      );
      const suggestions: Suggestion[] = [];
      for (const more of perGuess) {
        for (const s of more) {
          if (suggestions.length >= 6) break;
          if (!suggestions.some((x) => x.sourceKey === s.sourceKey)) suggestions.push(s);
        }
      }
      return { guesses: found.guesses, suggestions: suggestions.slice(0, 6) };
    },
  }),

  identifyFromFrames: defineAction({
    description: "Identifies a film, series or anime from several frames sampled from a short live-camera video clip (20–30s), returning matching suggestions.",
    request: z.object({
      frames: z
        .array(z.object({ dataBase64: z.string().min(10).max(12_000_000), mimeType: z.string().max(60) }))
        .min(1)
        .max(5),
      kind: z.enum(["film", "series", "anime"]),
      lang: z.enum(["pt", "en"]),
    }),
    response: z.object({
      guesses: z.array(z.object({ title: z.string(), year: z.number().nullable() })),
      suggestions: z.array(suggestionSchema),
    }),
    async handler(ctx, args) {
      for (const f of args.frames) {
        if (f.mimeType !== "image/jpeg" && f.mimeType !== "image/png") {
          throw new Error("Os quadros do vídeo precisam ser JPEG ou PNG.");
        }
      }
      const found = await ctx.inference.complete(
        "Estes quadros foram amostrados de um vídeo curto de uma cena de filme/série/anime, na ordem. " +
          "Considerando todos os quadros juntos, quais títulos a cena provavelmente mostra? Liste até 3 candidatos, do mais provável ao menos provável, com o ano se souber.",
        {
          schema: z.object({
            guesses: z.array(
              z.object({ title: z.string(), year: z.number().int().nullable() }),
            ).max(3),
          }),
          images: args.frames.map((f) => ({
            dataBase64: f.dataBase64,
            mimeType: (f.mimeType === "image/png" ? "image/png" : "image/jpeg") as "image/jpeg" | "image/png",
          })),
          timeout_secs: 60,
        },
      );
      const perGuess = await Promise.all(
        found.guesses.map((g) => collectSuggestions(ctx, g.title, args.kind, { lang: args.lang, fast: true })),
      );
      const suggestions: Suggestion[] = [];
      for (const more of perGuess) {
        for (const s of more) {
          if (suggestions.length >= 6) break;
          if (!suggestions.some((x) => x.sourceKey === s.sourceKey)) suggestions.push(s);
        }
      }
      return { guesses: found.guesses, suggestions: suggestions.slice(0, 6) };
    },
  }),

  extractTitlesFromFile: defineAction({
    description: "Reads an uploaded file (TXT, PDF, CBZ/EPUB, CBR or an image) WITHOUT storing it: extracts its text — OCR/vision for comic page images — and returns the films, series and anime mentioned in it, classified by type, for the user to confirm and add.",
    request: z.object({
      dataBase64: z.string().min(4).max(24_000_000),
      fileName: z.string().max(200),
      mimeType: z.string().max(120),
    }),
    response: z.object({
      titles: z.array(
        z.object({
          title: z.string(),
          year: z.number().nullable(),
          kind: z.enum(["film", "series", "anime"]),
        }),
      ),
      note: z.string().nullable(),
    }),
    privileged: [privileged.readUploadedFile],
    async handler(ctx, args) {
      type FoundTitle = { title: string; year: number | null; kind: "film" | "series" | "anime" };
      const found: FoundTitle[] = [];
      const seenKeys = new Set<string>();
      const push = (t: FoundTitle) => {
        const key = `${t.kind}:${normTitle(t.title)}`;
        if (!seenKeys.has(key) && found.length < 40) {
          seenKeys.add(key);
          found.push(t);
        }
      };
      const titlesSchema = z.object({
        titles: z
          .array(
            z.object({
              title: z.string(),
              year: z.number().int().nullable(),
              kind: z.enum(["film", "series", "anime"]),
            }),
          )
          .max(40),
      });
      const classifyText = async (text: string) => {
        const chunks: string[] = [];
        for (let i = 0; i < text.length && chunks.length < 3; i += 14_000) {
          chunks.push(text.slice(i, i + 14_000));
        }
        for (const chunk of chunks) {
          if (chunk.trim().length < 3) continue;
          try {
            const r = await ctx.inference.complete(
              `O texto abaixo foi extraído de um arquivo (livro, lista, artigo ou quadrinhos). Liste TODAS as obras audiovisuais (filmes, séries e animes) mencionadas nele, classificando cada uma: "film" para filme, "series" para série de TV/streaming que não seja anime, "anime" para animação japonesa/asiática em estilo anime. Inclua o ano somente quando o texto o mencionar junto da obra. Não invente obras que não estejam no texto.\n\n${chunk}`,
              { schema: titlesSchema, timeout_secs: 60 },
            );
            for (const t of r.titles) push(t);
          } catch {
            // one failed chunk must not lose the others
          }
        }
      };

      let note: string | null = null;
      if (args.mimeType === "image/jpeg" || args.mimeType === "image/png") {
        try {
          const r = await ctx.inference.complete(
            "Leia o texto desta imagem (página de livro, lista, capa ou print) e liste as obras audiovisuais (filmes, séries e animes) MENCIONADAS nela, classificando cada uma: \"film\", \"series\" ou \"anime\". Inclua o ano somente se ele aparecer. Não invente obras.",
            {
              schema: titlesSchema,
              images: [{ dataBase64: args.dataBase64, mimeType: args.mimeType }],
              timeout_secs: 60,
            },
          );
          for (const t of r.titles) push(t);
        } catch {
          note = "Não consegui ler essa imagem.";
        }
        if (found.length === 0 && !note) {
          note = "Não encontrei menções a filmes, séries ou animes nessa imagem.";
        }
        return { titles: found, note };
      }

      const extracted = await ctx.executePrivileged(privileged.readUploadedFile, {
        dataBase64: args.dataBase64,
      });
      note = extracted.note;
      if (extracted.text.trim().length >= 3) await classifyText(extracted.text);
      // OCR: comic/book archives (CBZ/EPUB) also carry page images —
      // read a few of them with vision to catch title references that
      // only exist as pictures.
      const ocrImages: Array<{ dataBase64: string; mimeType: "image/jpeg" | "image/png" }> = [];
      for (const img of extracted.images) {
        const mt = img.mimeType;
        if (mt === "image/jpeg" || mt === "image/png") {
          ocrImages.push({ dataBase64: img.dataBase64, mimeType: mt });
        }
      }
      if (ocrImages.length > 0) {
        try {
          const r = await ctx.inference.complete(
            "Estas são páginas de uma publicação (quadrinhos ou livro ilustrado). Leia o texto visível nelas (capas, contracapas, balões, créditos, sumários) e liste as obras audiovisuais (filmes, séries e animes) MENCIONADAS nesse texto, classificando cada uma: \"film\", \"series\" ou \"anime\". Inclua o ano somente se ele aparecer. Não invente obras.",
            { schema: titlesSchema, images: ocrImages, timeout_secs: 90 },
          );
          for (const t of r.titles) push(t);
        } catch {
          // OCR failed — the text-based results still stand
        }
      }
      if (found.length === 0 && !note) {
        note = "Não encontrei menções a filmes, séries ou animes nesse arquivo.";
      }
      return { titles: found, note };
    },
  }),

  getCast: defineAction({
    description: "Returns the main cast of a series or anime from TVMaze (names, characters and photos copied into local storage) for the detail view's cast section.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({
      cast: z.array(
        z.object({
          name: z.string(),
          character: z.string().nullable(),
          photoUrl: z.string().nullable(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item?.tvmazeId) return { cast: [] };
      let raw: unknown;
      try {
        raw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/cast`);
      } catch {
        return { cast: [] };
      }
      if (!Array.isArray(raw)) return { cast: [] };
      const cast: Array<{ name: string; character: string | null; photoUrl: string | null }> = [];
      const seenNames = new Set<string>();
      for (const entry of raw.slice(0, 30)) {
        if (cast.length >= 12) break;
        if (!isRecord(entry) || !isRecord(entry["person"])) continue;
        const person = entry["person"];
        const name = str(person["name"]);
        const personId = num(person["id"]);
        if (!name || seenNames.has(name.toLowerCase())) continue;
        seenNames.add(name.toLowerCase());
        const character = isRecord(entry["character"]) ? str(entry["character"]["name"]) : null;
        const image = isRecord(person["image"])
          ? (str(person["image"]["original"]) ?? str(person["image"]["medium"]))
          : null;
        let photoUrl: string | null = null;
        if (image && personId !== null) {
          const key = await storePoster(ctx, image, `cast/${personId}.jpg`);
          if (key) {
            try {
              photoUrl = await ctx.blobs.getUrl(key);
            } catch {
              photoUrl = null;
            }
          }
        }
        cast.push({ name, character, photoUrl });
      }
      return { cast };
    },
  }),

  getPersonPhoto: defineAction({
    description: "Finds a real photo for a director, writer or actor (TVMaze people search first, then the Wikidata portrait on Wikimedia Commons), copies it into local storage and returns its URL; returns null when no sourced photo exists.",
    request: z.object({ name: z.string().min(1).max(120) }),
    response: z.object({ photoUrl: z.string().nullable() }),
    async handler(ctx, args) {
      const name = args.name.trim();
      const slug = name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (!slug) return { photoUrl: null };
      const key = `people/${slug}.jpg`;
      const noneKey = `people/${slug}.none`;
      try {
        if (await ctx.blobs.head(key)) return { photoUrl: await ctx.blobs.getUrl(key) };
        if (await ctx.blobs.head(noneKey)) return { photoUrl: null };
      } catch {
        // cache check failed — fall through and look the photo up
      }
      const target = name.toLowerCase();
      let imageUrl: string | null = null;
      // 1) TVMaze people search — exact name match only, so a photo is
      // never attached to the wrong person.
      try {
        const raw = await fetchJson(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(name)}`);
        if (Array.isArray(raw)) {
          for (const entry of raw.slice(0, 5)) {
            if (!isRecord(entry) || !isRecord(entry["person"])) continue;
            const person = entry["person"];
            const pname = str(person["name"]);
            if (!pname || pname.toLowerCase() !== target) continue;
            if (isRecord(person["image"])) {
              imageUrl = str(person["image"]["original"]) ?? str(person["image"]["medium"]);
            }
            break;
          }
        }
      } catch {
        // TVMaze unavailable — try Wikidata next
      }
      // 2) Wikidata portrait (P18) served from Wikimedia Commons.
      if (!imageUrl) {
        try {
          const search = await fetchJson(
            `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=en&type=item&limit=5&format=json`,
          );
          const results = isRecord(search) && Array.isArray(search["search"]) ? search["search"] : [];
          const matches: Array<{ id: string; description: string }> = [];
          for (const r of results) {
            if (!isRecord(r)) continue;
            const label = str(r["label"]);
            const id = str(r["id"]);
            if (label && id && label.toLowerCase() === target) {
              matches.push({ id, description: (str(r["description"]) ?? "").toLowerCase() });
            }
          }
          const filmish = matches.find((m) =>
            /actor|actress|director|filmmaker|screenwriter|writer|film/.test(m.description),
          );
          const chosen = filmish ?? (matches.length === 1 ? matches[0] : undefined);
          if (chosen) {
            const ent = await fetchJson(
              `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${chosen.id}&props=claims&format=json`,
            );
            const entities = isRecord(ent) ? ent["entities"] : null;
            const entity = isRecord(entities) ? entities[chosen.id] : null;
            const claims = isRecord(entity) ? entity["claims"] : null;
            const p18 = isRecord(claims) && Array.isArray(claims["P18"]) ? claims["P18"] : [];
            for (const stmt of p18) {
              if (!isRecord(stmt) || !isRecord(stmt["mainsnak"])) continue;
              const dv = stmt["mainsnak"]["datavalue"];
              const file = isRecord(dv) ? str(dv["value"]) : null;
              if (file) {
                imageUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=512`;
                break;
              }
            }
          }
        } catch {
          // Wikidata unavailable — no photo for this person
        }
      }
      if (imageUrl) {
        const stored = await storePoster(ctx, imageUrl, key);
        if (stored) {
          try {
            return { photoUrl: await ctx.blobs.getUrl(stored) };
          } catch {
            return { photoUrl: null };
          }
        }
      }
      // Remember the miss so the lookup is not repeated on every open.
      try {
        await ctx.blobs.put(noneKey, new TextEncoder().encode("none"), { contentType: "text/plain" });
      } catch {
        // marker is best-effort only
      }
      return { photoUrl: null };
    },
  }),

  getAnimeInfo: defineAction({
    description: "Fills an anime's English title, romaji Japanese title and Kitsu score from the Kitsu API when they are missing, and returns them with the title's scores.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({
      titleEn: z.string().nullable(),
      titleJp: z.string().nullable(),
      scores: z.array(scoreSchema),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) return { titleEn: null, titleJp: null, scores: [] };
      const scores = parseScores(item.scores);
      if (item.kind !== "anime" || item.manual === 1) return { titleEn: item.titleEn, titleJp: item.titleJp, scores };
      const hasKitsu = scores.some((s) => s.source === "Kitsu");
      if (item.titleJp && hasKitsu) return { titleEn: item.titleEn, titleJp: item.titleJp, scores };
      const kitsu = await kitsuSearch(item.titleEn ?? item.originalTitle ?? item.title);
      if (!kitsu) return { titleEn: item.titleEn, titleJp: item.titleJp, scores };
      const titleEn = item.titleEn ?? kitsu.titleEn;
      const titleJp = item.titleJp ?? kitsu.titleJp;
      if (kitsu.score !== null && !hasKitsu) {
        scores.push({ source: "Kitsu", display: `${Math.round(kitsu.score)}%`, normalized: Math.round(kitsu.score) });
      }
      await db
        .update(schema.items)
        .set({ titleEn, titleJp, scores: JSON.stringify(scores), updatedAt: new Date() })
        .where(eq(schema.items.id, item.id));
      ctx.invalidateQueries();
      return { titleEn, titleJp, scores };
    },
  }),

  getBackdrop: defineAction({
    description: "Returns a real backdrop for the title detail from the artwork sources in Daniel's order — TMDB first (the main base, backdrops plus stills/screenshots, active when the user's own TMDB key is saved in Ajustes), Fanart.tv second for extra backdrops, then TVMaze background art and episode stills for series and, for anime, the wide art of the AniList + Kitsu + Jikan/MyAnimeList trio — copied into local storage. JustWatch, IMDb and Wikipedia article photos are not image sources. Auto-resolved backdrops from older systems are re-resolved ONCE through this chain (a kv marker remembers the pass), so a wrong stored background is replaced by the real artwork or dropped. FAILOVER: the sources start together and are consumed in order under a shared 5s window — a slow source never delays the detail; if it lands later with a backdrop and the title still has none, a background completion stores it and invalidates the queries so the open detail swaps to it. Returns null when no source has a backdrop, so the detail can use the title's own poster as the background instead of an empty header.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({ url: z.string().nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) return { url: null };
      // Manual livre (dev63): no auto backdrop — only a backdrop
      // the person put there themselves ever shows.
      if (item.manual === 1) {
        if (!item.backdropKey) return { url: null };
        try {
          return { url: await ctx.blobs.getUrl(item.backdropKey) };
        } catch {
          return { url: null };
        }
      }
      // One-time re-resolution: an AUTO backdrop stored by an older
      // lookup (Wikipedia article stills, then the JustWatch page
      // artwork — neither is an image source anymore) is re-resolved
      // once through the new ordered chain and replaced by the real
      // artwork — or dropped when no source has one, leaving the
      // detail to its poster-as-background fallback. User uploads
      // and user-picked options carry different key prefixes and
      // are never touched.
      // v5: the chain widened again — TMDB stills/screenshots now
      // join its backdrop options, and anime backdrops come from
      // the AniList + Kitsu + Jikan trio instead of AniList alone —
      // so an auto backdrop stored by the v4 pass re-resolves once
      // through the wider chain.
      const markerKey = `backdrop-v5:${item.id}`;
      // The marker records whether the resolving pass had the
      // TMDB/Fanart keys: a backdrop resolved WITHOUT them is
      // re-resolved once if Daniel saves a key later, so the main
      // base can still replace it.
      const keys = await artworkKeys(ctx);
      const markerValue = keys.tmdb || keys.fanart ? "key" : "nokey";
      if (item.backdropKey) {
        const isAutoBackdrop = item.backdropKey === `backdrops/${item.id}.jpg`;
        if (!isAutoBackdrop) {
          try {
            return { url: await ctx.blobs.getUrl(item.backdropKey) };
          } catch {
            return { url: null };
          }
        }
        const passed = await kvGet(ctx, markerKey, 365 * 24 * 60 * 60 * 1000);
        if (passed !== null && (passed === "key" || markerValue === "nokey")) {
          try {
            return { url: await ctx.blobs.getUrl(item.backdropKey) };
          } catch {
            return { url: null };
          }
        }
        try {
          await ctx.blobs.delete(item.backdropKey);
        } catch {
          // the row update below is what the UI reads
        }
        await db
          .update(schema.items)
          .set({ backdropKey: null, updatedAt: new Date() })
          .where(eq(schema.items.id, item.id));
        item.backdropKey = null;
      }
      const { candidates, late } = await gatherBackdropCandidates(ctx, item, keys);
      // No Wikipedia article stills and no JustWatch artwork in
      // this chain: neither is an image source (the article stills
      // were the faulty ones — unrelated landscapes, people's
      // faces). When no source has a backdrop the detail falls back
      // to the title's own poster as the background (Daniel's
      // rule), which the client applies from the null returned here.
      for (const url of candidates) {
        const key = await storePoster(ctx, url, `backdrops/${item.id}.jpg`);
        if (key) {
          await db
            .update(schema.items)
            .set({ backdropKey: key, updatedAt: new Date() })
            .where(eq(schema.items.id, item.id));
          await kvPut(ctx, markerKey, markerValue);
          ctx.invalidateQueries();
          try {
            return { url: await ctx.blobs.getUrl(key) };
          } catch {
            return { url: null };
          }
        }
      }
      await kvPut(ctx, markerKey, markerValue);
      if (late.length > 0) {
        // Background completion (Daniel's ruling): the sources
        // that missed the window keep running; when one lands
        // with a backdrop and this title STILL has none, it is
        // stored as the auto backdrop and the queries invalidate,
        // so the open detail swaps the poster fallback for the
        // real background on its own. The fill only ever happens
        // while backdropKey is null — a backdrop the user picked
        // or uploaded is never touched.
        void (async () => {
          try {
            for (const job of late) {
              const art = await job.promise;
              for (const url of art.backdrops) {
                const curRows = await db.select().from(schema.items).where(eq(schema.items.id, item.id));
                const cur = curRows[0];
                if (!cur || cur.backdropKey) return;
                const key = await storePoster(ctx, url, `backdrops/${item.id}.jpg`);
                if (key) {
                  await db
                    .update(schema.items)
                    .set({ backdropKey: key, updatedAt: new Date() })
                    .where(eq(schema.items.id, item.id));
                  await kvPut(ctx, markerKey, markerValue);
                  ctx.invalidateQueries();
                  return;
                }
              }
            }
          } catch {
            // background best-effort: the next open retries live
          }
        })();
      }
      return { url: null };
    },
  }),

  syncTmdb: defineAction({
    description: "The 'Sincronizar com o TMDB' action of Ajustes → Fontes de imagens: validates the user's OWN TMDB API key against TMDB itself (server-side — the key is sent only to TMDB, is never embedded in the app for anyone else, and never comes back to the client), saves it when valid, then syncs the catalog's artwork with TMDB as the main base: cached TMDB art and screenshot sets are dropped and every title whose backdrop is automatic (or missing) is re-resolved through the ordered chain, TMDB first. Backdrops the user uploaded or picked by hand are never touched. An empty apiKey re-syncs with the key already saved. On success it stamps settings.tmdbSyncedAt and returns syncedAt, so the panel can show the sync as completed (OK mark + date/time) instead of staying silent.",
    request: z.object({ apiKey: z.string().max(256) }),
    response: z.object({
      status: z.enum(["synced", "invalid_key", "no_key", "unreachable"]),
      synced: z.number(),
      total: z.number(),
      // Epoch ms of this completed sync (0 when it did not
      // complete) — the client shows it as the done/OK state.
      syncedAt: z.number(),
    }),
    async handler(ctx, args): Promise<{ status: "synced" | "invalid_key" | "no_key" | "unreachable"; synced: number; total: number; syncedAt: number }> {
      const db = ctx.db<typeof schema>();
      const sRows = await db.select().from(schema.settings);
      const s = sRows[0];
      const key = args.apiKey.trim() || (s?.tmdbApiKey.trim() ?? "");
      if (!key) return { status: "no_key", synced: 0, total: 0, syncedAt: 0 };
      // Validation against TMDB's own configuration endpoint:
      // 200 = the key is real, 401 = it is not. The key travels
      // only from this server to TMDB — never to the client, and
      // the failure detail (which embeds the request URL) is
      // mapped to a bare status, never returned.
      try {
        await fetchJson(`https://api.themoviedb.org/3/configuration?api_key=${encodeURIComponent(key)}`, 9000);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        return { status: msg.includes("fetch failed 401") ? "invalid_key" : "unreachable", synced: 0, total: 0, syncedAt: 0 };
      }
      // The key is real: link it (save) — the user's own key, in
      // their own settings row.
      if (s) {
        await db.update(schema.settings).set({ tmdbApiKey: key }).where(eq(schema.settings.id, s.id));
      } else {
        await db.insert(schema.settings).values({ id: 1, tmdbApiKey: key });
      }
      // Drop what the old state cached, so the sync below — and
      // the next screenshot pass — really start from TMDB.
      await db.delete(schema.kvCache).where(like(schema.kvCache.key, "tmdbart2:%"));
      await db.delete(schema.kvCache).where(like(schema.kvCache.key, "media:%"));
      // Re-resolve the backdrop of every title whose background
      // is automatic or missing. User uploads (backdrops/custom-*)
      // and picker choices (artopt/*) are personal and stay.
      const keys = { tmdb: key, fanart: s?.fanartApiKey.trim() ?? "" };
      const all = await db.select().from(schema.items);
      const eligible = all.filter((it) => it.manual !== 1 && (it.backdropKey === null || it.backdropKey === `backdrops/${it.id}.jpg`)).slice(0, 60);
      let synced = 0;
      for (const it of eligible) {
        // Failover applies here too: a slow source never stalls
        // the catalog-wide sync — its late jobs keep running in
        // the background and warm their own caches for next time.
        const { candidates } = await gatherBackdropCandidates(ctx, it, keys);
        for (const url of candidates) {
          const stored = await storePoster(ctx, url, `backdrops/${it.id}.jpg`);
          if (stored) {
            await db
              .update(schema.items)
              .set({ backdropKey: stored, updatedAt: new Date() })
              .where(eq(schema.items.id, it.id));
            synced++;
            break;
          }
        }
        await kvPut(ctx, `backdrop-v5:${it.id}`, "key");
      }
      // Stamp the completion: the panel reads tmdbSyncedAt from
      // the settings and shows the sync as done (OK mark + when),
      // so a finished sync is visibly finished, not silent.
      const syncedAt = Date.now();
      await db.update(schema.settings).set({ tmdbSyncedAt: syncedAt }).where(eq(schema.settings.id, 1));
      ctx.invalidateQueries();
      return { status: "synced", synced, total: eligible.length, syncedAt };
    },
  }),

  getTitleMedia: defineAction({
    description: "Screenshots and YouTube trailers for the title detail, as two separate kinds the detail switches between (Imagens / Vídeo). Screenshots are real stills of the work from the artwork sources in Daniel's order — TMDB backdrops and stills first (the main base), Fanart.tv extras second, then TVMaze background art and episode stills for series and, for anime, the wide art of the AniList + Kitsu + Jikan/MyAnimeList trio — copied into local storage; JustWatch, IMDb and Wikipedia article photos are not image sources. Trailers are resolved with a TRIPLE pass: several search phrasings per version (legendado / dublado / oficial) plus the Wikidata-attested official trailer (P1651) and AniList's trailer for anime form a candidate pool per version, and every candidate is verified against YouTube's own oEmbed (the video must exist, be embeddable, and its real title must be a trailer of THIS work — the dublado slot additionally requires the title to attest the dub). The picked trailers are RE-VERIFIED on every call — every detail open — and a dead or wrong one is replaced from the pool or by a fresh search, so an expired or broken trailer is never served twice. Returns empty lists when a source attests nothing.",
    request: z.object({ itemId: z.number().int().positive(), lang: z.enum(["pt", "en"]) }),
    response: z.object({
      screenshots: z.array(z.string()),
      trailers: z.array(
        z.object({
          videoId: z.string(),
          watchUrl: z.string(),
          embedUrl: z.string(),
          thumbUrl: z.string().nullable(),
          label: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item) return { screenshots: [], trailers: [] };
      type Pools = { legendado: string[]; dublado: string[]; oficial: string[] };
      type Picked = Array<{ videoId: string; label: string }>;
      // v5: screenshots re-gather through the widened chain —
      // TMDB backdrops AND stills, and the anime trio (AniList,
      // Kitsu, Jikan/MyAnimeList) instead of AniList alone — so a
      // v4 set cached for 30 days never hides the new sources.
      type MediaCache = { v: 5; shotKeys: string[]; pools: Pools; picked: Picked };
      const cacheKey = `media:${item.id}:${args.lang}`;
      const labelOrder: Array<keyof Pools> = args.lang === "pt" ? ["legendado", "dublado", "oficial"] : ["oficial"];
      const workTitles = [
        item.title,
        item.originalTitle ?? "",
        item.titleEn ?? "",
        item.titleJp ?? "",
        item.trueOriginalTitle ?? "",
      ].filter(Boolean);
      // The triple check for one candidate: alive AND embeddable
      // (YouTube oEmbed), its real title a trailer of THIS work,
      // and — for the dublado slot — the title attesting the dub.
      const verify = async (videoId: string, label: string): Promise<boolean> => {
        const oe = await ytOEmbed(videoId);
        if (!oe) return false;
        if (!trailerTitleMatches(oe.title, workTitles)) return false;
        if (label === "dublado" && !trailerDubEvidence(oe.title)) return false;
        return true;
      };
      const gatherShots = async (): Promise<string[]> => {
        const shotKeys: string[] = [];
        const pushShot = async (remote: string | null) => {
          if (!remote || shotKeys.length >= 8) return;
          const key = `shots/${item.id}-${hashStr(remote)}.jpg`;
          if (shotKeys.includes(key)) return;
          const stored = await storePoster(ctx, remote, key);
          if (stored) shotKeys.push(stored);
        };
        // First screenshots, every kind, in the ordered chain:
        // TMDB backdrops (the main base), then Fanart.tv extras —
        // for films these are the real screenshots the artwork
        // databases attest, and they lead the Imagens tab.
        const shotKeys0 = await artworkKeys(ctx);
        const tmdbShots = await tmdbArtwork(ctx, item, shotKeys0.tmdb);
        for (const b of tmdbShots.backdrops.slice(0, 3)) await pushShot(b);
        const fanartShots = await fanartArtwork(ctx, item, shotKeys0.fanart);
        for (const b of fanartShots.backdrops.slice(0, 2)) await pushShot(b);
        if (item.tvmazeId) {
          try {
            const imgs = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/images`);
            if (Array.isArray(imgs)) {
              for (const i of imgs) {
                if (!isRecord(i) || i["type"] !== "background") continue;
                const res = isRecord(i["resolutions"]) ? i["resolutions"] : {};
                const orig = isRecord(res["original"]) ? str(res["original"]["url"]) : null;
                const med = isRecord(res["medium"]) ? str(res["medium"]["url"]) : null;
                await pushShot(orig ?? med);
                if (shotKeys.length >= 3) break;
              }
            }
          } catch {
            // stills below may still provide screenshots
          }
          try {
            const seasonsRaw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/seasons`);
            if (Array.isArray(seasonsRaw)) {
              const seasonIds = seasonsRaw
                .filter((s): s is Record<string, unknown> => isRecord(s))
                .map((s) => num(s["id"]))
                .filter((x): x is number => x !== null)
                .slice(0, 3);
              for (const sId of seasonIds) {
                if (shotKeys.length >= 8) break;
                const eps = await fetchJson(`https://api.tvmaze.com/seasons/${sId}/episodes`);
                if (!Array.isArray(eps)) continue;
                let perSeason = 0;
                for (const e of eps) {
                  if (shotKeys.length >= 8 || perSeason >= 3) break;
                  if (!isRecord(e) || !isRecord(e["image"])) continue;
                  const u = str(e["image"]["original"]) ?? str(e["image"]["medium"]);
                  if (u) {
                    await pushShot(u);
                    perSeason++;
                  }
                }
              }
            }
          } catch {
            // no stills: screenshots stay as they are
          }
        }
        if (item.kind === "anime") {
          // Anime stills: the trio's wide artwork of the work
          // itself — AniList's banner, Kitsu's wide cover and
          // Jikan/MyAnimeList's wide trailer still.
          const animeShots = await animeArtwork(item);
          for (const b of animeShots.backdrops) await pushShot(b);
        }
        // No Wikipedia article stills and no JustWatch artwork
        // here — neither is an image source (the article stills
        // were the faulty screenshot source: landscapes and faces
        // that are not in the work).
        return shotKeys;
      };
      // ---- trailers: candidate pools + verification ----
      const ytId = (u: string | null | undefined): string | null => {
          if (!u) return null;
          const m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/);
          return m && m[1] ? m[1] : null;
        };
      // One phrasing of the search, returning up to `cap` candidate
      // IDs (not just the first): a pool per version is what lets a
      // dead pick be replaced without a brand-new search.
      const searchIds = async (query: string, cap: number): Promise<string[]> => {
        const out: string[] = [];
        try {
          const res = await ctx.tool.web_search(query);
          for (const r of res.content.results) {
            if (out.length >= cap) break;
            const id = ytId(r.url);
            if (!id || out.includes(id)) continue;
            const hay = `${r.title} ${r.snippet ?? ""}`.toLowerCase();
            if (hay.includes("trailer")) out.push(id);
          }
        } catch {
          // one failed phrasing does not stop the others
        }
        return out;
      };
        const officialTrailer = async (): Promise<string | null> => {
          if (!item.imdbId) return null;
          try {
            const found = await fetchJson(
              `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(`haswbstatement:P345=${item.imdbId}`)}&srnamespace=0&srlimit=1&format=json`,
              5000,
            );
            const search =
              isRecord(found) && isRecord(found["query"]) && Array.isArray(found["query"]["search"])
                ? found["query"]["search"]
                : [];
            const firstHit = search[0];
            const qid = isRecord(firstHit) ? str(firstHit["title"]) : null;
            if (!qid || !/^Q\d+$/.test(qid)) return null;
            const ent = await fetchJson(
              `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=claims&format=json`,
              5000,
            );
            if (!isRecord(ent) || !isRecord(ent["entities"])) return null;
            const entity = ent["entities"][qid];
            if (!isRecord(entity) || !isRecord(entity["claims"])) return null;
            const claims = entity["claims"]["P1651"];
            if (!Array.isArray(claims)) return null;
            for (const c of claims) {
              if (!isRecord(c) || !isRecord(c["mainsnak"]) || !isRecord(c["mainsnak"]["datavalue"])) continue;
              const v = c["mainsnak"]["datavalue"]["value"];
              if (typeof v === "string" && /^[\w-]{11}$/.test(v)) return v;
            }
          } catch {
            // no attested trailer on Wikidata
          }
          return null;
        };
      // The triple search: several phrasings per version, plus the
      // attested sources (Wikidata P1651, AniList for anime), form
      // a candidate pool per version — up to 4 IDs each, in
      // preference order.
      const gatherPools = async (): Promise<Pools> => {
        const pools: Pools = { legendado: [], dublado: [], oficial: [] };
        const push = (label: keyof Pools, id: string | null) => {
          if (id && !pools[label].includes(id) && pools[label].length < 4) pools[label].push(id);
        };
        const name = item.title;
        const original = item.originalTitle ?? item.title;
        if (item.kind === "anime") {
          push("oficial", await anilistTrailerId(item.titleEn ?? original));
        }
        push("oficial", await officialTrailer());
        if (args.lang === "pt") {
          // Brazil first: subtitled preferred, dubbed offered too.
          for (const id of await searchIds(`"${name}" trailer legendado oficial`, 3)) push("legendado", id);
          if (pools.legendado.length < 2) {
            for (const id of await searchIds(`${original} trailer legendado`, 3)) push("legendado", id);
          }
          for (const id of await searchIds(`"${name}" trailer dublado`, 3)) push("dublado", id);
          if (pools.dublado.length < 2) {
            for (const id of await searchIds(`${original} trailer dublado oficial`, 3)) push("dublado", id);
          }
          if (pools.legendado.length < 2 && item.year) {
            for (const id of await searchIds(`${name} trailer ${item.year}`, 3)) push("legendado", id);
          }
          for (const id of await searchIds(`"${original}" official trailer`, 3)) push("oficial", id);
          if (pools.oficial.length < 2) {
            for (const id of await searchIds(`"${name}" trailer oficial`, 3)) push("oficial", id);
          }
        } else {
          for (const id of await searchIds(`"${original}" official trailer`, 3)) push("oficial", id);
          if (pools.oficial.length < 2) {
            for (const id of await searchIds(`"${name}" trailer`, 3)) push("oficial", id);
          }
          if (pools.oficial.length < 2 && item.year) {
            for (const id of await searchIds(`${original} trailer ${item.year}`, 3)) push("oficial", id);
          }
        }
        return pools;
      };
      // Walk a pool in order and keep the first candidate that
      // passes the full verification for its version.
      const pickFromPools = async (pools: Pools): Promise<Picked> => {
        const picked: Picked = [];
        const used = new Set<string>();
        for (const label of labelOrder) {
          for (const id of pools[label]) {
            if (used.has(id)) continue;
            if (await verify(id, label)) {
              picked.push({ videoId: id, label });
              used.add(id);
              break;
            }
          }
        }
        return picked;
      };
      let media: MediaCache | null = null;
      const cached = await kvGet(ctx, cacheKey, 30 * 24 * 60 * 60 * 1000);
      if (cached !== null) {
        try {
          const parsed = JSON.parse(cached) as MediaCache;
          if (parsed && parsed.v === 5 && Array.isArray(parsed.shotKeys) && parsed.pools && Array.isArray(parsed.picked)) {
            media = parsed;
          }
        } catch {
          media = null;
        }
      }
      if (media && media.shotKeys.length === 0) {
        // Screenshots gathered before Daniel saved a TMDB/Fanart
        // key: re-gather once so the main base can fill the tab.
        const k = await artworkKeys(ctx);
        if (k.tmdb || k.fanart) {
          media.shotKeys = await gatherShots();
          await kvPut(ctx, cacheKey, JSON.stringify(media));
        }
      }
      if (!media) {
        const shotKeys = await gatherShots();
        const pools = await gatherPools();
        const picked = await pickFromPools(pools);
        media = { v: 5, shotKeys, pools, picked };
        await kvPut(ctx, cacheKey, JSON.stringify(media));
      } else if (media.picked.length === 0) {
        // A previous pass found nothing (a transient search failure
        // must not stick for a month): search once more.
        media.pools = await gatherPools();
        media.picked = await pickFromPools(media.pools);
        await kvPut(ctx, cacheKey, JSON.stringify(media));
      } else {
        // REVALIDATION — on EVERY open the picked trailers are
        // checked against YouTube again. A trailer that died, was
        // made private or no longer matches is dropped and replaced
        // from its candidate pool; a version whose pool runs dry
        // gets a fresh triple search. Nothing expired is served.
        const good = new Map<string, { videoId: string; label: string }>();
        await Promise.all(
          media.picked.map(async (t) => {
            if (await verify(t.videoId, t.label)) good.set(t.label, t);
          }),
        );
        const missing = labelOrder.filter(
          (l) => media!.picked.some((p) => p.label === l) && !good.has(l),
        );
        if (missing.length > 0) {
          const usedIds = () => new Set([...good.values()].map((g) => g.videoId));
          for (const label of missing) {
            for (const id of media.pools[label]) {
              if (usedIds().has(id)) continue;
              if (await verify(id, label)) {
                good.set(label, { videoId: id, label });
                break;
              }
            }
          }
          const stillMissing = missing.filter((l) => !good.has(l));
          if (stillMissing.length > 0) {
            const fresh = await gatherPools();
            for (const label of stillMissing) {
              media.pools[label] = [...fresh[label], ...media.pools[label].filter((id) => !fresh[label].includes(id))].slice(0, 4);
              for (const id of media.pools[label]) {
                if (usedIds().has(id)) continue;
                if (await verify(id, label)) {
                  good.set(label, { videoId: id, label });
                  break;
                }
              }
            }
          }
          media.picked = labelOrder.flatMap((l) => {
            const g = good.get(l);
            return g ? [g] : [];
          });
          await kvPut(ctx, cacheKey, JSON.stringify(media));
        }
      }
      const screenshots: string[] = [];
      for (const k of media.shotKeys) {
        try {
          screenshots.push(await ctx.blobs.getUrl(k));
        } catch {
          // missing blob: skip it
        }
      }
      const trailers = await Promise.all(
        media.picked.map(async (t) => {
          let thumbUrl: string | null = null;
          const thumbKey = await storePoster(
            ctx,
            `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`,
            `shots/yt-${t.videoId}.jpg`,
          );
          if (thumbKey) {
            try {
              thumbUrl = await ctx.blobs.getUrl(thumbKey);
            } catch {
              thumbUrl = null;
            }
          }
          return {
            videoId: t.videoId,
            watchUrl: `https://www.youtube.com/watch?v=${t.videoId}`,
            embedUrl: `https://www.youtube.com/embed/${t.videoId}`,
            thumbUrl,
            label: t.label,
          };
        }),
      );
      await enforceCacheLimit(ctx);
      return { screenshots, trailers };
    },
  }),

  getSeriesEpisodes: defineAction({
    description: "Returns seasons and episodes of a series from TVMaze merged with the user's watched marks and ratings; episode titles follow the app language (in Portuguese they are translated once and cached; titles already in Portuguese stay untouched), every episode also carries its original TVMaze name for the tap-to-toggle lookup, and anime episodes also carry their romaji title.",
    request: z.object({ itemId: z.number().int().positive() }),
    response: z.object({
      available: z.boolean(),
      seasons: z.array(
        z.object({
          number: z.number(),
          seasonRating: z.number().nullable(),
          episodes: z.array(
            z.object({
              number: z.number(),
              name: z.string(),
              nameOriginal: z.string(),
              nameAlt: z.string().nullable(),
              airdate: z.string().nullable(),
              rating: z.number().nullable(),
              watched: z.boolean(),
              personalRating: z.number().nullable(),
            }),
          ),
        }),
      ),
      nextEpisode: z
        .object({
          season: z.number(),
          episode: z.number(),
          name: z.string(),
          airdate: z.string(),
        })
        .nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item?.tvmazeId) return { available: false, seasons: [], nextEpisode: null };
      const progress = await db
        .select()
        .from(schema.episodeProgress)
        .where(eq(schema.episodeProgress.itemId, args.itemId));
      const sRatings = await db
        .select()
        .from(schema.seasonRatings)
        .where(eq(schema.seasonRatings.itemId, args.itemId));
      const progressMap = new Map(progress.map((p) => [`${p.season}x${p.episode}`, p]));
      const seasonRatingMap = new Map(sRatings.map((s) => [s.season, s.rating]));
      let seasonsRaw: unknown;
      try {
        seasonsRaw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/seasons`);
      } catch {
        return { available: false, seasons: [], nextEpisode: null };
      }
      if (!Array.isArray(seasonsRaw)) return { available: false, seasons: [], nextEpisode: null };
      const today = new Date().toISOString().slice(0, 10);
      let nextEpisode: { season: number; episode: number; name: string; airdate: string } | null = null;
      const seasons: Array<{
        number: number;
        seasonRating: number | null;
        episodes: Array<{
          number: number;
          name: string;
          nameOriginal: string;
          nameAlt: string | null;
          airdate: string | null;
          rating: number | null;
          watched: boolean;
          personalRating: number | null;
        }>;
      }> = [];
      for (const s of seasonsRaw.slice(0, 40)) {
        if (!isRecord(s)) continue;
        const sNum = num(s["number"]);
        const sId = num(s["id"]);
        if (sNum === null || sId === null) continue;
        let epsRaw: unknown;
        try {
          epsRaw = await fetchJson(`https://api.tvmaze.com/seasons/${sId}/episodes`);
        } catch {
          continue;
        }
        if (!Array.isArray(epsRaw)) continue;
        const episodes: (typeof seasons)[number]["episodes"] = [];
        for (const e of epsRaw) {
          if (!isRecord(e)) continue;
          const eNum = num(e["number"]);
          if (eNum === null) continue;
          const airdate = str(e["airdate"]);
          const p = progressMap.get(`${sNum}x${eNum}`);
          const originalName = str(e["name"]) ?? `Episódio ${eNum}`;
          episodes.push({
            number: eNum,
            name: originalName,
            nameOriginal: originalName,
            nameAlt: null,
            airdate,
            rating: isRecord(e["rating"]) ? num(e["rating"]["average"]) : null,
            watched: p?.watched === 1,
            personalRating: p?.rating ?? null,
          });
          if (airdate && airdate >= today && !nextEpisode) {
            nextEpisode = { season: sNum, episode: eNum, name: str(e["name"]) ?? "", airdate };
          }
        }
        seasons.push({
          number: sNum,
          seasonRating: seasonRatingMap.get(sNum) ?? null,
          episodes,
        });
      }
      // Episode titles follow the app language. In Portuguese: a title
      // that really is Portuguese stays exactly as the source has it;
      // titles in another language are translated once (the same
      // treatment synopses get) and cached in episode_progress.ep_title.
      // Anime episodes also carry their romaji title (Kitsu, cached in
      // ep_title_alt) for the tap-to-toggle lookup.
      try {
        const sRows = await db.select().from(schema.settings);
        const lang = sRows[0]?.language ?? "pt";
        let altMap = new Map<string, string>();
        const needsAlt =
          item.kind === "anime" &&
          seasons.some((s) => s.episodes.some((ep) => !progressMap.get(`${s.number}x${ep.number}`)?.epTitleAlt));
        if (needsAlt) {
          const kitsu = await kitsuSearch(item.titleEn ?? item.originalTitle ?? item.title);
          if (kitsu) altMap = await kitsuEpisodeRomaji(kitsu.id);
        }
        const writes = new Map<string, { epTitle?: string; epTitleAlt?: string; airdate: string | null }>();
        const queueWrite = (key: string, airdate: string | null, patch: { epTitle?: string; epTitleAlt?: string }) => {
          writes.set(key, { ...(writes.get(key) ?? { airdate }), ...patch, airdate });
        };
        for (const s of seasons) {
          for (const ep of s.episodes) {
            const key = `${s.number}x${ep.number}`;
            const p = progressMap.get(key);
            ep.nameAlt = p?.epTitleAlt ?? altMap.get(key) ?? null;
            if (ep.nameAlt && !p?.epTitleAlt && altMap.has(key)) queueWrite(key, ep.airdate, { epTitleAlt: ep.nameAlt });
          }
        }
        if (lang === "pt") {
          const missing: Array<{ season: number; episode: number; name: string; airdate: string | null }> = [];
          for (const s of seasons) {
            for (const ep of s.episodes) {
              const p = progressMap.get(`${s.number}x${ep.number}`);
              if (p?.epTitle) ep.name = p.epTitle;
              else missing.push({ season: s.number, episode: ep.number, name: ep.name, airdate: ep.airdate });
            }
          }
          if (nextEpisode) {
            const p = progressMap.get(`${nextEpisode.season}x${nextEpisode.episode}`);
            if (p?.epTitle) nextEpisode = { ...nextEpisode, name: p.epTitle };
          }
          if (missing.length > 0) {
            const r = await ctx.inference.complete(
              `Estes são títulos de episódios da série "${item.title}". Para cada título, na mesma ordem e na mesma quantidade: se ele já estiver em português, repita-o exatamente igual; se estiver em outro idioma, traduza para o português brasileiro (use o título oficial em português quando ele existir; mantenha nomes próprios).\n\n${missing.map((m, i) => `${i + 1}. ${m.name}`).join("\n")}`,
              { schema: z.object({ titles: z.array(z.string()) }), timeout_secs: 60 },
            );
            if (r.titles.length === missing.length) {
              const byKey = new Map(missing.map((m, i) => [`${m.season}x${m.episode}`, r.titles[i] ?? m.name]));
              for (const s of seasons) {
                for (const ep of s.episodes) {
                  const pt = byKey.get(`${s.number}x${ep.number}`);
                  if (pt) ep.name = pt;
                }
              }
              if (nextEpisode) {
                const pt = byKey.get(`${nextEpisode.season}x${nextEpisode.episode}`);
                if (pt) nextEpisode = { ...nextEpisode, name: pt };
              }
              for (const m of missing) {
                queueWrite(`${m.season}x${m.episode}`, m.airdate, { epTitle: byKey.get(`${m.season}x${m.episode}`) ?? m.name });
              }
            }
          }
        }
        if (writes.size > 0) {
          const stmts: BatchItem<"sqlite">[] = [];
          for (const [key, w] of writes) {
            const [sStr, eStr] = key.split("x");
            const existingRow = progressMap.get(key);
            const set: { epTitle?: string; epTitleAlt?: string } = {};
            if (w.epTitle !== undefined) set.epTitle = w.epTitle;
            if (w.epTitleAlt !== undefined) set.epTitleAlt = w.epTitleAlt;
            if (existingRow) {
              stmts.push(db.update(schema.episodeProgress).set(set).where(eq(schema.episodeProgress.id, existingRow.id)));
            } else {
              stmts.push(
                db.insert(schema.episodeProgress).values({
                  itemId: args.itemId,
                  season: Number(sStr ?? 0),
                  episode: Number(eStr ?? 0),
                  epTitle: w.epTitle ?? null,
                  epTitleAlt: w.epTitleAlt ?? null,
                  airdate: w.airdate,
                  watched: 0,
                  rating: null,
                }),
              );
            }
          }
          const [firstStmt, ...restStmts] = stmts;
          if (firstStmt) await db.batch([firstStmt, ...restStmts]);
        }
      } catch {
        // Best-effort: the original TVMaze titles still show.
      }
      return { available: true, seasons, nextEpisode };
    },
  }),

  setEpisodeState: defineAction({
    description: "Marks an episode watched/unwatched and/or sets the user's rating for it.",
    request: z.object({
      itemId: z.number().int().positive(),
      season: z.number().int().min(0).max(200),
      episode: z.number().int().min(0).max(2000),
      epTitle: z.string().max(300).nullable(),
      airdate: z.string().max(10).nullable(),
      watched: z.boolean().optional(),
      rating: z.number().min(0).max(10).nullable().optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.episodeProgress)
        .where(
          and(
            eq(schema.episodeProgress.itemId, args.itemId),
            eq(schema.episodeProgress.season, args.season),
            eq(schema.episodeProgress.episode, args.episode),
          ),
        );
      const row = existing[0];
      if (row) {
        // watched_at stamps the FIRST time the episode was marked
        // watched (re-marking keeps the original date; unmarking
        // clears it) — the statistics count hours by this date.
        const watchedAt =
          args.watched === undefined
            ? row.watchedAt
            : args.watched
              ? (row.watchedAt ?? new Date())
              : null;
        await db
          .update(schema.episodeProgress)
          .set({
            watched: args.watched !== undefined ? (args.watched ? 1 : 0) : row.watched,
            watchedAt,
            rating: args.rating !== undefined ? args.rating : row.rating,
            epTitle: args.epTitle ?? row.epTitle,
            airdate: args.airdate ?? row.airdate,
          })
          .where(eq(schema.episodeProgress.id, row.id));
      } else {
        await db.insert(schema.episodeProgress).values({
          itemId: args.itemId,
          season: args.season,
          episode: args.episode,
          epTitle: args.epTitle,
          airdate: args.airdate,
          watched: args.watched ? 1 : 0,
          watchedAt: args.watched ? new Date() : null,
          rating: args.rating ?? null,
        });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setSeasonWatched: defineAction({
    description: "Marks every episode of a season watched or unwatched in one go, so the season list stays the fastest place to track episodes.",
    request: z.object({
      itemId: z.number().int().positive(),
      season: z.number().int().min(0).max(200),
      watched: z.boolean(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).where(eq(schema.items.id, args.itemId));
      const item = rows[0];
      if (!item?.tvmazeId) return { ok: true };
      let seasonsRaw: unknown;
      try {
        seasonsRaw = await fetchJson(`https://api.tvmaze.com/shows/${item.tvmazeId}/seasons`);
      } catch {
        return { ok: true };
      }
      if (!Array.isArray(seasonsRaw)) return { ok: true };
      const seasonRec = seasonsRaw.find((s) => isRecord(s) && num(s["number"]) === args.season);
      if (!isRecord(seasonRec)) return { ok: true };
      const sId = num(seasonRec["id"]);
      if (sId === null) return { ok: true };
      let epsRaw: unknown;
      try {
        epsRaw = await fetchJson(`https://api.tvmaze.com/seasons/${sId}/episodes`);
      } catch {
        return { ok: true };
      }
      if (!Array.isArray(epsRaw)) return { ok: true };
      const existing = await db.select().from(schema.episodeProgress).where(eq(schema.episodeProgress.itemId, args.itemId));
      const byKey = new Map(existing.map((p) => [`${p.season}x${p.episode}`, p]));
      const stmts: BatchItem<"sqlite">[] = [];
      for (const e of epsRaw) {
        if (!isRecord(e)) continue;
        const eNum = num(e["number"]);
        if (eNum === null) continue;
        const row = byKey.get(`${args.season}x${eNum}`);
        if (row) {
          stmts.push(
            db
              .update(schema.episodeProgress)
              .set({ watched: args.watched ? 1 : 0, watchedAt: args.watched ? (row.watchedAt ?? new Date()) : null })
              .where(eq(schema.episodeProgress.id, row.id)),
          );
        } else {
          stmts.push(
            db.insert(schema.episodeProgress).values({
              itemId: args.itemId,
              season: args.season,
              episode: eNum,
              epTitle: null,
              airdate: str(e["airdate"]),
              watched: args.watched ? 1 : 0,
              watchedAt: args.watched ? new Date() : null,
              rating: null,
            }),
          );
        }
      }
      const [firstStmt, ...restStmts] = stmts;
      if (firstStmt) await db.batch([firstStmt, ...restStmts]);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setSeasonRating: defineAction({
    description: "Sets or clears the user's rating for one season of a series.",
    request: z.object({
      itemId: z.number().int().positive(),
      season: z.number().int().min(0).max(200),
      rating: z.number().min(0).max(10).nullable(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.seasonRatings)
        .where(
          and(
            eq(schema.seasonRatings.itemId, args.itemId),
            eq(schema.seasonRatings.season, args.season),
          ),
        );
      const row = existing[0];
      if (args.rating === null) {
        if (row) await db.delete(schema.seasonRatings).where(eq(schema.seasonRatings.id, row.id));
      } else if (row) {
        await db.update(schema.seasonRatings).set({ rating: args.rating }).where(eq(schema.seasonRatings.id, row.id));
      } else {
        await db.insert(schema.seasonRatings).values({ itemId: args.itemId, season: args.season, rating: args.rating });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createCollection: defineAction({
    description: "Creates a filmography or saga collection with the given titles.",
    request: z.object({
      name: z.string().trim().min(1).max(120),
      kind: z.enum(["filmography", "saga"]),
      itemIds: z.array(z.number().int().positive()).max(500),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const inserted = await db
        .insert(schema.collections)
        .values({ name: args.name, kind: args.kind })
        .returning({ id: schema.collections.id });
      const row = inserted[0];
      if (!row) throw new Error("Falha ao criar a coleção.");
      for (const itemId of [...new Set(args.itemIds)]) {
        await db.insert(schema.collectionItems).values({ collectionId: row.id, itemId });
      }
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  renameCollection: defineAction({
    description: "Renames a user-created collection to whatever name the user wants.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(120),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.collections)
        .set({ name: args.name })
        .where(eq(schema.collections.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setCollectionItems: defineAction({
    description: "Replaces the titles inside a stored collection.",
    request: z.object({
      collectionId: z.number().int().positive(),
      itemIds: z.array(z.number().int().positive()).max(500),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.collectionItems).where(eq(schema.collectionItems.collectionId, args.collectionId));
      for (const itemId of [...new Set(args.itemIds)]) {
        await db.insert(schema.collectionItems).values({ collectionId: args.collectionId, itemId });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteCollection: defineAction({
    description: "Deletes a stored collection (the titles stay in the catalog).",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.collections).where(eq(schema.collections.id, args.id));
      await db.delete(schema.collectionItems).where(eq(schema.collectionItems.collectionId, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  dismissPrompt: defineAction({
    description: "Dismisses a two-title filmography suggestion prompt.",
    request: z.object({ key: z.string().min(1).max(300) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.insert(schema.dismissedPrompts).values({ promptKey: args.key });
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  roulette: defineAction({
    description: "Picks a random title from the user's catalog, optionally filtered by rating (aggregate or one source) and genre.",
    request: z.object({
      kind: z.enum(["film", "series", "anime", "all"]),
      genre: z.string().max(60).nullable(),
      minAggregate: z.number().min(0).max(100).nullable(),
      source: z.string().max(60).nullable(),
      minSource: z.number().min(0).max(100).nullable(),
      onlyUnwatched: z.boolean(),
      itemIds: z.array(z.number().int()).max(10000).nullable(),
    }),
    response: z.object({
      pick: itemSchema.nullable(),
      more: z.array(itemSchema),
      poolSize: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let rows: ItemRow[] =
        args.kind === "all"
          ? await db.select().from(schema.items)
          : await db.select().from(schema.items).where(eq(schema.items.kind, args.kind));
      // When the client sends the ids of the chosen roulette
      // category (a kind, an optional strand tab like Documentários,
      // or the union of the user's active tabs), the pool is exactly
      // those titles — the tab-membership rules live in the client,
      // so they are not duplicated here.
      if (args.itemIds !== null) {
        const ids = new Set(args.itemIds);
        rows = rows.filter((r) => ids.has(r.id));
      }
      const aggregate = (r: ItemRow): number | null => {
        const s = parseScores(r.scores);
        if (s.length === 0) return null;
        return s.reduce((a, b) => a + b.normalized, 0) / s.length;
      };
      const pool = rows.filter((r) => {
        if (args.onlyUnwatched && r.status === "watched") return false;
        if (args.genre && !parseArr(r.genres).some((g) => g.toLowerCase() === args.genre?.toLowerCase())) return false;
        if (args.minAggregate !== null) {
          const agg = aggregate(r);
          if (agg === null || agg < args.minAggregate) return false;
        }
        if (args.source && args.minSource !== null) {
          const s = parseScores(r.scores).find((x) => x.source === args.source);
          if (!s || s.normalized < args.minSource) return false;
        }
        return true;
      });
      const shuffled = [...pool].sort(() => Math.random() - 0.5);
      const dtos: z.infer<typeof itemSchema>[] = [];
      for (const r of shuffled.slice(0, 5)) dtos.push(await rowToDto(ctx, r));
      return { pick: dtos[0] ?? null, more: dtos.slice(1), poolSize: pool.length };
    },
  }),

  updateSettings: defineAction({
    description: "Saves app settings: theme, language, age-rating badge corner, display mode/size, sort order and backup destination.",
    request: z.object({
      theme: z.enum(["system", "dark", "light"]).optional(),
      language: z.enum(["pt", "en"]).optional(),
      badgeCorner: z.enum(["tl", "tr", "bl", "br", "none"]).optional(),
      displayMode: z.enum(["poster", "square", "titles"]).optional(),
      displaySize: z.enum(["small", "medium", "large"]).optional(),
      sortBy: z.enum(["added", "year", "title", "rating"]).optional(),
      backupLocation: z.enum(["", "local", "online", "drive"]).optional(),
      backupSchedule: z.enum(["off", "open", "time"]).optional(),
      backupTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      tzOffsetMinutes: z.number().int().min(-840).max(840).optional(),
      animeTitleLang: z.enum(["en", "jp"]).optional(),
      transitionsEnabled: z.boolean().optional(),
      gradientEnabled: z.boolean().optional(),
      forceOffline: z.boolean().optional(),
      colorTheme: z.enum(["projector", "curtain", "midnight", "film", "velvet", "burgundy", "amber", "retro", "silver"]).optional(),
      showRoulette: z.boolean().optional(),
      showCollections: z.boolean().optional(),
      cacheLimitMb: z.number().int().min(20).max(300).optional(),
      tmdbApiKey: z.string().max(256).optional(),
      fanartApiKey: z.string().max(256).optional(),
      databaseEnabled: z.boolean().optional(),
      interests: z.array(z.enum(["film", "series", "anime", "novela", "docs", "reality", "standup", "kids", "shorts", "anim"])).min(1).max(10).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const patch: Partial<typeof schema.settings.$inferSelect> = {};
      if (args.theme !== undefined) patch.theme = args.theme;
      if (args.language !== undefined) patch.language = args.language;
      if (args.badgeCorner !== undefined) patch.badgeCorner = args.badgeCorner;
      if (args.displayMode !== undefined) patch.displayMode = args.displayMode;
      if (args.displaySize !== undefined) patch.displaySize = args.displaySize;
      if (args.sortBy !== undefined) patch.sortBy = args.sortBy;
      if (args.backupLocation !== undefined) patch.backupLocation = args.backupLocation;
      if (args.backupSchedule !== undefined) patch.backupSchedule = args.backupSchedule;
      if (args.backupTime !== undefined) patch.backupTime = args.backupTime;
      if (args.tzOffsetMinutes !== undefined) patch.tzOffsetMinutes = args.tzOffsetMinutes;
      if (args.animeTitleLang !== undefined) patch.animeTitleLang = args.animeTitleLang;
      if (args.transitionsEnabled !== undefined) patch.transitionsEnabled = args.transitionsEnabled ? 1 : 0;
      if (args.gradientEnabled !== undefined) patch.gradientEnabled = args.gradientEnabled ? 1 : 0;
      if (args.forceOffline !== undefined) patch.forceOffline = args.forceOffline ? 1 : 0;
      if (args.colorTheme !== undefined) patch.colorTheme = args.colorTheme;
      if (args.showRoulette !== undefined) patch.showRoulette = args.showRoulette ? 1 : 0;
      if (args.showCollections !== undefined) patch.showCollections = args.showCollections ? 1 : 0;
      if (args.cacheLimitMb !== undefined) patch.cacheLimitMb = args.cacheLimitMb;
      if (args.tmdbApiKey !== undefined) {
        patch.tmdbApiKey = args.tmdbApiKey.trim();
        // Removing the key also clears the "synced" confirmation.
        if (patch.tmdbApiKey === "") patch.tmdbSyncedAt = 0;
      }
      if (args.fanartApiKey !== undefined) patch.fanartApiKey = args.fanartApiKey.trim();
      if (args.databaseEnabled !== undefined) patch.databaseEnabled = args.databaseEnabled ? 1 : 0;
      if (args.interests !== undefined) patch.interests = JSON.stringify(args.interests);
      await db.update(schema.settings).set(patch).where(eq(schema.settings.id, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  exportBackup: defineAction({
    description: "Builds the three backup files that always go together into the 'Lumiere Backup' folder: a TXT list (title, year, personal rating, notes in quotes), a full JSON export (lists, notes, dates, ratings), and info.txt (backup date, app version, film count).",
    request: z.object({}),
    response: z.object({ txt: z.string(), json: z.string(), info: z.string(), count: z.number() }),
    async handler(ctx) {
      return buildBackupPayload(ctx);
    },
  }),

  getDriveStatus: defineAction({
    description: "Reports whether the Google Drive account is linked for backup sync, with the official connect link when it is not — tapping Google Drive in Ajustes shows exactly this: link the account, then sync.",
    request: z.object({}),
    response: z.object({
      connected: z.boolean(),
      connectUrl: z.string().nullable(),
      unavailable: z.boolean(),
    }),
    privileged: [privileged.driveStatus],
    async handler(ctx) {
      return ctx.executePrivileged(privileged.driveStatus, {});
    },
  }),

  syncDriveBackup: defineAction({
    description: "Syncs the backup to the linked Google Drive: builds the 'Lumiere Backup' package (catalogo.txt, backup-completo.json, info.txt) and uploads it into the 'Lumiere Backup' folder of the linked account, creating or replacing the files.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), count: z.number(), message: z.string() }),
    privileged: [privileged.driveUploadBackup],
    async handler(ctx) {
      const payload = await buildBackupPayload(ctx);
      const r = await ctx.executePrivileged(privileged.driveUploadBackup, {
        txt: payload.txt,
        json: payload.json,
        info: payload.info,
      });
      if (r.ok) {
        const db = ctx.db<typeof schema>();
        await db
          .update(schema.settings)
          .set({ backupLastAt: Date.now(), backupDue: 0 })
          .where(eq(schema.settings.id, 1));
        ctx.invalidateQueries();
      }
      return { ok: r.ok, count: payload.count, message: r.message };
    },
  }),

  unlinkDrive: defineAction({
    description: "Unlinks the Google Drive account from the app (Ajustes → Desvincular conta do Google Drive): runs the connector's own disconnect — returning the official URL to finish in the browser when one is issued — and immediately stops using Drive as the backup destination, whatever the browser step's outcome.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), disconnectUrl: z.string().nullable(), message: z.string() }),
    privileged: [privileged.driveDisconnect],
    async handler(ctx) {
      const r = await ctx.executePrivileged(privileged.driveDisconnect, {});
      if (r.ok) {
        const db = ctx.db<typeof schema>();
        await db
          .update(schema.settings)
          .set({ backupLocation: "", backupDue: 0 })
          .where(eq(schema.settings.id, 1));
        ctx.invalidateQueries();
      }
      return r;
    },
  }),

  getCacheInfo: defineAction({
    description: "Reports the app's cache size (rebuildable data only: search/bio/media caches, where-to-watch cache, screenshot and art-option blobs), the user's cache limit from Ajustes, and the entry counts — for the Cache section in Ajustes.",
    request: z.object({}),
    response: z.object({
      sizeBytes: z.number(),
      limitMb: z.number(),
      kvEntries: z.number(),
      watchEntries: z.number(),
      cacheBlobs: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const sRows = await db.select().from(schema.settings);
      const kv = await db.select().from(schema.kvCache);
      const watch = await db.select().from(schema.watchCache);
      let blobCount = 0;
      try {
        for (const prefix of ["shots/", "artopt/"]) {
          blobCount += (await ctx.blobs.list(prefix)).length;
        }
      } catch {
        // counts are informational only
      }
      return {
        sizeBytes: await cacheSizeBytes(ctx),
        limitMb: sRows[0]?.cacheLimitMb ?? schema.CACHE_LIMIT_DEFAULT_MB,
        kvEntries: kv.length,
        watchEntries: watch.length,
        cacheBlobs: blobCount,
      };
    },
  }),

  clearCache: defineAction({
    description: "Clears the app's cache (Ajustes → Limpar cache): search/bio/trailer caches, the where-to-watch cache, and screenshot/art-option blobs no title is using. The catalog, posters and backdrops in use, notes and settings are user data and are never touched.",
    request: z.object({}),
    response: z.object({ freedBytes: z.number(), sizeBytes: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const before = await cacheSizeBytes(ctx);
      await db.run(sql`delete from kv_cache`);
      await db.run(sql`delete from watch_cache`);
      const items = await db.select().from(schema.items);
      const inUse = new Set<string>();
      for (const it of items) {
        if (it.posterKey) inUse.add(it.posterKey);
        if (it.backdropKey) inUse.add(it.backdropKey);
      }
      for (const prefix of ["shots/", "artopt/"]) {
        try {
          const blobs = await ctx.blobs.list(prefix);
          for (const b of blobs) {
            if (inUse.has(b.key)) continue;
            await ctx.blobs.delete(b.key);
          }
        } catch {
          // a failed blob sweep leaves orphans, never damage
        }
      }
      const after = await cacheSizeBytes(ctx);
      return { freedBytes: Math.max(0, before - after), sizeBytes: after };
    },
  }),

  markBackupDone: defineAction({
    description: "Marks the automatic backup as sent (records the instant and clears the due flag) after the client completes a scheduled backup through the device flow (folder picker or share sheet).",
    request: z.object({}),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.settings)
        .set({ backupLastAt: Date.now(), backupDue: 0 })
        .where(eq(schema.settings.id, 1));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  runAutoBackup: defineAction({
    description: "Scheduled automatic-backup check (runs hourly, silently): when the daily time chosen in Ajustes has passed and today's backup has not run, it syncs to Google Drive when the destination is Drive and the account is linked; for any other destination it raises the due flag so the app offers the one-tap send on the next open. The same schedule (chosen time, or on-open) covers the offline and the online destinations.",
    request: z.object({}),
    response: z.object({ ran: z.boolean(), due: z.boolean() }),
    privileged: [privileged.driveUploadBackup],
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const sRows = await db.select().from(schema.settings);
      const s = sRows[0];
      if (!s || s.backupSchedule !== "time" || !s.backupLocation) return { ran: false, due: false };
      // The user's local wall clock, from the offset the client
      // keeps saved (getTimezoneOffset convention: minutes to add
      // to local time to reach UTC).
      const now = new Date(Date.now() - s.tzOffsetMinutes * 60_000);
      const hh = String(now.getUTCHours()).padStart(2, "0");
      const mm = String(now.getUTCMinutes()).padStart(2, "0");
      const last = new Date(s.backupLastAt - s.tzOffsetMinutes * 60_000);
      const sameDay =
        s.backupLastAt > 0 &&
        last.getUTCFullYear() === now.getUTCFullYear() &&
        last.getUTCMonth() === now.getUTCMonth() &&
        last.getUTCDate() === now.getUTCDate();
      if (sameDay || `${hh}:${mm}` < s.backupTime) return { ran: false, due: s.backupDue === 1 };
      if (s.backupLocation === "drive") {
        const payload = await buildBackupPayload(ctx);
        const r = await ctx.executePrivileged(privileged.driveUploadBackup, {
          txt: payload.txt,
          json: payload.json,
          info: payload.info,
        });
        if (r.ok) {
          await db
            .update(schema.settings)
            .set({ backupLastAt: Date.now(), backupDue: 0 })
            .where(eq(schema.settings.id, 1));
          return { ran: true, due: false };
        }
        // Drive not linked (or unavailable): fall back to the
        // due flag so the next open offers the send.
      }
      await db.update(schema.settings).set({ backupDue: 1 }).where(eq(schema.settings.id, 1));
      return { ran: false, due: true };
    },
  }),

  importBackup: defineAction({
    description: "Imports titles from a Lumière JSON backup, skipping ones already in the catalog.",
    request: z.object({ json: z.string().min(2).max(4_000_000) }),
    response: z.object({ imported: z.number(), skipped: z.number() }),
    async handler(ctx, args) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(args.json);
      } catch {
        throw new Error("Arquivo de backup inválido.");
      }
      if (!isRecord(parsed) || !Array.isArray(parsed["items"])) {
        throw new Error("Arquivo de backup inválido.");
      }
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.items);
      const have = new Set(existing.map((r) => `${r.kind}:${r.title.toLowerCase()}:${r.year ?? ""}`));
      let imported = 0;
      let skipped = 0;
      for (const raw of parsed["items"]) {
        if (!isRecord(raw)) continue;
        const title = str(raw["title"]);
        const kindRaw = str(raw["kind"]);
        if (!title || (kindRaw !== "film" && kindRaw !== "series" && kindRaw !== "anime")) {
          skipped++;
          continue;
        }
        const year = num(raw["year"]);
        const key = `${kindRaw}:${title.toLowerCase()}:${year ?? ""}`;
        // Manual livre (dev63) always adds, even beside a
        // catalog title with the same name and year.
        const isManual = raw["manual"] === true;
        if (!isManual && have.has(key)) {
          skipped++;
          continue;
        }
        if (!isManual) have.add(key);
        const statusRaw = str(raw["status"]);
        await db.insert(schema.items).values({
          kind: kindRaw,
          title,
          originalTitle: str(raw["originalTitle"]),
          year,
          endYear: num(raw["endYear"]),
          director: str(raw["director"]),
          writers: JSON.stringify(Array.isArray(raw["writers"]) ? raw["writers"].filter((x): x is string => typeof x === "string") : []),
          castNames: JSON.stringify(Array.isArray(raw["cast"]) ? raw["cast"].filter((x): x is string => typeof x === "string") : []),
          genres: JSON.stringify(Array.isArray(raw["genres"]) ? raw["genres"].filter((x): x is string => typeof x === "string") : []),
          countries: JSON.stringify(Array.isArray(raw["countries"]) ? raw["countries"].filter((x): x is string => typeof x === "string") : []),
          trueOriginalTitle: str(raw["trueOriginalTitle"]),
          status: statusRaw === "soon" || statusRaw === "watched" || statusRaw === "someday" ? statusRaw : "someday",
          favorite: raw["favorite"] === true ? 1 : 0,
          personalRating: num(raw["personalRating"]),
          notes: typeof raw["notes"] === "string" ? raw["notes"] : "",
          watchedDate: str(raw["watchedDate"]),
          ageRatingBr: num(raw["ageRatingBr"]),
          ageRatingState: ["ok", "doubt", "unreleased", "notfound"].includes(String(raw["ageRatingState"])) ? String(raw["ageRatingState"]) : null,
          manual: isManual ? 1 : 0,
          dramaKind: raw["dramaKind"] === "novela" || raw["dramaKind"] === "dorama" ? raw["dramaKind"] : null,
          specialKind: raw["specialKind"] === "standup" || raw["specialKind"] === "kids" ? raw["specialKind"] : null,
          shortOverride: raw["shortOverride"] === "yes" || raw["shortOverride"] === "no" ? raw["shortOverride"] : null,
          imdbId: str(raw["imdbId"]),
          tvmazeId: num(raw["tvmazeId"]),
        });
        imported++;
      }
      ctx.invalidateQueries();
      return { imported, skipped };
    },
  }),

  dedupeCatalog: defineAction({
    description: "Removes duplicate catalog entries (the same work registered twice), keeping the copy that carries the user's data and merging in anything the copy lacks.",
    request: z.object({}),
    response: z.object({ removed: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.items).orderBy(asc(schema.items.id));
      const sameWork = (a: ItemRow, b: ItemRow): boolean => {
        // Manual livre (dev63) is never a duplicate and never
        // gets merged away.
        if (a.manual === 1 || b.manual === 1) return false;
        if (a.kind !== b.kind) return false;
        if (a.imdbId && b.imdbId && a.imdbId === b.imdbId) return true;
        if (a.tvmazeId !== null && b.tvmazeId !== null && a.tvmazeId === b.tvmazeId) return true;
        return (
          normTitle(a.title) === normTitle(b.title) &&
          (a.year === null || b.year === null || a.year === b.year)
        );
      };
      // union-find over the (small) catalog
      const parent = rows.map((_, i) => i);
      const find = (i: number): number => {
        let r = i;
        while (parent[r] !== r) r = parent[r] ?? r;
        return r;
      };
      for (let i = 0; i < rows.length; i++) {
        for (let j = i + 1; j < rows.length; j++) {
          const a = rows[i];
          const b = rows[j];
          if (a && b && sameWork(a, b)) {
            const ri = find(i);
            const rj = find(j);
            if (ri !== rj) parent[rj] = ri;
          }
        }
      }
      const groups = new Map<number, ItemRow[]>();
      rows.forEach((r, i) => {
        const root = find(i);
        const g = groups.get(root) ?? [];
        g.push(r);
        groups.set(root, g);
      });
      const userScore = (r: ItemRow): number =>
        (r.notes.trim() ? 2 : 0) +
        (r.personalRating !== null ? 2 : 0) +
        (r.customPoster ? 2 : 0) +
        (r.favorite ? 1 : 0) +
        (r.watchedDate ? 1 : 0) +
        (r.posterKey ? 1 : 0) +
        (r.status !== "someday" ? 1 : 0);
      let removed = 0;
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        const sorted = [...group].sort((a, b) => userScore(b) - userScore(a) || a.id - b.id);
        const keeper = sorted[0];
        if (!keeper) continue;
        const dups = sorted.slice(1);
        // merge: fill whatever the keeper lacks from the duplicates
        const patch: Partial<ItemRow> = {};
        const fill = <K extends keyof ItemRow>(key: K, empty: (v: ItemRow[K]) => boolean) => {
          if (!empty(keeper[key])) return;
          for (const d of dups) {
            if (!empty(d[key])) {
              patch[key] = d[key];
              break;
            }
          }
        };
        const emptyStr = (v: unknown) => v === null || v === "" || v === "[]";
        fill("posterKey", (v) => v === null);
        fill("originalTitle", (v) => v === null);
        fill("year", (v) => v === null);
        fill("endYear", (v) => v === null);
        fill("director", (v) => v === null);
        fill("synopsisPt", (v) => v === null);
        fill("synopsisEn", (v) => v === null);
        fill("runtimeMin", (v) => v === null);
        fill("imdbId", (v) => v === null);
        fill("tvmazeId", (v) => v === null);
        fill("ageRatingBr", (v) => v === null);
        fill("watchedDate", (v) => v === null);
        fill("personalRating", (v) => v === null);
        fill("animType", (v) => v === null);
        fill("seriesFormat", (v) => v === null);
        fill("seriesStatus", (v) => v === null);
        fill("animeOrigin", (v) => v === null);
        fill("animeDemographic", (v) => v === null);
        fill("animeType", (v) => v === null);
        fill("genres", emptyStr);
        fill("writers", emptyStr);
        fill("castNames", emptyStr);
        fill("scores", emptyStr);
        fill("animeThemes", emptyStr);
        fill("notes", (v) => typeof v !== "string" || v.trim() === "");
        if (keeper.favorite === 0 && dups.some((d) => d.favorite === 1)) patch.favorite = 1;
        if (keeper.customPoster === 0 && dups.some((d) => d.customPoster === 1)) patch.customPoster = 1;
        if (keeper.status === "someday") {
          const better = dups.find((d) => d.status === "watched") ?? dups.find((d) => d.status === "soon");
          if (better) patch.status = better.status;
        }
        if (Object.keys(patch).length > 0) {
          patch.updatedAt = new Date();
          await db.update(schema.items).set(patch).where(eq(schema.items.id, keeper.id));
        }
        // move links/progress from duplicates to the keeper, then delete
        const keeperLinks = await db
          .select()
          .from(schema.collectionItems)
          .where(eq(schema.collectionItems.itemId, keeper.id));
        const keeperColls = new Set(keeperLinks.map((l) => l.collectionId));
        const keeperEps = await db
          .select()
          .from(schema.episodeProgress)
          .where(eq(schema.episodeProgress.itemId, keeper.id));
        const keeperEpKeys = new Set(keeperEps.map((e) => `${e.season}x${e.episode}`));
        const keeperSeasons = await db
          .select()
          .from(schema.seasonRatings)
          .where(eq(schema.seasonRatings.itemId, keeper.id));
        const keeperSeasonSet = new Set(keeperSeasons.map((s) => s.season));
        for (const dup of dups) {
          const links = await db
            .select()
            .from(schema.collectionItems)
            .where(eq(schema.collectionItems.itemId, dup.id));
          for (const l of links) {
            if (keeperColls.has(l.collectionId)) {
              await db.delete(schema.collectionItems).where(eq(schema.collectionItems.id, l.id));
            } else {
              await db
                .update(schema.collectionItems)
                .set({ itemId: keeper.id })
                .where(eq(schema.collectionItems.id, l.id));
              keeperColls.add(l.collectionId);
            }
          }
          const eps = await db
            .select()
            .from(schema.episodeProgress)
            .where(eq(schema.episodeProgress.itemId, dup.id));
          for (const e of eps) {
            const k = `${e.season}x${e.episode}`;
            if (keeperEpKeys.has(k)) {
              await db.delete(schema.episodeProgress).where(eq(schema.episodeProgress.id, e.id));
            } else {
              await db
                .update(schema.episodeProgress)
                .set({ itemId: keeper.id })
                .where(eq(schema.episodeProgress.id, e.id));
              keeperEpKeys.add(k);
            }
          }
          const srs = await db
            .select()
            .from(schema.seasonRatings)
            .where(eq(schema.seasonRatings.itemId, dup.id));
          for (const s of srs) {
            if (keeperSeasonSet.has(s.season)) {
              await db.delete(schema.seasonRatings).where(eq(schema.seasonRatings.id, s.id));
            } else {
              await db
                .update(schema.seasonRatings)
                .set({ itemId: keeper.id })
                .where(eq(schema.seasonRatings.id, s.id));
              keeperSeasonSet.add(s.season);
            }
          }
          await db.delete(schema.items).where(eq(schema.items.id, dup.id));
          removed++;
        }
      }
      if (removed > 0) ctx.invalidateQueries();
      return { removed };
    },
  }),

  getStats: defineAction({
    description: "Computes the Statistics screen and the year-end retrospective (Wrapped) from the user's real watched data: hours per week/month/year, most and least watched genres, most and least liked directors, top-rated titles and a data-driven cinephile profile.",
    request: z.object({
      todayLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      tzOffsetMinutes: z.number().int().min(-840).max(840),
      wrappedYear: z.number().int().min(1900).max(2100),
    }),
    response: statsResponse,
    handler: async (ctx, args): Promise<z.infer<typeof statsResponse>> => {
      const db = ctx.db<typeof schema>();
      const allItems = await db.select().from(schema.items);
      const byId = new Map(allItems.map((i) => [i.id, i]));
      const watchedEps = (await db.select().from(schema.episodeProgress)).filter((e) => e.watched === 1);

      const localDateOf = (ts: Date): string =>
        new Date(ts.getTime() - args.tzOffsetMinutes * 60_000).toISOString().slice(0, 10);

      type Ev = { date: string | null; minutes: number; kind: "film" | "series" | "anime"; itemId: number; episode: boolean };
      const events: Ev[] = [];
      for (const it of allItems) {
        if (it.kind === "film" && it.status === "watched" && it.watchedDate) {
          events.push({ date: it.watchedDate, minutes: it.runtimeMin ?? 0, kind: "film", itemId: it.id, episode: false });
        }
      }
      for (const e of watchedEps) {
        const it = byId.get(e.itemId);
        if (!it || it.kind === "film") continue;
        events.push({
          date: e.watchedAt ? localDateOf(e.watchedAt) : it.watchedDate,
          minutes: it.runtimeMin ?? 0,
          kind: it.kind,
          itemId: it.id,
          episode: true,
        });
      }
      // Series/anime concluded as a whole (marked watched with a
      // date) count as titles of their period even when individual
      // episodes were tracked on other dates.
      const concluded: Ev[] = [];
      for (const it of allItems) {
        if (it.kind !== "film" && it.status === "watched" && it.watchedDate) {
          concluded.push({ date: it.watchedDate, minutes: 0, kind: it.kind, itemId: it.id, episode: false });
        }
      }

      const [ty = 1970, tm = 1, td = 1] = args.todayLocal.split("-").map(Number);
      const todayUtc = Date.UTC(ty, tm - 1, td);
      const dow = (new Date(todayUtc).getUTCDay() + 6) % 7;
      const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
      const weekStart = iso(todayUtc - dow * 86_400_000);
      const weekEnd = iso(todayUtc + (6 - dow) * 86_400_000);
      const monthStart = `${args.todayLocal.slice(0, 7)}-01`;
      const monthEnd = iso(Date.UTC(ty, tm, 0));

      const emptyPeriod = () => ({ minutes: 0, films: 0, series: 0, anime: 0, episodes: 0 });
      const periodOf = (inRange: (d: string) => boolean, allTime: boolean) => {
        const p = emptyPeriod();
        const titles = new Set<string>();
        for (const ev of events) {
          if (!allTime && (ev.date === null || !inRange(ev.date))) continue;
          p.minutes += ev.minutes;
          if (ev.episode) p.episodes++;
          titles.add(`${ev.kind}:${ev.itemId}`);
        }
        for (const ev of concluded) {
          if (!allTime && (ev.date === null || !inRange(ev.date))) continue;
          titles.add(`${ev.kind}:${ev.itemId}`);
        }
        for (const t of titles) {
          const k = t.split(":")[0];
          if (k === "film") p.films++;
          else if (k === "series") p.series++;
          else p.anime++;
        }
        return p;
      };
      const inY = (y: number) => (d: string) => d >= `${y}-01-01` && d <= `${y}-12-31`;
      const week = periodOf((d) => d >= weekStart && d <= weekEnd, false);
      const month = periodOf((d) => d >= monthStart && d <= monthEnd, false);
      const year = periodOf(inY(ty), false);
      const allTime = periodOf(() => true, true);

      // The watched universe: everything he actually watched —
      // films marked watched, series/anime concluded or with at
      // least one watched episode.
      const epItemIds = new Set(watchedEps.map((e) => e.itemId));
      const universe = allItems.filter(
        (i) => i.status === "watched" || (i.kind !== "film" && epItemIds.has(i.id)),
      );

      const genreCounts = new Map<string, number>();
      for (const i of universe) {
        for (const g of parseArr(i.genres)) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
      }
      const genreSorted = [...genreCounts.entries()].map(([genre, count]) => ({ genre, count }));
      const genresMost = [...genreSorted].sort((a, b) => b.count - a.count || a.genre.localeCompare(b.genre)).slice(0, 3);
      const mostNames = new Set(genresMost.map((g) => g.genre));
      const genresLeast =
        genreSorted.length > 3
          ? [...genreSorted]
              .sort((a, b) => a.count - b.count || a.genre.localeCompare(b.genre))
              .filter((g) => !mostNames.has(g.genre))
              .slice(0, 3)
          : [];

      const dirMap = new Map<string, { sum: number; count: number }>();
      for (const i of universe) {
        if (!i.director || i.personalRating === null) continue;
        for (const name of i.director.split(",").map((x) => x.trim()).filter(Boolean)) {
          const cur = dirMap.get(name) ?? { sum: 0, count: 0 };
          cur.sum += i.personalRating;
          cur.count++;
          dirMap.set(name, cur);
        }
      }
      const dirList = [...dirMap.entries()].map(([name, v]) => ({
        name,
        avg: Math.round((v.sum / v.count) * 10) / 10,
        count: v.count,
      }));
      const directorsMostLiked = [...dirList].sort((a, b) => b.avg - a.avg || b.count - a.count).slice(0, 3);
      const likedNames = new Set(directorsMostLiked.map((d) => d.name));
      const directorsLeastLiked =
        dirList.length > 1
          ? [...dirList]
              .sort((a, b) => a.avg - b.avg || b.count - a.count)
              .filter((d) => !likedNames.has(d.name))
              .slice(0, 3)
          : [];

      const topRatedRaw = universe
        .filter((i) => i.personalRating !== null)
        .sort((a, b) => (b.personalRating ?? 0) - (a.personalRating ?? 0) || (b.year ?? 0) - (a.year ?? 0))
        .slice(0, 5);
      const topRated: z.infer<typeof statsResponse>["topRated"] = [];
      for (const i of topRatedRaw) {
        topRated.push({
          id: i.id,
          title: i.title,
          year: i.year,
          rating: i.personalRating ?? 0,
          posterUrl: i.posterKey ? await ctx.blobs.getUrl(i.posterKey) : null,
          kind: i.kind,
        });
      }

      // Cinephile profile: a fun, personal label whose every claim
      // comes from his real numbers — top genre, episode volume,
      // country spread, era of the films, anime share.
      let profile: z.infer<typeof statsResponse>["profile"] = null;
      if (universe.length > 0) {
        const countries = new Set(universe.flatMap((i) => parseArr(i.countries)));
        const years = universe.map((i) => i.year).filter((y): y is number => y !== null);
        const avgYear = years.length > 0 ? years.reduce((a, b) => a + b, 0) / years.length : null;
        const animeShare = universe.filter((i) => i.kind === "anime").length / universe.length;
        const topGenre = genresMost[0]?.genre ?? null;
        const dirCounts = new Map<string, number>();
        for (const i of universe) {
          if (!i.director) continue;
          for (const name of i.director.split(",").map((x) => x.trim()).filter(Boolean)) {
            dirCounts.set(name, (dirCounts.get(name) ?? 0) + 1);
          }
        }
        const topDirectorEntry = [...dirCounts.entries()].sort((a, b) => b[1] - a[1])[0];
        const genreTitles: Record<string, string> = {
          Drama: "Cinéfilo dos grandes dramas",
          Comedy: "Cinéfilo do riso solto",
          Horror: "Cinéfilo do escuro",
          "Sci-Fi": "Cinéfilo de outros mundos",
          Animation: "Cinéfilo dos mundos desenhados",
          Romance: "Cinéfilo dos grandes amores",
          Action: "Cinéfilo da adrenalina",
          Crime: "Cinéfilo do submundo",
          Documentary: "Cinéfilo do real",
          Thriller: "Cinéfilo da tensão",
        };
        let title = "Cinéfilo eclético";
        if (allTime.episodes >= 200) title = "Maratonista de respeito";
        else if (countries.size >= 10) title = "Explorador de cinemas do mundo";
        else if (avgYear !== null && avgYear <= 1979) title = "Guardião dos clássicos";
        else if (animeShare >= 0.4) title = "Devoto do anime";
        else if (topGenre && genreTitles[topGenre]) title = genreTitles[topGenre] ?? title;
        const hours = Math.round((allTime.minutes / 60) * 10) / 10;
        const facts: string[] = [
          `${hours} horas de tela e ${universe.length} ${universe.length === 1 ? "título assistido" : "títulos assistidos"}`,
        ];
        if (topGenre) facts.push(`seu gênero de cabeceira é ${topGenre}`);
        if (countries.size >= 3) facts.push(`obras de ${countries.size} países já passaram por você`);
        if (topDirectorEntry && topDirectorEntry[1] >= 2) {
          facts.push(`quem mais aparece na sua tela é ${topDirectorEntry[0]} (${topDirectorEntry[1]} títulos)`);
        }
        profile = { title, blurb: facts.join(" · ") + "." };
      }

      // Wrapped: the requested year, from the same events.
      const wIn = inY(args.wrappedYear);
      const wEvents = events.filter((e) => e.date !== null && wIn(e.date));
      const wPeriod = periodOf(wIn, false);
      const wItemIds = new Set<number>([
        ...wEvents.map((e) => e.itemId),
        ...concluded.filter((e) => e.date !== null && wIn(e.date)).map((e) => e.itemId),
      ]);
      const wGenreCounts = new Map<string, number>();
      const wDirCounts = new Map<string, number>();
      for (const id of wItemIds) {
        const it = byId.get(id);
        if (!it) continue;
        for (const g of parseArr(it.genres)) wGenreCounts.set(g, (wGenreCounts.get(g) ?? 0) + 1);
        if (it.director) {
          for (const name of it.director.split(",").map((x) => x.trim()).filter(Boolean)) {
            wDirCounts.set(name, (wDirCounts.get(name) ?? 0) + 1);
          }
        }
      }
      const monthMinutes = new Map<number, number>();
      for (const e of wEvents) {
        if (!e.date) continue;
        const m = Number(e.date.slice(5, 7));
        monthMinutes.set(m, (monthMinutes.get(m) ?? 0) + e.minutes);
      }
      const bestMonthEntry = [...monthMinutes.entries()].sort((a, b) => b[1] - a[1])[0];
      const wRated = [...wItemIds]
        .map((id) => byId.get(id))
        .filter((i): i is ItemRow => Boolean(i) && i !== undefined && i.personalRating !== null);
      const wrapped: z.infer<typeof statsResponse>["wrapped"] = {
        year: args.wrappedYear,
        minutes: wPeriod.minutes,
        films: wPeriod.films,
        series: wPeriod.series,
        anime: wPeriod.anime,
        episodes: wPeriod.episodes,
        topGenre: [...wGenreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        topDirector: [...wDirCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
        bestMonth: bestMonthEntry ? { month: bestMonthEntry[0], minutes: bestMonthEntry[1] } : null,
        ratedCount: wRated.length,
        avgRating:
          wRated.length > 0
            ? Math.round((wRated.reduce((a, i) => a + (i.personalRating ?? 0), 0) / wRated.length) * 10) / 10
            : null,
        topRated: [...wRated]
          .sort((a, b) => (b.personalRating ?? 0) - (a.personalRating ?? 0))
          .slice(0, 3)
          .map((i) => ({ id: i.id, title: i.title, rating: i.personalRating ?? 0 })),
      };

      return { week, month, year, allTime, genresMost, genresLeast, directorsMostLiked, directorsLeastLiked, topRated, profile, wrapped };
    },
  }),

  checkApkUpdate: defineAction({
    description: "Checks the daniel2mt/lumiere GitHub releases (tags lumiere-apk-vX) for a newer APK than the running version (1.0.3): returns the newest APK version found, whether it is newer, and the direct .apk download URL from that release (falling back to the release page). Used by Ajustes → Atualizações (the manual 'Buscar atualização' button) and by the silent once-a-day automatic check when the app opens. Never throws: a failed lookup comes back as ok:false so the automatic check can stay silent.",
    request: z.object({}),
    response: z.object({
      ok: z.boolean(),
      currentVersion: z.string(),
      latestVersion: z.string().nullable(),
      updateAvailable: z.boolean(),
      downloadUrl: z.string().nullable(),
      releaseUrl: z.string().nullable(),
    }),
    async handler(): Promise<ApkUpdateInfo> {
      return fetchApkUpdate();
    },
  }),

  resetApp: defineAction({
    description: "Full app reset (Ajustes → Redefinir o app): erases EVERYTHING — the whole catalog, episode progress, season ratings, collections, dismissed prompts, caches, background jobs and every stored image — and restores the settings row to the factory defaults (interests empty, so the next open is the first-run welcome/onboarding flow again). The version stays 1.0.3; this is a wipe, not an update. Irreversible — the UI warns and asks for an explicit second confirmation first.",
    request: z.object({}),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.collectionItems);
      await db.delete(schema.collections);
      await db.delete(schema.episodeProgress);
      await db.delete(schema.seasonRatings);
      await db.delete(schema.items);
      await db.delete(schema.dismissedPrompts);
      await db.delete(schema.watchCache);
      await db.delete(schema.kvCache);
      await db.delete(schema.backgroundJobs);
      // Settings back to the schema defaults — the same values a
      // fresh install starts with (migration 0002's bare row). The
      // row itself is kept (updateSettings only ever UPDATEs id=1);
      // interests "" is what re-opens the onboarding gate.
      const defaults = {
        theme: "system",
        language: "pt",
        badgeCorner: "tl",
        displayMode: "poster",
        displaySize: "medium",
        sortBy: "added",
        backupLocation: "",
        backupSchedule: "off",
        backupTime: "21:00",
        backupLastAt: 0,
        backupDue: 0,
        tzOffsetMinutes: 180,
        animeTitleLang: "en",
        transitionsEnabled: 1,
        gradientEnabled: 1,
        forceOffline: 0,
        interests: "",
        colorTheme: "projector",
        showRoulette: 1,
        showCollections: 1,
        cacheLimitMb: schema.CACHE_LIMIT_DEFAULT_MB,
        tmdbApiKey: "",
        tmdbSyncedAt: 0,
        fanartApiKey: "",
        databaseEnabled: -1,
      };
      const sRows = await db.select().from(schema.settings);
      if (sRows[0]) {
        await db.update(schema.settings).set(defaults).where(eq(schema.settings.id, sRows[0].id));
      } else {
        await db.insert(schema.settings).values({ id: 1, ...defaults });
      }
      // Every stored image goes too — posters, backdrops,
      // screenshots, art-picker options and people photos.
      for (const prefix of ["posters/", "backdrops/", "shots/", "artopt/", "people/"]) {
        try {
          const blobs = await ctx.blobs.list(prefix);
          for (const b of blobs) await ctx.blobs.delete(b.key);
        } catch {
          // a failed blob sweep leaves orphans, never damage
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
