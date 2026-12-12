import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
BarChart3,
Camera,
Check,
ChevronDown,
Clapperboard,
Dices,
Download,
Eye,
Film,
Heart,
Import,
KeyRound,
Layers,
LayoutGrid,
List,
Mic,
MonitorPlay,
Pencil,
Palette,
Play,
Plus,
Puzzle,
RectangleVertical,
Search,
Settings as SettingsIcon,
SlidersHorizontal,
Sparkles,
Star,
Tag,
Timer,
Trash2,
Upload,
Video,
X,
} from "lucide-react";
import { fileToBase64, OneScreen, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";
// The app icon Daniel chose and sent (768787_1_6nr8.png) — the one
// and only Lumière icon: favicon / home-screen icon in main.tsx,
// and the APK icon later. Never substitute another. The welcome
// screen shows its CUT-OUT version (the symbol extracted from the
// icon's dark ground as real transparency), which Daniel picked
// over the full disc.
import lumiereIconCut from "./assets/lumiere-icon-cut.png";

const FIELDS = actionFields<typeof Actions>();

setFailureNoticeText(() => "Algo deu errado. Tente de novo.");

type State = ApiResponse<typeof api, "getState">;
type Item = State["items"][number];
type Suggestion = ApiResponse<typeof api, "searchTitles">["suggestions"][number];
type Kind = "film" | "series" | "anime";

// Icons in the nav and onboarding share one prop shape (Lucide's);
// the torii below is drawn to the same grid and stroke so it sits
// naturally beside them, in the tab's gold.
type TabIcon = ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean | undefined }>;

function ToriiIcon({ size = 24, className }: { size?: number; className?: string; "aria-hidden"?: boolean | undefined }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.8 6.9 C6.2 4.7, 17.8 4.7, 21.2 6.9" />
      <path d="M5.2 9.4 H18.8" />
      <path d="M12 9.4 V12.6" />
      <path d="M4.6 13.2 H19.4" />
      <path d="M7.3 9.4 L6.7 20.8" />
      <path d="M16.7 9.4 L17.3 20.8" />
    </svg>
  );
}
// Optional strands: categories that only become tabs when the user
// turns them on (onboarding / Ajustes). A strand pulls its titles out
// of their home tab into a tab of their own.
type Strand = "novela" | "docs" | "reality" | "standup" | "kids" | "shorts" | "anim";
type Interest = Kind | Strand;

const STRANDS: Strand[] = ["novela", "docs", "reality", "standup", "kids", "shorts", "anim"];
function isStrand(v: string): v is Strand {
  return (STRANDS as string[]).includes(v);
}
type StatusFilter = "all" | "soon" | "watched" | "someday" | "favorites";

const STR = {
  pt: {
    films: "Filmes",
    series: "Séries",
    anime: "Animes",
    novelas: "Novelas e Doramas",
    docs: "Documentários",
    reality: "Reality",
    standup: "Stand-up",
    kids: "Infantil",
    shorts: "Curtas-metragens",
    anim: "Animação",
    collections: "Coleções",
    roulette: "Roleta",
    settings: "Ajustes",
    search: "Buscar no catálogo…",
    add: "Adicionar",
    soon: "Assistir em breve",
    watched: "Assistidos",
    someday: "Assistir um dia",
    all: "Tudo",
    favorites: "Favoritos",
    filters: "Filtros",
    sort: "Ordenar",
    empty: "Nada por aqui ainda.",
    emptyHint: "Toque em + para adicionar o primeiro título.",
    offline: "Você está offline — o Lumière continua funcionando com o que já está salvo.",
  },
  en: {
    films: "Movies",
    series: "TV Shows",
    anime: "Anime",
    novelas: "Novelas & Doramas",
    docs: "Documentaries",
    reality: "Reality",
    standup: "Stand-up",
    kids: "Kids",
    shorts: "Short Films",
    anim: "Animation",
    collections: "Collections",
    roulette: "Roulette",
    settings: "Settings",
    search: "Search the catalog…",
    add: "Add",
    soon: "Watch soon",
    watched: "Watched",
    someday: "Watch someday",
    all: "All",
    favorites: "Favorites",
    filters: "Filters",
    sort: "Sort",
    empty: "Nothing here yet.",
    emptyHint: "Tap + to add the first title.",
    offline: "You are offline — Lumière keeps working with what is already saved.",
  },
} as const;

type Lang = keyof typeof STR;

// Colour themes (Ajustes → Temas): nine cinema-named palettes that
// retint only the background family and the accent — the Lumière
// identity (layout, typography, gold-by-default) stays. `bg`/`accent`
// are the DARK readings, used for the settings swatches; theme.css
// carries the matching light readings under [data-look].
const COLOR_THEMES = [
  { id: "projector", pt: "Luz de Projetor", en: "Projector Light", bg: "#0e0e11", accent: "#d4a94e" },
  { id: "curtain", pt: "Cortina Vermelha", en: "Red Curtain", bg: "#100b0c", accent: "#c4453c" },
  { id: "midnight", pt: "Azul Meia-Noite", en: "Midnight Blue", bg: "#0a0e16", accent: "#5e8fe0" },
  { id: "film", pt: "Verde Película", en: "Film Green", bg: "#0b100c", accent: "#57a773" },
  { id: "velvet", pt: "Roxo Veludo", en: "Velvet Purple", bg: "#100b14", accent: "#9d84d8" },
  { id: "burgundy", pt: "Vinho Bordô", en: "Burgundy Wine", bg: "#100c0d", accent: "#a93e54" },
  { id: "amber", pt: "Luz Âmbar", en: "Amber Light", bg: "#110d07", accent: "#e8a33d" },
  { id: "retro", pt: "Rosa Retrô", en: "Retro Pink", bg: "#120c0e", accent: "#d08c9e" },
  { id: "silver", pt: "Tela de Prata", en: "Silver Screen", bg: "#0d0e10", accent: "#e8eaed" },
] as const;
type ColorThemeId = (typeof COLOR_THEMES)[number]["id"];

const GENRES_PT: Record<string, string> = {
  Action: "Ação", Adventure: "Aventura", Animation: "Animação", Comedy: "Comédia",
  Crime: "Crime", Documentary: "Documentário", Drama: "Drama", Family: "Família",
  Fantasy: "Fantasia", History: "História", Horror: "Terror", Music: "Música",
  Mystery: "Mistério", Romance: "Romance", "Science-Fiction": "Ficção científica",
  "Sci-Fi": "Ficção científica", Thriller: "Suspense", War: "Guerra", Western: "Faroeste",
  Anime: "Anime", News: "Notícias", Reality: "Reality", Talk: "Talk show",
};

// Origin countries (ISO alpha-2) with their Portuguese names; the flag
// is drawn from the code itself (regional indicator symbols), so any
// catalogued country gets its little flag without extra assets.
const COUNTRY_PT: Record<string, string> = {
  BR: "Brasil", US: "Estados Unidos", GB: "Reino Unido", FR: "França",
  DE: "Alemanha", IT: "Itália", ES: "Espanha", IR: "Irã", JP: "Japão",
  KR: "Coreia do Sul", CN: "China", HK: "Hong Kong", TW: "Taiwan",
  IN: "Índia", MX: "México", AR: "Argentina", CA: "Canadá", AU: "Austrália",
  SE: "Suécia", DK: "Dinamarca", NO: "Noruega", FI: "Finlândia",
  PL: "Polônia", RU: "Rússia", TR: "Turquia", BE: "Bélgica",
  NL: "Países Baixos", CH: "Suíça", AT: "Áustria", PT: "Portugal",
  GR: "Grécia", EG: "Egito", ZA: "África do Sul", CL: "Chile",
  CO: "Colômbia", PE: "Peru", UY: "Uruguai", CZ: "Tchéquia",
  HU: "Hungria", RO: "Romênia", TH: "Tailândia", ID: "Indonésia",
  PH: "Filipinas", IE: "Irlanda", NZ: "Nova Zelândia", IL: "Israel",
  LB: "Líbano", MA: "Marrocos", DZ: "Argélia", TN: "Tunísia",
  SN: "Senegal", IS: "Islândia", EE: "Estônia", LV: "Letônia",
  LT: "Lituânia", UA: "Ucrânia", RS: "Sérvia", HR: "Croácia",
  BA: "Bósnia e Herzegovina", BG: "Bulgária", GE: "Geórgia",
  KZ: "Cazaquistão", VN: "Vietnã", MY: "Malásia", SG: "Singapura",
  PK: "Paquistão", BD: "Bangladesh", LK: "Sri Lanka", NP: "Nepal",
  CU: "Cuba", VE: "Venezuela", BO: "Bolívia", PY: "Paraguai",
  EC: "Equador", DO: "República Dominicana", PR: "Porto Rico",
};

function flagEmoji(code: string): string {
  if (!/^[A-Za-z]{2}$/.test(code)) return "";
  return code
    .toUpperCase()
    .split("")
    .map((ch) => String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 65))
    .join("");
}

function countryLabel(code: string): string {
  const flag = flagEmoji(code);
  const name = COUNTRY_PT[code] ?? code;
  return flag ? `${flag} ${name}` : name;
}

const ANIM_TYPES = ["Tradicional (desenho à mão)", "2D digital", "3D / CGI", "Stop motion", "Claymation", "Animação com bonecos", "Híbrido 2D/3D", "Rotoscopia", "Recorte (cutout)"];
const SERIES_FORMATS = ["Em andamento (contínua)", "Minissérie / série limitada", "Antologia por episódio", "Antologia por temporada", "Procedural / episódica", "Serializada", "Sitcom", "Docuseries", "Reality", "Talk show"];
const SERIES_STATUSES: Array<[string, string]> = [["ongoing", "Em andamento"], ["completed", "Concluída"], ["cancelled", "Cancelada"], ["upcoming", "Em breve"]];
const ANIME_ORIGINS: Array<[string, string]> = [["japan", "Japão (anime)"], ["korea", "Coreia (manhwa / aeni)"], ["china", "China (manhua / donghua)"], ["other", "Outro"]];
const ANIME_DEMOGRAPHICS = ["Shonen", "Shojo", "Seinen", "Josei", "Kodomo"];
const ANIME_THEMES = ["Isekai", "Wuxia / Xianxia", "Cultivo", "Mecha", "Slice of life", "Cyberpunk", "Fantasia sombria", "Esporte", "Música", "Romance"];
const ANIME_TYPES: Array<[string, string]> = [["tv", "TV"], ["movie", "Filme"], ["ova", "OVA"], ["ona", "ONA"], ["special", "Especial"]];

function fmtRating(n: number): string {
  return String(n).replace(".", ",");
}

// Each tab shows its own rating systems first: films — IMDb,
// Metacritic, Rotten Tomatoes, Letterboxd, TMDB; series — IMDb, Rotten
// Tomatoes, Metacritic, Trakt, TMDB; anime — MyAnimeList, AniList,
// Kitsu, Anime-Planet, AniDB. Only sources with a real fetched score
// ever render; the order just arranges what exists.
const SCORE_ORDER: Record<Kind, string[]> = {
  film: ["IMDb", "Metacritic", "Rotten Tomatoes", "Letterboxd", "TMDB"],
  series: ["IMDb", "Rotten Tomatoes", "Metacritic", "Trakt", "TMDB"],
  anime: ["MyAnimeList", "AniList", "Kitsu", "Anime-Planet", "AniDB", "IMDb", "Rotten Tomatoes", "Metacritic"],
};

// The optional strand tabs get their own rating systems too, with
// the sources that actually rate that kind of work: novelas/doramas
// are rated on MyDramaList and Viki before anywhere else, kids'
// content on Common Sense Media, and so on. As with SCORE_ORDER,
// only sources with a real fetched score ever render.
const STRAND_SCORE_ORDER: Partial<Record<Strand, string[]>> = {
  novela: ["MyDramaList", "Viki", "IMDb", "TMDB", "Trakt", "Rotten Tomatoes", "Metacritic"],
  docs: ["IMDb", "Metacritic", "Rotten Tomatoes", "Letterboxd", "Trakt", "TMDB"],
  reality: ["IMDb", "Rotten Tomatoes", "Metacritic", "Trakt", "TMDB"],
  standup: ["IMDb", "Rotten Tomatoes", "Metacritic", "Letterboxd", "TMDB"],
  kids: ["Common Sense Media", "IMDb", "Rotten Tomatoes", "Metacritic", "TMDB"],
  shorts: ["IMDb", "Metacritic", "Rotten Tomatoes", "Letterboxd", "TMDB"],
  anim: ["IMDb", "Metacritic", "Rotten Tomatoes", "Letterboxd", "TMDB", "Kitsu"],
};

function scoreOrderFor(item: Item): string[] {
  const s = strandOf(item);
  if (s) {
    const order = STRAND_SCORE_ORDER[s];
    if (order) return order;
  }
  return SCORE_ORDER[item.kind];
}

function aggregate(item: Item): number | null {
  if (item.scores.length === 0) return null;
  return Math.round(item.scores.reduce((a, b) => a + b.normalized, 0) / item.scores.length);
}

type ScoreRow = { source: string; display: string; normalized: number };

function aggregateOf(scores: ScoreRow[]): number | null {
  if (scores.length === 0) return null;
  return Math.round(scores.reduce((a, b) => a + b.normalized, 0) / scores.length);
}

// Every main rating system of the title's category, in one sheet —
// opened by tapping the "geral" aggregate. Systems with a real
// fetched score show it; systems the sources could not rate for
// this title stay listed with an honest dash, never an invented
// number. Only scored systems enter the average.
function ScoresSheet({ scores, order, onClose }: { scores: ScoreRow[]; order: string[]; onClose: () => void }) {
  const bySource = new Map(scores.map((s) => [s.source, s]));
  const extra = scores.filter((s) => !order.includes(s.source));
  const agg = aggregateOf(scores);
  const row = (name: string) => {
    const s = bySource.get(name);
    return (
      <li key={name} className="flex items-baseline justify-between gap-3 py-2">
        <span className="text-sm font-medium text-[var(--text)]">{name}</span>
        {s ? (
          <span className="text-base font-bold text-[var(--text)]">
            {s.display.replace(".", ",")}
            <span className="ml-1.5 text-xs font-normal text-[var(--dim)]">{s.normalized}/100</span>
          </span>
        ) : (
          <span className="text-sm text-[var(--dim)]">— sem nota por aqui</span>
        )}
      </li>
    );
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 sm:items-center" role="dialog" aria-label="Notas em todos os sistemas de avaliação">
      <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-[var(--surface)] p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg text-[var(--text)]">Todos os sistemas de avaliação</h2>
            {agg !== null && (
              <p className="mt-0.5 text-sm text-[var(--dim)]">
                Nota geral <strong className="text-[var(--gold)]">{agg}/100</strong> — média de {scores.length}{" "}
                {scores.length === 1 ? "sistema com nota" : "sistemas com nota"}.
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar todas as notas" className="shrink-0 rounded-full bg-[var(--surface2)] p-2 text-[var(--text)]">
            <X size={17} aria-hidden />
          </button>
        </div>
        <ul className="mt-2 divide-y divide-[var(--border)]">
          {order.map(row)}
          {extra.map((s) => row(s.source))}
        </ul>
        <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
          A média usa só os sistemas que têm nota de verdade para este título — os outros ficam listados aqui, sem nota inventada.
        </p>
      </div>
    </div>
  );
}

function ageBadgeStyle(age: number | null, lang: string = "pt"): { bg: string; fg: string; label: string; ring?: string } {
  // No local rating: the badge follows the country/language system,
  // always in the local system's own finish so it looks like a real
  // category of that system, never like missing data — Brazil: "N/C"
  // as a soft-gray Classificação Indicativa square; US/English: "NR"
  // (Not Rated) as an MPAA-style bordered box.
  if (age === null) {
    if (lang === "en") return { bg: "#f5f1e8", fg: "#17171c", label: "NR", ring: "#17171c" };
    return { bg: "#8a8a93", fg: "#fff", label: "N/C" };
  }
  if (age <= 0) return { bg: "#00a651", fg: "#fff", label: "L" };
  const map: Record<number, string> = { 6: "#29abe2", 10: "#0091da", 12: "#e6b800", 14: "#f58220", 16: "#e31b23", 18: "#111111" };
  return { bg: map[age] ?? "#444", fg: "#fff", label: String(age) };
}

export function AgeBadge({ age, corner, size = 22, lang = "pt", state = null }: { age: number | null; corner: string; size?: number; lang?: string; state?: string | null }) {
  // "none" is the settings choice to disable the age-rating badge
  // entirely: no seal on any cover, in any corner. The rating itself
  // stays saved on the title — only the display is off, and picking
  // a corner again brings the seal straight back.
  if (corner === "none") return null;
  // The N/C badge is earned, never a default: it renders only when the
  // rating research concluded the work was never released in Brazil
  // ("unreleased") or that nothing exists anywhere with the evidence
  // leaning strongly that way ("notfound"). An unknown or doubtful
  // rating renders NO badge instead of a fake N/C.
  if (age === null && state !== "unreleased" && state !== "notfound") return null;
  const s = ageBadgeStyle(age, lang);
  const pos =
    corner === "tr" ? "top-1.5 right-1.5" :
    corner === "bl" ? "bottom-1.5 left-1.5" :
    corner === "br" ? "bottom-1.5 right-1.5" : "top-1.5 left-1.5";
  const unrated = age === null;
  return (
    <span
      aria-label={unrated ? (lang === "en" ? "Not rated" : "Sem classificação no Brasil") : `Classificação indicativa: ${s.label === "L" ? "Livre" : `${age} anos`}`}
      className={`absolute ${pos} z-10 flex items-center justify-center rounded-[5px] font-bold shadow`}
      style={{
        backgroundColor: s.bg,
        color: s.fg,
        width: size,
        height: size,
        fontSize: unrated ? size * (lang === "en" ? 0.44 : 0.4) : size * 0.52,
        letterSpacing: unrated && lang !== "en" ? "-0.06em" : undefined,
        boxShadow: s.ring ? `inset 0 0 0 1.5px ${s.ring}, 0 1px 2px rgb(0 0 0 / 0.25)` : undefined,
      }}
    >
      {s.label}
    </span>
  );
}

function titleColor(title: string): string {
  let h = 0;
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) % 360;
  return `hsl(${h} 38% 30%)`;
}

// The stripe beside a title in the titles list is a colour OF that
// film — sampled from its own poster, never a colour invented from
// the title's letters. The sampling weights colourful pixels over
// grey ones, so the poster's own strong colour wins; the result is
// cached per poster and saved on the item the first time it is
// sampled (setItemPosterColor), so from then on the stripe is
// right even offline, without loading the image again.
const posterStripeCache = new Map<string, string>();
const posterStripeSaving = new Set<number>();

function samplePosterColor(url: string): Promise<string | null> {
  const cached = posterStripeCache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 36;
        const g = canvas.getContext("2d");
        if (!g) {
          resolve(null);
          return;
        }
        g.drawImage(img, 0, 0, 24, 36);
        const d = g.getImageData(0, 0, 24, 36).data;
        let r = 0;
        let gg = 0;
        let b = 0;
        let w = 0;
        for (let i = 0; i < d.length; i += 4) {
          const pr = d[i] ?? 0;
          const pg = d[i + 1] ?? 0;
          const pb = d[i + 2] ?? 0;
          const mx = Math.max(pr, pg, pb);
          const mn = Math.min(pr, pg, pb);
          const sat = mx === 0 ? 0 : (mx - mn) / mx;
          const weight = 0.25 + sat * 1.75;
          r += pr * weight;
          gg += pg * weight;
          b += pb * weight;
          w += weight;
        }
        if (w === 0) {
          resolve(null);
          return;
        }
        const hex = `#${[r / w, gg / w, b / w]
          .map((v) => Math.round(v).toString(16).padStart(2, "0"))
          .join("")}`;
        posterStripeCache.set(url, hex);
        resolve(hex);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// The browser's install prompt event (not in the standard DOM lib):
// fired on Android/Chrome when the page can be installed; iOS never
// fires it, which is why the install button falls back to the Safari
// instructions there.
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

interface DictationHandle {
  stop: () => void;
}

function dictationCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function dictationSupported(): boolean {
  return dictationCtor() !== null;
}

// Voice dictation (search + notes) is ONE resilient session —
// the fix ported from the Web version, where Daniel confirmed it.
// It used to fail in every area for two added reasons. First:
// every tap on the button created a NEW recognition session
// without ending the previous one — the sessions fought each
// other and one session's end/error notices turned off the
// other's light, so on the second tap the button blinked out of
// sync. Second: the browser's recognition ends by itself after a
// few seconds of silence ("no-speech") or on a voice-service
// wobble ("network"), and the app read any end/error as "off" —
// the person had barely started speaking and the microphone was
// already dead. Now: there is a single active session; tapping
// again while one is listening turns THAT one off (a real
// on/off), and passing ends reopen the listening internally,
// without turning off the button's light, until a result
// arrives, a permission error ends it, or the attempts run out.
// The app keeps using only the classic surface (a text callback
// and a done callback): the facade below sits on disposable
// native sessions — each resumption uses a fresh native session
// (the old one already ended) — and the app only hears "done"
// when the listening truly ends.
let activeDictation: DictationHandle | null = null;

function startDictation(lang: string, onText: (text: string) => void, onDone: () => void): DictationHandle | null {
  const Ctor = dictationCtor();
  if (!Ctor) return null;
  if (activeDictation) {
    // Second tap, in any area: turn off the session that is
    // listening instead of opening another one over it. The old
    // session's own onDone is what turns its button light off.
    activeDictation.stop();
    return null;
  }
  let native: SpeechRecognitionLike | null = null;
  let running = false;
  let wantOn = true;
  let gotResult = false;
  let retries = 0;
  const startedAt = Date.now();
  let endSent = false;
  let pendingRestart = false;

  const finish = () => {
    if (endSent) return;
    endSent = true;
    wantOn = false;
    running = false;
    pendingRestart = false;
    if (activeDictation === handle) activeDictation = null;
    onDone();
  };

  const launch = () => {
    const rec = new Ctor();
    native = rec;
    rec.lang = lang === "en" ? "en-US" : "pt-BR";
    rec.interimResults = false;
    rec.onresult = (e) => {
      gotResult = true;
      const first = e.results[0]?.[0];
      if (first) onText(first.transcript);
    };
    rec.onerror = (ev) => {
      const code = ev?.error ?? "";
      // A short silence or a voice-service wobble is not the end
      // of the listening: mark the resumption and wait for the
      // "end" the browser sends right after the error.
      // Permission denied and the other errors end it at once —
      // insisting would not help.
      if (wantOn && !gotResult && (code === "no-speech" || code === "network") && retries < 4 && Date.now() - startedAt < 45000) {
        retries++;
        pendingRestart = true;
        return;
      }
      finish();
    };
    rec.onend = () => {
      running = false;
      if (pendingRestart && wantOn && !endSent) {
        pendingRestart = false;
        window.setTimeout(() => {
          if (wantOn && !endSent) launch();
        }, 250);
        return;
      }
      finish();
    };
    running = true;
    try {
      rec.start();
    } catch {
      running = false;
      if (wantOn && !gotResult && retries < 4) {
        retries++;
        window.setTimeout(() => {
          if (wantOn && !endSent) launch();
        }, 300);
        return;
      }
      finish();
    }
  };

  const handle: DictationHandle = {
    stop: () => {
      wantOn = false;
      pendingRestart = false;
      if (native && running) {
        try {
          native.stop();
        } catch {
          finish();
        }
      } else {
        finish();
      }
      if (activeDictation === handle) activeDictation = null;
    },
  };
  activeDictation = handle;
  launch();
  return handle;
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// Minimal ZIP writer (store method, no compression) so the backup can be
// delivered as one package whose contents already live inside a folder
// named "Lumiere Backup" — never as loose single files.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = (CRC_TABLE[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files: Array<{ name: string; text: string }>): Blob {
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  let centralSize = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  let offset = 0;
  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = enc.encode(f.text);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 file names
    local.setUint16(8, 0, true); // store
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    parts.push(local.buffer, nameBytes, data);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen.buffer, nameBytes);
    centralSize += 46 + nameBytes.length;
    offset += 30 + nameBytes.length + data.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}

function backupZip(txt: string, json: string, info: string): Blob {
  return buildZip([
    { name: "Lumiere Backup/catalogo.txt", text: txt },
    { name: "Lumiere Backup/backup-completo.json", text: json },
    { name: "Lumiere Backup/info.txt", text: info },
  ]);
}

// File System Access API (Chromium): lets the backup be written straight
// into a real "Lumiere Backup" folder the user picks on the device.
type FsDirHandle = {
  getDirectoryHandle: (name: string, opts?: { create?: boolean }) => Promise<FsDirHandle>;
  getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
    createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
  }>;
};

function directoryPicker(): ((opts?: { mode?: string }) => Promise<FsDirHandle>) | null {
  const w = window as unknown as { showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FsDirHandle> };
  return typeof w.showDirectoryPicker === "function" ? w.showDirectoryPicker.bind(window) : null;
}

async function videoFrameBase64(file: File): Promise<{ dataBase64: string; mimeType: string } | null> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("video"));
    });
    video.currentTime = Math.min(5, (video.duration || 10) / 3);
    await new Promise<void>((resolve) => {
      video.onseeked = () => resolve();
    });
    const canvas = document.createElement("canvas");
    // Downscale the sampled frame to 768px on the long edge — the
    // identification upload stays light and fast.
    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 360;
    const vScale = Math.min(1, 768 / Math.max(vw, vh));
    canvas.width = Math.round(vw * vScale);
    canvas.height = Math.round(vh * vScale);
    const cx = canvas.getContext("2d");
    if (!cx) return null;
    cx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
    if (!blob) return null;
    const frameFile = new File([blob], "frame.jpg", { type: "image/jpeg" });
    return await fileToBase64(frameFile);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------------- Catalog tiles ----------------

// Non-fiction / programme formats never become their own tab: a
// documentary film stays in Movies (Documentary genre), a documentary
// series is a docuseries in TV Shows, and reality / talk shows live in
// TV Shows as a format. Those titles get a discreet badge on the cover
// so they never mix silently with regular fiction titles.
// Anime titles exist in two readings: English and Japanese in romaji
// (western letters). The app-wide setting rules every list and menu —
// no per-title override — so switching it in Ajustes renames the whole
// Anime tab at once. Inside one anime's detail screen, tapping the
// name only peeks at the other reading, just there, just for looking.
function displayTitle(item: Item, animeTitleLang: string): string {
  if (item.kind !== "anime") return item.title;
  if (animeTitleLang === "jp") return item.titleJp ?? item.titleEn ?? item.title;
  return item.titleEn ?? item.title;
}

function canToggleTitle(item: Item): boolean {
  return (
    item.kind === "anime" &&
    item.titleEn !== null &&
    item.titleJp !== null &&
    item.titleEn.toLowerCase() !== item.titleJp.toLowerCase()
  );
}

function formatBadge(item: Item): string | null {
  if (item.specialKind === "standup") return "Stand-up";
  if (item.dramaKind === "novela") return "Novela";
  if (item.dramaKind === "dorama") return "Dorama";
  if (isShortFilm(item)) return "Curta";
  if (item.kind === "film") return item.genres.includes("Documentary") ? "Documentário" : null;
  if (item.seriesFormat === "Docuseries") return "Docussérie";
  if (item.seriesFormat === "Reality") return "Reality";
  if (item.seriesFormat === "Talk show") return "Talk show";
  if (item.specialKind === "kids") return "Infantil";
  return null;
}

// A short film: the user's manual word wins; otherwise the runtime
// decides — 40 minutes or less (the classic short-film cutoff).
function isShortFilm(item: Item): boolean {
  if (item.kind !== "film") return false;
  if (item.shortOverride === "yes") return true;
  if (item.shortOverride === "no") return false;
  return item.runtimeMin !== null && item.runtimeMin <= 40;
}

// Animation in general: the Animation genre or a set animation
// technique. Anime (the kind) is animation by nature — it is handled
// separately in strandOf, since it has a home tab of its own.
function isAnimationWork(item: Item): boolean {
  if (item.kind === "anime") return true;
  return item.genres.includes("Animation") || item.animType !== null;
}

// Which optional strand a title belongs to, if any. A title belongs
// to at most one strand (novela wins over reality, reality over
// docs); while that strand's tab is ON, the title lives only there
// and leaves its home tab — while it is OFF, the title simply stays
// in its home tab as if the strand did not exist.
function strandOf(item: Item): Strand | null {
  if (item.kind === "series" && item.dramaKind) return "novela";
  if (item.specialKind === "standup") return "standup";
  if (item.kind === "series" && item.seriesFormat === "Reality") return "reality";
  if (item.kind !== "anime" && isAnimationWork(item)) return "anim";
  if (isShortFilm(item)) return "shorts";
  if (item.specialKind === "kids") return "kids";
  if (
    (item.kind === "film" && item.genres.includes("Documentary")) ||
    (item.kind === "series" && item.seriesFormat === "Docuseries")
  ) {
    return "docs";
  }
  return null;
}

// Canonical tab order everywhere — bottom nav, Ajustes, onboarding,
// and the category pills of Coleções and Roleta: the three big kinds
// first (Filmes, Séries and Animes side by side), then the strand
// categories. Because the pills are DERIVED from the active tabs,
// Coleções and Roleta grow on their own whenever a new tab is
// activated — activate Novelas and collections of novelas appear.
const TAB_ORDER: Interest[] = ["film", "series", "anime", "novela", "shorts", "anim", "docs", "reality", "standup", "kids"];

const TAB_LABEL: Record<Interest, string> = {
  film: "Filmes",
  series: "Séries",
  anime: "Animes",
  novela: "Novelas e doramas",
  shorts: "Curtas-metragens",
  anim: "Animação",
  docs: "Documentários",
  reality: "Reality",
  standup: "Stand-up",
  kids: "Infantil",
};

const TAB_LABEL_SHORT: Record<Interest, string> = {
  film: "Filmes",
  series: "Séries",
  anime: "Animes",
  novela: "Novelas",
  shorts: "Curtas",
  anim: "Animação",
  docs: "Docs",
  reality: "Reality",
  standup: "Stand-up",
  kids: "Infantil",
};

// Tiny category badges (a person's page shows one per category she
// appears in): one letter for the big kinds, two for the strands.
const TAB_BADGE: Record<Interest, string> = {
  film: "F",
  series: "S",
  anime: "A",
  novela: "NV",
  shorts: "CT",
  anim: "AN",
  docs: "DC",
  reality: "RL",
  standup: "ST",
  kids: "IN",
};

function activeTabsInOrder(interests: Interest[]): Interest[] {
  return TAB_ORDER.filter((c) => interests.includes(c));
}

// The tab a title actually lives in, given the active tabs — the
// same rule the catalog tabs, the Roleta and now Coleções all use:
// a strand title lives in its strand tab while that tab is on
// (anime joins Animação only while the Anime tab itself is off);
// otherwise the title stays in its kind tab.
function homeTabOf(item: Item, interests: Interest[]): Interest {
  if (item.kind === "anime" && !interests.includes("anime") && interests.includes("anim")) return "anim";
  const s = strandOf(item);
  if (s && interests.includes(s)) return s;
  return item.kind;
}

// Square (grid) framing, in order of preference:
// 1. a real square-ish image simply fills the square;
// 2. a smart crop — the poster fills the square (cover) with the focal
//    band picked by image saliency (detail/edges, biased to the upper
//    middle where poster art and faces live) — never shrunk over a
//    blurred backdrop;
// 3. only for extreme aspect ratios, where a crop would butcher the
//    art, the ambient blurred backdrop with the whole poster contained
//    — strictly the last resort.
const squareFocusCache = new Map<string, { x: number; y: number; extreme: boolean }>();

function bestWindowPct(energy: Float32Array, win: number, priorCenter: number): number {
  const n = energy.length;
  const maxStart = Math.max(0, n - win);
  if (maxStart === 0) return 50;
  const prefix = new Float32Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = (prefix[i] ?? 0) + (energy[i] ?? 0);
  let best = 0;
  let bestScore = -1;
  for (let s = 0; s <= maxStart; s++) {
    const raw = (prefix[s + win] ?? 0) - (prefix[s] ?? 0);
    const center = (s + win / 2) / n;
    const score = raw * (1 - 0.35 * Math.abs(center - priorCenter));
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return Math.round((best / maxStart) * 100);
}

function SquarePoster({ item }: { item: Item }) {
  const url = item.posterUrl ?? "";
  const [framing, setFraming] = useState(() => squareFocusCache.get(url) ?? { x: 50, y: 22, extreme: false });
  useEffect(() => {
    if (!url) return;
    const cached = squareFocusCache.get(url);
    if (cached) {
      setFraming(cached);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (!w || !h) return;
      if (h / w > 2.2 || w / h > 1.6) {
        const f = { x: 50, y: 50, extreme: true };
        squareFocusCache.set(url, f);
        setFraming(f);
        return;
      }
      try {
        const cw = 48;
        const ch = Math.max(1, Math.round((h / w) * cw));
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const cx = canvas.getContext("2d", { willReadFrequently: true });
        if (!cx) return;
        cx.drawImage(img, 0, 0, cw, ch);
        const data = cx.getImageData(0, 0, cw, ch).data;
        const gray = new Float32Array(cw * ch);
        for (let i = 0; i < cw * ch; i++) {
          const o = i * 4;
          gray[i] = 0.299 * (data[o] ?? 0) + 0.587 * (data[o + 1] ?? 0) + 0.114 * (data[o + 2] ?? 0);
        }
        let x = 50;
        let y = 50;
        if (h > w) {
          const win = Math.min(ch, Math.round(ch * (w / h)));
          const rowE = new Float32Array(ch);
          for (let yy = 0; yy < ch; yy++) {
            let e = 0;
            for (let xx = 1; xx < cw; xx++) e += Math.abs((gray[yy * cw + xx] ?? 0) - (gray[yy * cw + xx - 1] ?? 0));
            rowE[yy] = e;
          }
          y = bestWindowPct(rowE, win, 0.38);
        } else if (w > h) {
          const win = Math.min(cw, Math.round(cw * (h / w)));
          const colE = new Float32Array(cw);
          for (let xx = 0; xx < cw; xx++) {
            let e = 0;
            for (let yy = 1; yy < ch; yy++) e += Math.abs((gray[yy * cw + xx] ?? 0) - (gray[(yy - 1) * cw + xx] ?? 0));
            colE[xx] = e;
          }
          x = bestWindowPct(colE, win, 0.5);
        }
        const f = { x, y, extreme: false };
        squareFocusCache.set(url, f);
        if (!cancelled) setFraming(f);
      } catch {
        // Analysis unavailable — cover with the default poster focus.
      }
    };
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (framing.extreme) {
    return (
      <>
        <img src={url} alt="" aria-hidden className="absolute inset-0 h-full w-full scale-125 object-cover opacity-55 blur-lg" loading="lazy" />
        <img src={url} alt={`Capa de ${item.title}`} className="absolute inset-0 h-full w-full object-contain" loading="lazy" />
      </>
    );
  }
  return (
    <img
      src={url}
      alt={`Capa de ${item.title}`}
      className="absolute inset-0 h-full w-full object-cover"
      style={{ objectPosition: `${framing.x}% ${framing.y}%` }}
      loading="lazy"
    />
  );
}

function PosterTile({
  item,
  mode,
  badgeCorner,
  onOpen,
  size = "medium",
  animeTitleLang = "en",
  lang = "pt",
}: {
  item: Item;
  mode: string;
  badgeCorner: string;
  onOpen: () => void;
  size?: string;
  animeTitleLang?: string;
  lang?: Lang;
}) {
  const fmt = formatBadge(item);
  const shown = displayTitle(item, animeTitleLang);
  // The titles-list stripe wears the poster's own colour: the one
  // saved on the item when present; otherwise it is sampled from
  // the poster once and saved for every next time.
  const [stripe, setStripe] = useState<string | null>(item.posterColor);
  useEffect(() => {
    if (mode !== "titles") return;
    if (item.posterColor) {
      setStripe(item.posterColor);
      return;
    }
    if (!item.posterUrl) return;
    let alive = true;
    void samplePosterColor(item.posterUrl).then((c) => {
      if (!c) return;
      if (alive) setStripe(c);
      if (!posterStripeSaving.has(item.id)) {
        posterStripeSaving.add(item.id);
        void api.setItemPosterColor({ id: item.id, color: c }).catch(() => undefined);
      }
    });
    return () => {
      alive = false;
    };
  }, [mode, item.id, item.posterColor, item.posterUrl]);
  if (mode === "titles") {
    const padCls = size === "small" ? "py-2 pr-2" : size === "large" ? "py-4 pr-2" : "py-3 pr-2";
    const titleCls = size === "small" ? "text-sm" : size === "large" ? "text-lg" : "text-base";
    const subCls = size === "small" ? "text-[11px]" : size === "large" ? "text-[13px]" : "text-xs";
    const ratingCls = size === "small" ? "text-xs" : size === "large" ? "text-base" : "text-sm";
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${shown}${item.year ? `, ${item.year}` : ""}`}
        className="tile-press flex w-full items-stretch gap-3 overflow-hidden rounded-xl bg-[var(--surface)] text-left shadow-sm"
      >
        <span className="w-2 shrink-0" style={{ backgroundColor: stripe ?? "var(--surface2)" }} aria-hidden />
        <span className={`min-w-0 flex-1 ${padCls}`}>
          <span className={`font-display block truncate ${titleCls} text-[var(--text)]`}>
            {shown}
          </span>
          <span className={`block ${subCls} text-[var(--dim)]`}>
            {item.year ?? ""}{item.director ? ` · ${item.director}` : ""}{fmt ? ` · ${fmt}` : ""}
          </span>
        </span>
        {badgeCorner !== "none" && (item.ageRatingBr !== null || item.ageRatingState === "unreleased" || item.ageRatingState === "notfound") && (
          <span
            aria-label={item.ageRatingBr === null ? (lang === "en" ? "Not rated" : "Sem classificação no Brasil") : undefined}
            className="my-auto mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-xs font-bold"
            style={{
              backgroundColor: ageBadgeStyle(item.ageRatingBr, lang).bg,
              color: ageBadgeStyle(item.ageRatingBr, lang).fg,
              fontSize: item.ageRatingBr === null ? (lang === "en" ? 10 : 9) : undefined,
              boxShadow: ageBadgeStyle(item.ageRatingBr, lang).ring ? `inset 0 0 0 1.5px ${ageBadgeStyle(item.ageRatingBr, lang).ring}` : undefined,
            }}
          >
            {ageBadgeStyle(item.ageRatingBr, lang).label}
          </span>
        )}
        {item.personalRating !== null && (
          <span className={`my-auto mr-3 flex shrink-0 items-center gap-1 ${ratingCls} font-semibold text-[var(--gold)]`}>
            <Star size={14} fill="currentColor" aria-hidden /> {fmtRating(item.personalRating)}
          </span>
        )}
      </button>
    );
  }
  const square = mode === "square";
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${shown}${item.year ? `, ${item.year}` : ""}`}
      className="tile-press group relative block w-full overflow-hidden rounded-xl bg-[var(--surface2)] text-left shadow-sm"
    >
      <span className={`relative block w-full ${square ? "aspect-square" : "aspect-[2/3]"}`}>
        {item.posterUrl ? (
          square ? (
            <SquarePoster item={item} />
          ) : (
            <img
              src={item.posterUrl}
              alt={`Capa de ${item.title}`}
              className="absolute inset-0 h-full w-full object-cover"
              loading="lazy"
            />
          )
        ) : (
          <span className="absolute inset-0 flex flex-col justify-between p-3" style={{ backgroundColor: titleColor(item.title) }}>
            <span className="font-display text-sm leading-snug text-white/95">{shown}</span>
            <span className="text-xs text-white/70">{item.year ?? ""}</span>
          </span>
        )}
        <AgeBadge age={item.ageRatingBr} corner={badgeCorner} lang={lang} state={item.ageRatingState} />
        {fmt && (
          <span
            className={`absolute bottom-1.5 z-10 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white backdrop-blur-sm ${badgeCorner === "bl" ? "right-1.5" : "left-1.5"}`}
          >
            {fmt}
          </span>
        )}
        {item.favorite && (
          <Heart size={16} className="absolute right-1.5 top-1.5 z-10 text-[var(--gold)] drop-shadow" fill="currentColor" aria-label="Favorito" />
        )}
      </span>
      <span className="block px-2 py-1.5">
        <span
          className="block truncate text-[13px] font-medium leading-tight text-[var(--text)]"
        >
          {shown}
        </span>
        <span className="flex items-center justify-between text-xs text-[var(--dim)]">
          <span>{item.year ?? ""}</span>
          {item.personalRating !== null && (
            <span className="flex items-center gap-0.5 font-semibold text-[var(--gold)]">
              <Star size={11} fill="currentColor" aria-hidden /> {fmtRating(item.personalRating)}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

// ---------------- Filters ----------------

interface FilterState {
  query: string;
  status: StatusFilter;
  genre: string | null;
  facets: Record<string, string | null>;
}

const EMPTY_FILTER: FilterState = { query: "", status: "all", genre: null, facets: {} };

// Facet dimensions per tab. A dimension (and each of its options) only
// appears when at least one title already in the catalog carries that
// value — filters are released by what is actually in the collection.
interface FacetDim {
  id: string;
  label: string;
  options: Array<[string, string]>;
  values: (item: Item) => string[];
}

function facetDims(kind: Kind, items: Item[]): FacetDim[] {
  const one = (v: string | null): string[] => (v ? [v] : []);
  const build = (
    id: string,
    label: string,
    all: Array<[string, string]>,
    values: (item: Item) => string[],
  ): FacetDim | null => {
    const present = new Set(items.flatMap(values));
    const options = all.filter(([v]) => present.has(v));
    return options.length > 0 ? { id, label, options, values } : null;
  };
  const animOpts = ANIM_TYPES.map((a) => [a, a] as [string, string]);
  const dims: Array<FacetDim | null> = [];
  if (kind === "film") {
    dims.push(
      build("format", "Formato", [["Documentário", "Documentário"] as [string, string]], (i) =>
        i.genres.includes("Documentary") ? ["Documentário"] : [],
      ),
    );
    dims.push(build("anim", "Animação", animOpts, (i) => one(i.animType)));
  } else if (kind === "series") {
    dims.push(build("format", "Formato", SERIES_FORMATS.map((f) => [f, f] as [string, string]), (i) => one(i.seriesFormat)));
    dims.push(build("sstatus", "Status da série", SERIES_STATUSES, (i) => one(i.seriesStatus)));
    dims.push(build("anim", "Animação", animOpts, (i) => one(i.animType)));
  } else {
    dims.push(build("origin", "Origem", ANIME_ORIGINS, (i) => one(i.animeOrigin)));
    dims.push(build("demo", "Público", ANIME_DEMOGRAPHICS.map((d) => [d, d] as [string, string]), (i) => one(i.animeDemographic)));
    dims.push(build("themes", "Temas", ANIME_THEMES.map((th) => [th, th] as [string, string]), (i) => i.animeThemes));
    dims.push(build("atype", "Tipo", ANIME_TYPES, (i) => one(i.animeType)));
    dims.push(build("astatus", "Status", SERIES_STATUSES, (i) => one(i.seriesStatus)));
  }
  return dims.filter((d): d is FacetDim => d !== null);
}

// Novelas/Doramas filter values: type + country of origin — Mexican
// and Brazilian novelas, Korean doramas (K-dramas), J-dramas, C-dramas…
const DRAMA_TYPE_LABELS: Record<string, string> = {
  "novela:MX": "Novelas mexicanas",
  "novela:BR": "Novelas brasileiras",
  "novela:TR": "Novelas turcas",
  "novela:CO": "Novelas colombianas",
  "novela:VE": "Novelas venezuelanas",
  "novela:AR": "Novelas argentinas",
  "novela:CL": "Novelas chilenas",
  "novela:ES": "Novelas espanholas",
  "novela:PT": "Novelas portuguesas",
  "novela:other": "Novelas — outros países",
  "dorama:KR": "Doramas coreanos · K-dramas",
  "dorama:JP": "J-dramas · Japão",
  "dorama:CN": "C-dramas · China",
  "dorama:TW": "Doramas · Taiwan",
  "dorama:TH": "Doramas tailandeses",
  "dorama:HK": "Doramas · Hong Kong",
  "dorama:other": "Doramas — outros países",
};

function dramaTypeValue(item: Item): string[] {
  if (!item.dramaKind) return [];
  const c = item.countries[0] ?? "";
  const key = `${item.dramaKind}:${c}`;
  return [key in DRAMA_TYPE_LABELS ? key : `${item.dramaKind}:other`];
}

// Each optional strand tab carries its OWN filters, fitted to what
// the category actually holds (which mixes complete works and
// episodic ones — a documentary film filters as a film, a docuseries
// as a series with seasons).
function strandDims(strand: Strand, items: Item[]): FacetDim[] {
  const one = (v: string | null): string[] => (v ? [v] : []);
  const build = (
    id: string,
    label: string,
    all: Array<[string, string]>,
    values: (item: Item) => string[],
  ): FacetDim | null => {
    const present = new Set(items.flatMap(values));
    const options = all.filter(([v]) => present.has(v));
    return options.length > 0 ? { id, label, options, values } : null;
  };
  const dims: Array<FacetDim | null> = [];
  if (strand === "novela") {
    dims.push(
      build(
        "dramaType",
        "Tipo",
        Object.entries(DRAMA_TYPE_LABELS).map(([v, l]) => [v, l] as [string, string]),
        dramaTypeValue,
      ),
    );
    dims.push(build("sstatus", "Status da série", SERIES_STATUSES, (i) => one(i.seriesStatus)));
  } else if (strand === "docs") {
    dims.push(
      build(
        "docFormat",
        "Formato",
        [
          ["film-doc", "Filme documentário"],
          ["docuseries", "Docussérie"],
        ] as Array<[string, string]>,
        (i) => [i.kind === "film" ? "film-doc" : "docuseries"],
      ),
    );
    dims.push(build("sstatus", "Status da série", SERIES_STATUSES, (i) => one(i.seriesStatus)));
  } else if (strand === "reality") {
    dims.push(build("sstatus", "Status da série", SERIES_STATUSES, (i) => one(i.seriesStatus)));
    dims.push(build("anim", "Animação", ANIM_TYPES.map((a) => [a, a] as [string, string]), (i) => one(i.animType)));
  } else if (strand === "standup") {
    dims.push(
      build(
        "suFormat",
        "Formato",
        [
          ["special", "Especial (filme)"],
          ["series", "Série"],
        ] as Array<[string, string]>,
        (i) => [i.kind === "film" ? "special" : "series"],
      ),
    );
  } else if (strand === "kids") {
    dims.push(
      build(
        "kidsKind",
        "Tipo",
        [
          ["film", "Filme"],
          ["series", "Série"],
          ["anime", "Anime"],
        ] as Array<[string, string]>,
        (i) => [i.kind],
      ),
    );
    dims.push(build("anim", "Animação", ANIM_TYPES.map((a) => [a, a] as [string, string]), (i) => one(i.animType)));
  } else if (strand === "shorts") {
    dims.push(build("anim", "Animação", ANIM_TYPES.map((a) => [a, a] as [string, string]), (i) => one(i.animType)));
  } else if (strand === "anim") {
    dims.push(
      build(
        "animKind",
        "Tipo",
        [
          ["film", "Filme"],
          ["series", "Série"],
          ["anime", "Anime"],
        ] as Array<[string, string]>,
        (i) => [i.kind],
      ),
    );
    dims.push(build("tech", "Técnica", ANIM_TYPES.map((a) => [a, a] as [string, string]), (i) => one(i.animType)));
  }
  return dims.filter((d): d is FacetDim => d !== null);
}

function CatalogView({
  kind,
  strand,
  items,
  settings,
  lang,
  offline = false,
  onOpen,
}: {
  kind: Kind;
  strand?: Strand;
  items: Item[];
  settings: State["settings"];
  lang: Lang;
  offline?: boolean;
  onOpen: (item: Item) => void;
}) {
  const t = STR[lang];
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<FilterState>(EMPTY_FILTER);
  const [showFilters, setShowFilters] = useState(false);
  const [showView, setShowView] = useState(false);
  const settingsMut = useMutation({
    mutationFn: async (args: Parameters<typeof api.updateSettings>[0]) => await api.updateSettings(args),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lumiere-state"] }),
  });
  // In strand mode this view shows only that strand's titles (which
  // may mix films and series, e.g. Documentários). In kind mode it
  // shows the kind's titles EXCEPT those whose strand tab is on —
  // those live only in their strand tab while it is on.
  const mine = useMemo(() => {
    if (strand === "anim") {
      // Animation gathers every animated work in one place. Anime
      // titles join it only while the Anime tab itself is off —
      // with the Anime tab on, they stay home in Animes.
      const animeTabOn = settings.interests.includes("anime");
      return items.filter((i) => (i.kind === "anime" ? !animeTabOn : strandOf(i) === "anim"));
    }
    if (strand) return items.filter((i) => strandOf(i) === strand);
    const active = settings.interests.filter((x): x is Strand => isStrand(x));
    return items.filter((i) => {
      if (i.kind !== kind) return false;
      const s = strandOf(i);
      return s === null || !active.includes(s);
    });
  }, [items, kind, strand, settings.interests]);
  const genres = useMemo(
    () => [...new Set(mine.flatMap((i) => i.genres))].sort(),
    [mine],
  );
  const dims = useMemo(() => (strand ? strandDims(strand, mine) : facetDims(kind, mine)), [kind, mine, strand]);
  // Country is its own separate section in the filter panel (never
  // mixed with the other facets), and — like every filter here — it
  // only lists countries actually present in this tab's catalog.
  const countryOptions = useMemo(() => {
    const present = [...new Set(mine.flatMap((i) => i.countries))];
    return present
      .map((c) => [c, countryLabel(c)] as [string, string])
      .sort((a, b) => (COUNTRY_PT[a[0]] ?? a[0]).localeCompare(COUNTRY_PT[b[0]] ?? b[0]));
  }, [mine]);
  const countrySel = filter.facets["country"] ?? null;
  const filtered = useMemo(() => {
    let out = mine;
    const q = filter.query.trim().toLowerCase();
    if (q) {
      out = out.filter(
        (i) =>
          i.title.toLowerCase().includes(q) ||
          (i.originalTitle ?? "").toLowerCase().includes(q) ||
          (i.titleEn ?? "").toLowerCase().includes(q) ||
          (i.titleJp ?? "").toLowerCase().includes(q) ||
          displayTitle(i, settings.animeTitleLang).toLowerCase().includes(q) ||
          (i.director ?? "").toLowerCase().includes(q),
      );
    }
    if (filter.status === "favorites") out = out.filter((i) => i.favorite);
    else if (filter.status !== "all") out = out.filter((i) => i.status === filter.status);
    if (filter.genre) out = out.filter((i) => i.genres.includes(filter.genre ?? ""));
    for (const dim of dims) {
      const v = filter.facets[dim.id];
      if (v) out = out.filter((i) => dim.values(i).includes(v));
    }
    if (countrySel) out = out.filter((i) => i.countries.includes(countrySel));
    const sorted = [...out];
    if (settings.sortBy === "year") sorted.sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    else if (settings.sortBy === "title") sorted.sort((a, b) => a.title.localeCompare(b.title));
    else if (settings.sortBy === "rating") sorted.sort((a, b) => (b.personalRating ?? -1) - (a.personalRating ?? -1));
    else sorted.sort((a, b) => b.id - a.id);
    return sorted;
  }, [mine, filter, dims, settings.sortBy, settings.animeTitleLang]);

  const anyFacet = filter.genre !== null || Object.values(filter.facets).some((v) => v !== null && v !== undefined);
  const chipCls = (active: boolean) =>
    `rounded-full px-2.5 py-1 text-xs ${active ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`;
  const toolCls = (active: boolean) =>
    `flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs ${active ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`;
  const sortOptions: Array<[string, string]> = [
    ["added", "Adicionados"],
    ["year", "Ano"],
    ["title", "A–Z"],
    ["rating", "Minha nota"],
  ];

  const statusChips: Array<[StatusFilter, string]> = [
    ["all", t.all],
    ["soon", t.soon],
    ["watched", t.watched],
    ["someday", t.someday],
    ["favorites", t.favorites],
  ];
  const cols =
    settings.displayMode === "titles"
      ? ""
      : settings.displaySize === "small"
        ? "grid-cols-4 sm:grid-cols-6 lg:grid-cols-8"
        : settings.displaySize === "large"
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
          : "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6";

  return (
    <section aria-label={kind === "film" ? t.films : kind === "series" ? t.series : t.anime}>
      <div className="flex items-center gap-2">
        <label className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input
            aria-label={t.search}
            value={filter.query}
            onChange={(e) => setFilter({ ...filter, query: e.target.value })}
            placeholder={t.search}
            className="w-full rounded-full bg-[var(--surface)] py-2 pl-9 pr-3 text-sm text-[var(--text)] outline-none"
          />
        </label>
        <button
          type="button"
          aria-label="Ordenar e exibição"
          aria-expanded={showView}
          onClick={() => setShowView(!showView)}
          className={`shrink-0 rounded-full p-2.5 ${showView ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] text-[var(--text)]"}`}
        >
          <SlidersHorizontal size={16} aria-hidden />
        </button>
        <button
          type="button"
          aria-label={t.filters}
          aria-expanded={showFilters}
          onClick={() => setShowFilters(!showFilters)}
          className={`flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium ${showFilters || anyFacet ? "bg-[var(--accent)] text-[var(--on-accent)]" : "bg-[var(--surface)] text-[var(--text)]"}`}
        >
          <ChevronDown size={15} aria-hidden /> {t.filters}
        </button>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Listas">
        {statusChips.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={filter.status === value}
            onClick={() => setFilter({ ...filter, status: value })}
            className={`rounded-full px-3 py-1.5 text-[13px] font-medium ${filter.status === value ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--dim)]"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {showView && (
      <div className="mt-3 space-y-2.5 rounded-2xl bg-[var(--surface)] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 w-16 shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{t.sort}</span>
          {sortOptions.map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={settings.sortBy === value}
              onClick={() => settingsMut.mutate({ sortBy: value as "added" | "year" | "title" | "rating" })}
              className={toolCls(settings.sortBy === value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 w-16 shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Exibição</span>
          <button
            type="button"
            aria-pressed={settings.displayMode === "poster"}
            aria-label="Exibir como pôsteres de cinema"
            onClick={() => settingsMut.mutate({ displayMode: "poster" })}
            className={toolCls(settings.displayMode === "poster")}
          >
            <RectangleVertical size={13} aria-hidden /> Pôster
          </button>
          <button
            type="button"
            aria-pressed={settings.displayMode === "square"}
            aria-label="Exibir como grade quadrada"
            onClick={() => settingsMut.mutate({ displayMode: "square" })}
            className={toolCls(settings.displayMode === "square")}
          >
            <LayoutGrid size={13} aria-hidden /> Grade
          </button>
          <button
            type="button"
            aria-pressed={settings.displayMode === "titles"}
            aria-label="Exibir só os títulos"
            onClick={() => settingsMut.mutate({ displayMode: "titles" })}
            className={toolCls(settings.displayMode === "titles")}
          >
            <List size={13} aria-hidden /> Títulos
          </button>
          <span className="mx-1 hidden h-5 w-px bg-[var(--border)] sm:block" aria-hidden />
          <span className="text-xs text-[var(--dim)]">Tamanho</span>
          {(
            [
              ["small", "P", "Tamanho pequeno"],
              ["medium", "M", "Tamanho médio"],
              ["large", "G", "Tamanho grande"],
            ] as const
          ).map(([value, label, aria]) => (
            <button
              key={value}
              type="button"
              aria-pressed={settings.displaySize === value}
              aria-label={aria}
              onClick={() => settingsMut.mutate({ displaySize: value })}
              className={`${toolCls(settings.displaySize === value)} min-w-8 justify-center font-semibold`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      )}

      {showFilters && (
        <div className="mt-3 space-y-3 rounded-2xl bg-[var(--surface)] p-3">
          {genres.length === 0 && dims.length === 0 && countryOptions.length === 0 && (
            <p className="text-xs leading-relaxed text-[var(--dim)]">
              Os filtros aparecem aqui conforme o seu catálogo: cada gênero e categoria só é liberado quando algum título dele entra na coleção.
            </p>
          )}
          {genres.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Gênero</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={filter.genre === null}
                  onClick={() => setFilter({ ...filter, genre: null })}
                  className={chipCls(filter.genre === null)}
                >
                  Todos
                </button>
                {genres.map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={filter.genre === g}
                    onClick={() => setFilter({ ...filter, genre: filter.genre === g ? null : g })}
                    className={chipCls(filter.genre === g)}
                  >
                    {GENRES_PT[g] ?? g}
                  </button>
                ))}
              </div>
            </div>
          )}
          {dims.map((dim) => {
            const active = filter.facets[dim.id] ?? null;
            return (
              <div key={dim.id}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{dim.label}</p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    aria-pressed={active === null}
                    onClick={() => setFilter({ ...filter, facets: { ...filter.facets, [dim.id]: null } })}
                    className={chipCls(active === null)}
                  >
                    Todos
                  </button>
                  {dim.options.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={active === value}
                      onClick={() =>
                        setFilter({ ...filter, facets: { ...filter.facets, [dim.id]: active === value ? null : value } })
                      }
                      className={chipCls(active === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {countryOptions.length > 0 && (
            <div className="border-t border-[var(--border)] pt-3">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">País de origem</p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={countrySel === null}
                  onClick={() => setFilter({ ...filter, facets: { ...filter.facets, country: null } })}
                  className={chipCls(countrySel === null)}
                >
                  Todos
                </button>
                {countryOptions.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={countrySel === value}
                    onClick={() =>
                      setFilter({ ...filter, facets: { ...filter.facets, country: countrySel === value ? null : value } })
                    }
                    className={chipCls(countrySel === value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="font-display text-lg text-[var(--text)]">{t.empty}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">{t.emptyHint}</p>
        </div>
      ) : offline || settings.displayMode === "titles" ? (
        <div className="mt-4 space-y-2">
          {offline && <p className="text-xs text-[var(--dim)]">Modo offline — lista simples com o que já está salvo neste aparelho.</p>}
          {filtered.map((item) => (
            <PosterTile key={item.id} item={item} mode="titles" size={settings.displaySize} badgeCorner={settings.badgeCorner} animeTitleLang={settings.animeTitleLang} lang={lang} onOpen={() => onOpen(item)} />
          ))}
        </div>
      ) : (
        <div className={`mt-4 grid gap-x-3 gap-y-4 ${cols}`}>
          {filtered.map((item) => (
            <PosterTile key={item.id} item={item} mode={settings.displayMode} badgeCorner={settings.badgeCorner} animeTitleLang={settings.animeTitleLang} lang={lang} onOpen={() => onOpen(item)} />
          ))}
        </div>
      )}
    </section>
  );
}

// ---------------- Add sheet ----------------

// The name a suggestion shows by default: the attested localized
// title for films/series (the server only fills titleLocal when a
// real source — Wikidata — attests that name in the user's
// language; never an invented translation), otherwise the original.
// Anime always shows its original name, per its own title system.
function suggestionLocalTitle(s: Suggestion): string | null {
  if (s.kind === "anime") return null;
  return s.titleLocal && s.titleLocal.toLowerCase() !== s.title.toLowerCase() ? s.titleLocal : null;
}

function SuggestionRow({
  s,
  busy,
  inCatalog,
  onAdd,
  onPreview,
}: {
  s: Suggestion;
  busy: boolean;
  inCatalog: boolean;
  onAdd: () => void;
  onPreview: () => void;
}) {
  const [showOriginal, setShowOriginal] = useState(false);
  const local = suggestionLocalTitle(s);
  const shownTitle = local && !showOriginal ? local : s.title;
  const kindLabel = s.kind === "film" ? "Filme" : s.kind === "series" ? "Série" : "Anime";
  return (
    <li className="tile-press flex items-center gap-3 rounded-2xl border border-[var(--border)]/60 bg-[var(--surface)] p-2.5">
      <button
        type="button"
        onClick={onPreview}
        aria-label={`Ver detalhes de ${shownTitle}`}
        className="shrink-0 overflow-hidden rounded-lg shadow"
      >
        {s.posterUrl ? (
          <img src={s.posterUrl} alt="" className="h-[4.5rem] w-12 object-cover" />
        ) : (
          <span className="flex h-[4.5rem] w-12 items-center justify-center text-white" style={{ backgroundColor: titleColor(s.title) }}>
            <Film size={16} aria-hidden />
          </span>
        )}
      </button>
      <span className="min-w-0 flex-1">
        {local ? (
          <button
            type="button"
            onClick={() => setShowOriginal((v) => !v)}
            aria-label={showOriginal ? `Ver o nome no seu idioma de ${local}` : `Ver o título original de ${local}`}
            title={showOriginal ? "Nome no seu idioma" : "Ver o título original"}
            className="block max-w-full truncate text-left text-[15px] font-semibold leading-snug text-[var(--text)]"
          >
            {shownTitle}
          </button>
        ) : (
          <span className="block truncate text-[15px] font-semibold leading-snug text-[var(--text)]">{shownTitle}</span>
        )}
        <button
          type="button"
          onClick={onPreview}
          aria-label={`Ver detalhes de ${shownTitle}`}
          className="mt-0.5 block text-left text-xs text-[var(--dim)]"
        >
          {s.year ?? ""} · {kindLabel}
          {local ? <span className="text-[var(--gold)]"> · {showOriginal ? "original" : "toque no nome p/ o original"}</span> : ""}
          <span className="text-[var(--gold)]"> · ver detalhes</span>
        </button>
      </span>
      {inCatalog ? (
        <button
          type="button"
          onClick={onPreview}
          aria-label={`${shownTitle} já está no seu catálogo — ver`}
          className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]"
        >
          <Check size={14} aria-hidden /> No catálogo
        </button>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={onAdd}
          aria-label={`Adicionar ${shownTitle}`}
          className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50"
        >
          <Plus size={14} aria-hidden /> Adicionar
        </button>
      )}
    </li>
  );
}

interface BulkLine {
  raw: string;
  title: string;
  year: number | null;
  kind: Kind;
  state: "idle" | "searching" | "found" | "notfound" | "added" | "ask";
  suggestion: Suggestion | null;
  include: boolean;
  // Concept lines ("saga Alien", "filmografia de…") expand into a
  // GROUP of titles: `group` names the group a found line belongs
  // to. An "ask" line carries BOTH readings (the group in askGroup,
  // the literal work in suggestion) until Daniel picks one —
  // nothing is auto-marked while there is doubt.
  group?: string;
  concept?: BulkConcept;
  askGroup?: Suggestion[];
}

type BulkConcept = { type: "saga" | "trilogy" | "filmography"; subject: string; label: string };

// Background work: bulk detection/import and live searches report
// their progress to the app root, which keeps a slim bar at the top
// while the person uses the rest of the app. The bulk snapshot is
// also persisted server-side (saveJob), so closing the app never
// loses the job: on the next open it is offered back for review or
// resumption exactly where it stopped.
type BulkPhase = "detecting" | "detected" | "adding" | "added";
interface BulkSnapshot {
  jobId: string;
  kind: Kind;
  phase: BulkPhase;
  lines: BulkLine[];
}
interface SearchActivity {
  query: string;
  kind: Kind;
  status: "searching" | "done";
  count: number;
}

function parseBulkLine(raw: string): { title: string; year: number | null } {
  const m = raw.match(/^(.*?)[,\s]*\(?((?:18|19|20)\d{2})\)?\s*$/);
  if (m && m[1]) return { title: m[1].replace(/,+$/, "").trim(), year: Number(m[2]) };
  return { title: raw.trim(), year: null };
}

function normForMatch(t: string): string {
  return t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Grouping phrases in pasted text are CONCEPTS, not titles — in
// Portuguese and English alike: "saga Jurassic Park", "universo
// Marvel", "coletânea Alien", "série de filmes Alien", "the Alien
// franchise", "trilogia Matrix", "filmografia de David Fincher".
// The line is never searched literally (there is no film called
// "Alien Saga"); it expands into the whole set, grouped for
// confirmation. Returns null for plain title lines.
function parseConceptLine(raw: string): BulkConcept | null {
  const t = raw.trim().replace(/[.:]+$/, "");
  const clean = (s: string) => s.replace(/^(?:de|do|da|del|the|of)\s+/i, "").trim();
  let m: RegExpMatchArray | null = null;
  m =
    t.match(/^filmografia\s+(.+)$/i) ??
    t.match(/^filmography\s+(?:of\s+)?(.+)$/i) ??
    t.match(/^obras\s+(?:de|do|da)\s+(.+)$/i);
  if (m?.[1]) {
    const subject = clean(m[1]);
    if (subject.length >= 2) return { type: "filmography", subject, label: `Filmografia · ${subject}` };
  }
  m = t.match(/^(?:trilogia|trilogy|tetralogia|quadrilogia)\s+(.+)$/i);
  if (m?.[1]) {
    const subject = clean(m[1]);
    if (subject.length >= 2) return { type: "trilogy", subject, label: `Trilogia · ${subject}` };
  }
  m =
    t.match(/^(saga|franquia|universo|coletânea|coletanea|coleção|colecao|antologia|anthology|collection|franchise|universe)\s+(?:completa\s+)?(.+)$/i) ??
    t.match(/^s[ée]rie\s+de\s+filmes\s+(.+)$/i) ??
    t.match(/^(?:the\s+)?(.+?)\s+(?:film\s+series|movie\s+series|franchise|universe|saga|collection|anthology)$/i);
  if (m?.[1]) {
    const subject = clean(m.length > 2 && m[2] ? m[2] : m[1]);
    const word = (m.length > 2 && m[2] ? m[1] : "").toLowerCase();
    if (subject.length >= 2 && subject.toLowerCase() !== "the") {
      const labelWord = word.startsWith("universo") ? "Universo" : word.startsWith("colet") || word.startsWith("coleç") || word === "collection" ? "Coletânea" : "Saga";
      return { type: "saga", subject, label: `${labelWord} · ${subject}` };
    }
  }
  return null;
}

function workToSuggestion(w: PersonWorkRow): Suggestion {
  return {
    sourceKey: w.imdbId ? `imdb:${w.imdbId}` : `maze:${w.tvmazeId ?? 0}`,
    kind: w.kind,
    title: w.title,
    titleLocal: w.titleLocal,
    year: w.year,
    posterUrl: w.posterUrl,
    imdbId: w.imdbId,
    tvmazeId: w.tvmazeId,
    via: "person",
  };
}

// A prévia de um título que ainda NÃO está no catálogo — UMA tela
// só, aberta de dois lugares: da pesquisa (antes de adicionar) e
// das sugestões fora da lista no detalhe de um título. Pedido do
// Daniel: sugestão clicada se comporta como pesquisa — tocar nela
// abre a aba do título sugerido, com capa, sinopse oficial PT/EN,
// notas de todos os sistemas, nomes tocáveis e o botão de
// adicionar à lista; se o título já estiver no catálogo, o botão
// abre a página dele. E os nomes de direção, roteiro e elenco
// também são tocáveis aqui: abrem a BIO da pessoa direto
// (buscada por nome nos bancos de dados — vale para qualquer
// pessoa, esteja ou não na lista), com as outras obras dela
// atrás e os trabalhos de destaque da bio abrindo a prévia da
// obra tocada. Antes, a prévia das sugestões externas era uma
// cópia reduzida desta tela — sem o toque no título para ver o
// nome original, sem alternar a sinopse, com os nomes em texto
// puro e sem a folha de notas.
function SuggestionPreview({
  suggestion,
  lang,
  items,
  headerLabel,
  backLabel,
  zIndex,
  onClose,
  onOpenItem,
  onAdded,
  onPosterFilled,
}: {
  suggestion: Suggestion;
  lang: Lang;
  items: Item[];
  headerLabel: string;
  backLabel: string;
  zIndex?: number;
  onClose: () => void;
  onOpenItem: (item: Item) => void;
  onAdded: (item: Item) => void;
  onPosterFilled?: (sourceKey: string, posterUrl: string) => void;
}) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState<Suggestion>(suggestion);
  const [showOriginal, setShowOriginal] = useState(false);
  const [synLang, setSynLang] = useState<"pt" | "en">("pt");
  const [scoresOpen, setScoresOpen] = useState(false);
  const [personSheet, setPersonSheet] = useState<{ name: string; role: PersonRole } | null>(null);
  const [filledPoster, setFilledPoster] = useState<string | null>(null);

  const openSuggestion = (s: Suggestion) => {
    setShowOriginal(false);
    setSynLang("pt");
    setScoresOpen(false);
    setPersonSheet(null);
    setFilledPoster(null);
    setCurrent(s);
  };

  // Prioridade no toque: um título aberto sem capa busca a SUA
  // capa sozinha, na hora — à frente de qualquer lote em segundo
  // plano que ainda esteja preenchendo as outras linhas.
  useEffect(() => {
    if (current.posterUrl) return;
    let alive = true;
    void (async () => {
      try {
        const r = await api.fetchSuggestionPosters({
          items: [{ sourceKey: current.sourceKey, kind: current.kind, imdbId: current.imdbId, tvmazeId: current.tvmazeId }],
        });
        const url = r.posters[0]?.posterUrl;
        if (!url || !alive) return;
        setFilledPoster(url);
        onPosterFilled?.(current.sourceKey, url);
      } catch {
        // o detalhe da prévia carrega a própria capa no servidor
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.sourceKey]);

  // O detalhe completo de uma sugestão (sinopse, elenco, notas…)
  // antes de qualquer decisão — buscado sob demanda e guardado em
  // cache por sugestão enquanto a prévia está aberta.
  const detailQ = useQuery({
    queryKey: ["suggestion-detail", current.sourceKey, lang],
    queryFn: async () =>
      await api.getSuggestionDetail({ kind: current.kind, imdbId: current.imdbId, tvmazeId: current.tvmazeId, lang }),
  });
  const addMut = useMutation({
    mutationFn: async (s: Suggestion) =>
      await api.addFromSearch({
        kind: s.kind,
        imdbId: s.imdbId,
        tvmazeId: s.tvmazeId,
        displayTitle: s.kind !== "anime" && s.titleLocal && s.titleLocal.toLowerCase() !== s.title.toLowerCase() ? s.titleLocal : null,
        dramaKind: s.dramaKind ?? null,
      }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
      onAdded(r.item);
    },
    onError: () => {
      // a falha aparece numa linha sob o botão de adicionar
    },
  });
  const existing =
    items.find(
      (i) =>
        (current.imdbId !== null && i.imdbId === current.imdbId) ||
        (current.tvmazeId !== null && i.tvmazeId === current.tvmazeId),
    ) ?? null;

  const d = detailQ.data;
  // The name swap works off the DETAIL's own localized name once
  // it loads (resolved server-side from the IMDb ID), falling back
  // to the suggestion's — the list alone could not attest one for
  // every title, which made the tap look dead.
  const originalTitle = d?.title ?? current.title;
  const localRaw = d?.titleLocal ?? suggestionLocalTitle(current);
  const local = localRaw && localRaw.toLowerCase() !== originalTitle.toLowerCase() ? localRaw : null;
  const shownTitle = local && !showOriginal ? local : originalTitle;
  const synopsis = d ? (synLang === "pt" ? (d.synopsisPt ?? d.synopsisEn) : (d.synopsisEn ?? d.synopsisPt)) : null;
  const posterSrc = d?.posterUrl ?? current.posterUrl ?? filledPoster;

  return (
    <>
      {personSheet && (
        <PersonWorksSheet
          name={personSheet.name}
          role={personSheet.role}
          lang={lang}
          current={{
            title: d?.title ?? current.title,
            year: d?.year ?? current.year,
            genres: d?.genres ?? [],
            imdbId: current.imdbId,
          }}
          onClose={() => setPersonSheet(null)}
          onOpenWork={(w) => openSuggestion(workToSuggestion(w))}
          zIndex={(zIndex ?? 50) + 10}
          startWithBio
        />
      )}

      {scoresOpen && d && (
        <ScoresSheet scores={d.scores} order={SCORE_ORDER[current.kind]} onClose={() => setScoresOpen(false)} />
      )}

      <div
        className={`fixed inset-0 overflow-y-auto bg-[var(--bg)] ${zIndex === undefined ? "z-50" : ""}`}
        style={zIndex !== undefined ? { zIndex } : undefined}
        role="dialog"
        aria-label={`Detalhes de ${current.title}`}
      >
        <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-safe">
          <div className="flex items-center justify-between py-3">
            <button
              type="button"
              onClick={onClose}
              aria-label={backLabel}
              className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]"
            >
              ← {lang === "en" ? "Back" : "Voltar"}
            </button>
            <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">{headerLabel}</span>
          </div>

          <div className="flex gap-4">
            {posterSrc ? (
              <img src={posterSrc} alt={`Capa de ${shownTitle}`} className="w-32 shrink-0 self-start rounded-2xl object-cover shadow-2xl sm:w-40" />
            ) : (
              <span className="flex aspect-[2/3] w-32 shrink-0 items-center justify-center self-start rounded-2xl p-3 text-center font-display text-base text-white sm:w-40" style={{ backgroundColor: titleColor(current.title) }}>
                {shownTitle}
              </span>
            )}
            <div className="min-w-0 flex-1 pt-1">
              {local ? (
                <button
                  type="button"
                  onClick={() => setShowOriginal((v) => !v)}
                  aria-label={showOriginal ? "Ver o nome no seu idioma" : "Ver o título original"}
                  title={showOriginal ? "Nome no seu idioma" : "Ver o título original"}
                  className="text-left"
                >
                  <span className="font-display block text-[26px] leading-tight text-[var(--text)]">{shownTitle}</span>
                  <span className="mt-0.5 block text-xs text-[var(--gold)]">{showOriginal ? "título original — toque para voltar" : "toque para ver o título original"}</span>
                </button>
              ) : (
                <h2 className="font-display text-[26px] leading-tight text-[var(--text)]">{shownTitle}</h2>
              )}
              <p className="mt-1.5 text-sm text-[var(--dim)]">
                {current.year ?? d?.year ?? ""}
                {d?.endYear ? ` – ${d.endYear}` : ""}
                {d?.runtimeMin ? ` · ${d.runtimeMin} min` : ""}
                {" · "}
                {current.kind === "film" ? (lang === "en" ? "Movie" : "Filme") : current.kind === "series" ? (lang === "en" ? "TV Show" : "Série") : "Anime"}
              </p>
              {d && d.genres.length > 0 && (
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">{d.genres.map((g) => GENRES_PT[g] ?? g).join(" · ")}</p>
              )}
              {d && d.scores.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {d.scores.map((sc) => (
                    <span key={sc.source} className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text)]">
                      <span className="text-[var(--dim)]">{sc.source}</span>{" "}
                      <strong className="text-[var(--gold)]">{sc.display}</strong>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => setScoresOpen(true)}
                    aria-label="Ver as notas em todos os sistemas de avaliação"
                    className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--dim)]"
                  >
                    geral <strong className="text-[var(--gold)]">{aggregateOf(d.scores)}</strong>/100 · ver todas
                  </button>
                </div>
              )}
            </div>
          </div>

          {detailQ.isPending && (
            <p className="mt-6 text-sm text-[var(--dim)]" role="status">
              {lang === "en" ? "Fetching synopsis and details…" : "Buscando sinopse e detalhes…"}
            </p>
          )}
          {detailQ.isError && (
            <p className="mt-6 text-sm text-[var(--dim)]">
              {lang === "en"
                ? "I couldn't load the details right now — you can still add it by name and year."
                : "Não consegui carregar os detalhes agora — você ainda pode adicionar pelo nome e pelo ano."}
            </p>
          )}
          {d && (
            <div className="mt-6 space-y-4">
              {synopsis && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
                      {lang === "en" ? "Synopsis" : "Sinopse"}
                    </h3>
                    {d.synopsisPt && d.synopsisEn && d.synopsisPt !== d.synopsisEn && (
                      <div className="flex gap-1" role="group" aria-label="Idioma da sinopse">
                        {(["pt", "en"] as const).map((l) => (
                          <button
                            key={l}
                            type="button"
                            aria-pressed={synLang === l}
                            onClick={() => setSynLang(l)}
                            className={`rounded-full px-2.5 py-1 text-xs font-medium ${synLang === l ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface)] text-[var(--dim)]"}`}
                          >
                            {l === "pt" ? "PT" : "EN"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <p className="text-[15px] leading-relaxed text-[var(--text)]">{synopsis}</p>
                </div>
              )}
              {d.director && (
                <p className="text-sm text-[var(--text)]">
                  <span className="text-[var(--dim)]">{lang === "en" ? "Direction " : "Direção "}</span>
                  {splitPeople(d.director).map((personName, i) => (
                    <span key={personName}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => setPersonSheet({ name: personName, role: "director" })}
                        aria-label={`Ver a bio de ${personName}`}
                        className="person-link rounded font-medium underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {personName}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              {d.writers.length > 0 && (
                <p className="text-sm text-[var(--text)]">
                  <span className="text-[var(--dim)]">{lang === "en" ? "Writing " : "Roteiro "}</span>
                  {d.writers.map((personName, i) => (
                    <span key={personName}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => setPersonSheet({ name: personName, role: "writer" })}
                        aria-label={`Ver a bio de ${personName}`}
                        className="person-link rounded font-medium underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {personName}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              {d.castNames.length > 0 && (
                <p className="text-sm text-[var(--text)]">
                  <span className="text-[var(--dim)]">{lang === "en" ? "Cast " : "Elenco "}</span>
                  {d.castNames.map((personName, i) => (
                    <span key={personName}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => setPersonSheet({ name: personName, role: "actor" })}
                        aria-label={`Ver a bio de ${personName}`}
                        className="person-link rounded font-medium underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {personName}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              <p className="text-xs text-[var(--dim)]">
                {lang === "en"
                  ? "Tap a name to see that person's bio — and their other works, ones like this first."
                  : "Toque num nome para ver a bio da pessoa — e as outras obras dela, parecidas com esta primeiro."}
              </p>
            </div>
          )}

          <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 pb-safe backdrop-blur">
            <div className="mx-auto max-w-2xl">
              {existing ? (
                <button
                  type="button"
                  onClick={() => onOpenItem(existing)}
                  className="w-full rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205] shadow"
                >
                  {lang === "en" ? "Already in your catalog — open" : "Já está no seu catálogo — abrir"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={addMut.isPending}
                  onClick={() => addMut.mutate(current)}
                  className="w-full rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205] shadow disabled:opacity-50"
                >
                  {addMut.isPending
                    ? lang === "en"
                      ? "Adding…"
                      : "Adicionando…"
                    : lang === "en"
                      ? "Add to catalog"
                      : "Adicionar ao catálogo"}
                </button>
              )}
              {addMut.isError && (
                <p className="mt-2 text-center text-sm text-red-400">
                  {lang === "en" ? "I couldn't add this title now. Try again." : "Não consegui adicionar agora. Tente de novo."}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function AddSheet({
  kind,
  lang,
  items,
  offline = false,
  onClose,
  onAdded,
  initialQuery = "",
  restore = null,
  reviewSignal = 0,
  onConsumeRestore,
  onActivity,
  onSearchActivity,
}: {
  kind: Kind;
  lang: Lang;
  items: Item[];
  offline?: boolean;
  onClose: () => void;
  onAdded: (item: Item) => void;
  initialQuery?: string;
  restore?: BulkSnapshot | null;
  reviewSignal?: number;
  onConsumeRestore?: () => void;
  onActivity?: (a: BulkSnapshot | null) => void;
  onSearchActivity?: (a: SearchActivity | null) => void;
}) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"search" | "bulk" | "manual">(restore ? "bulk" : offline ? "manual" : "search");
  const [query, setQuery] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searched, setSearched] = useState(false);
  const [listening, setListening] = useState(false);
  const [photoNote, setPhotoNote] = useState<string | null>(null);
  const [preview, setPreview] = useState<Suggestion | null>(null);
  // Títulos adicionados A PARTIR desta lista de sugestões: a folha
  // não fecha ao adicionar — a linha só vira "✓ No catálogo" no
  // lugar, com a busca, os resultados e a rolagem intactos.
  const [addedKeys, setAddedKeys] = useState<Set<string>>(new Set());
  // Posters fill in the background after the names (see fillPosters
  // below); this set remembers which covers were already requested
  // so the batch never asks twice for the same title.
  const posterFillTried = useRef(new Set<string>());
  // Tocar numa sugestão abre a prévia compartilhada
  // (SuggestionPreview): é ela que busca a capa do título tocado
  // com prioridade e o detalhe completo dele.
  const openPreview = (s: Suggestion) => setPreview(s);
  const photoRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLInputElement>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });

  // Live search is a QUERY, not a mutation: results are cached per
  // (kind, language, text) for minutes, so retyping — or deleting
  // back to an earlier text — answers instantly from the cache,
  // identical in-flight searches are deduped into one, and a slow
  // earlier response can never overwrite a newer one. The server
  // caches the same searches too; together they make searching
  // feel instant, which is the heart of this app.
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery.trim());
  const [shownQuery, setShownQuery] = useState("");
  useEffect(() => {
    if (tab !== "search") return;
    const id = window.setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => window.clearTimeout(id);
  }, [query, tab]);
  // A busca responde em DUAS fases: a rápida põe na tela os nomes
  // da fonte mais veloz assim que eles chegam (mesmo que ela não
  // seja a mais precisa); com os nomes já aparecendo, a fase de
  // refinamento roda em segundo plano nas fontes mais lentas e
  // precisas e corrige e completa a lista, as capas e os detalhes.
  const searchFastQ = useQuery({
    queryKey: ["title-search-fast", kind, lang, debouncedQuery],
    queryFn: async () => await api.searchTitles({ query: debouncedQuery, kind, lang, phase: "fast" }),
    enabled: tab === "search" && debouncedQuery.length >= 2,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
  const searchRefineQ = useQuery({
    queryKey: ["title-search-refine", kind, lang, debouncedQuery],
    queryFn: async () => await api.searchTitles({ query: debouncedQuery, kind, lang, phase: "refine" }),
    enabled: tab === "search" && debouncedQuery.length >= 2 && (searchFastQ.isSuccess || searchFastQ.isError),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
  });
  useEffect(() => {
    if (searchFastQ.data && debouncedQuery.length >= 2) {
      setSuggestions(searchFastQ.data.suggestions);
      setSearched(true);
      setShownQuery(debouncedQuery);
    }
  }, [searchFastQ.data, debouncedQuery]);
  useEffect(() => {
    if (!searchRefineQ.data || debouncedQuery.length < 2) return;
    const refined = searchRefineQ.data.suggestions;
    setSuggestions((prev) => {
      const prevByKey = new Map(prev.map((s) => [s.sourceKey, s] as const));
      const merged = refined.map((s) => {
        const old = prevByKey.get(s.sourceKey);
        return old?.posterUrl && !s.posterUrl ? { ...s, posterUrl: old.posterUrl } : s;
      });
      // Um nome que já está na tela nunca some por causa do
      // refinamento: o que a fase rápida achou e a precisa não
      // repetiu continua no fim da lista.
      for (const s of prev) {
        if (!merged.some((m) => m.sourceKey === s.sourceKey)) merged.push(s);
      }
      return merged.slice(0, 10);
    });
    setSearched(true);
    setShownQuery(debouncedQuery);
  }, [searchRefineQ.data, debouncedQuery]);
  const searching =
    tab === "search" && debouncedQuery.length >= 2 && shownQuery !== debouncedQuery && searchFastQ.isFetching;
  const refining =
    tab === "search" && debouncedQuery.length >= 2 && shownQuery === debouncedQuery && searchRefineQ.isFetching;
  const runSearch = (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 2) return;
    setDebouncedQuery(trimmed);
  };
  // Every search — not just big ones — reports to the app root, so
  // if the server is slow and the person switches tabs, the search
  // keeps running, its progress stays visible at the top, and its
  // completion is announced there. Duplicate reports are dropped.
  const lastSearchReport = useRef("");
  useEffect(() => {
    if (!onSearchActivity) return;
    if (tab !== "search" || debouncedQuery.length < 2) return;
    // "Pronta" só quando as DUAS fases assentam: os nomes rápidos
    // já estarem na tela não encerra a busca — o refinamento ainda
    // está corrigindo e completando em segundo plano, e é ele que
    // a notificação de conclusão anuncia.
    const busy = searchFastQ.isFetching || searchRefineQ.isFetching;
    const latest = searchRefineQ.data ?? searchFastQ.data;
    const status: SearchActivity["status"] | null = busy ? "searching" : latest ? "done" : null;
    if (!status) return;
    const count = latest?.suggestions.length ?? 0;
    const key = `${status}|${kind}|${debouncedQuery}|${count}`;
    if (lastSearchReport.current === key) return;
    lastSearchReport.current = key;
    onSearchActivity({ query: debouncedQuery, kind, status, count });
  }, [searchFastQ.isFetching, searchRefineQ.isFetching, searchFastQ.data, searchRefineQ.data, debouncedQuery, tab, kind, onSearchActivity]);
  const addMut = useMutation({
    mutationFn: async (s: Suggestion) =>
      await api.addFromSearch({
        kind: s.kind,
        imdbId: s.imdbId,
        tvmazeId: s.tvmazeId,
        displayTitle: s.kind !== "anime" && s.titleLocal && s.titleLocal.toLowerCase() !== s.title.toLowerCase() ? s.titleLocal : null,
        dramaKind: s.dramaKind ?? null,
      }),
    onSuccess: (_r, s) => {
      invalidate();
      // Só a via da lista de sugestões muda: nada de onAdded aqui —
      // a folha fica parada e a linha é marcada como no catálogo.
      // (Prévia e cadastro manual continuam abrindo o detalhe.)
      setAddedKeys((prev) => new Set(prev).add(s.sourceKey));
    },
    onError: (_e, s) => {
      setAddedKeys((prev) => {
        const next = new Set(prev);
        next.delete(s.sourceKey);
        return next;
      });
    },
  });
  const existingOf = (s: Suggestion): Item | null =>
    items.find(
      (i) =>
        (s.imdbId !== null && i.imdbId === s.imdbId) ||
        (s.tvmazeId !== null && i.tvmazeId === s.tvmazeId),
    ) ?? null;
  const applyIdentify = (r: { guesses: Array<{ title: string }>; suggestions: Suggestion[] }, origin: string) => {
    setSuggestions(r.suggestions);
    setSearched(true);
    setPhotoNote(
      r.guesses.length > 0
        ? `Palpites ${origin}: ${r.guesses.map((g) => g.title).join(" · ")}`
        : "Não reconheci a cena — tente outra foto ou busque pelo nome.",
    );
  };
  // Identification captures are single-use: the photo/frames are sent
  // for the search and then dropped — never saved to the catalog, never
  // kept in any cache — so the app does not grow with camera leftovers.
  // onSettled wipes the mutation cache, which is where React Query
  // would otherwise retain the base64 payloads as mutation variables.
  const identifyMut = useMutation({
    mutationFn: async (img: { dataBase64: string; mimeType: string }) =>
      await api.identifyFromPhoto({ dataBase64: img.dataBase64, mimeType: img.mimeType, kind, lang }),
    onSuccess: (r) => applyIdentify(r, "da foto"),
    onSettled: () => queryClient.getMutationCache().clear(),
  });
  const framesMut = useMutation({
    mutationFn: async (frames: Array<{ dataBase64: string; mimeType: string }>) =>
      await api.identifyFromFrames({ frames, kind, lang }),
    onSuccess: (r) => applyIdentify(r, "do vídeo"),
    onSettled: () => queryClient.getMutationCache().clear(),
  });

  // ---- Live camera: point at a scene, take a photo, or record a
  // 20-second clip whose sampled frames identify the title. ----
  const [camAsk, setCamAsk] = useState(false);
  // One single camera button in the search (Daniel's ruling): tapping
  // it opens a small chooser with the two doors — send a photo or a
  // short video already saved on the device, or open the live camera
  // to take a photo / record a clip right now.
  const [camMenu, setCamMenu] = useState(false);
  const [camOpen, setCamOpen] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  // How far the phone is turned sideways while the page itself stays
  // portrait (e.g. a portrait-locked webview): the camera controls and
  // the captured frames turn by the same angle, so the buttons stay
  // under the user's hands and photos/clips come out upright, in
  // landscape. When the page itself rotates, no correction is needed.
  const [camRotation, setCamRotation] = useState(0);
  const camRotationRef = useRef(0);
  const camVideoRef = useRef<HTMLVideoElement>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const framesRef = useRef<Array<{ dataBase64: string; mimeType: string }>>([]);

  const stopCameraTracks = () => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    // Any sampled frames still waiting are discarded, not kept.
    framesRef.current = [];
    camRotationRef.current = 0;
    setCamRotation(0);
  };
  const closeCamera = () => {
    stopCameraTracks();
    setRecording(false);
    setCamOpen(false);
  };
  useEffect(() => {
    if (!camOpen) return;
    let cancelled = false;
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("A câmera ao vivo não está disponível neste aparelho ou navegador. Você ainda pode enviar uma foto ou um vídeo da cena.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        camStreamRef.current = stream;
        if (camVideoRef.current) camVideoRef.current.srcObject = stream;
      })
      .catch(() => {
        if (!cancelled) setCamError("Não foi possível abrir a câmera. Verifique a permissão da câmera — ou envie uma foto ou um vídeo da cena.");
      });
    return () => {
      cancelled = true;
    };
  }, [camOpen]);
  useEffect(() => () => stopCameraTracks(), []);
  // Follow the phone's rotation while the camera is open. Two
  // readings, in order of trust:
  // 1. the screen orientation angle — right when the webview
  //    reports it, but some portrait-locked webviews keep it at 0
  //    forever (that is why the buttons used to stay upright);
  // 2. the device orientation sensor (beta/gamma): the physical
  //    tilt of the phone, which keeps working even when the page
  //    itself is locked in portrait. The tilt is snapped to the
  //    nearest quarter turn with a dead zone, so the controls do
  //    not jitter while the hand trembles.
  // When the page itself is already landscape, no correction at all.
  useEffect(() => {
    if (!camOpen) return;
    let deviceAngle = 0;
    const apply = (angle: number) => {
      if (camRotationRef.current === angle) return;
      camRotationRef.current = angle;
      setCamRotation(angle);
    };
    const update = () => {
      const pageLandscape = window.innerWidth > window.innerHeight;
      if (pageLandscape) {
        apply(0);
        return;
      }
      const screenAngle = window.screen?.orientation?.angle ?? 0;
      let angle = ((screenAngle % 360) + 360) % 360;
      if (angle === 270) angle = -90;
      if (angle === 180) angle = 0;
      apply(angle !== 0 ? angle : deviceAngle);
    };
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.beta === null || e.gamma === null) return;
      const tilt = (Math.atan2(e.gamma, e.beta) * 180) / Math.PI;
      let snapped = Math.round(tilt / 90) * 90;
      if (snapped === 180 || snapped === -180) snapped = 0;
      // Dead zone: only trust the sensor when the phone is clearly
      // turned (well past the halfway point of the quarter turn).
      const frac = Math.abs(((tilt % 90) + 90) % 90);
      if (frac > 18 && frac < 72) return;
      deviceAngle = snapped;
      update();
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    window.addEventListener("deviceorientation", onTilt);
    const orient = window.screen?.orientation;
    orient?.addEventListener?.("change", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      window.removeEventListener("deviceorientation", onTilt);
      orient?.removeEventListener?.("change", update);
    };
  }, [camOpen]);

  const captureFrame = (): { dataBase64: string; mimeType: string } | null => {
    const v = camVideoRef.current;
    if (!v || v.videoWidth === 0) return null;
    // 768px on the long edge is plenty for scene identification and
    // keeps the upload (and the vision pass) noticeably faster.
    const scale = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight));
    const w = Math.round(v.videoWidth * scale);
    const h = Math.round(v.videoHeight * scale);
    const canvas = document.createElement("canvas");
    const cx = canvas.getContext("2d");
    if (!cx) return null;
    const rot = camRotationRef.current;
    if (rot === 0) {
      canvas.width = w;
      canvas.height = h;
      cx.drawImage(v, 0, 0, w, h);
    } else {
      // Same rotation the preview shows: the captured frame comes out
      // upright with landscape dimensions, exactly what the user saw.
      canvas.width = h;
      canvas.height = w;
      cx.translate(h / 2, w / 2);
      cx.rotate((rot * Math.PI) / 180);
      cx.drawImage(v, -w / 2, -h / 2, w, h);
    }
    const url = canvas.toDataURL("image/jpeg", 0.8);
    return { dataBase64: url.split(",")[1] ?? "", mimeType: "image/jpeg" };
  };
  const takeLivePhoto = () => {
    const frame = captureFrame();
    closeCamera();
    if (frame) {
      setPhotoNote("Procurando o filme dessa cena…");
      identifyMut.mutate(frame);
    } else {
      setPhotoNote("A câmera ainda não estava pronta. Tente de novo.");
    }
  };
  const finishRecording = () => {
    const frames = framesRef.current;
    // The local copy goes to the identification request; the stored
    // reference is dropped at once (closeCamera also clears it), and
    // the mutation cache wipe on settle removes the last copy.
    framesRef.current = [];
    closeCamera();
    if (frames.length > 0) {
      setPhotoNote("Analisando os quadros do vídeo…");
      framesMut.mutate(frames);
    } else {
      setPhotoNote("Não consegui quadros do vídeo. Tente tirar uma foto da cena.");
    }
  };
  const startRecording = () => {
    framesRef.current = [];
    const first = captureFrame();
    if (first) framesRef.current.push(first);
    setRecording(true);
    setRecSecs(0);
    let secs = 0;
    recTimerRef.current = window.setInterval(() => {
      secs += 1;
      setRecSecs(secs);
      if (secs % 4 === 0 && framesRef.current.length < 5) {
        const f = captureFrame();
        if (f) framesRef.current.push(f);
      }
      if (secs >= 20) finishRecording();
    }, 1000);
  };

  // bulk state
  const [bulkText, setBulkText] = useState("");
  const [bulkLines, setBulkLines] = useState<BulkLine[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [showSelect, setShowSelect] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  // When the last doubtful line is answered inside the dialog, the
  // dialog closes on its own — and if a group was chosen anywhere,
  // the wide grouped confirmation screen takes over.
  useEffect(() => {
    if (!askOpen) return;
    if (bulkLines.some((l) => l.state === "ask")) return;
    setAskOpen(false);
    if (bulkLines.some((l) => l.group)) setShowSelect(true);
  }, [bulkLines, askOpen]);
  const askLines = bulkLines.map((line, i) => ({ line, i })).filter(({ line }) => line.state === "ask");
  // The wide confirmation screen groups found titles by the
  // concept they came from (a saga, a filmography…), in first-
  // appearance order; plain lines share the "" group, shown last
  // as "Outros títulos" when groups exist.
  const selectFound = bulkLines.map((line, i) => ({ line, i })).filter(({ line }) => line.state === "found" || line.state === "added");
  const selectGroupNames: string[] = [];
  for (const { line } of selectFound) {
    const g = line.group ?? "";
    if (g !== "" && !selectGroupNames.includes(g)) selectGroupNames.push(g);
  }
  if (selectFound.some(({ line }) => (line.group ?? "") === "")) selectGroupNames.push("");
  const selectHasGroups = selectGroupNames.some((g) => g !== "");
  const [fileBusy, setFileBusy] = useState(false);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Names first, covers after: searches answer with the titles'
  // names as fast as the server can name them; posters that are
  // not stored yet are downloaded in the background and patched
  // into the rows (search results and bulk lines alike) as they
  // land, while the person is already reading the names.
  const fillPosters = async (list: Suggestion[]) => {
    const missing = list.filter((s) => !s.posterUrl && !posterFillTried.current.has(s.sourceKey)).slice(0, 12);
    if (missing.length === 0) return;
    for (const s of missing) posterFillTried.current.add(s.sourceKey);
    try {
      const r = await api.fetchSuggestionPosters({
        items: missing.map((s) => ({ sourceKey: s.sourceKey, kind: s.kind, imdbId: s.imdbId, tvmazeId: s.tvmazeId })),
      });
      if (r.posters.length === 0) return;
      const byKey = new Map(r.posters.map((p) => [p.sourceKey, p.posterUrl] as const));
      const patch = (s: Suggestion): Suggestion => {
        const u = byKey.get(s.sourceKey);
        return u ? { ...s, posterUrl: u } : s;
      };
      setSuggestions((prev) => prev.map(patch));
      setBulkLines((prev) =>
        prev.map((l) => (l.suggestion ? { ...l, suggestion: patch(l.suggestion) } : l)),
      );
    } catch {
      // the names are already on screen; the covers simply stay pending
    }
  };
  useEffect(() => {
    if (suggestions.length > 0) void fillPosters(suggestions);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestions]);
  useEffect(() => {
    const found = bulkLines.map((l) => l.suggestion).filter((s): s is Suggestion => s !== null);
    if (found.length > 0) void fillPosters(found);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulkLines]);

  // ---- background bulk jobs ----
  // Detection and adding report every step: the app root mirrors
  // the snapshot in a slim top bar and keeps this sheet mounted
  // (hidden) while a job is unfinished, so closing the sheet — or
  // the whole app — never interrupts it. The snapshot is persisted
  // server-side too; a job found on the next open is restored here.
  const jobIdRef = useRef<string | null>(null);
  const jobPhaseRef = useRef<BulkPhase>("detecting");
  const reportJob = (lines: BulkLine[], phase: BulkPhase) => {
    if (!jobIdRef.current) {
      jobIdRef.current = `job-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    }
    jobPhaseRef.current = phase;
    const snap: BulkSnapshot = { jobId: jobIdRef.current, kind, phase, lines };
    onActivity?.(snap);
    void api
      .saveJob({
        id: snap.jobId,
        kind: "bulk",
        status: phase === "detected" || phase === "added" ? "done" : "running",
        payload: JSON.stringify(snap),
      })
      .catch(() => {
        // persistence is best-effort; the in-app bar still tracks it
      });
  };
  const restoredRef = useRef(false);
  useEffect(() => {
    if (!restore || restoredRef.current) return;
    restoredRef.current = true;
    jobIdRef.current = restore.jobId;
    jobPhaseRef.current = restore.phase;
    setTab("bulk");
    setBulkLines(restore.lines);
    onConsumeRestore?.();
    if (restore.phase === "detecting") {
      // Resume exactly where it stopped: lines already resolved
      // are skipped by detectLines itself.
      void detectLines(restore.lines);
    } else if (restore.phase === "adding") {
      void addBulkSelected(restore.lines);
    } else if (restore.phase === "detected") {
      if (restore.lines.some((l) => l.state === "ask")) setAskOpen(true);
      else if (restore.lines.filter((l) => l.state === "found").length > 2 || restore.lines.some((l) => l.group)) {
        setShowSelect(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restore]);
  // Tapping the top bar's "review" notice lands here: open the
  // wide selection screen (or the doubt dialog) over the results.
  const lastReviewSignal = useRef(0);
  useEffect(() => {
    if (reviewSignal === 0 || reviewSignal === lastReviewSignal.current) return;
    lastReviewSignal.current = reviewSignal;
    if (bulkLines.some((l) => l.state === "ask")) setAskOpen(true);
    else if (bulkLines.some((l) => l.state === "found")) setShowSelect(true);
  }, [reviewSignal, bulkLines]);

  async function detectLines(parsed: BulkLine[]) {
    setBulkLines(parsed);
    setBulkBusy(true);
    reportJob(parsed, "detecting");
    const done: BulkLine[] = [];
    let hadGroup = false;
    for (let i = 0; i < parsed.length; i++) {
      const line = parsed[i];
      if (!line) continue;
      if (line.state === "found" || line.state === "notfound" || line.state === "ask" || line.state === "added") {
        // Resumed job: this line was already resolved before the
        // sheet (or the app) closed — keep its result as it is and
        // do not search it again.
        done.push(line);
        const current = [...done, ...parsed.slice(i + 1)];
        setBulkLines(current);
        reportJob(current, "detecting");
        continue;
      }
      const concept = line.concept ?? parseConceptLine(line.raw) ?? undefined;
      if (concept) {
        // A grouping phrase: expand the group AND check the literal
        // reading, in parallel. If BOTH are real — the whole phrase
        // is also the exact name of a work — that is genuine doubt:
        // mark nothing and ask (state "ask"; the little dialog
        // opens when detection ends). If only the group resolves,
        // it was a group all along; if only the literal resolves,
        // it was a title all along. This doubt rule applies to
        // every grouping form — saga, universo, coletânea,
        // trilogia, filmografia, série de filmes…
        try {
          const [exp, lit] = await Promise.all([
            api.expandConcept({ concept: concept.type, subject: concept.subject, kind: line.kind, lang }),
            api.searchTitles({ query: line.raw, kind: line.kind, lang }).catch(() => null),
          ]);
          const rawNorm = normForMatch(line.raw);
          const literal =
            lit?.suggestions.find(
              (s) =>
                normForMatch(s.title) === rawNorm ||
                (s.titleLocal !== null && normForMatch(s.titleLocal) === rawNorm),
            ) ?? null;
          if (literal && exp.suggestions.length > 0) {
            done.push({ ...line, concept, state: "ask", suggestion: literal, askGroup: exp.suggestions, include: false });
          } else if (exp.suggestions.length > 0) {
            hadGroup = true;
            for (const s of exp.suggestions) {
              done.push({
                raw: s.title,
                title: s.title,
                year: s.year,
                kind: s.kind,
                state: "found",
                suggestion: s,
                include: true,
                group: concept.label,
              });
            }
          } else if (literal) {
            done.push({ ...line, state: "found", suggestion: literal });
          } else {
            done.push({ ...line, state: "notfound", suggestion: null });
          }
        } catch {
          done.push({ ...line, state: "notfound", suggestion: null });
        }
      } else {
        try {
          const r = await api.searchTitles({ query: line.year ? `${line.title} ${line.year}` : line.title, kind: line.kind, lang });
          const best =
            r.suggestions.find((s) => line.year !== null && s.year === line.year) ?? r.suggestions[0] ?? null;
          done.push({ ...line, state: best ? "found" : "notfound", suggestion: best });
        } catch {
          done.push({ ...line, state: "notfound", suggestion: null });
        }
      }
      const current = [...done, ...parsed.slice(i + 1)];
      setBulkLines(current);
      reportJob(current, "detecting");
    }
    setBulkBusy(false);
    reportJob(done, "detected");
    if (done.some((l) => l.state === "ask")) {
      // Doubt first: the question dialog opens before anything is
      // marked or confirmed.
      setAskOpen(true);
    } else if (hadGroup || done.some((l) => !!l.group) || done.filter((l) => l.state === "found").length > 2) {
      // Many titles at once — or a whole group to confirm: open the
      // wide grouped selection screen instead of asking title by
      // title in the narrow sheet.
      setShowSelect(true);
    }
  }

  // The answer to a doubtful line: swap the "ask" line for either
  // the whole group (expanded, grouped, each title individually
  // selectable in the confirmation screen) or the single literal
  // work.
  function resolveAsk(i: number, choice: "group" | "work") {
    setBulkLines((prev) => {
      const line = prev[i];
      if (!line || line.state !== "ask") return prev;
      const next = [...prev];
      if (choice === "work") {
        next[i] = { ...line, state: "found", include: true, askGroup: undefined };
      } else {
        const expanded: BulkLine[] = (line.askGroup ?? []).map((s) => ({
          raw: s.title,
          title: s.title,
          year: s.year,
          kind: s.kind,
          state: "found" as const,
          suggestion: s,
          include: true,
          group: line.concept?.label,
        }));
        next.splice(i, 1, ...expanded);
      }
      return next;
    });
  }

  async function runBulk() {
    const lines = bulkText.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 40);
    const parsed: BulkLine[] = lines.map((raw) => {
      const p = parseBulkLine(raw);
      return { raw, title: p.title, year: p.year, kind, state: "searching", suggestion: null, include: true };
    });
    await detectLines(parsed);
  }

  async function onImportFile(file: File | undefined) {
    if (!file) return;
    if (file.size > 15_000_000) {
      setFileNote("Esse arquivo é grande demais (limite de 15 MB). Tente um menor.");
      return;
    }
    setFileBusy(true);
    setFileNote("Lendo o arquivo e procurando os títulos mencionados…");
    try {
      const data = await fileToBase64(file);
      const r = await api.extractTitlesFromFile({
        dataBase64: data.dataBase64,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
      });
      if (r.titles.length === 0) {
        setFileNote(r.note ?? "Não encontrei títulos nesse arquivo.");
        setFileBusy(false);
        return;
      }
      setFileNote(
        r.note ??
          `Encontrei ${r.titles.length} ${r.titles.length === 1 ? "título" : "títulos"} em “${file.name}”. O arquivo foi só lido — nada dele fica guardado no app.`,
      );
      setFileBusy(false);
      await detectLines(
        r.titles.map((t) => ({
          raw: t.title,
          title: t.title,
          year: t.year,
          kind: t.kind,
          state: "searching" as const,
          suggestion: null,
          include: true,
        })),
      );
    } catch {
      setFileNote("Não consegui ler esse arquivo agora. Tente de novo em instantes.");
      setFileBusy(false);
    }
  }

  async function addOneLine(i: number) {
    const line = bulkLines[i];
    if (!line || line.state !== "found" || !line.suggestion) return;
    setBulkBusy(true);
    try {
      await api.addFromSearch({ kind: line.suggestion.kind, imdbId: line.suggestion.imdbId, tvmazeId: line.suggestion.tvmazeId, displayTitle: suggestionLocalTitle(line.suggestion), dramaKind: line.suggestion.dramaKind ?? null });
      const next = bulkLines.map((l, j) => (j === i ? { ...l, state: "added" as const } : l));
      setBulkLines(next);
      if (jobIdRef.current) reportJob(next, jobPhaseRef.current);
      invalidate();
    } catch {
      // leave as found so he can retry
    }
    setBulkBusy(false);
  }

  async function addBulkSelected(from?: BulkLine[]) {
    const source = from ?? bulkLines;
    setBulkBusy(true);
    let current = source;
    if (jobIdRef.current || from) reportJob(current, "adding");
    for (let i = 0; i < source.length; i++) {
      const line = source[i];
      if (!line || !line.include || line.state !== "found" || !line.suggestion) continue;
      try {
        await api.addFromSearch({ kind: line.suggestion.kind, imdbId: line.suggestion.imdbId, tvmazeId: line.suggestion.tvmazeId, displayTitle: suggestionLocalTitle(line.suggestion), dramaKind: line.suggestion.dramaKind ?? null });
        current = current.map((l, j) => (j === i ? { ...l, state: "added" as const } : l));
        setBulkLines(current);
        if (jobIdRef.current || from) reportJob(current, "adding");
      } catch {
        // leave as found so he can retry
      }
    }
    invalidate();
    if (jobIdRef.current || from) reportJob(current, "added");
    setBulkBusy(false);
  }

  // manual state
  const [mTitle, setMTitle] = useState("");
  const [mYear, setMYear] = useState("");
  const [mDirector, setMDirector] = useState("");
  const [mError, setMError] = useState<string | null>(null);
  const manualMut = useMutation({
    mutationFn: async () =>
      await api.addManual({
        kind,
        title: mTitle.trim(),
        year: mYear ? Number(mYear) : null,
        director: mDirector.trim() ? mDirector.trim() : null,
        genres: [],
      }),
    onSuccess: (r) => {
      invalidate();
      onAdded(r.item);
    },
    onError: () => {
      // Never silent: on the server surface a real offline save
      // cannot reach the server — say so and keep what was typed
      // on screen for the retry, instead of promising a sync
      // that cannot happen.
      setMError(
        databaseSurface() === "server"
          ? "Não consegui salvar agora — sem conexão com o servidor, o cadastro não sai da tela. O que você escreveu continua aqui: tente de novo quando a internet voltar."
          : "Não consegui salvar agora. O que você escreveu continua aqui — tente de novo.",
      );
    },
  });

  const voice = () => {
    const rec = startDictation(
      lang,
      (text) => {
        setQuery(text);
        setListening(false);
        runSearch(text);
      },
      () => setListening(false),
    );
    if (rec) setListening(true);
    // A null return while dictation IS supported means the tap
    // turned the active session off — not an unavailable device.
    else if (!dictationSupported()) setPhotoNote("A busca por voz não está disponível neste aparelho.");
  };

  const onPhotoFile = async (file: File | undefined, isVideo: boolean) => {
    if (!file) return;
    setPhotoNote(isVideo ? "Extraindo um quadro do vídeo…" : "Analisando a foto…");
    const img = isVideo ? await videoFrameBase64(file) : await fileToBase64(file);
    if (!img) {
      setPhotoNote("Não consegui ler esse arquivo. Tente uma foto da cena.");
      return;
    }
    setPhotoNote("Procurando o filme dessa cena…");
    identifyMut.mutate({ dataBase64: img.dataBase64, mimeType: img.mimeType });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center"
      role="dialog"
      aria-label="Adicionar título"
      onClick={(e) => {
        // Tocar no fundo (fora da folha) também sai — e sair nunca
        // cancela o trabalho: busca e importação continuam em
        // segundo plano, anunciadas pela barrinha no topo.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] p-4 pb-safe sm:rounded-3xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl text-[var(--text)]">
            Adicionar {kind === "film" ? "filme" : kind === "series" ? "série" : "anime"}
          </h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-full bg-[var(--surface)] p-2 text-[var(--text)]">
            <X size={18} aria-hidden />
          </button>
        </div>
        {(searching || refining || bulkBusy) && (
          <div className="mb-4 rounded-2xl bg-[var(--surface)] p-3" role="status">
            <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text)]">
              <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--gold)]" aria-hidden />
              {bulkBusy
                ? "Importação em andamento…"
                : refining
                  ? "Nomes já na tela — completando nas outras fontes…"
                  : "Buscando…"}
            </p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--surface2)]" aria-hidden>
              <div className="bg-progress-bar h-full w-1/3 rounded-full bg-[var(--gold)]" />
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-2.5 w-full rounded-full bg-[var(--surface2)] py-2 text-[13px] font-semibold text-[var(--text)]"
            >
              Continuar usando o app — o trabalho segue em segundo plano
            </button>
          </div>
        )}
        {offline && (
          <p className="mb-4 rounded-xl bg-[var(--surface2)] p-3 text-[13px] text-[var(--text)]" role="status">
            {databaseSurface() === "server"
              ? "Você está offline — aqui o banco fica no servidor, então a busca dele volta quando a internet voltar. O cadastro manual continua aberto: se o servidor não responder, nada do que você escreveu se perde na tela e dá para salvar de novo quando a conexão voltar."
              : "Você está offline — o cadastro manual funciona agora, com os dados que você digitar. Busca, foto e importação voltam quando a internet voltar, e o que você adicionar aqui sincroniza sozinho."}
          </p>
        )}
        <div className="mb-4 grid grid-cols-3 gap-1 rounded-full bg-[var(--surface)] p-1" role="tablist" aria-label="Modo de adicionar">
          {(
            [
              ["search", "Buscar"],
              ["bulk", "Importar"],
              ["manual", "Manual"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              disabled={offline && value !== "manual"}
              onClick={() => setTab(value)}
              className={`rounded-full py-1.5 text-sm font-medium disabled:opacity-40 ${tab === value ? "bg-[var(--gold)] text-[#171205]" : "text-[var(--dim)]"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "search" && (
          <div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(query);
              }}
              className="flex gap-2"
            >
              <label className="relative flex-1">
                <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
                <input
                  {...FIELDS.searchTitles.query}
                  aria-label="Nome do título"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ex.: Senhor dos Anéis, 2002"
                  className="w-full rounded-full bg-[var(--surface)] py-2.5 pl-9 pr-3 text-sm text-[var(--text)] outline-none"
                />
              </label>
              <button
                type="button"
                onClick={voice}
                aria-label="Buscar por voz"
                aria-pressed={listening}
                className={`rounded-full p-2.5 ${listening ? "bg-red-500 text-white" : "bg-[var(--surface)] text-[var(--text)]"}`}
              >
                <Mic size={17} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => setCamMenu(true)}
                aria-label="Identificar pela câmera: enviar uma foto ou vídeo salvo, ou usar a câmera ao vivo"
                aria-expanded={camMenu}
                className="rounded-full bg-[var(--surface)] p-2.5 text-[var(--text)]"
              >
                <Camera size={17} aria-hidden />
              </button>
              <button
                type="submit"
                disabled={searching}
                className="rounded-full bg-[var(--gold)] px-4 text-sm font-semibold text-[#171205] disabled:opacity-50"
              >
                {searching ? "Buscando…" : "Buscar"}
              </button>
            </form>
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              Resultados ao vivo enquanto você digita — toque num título para ver os detalhes antes de adicionar.
            </p>
            {camMenu && (
              <div
                className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
                role="dialog"
                aria-label="Identificar pela câmera"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setCamMenu(false);
                }}
              >
                <div className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-5">
                  <h3 className="font-display text-lg text-[var(--text)]">Identificar pela câmera</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
                    Aponte para uma cena agora — ou mostre uma que você já tem salva no aparelho.
                  </p>
                  <div className="mt-4 space-y-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCamMenu(false);
                        setCamAsk(true);
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface2)] p-3.5 text-left"
                    >
                      <span className="shrink-0 rounded-full bg-[var(--gold)] p-2.5 text-[#171205]">
                        <Video size={17} aria-hidden />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[var(--text)]">Câmera ao vivo</span>
                        <span className="block text-xs leading-relaxed text-[var(--dim)]">Tire uma foto ou grave até 20s da cena, na hora.</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCamMenu(false);
                        photoRef.current?.click();
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface2)] p-3.5 text-left"
                    >
                      <span className="shrink-0 rounded-full bg-[var(--surface)] p-2.5 text-[var(--text)]">
                        <Upload size={17} aria-hidden />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[var(--text)]">Enviar foto</span>
                        <span className="block text-xs leading-relaxed text-[var(--dim)]">Uma foto de cena que já está salva no aparelho.</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCamMenu(false);
                        videoRef.current?.click();
                      }}
                      className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface2)] p-3.5 text-left"
                    >
                      <span className="shrink-0 rounded-full bg-[var(--surface)] p-2.5 text-[var(--text)]">
                        <Upload size={17} aria-hidden />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[var(--text)]">Enviar vídeo curto</span>
                        <span className="block text-xs leading-relaxed text-[var(--dim)]">Um clipe salvo da cena — o app lê um quadro dele.</span>
                      </span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCamMenu(false)}
                    className="mt-3 w-full rounded-full bg-[var(--surface2)] py-2.5 text-sm font-medium text-[var(--text)]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {camAsk && !camOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Autorizar a câmera">
                <div className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-5">
                  <h3 className="font-display text-lg text-[var(--text)]">Antes de abrir a câmera</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                    O Lumière vai pedir a permissão da câmera do seu aparelho. A foto ou o vídeo servem só para identificar o filme, a série ou o anime da cena — e são apagados logo depois da pesquisa, sem ficar salvos no app.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        // iOS only lets the motion sensor (used to
                        // turn the camera controls with the phone)
                        // start from a user tap, after asking.
                        const doe = window.DeviceOrientationEvent as unknown as
                          | { requestPermission?: () => Promise<string> }
                          | undefined;
                        if (doe && typeof doe.requestPermission === "function") {
                          doe.requestPermission().catch(() => undefined);
                        }
                        setCamAsk(false);
                        setCamOpen(true);
                      }}
                      className="flex-1 rounded-full bg-[var(--gold)] px-4 py-2.5 text-sm font-bold text-[#171205]"
                    >
                      Continuar
                    </button>
                    <button type="button" onClick={() => setCamAsk(false)} className="rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-medium text-[var(--text)]">
                      Agora não
                    </button>
                  </div>
                </div>
              </div>
            )}
            {camOpen && (
              <div className="fixed inset-0 z-50 overflow-hidden bg-black" role="dialog" aria-label="Câmera ao vivo">
                <div
                  className="flex flex-col bg-black"
                  style={
                    camRotation !== 0
                      ? {
                          position: "absolute",
                          left: "50%",
                          top: "50%",
                          width: "100dvh",
                          height: "100dvw",
                          transform: `translate(-50%, -50%) rotate(${camRotation}deg)`,
                        }
                      : { position: "absolute", inset: 0 }
                  }
                >
                <div className="flex items-center justify-between px-4 py-3 pt-safe">
                  <p className="text-sm font-medium text-white">Aponte para a cena</p>
                  <button type="button" onClick={closeCamera} aria-label="Fechar câmera" className="rounded-full bg-white/15 p-2 text-white">
                    <X size={18} aria-hidden />
                  </button>
                </div>
                <div className="relative flex-1 overflow-hidden">
                  <video ref={camVideoRef} autoPlay playsInline muted className="absolute inset-0 h-full w-full object-cover" aria-label="Imagem da câmera" />
                  {recording && (
                    <p className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-red-600/90 px-3 py-1 text-xs font-bold text-white">
                      ● Gravando… {recSecs}s / 20s
                    </p>
                  )}
                  {camError && (
                    <p className="absolute inset-x-4 top-1/2 -translate-y-1/2 rounded-2xl bg-black/80 p-4 text-center text-sm text-white">{camError}</p>
                  )}
                </div>
                {!camError && (
                  <div className="flex items-center justify-center gap-3 px-4 py-4 pb-safe">
                    <button
                      type="button"
                      disabled={recording}
                      onClick={takeLivePhoto}
                      className="flex items-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-black disabled:opacity-40"
                    >
                      <Camera size={17} aria-hidden /> Tirar foto
                    </button>
                    {recording ? (
                      <button
                        type="button"
                        onClick={finishRecording}
                        className="flex items-center gap-2 rounded-full bg-red-600 px-4 py-3 text-sm font-semibold text-white"
                      >
                        <Video size={17} aria-hidden /> Parar e identificar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startRecording}
                        className="flex items-center gap-2 rounded-full bg-[var(--gold)] px-4 py-3 text-sm font-semibold text-[#171205]"
                      >
                        <Video size={17} aria-hidden /> Gravar 20s
                      </button>
                    )}
                  </div>
                )}
                </div>
              </div>
            )}
            <input ref={photoRef} type="file" accept="image/*" className="hidden" aria-label="Enviar foto de uma cena" onChange={(e) => { void onPhotoFile(e.target.files?.[0], false); e.target.value = ""; }} />
            <input ref={videoRef} type="file" accept="video/*" className="hidden" aria-label="Enviar vídeo curto de uma cena" onChange={(e) => { void onPhotoFile(e.target.files?.[0], true); e.target.value = ""; }} />
            {photoNote && <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">{photoNote}</p>}
            {(identifyMut.isPending || framesMut.isPending) && <p className="mt-2 text-sm text-[var(--dim)]">Identificando…</p>}
            {searching && (
              <p className="mt-4 flex items-center gap-2 text-sm text-[var(--dim)]" role="status">
                <Search size={14} className="animate-pulse" aria-hidden /> Buscando nas bases de cinema…
              </p>
            )}
            {refining && suggestions.length > 0 && (
              <p className="mt-4 flex items-center gap-2 text-xs text-[var(--dim)]" role="status">
                <Search size={12} className="animate-pulse" aria-hidden /> Nomes encontrados — completando com as fontes mais precisas…
              </p>
            )}
            {searched && !searching && suggestions.length === 0 && (
              <p className="mt-4 text-sm text-[var(--dim)]">Nenhum título encontrado. Confira a ortografia ou tente o título original.</p>
            )}
            {suggestions.length > 0 && (
              <>
                <div className="mb-2 mt-5 flex items-baseline justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">Resultados</h3>
                  <p className="text-xs text-[var(--dim)]">Toque num título para ver sinopse e detalhes antes de adicionar</p>
                </div>
                <ul className="space-y-2">
                  {suggestions.map((s) => (
                    <SuggestionRow
                      key={s.sourceKey}
                      s={s}
                      busy={addMut.isPending && addMut.variables?.sourceKey === s.sourceKey}
                      inCatalog={existingOf(s) !== null || addedKeys.has(s.sourceKey)}
                      onAdd={() => addMut.mutate(s)}
                      onPreview={() => openPreview(s)}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {tab === "bulk" && (
          <div>
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-[var(--text)]">Cole sua lista, um título por linha</span>
              <textarea
                aria-label="Lista de títulos, um por linha"
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                rows={6}
                placeholder={"Senhor dos Anéis, 2002\nClube da Luta\nA Chegada, 2016"}
                className="w-full rounded-2xl bg-[var(--surface)] p-3 text-sm text-[var(--text)] outline-none"
              />
            </label>
            <p className="mt-1 text-xs text-[var(--dim)]">O ano ao lado do nome é detectado automaticamente para escolher o filme certo. Conceitos também valem: “saga Jurassic Park”, “universo Marvel”, “trilogia Matrix” ou “filmografia de David Fincher” trazem o conjunto inteiro, agrupado para você confirmar. Se uma linha puder ser um grupo ou o nome de uma obra, o app pergunta antes de marcar qualquer coisa.</p>
            <button
              type="button"
              disabled={bulkBusy || !bulkText.trim()}
              onClick={() => void runBulk()}
              className="mt-3 w-full rounded-full bg-[var(--gold)] py-2.5 text-sm font-semibold text-[#171205] disabled:opacity-50"
            >
              {bulkBusy ? "Detectando…" : "Detectar títulos"}
            </button>
            <div className="mt-4 flex items-center gap-3" aria-hidden>
              <span className="h-px flex-1 bg-[var(--border)]" />
              <span className="text-xs text-[var(--dim)]">ou</span>
              <span className="h-px flex-1 bg-[var(--border)]" />
            </div>
            <button
              type="button"
              disabled={fileBusy || bulkBusy}
              onClick={() => fileRef.current?.click()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--surface)] py-2.5 text-sm font-medium text-[var(--text)] disabled:opacity-50"
            >
              <Upload size={15} aria-hidden />
              {fileBusy ? "Lendo o arquivo…" : "Enviar um arquivo (TXT, PDF, CBZ, EPUB…)"}
            </button>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
              O app lê o arquivo — inclusive filmes recomendados dentro de um PDF de livro e as páginas de um CBZ por OCR — e separa filmes, séries e animes mencionados. O arquivo é só lido: ele não fica guardado no app.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.pdf,.cbz,.cbr,.epub,.csv,.md,.json,image/jpeg,image/png"
              className="hidden"
              aria-label="Enviar arquivo para ler os títulos mencionados"
              onChange={(e) => {
                void onImportFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {fileNote && <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs leading-relaxed text-[var(--text)]">{fileNote}</p>}
            {bulkLines.length > 0 && (
              <>
                {bulkLines.some((l) => l.state === "found") && (
                  <p className="mt-3 text-sm text-[var(--text)]">
                    Encontrei estes títulos — quer adicionar? Toque em <strong>Adicionar</strong> em cada um, ou adicione todos os marcados de uma vez.
                  </p>
                )}
                <ul className="mt-3 space-y-2">
                  {bulkLines.map((line, i) => (
                    <li key={`${line.raw}-${i}`} className="flex items-center gap-2 rounded-xl bg-[var(--surface)] p-2">
                      <input
                        type="checkbox"
                        aria-label={`Incluir ${line.title}`}
                        checked={line.include && line.state === "found"}
                        disabled={line.state !== "found"}
                        onChange={(e) =>
                          setBulkLines((prev) => prev.map((l, j) => (j === i ? { ...l, include: e.target.checked } : l)))
                        }
                        className="h-5 w-5 shrink-0 accent-[var(--gold)]"
                      />
                      {line.suggestion?.posterUrl ? (
                        <img src={line.suggestion.posterUrl} alt="" className="h-12 w-8 rounded object-cover" />
                      ) : (
                        <span className="flex h-12 w-8 items-center justify-center rounded text-white" style={{ backgroundColor: titleColor(line.title) }}>
                          <Film size={13} aria-hidden />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-[var(--text)]">
                          {line.suggestion ? (suggestionLocalTitle(line.suggestion) ?? line.suggestion.title) : line.title}
                          {line.suggestion?.year || line.year ? ` (${line.suggestion?.year ?? line.year})` : ""}
                        </span>
                        <span className="block text-xs text-[var(--dim)]">
                          {line.state === "searching" && "Procurando…"}
                          {line.state === "found" && "Encontrado — confira se é esse"}
                          {line.state === "ask" && "Pode ser um grupo ou uma obra — toque em Responder"}
                          {line.state === "notfound" && "Não encontrado — você pode adicionar manualmente"}
                          {line.state === "added" && "Adicionado ✓"}
                          {line.state === "idle" && ""}
                          {line.kind !== kind && ` · ${line.kind === "film" ? "Filme" : line.kind === "series" ? "Série" : "Anime"}`}
                        </span>
                      </span>
                      {line.state === "found" && (
                        <button
                          type="button"
                          disabled={bulkBusy}
                          onClick={() => void addOneLine(i)}
                          aria-label={`Adicionar ${line.title} agora`}
                          className="shrink-0 rounded-full bg-[var(--gold)] px-2.5 py-1.5 text-xs font-semibold text-[#171205] disabled:opacity-50"
                        >
                          Adicionar
                        </button>
                      )}
                      {line.state === "ask" && (
                        <button
                          type="button"
                          onClick={() => setAskOpen(true)}
                          aria-label={`Responder se “${line.raw}” é um grupo ou uma obra`}
                          className="shrink-0 rounded-full bg-[var(--gold)] px-2.5 py-1.5 text-xs font-semibold text-[#171205]"
                        >
                          Responder
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={bulkBusy || !bulkLines.some((l) => l.include && l.state === "found")}
                  onClick={() => void addBulkSelected()}
                  className="mt-3 w-full rounded-full bg-[var(--gold)] py-2.5 text-sm font-semibold text-[#171205] disabled:opacity-50"
                >
                  Adicionar todos os marcados
                </button>
              </>
            )}
          </div>
        )}

        {tab === "manual" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!mTitle.trim()) {
                setMError("Escreva o nome do título.");
                return;
              }
              setMError(null);
              manualMut.mutate();
            }}
            className="space-y-3"
          >
            <label className="block">
              <span className="mb-1 block text-sm font-medium text-[var(--text)]">Nome</span>
              <input
                {...FIELDS.addManual.title}
                aria-label="Nome do título"
                value={mTitle}
                onChange={(e) => setMTitle(e.target.value)}
                className="w-full rounded-xl bg-[var(--surface)] p-2.5 text-sm text-[var(--text)] outline-none"
              />
            </label>
            {mError && <p className="text-sm text-red-400">{mError}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-[var(--text)]">Ano</span>
                <input
                  {...FIELDS.addManual.year}
                  aria-label="Ano de lançamento"
                  value={mYear}
                  onChange={(e) => setMYear(e.target.value.replace(/[^0-9]/g, ""))}
                  inputMode="numeric"
                  placeholder="1999"
                  className="w-full rounded-xl bg-[var(--surface)] p-2.5 text-sm text-[var(--text)] outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-[var(--text)]">Direção</span>
                <input
                  {...FIELDS.addManual.director}
                  aria-label="Direção"
                  value={mDirector}
                  onChange={(e) => setMDirector(e.target.value)}
                  className="w-full rounded-xl bg-[var(--surface)] p-2.5 text-sm text-[var(--text)] outline-none"
                />
              </label>
            </div>
            <p className="text-xs text-[var(--dim)]">{databaseSurface() === "server" ? "O cadastro manual é livre: qualquer nome e ano, do seu jeito. Nada é preenchido sozinho depois — capa e classificação só se você colocar." : "O cadastro manual é livre e funciona totalmente offline: qualquer nome e ano, do seu jeito. Nada é preenchido sozinho depois — capa e classificação só se você colocar."}</p>
            <button type="submit" disabled={manualMut.isPending} className="w-full rounded-full bg-[var(--gold)] py-2.5 text-sm font-semibold text-[#171205] disabled:opacity-50">
              Adicionar ao catálogo
            </button>
          </form>
        )}
      </div>

      {preview && (
        <SuggestionPreview
          key={preview.sourceKey}
          suggestion={preview}
          lang={lang}
          items={items}
          headerLabel="Antes de adicionar"
          backLabel="Voltar à busca"
          onClose={() => setPreview(null)}
          onOpenItem={(item) => onAdded(item)}
          onAdded={(item) => onAdded(item)}
          onPosterFilled={(key, url) => {
            posterFillTried.current.add(key);
            setSuggestions((prev) => prev.map((x) => (x.sourceKey === key ? { ...x, posterUrl: url } : x)));
          }}
        />
      )}

      {askOpen && askLines.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="Grupo ou obra?">
          <div className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
            <h2 className="font-display text-lg text-[var(--text)]">Só para confirmar</h2>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
              {askLines.length === 1
                ? "Esta linha pode ser um grupo inteiro ou o nome de uma obra. Nada foi marcado ainda — o que você quis dizer?"
                : "Estas linhas podem ser grupos inteiros ou nomes de obras. Nada foi marcado ainda — o que você quis dizer em cada uma?"}
            </p>
            <div className="mt-4 space-y-3">
              {askLines.map(({ line, i }) => (
                <div key={`${line.raw}-${i}`} className="rounded-2xl bg-[var(--surface2)] p-3">
                  <p className="text-sm font-medium text-[var(--text)]">“{line.raw}”</p>
                  <div className="mt-2 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => resolveAsk(i, "group")}
                      className="rounded-full bg-[var(--gold)] px-3 py-2 text-[13px] font-semibold text-[#171205]"
                    >
                      O grupo — {line.concept?.label ?? "conjunto completo"} ({line.askGroup?.length ?? 0}{" "}
                      {(line.askGroup?.length ?? 0) === 1 ? "título" : "títulos"})
                    </button>
                    <button
                      type="button"
                      onClick={() => resolveAsk(i, "work")}
                      className="rounded-full bg-[var(--surface)] px-3 py-2 text-[13px] font-medium text-[var(--text)]"
                    >
                      A obra — {line.suggestion ? (suggestionLocalTitle(line.suggestion) ?? line.suggestion.title) : line.title}
                      {line.suggestion?.year ? ` (${line.suggestion.year})` : ""}
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAskOpen(false)}
              className="mt-4 w-full rounded-full bg-[var(--surface2)] px-4 py-2.5 text-sm font-medium text-[var(--text)]"
            >
              Decidir depois
            </button>
          </div>
        </div>
      )}

      {showSelect && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]" role="dialog" aria-label="Selecionar títulos encontrados">
          <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col px-4 pt-safe">
            <div className="flex items-start justify-between gap-3 py-4">
              <div>
                <h2 className="font-display text-xl text-[var(--text)]">
                  Encontrei {bulkLines.filter((l) => l.state === "found").length} títulos
                </h2>
                <p className="mt-0.5 text-sm text-[var(--dim)]">
                  {selectHasGroups
                    ? "Separados por grupo, para você conferir se é tudo que queria. Toque nas capas para escolher um por um."
                    : "Toque nas capas para escolher os que você quer manter."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSelect(false)}
                aria-label="Fechar seleção"
                className="rounded-full bg-[var(--surface)] p-2 text-[var(--text)]"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <div className="mb-3 flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setBulkLines((prev) => prev.map((l) => (l.state === "found" ? { ...l, include: true } : l)))
                }
                className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text)]"
              >
                Selecionar todos
              </button>
              <button
                type="button"
                onClick={() =>
                  setBulkLines((prev) => prev.map((l) => (l.state === "found" ? { ...l, include: false } : l)))
                }
                className="rounded-full bg-[var(--surface)] px-3.5 py-1.5 text-[13px] font-medium text-[var(--text)]"
              >
                Limpar seleção
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
              {selectGroupNames.map((g) => (
                <section key={g || "avulsos"} aria-label={g || "Outros títulos"}>
                  {selectHasGroups && (
                    <div className="mb-2 mt-5 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base text-[var(--text)]">
                        {g || "Outros títulos"}
                        <span className="ml-1.5 text-sm text-[var(--dim)]">
                          {selectFound.filter(({ line }) => (line.group ?? "") === g).length}{" "}
                          {selectFound.filter(({ line }) => (line.group ?? "") === g).length === 1 ? "título" : "títulos"}
                        </span>
                      </h3>
                      <span className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setBulkLines((prev) => prev.map((l) => ((l.group ?? "") === g && l.state === "found" ? { ...l, include: true } : l)))
                          }
                          className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                        >
                          Selecionar o grupo
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBulkLines((prev) => prev.map((l) => ((l.group ?? "") === g && l.state === "found" ? { ...l, include: false } : l)))
                          }
                          className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text)]"
                        >
                          Limpar o grupo
                        </button>
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-3 content-start gap-x-3 gap-y-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
                    {selectFound
                      .filter(({ line }) => (line.group ?? "") === g)
                      .map(({ line, i }) => {
                  const s = line.suggestion;
                  const selectedNow = line.include && line.state === "found";
                  return (
                    <button
                      key={`${line.raw}-${i}`}
                      type="button"
                      disabled={line.state === "added"}
                      aria-pressed={selectedNow}
                      aria-label={`${selectedNow ? "Desmarcar" : "Selecionar"} ${s ? (suggestionLocalTitle(s) ?? s.title) : line.title}`}
                      onClick={() =>
                        setBulkLines((prev) => prev.map((l, j) => (j === i ? { ...l, include: !l.include } : l)))
                      }
                      className="group relative block w-full overflow-hidden rounded-xl bg-[var(--surface)] text-left shadow-sm disabled:opacity-60"
                    >
                      <span className={`relative block aspect-[2/3] w-full ${selectedNow ? "ring-2 ring-inset ring-[var(--gold)]" : ""}`}>
                        {s?.posterUrl ? (
                          <img src={s.posterUrl} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <span className="absolute inset-0 flex items-center justify-center p-2 text-center font-display text-sm text-white" style={{ backgroundColor: titleColor(line.title) }}>
                            {line.title}
                          </span>
                        )}
                        {selectedNow && (
                          <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--gold)] text-[#171205] shadow">
                            <Check size={14} aria-hidden />
                          </span>
                        )}
                        {line.state === "added" && (
                          <span className="absolute inset-x-0 bottom-0 bg-black/70 py-1 text-center text-[11px] font-semibold text-white">
                            Adicionado ✓
                          </span>
                        )}
                      </span>
                      <span className="block px-2 py-1.5">
                        <span className="block truncate text-[13px] font-medium leading-tight text-[var(--text)]">{s ? (suggestionLocalTitle(s) ?? s.title) : line.title}</span>
                        <span className="text-xs text-[var(--dim)]">
                          {s?.year ?? line.year ?? ""}
                          {` · ${line.kind === "film" ? "Filme" : line.kind === "series" ? "Série" : "Anime"}`}
                        </span>
                      </span>
                    </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
            <div className="border-t border-[var(--border)] py-3 pb-safe">
              <button
                type="button"
                disabled={bulkBusy || !bulkLines.some((l) => l.include && l.state === "found")}
                onClick={async () => {
                  await addBulkSelected();
                  setShowSelect(false);
                }}
                className="w-full rounded-full bg-[var(--gold)] py-3 text-sm font-bold text-[#171205] disabled:opacity-50"
              >
                Adicionar selecionados ({bulkLines.filter((l) => l.include && l.state === "found").length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------- Series episodes ----------------

type EpisodesData = ApiResponse<typeof api, "getSeriesEpisodes">;

function SeriesEpisodes({ item }: { item: Item }) {
  const queryClient = useQueryClient();
  const epKey = ["episodes", item.id] as const;
  const q = useQuery({
    queryKey: epKey,
    queryFn: () => api.getSeriesEpisodes({ itemId: item.id }),
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["episodes", item.id] });
  // Optimistic episode updates: the check flips the instant the finger
  // lands, because the refetch behind it re-reads TVMaze and can take
  // seconds on a phone connection — without this the tap looked dead
  // and a second tap silently toggled the mark back off. A failed save
  // rolls the row back to the last server state.
  const patchEpisodes = (fn: (data: EpisodesData) => EpisodesData) => {
    const prev = queryClient.getQueryData<EpisodesData>([...epKey]);
    if (prev) queryClient.setQueryData<EpisodesData>([...epKey], fn(prev));
    return { prev };
  };
  const rollback = (context: { prev: EpisodesData | undefined } | undefined) => {
    if (context?.prev) queryClient.setQueryData<EpisodesData>([...epKey], context.prev);
  };
  const epMut = useMutation({
    mutationFn: async (args: Parameters<typeof api.setEpisodeState>[0]) => await api.setEpisodeState(args),
    onMutate: async (args) => {
      await queryClient.cancelQueries({ queryKey: ["episodes", item.id] });
      return patchEpisodes((data) => ({
        ...data,
        seasons: data.seasons.map((s) =>
          s.number !== args.season
            ? s
            : {
                ...s,
                episodes: s.episodes.map((e) =>
                  e.number !== args.episode
                    ? e
                    : {
                        ...e,
                        watched: args.watched !== undefined ? args.watched : e.watched,
                        personalRating: args.rating !== undefined ? args.rating : e.personalRating,
                      },
                ),
              },
        ),
      }));
    },
    onError: (_err, _args, context) => rollback(context),
    onSettled: invalidate,
  });
  const seasonMut = useMutation({
    mutationFn: async (args: Parameters<typeof api.setSeasonRating>[0]) => await api.setSeasonRating(args),
    onSuccess: invalidate,
  });
  const allMut = useMutation({
    mutationFn: async (args: Parameters<typeof api.setSeasonWatched>[0]) => await api.setSeasonWatched(args),
    onMutate: async (args) => {
      await queryClient.cancelQueries({ queryKey: ["episodes", item.id] });
      return patchEpisodes((data) => ({
        ...data,
        seasons: data.seasons.map((s) =>
          s.number !== args.season ? s : { ...s, episodes: s.episodes.map((e) => ({ ...e, watched: args.watched })) },
        ),
      }));
    },
    onError: (_err, _args, context) => rollback(context),
    onSettled: invalidate,
  });
  const [openSeason, setOpenSeason] = useState<number | null>(1);
  // Episodes whose name is currently shown in the alternate language
  // (Japanese romaji for anime), toggled by tapping the episode name.
  const [altShown, setAltShown] = useState<Set<string>>(new Set());
  // The episode whose tick just appeared (test transition): only the
  // box the finger actually marked plays the little pop — boxes that
  // were already watched when the season opened stay still.
  const [justChecked, setJustChecked] = useState<string | null>(null);

  if (q.isPending) return <p className="text-sm text-[var(--dim)]">Carregando episódios…</p>;
  if (!q.data?.available) {
    return <p className="text-sm text-[var(--dim)]">Temporadas e episódios aparecem quando o título é encontrado na base de séries (TVMaze) ao ser adicionado pela busca.</p>;
  }
  const data = q.data;
  return (
    <div>
      {data.nextEpisode && (
        <p className="mb-3 rounded-xl bg-[var(--surface2)] p-3 text-sm text-[var(--text)]">
          <Sparkles size={14} className="mr-1 inline text-[var(--gold)]" aria-hidden />
          Próximo episódio: <strong>T{data.nextEpisode.season} E{data.nextEpisode.episode} — {data.nextEpisode.name}</strong>,{" "}
          {new Date(`${data.nextEpisode.airdate}T00:00:00`).toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
        </p>
      )}
      {data.seasons.some((s) => s.episodes.some((e) => (e.nameAlt && e.nameAlt !== e.name) || (e.nameOriginal && e.nameOriginal !== e.name))) && (
        <p className="mb-2 text-xs text-[var(--dim)]">Toque no nome de um episódio para alternar entre o nome no idioma do app e o nome original (em animes, o japonês em romaji).</p>
      )}
      <div className="space-y-2">
        {data.seasons.map((season) => {
          const watchedCount = season.episodes.filter((e) => e.watched).length;
          const totalCount = season.episodes.length;
          const allWatched = totalCount > 0 && watchedCount === totalCount;
          return (
          <div key={season.number} className="overflow-hidden rounded-2xl bg-[var(--surface)]">
            <div className="p-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-expanded={openSeason === season.number}
                  aria-label={`Temporada ${season.number}`}
                  onClick={() => setOpenSeason(openSeason === season.number ? null : season.number)}
                  className="name-toggle flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  <span className="whitespace-nowrap font-display text-base text-[var(--text)]">Temporada {season.number}</span>
                  <ChevronDown size={15} className={`shrink-0 text-[var(--dim)] ${openSeason === season.number ? "rotate-180 transition" : "transition"}`} aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={allMut.isPending || totalCount === 0}
                  aria-label={allWatched ? `Desmarcar todos os episódios da temporada ${season.number}` : `Marcar todos os episódios da temporada ${season.number} como assistidos`}
                  onClick={() => allMut.mutate({ itemId: item.id, season: season.number, watched: !allWatched })}
                  className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--text)] disabled:opacity-50"
                >
                  {allWatched ? "Desmarcar" : "Marcar todos"}
                </button>
                <label className="flex shrink-0 items-center gap-1 text-xs text-[var(--dim)]">
                  Nota
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    aria-label={`Sua nota da temporada ${season.number}`}
                    defaultValue={season.seasonRating ?? ""}
                    placeholder="—"
                    onBlur={(e) => {
                      const v = e.target.value === "" ? null : Number(e.target.value.replace(",", "."));
                      if (v !== season.seasonRating) seasonMut.mutate({ itemId: item.id, season: season.number, rating: v });
                    }}
                    className="w-14 rounded-lg bg-[var(--surface2)] px-2 py-1 text-center text-sm font-semibold text-[var(--gold)] outline-none"
                  />
                </label>
              </div>
              <div className="mt-2.5 flex items-center gap-3">
                <div
                  className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={totalCount}
                  aria-valuenow={watchedCount}
                  aria-label={`Progresso da temporada ${season.number}: ${watchedCount} de ${totalCount} episódios assistidos`}
                >
                  <div className="season-progress-bar h-full rounded-full bg-[var(--gold)]" style={{ width: `${totalCount > 0 ? (watchedCount / totalCount) * 100 : 0}%` }} />
                </div>
                <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-[var(--dim)]">
                  {watchedCount} de {totalCount} assistidos
                </span>
              </div>
            </div>
            {openSeason === season.number && (
              <ul className="divide-y divide-[var(--border)] px-3 pb-2">
                {season.episodes.map((ep) => {
                  // The alternate name a tap on the title reveals: the
                  // romaji for anime, otherwise the original TVMaze name
                  // whenever it differs from the app-language name.
                  const altName =
                    ep.nameAlt && ep.nameAlt !== ep.name
                      ? ep.nameAlt
                      : ep.nameOriginal && ep.nameOriginal !== ep.name
                        ? ep.nameOriginal
                        : null;
                  return (
                  <li key={ep.number} className="flex items-center gap-2 py-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={ep.watched}
                      aria-label={ep.watched ? `Desmarcar episódio ${ep.number} como assistido` : `Marcar episódio ${ep.number} como assistido`}
                      onClick={() => {
                        if (!ep.watched) {
                          const key = `${season.number}:${ep.number}`;
                          setJustChecked(key);
                          window.setTimeout(() => {
                            setJustChecked((cur) => (cur === key ? null : cur));
                          }, 450);
                        }
                        epMut.mutate({
                          itemId: item.id,
                          season: season.number,
                          episode: ep.number,
                          epTitle: ep.name,
                          airdate: ep.airdate,
                          watched: !ep.watched,
                        });
                      }}
                      className={`ep-checkbox tile-press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${ep.watched ? "border-[var(--gold)] bg-[var(--gold)] text-[#171205]" : "border-[var(--border)] text-transparent"}`}
                    >
                      <Check size={18} className={justChecked === `${season.number}:${ep.number}` ? "ep-tick" : undefined} aria-hidden />
                    </button>
                    <span className="min-w-0 flex-1">
                      {altName ? (
                        <button
                          type="button"
                          aria-label={`Episódio ${ep.number}: alternar entre o nome no idioma do app e o nome original`}
                          onClick={() =>
                            setAltShown((prev) => {
                              const next = new Set(prev);
                              const key = `${season.number}:${ep.number}`;
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })
                          }
                          className={`name-toggle block max-w-full truncate text-left text-sm underline decoration-dotted decoration-[var(--gold)] underline-offset-4 ${ep.watched ? "text-[var(--dim)]" : "text-[var(--text)]"}`}
                        >
                          {ep.number}. {altShown.has(`${season.number}:${ep.number}`) ? altName : ep.name}
                        </button>
                      ) : (
                        <span className={`block truncate text-sm ${ep.watched ? "text-[var(--dim)]" : "text-[var(--text)]"}`}>
                          {ep.number}. {ep.name}
                        </span>
                      )}
                      <span className="block text-xs text-[var(--dim)]">
                        {ep.airdate ? new Date(`${ep.airdate}T00:00:00`).toLocaleDateString("pt-BR") : ""}
                        {ep.rating !== null ? ` · nota ${fmtRating(ep.rating)}` : ""}
                      </span>
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      step={0.5}
                      aria-label={`Sua nota do episódio ${ep.number} da temporada ${season.number}`}
                      defaultValue={ep.personalRating ?? ""}
                      placeholder="—"
                      onBlur={(e) => {
                        const v = e.target.value === "" ? null : Number(e.target.value.replace(",", "."));
                        if (v !== ep.personalRating) {
                          epMut.mutate({
                            itemId: item.id,
                            season: season.number,
                            episode: ep.number,
                            epTitle: ep.name,
                            airdate: ep.airdate,
                            rating: v,
                          });
                        }
                      }}
                      className="w-14 shrink-0 rounded-lg bg-[var(--surface2)] px-2 py-1 text-center text-sm font-semibold text-[var(--gold)] outline-none"
                    />
                  </li>
                  );
                })}
              </ul>
            )}
          </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------- People ----------------

type PersonRole = "director" | "writer" | "actor";
// A person's works are classified by the tab each work actually
// lives in — the big kinds AND the strand categories alike (a
// novela counts as Novelas while that tab is on) — never mixed
// together. The category badges on the person's page are derived
// from the active tabs, so they expand on their own when the user
// activates a new tab.
type PersonCat = Interest;

const PERSON_CAT_LABEL = TAB_LABEL;
const PERSON_CAT_INITIAL = TAB_BADGE;

function splitPeople(s: string): string[] {
  return s.split(",").map((x) => x.trim()).filter(Boolean);
}

function personCategory(item: Item, interests: Interest[]): PersonCat {
  return homeTabOf(item, interests);
}

function personMatches(item: Item, name: string, role: PersonRole): boolean {
  const target = name.toLowerCase();
  if (role === "director") {
    return item.director ? splitPeople(item.director).some((n) => n.toLowerCase() === target) : false;
  }
  if (role === "writer") return item.writers.some((n) => n.toLowerCase() === target);
  return item.castNames.some((n) => n.toLowerCase() === target);
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0] ?? "")
    .join("")
    .toUpperCase();
}

function PersonAvatar({ name, photoUrl, size = 56 }: { name: string; photoUrl: string | null; size?: number }) {
  if (photoUrl) {
    return <img src={photoUrl} alt={`Foto de ${name}`} className="rounded-full object-cover" style={{ width: size, height: size }} loading="lazy" />;
  }
  return (
    <span
      aria-hidden
      className="flex items-center justify-center rounded-full font-display text-white"
      style={{ width: size, height: size, backgroundColor: titleColor(name), fontSize: size * 0.34 }}
    >
      {initials(name)}
    </span>
  );
}

function PersonChip({
  name,
  role,
  sub,
  photoUrl,
  onPerson,
}: {
  name: string;
  role: PersonRole;
  sub: string | null;
  photoUrl: string | null;
  onPerson: (name: string, role: PersonRole) => void;
}) {
  // When the title's own source gave no photo (films, directors, writers),
  // look up a real portrait for this person; it is cached server-side.
  const photoQ = useQuery({
    queryKey: ["person-photo", name],
    queryFn: () => api.getPersonPhoto({ name }),
    enabled: photoUrl === null,
    staleTime: Infinity,
  });
  const url = photoUrl ?? photoQ.data?.photoUrl ?? null;
  return (
    <button
      type="button"
      onClick={() => onPerson(name, role)}
      aria-label={`Ver obras de ${name}`}
      className="person-link flex w-[4.5rem] shrink-0 flex-col items-center gap-1 rounded-2xl py-1 text-center"
    >
      <PersonAvatar name={name} photoUrl={url} />
      <span className="w-full truncate text-xs font-medium leading-tight text-[var(--text)]">{name}</span>
      {sub && <span className="w-full truncate text-[11px] leading-tight text-[var(--dim)]">{sub}</span>}
    </button>
  );
}

function CastSection({
  item,
  onPerson,
}: {
  item: Item;
  onPerson: (name: string, role: PersonRole) => void;
}) {
  const castQ = useQuery({
    queryKey: ["cast", item.id],
    queryFn: () => api.getCast({ itemId: item.id }),
    enabled: item.tvmazeId !== null,
  });
  const remoteCast = castQ.data?.cast ?? [];
  const cast: Array<{ name: string; character: string | null; photoUrl: string | null }> =
    remoteCast.length > 0
      ? remoteCast
      : item.castNames.map((name) => ({ name, character: null, photoUrl: null }));
  const directors = item.director ? splitPeople(item.director) : [];
  if (cast.length === 0 && directors.length === 0 && item.writers.length === 0) return null;

  return (
    <div className="mt-6">
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Elenco e equipe</h3>
      {cast.length > 0 && (
        <div className="flex flex-wrap gap-x-2 gap-y-3">
          {cast.map((c) => (
            <PersonChip key={`actor-${c.name}`} name={c.name} role="actor" sub={c.character} photoUrl={c.photoUrl} onPerson={onPerson} />
          ))}
        </div>
      )}
      {directors.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs text-[var(--dim)]">Direção</p>
          <div className="flex flex-wrap gap-x-2 gap-y-3">
            {directors.map((name) => (
              <PersonChip key={`director-${name}`} name={name} role="director" sub={null} photoUrl={null} onPerson={onPerson} />
            ))}
          </div>
        </div>
      )}
      {item.writers.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs text-[var(--dim)]">Roteiro</p>
          <div className="flex flex-wrap gap-x-2 gap-y-3">
            {item.writers.slice(0, 6).map((name) => (
              <PersonChip key={`writer-${name}`} name={name} role="writer" sub={null} photoUrl={null} onPerson={onPerson} />
            ))}
          </div>
        </div>
      )}
      <p className="mt-2 text-xs text-[var(--dim)]">Toque numa pessoa para ver as outras obras dela no seu catálogo.</p>
    </div>
  );
}

type PersonWorkRow = ApiResponse<typeof api, "getPersonWorks">["works"][number];

const MONTHS_FULL_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function usePersonBio(name: string | null, lang: Lang) {
  return useQuery({
    queryKey: ["person-bio", name ?? "", lang],
    queryFn: async () => await api.getPersonBio({ name: name as string, lang }),
    enabled: name !== null,
    // The server caches the assembled bio for a day (its sources
    // are slow and a bio barely changes), and this client cache
    // keeps a person reopened within the session instant. The age
    // below is computed from the birth date at display time — it
    // turns on the birthday by itself, nothing is stored stale.
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
}

function formatBioDate(iso: string): string {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return `${d} de ${MONTHS_FULL_PT[m - 1] ?? ""} de ${y}`;
}

function fullYears(fromIso: string, to: Date): number {
  const [y = 0, m = 1, d = 1] = fromIso.split("-").map(Number);
  let age = to.getFullYear() - y;
  if (to.getMonth() + 1 < m || (to.getMonth() + 1 === m && to.getDate() < d)) age -= 1;
  return age;
}

function PersonWorkRowView({ w, onOpen }: { w: PersonWorkRow; onOpen?: () => void }) {
  const shown = w.titleLocal ?? w.title;
  const kindLabel = w.kind === "film" ? "Filme" : w.kind === "series" ? "Série" : "Anime";
  const inner = (
    <>
      {w.posterUrl ? (
        <img src={w.posterUrl} alt="" className="h-[4.5rem] w-12 shrink-0 rounded-lg object-cover shadow" loading="lazy" />
      ) : (
        <span className="flex h-[4.5rem] w-12 shrink-0 items-center justify-center rounded-lg p-1 text-center font-display text-[10px] leading-tight text-white" style={{ backgroundColor: titleColor(w.title) }}>
          {shown}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium text-[var(--text)]">{shown}</span>
        <span className="mt-0.5 block text-[13px] text-[var(--dim)]">
          {kindLabel}
          {w.year ? ` · ${w.year}` : ""}
          {w.titleLocal ? ` · ${w.title}` : ""}
        </span>
      </span>
      {w.ratingDisplay && (
        <span className="shrink-0 rounded-full bg-[var(--surface2)] px-2 py-1 text-xs text-[var(--text)]">
          ★ <strong className="text-[var(--gold)]">{w.ratingDisplay}</strong>
        </span>
      )}
    </>
  );
  if (!onOpen) {
    return <li className="flex items-center gap-3 rounded-2xl border border-[var(--border)]/60 bg-[var(--surface)] p-2.5">{inner}</li>;
  }
  return (
    <li>
      <button type="button" onClick={onOpen} aria-label={`Ver detalhes de ${shown}`} className="tile-press flex w-full items-center gap-3 rounded-2xl border border-[var(--border)]/60 bg-[var(--surface)] p-2.5 text-left">
        {inner}
      </button>
    </li>
  );
}

function PersonBioSheet({
  name,
  lang,
  onClose,
  onOpenWork,
  workOpens,
}: {
  name: string;
  lang: Lang;
  onClose: () => void;
  onOpenWork?: (w: PersonWorkRow) => void;
  workOpens?: (w: PersonWorkRow) => boolean;
}) {
  const bioQ = usePersonBio(name, lang);
  const bio = bioQ.data;
  const today = new Date();
  return (
    <div className="view-enter fixed inset-0 z-[70] overflow-y-auto bg-[var(--bg)]" role="dialog" aria-label={`Mini bio de ${name}`}>
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-safe">
        <div className="flex items-center justify-between py-3">
          <button type="button" onClick={onClose} aria-label="Voltar" className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]">
            ← Voltar
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">Mini bio</span>
        </div>
        <div className="flex flex-col items-center pt-2 text-center">
          <PersonAvatar name={name} photoUrl={bio?.photoUrl ?? null} size={104} />
          <h2 className="font-display mt-4 text-[28px] leading-tight text-[var(--text)]">{name}</h2>
          {bio?.occupation && <p className="mt-1 text-sm capitalize text-[var(--dim)]">{bio.occupation}</p>}
          {bio?.birthDate && (
            <p className="mt-2 text-sm text-[var(--text)]">
              {bio.deathDate ? (
                <>
                  {formatBioDate(bio.birthDate)} – {formatBioDate(bio.deathDate)}
                  <span className="text-[var(--dim)]"> · viveu {fullYears(bio.birthDate, new Date(`${bio.deathDate}T12:00:00`))} anos</span>
                </>
              ) : (
                <>
                  Nasceu em {formatBioDate(bio.birthDate)}
                  <span className="text-[var(--dim)]"> · {fullYears(bio.birthDate, today)} anos</span>
                </>
              )}
            </p>
          )}
        </div>
        {bioQ.isPending && <p className="mt-8 text-center text-sm text-[var(--dim)]" role="status">Buscando a bio…</p>}
        {bioQ.isError && <p className="mt-8 text-center text-sm text-[var(--dim)]">Não consegui carregar a bio agora.</p>}
        {bio?.bioText && (
          <p className="mt-7 text-[15px] leading-relaxed text-[var(--text)]">{bio.bioText}</p>
        )}
        {bio && bio.highlights.length > 0 && (
          <div className="mt-8">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Trabalhos de destaque</h3>
            <ul className="mt-3 space-y-2">
              {bio.highlights.map((w) => (
                <PersonWorkRowView
                  key={`${w.imdbId ?? w.tvmazeId ?? w.title}:${w.year ?? ""}`}
                  w={w}
                  onOpen={onOpenWork && (!workOpens || workOpens(w)) ? () => onOpenWork(w) : undefined}
                />
              ))}
            </ul>
          </div>
        )}
        {bio && <p className="mt-8 text-center text-xs text-[var(--dim)]">Bio e foto: Wikipédia e Wikidata · notas: IMDb e TVMaze</p>}
      </div>
    </div>
  );
}

function PersonWorksSheet({
  name,
  role,
  lang,
  current,
  onClose,
  onOpenWork,
  zIndex,
  startWithBio = false,
}: {
  name: string;
  role: PersonRole;
  lang: Lang;
  current: { title: string; year: number | null; genres: string[]; imdbId: string | null };
  onClose: () => void;
  onOpenWork: (w: PersonWorkRow) => void;
  zIndex?: number;
  // De uma prévia (título ainda fora do catálogo), tocar no nome
  // da pessoa abre a BIO dela direto — a folha de obras fica atrás
  // e fechar a bio cai nela. A bio é buscada por nome nos bancos
  // de dados: funciona para qualquer diretor ou ator, esteja ou
  // não na lista da pessoa.
  startWithBio?: boolean;
}) {
  const [bioOpen, setBioOpen] = useState(startWithBio);
  const worksQ = useQuery({
    queryKey: ["person-works", name, role, current.imdbId ?? current.title],
    queryFn: async () =>
      await api.getPersonWorks({
        name,
        role,
        lang,
        currentImdbId: current.imdbId,
        currentTitle: current.title,
        currentYear: current.year,
        currentGenres: current.genres,
      }),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const bioQ = usePersonBio(name, lang);
  const works = worksQ.data?.works ?? [];
  const similar = works.filter((w) => w.sharedGenres > 0);
  const others = works.filter((w) => w.sharedGenres === 0);
  const roleLabel = role === "director" ? "Direção" : role === "writer" ? "Roteiro" : "Elenco";
  return (
    <div
      className={`view-enter fixed inset-0 overflow-y-auto bg-[var(--bg)] ${zIndex === undefined ? "z-40" : ""}`}
      style={zIndex !== undefined ? { zIndex } : undefined}
      role="dialog"
      aria-label={`Obras de ${name}`}
    >
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-safe">
        <div className="flex items-center justify-between py-3">
          <button type="button" onClick={onClose} aria-label="Voltar ao título" className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]">
            ← Voltar
          </button>
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">{roleLabel}</span>
        </div>
        <button
          type="button"
          onClick={() => setBioOpen(true)}
          aria-label={`Ver a mini bio de ${name}`}
          className="flex w-full items-center gap-3.5 rounded-2xl text-left"
        >
          <PersonAvatar name={name} photoUrl={bioQ.data?.photoUrl ?? null} size={56} />
          <span className="min-w-0">
            <span className="font-display block text-[24px] leading-tight text-[var(--text)]">{name}</span>
            <span className="block text-[13px] text-[var(--gold)]">toque para ver a mini bio</span>
          </span>
        </button>
        {worksQ.isPending && <p className="mt-8 text-sm text-[var(--dim)]" role="status">Buscando as obras de {name}…</p>}
        {worksQ.isError && <p className="mt-8 text-sm text-[var(--dim)]">Não consegui buscar as obras agora.</p>}
        {worksQ.data && works.length === 0 && (
          <p className="mt-8 text-sm text-[var(--dim)]">Não encontrei outras obras de {name} nos bancos de dados.</p>
        )}
        {similar.length > 0 && (
          <div className="mt-7">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Parecidas com {current.title}</h3>
            <ul className="mt-3 space-y-2">
              {similar.map((w) => (
                <PersonWorkRowView key={`${w.imdbId ?? w.tvmazeId ?? w.title}:${w.year ?? ""}`} w={w} onOpen={() => onOpenWork(w)} />
              ))}
            </ul>
          </div>
        )}
        {others.length > 0 && (
          <div className="mt-7">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">{similar.length > 0 ? "Outras obras" : "Obras"}</h3>
            <ul className="mt-3 space-y-2">
              {others.map((w) => (
                <PersonWorkRowView key={`${w.imdbId ?? w.tvmazeId ?? w.title}:${w.year ?? ""}`} w={w} onOpen={() => onOpenWork(w)} />
              ))}
            </ul>
          </div>
        )}
      </div>
      {bioOpen && <PersonBioSheet name={name} lang={lang} onClose={() => setBioOpen(false)} onOpenWork={onOpenWork} />}
    </div>
  );
}

function PersonView({
  name,
  role,
  items,
  interests,
  badgeCorner,
  animeTitleLang,
  lang,
  zIndex,
  onClose,
  onOpen,
}: {
  name: string;
  role: PersonRole;
  items: Item[];
  interests: Interest[];
  badgeCorner: string;
  animeTitleLang: string;
  lang: Lang;
  zIndex: number;
  onClose: () => void;
  onOpen: (item: Item) => void;
}) {
  const [cat, setCat] = useState<PersonCat | null>(null);
  const [bioOpen, setBioOpen] = useState(false);
  const photoQ = useQuery({
    queryKey: ["person-photo", name],
    queryFn: () => api.getPersonPhoto({ name }),
    staleTime: Infinity,
  });
  const works = useMemo(() => items.filter((i) => personMatches(i, name, role)), [items, name, role]);
  const counts = useMemo(() => {
    const m = new Map<PersonCat, number>();
    for (const w of works) {
      const c = personCategory(w, interests);
      m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [works, interests]);
  const cats = TAB_ORDER.filter((c) => (counts.get(c) ?? 0) > 0);
  const shown = cat ? works.filter((w) => personCategory(w, interests) === cat) : works;
  const roleLabel = role === "director" ? "Direção" : role === "writer" ? "Roteiro" : "Elenco";
  return (
    <div className="view-enter fixed inset-0 overflow-y-auto bg-[var(--bg)]" style={{ zIndex }} role="dialog" aria-label={`Obras de ${name}`}>
      <div className="relative mx-auto max-w-2xl px-4 pb-10 pt-safe">
        <div className="flex items-start justify-between gap-3 py-3">
          <button type="button" onClick={onClose} aria-label="Voltar" className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]">
            ← Voltar
          </button>
          {cats.length > 1 && (
            <div className="flex max-w-[60%] flex-wrap justify-end gap-1.5 pt-1" role="group" aria-label="Categorias em que esta pessoa aparece">
              {cats.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cat === c}
                  aria-label={`Mostrar a coleção de ${name} em ${PERSON_CAT_LABEL[c]} (${counts.get(c)} obras)`}
                  title={`${PERSON_CAT_LABEL[c]} · ${counts.get(c)}`}
                  onClick={() => setCat(cat === c ? null : c)}
                  className={`flex h-6 min-w-6 items-center justify-center rounded-full border px-1 text-[10px] font-semibold ${
                    cat === c
                      ? "border-[var(--gold)] bg-[var(--gold)] text-[#171205]"
                      : "border-[var(--border)] bg-[var(--surface)]/80 text-[var(--dim)]"
                  }`}
                >
                  {PERSON_CAT_INITIAL[c]}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setBioOpen(true)}
          aria-label={`Ver a mini bio de ${name}`}
          className="flex items-center gap-3 text-left"
        >
          <PersonAvatar name={name} photoUrl={photoQ.data?.photoUrl ?? null} size={52} />
          <div>
            <h2 className="font-display text-2xl leading-tight text-[var(--text)]">{name}</h2>
            <p className="text-sm text-[var(--dim)]">
              {roleLabel} · {works.length} {works.length === 1 ? "obra" : "obras"} no seu catálogo
              {cat ? ` · ${shown.length} em ${PERSON_CAT_LABEL[cat]}` : ""}
            </p>
            <p className="mt-0.5 text-[13px] text-[var(--gold)]">toque para ver a mini bio</p>
          </div>
        </button>
        {shown.length === 0 ? (
          <p className="py-14 text-center text-sm text-[var(--dim)]">Nenhuma obra nesta categoria.</p>
        ) : (
          <div className="mt-5 grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-4">
            {shown.map((item) => (
              <PosterTile key={item.id} item={item} mode="poster" badgeCorner={badgeCorner} animeTitleLang={animeTitleLang} lang={lang} onOpen={() => onOpen(item)} />
            ))}
          </div>
        )}
      </div>
      {bioOpen && (
        <PersonBioSheet
          name={name}
          lang={lang}
          onClose={() => setBioOpen(false)}
          workOpens={(w) =>
            items.some(
              (i) =>
                (w.imdbId !== null && i.imdbId === w.imdbId) ||
                (w.tvmazeId !== null && i.tvmazeId === w.tvmazeId),
            )
          }
          onOpenWork={(w) => {
            const match = items.find(
              (i) =>
                (w.imdbId !== null && i.imdbId === w.imdbId) ||
                (w.tvmazeId !== null && i.tvmazeId === w.tvmazeId),
            );
            if (match) {
              setBioOpen(false);
              onOpen(match);
            }
          }}
        />
      )}
    </div>
  );
}

// ---------------- Detail ----------------

function ItemDetail({
  item,
  allItems,
  collections,
  settings,
  lang,
  offline = false,
  zIndex,
  onClose,
  onOpen,
  onPerson,
}: {
  item: Item;
  allItems: Item[];
  collections: State["collections"];
  settings: State["settings"];
  lang: Lang;
  offline?: boolean;
  zIndex: number;
  onClose: () => void;
  onOpen: (item: Item) => void;
  onPerson: (name: string, role: PersonRole) => void;
}) {
  const queryClient = useQueryClient();
  const [synLang, setSynLang] = useState<"pt" | "en">("pt");
  const [showTags, setShowTags] = useState(false);
  const [ratingText, setRatingText] = useState(item.personalRating !== null ? String(item.personalRating).replace(".", ",") : "");
  const [notes, setNotes] = useState(item.notes);
  const [listening, setListening] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [brBusy, setBrBusy] = useState(false);
  const [brMsg, setBrMsg] = useState<string | null>(null);
  const [showRatingPicker, setShowRatingPicker] = useState(false);
  const [showScores, setShowScores] = useState(false);
  const [posterFull, setPosterFull] = useState(false);
  const [backdropFull, setBackdropFull] = useState(false);
  // Name peek: tapping the title in THIS screen shows the other name
  // just for looking — local state, never saved, lists/menus never
  // change. For anime it is English ↔ romaji; for films and series it
  // is the Brazilian release title ↔ the TRUE original title (in the
  // work's own original language — a German film shows its German
  // name, not the English one).
  const [titleAltShown, setTitleAltShown] = useState(false);
  const [showImageMenu, setShowImageMenu] = useState(false);
  // "Adicionar a uma coleção": the panel lists the person's own
  // (stored) collections with this title's membership marked;
  // tapping one adds or removes the title, and a first collection
  // can be created right here with this title inside.
  const [showCollPicker, setShowCollPicker] = useState(false);
  const [newCollName, setNewCollName] = useState("");
  const [collError, setCollError] = useState<string | null>(null);
  const storedCollections = collections.filter((c) => !c.auto);
  const posterRef = useRef<HTMLInputElement>(null);
  const backdropRef = useRef<HTMLInputElement>(null);
  // Image picker (Letterboxd-style): two tabs — Pôster and Fundo.
  // "Enviar local" sits on top; below it, the posters/backdrops the
  // databases themselves suggest, already stored server-side.
  const [artPicker, setArtPicker] = useState<"poster" | "backdrop" | null>(null);
  // O painel completo do TMDB não nasce aberto no seletor de
  // imagem: primeiro só o cartão dourado "Conectar TMDB"; o painel
  // abre ao toque — e volta a fechar junto com o seletor.
  const [tmdbPanelOpen, setTmdbPanelOpen] = useState(false);
  useEffect(() => {
    if (artPicker === null) setTmdbPanelOpen(false);
  }, [artPicker]);
  const artQ = useQuery({
    queryKey: ["art-options", item.id],
    queryFn: () => api.getArtOptions({ itemId: item.id }),
    enabled: artPicker !== null,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // Failover follow-up: when a source missed the search window,
  // the server finishes it in the background — refetch shortly
  // after (at most twice per detail view) so the slow source's
  // posters/backdrops appear in the open picker on their own.
  const artPendingRef = useRef(0);
  useEffect(() => {
    if (!artQ.data?.pendingArt || artPicker === null) return;
    if (artPendingRef.current >= 2) return;
    artPendingRef.current += 1;
    const t = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ["art-options", item.id] });
    }, 6000);
    return () => clearTimeout(t);
  }, [artQ.data?.pendingArt, artQ.dataUpdatedAt, artPicker, item.id, queryClient]);
  const setArt = useMutation({
    mutationFn: async (a: { which: "poster" | "backdrop"; key: string }) =>
      await api.setArtOption({ itemId: item.id, which: a.which, key: a.key }),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["backdrop", item.id] });
      setArtPicker(null);
    },
  });
  // Trailer (YouTube) + screenshots for the detail, below the main
  // content: real stills and attested trailer videos only.
  // staleTime 0 on purpose: EVERY open of the detail asks the
  // server again, and the server re-verifies each trailer against
  // YouTube on every call — a trailer that expired or was removed
  // since the last visit is replaced, never served stale. The
  // video part may take a moment longer; that is the deal.
  const mediaQ = useQuery({
    queryKey: ["title-media", item.id, lang],
    queryFn: () => api.getTitleMedia({ itemId: item.id, lang }),
    enabled: !offline,
    staleTime: 0,
    retry: false,
  });
  const [trailerIdx, setTrailerIdx] = useState(0);
  const [trailerPlaying, setTrailerPlaying] = useState(false);
  const [shotFull, setShotFull] = useState<string | null>(null);
  // A seção de mídia alterna entre os dois: o botão Vídeo mostra o
  // trailer, o botão Imagens mostra as screenshots — nunca os dois
  // empilhados ao mesmo tempo.
  const [mediaTab, setMediaTab] = useState<"video" | "images">("video");

  // Where to watch in Brazil (subscription vs rent/buy), researched
  // server-side and cached — never fetched while offline.
  const watchQ = useQuery({
    queryKey: ["watch", item.id],
    queryFn: () => api.getWatchProviders({ itemId: item.id }),
    enabled: !offline,
    staleTime: Infinity,
    retry: false,
  });
  // Real backdrop (the work's official background art), fetched
  // once from the artwork databases and stored server-side. With
  // the gradient on it sits blurred behind the header; with the
  // gradient off it is shown SHARP. When NO database has a real
  // backdrop, Daniel's rule applies: the title's own poster becomes
  // the background, so the header never sits empty — the flat
  // palette colour is gone.
  const backdropQ = useQuery({
    queryKey: ["backdrop", item.id],
    queryFn: () => api.getBackdrop({ itemId: item.id }),
    // Manual livre (dev63): no auto backdrop either — cover and
    // background only ever come from the person.
    enabled: !offline && !item.manual,
    staleTime: Infinity,
    retry: false,
  });
  const backdropSrc = backdropQ.data?.url ?? item.backdropUrl ?? null;
  const posterArt = !settings.gradientEnabled && !backdropSrc && !!item.posterUrl;
  const headerArtSrc = backdropSrc ?? (posterArt ? item.posterUrl : null);
  const sharpArt = !settings.gradientEnabled && !!headerArtSrc;
  // The TRUE original title for films/series (researched once,
  // server-side, then stored): only a clearly attested original-
  // language title comes back — never the globally known English one.
  const trueTitleQ = useQuery({
    queryKey: ["true-title", item.id],
    queryFn: () => api.getTrueOriginalTitle({ itemId: item.id }),
    enabled: !offline && !item.manual && item.kind !== "anime",
    staleTime: Infinity,
    retry: false,
  });
  const trueOriginal = trueTitleQ.data?.title ?? item.trueOriginalTitle ?? null;
  const notesRef = useRef<HTMLTextAreaElement>(null);

  // While the full-screen poster is open, nothing behind it may move:
  // scroll is locked on the root elements until it closes (the overlay
  // itself is portaled to <body>, above every view in the stack), and
  // Escape closes it too.
  useEffect(() => {
    if (!posterFull && !backdropFull) return;
    const bodyOverflow = document.body.style.overflow;
    const htmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPosterFull(false);
        setBackdropFull(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = htmlOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [posterFull, backdropFull]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
  const setCollItems = useMutation({
    mutationFn: async (args: Parameters<typeof api.setCollectionItems>[0]) => await api.setCollectionItems(args),
    onSuccess: invalidate,
  });
  const createColl = useMutation({
    mutationFn: async (args: Parameters<typeof api.createCollection>[0]) => await api.createCollection(args),
    onSuccess: () => {
      invalidate();
      setNewCollName("");
      setCollError(null);
    },
  });
  const update = useMutation({
    mutationFn: async (args: Parameters<typeof api.updateItem>[0]) => await api.updateItem(args),
    onSuccess: invalidate,
  });
  const del = useMutation({
    mutationFn: async () => await api.deleteItem({ id: item.id }),
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });
  const upload = useMutation({
    mutationFn: async (img: { dataBase64: string; mimeType: string }) =>
      await api.uploadPoster({ itemId: item.id, dataBase64: img.dataBase64, mimeType: img.mimeType }),
    onSuccess: invalidate,
  });
  const uploadBd = useMutation({
    mutationFn: async (img: { dataBase64: string; mimeType: string }) =>
      await api.uploadBackdrop({ itemId: item.id, dataBase64: img.dataBase64, mimeType: img.mimeType }),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: ["backdrop", item.id] });
    },
  });

  const suggestions = useMemo(() => {
    const scored = allItems
      .filter((o) => o.id !== item.id)
      .map((o) => {
        let score = 0;
        if (o.director && item.director && o.director === item.director) score += 3;
        score += o.genres.filter((g) => item.genres.includes(g)).length;
        return { o, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
    return scored.map((x) => x.o);
  }, [allItems, item]);

  // Sugestões FORA da lista: o botãozinho embaixo das sugestões do
  // próprio catálogo. Só busca quando Daniel abre a seção (e nunca
  // offline); o servidor monta a lista a partir da família da obra
  // no Wikidata, das recomendações do TMDB e de outras obras do
  // mesmo diretor, já sem nada que esteja no catálogo.
  const [showExternal, setShowExternal] = useState(false);
  const extQ = useQuery({
    queryKey: ["external-suggestions", item.id, lang],
    queryFn: () => api.getExternalSuggestions({ itemId: item.id, lang }),
    enabled: showExternal && !offline,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  // Tocar numa sugestão externa abre a MESMA prévia da pesquisa
  // (SuggestionPreview): a aba completa do título sugerido, com o
  // botão de adicionar à lista — não uma versão reduzida dela.
  const [extPreview, setExtPreview] = useState<Suggestion | null>(null);

  const agg = aggregate(item);
  const orderedScores = useMemo(() => {
    const order = scoreOrderFor(item);
    const idx = (src: string) => {
      const i = order.indexOf(src);
      return i === -1 ? 99 : i;
    };
    return [...item.scores].sort((a, b) => idx(a.source) - idx(b.source));
  }, [item]);

  // Anime: fill the English/romaji titles and the Kitsu score once,
  // when they are still missing.
  const animeInfoQ = useQuery({
    queryKey: ["anime-info", item.id],
    queryFn: () => api.getAnimeInfo({ itemId: item.id }),
    enabled: !item.manual && item.kind === "anime" && (!item.titleJp || !item.scores.some((s) => s.source === "Kitsu")),
    staleTime: Infinity,
    retry: false,
  });
  useEffect(() => {
    if (animeInfoQ.data) invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animeInfoQ.data]);
  const synopsis = synLang === "pt" ? (item.synopsisPt ?? item.synopsisEn) : (item.synopsisEn ?? item.synopsisPt);

  // The manual seal picker ("Classificação errada? Altere aqui") only
  // exists while the Brazilian rating is in doubt or incongruent —
  // conflicting editions, an unconfirmed rating, or nothing found.
  // A rating the research settled (or the user confirmed) shows no
  // picker at all.
  const ratingDoubtful =
    item.ageRatingState === "doubt" ||
    item.ageRatingState === "notfound" ||
    (item.ageRatingBr === null && item.ageRatingState === null);
  const sealButton = (v: number | null) => {
    const s = ageBadgeStyle(v, lang);
    const selected =
      item.ageRatingBr === v &&
      (v !== null || item.ageRatingState === "unreleased" || item.ageRatingState === "notfound");
    return (
      <button
        key={v === null ? "nc" : v}
        type="button"
        aria-pressed={selected}
        aria-label={v === null ? "Definir como sem classificação no Brasil (N/C)" : `Definir classificação: ${v === 0 ? "Livre" : `${v} anos`}`}
        onClick={() => {
          update.mutate({ id: item.id, ageRatingBr: v, ageRatingState: v === null ? "unreleased" : "ok" });
          setShowRatingPicker(false);
          setBrMsg(v === null ? "Você marcou: sem classificação no Brasil (selo N/C)." : `Você ajustou a classificação para ${v === 0 ? "Livre" : `${v} anos`}.`);
        }}
        className="tile-press flex h-11 w-11 items-center justify-center rounded-[6px] font-bold shadow"
        style={{
          backgroundColor: s.bg,
          color: s.fg,
          fontSize: v === null ? (lang === "en" ? 11 : 10) : 14,
          letterSpacing: v === null && lang !== "en" ? "-0.05em" : undefined,
          boxShadow: selected ? "0 0 0 2px var(--surface), 0 0 0 4.5px var(--gold)" : s.ring ? `inset 0 0 0 1.5px ${s.ring}` : undefined,
        }}
      >
        {s.label}
      </button>
    );
  };

  const saveRating = () => {
    const v = ratingText.trim() === "" ? null : Number(ratingText.replace(",", "."));
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 10)) return;
    if (v !== item.personalRating) update.mutate({ id: item.id, personalRating: v });
  };

  const dictation = () => {
    const rec = startDictation(
      lang,
      (text) => {
        const next = notes ? `${notes} ${text}` : text;
        setNotes(next);
        update.mutate({ id: item.id, notes: next });
        setListening(false);
      },
      () => setListening(false),
    );
    if (rec) setListening(true);
  };

  const statusBtn = (value: Item["status"], label: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={item.status === value}
      onClick={() => update.mutate({ id: item.id, status: value })}
      className={`flex-1 rounded-full px-2 py-2 text-[13px] font-medium ${item.status === value ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface)] text-[var(--dim)]"}`}
    >
      {label}
    </button>
  );

  // Title shown in this screen. Default: the name the work is known
  // by here (the official Brazilian title; when there is none, the
  // original itself). Tapping peeks at the other name — anime: the
  // other reading (EN ↔ romaji); films/series: the TRUE original
  // title, only when one was actually attested and it differs.
  const baseTitle = displayTitle(item, settings.animeTitleLang);
  const animeToggle = canToggleTitle(item);
  const origToggle =
    item.kind !== "anime" && trueOriginal !== null && trueOriginal.toLowerCase() !== baseTitle.toLowerCase();
  const shownTitle = titleAltShown
    ? animeToggle
      ? ((settings.animeTitleLang === "jp" ? item.titleEn : item.titleJp) ?? baseTitle)
      : (trueOriginal ?? baseTitle)
    : baseTitle;
  const metaOriginal = trueOriginal ?? item.originalTitle;
  // Gradient off: the header background is the real backdrop shown
  // sharp (blurring or darkening it would itself be a gradient) —
  // or, only when no database has a backdrop, the title's own
  // poster as the background (Daniel's rule: never an empty
  // header). No image treatment either way.
  return (
    <div className="detail-open fixed inset-0 overflow-y-auto bg-[var(--bg)]" style={{ zIndex }} role="dialog" aria-label={displayTitle(item, settings.animeTitleLang)}>
      <div className="relative">
        {sharpArt && (
          <div className="absolute inset-x-0 top-0 h-[19rem] overflow-hidden sm:h-[22rem]">
            <img src={headerArtSrc ?? ""} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              onClick={() => (posterArt ? setPosterFull(true) : setBackdropFull(true))}
              aria-label={`Ver a imagem de fundo de ${shownTitle} em tela cheia`}
              title="Ver a imagem de fundo em tela cheia"
              className="absolute inset-0 cursor-zoom-in"
            />
          </div>
        )}
        {settings.gradientEnabled && (backdropSrc ?? item.posterUrl) && (
          <div className="absolute inset-x-0 top-0 h-[26rem] overflow-hidden" aria-hidden>
            <img src={backdropSrc ?? item.posterUrl ?? ""} alt="" className="h-full w-full scale-125 object-cover opacity-45 blur-md" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/10 to-transparent" />
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(to bottom, transparent 30%, var(--bg) 97%)" }}
            />
            <div
              className="absolute inset-0"
              style={{ background: "linear-gradient(to right, var(--bg) 0%, transparent 16%, transparent 84%, var(--bg) 100%)" }}
            />
          </div>
        )}
        {settings.gradientEnabled && backdropSrc && (
          <button
            type="button"
            onClick={() => setBackdropFull(true)}
            aria-label={`Ver a imagem de fundo de ${shownTitle} em tela cheia`}
            title="Ver a imagem de fundo em tela cheia"
            className="absolute inset-x-0 top-0 h-[26rem] cursor-zoom-in"
          />
        )}
        <div className="relative mx-auto max-w-2xl px-4 pb-10 pt-safe">
          <div className="flex items-center justify-between py-3">
            <button type="button" onClick={onClose} aria-label="Voltar" className="rounded-full bg-[var(--surface)]/85 px-3.5 py-2 text-sm font-medium text-[var(--text)] backdrop-blur">
              ← Voltar
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowImageMenu((v) => !v)}
                aria-label="Trocar imagens: pôster ou capa de fundo"
                aria-expanded={showImageMenu}
                title="Trocar imagens"
                className="rounded-full bg-[var(--surface)]/85 p-2.5 text-[var(--text)] backdrop-blur"
              >
                <Import size={17} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => update.mutate({ id: item.id, favorite: !item.favorite })}
                aria-label={item.favorite ? "Remover dos favoritos" : "Marcar como favorito"}
                aria-pressed={item.favorite}
                className="rounded-full bg-[var(--surface)]/85 p-2.5 backdrop-blur"
              >
                <Heart size={17} className={item.favorite ? "text-[var(--gold)]" : "text-[var(--text)]"} fill={item.favorite ? "currentColor" : "none"} aria-hidden />
              </button>
              {confirmDelete ? (
                <span className="flex items-center gap-1.5 rounded-full bg-red-600/90 py-1 pl-3 pr-1 text-white backdrop-blur">
                  <span className="text-xs font-medium">Remover?</span>
                  <button type="button" onClick={() => del.mutate()} aria-label="Confirmar remoção" className="rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold">
                    Sim
                  </button>
                  <button type="button" onClick={() => setConfirmDelete(false)} aria-label="Cancelar remoção" className="rounded-full bg-white/20 px-2.5 py-1 text-xs">
                    Não
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Remover do catálogo"
                  className="rounded-full bg-[var(--surface)]/85 p-2.5 text-[var(--text)] backdrop-blur"
                >
                  <Trash2 size={17} aria-hidden />
                </button>
              )}
            </div>
          </div>

          {showImageMenu && (
            <div className="relative z-20 ml-auto mb-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl" role="menu" aria-label="Trocar imagens">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowImageMenu(false);
                  setArtPicker("poster");
                }}
                className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-[var(--surface2)]"
              >
                <span className="block text-sm font-semibold text-[var(--text)]">Trocar o pôster</span>
                <span className="block text-xs text-[var(--dim)]">Enviar uma imagem sua ou escolher uma sugerida online</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setShowImageMenu(false);
                  setArtPicker("backdrop");
                }}
                className="block w-full rounded-xl px-3 py-2.5 text-left hover:bg-[var(--surface2)]"
              >
                <span className="block text-sm font-semibold text-[var(--text)]">Trocar a capa de fundo</span>
                <span className="block text-xs text-[var(--dim)]">Enviar uma imagem sua ou escolher uma sugerida online</span>
              </button>
            </div>
          )}

          <div className="flex gap-4">
            <div className="detail-poster-in relative w-32 shrink-0 sm:w-40">
              {item.posterUrl ? (
                <button
                  type="button"
                  onClick={() => setPosterFull(true)}
                  aria-label={`Ver o pôster de ${item.title} em tela cheia`}
                  className="block w-full cursor-zoom-in"
                >
                  <img src={item.posterUrl} alt={`Capa de ${item.title}`} className="aspect-[2/3] w-full rounded-2xl object-cover shadow-xl" />
                </button>
              ) : (
                <div className="flex aspect-[2/3] w-full flex-col justify-between rounded-2xl p-3 shadow-xl" style={{ backgroundColor: titleColor(item.title) }}>
                  <span className="font-display text-base leading-snug text-white">{item.title}</span>
                  <span className="text-xs text-white/70">{item.year ?? ""}</span>
                </div>
              )}
              <AgeBadge age={item.ageRatingBr} corner={settings.badgeCorner} size={26} lang={lang} state={item.ageRatingState} />
              <input
                ref={posterRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Enviar pôster pessoal"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) upload.mutate(await fileToBase64(f));
                  setArtPicker(null);
                  e.target.value = "";
                }}
              />
              <input
                ref={backdropRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Enviar capa de fundo pessoal"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadBd.mutate(await fileToBase64(f));
                  setArtPicker(null);
                  e.target.value = "";
                }}
              />
            </div>
            {showScores &&
              createPortal(
                // Portal pela mesma razão da prévia das sugestões
                // externas: sem ele, a folha `fixed` nasce ancorada
                // no topo do conteúdo rolável do detalhe (a raiz
                // .detail-open mantém o transform da entrada) em vez
                // de ancorar na janela.
                <ScoresSheet scores={item.scores} order={scoreOrderFor(item)} onClose={() => setShowScores(false)} />,
                document.body,
              )}
            {posterFull && item.posterUrl &&
              createPortal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" aria-label={`Pôster de ${item.title} em tela cheia`}>
                  <button
                    type="button"
                    aria-label="Fechar pôster em tela cheia"
                    onClick={() => setPosterFull(false)}
                    className="absolute inset-0 cursor-zoom-out"
                  />
                  <img
                    src={item.posterUrl}
                    alt={`Pôster de ${item.title}`}
                    className="pointer-events-none relative max-h-full w-auto max-w-full rounded-lg object-contain shadow-2xl"
                  />
                  <button
                    type="button"
                    onClick={() => setPosterFull(false)}
                    aria-label="Fechar pôster em tela cheia"
                    className="absolute right-4 top-safe-offset-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
                  >
                    <X size={22} aria-hidden />
                  </button>
                  <p className="pointer-events-none absolute inset-x-0 bottom-safe-offset-4 px-4 text-center text-sm text-white/80">
                    {displayTitle(item, settings.animeTitleLang)}
                    {item.year ? ` · ${item.year}` : ""}
                  </p>
                </div>,
                document.body,
              )}
            {backdropFull && backdropSrc &&
              createPortal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" aria-label={`Imagem de fundo de ${item.title} em tela cheia`}>
                  <button
                    type="button"
                    aria-label="Fechar imagem de fundo em tela cheia"
                    onClick={() => setBackdropFull(false)}
                    className="absolute inset-0 cursor-zoom-out"
                  />
                  <img
                    src={backdropSrc}
                    alt={`Imagem de fundo de ${item.title}`}
                    className="pointer-events-none relative max-h-full w-auto max-w-full rounded-lg object-contain shadow-2xl"
                  />
                  <button
                    type="button"
                    onClick={() => setBackdropFull(false)}
                    aria-label="Fechar imagem de fundo em tela cheia"
                    className="absolute right-4 top-safe-offset-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
                  >
                    <X size={22} aria-hidden />
                  </button>
                  <p className="pointer-events-none absolute inset-x-0 bottom-safe-offset-4 px-4 text-center text-sm text-white/80">
                    {displayTitle(item, settings.animeTitleLang)}
                    {item.year ? ` · ${item.year}` : ""}
                    {" · imagem de fundo"}
                  </p>
                </div>,
                document.body,
              )}
            {shotFull &&
              createPortal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" aria-label={lang === "en" ? "Still full-screen" : "Imagem em tela cheia"}>
                  <button
                    type="button"
                    aria-label={lang === "en" ? "Close full-screen still" : "Fechar imagem em tela cheia"}
                    onClick={() => setShotFull(null)}
                    className="absolute inset-0 cursor-zoom-out"
                  />
                  <img
                    src={shotFull}
                    alt=""
                    className="pointer-events-none relative max-h-full w-auto max-w-full rounded-lg object-contain shadow-2xl"
                  />
                  <button
                    type="button"
                    onClick={() => setShotFull(null)}
                    aria-label={lang === "en" ? "Close full-screen still" : "Fechar imagem em tela cheia"}
                    className="absolute right-4 top-safe-offset-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur transition hover:bg-white/25"
                  >
                    <X size={22} aria-hidden />
                  </button>
                </div>,
                document.body,
              )}
            {artPicker &&
              createPortal(
                <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={lang === "en" ? "Choose image" : "Escolher imagem"}>
                  <button
                    type="button"
                    aria-label={lang === "en" ? "Close image picker" : "Fechar escolha de imagem"}
                    onClick={() => setArtPicker(null)}
                    className="absolute inset-0"
                  />
                  <div className="relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] p-4 pb-safe sm:rounded-3xl">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-display text-lg text-[var(--text)]">{lang === "en" ? "Choose image" : "Escolher imagem"}</h3>
                      <button
                        type="button"
                        onClick={() => setArtPicker(null)}
                        aria-label={lang === "en" ? "Close image picker" : "Fechar escolha de imagem"}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--text)]"
                      >
                        <X size={18} aria-hidden />
                      </button>
                    </div>
                    <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label={lang === "en" ? "Image kind" : "Tipo de imagem"}>
                      {(
                        [
                          { key: "poster", label: lang === "en" ? "Poster" : "Pôster" },
                          { key: "backdrop", label: lang === "en" ? "Backdrop" : "Fundo" },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.key}
                          type="button"
                          role="tab"
                          aria-selected={artPicker === t.key}
                          onClick={() => setArtPicker(t.key)}
                          className={`rounded-full py-2 text-sm font-semibold ${
                            artPicker === t.key ? "bg-[var(--surface)] text-[var(--text)] shadow" : "text-[var(--dim)]"
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => (artPicker === "poster" ? posterRef : backdropRef).current?.click()}
                      className="flex w-full items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-left"
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--gold)]">
                        <Upload size={18} aria-hidden />
                      </span>
                      <span>
                        <span className="block text-sm font-semibold text-[var(--text)]">{lang === "en" ? "Upload local" : "Enviar local"}</span>
                        <span className="block text-xs text-[var(--dim)]">
                          {artPicker === "poster"
                            ? lang === "en"
                              ? "Use an image from your files as the poster"
                              : "Usar uma imagem dos seus arquivos como pôster"
                            : lang === "en"
                              ? "Use an image from your files as the backdrop"
                              : "Usar uma imagem dos seus arquivos como fundo"}
                        </span>
                      </span>
                    </button>
                    {/* Daniel's ruling: once TMDB is synced, this bar
                        leaves the picker — it must not sit there in the
                        way. It only shows here while there is something
                        to do (no key / never synced); after the OK it
                        disappears and lives only in Ajustes, where the
                        key can be removed (desynced) later.
                        The synced state is read from the app SETTINGS
                        (already loaded with the catalog and persisted
                        server-side), NOT from the art-options query:
                        while a search was still loading, artQ.data was
                        undefined and the condition read that as "not
                        synced", so the sync bar flashed on top of
                        every search and only vanished when the posters
                        arrived. Settings know the sync from the start,
                        so a synced app just searches — no bar, ever. */}
                    {!(settings.tmdbKeySet && settings.tmdbSyncedAt > 0) && (
                      <div className="mt-4">
                        {tmdbPanelOpen ? (
                          <TmdbLinkPanel
                            lang={lang}
                            tmdbKeySet={settings.tmdbKeySet}
                            tmdbSyncedAt={settings.tmdbSyncedAt}
                            onSynced={() => {
                              void queryClient.invalidateQueries({ queryKey: ["art-options", item.id] });
                              void queryClient.invalidateQueries({ queryKey: ["backdrop", item.id] });
                              void queryClient.invalidateQueries({ queryKey: ["title-media", item.id, lang] });
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTmdbPanelOpen(true)}
                            aria-label={lang === "en" ? "Connect TMDB" : "Conectar TMDB"}
                            className="flex w-full items-center gap-3 rounded-2xl border border-[var(--gold)]/50 bg-[var(--gold)]/10 px-4 py-3 text-left"
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--gold)]" aria-hidden />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-bold text-[var(--text)]">
                                {lang === "en" ? "Connect TMDB" : "Conectar TMDB"}
                              </span>
                              <span className="block text-xs text-[var(--dim)]">
                                {lang === "en"
                                  ? "Connect to get more posters and backdrops"
                                  : "Conecte-se para ter mais pôsteres e fundos"}
                              </span>
                            </span>
                            <span className="shrink-0 text-lg leading-none text-[var(--gold)]" aria-hidden>
                              ›
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                    <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">
                      {artQ.data?.localOnly
                        ? lang === "en"
                          ? "Saved on this device"
                          : "Salvas neste aparelho"
                        : lang === "en"
                          ? "Suggested online"
                          : "Sugeridas online"}
                    </p>
                    {artQ.data?.pendingArt && (
                      <div className="mb-3" role="status">
                        <p className="text-xs text-[var(--dim)]">
                          {lang === "en"
                            ? "One source is taking longer — still checking it in the background; anything it finds appears here on its own."
                            : "Uma fonte está demorando — continuo consultando ela em segundo plano; o que ela achar aparece aqui sozinho."}
                        </p>
                        <div className="mt-1.5 h-0.5 w-full overflow-hidden rounded-full bg-[var(--surface2)]">
                          <div className="bg-progress-bar h-full w-1/3 rounded-full bg-[var(--gold)]" />
                        </div>
                      </div>
                    )}
                    {(() => {
                      const options = artQ.data ? (artPicker === "poster" ? artQ.data.posters : artQ.data.backdrops) : [];
                      const currentUrl = artPicker === "poster" ? item.posterUrl : backdropSrc;
                      if (artQ.isPending) {
                        return <p className="py-4 text-sm text-[var(--dim)]">{lang === "en" ? "Looking for options…" : "Buscando opções…"}</p>;
                      }
                      if (options.length === 0) {
                        return (
                          <p className="py-4 text-sm text-[var(--dim)]">
                            {lang === "en"
                              ? "No saved or online options for this title yet — the local upload above stays available."
                              : "Nenhuma opção salva ou online para este título por enquanto — o envio local acima continua disponível."}
                          </p>
                        );
                      }
                      return (
                        <div className={artPicker === "poster" ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
                          {options.map((o) => {
                            const isCurrent = currentUrl !== null && o.url === currentUrl;
                            return (
                              <button
                                key={o.key}
                                type="button"
                                disabled={setArt.isPending}
                                onClick={() => setArt.mutate({ which: artPicker, key: o.key })}
                                aria-label={
                                  isCurrent
                                    ? lang === "en"
                                      ? "Current image"
                                      : "Imagem atual"
                                    : lang === "en"
                                      ? "Use this suggested image"
                                      : "Usar esta imagem sugerida"
                                }
                                className={`relative block overflow-hidden rounded-xl ${isCurrent ? "ring-2 ring-[var(--gold)]" : ""}`}
                              >
                                <img
                                  src={o.url}
                                  alt=""
                                  loading="lazy"
                                  className={`w-full object-cover ${artPicker === "poster" ? "aspect-[2/3]" : "aspect-video"}`}
                                />
                                {isCurrent && (
                                  <span className="absolute left-1.5 top-1.5 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[11px] font-bold text-[var(--on-accent)]">
                                    {lang === "en" ? "Current" : "Atual"}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                </div>,
                document.body,
              )}
            <div className={`min-w-0 flex-1 pt-1 ${sharpArt ? "detail-art-text" : ""}`}>
              <div>
              {animeToggle || origToggle ? (
                <button
                  type="button"
                  onClick={() => setTitleAltShown((v) => !v)}
                  aria-label={
                    animeToggle
                      ? "Ver o outro nome deste anime (inglês ou japonês em romaji) — só nesta tela"
                      : "Ver o nome original deste título — só nesta tela"
                  }
                  title="Toque para ver o outro nome — só nesta tela"
                  className="name-toggle font-display text-left text-2xl leading-tight text-[var(--text)] underline decoration-dotted decoration-[var(--gold)]/70 underline-offset-4 sm:text-3xl"
                >
                  {shownTitle}
                </button>
              ) : (
                <h2 className="font-display text-2xl leading-tight text-[var(--text)] sm:text-3xl">{shownTitle}</h2>
              )}
              <p className="mt-1 text-sm text-[var(--dim)]">
                {item.year ?? ""}
                {item.endYear ? `–${item.endYear}` : ""}
                {item.runtimeMin ? ` · ${item.runtimeMin} min` : ""}
                {metaOriginal && metaOriginal !== baseTitle && metaOriginal !== shownTitle ? ` · ${metaOriginal}` : ""}
              </p>
              {item.director && (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Direção:{" "}
                  {splitPeople(item.director).map((name, i) => (
                    <span key={name}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => onPerson(name, "director")}
                        aria-label={`Ver obras de ${name} na direção`}
                        className="person-link rounded font-medium text-[var(--text)] underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {name}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              {item.writers.length > 0 && (
                <p className="mt-1 text-sm text-[var(--dim)]">
                  Roteiro:{" "}
                  {item.writers.slice(0, 3).map((name, i) => (
                    <span key={name}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => onPerson(name, "writer")}
                        aria-label={`Ver obras de ${name} no roteiro`}
                        className="person-link rounded font-medium text-[var(--text)] underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {name}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              {item.castNames.length > 0 && (
                <p className="mt-1 line-clamp-2 text-sm text-[var(--dim)]">
                  Elenco:{" "}
                  {item.castNames.slice(0, 4).map((name, i) => (
                    <span key={name}>
                      {i > 0 && ", "}
                      <button
                        type="button"
                        onClick={() => onPerson(name, "actor")}
                        aria-label={`Ver obras de ${name} no elenco`}
                        className="person-link rounded font-medium text-[var(--text)] underline decoration-[var(--gold)]/60 underline-offset-2"
                      >
                        {name}
                      </button>
                    </span>
                  ))}
                </p>
              )}
              </div>
              <div className="mt-3 flex items-center gap-2">
                <label className="flex items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5">
                  <Star size={15} className="text-[var(--gold)]" fill="currentColor" aria-hidden />
                  <input
                    aria-label="Sua nota, de 0 a 10"
                    value={ratingText}
                    onChange={(e) => setRatingText(e.target.value)}
                    onBlur={saveRating}
                    inputMode="decimal"
                    placeholder="—"
                    className="w-12 bg-transparent text-center text-base font-bold text-[var(--gold)] outline-none"
                  />
                  <span className="text-xs text-[var(--dim)]">sua nota</span>
                </label>
                {agg !== null && (
                  <button
                    type="button"
                    onClick={() => setShowScores(true)}
                    aria-label="Ver as notas em todos os sistemas de avaliação"
                    className="rounded-xl bg-[var(--surface)] px-2.5 py-2 text-xs text-[var(--dim)]"
                  >
                    geral <strong className="text-sm text-[var(--gold)]">{agg}</strong>/100 · ver todas
                  </button>
                )}
              </div>
            </div>
          </div>

          {orderedScores.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2" aria-label="Notas dos sites">
              {orderedScores.map((s) => (
                <span key={s.source} className="flex items-baseline gap-1.5 rounded-xl bg-[var(--surface)] px-3 py-2">
                  <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{s.source}</span>
                  <span className="text-base font-bold text-[var(--text)]">{s.display.replace(".", ",")}</span>
                </span>
              ))}
            </div>
          )}

          {!offline && (
            <section aria-label="Onde assistir no Brasil" className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Onde assistir · Brasil</h3>
                <button
                  type="button"
                  disabled={watchQ.isFetching}
                  onClick={() => void api.getWatchProviders({ itemId: item.id, force: true }).then(() => watchQ.refetch())}
                  aria-label="Atualizar onde assistir"
                  className="text-xs font-medium text-[var(--gold)] disabled:opacity-50"
                >
                  {watchQ.isFetching ? "Buscando…" : "Atualizar"}
                </button>
              </div>
              {watchQ.isPending ? (
                <p className="text-sm text-[var(--dim)]">Procurando onde está disponível…</p>
              ) : watchQ.data && watchQ.data.found ? (
                <div className="space-y-3">
                  {(watchQ.data.subscription.length > 0 || watchQ.data.free.length > 0) && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Streaming por assinatura</p>
                      <div className="flex flex-wrap gap-1.5">
                        {watchQ.data.subscription.map((p) => (
                          <span key={p} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]">{p}</span>
                        ))}
                        {watchQ.data.free.map((p) => (
                          <span key={p} className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]">
                            {p} <span className="text-[var(--gold)]">· grátis</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {(watchQ.data.rent.length > 0 || watchQ.data.buy.length > 0) && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Aluguel ou compra</p>
                      <div className="flex flex-wrap gap-1.5">
                        {[...new Set([...watchQ.data.rent, ...watchQ.data.buy])].map((p) => (
                          <span key={p} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]">{p}</span>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-[var(--dim)]">
                    Disponibilidade pesquisada no Brasil
                    {watchQ.data.fetchedAt ? ` em ${new Date(watchQ.data.fetchedAt).toLocaleDateString("pt-BR")}` : ""} — catálogos mudam sem aviso.
                    {watchQ.data.sourceUrl && (
                      <>
                        {" "}
                        <a href={watchQ.data.sourceUrl} target="_blank" rel="noreferrer" className="font-medium text-[var(--gold)] underline">
                          Ver no JustWatch
                        </a>
                      </>
                    )}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-[var(--dim)]">Não encontrei disponibilidade confirmada no Brasil por enquanto — toque em Atualizar para pesquisar de novo.</p>
              )}
            </section>
          )}

          <div className="mt-5 flex gap-2" role="group" aria-label="Lista">
            {statusBtn("soon", "Assistir em breve")}
            {statusBtn("watched", "Assistido")}
            {statusBtn("someday", "Assistir um dia")}
          </div>
          <div className="mt-3">
            <button
              type="button"
              aria-expanded={showCollPicker}
              onClick={() => setShowCollPicker((v) => !v)}
              className="flex items-center gap-2 rounded-full bg-[var(--surface)] px-3.5 py-2 text-[13px] font-medium text-[var(--text)]"
            >
              <Layers size={14} className="text-[var(--gold)]" aria-hidden />
              {lang === "en" ? "Add to a collection" : "Adicionar a uma coleção"}
              <ChevronDown size={14} className={`text-[var(--dim)] transition ${showCollPicker ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {showCollPicker && (
              <div className="view-enter mt-2 rounded-2xl bg-[var(--surface)] p-2">
                {storedCollections.length === 0 && (
                  <p className="px-2 py-1.5 text-sm text-[var(--dim)]">
                    {lang === "en"
                      ? "You have no collections yet — create the first one below, with this title inside."
                      : "Você ainda não tem coleções — crie a primeira aqui embaixo, já com este título dentro."}
                  </p>
                )}
                {storedCollections.map((c) => {
                  const inside = c.itemIds.includes(item.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={inside}
                      aria-label={
                        inside
                          ? lang === "en"
                            ? `Remove from collection ${c.name}`
                            : `Remover da coleção ${c.name}`
                          : lang === "en"
                            ? `Add to collection ${c.name}`
                            : `Adicionar à coleção ${c.name}`
                      }
                      onClick={() =>
                        setCollItems.mutate({
                          collectionId: c.id,
                          itemIds: inside ? c.itemIds.filter((x) => x !== item.id) : [...c.itemIds, item.id],
                        })
                      }
                      className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left"
                    >
                      <span className={`min-w-0 flex-1 truncate text-sm ${inside ? "font-semibold text-[var(--gold)]" : "text-[var(--text)]"}`}>
                        {c.name}
                      </span>
                      <span className="text-xs text-[var(--dim)]">
                        {c.itemIds.length} {c.itemIds.length === 1 ? (lang === "en" ? "title" : "título") : lang === "en" ? "titles" : "títulos"}
                      </span>
                      {inside && <Check size={15} className="shrink-0 text-[var(--gold)]" aria-hidden />}
                    </button>
                  );
                })}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCollName.trim()) {
                      setCollError(lang === "en" ? "Give the new collection a name." : "Dê um nome para a nova coleção.");
                      return;
                    }
                    setCollError(null);
                    createColl.mutate({ name: newCollName.trim(), kind: "saga", itemIds: [item.id] });
                  }}
                  className="mt-1 flex items-center gap-2 border-t border-[var(--border)]/60 px-1 pb-1 pt-2.5"
                >
                  <input
                    {...FIELDS.createCollection.name}
                    aria-label={lang === "en" ? "Name of the new collection" : "Nome da nova coleção"}
                    value={newCollName}
                    onChange={(e) => setNewCollName(e.target.value)}
                    placeholder={lang === "en" ? "New collection…" : "Nova coleção…"}
                    className="min-w-0 flex-1 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm text-[var(--text)] outline-none"
                  />
                  <button type="submit" disabled={createColl.isPending} className="shrink-0 rounded-full bg-[var(--gold)] px-3.5 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50">
                    {lang === "en" ? "Create" : "Criar"}
                  </button>
                </form>
                {collError && <p className="px-2 pt-1 text-xs text-red-400">{collError}</p>}
              </div>
            )}
          </div>
          {item.status === "watched" && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--surface)] px-3 py-2.5">
              <span className="text-sm text-[var(--dim)]">Assistido em</span>
              <input
                type="date"
                aria-label="Data em que assistiu"
                value={item.watchedDate ?? ""}
                onChange={(e) => update.mutate({ id: item.id, watchedDate: e.target.value || null })}
                className="rounded-lg bg-[var(--surface2)] px-2 py-1.5 text-sm text-[var(--text)]"
              />
              <button
                type="button"
                aria-pressed={item.watchedDate === null}
                onClick={() => update.mutate({ id: item.id, watchedDate: null })}
                className={`rounded-full px-3 py-1.5 text-[13px] ${item.watchedDate === null ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)] font-medium text-[var(--dim)]"}`}
              >
                Não sei a data
              </button>
              {item.watchedDate === null && <span className="text-xs text-[var(--dim)]">Tudo bem — fica marcado como assistido, sem data.</span>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-2 text-sm text-[var(--dim)]">
              Classificação BR
              {(item.ageRatingBr !== null || item.ageRatingState === "unreleased" || item.ageRatingState === "notfound") && (
                <span
                  className="flex h-[26px] w-[26px] items-center justify-center rounded-[5px] font-bold"
                  style={{
                    backgroundColor: ageBadgeStyle(item.ageRatingBr, lang).bg,
                    color: ageBadgeStyle(item.ageRatingBr, lang).fg,
                    fontSize: item.ageRatingBr === null ? (lang === "en" ? 10 : 9) : 13,
                    letterSpacing: item.ageRatingBr === null && lang !== "en" ? "-0.06em" : undefined,
                    boxShadow: ageBadgeStyle(item.ageRatingBr, lang).ring ? `inset 0 0 0 1.5px ${ageBadgeStyle(item.ageRatingBr, lang).ring}` : undefined,
                  }}
                >
                  {ageBadgeStyle(item.ageRatingBr, lang).label}
                </span>
              )}
            </span>
            {!item.manual && (
            <button
              type="button"
              disabled={brBusy}
              onClick={async () => {
                setBrBusy(true);
                setBrMsg(null);
                try {
                  const r = await api.fetchBrRating({ itemId: item.id });
                  const fmt = r.rating === 0 ? "Livre" : `${r.rating} anos`;
                  if (r.state === "ok" && r.rating !== null) setBrMsg(`Classificação brasileira encontrada: ${fmt}.`);
                  else if (r.state === "doubt" && r.rating !== null) setBrMsg(`As fontes divergem entre edições — ficou a mais atual: ${fmt}. Se não for a certa, toque em “Classificação errada? Altere aqui”.`);
                  else if (r.state === "doubt") setBrMsg("A pesquisa ficou em dúvida e não confirmou o selo — você pode escolher o selo certo em “Classificação errada? Altere aqui”.");
                  else if (r.state === "unreleased") setBrMsg("As fontes indicam que esta obra não foi lançada no Brasil — por isso o selo N/C.");
                  else setBrMsg("Não encontrei a classificação brasileira em nenhuma fonte — o selo N/C fica por enquanto. Se você souber o certo, altere em “Classificação errada? Altere aqui”.");
                  invalidate();
                } catch {
                  setBrMsg("A busca falhou agora. Tente de novo em instantes.");
                }
                setBrBusy(false);
              }}
              className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)] disabled:opacity-50"
            >
              {brBusy ? "Buscando…" : "Buscar classificação BR"}
            </button>
            )}
            {ratingDoubtful && (
              <button
                type="button"
                aria-expanded={showRatingPicker}
                onClick={() => setShowRatingPicker((v) => !v)}
                className="text-[13px] font-medium text-[var(--gold)] underline underline-offset-2"
              >
                Classificação errada? Altere aqui
              </button>
            )}
          </div>
          {ratingDoubtful && showRatingPicker && (
            <div className="mt-2 rounded-2xl bg-[var(--surface)] p-3">
              <p className="mb-2 text-xs text-[var(--dim)]">Toque no selo correto — a troca vale na hora e fica salva:</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Escolher o selo da classificação indicativa brasileira">
                {([0, 6, 10, 12, 14, 16, 18] as const).map((v) => sealButton(v))}
                {sealButton(null)}
              </div>
            </div>
          )}
          {!brMsg && item.ageRatingState === "doubt" && item.ageRatingBr !== null && (
            <p className="mt-2 text-xs text-[var(--dim)]">As fontes divergem sobre o selo brasileiro deste título (edições diferentes têm classificações diferentes). Está valendo o da edição mais atual.</p>
          )}
          {!brMsg && item.ageRatingState === "doubt" && item.ageRatingBr === null && (
            <p className="mt-2 text-xs text-[var(--dim)]">A classificação brasileira deste título está em dúvida: a pesquisa não confirmou o selo — por isso ele não mostra N/C. O selo N/C é só para obras que com certeza não saíram no Brasil.</p>
          )}
          {!brMsg && item.ageRatingState === "notfound" && (
            <p className="mt-2 text-xs text-[var(--dim)]">Nenhuma fonte trouxe a classificação brasileira desta obra — o selo N/C fica até ela aparecer. Se você souber o selo certo, altere acima.</p>
          )}
          {!brMsg && item.ageRatingState === "unreleased" && (
            <p className="mt-2 text-xs text-[var(--dim)]">
              {lang === "en"
                ? "Not rated — this title has no local age rating; that is the “NR” badge on the cover."
                : "Sem classificação no Brasil — este título não tem classificação indicativa brasileira; é o selo “N/C” na capa."}
            </p>
          )}
          {!brMsg && !item.manual && item.ageRatingBr === null && item.ageRatingState === null && (
            <p className="mt-2 text-xs text-[var(--dim)]">A classificação brasileira deste título ainda não foi pesquisada — use “Buscar classificação BR”.</p>
          )}
          {!brMsg && item.manual && item.ageRatingBr === null && (
            <p className="mt-2 text-xs text-[var(--dim)]">Cadastro manual: sem classificação chutada. Se quiser um selo, escolha em “Classificação errada? Altere aqui”.</p>
          )}
          {brMsg && <p className="mt-2 text-xs text-[var(--dim)]">{brMsg}</p>}

          {synopsis && (
            <div className="mt-5">
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Sinopse</h3>
                <button
                  type="button"
                  onClick={() => setSynLang(synLang === "pt" ? "en" : "pt")}
                  aria-label="Alternar idioma da sinopse"
                  className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]"
                >
                  {synLang === "pt" ? "PT · ver em EN" : "EN · ver em PT"}
                </button>
              </div>
              <p className="text-[15px] leading-relaxed text-[var(--text)]">{synopsis}</p>
            </div>
          )}

          <div className="mt-5">
            <button
              type="button"
              onClick={() => setShowTags(!showTags)}
              aria-expanded={showTags}
              aria-label="Mostrar gêneros e categorias"
              className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]"
            >
              <Tag size={14} aria-hidden /> Gêneros e categorias
            </button>
            {showTags && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.genres.map((g) => (
                  <span key={g} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--text)]">{GENRES_PT[g] ?? g}</span>
                ))}
                {item.animType && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">{item.animType}</span>}
                {item.seriesFormat && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">{item.seriesFormat}</span>}
                {item.dramaKind && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">{item.dramaKind === "novela" ? "Novela" : "Dorama"}</span>}
                {item.specialKind && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">{item.specialKind === "standup" ? "Stand-up" : "Infantil"}</span>}
                {isShortFilm(item) && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">Curta-metragem</span>}
                {item.kind === "anime" && item.animeDemographic && <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--gold)]">{item.animeDemographic}</span>}
                {item.kind === "anime" && item.animeThemes.map((th) => (
                  <span key={th} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--text)]">{th}</span>
                ))}
                {item.countries.map((c) => (
                  <span key={c} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--text)]">{countryLabel(c)}</span>
                ))}
              </div>
            )}
          </div>

          {item.kind !== "film" && (
            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Temporadas e episódios</h3>
              <SeriesEpisodes key={item.id} item={item} />
            </div>
          )}

          <CastSection item={item} onPerson={onPerson} />

          <ClassificationEditor item={item} onUpdate={(patch) => update.mutate({ id: item.id, ...patch })} />

          <div className="mt-6">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Minhas notas</h3>
              <button
                type="button"
                onClick={dictation}
                aria-label="Ditar nota por voz"
                aria-pressed={listening}
                className={`rounded-full p-2 ${listening ? "bg-red-500 text-white" : "bg-[var(--surface)] text-[var(--text)]"}`}
              >
                <Mic size={15} aria-hidden />
              </button>
            </div>
            <textarea
              {...FIELDS.updateItem.notes}
              ref={notesRef}
              aria-label="Suas notas pessoais sobre este título"
              value={notes}
              rows={Math.min(8, Math.max(1, notes.split("\n").length + Math.floor(notes.length / 60)))}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => {
                if (notes !== item.notes) update.mutate({ id: item.id, notes });
              }}
              placeholder="Como a atriz atua, como o diretor fotografa uma cena… toque e escreva, ou dite no microfone."
              className="w-full rounded-2xl bg-[var(--surface)] p-3 text-sm leading-relaxed text-[var(--text)] outline-none"
            />
          </div>

          {mediaQ.isPending && !offline && (
            <p className="mt-7 flex items-center gap-2 text-sm text-[var(--dim)]" role="status">
              <Video size={14} className="animate-pulse" aria-hidden />
              {lang === "en"
                ? "Finding the trailer and the stills — checking that each video is still live…"
                : "Procurando o trailer e as imagens — conferindo se cada vídeo continua no ar…"}
            </p>
          )}
          {mediaQ.data && (mediaQ.data.trailers.length > 0 || mediaQ.data.screenshots.length > 0) && (() => {
            const trailers = mediaQ.data.trailers;
            const active = trailers[Math.min(trailerIdx, Math.max(0, trailers.length - 1))];
            const trailerLabel = (l: string) =>
              l === "legendado"
                ? lang === "en"
                  ? "Subtitled trailer"
                  : "Trailer legendado"
                : l === "dublado"
                  ? lang === "en"
                    ? "Dubbed trailer"
                    : "Trailer dublado"
                  : lang === "en"
                    ? "Official trailer"
                    : "Trailer oficial";
            const hasVideo = trailers.length > 0;
            const hasImages = mediaQ.data.screenshots.length > 0;
            // Com os dois tipos de mídia, os botões Imagens e Vídeo
            // alternam a seção; com um tipo só, ele aparece direto.
            const showTab: "video" | "images" = hasVideo && hasImages ? mediaTab : hasVideo ? "video" : "images";
            return (
              <div className="mt-7">
                <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
                  {lang === "en" ? "Trailer & stills" : "Trailer e imagens"}
                </h3>
                {hasVideo && hasImages && (
                  <div className="mb-3 flex gap-1.5" role="group" aria-label={lang === "en" ? "Choose media" : "Escolher mídia"}>
                    <button
                      type="button"
                      aria-pressed={showTab === "images"}
                      onClick={() => setMediaTab("images")}
                      className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${showTab === "images" ? "bg-[var(--gold)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--text)]"}`}
                    >
                      {lang === "en" ? "Images" : "Imagens"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={showTab === "video"}
                      onClick={() => setMediaTab("video")}
                      className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${showTab === "video" ? "bg-[var(--gold)] text-[var(--on-accent)]" : "bg-[var(--surface2)] text-[var(--text)]"}`}
                    >
                      {lang === "en" ? "Video" : "Vídeo"}
                    </button>
                  </div>
                )}
                {active && showTab === "video" && (
                  <div>
                    <div className="relative">
                    {trailerPlaying ? (
                      <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
                        <iframe
                          src={`${active.embedUrl}?autoplay=1&rel=0`}
                          title={trailerLabel(active.label)}
                          className="h-full w-full"
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          allowFullScreen
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setTrailerPlaying(true)}
                        aria-label={`${lang === "en" ? "Play" : "Assistir"}: ${trailerLabel(active.label)}`}
                        className="relative block aspect-video w-full overflow-hidden rounded-2xl bg-black text-left"
                      >
                        {active.thumbUrl ? (
                          <img src={active.thumbUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-90" />
                        ) : (
                          <span className="absolute inset-0" style={{ backgroundColor: titleColor(item.title) }} aria-hidden />
                        )}
                        <span className="absolute inset-0 flex items-center justify-center">
                          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
                            <Play size={24} aria-hidden />
                          </span>
                        </span>
                        <span className="absolute bottom-2 left-3 text-xs font-semibold text-white [text-shadow:0_1px_4px_rgb(0_0_0/0.8)]">
                          {trailerLabel(active.label)}
                        </span>
                      </button>
                    )}
                    {trailers.length > 1 && (
                      <div
                        className="absolute right-2 top-2 z-10 flex gap-0.5 rounded-full bg-black/55 p-0.5 shadow-lg backdrop-blur-sm"
                        role="group"
                        aria-label={lang === "en" ? "Trailer version" : "Versão do trailer"}
                      >
                        {trailers.map((t, i) => (
                          <button
                            key={t.videoId}
                            type="button"
                            aria-pressed={i === Math.min(trailerIdx, trailers.length - 1)}
                            aria-label={trailerLabel(t.label)}
                            onClick={() => {
                              setTrailerIdx(i);
                              setTrailerPlaying(false);
                            }}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight ${
                              i === Math.min(trailerIdx, trailers.length - 1)
                                ? "bg-[var(--gold)] text-[#171205]"
                                : "text-white/85"
                            }`}
                          >
                            {t.label === "legendado"
                              ? lang === "en"
                                ? "Subtitled"
                                : "Legendado"
                              : t.label === "dublado"
                                ? lang === "en"
                                  ? "Dubbed"
                                  : "Dublado"
                                : lang === "en"
                                  ? "Official"
                                  : "Oficial"}
                          </button>
                        ))}
                      </div>
                    )}
                    </div>
                    <a
                      href={active.watchUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-sm font-semibold text-[var(--gold)]"
                    >
                      {lang === "en" ? "Watch on YouTube" : "Assistir no YouTube"}
                    </a>
                  </div>
                )}
                {hasImages && showTab === "images" && (
                  <div className="grid grid-cols-2 gap-2">
                    {mediaQ.data.screenshots.map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setShotFull(u)}
                        aria-label={lang === "en" ? "View still full-screen" : "Ver imagem em tela cheia"}
                        className="block overflow-hidden rounded-xl"
                      >
                        <img src={u} alt="" className="aspect-video w-full object-cover" loading="lazy" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {suggestions.length > 0 && (
            <div className="mt-7">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Sugestões da sua lista</h3>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                {suggestions.map((s) => (
                  <PosterTile key={s.id} item={s} mode="poster" badgeCorner={settings.badgeCorner} animeTitleLang={settings.animeTitleLang} lang={lang} onOpen={() => onOpen(s)} />
                ))}
              </div>
            </div>
          )}

          {!offline && (
            <div className="mt-7">
              <button
                type="button"
                onClick={() => setShowExternal((v) => !v)}
                aria-expanded={showExternal}
                aria-label={lang === "en" ? "Toggle suggestions outside my list" : "Mostrar ou ocultar sugestões fora da minha lista"}
                className="name-toggle flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]"
              >
                <span>{lang === "en" ? "Suggestions outside my list" : "Sugestões fora da minha lista"}</span>
                <ChevronDown size={15} aria-hidden className={`shrink-0 transition-transform ${showExternal ? "rotate-180" : ""}`} />
              </button>
              {showExternal && (
                <div className="mt-3">
                  {extQ.isPending && (
                    <p className="text-sm text-[var(--dim)]" role="status">
                      {lang === "en" ? "Looking for suggestions in the databases…" : "Buscando sugestões nos bancos de dados…"}
                    </p>
                  )}
                  {extQ.isError && (
                    <p className="text-sm text-[var(--dim)]">
                      {lang === "en" ? "I couldn't fetch suggestions right now." : "Não consegui buscar as sugestões agora."}
                    </p>
                  )}
                  {extQ.data && extQ.data.suggestions.length === 0 && (
                    <p className="text-sm text-[var(--dim)]">
                      {lang === "en"
                        ? "No suggestions outside your list for this title right now."
                        : "Não encontrei sugestões fora da sua lista para este título agora."}
                    </p>
                  )}
                  {extQ.data && extQ.data.suggestions.length > 0 && (
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                      {extQ.data.suggestions.map((s) => {
                        const shown = suggestionLocalTitle(s) ?? s.title;
                        return (
                          <button
                            key={s.sourceKey}
                            type="button"
                            onClick={() => setExtPreview(s)}
                            aria-label={`${shown}${s.year ? `, ${s.year}` : ""}`}
                            className="tile-press group relative block w-full overflow-hidden rounded-xl bg-[var(--surface2)] text-left shadow-sm"
                          >
                            <span className="relative block aspect-[2/3] w-full">
                              {s.posterUrl ? (
                                <img src={s.posterUrl} alt={`Capa de ${s.title}`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                              ) : (
                                <span className="absolute inset-0 flex flex-col justify-between p-3" style={{ backgroundColor: titleColor(s.title) }}>
                                  <span className="font-display text-sm leading-snug text-white/95">{shown}</span>
                                  <span className="text-xs text-white/70">{s.year ?? ""}</span>
                                </span>
                              )}
                            </span>
                            <span className="block px-2 py-1.5">
                              <span className="block truncate text-[13px] font-medium leading-tight text-[var(--text)]">{shown}</span>
                              <span className="block text-xs text-[var(--dim)]">{s.year ?? ""}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {extPreview &&
        createPortal(
          // Portal obrigatório — a MESMA armadilha do pôster em tela
          // cheia (v7): a raiz do detalhe (.detail-open) mantém o
          // transform da animação de entrada para sempre (fill both),
          // e um ancestral com transform vira a caixa de referência
          // dos descendentes `fixed` — a prévia nascia ancorada no
          // TOPO do conteúdo rolável do detalhe, longe da vista de
          // quem tocou na sugestão lá embaixo: o toque fazia o efeito
          // de clique e a prévia "não abria". No <body>, o `fixed`
          // volta a ser a janela. As folhas que a prévia abre por
          // dentro (obras da pessoa, notas) vão junto no portal.
          <SuggestionPreview
            key={extPreview.sourceKey}
            suggestion={extPreview}
            lang={lang}
            items={allItems}
            headerLabel={lang === "en" ? "Outside your list" : "Fora da sua lista"}
            backLabel={lang === "en" ? "Back to the title" : "Voltar ao título"}
            zIndex={zIndex + 10}
            onClose={() => setExtPreview(null)}
            onOpenItem={(it) => {
              setExtPreview(null);
              onOpen(it);
            }}
            onAdded={(it) => {
              invalidate();
              void queryClient.invalidateQueries({ queryKey: ["external-suggestions", item.id, lang] });
              setExtPreview(null);
              onOpen(it);
            }}
          />,
          document.body,
        )}
    </div>
  );
}

function ClassificationEditor({
  item,
  onUpdate,
}: {
  item: Item;
  onUpdate: (patch: Partial<Parameters<typeof api.updateItem>[0]>) => void;
}) {
  const selectCls = "rounded-lg bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--text)]";
  const labelCls = "flex items-center gap-2 text-sm text-[var(--dim)]";
  return (
    <details className="mt-5 rounded-2xl bg-[var(--surface)] p-3">
      <summary className="cursor-pointer text-sm font-medium text-[var(--text)]">Classificar este título</summary>
      <div className="mt-3 flex flex-wrap gap-3">
        {(item.kind === "film" || item.kind === "series") && item.genres.includes("Animation") || item.animType ? (
          <label className={labelCls}>
            Técnica de animação
            <select aria-label="Técnica de animação" className={selectCls} value={item.animType ?? ""} onChange={(e) => onUpdate({ animType: e.target.value || null })}>
              <option value="">—</option>
              {ANIM_TYPES.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
        ) : null}
        {item.kind === "film" && !item.genres.includes("Animation") && (
          <label className={labelCls}>
            É animação?
            <select aria-label="Técnica de animação" className={selectCls} value={item.animType ?? ""} onChange={(e) => onUpdate({ animType: e.target.value || null })}>
              <option value="">Não / —</option>
              {ANIM_TYPES.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </label>
        )}
        <label className={labelCls}>
          Categoria especial
          <select
            aria-label="Categoria especial: stand-up ou infantil"
            className={selectCls}
            value={item.specialKind ?? ""}
            onChange={(e) => onUpdate({ specialKind: (e.target.value || null) as "standup" | "kids" | null })}
          >
            <option value="">—</option>
            <option value="standup">Stand-up</option>
            <option value="kids">Infantil</option>
          </select>
        </label>
        {item.kind === "film" && (
          <label className={labelCls}>
            Curta-metragem
            <select
              aria-label="É curta-metragem"
              className={selectCls}
              value={item.shortOverride ?? ""}
              onChange={(e) => onUpdate({ shortOverride: (e.target.value || null) as "yes" | "no" | null })}
            >
              <option value="">Automático (pela duração)</option>
              <option value="yes">É curta</option>
              <option value="no">Não é curta</option>
            </select>
          </label>
        )}
        {item.kind === "series" && (
          <>
            <label className={labelCls}>
              Formato
              <select aria-label="Formato da série" className={selectCls} value={item.seriesFormat ?? ""} onChange={(e) => onUpdate({ seriesFormat: e.target.value || null })}>
                <option value="">—</option>
                {SERIES_FORMATS.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Status
              <select aria-label="Status da série" className={selectCls} value={item.seriesStatus ?? ""} onChange={(e) => onUpdate({ seriesStatus: e.target.value || null })}>
                <option value="">—</option>
                {SERIES_STATUSES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Novela/Dorama
              <select
                aria-label="É novela ou dorama"
                className={selectCls}
                value={item.dramaKind ?? ""}
                onChange={(e) => onUpdate({ dramaKind: (e.target.value || null) as "novela" | "dorama" | null })}
              >
                <option value="">Não é</option>
                <option value="novela">Novela</option>
                <option value="dorama">Dorama</option>
              </select>
            </label>
          </>
        )}
        {item.kind === "anime" && (
          <>
            <label className={labelCls}>
              Origem
              <select aria-label="Origem do anime" className={selectCls} value={item.animeOrigin ?? ""} onChange={(e) => onUpdate({ animeOrigin: e.target.value || null })}>
                <option value="">—</option>
                {ANIME_ORIGINS.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Público
              <select aria-label="Público do anime" className={selectCls} value={item.animeDemographic ?? ""} onChange={(e) => onUpdate({ animeDemographic: e.target.value || null })}>
                <option value="">—</option>
                {ANIME_DEMOGRAPHICS.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Tipo
              <select aria-label="Tipo do anime" className={selectCls} value={item.animeType ?? ""} onChange={(e) => onUpdate({ animeType: e.target.value || null })}>
                <option value="">—</option>
                {ANIME_TYPES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <div className="w-full">
              <p className="mb-1 text-sm text-[var(--dim)]">Temas</p>
              <div className="flex flex-wrap gap-1.5">
                {ANIME_THEMES.map((th) => {
                  const active = item.animeThemes.includes(th);
                  return (
                    <button
                      key={th}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onUpdate({ animeThemes: active ? item.animeThemes.filter((x) => x !== th) : [...item.animeThemes, th] })}
                      className={`rounded-full px-2.5 py-1 text-xs ${active ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`}
                    >
                      {th}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </details>
  );
}

function CollectionDeleteButton({ name, onDelete }: { name: string; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <span className="flex shrink-0 items-center gap-1">
        <button type="button" onClick={onDelete} aria-label={`Confirmar exclusão da coleção ${name}`} className="rounded-full bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
          Excluir
        </button>
        <button type="button" onClick={() => setConfirming(false)} aria-label="Cancelar exclusão" className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs text-[var(--text)]">
          Não
        </button>
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Excluir coleção ${name}`}
      onClick={() => setConfirming(true)}
      className="shrink-0 rounded-full p-2 text-[var(--dim)]"
    >
      <Trash2 size={15} aria-hidden />
    </button>
  );
}

// ---------------- Collections ----------------

// dev68: a exibicao de Colecoes (Lista/Pasta/Carrossel + P/M/G) sobe
// para a fonte. A chave guardada e a MESMA que a camada Dev sempre
// usou (lumiere-apk-v1 -> collView), para a escolha do Daniel nao se
// perder; a camada agora so le para desenhar sugestoes/tipos na mesma
// anatomia (dev69 porta o resto e limpa a camada).
type CollLayout = "lista" | "pasta" | "carrossel";
type CollSize = "small" | "medium" | "large";
type CollView = { layout: CollLayout; size: CollSize };
function readCollView(): CollView {
  try {
    const raw = window.localStorage.getItem("lumiere-apk-v1");
    const o = raw ? JSON.parse(raw) : null;
    const v = o && typeof o === "object" ? o.collView : null;
    return {
      layout: v && (v.layout === "pasta" || v.layout === "carrossel") ? v.layout : "lista",
      size: v && (v.size === "small" || v.size === "large") ? v.size : "medium",
    };
  } catch { return { layout: "lista", size: "medium" }; }
}
function writeCollView(v: CollView) {
  try {
    const raw = window.localStorage.getItem("lumiere-apk-v1");
    const o = raw ? JSON.parse(raw) : {};
    o.collView = v;
    window.localStorage.setItem("lumiere-apk-v1", JSON.stringify(o));
  } catch { /* sem guardar, a exibicao vale nesta sessao */ }
  try { window.dispatchEvent(new CustomEvent("lx-coll-view", { detail: v })); } catch { /* idem */ }
}


function CollectionsView({
  state,
  onOpen,
}: {
  state: State;
  onOpen: (item: Item) => void;
}) {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
  const create = useMutation({
    mutationFn: async (args: Parameters<typeof api.createCollection>[0]) => await api.createCollection(args),
    onSuccess: invalidate,
  });
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteCollection({ id }),
    onSuccess: invalidate,
  });
  const dismiss = useMutation({
    mutationFn: async (key: string) => await api.dismissPrompt({ key }),
    onSuccess: invalidate,
  });
  const rename = useMutation({
    mutationFn: async (args: Parameters<typeof api.renameCollection>[0]) => await api.renameCollection(args),
    onSuccess: invalidate,
  });
  const [openId, setOpenId] = useState<number | null>(null);
  const [collCatSel, setCollCatSel] = useState<Interest | null>(null);
  // Coleções follows the active tabs, exactly like the Roleta: the
  // category pills are the user's tabs in canonical order, so a new
  // tab (Novelas, Curtas…) brings its own collections section the
  // moment it is activated — nothing to configure here.
  const collCats = activeTabsInOrder(state.settings.interests);
  const collCat: Interest = (collCatSel && collCats.includes(collCatSel) ? collCatSel : collCats[0]) ?? "film";
  const [renamingId, setRenamingId] = useState<number | null>(null);
  // dev67: o "+" ao lado do lapis abre o balao de adicionar titulos
  // a colecao guardada (busca + recomendacoes do proprio catalogo),
  // no lugar do antigo painel separado de montar colecao.
  const [addId, setAddId] = useState<number | null>(null);
  const [collView, setCollViewState] = useState<CollView>(() => readCollView());
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const setCollView = (v: CollView) => { setCollViewState(v); writeCollView(v); };
  useEffect(() => {
    const onView = () => setCollViewState(readCollView());
    window.addEventListener("lx-coll-view", onView);
    return () => window.removeEventListener("lx-coll-view", onView);
  }, []);
  const [addQuery, setAddQuery] = useState("");
  const setItems = useMutation({
    mutationFn: async (args: Parameters<typeof api.setCollectionItems>[0]) => await api.setCollectionItems(args),
    onSuccess: invalidate,
  });
  const [renameText, setRenameText] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [sagaName, setSagaName] = useState("");
  const [sagaError, setSagaError] = useState<string | null>(null);
  const byId = useMemo(() => new Map(state.items.map((i) => [i.id, i])), [state.items]);
  const collItemsOf = (c: State["collections"][number]): Item[] =>
    c.itemIds.map((id) => byId.get(id)).filter((i): i is Item => Boolean(i));
  // The tab is classified by the tab each title actually lives in:
  // a collection shows under a category when it holds titles whose
  // home tab is that category (empty custom collections always
  // show, so they can be found).
  const inCat = (c: State["collections"][number]): boolean => {
    const its = collItemsOf(c);
    return its.length === 0 || its.some((i) => homeTabOf(i, state.settings.interests) === collCat);
  };
  const filmographies = state.collections.filter((c) => c.kind === "filmography" && inCat(c));
  const sagas = state.collections.filter((c) => c.kind === "saga" && inCat(c));
  const roleLabel: Record<string, string> = { director: "direção", writer: "roteiro", actor: "atuação" };


  const shownItemsOf = (c: State["collections"][number]): Item[] =>
    collItemsOf(c).filter((i) => homeTabOf(i, state.settings.interests) === collCat);
  const countLabel = (c: State["collections"][number]): string => {
    const all = collItemsOf(c); const shown = shownItemsOf(c);
    return `${shown.length} ${shown.length === 1 ? "título" : "títulos"} em ${TAB_LABEL[collCat]}` +
      (all.length !== shown.length ? ` · ${all.length} no total` : "") +
      (c.auto ? " · criada automaticamente (3+ títulos da mesma pessoa)" : "");
  };
  const renameForm = (c: State["collections"][number], withDelete: boolean) => (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!renameText.trim()) {
            setRenameError("Escreva um nome para a coleção.");
            return;
          }
          setRenameError(null);
          rename.mutate({ id: c.id, name: renameText.trim() });
          setRenamingId(null);
        }}
        className="flex flex-1 flex-wrap items-center gap-2"
      >
        <input
          {...FIELDS.renameCollection.name}
          aria-label={`Novo nome da coleção ${c.name}`}
          value={renameText}
          onChange={(e) => setRenameText(e.target.value)}
          autoFocus
          className="min-w-0 flex-1 rounded-lg bg-[var(--surface2)] px-2.5 py-1.5 text-sm text-[var(--text)] outline-none"
        />
        <button type="submit" className="shrink-0 rounded-full bg-[var(--gold)] px-3 py-1.5 text-xs font-semibold text-[#171205]">
          Salvar
        </button>
        <button type="button" onClick={() => setRenamingId(null)} className="shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs text-[var(--text)]">
          Cancelar
        </button>
        {renameError && <span className="w-full text-xs text-red-400">{renameError}</span>}
        {withDelete && !c.auto && <CollectionDeleteButton name={c.name} onDelete={() => del.mutate(c.id)} />}
</form>
  );
  const renderAddPanel = (c: State["collections"][number]) => {
    if (addId !== c.id || c.auto || renamingId === c.id) return null;
const q = normForMatch(addQuery);
const pool = q
  ? state.items.filter(
      (item) =>
        normForMatch(item.title).includes(q) ||
        (item.originalTitle ? normForMatch(item.originalTitle).includes(q) : false) ||
        (item.titleEn ? normForMatch(item.titleEn).includes(q) : false),
    )
  : state.items
      .filter((item) => !c.itemIds.includes(item.id) && homeTabOf(item, state.settings.interests) === collCat)
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.personalRating ?? -1) - (a.personalRating ?? -1))
      .slice(0, 12);
return (
  <div className="view-enter px-3 pb-3" role="group" aria-label={`Adicionar títulos à coleção ${c.name}`}>
    <div className="relative mb-2">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
      <input
        type="search"
        aria-label={`Buscar título para a coleção ${c.name}`}
        value={addQuery}
        onChange={(e) => setAddQuery(e.target.value)}
        placeholder="Buscar no seu catálogo…"
        className="w-full rounded-full bg-[var(--surface2)] py-2 pl-9 pr-3 text-sm text-[var(--text)] outline-none"
      />
    </div>
    {!q && pool.length > 0 && <p className="mb-1 text-xs font-medium text-[var(--dim)]">Recomendados do seu catálogo</p>}
    {pool.length === 0 ? (
      <p className="py-2 text-sm text-[var(--dim)]">
        {q ? `Nenhum título encontrado para “${addQuery}”.` : "Nada para recomendar nesta categoria ainda — busque pelo nome."}
      </p>
    ) : (
      <ul className="max-h-72 divide-y divide-[var(--border)]/60 overflow-y-auto">
        {pool.map((item) => {
          const active = c.itemIds.includes(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={active}
                aria-label={`${active ? "Remover" : "Adicionar"} ${item.title} da coleção ${c.name}`}
                onClick={() =>
                  setItems.mutate({
                    collectionId: c.id,
                    // Uniao completa: titulos de outras abas nunca
                    // sao apagados ao editar por esta pilula.
                    itemIds: active ? c.itemIds.filter((x) => x !== item.id) : [...c.itemIds, item.id],
                  })
                }
                className="flex w-full items-center gap-2 py-2 text-left"
              >
                <span className={`min-w-0 flex-1 truncate text-sm ${active ? "font-semibold text-[var(--gold)]" : "text-[var(--text)]"}`}>
                  {item.title}
                  {item.year ? <span className="text-[var(--dim)]"> · {item.year}</span> : null}
                </span>
                {active ? <Check size={15} className="shrink-0 text-[var(--gold)]" aria-hidden /> : <Plus size={15} className="shrink-0 text-[var(--dim)]" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    )}
  </div>
);
  };
  const renderOpenPanel = (c: State["collections"][number]) => {
    if (openId !== c.id || renamingId === c.id) return null;
    const shownItems = shownItemsOf(c);
    return (
<div className="view-enter px-3 pb-3">
  {shownItems.length === 0 ? (
    <p className="py-2 text-sm text-[var(--dim)]">Nenhum título de {TAB_LABEL[collCat]} nesta coleção ainda.</p>
  ) : (
    <div className="grid grid-cols-3 gap-x-3 gap-y-4 sm:grid-cols-6">
      {shownItems.map((item) => (
        <PosterTile key={item.id} item={item} mode="poster" badgeCorner={state.settings.badgeCorner} animeTitleLang={state.settings.animeTitleLang} lang={state.settings.language === "en" ? "en" : "pt"} onOpen={() => onOpen(item)} />
      ))}
    </div>
  )}
</div>
    );
  };

  const renderCollectionLista = (c: State["collections"][number]) => {
    const allItems = collItemsOf(c);
    const shownItems = allItems.filter((i) => homeTabOf(i, state.settings.interests) === collCat);
    const renaming = renamingId === c.id;
    return (
      <div key={c.id} data-collection-id={c.id} className="collection-card overflow-hidden rounded-2xl bg-[var(--surface)]">
        <div className="lx-coll-head flex items-center gap-2 p-3">
          {renaming ? renameForm(c, false) : (
            <>
              <button
                type="button"
                aria-expanded={openId === c.id}
                aria-label={`Coleção ${c.name}`}
                onClick={() => setOpenId(openId === c.id ? null : c.id)}
                className="collection-toggle flex flex-1 items-center justify-between text-left"
              >
                <span>
                  <span className="collection-name font-display block text-base text-[var(--text)]">{c.name}</span>
                  <span className="text-xs text-[var(--dim)]">
                    {shownItems.length} {shownItems.length === 1 ? "título" : "títulos"} em {TAB_LABEL[collCat]}
                    {allItems.length !== shownItems.length ? ` · ${allItems.length} no total` : ""}
                    {c.auto ? " · criada automaticamente (3+ títulos da mesma pessoa)" : ""}
                  </span>
                </span>
                <ChevronDown size={15} className={`text-[var(--dim)] ${openId === c.id ? "rotate-180 transition" : "transition"}`} aria-hidden />
              </button>
              {!c.auto && (
                <>
                  <button
                    type="button"
                    aria-label={`Renomear coleção ${c.name}`}
                    onClick={() => {
                      setRenamingId(c.id);
                      setRenameText(c.name);
                    }}
                    className="shrink-0 rounded-full p-2 text-[var(--dim)]"
                  >
                    <Pencil size={15} aria-hidden />
                  </button>
                  <button
                    type="button"
                    aria-expanded={addId === c.id}
                    aria-label={`Adicionar títulos à coleção ${c.name}`}
                    onClick={() => {
                      setAddId(addId === c.id ? null : c.id);
                      setAddQuery("");
                    }}
                    className={`shrink-0 rounded-full p-2 ${addId === c.id ? "bg-[var(--gold)] text-[#171205]" : "text-[var(--gold)]"}`}
                  >
                    <Plus size={16} aria-hidden />
                  </button>
                  <CollectionDeleteButton name={c.name} onDelete={() => del.mutate(c.id)} />
                </>
              )}
            </>
          )}
        </div>
        {renderAddPanel(c)}
        {renderOpenPanel(c)}
      </div>
    );
  };

  // dev68: anatomia propria por exibicao. Lista intacta (renderCollectionLista);
  // Pasta e Carrossel nascem aqui, nao mais encolhendo a linha da Lista.
  const glassBtn = "flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-[#F5F1E8] backdrop-blur-sm";
  const renderCollectionCard = (c: State["collections"][number]) => {
    if (collView.layout === "lista") return renderCollectionLista(c);
    const shown = shownItemsOf(c);
    const coverItems = (shown.length ? shown : collItemsOf(c)).slice(0, 4);
    const expanded = openId === c.id;
    const toggle = () => setOpenId(expanded ? null : c.id);
    const actions = !c.auto && (
      <div className="absolute right-2 top-2 z-10 flex gap-1.5">
        <button type="button" aria-label={`Renomear coleção ${c.name}`} onClick={() => { setRenamingId(c.id); setRenameText(c.name); }} className={glassBtn}>
          <Pencil size={15} aria-hidden />
        </button>
        <button type="button" aria-expanded={addId === c.id} aria-label={`Adicionar títulos à coleção ${c.name}`}
          onClick={() => { setAddId(addId === c.id ? null : c.id); setAddQuery(""); }}
          className={`${glassBtn} ${addId === c.id ? "!bg-[var(--gold)] !text-[#171205]" : "text-[var(--gold)]"}`}>
          <Plus size={16} aria-hidden />
        </button>
      </div>
    );
    if (collView.layout === "pasta") {
      return (
        <div key={c.id} data-collection-id={c.id} data-coll-layout="pasta" className="collection-card relative min-w-0 overflow-hidden rounded-2xl bg-[var(--surface)]">
          <button type="button" aria-expanded={expanded} aria-label={`Coleção ${c.name}`} onClick={toggle} className="collection-toggle block w-full text-left">
            <span className="grid aspect-square grid-cols-2 grid-rows-2 gap-[2px] bg-[var(--surface2)] p-[2px]">
              {[0, 1, 2, 3].map((i) => {
                const it = coverItems[i];
                return it?.posterUrl ? (
                  <img key={i} src={it.posterUrl} alt="" loading="lazy" className="h-full w-full rounded-lg object-cover" />
                ) : (
                  <span key={i} className="flex items-center justify-center rounded-lg bg-[#1a1a1e] text-lg font-bold text-[var(--gold)]">
                    {it ? it.title.slice(0, 1).toUpperCase() : "·"}
                  </span>
                );
              })}
            </span>
            <span className="block px-2.5 pb-1 pt-2">
              <span className="collection-name font-display line-clamp-2 block text-[15px] leading-snug text-[var(--text)]">{c.name}</span>
              <span className="block truncate text-xs text-[var(--dim)]">{countLabel(c)}</span>
            </span>
          </button>
          {actions}
          {c.auto && <div className="lx-autocoll-slot px-2.5 pb-2.5" data-coll-pending={c.id} />}
        </div>
      );
    }
    const bg = coverItems.find((i) => i.backdropUrl || i.posterUrl);
    const bgUrl = bg ? (bg.backdropUrl ?? bg.posterUrl) : null;
    const basis = collView.size === "small" ? "basis-[44%]" : collView.size === "large" ? "basis-[86%]" : "basis-[68%]";
    return (
      <div key={c.id} data-collection-id={c.id} data-coll-layout="carrossel" className={`collection-card relative aspect-[16/10] shrink-0 snap-start overflow-hidden rounded-2xl bg-[#141418] ${basis}`}>
        {bgUrl ? (
          <img src={bgUrl} alt="" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
        ) : (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#1a1a1e] to-[#0E0E11]" aria-hidden />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/10" aria-hidden />
        <button type="button" aria-expanded={expanded} aria-label={`Coleção ${c.name}`} onClick={toggle} className="collection-toggle absolute inset-0 h-full w-full text-left">
          <span className="pointer-events-none absolute bottom-0 left-0 z-[1] block max-w-[72%] p-3">
            <span className="collection-name font-display line-clamp-2 block text-base leading-snug text-[#F5F1E8]" style={{ textShadow: "0 2px 10px rgba(0,0,0,.8)" }}>{c.name}</span>
            <span className="block truncate text-xs text-[#F5F1E8]/75">{countLabel(c)}</span>
          </span>
        </button>
        {actions}
        {c.auto && <div className="lx-autocoll-slot absolute bottom-2 right-2 z-10" data-coll-pending={c.id} />}
      </div>
    );
  };
  // Abrir colecao / balao "+" / renomear: painel de largura total abaixo
  // da grade/carrossel, nunca espremido dentro do cartao estreito.
  const renderExternalPanels = (list: State["collections"]) => {
    if (collView.layout === "lista") return null;
    return list
      .filter((c) => openId === c.id || addId === c.id || renamingId === c.id)
      .map((c) => (
        <div key={`panel-${c.id}`} data-coll-panel={c.id} className="mt-2 rounded-2xl bg-[var(--surface)] px-1 pt-3">
          <p className="font-display px-3 pb-2 text-base text-[var(--text)]">{c.name}</p>
          {renamingId === c.id && !c.auto && <div className="px-3 pb-3">{renameForm(c, true)}</div>}
          {renderAddPanel(c)}
          {renderOpenPanel(c)}
        </div>
      ));
  };
  const collListCls = (mb: string) =>
    collView.layout === "pasta"
      ? `${mb} grid gap-2.5 ${collView.size === "small" ? "grid-cols-4" : collView.size === "large" ? "grid-cols-2" : "grid-cols-3"}`
      : collView.layout === "carrossel"
        ? `${mb} flex snap-x gap-3 overflow-x-auto pb-2`
        : `${mb} space-y-2`;


  return (
    <section aria-label="Coleções">
      <div data-lx-coll-view-ctrls className="mb-3">
        <button type="button" aria-expanded={viewMenuOpen} data-lx-view-btn="1"
          onClick={() => setViewMenuOpen(!viewMenuOpen)}
          className={`rounded-full px-3.5 py-2 text-[13px] font-semibold ${viewMenuOpen ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>
          Exibição: {collView.layout === "lista" ? "Lista" : collView.layout === "pasta" ? "Pasta" : "Carrossel"}
        </button>
        {viewMenuOpen && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-2xl bg-[var(--surface)] p-2.5" role="group" aria-label="Exibição das coleções">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--dim)]">Exibição</span>
            {([["lista", "Lista"], ["pasta", "Pasta"], ["carrossel", "Carrossel"]] as [CollLayout, string][]).map(([v, label]) => (
              <button key={v} type="button" data-layout={v} aria-pressed={collView.layout === v}
                onClick={() => setCollView({ ...collView, layout: v })}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium ${collView.layout === v ? "bg-[var(--gold)] font-bold text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>
                {label}
              </button>
            ))}
            <span className="ml-2 mr-1 text-[11px] font-semibold uppercase tracking-[.12em] text-[var(--dim)]">Tamanho</span>
            {([["small", "P"], ["medium", "M"], ["large", "G"]] as [CollSize, string][]).map(([v, label]) => (
              <button key={v} type="button" data-size={v} aria-pressed={collView.size === v}
                onClick={() => setCollView({ ...collView, size: v })}
                className={`rounded-full px-3 py-1.5 text-[12.5px] font-medium ${collView.size === v ? "bg-[var(--gold)] font-bold text-[#171205]" : "bg-[var(--surface2)] text-[var(--text)]"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {state.prompts.length > 0 && (
        <div className="mb-4 space-y-2">
          {state.prompts.map((p) => (
            <div key={p.key} className="rounded-2xl border border-[var(--gold)]/50 bg-[var(--surface)] p-3">
              <p className="text-sm text-[var(--text)]">
                <strong>{p.name}</strong> tem só 2 títulos seus ({roleLabel[p.role] ?? p.role}). Quer criar a coleção mesmo assim?
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => create.mutate({ name: p.name, kind: "filmography", itemIds: p.itemIds })}
                  className="rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205]"
                >
                  Criar coleção
                </button>
                <button
                  type="button"
                  onClick={() => dismiss.mutate(p.key)}
                  className="rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] text-[var(--text)]"
                >
                  Agora não
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {collCats.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-1 rounded-3xl bg-[var(--surface)] p-1" role="group" aria-label="Classificar coleções por categoria">
          {collCats.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={collCat === value}
              onClick={() => setCollCatSel(value)}
              className={`flex-1 whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium ${collCat === value ? "bg-[var(--gold)] font-semibold text-[#171205]" : "text-[var(--dim)]"}`}
            >
              {TAB_LABEL_SHORT[value]}
            </button>
          ))}
        </div>
      )}

      <h2 className="font-display mb-2 text-lg text-[var(--text)]">Filmografias</h2>
      {filmographies.length === 0 ? (
        <p className="mb-5 text-sm text-[var(--dim)]">Nenhuma filmografia de {TAB_LABEL[collCat]} por aqui. Quando 3 ou mais títulos do mesmo diretor, ator ou roteirista entrarem no catálogo, ela aparece sozinha.</p>
      ) : (
        <>
          <div className={collListCls("mb-5")} data-coll-list="source">{filmographies.map(renderCollectionCard)}</div>
          {renderExternalPanels(filmographies)}
        </>
      )}

      <h2 className="font-display mb-2 text-lg text-[var(--text)]">Minhas coleções</h2>
      {sagas.length === 0 ? (
        <p className="mb-3 text-sm text-[var(--dim)]">Sagas, universos conectados e coleções que você mesmo montar, com o nome que você quiser — dá para renomear quando quiser no lápis ao lado.</p>
      ) : (
        <>
          <div className={collListCls("mb-3")} data-coll-list="source">{sagas.map(renderCollectionCard)}</div>
          {renderExternalPanels(sagas)}
        </>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!sagaName.trim()) {
            setSagaError("Dê um nome para a sua coleção.");
            return;
          }
          setSagaError(null);
          create.mutate({ name: sagaName.trim(), kind: "saga", itemIds: [] });
          setSagaName("");
        }}
        className="flex gap-2"
      >
        <input
          {...FIELDS.createCollection.name}
          aria-label="Nome da nova coleção"
          value={sagaName}
          onChange={(e) => setSagaName(e.target.value)}
          placeholder="Nova coleção — ex.: O Senhor dos Anéis"
          className="flex-1 rounded-full bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text)] outline-none"
        />
        <button type="submit" className="rounded-full bg-[var(--gold)] px-4 text-sm font-semibold text-[#171205]">Criar</button>
      </form>
      {sagaError && <p className="mt-1 text-sm text-red-400">{sagaError}</p>}
    </section>
  );
}

// ---------------- Roulette ----------------

type RouletteCat = Interest | "all";

// Would this title appear in at least one of the user's active
// tabs? Mirrors CatalogView's membership rules (a strand title lives
// in its strand tab while that tab is on; anime joins Animação only
// while the Anime tab itself is off).
function inAnyActiveTab(item: Item, interests: Interest[]): boolean {
  const s = strandOf(item);
  if (s && interests.includes(s)) {
    if (!(s === "anim" && item.kind === "anime" && interests.includes("anime"))) return true;
  }
  if ((interests as string[]).includes(item.kind)) {
    if (s === null || !interests.includes(s)) return true;
    if (s === "anim" && item.kind === "anime") return true;
  }
  return false;
}

function RouletteView({
  state,
  originCat,
  onClose,
  onOpen,
}: {
  state: State;
  originCat: Interest | null;
  onClose: () => void;
  onOpen: (item: Item) => void;
}) {
  const lang: Lang = state.settings.language === "en" ? "en" : "pt";
  const t = STR[lang];
  const interests = state.settings.interests;
  // The roulette follows the categories the user activated — kinds
  // and strand tabs alike, in canonical tab order. The draw scope is
  // either "Geral" (every active tab mixed together) or a hand-picked
  // set of tabs chosen with the little balloons. It remembers where
  // it was opened from: opened from Animes, it starts with only
  // Animes marked (Geral is one tap away); opened from Filmes, only
  // Filmes — always with Geral as the all-together option.
  const cats = useMemo(() => activeTabsInOrder(interests), [interests]);
  const catLabel = (c: Interest): string => {
    switch (c) {
      case "film": return t.films;
      case "series": return t.series;
      case "anime": return t.anime;
      case "novela": return t.novelas;
      case "docs": return t.docs;
      case "reality": return t.reality;
      case "standup": return t.standup;
      case "kids": return t.kids;
      case "shorts": return t.shorts;
      case "anim": return t.anim;
    }
  };
  const [sel, setSel] = useState<Interest[] | "geral">(() =>
    originCat && interests.includes(originCat) ? [originCat] : "geral",
  );
  const toggleCat = (c: Interest) => {
    setGenre("");
    setSel((cur) => {
      if (cur === "geral") return [c];
      if (cur.includes(c)) {
        const next = cur.filter((x) => x !== c);
        return next.length > 0 ? next : "geral";
      }
      return TAB_ORDER.filter((x) => cur.includes(x) || x === c);
    });
  };
  const [genre, setGenre] = useState<string>("");
  const [mode, setMode] = useState<"aggregate" | "source">("aggregate");
  const [minAgg, setMinAgg] = useState(0);
  const [source, setSource] = useState("IMDb");
  const [minSource, setMinSource] = useState(70);
  const [onlyUnwatched, setOnlyUnwatched] = useState(true);
  const [spinning, setSpinning] = useState(false);
  // Category membership mirrors the tabs themselves: a kind category
  // excludes titles living in an active strand tab, a strand
  // category holds exactly that strand's titles (Animação gathers
  // anime only while the Anime tab is off), and "Geral" is the union
  // of every active tab.
  const inCat = (i: Item, c: RouletteCat): boolean => {
    if (c === "all") return inAnyActiveTab(i, interests);
    if (isStrand(c)) {
      if (c === "anim") {
        const animeTabOn = interests.includes("anime");
        return i.kind === "anime" ? !animeTabOn : strandOf(i) === "anim";
      }
      return strandOf(i) === c;
    }
    if (i.kind !== c) return false;
    const s = strandOf(i);
    return s === null || !interests.includes(s);
  };
  const pool = useMemo(
    () =>
      state.items.filter((i) =>
        sel === "geral" ? inAnyActiveTab(i, interests) : sel.some((c) => inCat(i, c)),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.items, sel, interests],
  );
  const result = useMutation({
    mutationFn: async () =>
      await api.roulette({
        kind: "all",
        genre: genre || null,
        minAggregate: mode === "aggregate" && minAgg > 0 ? minAgg : null,
        source: mode === "source" ? source : null,
        minSource: mode === "source" ? minSource : null,
        onlyUnwatched,
        itemIds: pool.map((i) => i.id),
      }),
  });
  const genres = useMemo(
    () => [...new Set(pool.flatMap((i) => i.genres))].sort(),
    [pool],
  );
  const sources = useMemo(
    () => [...new Set(pool.flatMap((i) => i.scores.map((s) => s.source)))],
    [pool],
  );

  const [shuffleIdx, setShuffleIdx] = useState(0);
  const [landed, setLanded] = useState(false);
  const spin = () => {
    result.mutate();
    setSpinning(true);
    setLanded(false);
    // The draw shuffles real posters from the pool, slowing down
    // like a wheel settling — but only when motion is welcome:
    // transitions on, no reduced-motion, and a pool worth shuffling.
    const reduce =
      typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!state.settings.transitionsEnabled || reduce || pool.length < 2) {
      setTimeout(() => setSpinning(false), 950);
      return;
    }
    const started = Date.now();
    const tick = () => {
      setShuffleIdx((v) => v + 1);
      const elapsed = Date.now() - started;
      if (elapsed < 900) {
        const delay = 55 + Math.round(130 * (elapsed / 900) ** 2);
        window.setTimeout(tick, delay);
      } else {
        setSpinning(false);
        setLanded(true);
      }
    };
    tick();
  };

  const pillCls = (active: boolean) =>
    `whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium ${active ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface)] text-[var(--dim)]"}`;
  return (
    <div className="view-enter fixed inset-0 z-[55] overflow-y-auto bg-[var(--bg)]" role="dialog" aria-label="Roleta">
      <div className="mx-auto w-full max-w-xl px-4 pb-12 pt-safe">
        <div className="flex items-center justify-between py-3">
          <button type="button" onClick={onClose} aria-label="Voltar" className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]">
            ← Voltar
          </button>
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
            <Dices size={14} aria-hidden /> Roleta
          </span>
        </div>
      <p className="text-center text-sm text-[var(--dim)]">Não sabe o que assistir? Escolha as abas do sorteio, filtre se quiser — ou gire no aleatório puro.</p>
      {cats.length > 1 && (
        <>
          <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Abas incluídas no sorteio">
            <button
              type="button"
              aria-pressed={sel === "geral"}
              onClick={() => {
                setSel("geral");
                setGenre("");
              }}
              className={pillCls(sel === "geral")}
            >
              Geral
            </button>
            {cats.map((c) => {
              const active = sel !== "geral" && sel.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleCat(c)}
                  className={pillCls(active)}
                >
                  {catLabel(c)}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-center text-xs text-[var(--dim)]">
            {sel === "geral"
              ? "No Geral, o sorteio mistura todas as suas abas ativadas."
              : `Sorteando só entre: ${sel.map((c) => catLabel(c)).join(" · ")}. Toque em Geral para misturar tudo.`}
          </p>
        </>
      )}

      <div className="mt-4 space-y-3 rounded-2xl bg-[var(--surface)] p-4">
        <label className="flex items-center justify-between gap-3 text-sm text-[var(--text)]">
          Categoria
          <select aria-label="Categoria da roleta" value={genre} onChange={(e) => setGenre(e.target.value)} className="rounded-lg bg-[var(--surface2)] px-2 py-1.5">
            <option value="">Qualquer uma</option>
            {genres.map((g) => (
              <option key={g} value={g}>{GENRES_PT[g] ?? g}</option>
            ))}
          </select>
        </label>
        <div className="flex items-center justify-between gap-3 text-sm text-[var(--text)]">
          <span>Nota mínima</span>
          <div className="flex gap-1" role="group" aria-label="Tipo de nota">
            <button type="button" aria-pressed={mode === "aggregate"} onClick={() => setMode("aggregate")} className={`rounded-full px-2.5 py-1 text-xs ${mode === "aggregate" ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)]"}`}>Geral</button>
            <button type="button" aria-pressed={mode === "source"} onClick={() => setMode("source")} className={`rounded-full px-2.5 py-1 text-xs ${mode === "source" ? "bg-[var(--gold)] font-semibold text-[#171205]" : "bg-[var(--surface2)]"}`}>Um site</button>
          </div>
        </div>
        {mode === "aggregate" ? (
          <label className="block text-sm text-[var(--text)]">
            Nota geral mínima: <strong className="text-[var(--gold)]">{minAgg === 0 ? "tanto faz" : `${minAgg}/100`}</strong>
            <input type="range" min={0} max={95} step={5} value={minAgg} onChange={(e) => setMinAgg(Number(e.target.value))} aria-label="Nota geral mínima" className="mt-1 w-full accent-[var(--gold)]" />
          </label>
        ) : (
          <div className="flex items-center gap-2 text-sm text-[var(--text)]">
            <select aria-label="Site de notas" value={source} onChange={(e) => setSource(e.target.value)} className="rounded-lg bg-[var(--surface2)] px-2 py-1.5">
              {(sources.length > 0 ? sources : ["IMDb", "Metacritic", "Rotten Tomatoes"]).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <label className="flex flex-1 items-center gap-2">
              mínima
              <input type="range" min={0} max={100} step={5} value={minSource} onChange={(e) => setMinSource(Number(e.target.value))} aria-label="Nota mínima no site escolhido" className="flex-1 accent-[var(--gold)]" />
              <strong className="text-[var(--gold)]">{minSource}</strong>
            </label>
          </div>
        )}
        <label className="flex items-center gap-2 text-sm text-[var(--text)]">
          <input type="checkbox" aria-label="Só o que ainda não assisti" checked={onlyUnwatched} onChange={(e) => setOnlyUnwatched(e.target.checked)} className="h-5 w-5 accent-[var(--gold)]" />
          Só o que ainda não assisti
        </label>
      </div>

      <button
        type="button"
        onClick={spin}
        disabled={result.isPending}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--gold)] py-3.5 text-base font-bold text-[#171205] shadow-lg disabled:opacity-60"
      >
        <Dices size={20} className={spinning ? "roulette-spinning" : ""} aria-hidden />
        {result.isPending || spinning ? "Girando…" : "Girar a roleta"}
      </button>

      {spinning && pool.length > 0 && (
        <div className="mt-6" aria-hidden>
          <p className="mb-2 text-center text-xs text-[var(--dim)]">Sorteando entre {pool.length} {pool.length === 1 ? "título" : "títulos"}…</p>
          {(() => {
            const it = pool[shuffleIdx % pool.length];
            if (!it) return null;
            return (
              <div key={it.id} className="roulette-shuffle-card mx-auto w-52 overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl">
                {it.posterUrl ? (
                  <img src={it.posterUrl} alt="" className="aspect-[2/3] w-full object-cover" />
                ) : (
                  <span className="flex aspect-[2/3] w-full items-center justify-center p-4 text-center font-display text-lg text-white" style={{ backgroundColor: titleColor(it.title) }}>{it.title}</span>
                )}
                <span className="block p-3 text-left">
                  <span className="font-display block truncate text-lg leading-tight text-[var(--text)]">{it.title}</span>
                  <span className="text-xs text-[var(--dim)]">{it.year ?? ""}</span>
                </span>
              </div>
            );
          })()}
        </div>
      )}

      {result.data && !spinning && (
        <div className="mt-6">
          {result.data.pick ? (
            <>
              <p className="mb-2 text-center text-xs text-[var(--dim)]">{result.data.poolSize} títulos combinavam com os filtros</p>
              <button type="button" onClick={() => result.data.pick && onOpen(result.data.pick)} aria-label={`Ver ${result.data.pick.title}`} className={`mx-auto block w-52 overflow-hidden rounded-3xl bg-[var(--surface)] shadow-2xl ${landed ? "roulette-landed" : ""}`}>
                {result.data.pick.posterUrl ? (
                  <img src={result.data.pick.posterUrl} alt={`Capa de ${result.data.pick.title}`} className="aspect-[2/3] w-full object-cover" />
                ) : (
                  <span className="flex aspect-[2/3] w-full items-center justify-center p-4 text-center font-display text-lg text-white" style={{ backgroundColor: titleColor(result.data.pick.title) }}>{result.data.pick.title}</span>
                )}
                <span className="block p-3 text-left">
                  <span className="font-display block text-lg leading-tight text-[var(--text)]">{result.data.pick.title}</span>
                  <span className="text-xs text-[var(--dim)]">{result.data.pick.year ?? ""}{aggregate(result.data.pick) !== null ? ` · nota geral ${aggregate(result.data.pick)}/100` : ""}</span>
                </span>
              </button>
              {result.data.more.length > 0 && (
                <>
                  <h3 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Mais sugestões</h3>
                  <div className="grid grid-cols-4 gap-3">
                    {result.data.more.map((m) => (
                      <PosterTile key={m.id} item={m} mode="poster" badgeCorner={state.settings.badgeCorner} animeTitleLang={state.settings.animeTitleLang} lang={state.settings.language === "en" ? "en" : "pt"} onOpen={() => onOpen(m)} />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="text-center text-sm text-[var(--dim)]">Nenhum título do seu catálogo combina com esses filtros. Afrouxe um pouco — ou adicione mais títulos.</p>
          )}
        </div>
      )}
      </div>
    </div>
  );
}

// ---------------- Statistics & Wrapped ----------------

type Stats = ApiResponse<typeof api, "getStats">;

const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function fmtMinutes(min: number): string {
  if (min <= 0) return "0 min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h} h ${String(m).padStart(2, "0")} min` : `${h} h`;
}

function todayLocalStr(now: Date): string {
  const p = (v: number) => String(v).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

// The retrospective's year: in the first half of January it is the
// year that just ended; the rest of the year it is the current one
// (still in progress).
function wrappedYearFor(now: Date): number {
  return now.getMonth() === 0 && now.getDate() <= 15 ? now.getFullYear() - 1 : now.getFullYear();
}

// The year-end window for the "your retrospective arrived" banner:
// the last days of December and the first half of January.
function wrappedBannerYear(now: Date): number | null {
  if (now.getMonth() === 11 && now.getDate() >= 26) return now.getFullYear();
  if (now.getMonth() === 0 && now.getDate() <= 15) return now.getFullYear() - 1;
  return null;
}

function useStats(wrappedYear: number) {
  const today = todayLocalStr(new Date());
  return useQuery({
    queryKey: ["lumiere-stats", today, wrappedYear],
    queryFn: async () =>
      await api.getStats({ todayLocal: today, tzOffsetMinutes: new Date().getTimezoneOffset(), wrappedYear }),
  });
}

function StatsView({
  items,
  onClose,
  onOpenWrapped,
  onOpenItem,
}: {
  items: Item[];
  onClose: () => void;
  onOpenWrapped: () => void;
  onOpenItem: (item: Item) => void;
}) {
  const statsQ = useStats(wrappedYearFor(new Date()));
  const s = statsQ.data;
  const periodCard = (label: string, p: Stats["week"]) => (
    <div className="flex-1 rounded-2xl bg-[var(--surface)] p-3.5">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{label}</p>
      <p className="font-display mt-1 text-[22px] leading-none text-[var(--text)]">{fmtMinutes(p.minutes)}</p>
      <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]">
        {p.films + p.series + p.anime} {p.films + p.series + p.anime === 1 ? "título" : "títulos"}
        {p.episodes > 0 ? ` · ${p.episodes} ${p.episodes === 1 ? "episódio" : "episódios"}` : ""}
      </p>
    </div>
  );
  const rankList = (rows: Array<{ label: string; detail: string }>) => (
    <ul className="space-y-1.5">
      {rows.map((r, i) => (
        <li key={`${r.label}-${i}`} className="flex items-baseline justify-between gap-3 rounded-xl bg-[var(--surface)] px-3 py-2">
          <span className="min-w-0 truncate text-sm text-[var(--text)]">
            <span className="mr-2 font-display text-[var(--gold)]">{i + 1}</span>
            {r.label}
          </span>
          <span className="shrink-0 text-xs text-[var(--dim)]">{r.detail}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="view-enter fixed inset-0 z-[60] overflow-y-auto bg-[var(--bg)]" role="dialog" aria-label="Estatísticas">
      <div className="mx-auto w-full max-w-2xl px-4 pb-12 pt-safe">
        <div className="flex items-center justify-between py-3">
          <button type="button" onClick={onClose} aria-label="Voltar" className="rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--text)]">
            ← Voltar
          </button>
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--dim)]">
            <BarChart3 size={14} aria-hidden /> Estatísticas
          </span>
        </div>

        {statsQ.isPending && <p className="py-16 text-center text-sm text-[var(--dim)]">Somando suas horas de tela…</p>}
        {statsQ.isError && (
          <div className="py-16 text-center">
            <p className="text-sm text-[var(--dim)]">Não consegui carregar as estatísticas agora.</p>
            <button type="button" onClick={() => void statsQ.refetch()} className="mt-3 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-semibold text-[#171205]">
              Tentar de novo
            </button>
          </div>
        )}

        {s && (
          <>
            <h2 className="font-display text-[26px] leading-tight text-[var(--text)]">Seu tempo de tela</h2>
            <div className="mt-3 flex gap-2">
              {periodCard("Esta semana", s.week)}
              {periodCard("Este mês", s.month)}
              {periodCard("Este ano", s.year)}
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              No total: {fmtMinutes(s.allTime.minutes)} · {s.allTime.films} filmes · {s.allTime.series} séries · {s.allTime.anime} animes · {s.allTime.episodes} episódios. As horas somam a duração dos títulos e episódios que você marcou como assistidos, na data em que marcou.
            </p>

            {s.profile && (
              <div className="mt-6 rounded-3xl border border-[var(--gold)]/50 bg-[var(--surface)] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">Seu perfil de cinéfilo</p>
                <p className="font-display mt-1.5 text-[24px] leading-tight text-[var(--text)]">{s.profile.title}</p>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">{s.profile.blurb}</p>
              </div>
            )}

            {s.genresMost.length > 0 && (
              <>
                <h3 className="mb-2 mt-7 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Gêneros que você mais assiste</h3>
                {rankList(s.genresMost.map((g) => ({ label: GENRES_PT[g.genre] ?? g.genre, detail: `${g.count} ${g.count === 1 ? "título" : "títulos"}` })))}
              </>
            )}
            {s.genresLeast.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Gêneros que você menos assiste</h3>
                {rankList(s.genresLeast.map((g) => ({ label: GENRES_PT[g.genre] ?? g.genre, detail: `${g.count} ${g.count === 1 ? "título" : "títulos"}` })))}
              </>
            )}
            {s.directorsMostLiked.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Diretores que você mais curte</h3>
                {rankList(s.directorsMostLiked.map((d) => ({ label: d.name, detail: `sua nota média ${fmtRating(d.avg)} · ${d.count} ${d.count === 1 ? "título" : "títulos"}` })))}
              </>
            )}
            {s.directorsLeastLiked.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Diretores que você menos curte</h3>
                {rankList(s.directorsLeastLiked.map((d) => ({ label: d.name, detail: `sua nota média ${fmtRating(d.avg)} · ${d.count} ${d.count === 1 ? "título" : "títulos"}` })))}
              </>
            )}
            {s.topRated.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">O que você mais gostou</h3>
                <ul className="space-y-2">
                  {s.topRated.map((t) => {
                    const item = items.find((i) => i.id === t.id);
                    return (
                      <li key={t.id}>
                        <button
                          type="button"
                          disabled={!item}
                          onClick={() => item && onOpenItem(item)}
                          aria-label={`Abrir ${t.title}`}
                          className="flex w-full items-center gap-3 rounded-2xl bg-[var(--surface)] p-2.5 text-left disabled:opacity-60"
                        >
                          {t.posterUrl ? (
                            <img src={t.posterUrl} alt="" className="h-14 w-10 shrink-0 rounded-md object-cover" />
                          ) : (
                            <span className="flex h-14 w-10 shrink-0 items-center justify-center rounded-md text-white" style={{ backgroundColor: titleColor(t.title) }}>
                              <Film size={14} aria-hidden />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-[var(--text)]">{t.title}</span>
                            <span className="block text-xs text-[var(--dim)]">{t.year ?? ""}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--gold)]">
                            <Star size={14} aria-hidden /> {fmtRating(t.rating)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}

            {s.genresMost.length === 0 && s.topRated.length === 0 && (
              <p className="mt-6 rounded-2xl bg-[var(--surface)] p-4 text-sm leading-relaxed text-[var(--dim)]">
                Ainda não há nada assistido por aqui. Marque um título como assistido — com a data — e as suas horas, gêneros e diretores favoritos aparecem sozinhos.
              </p>
            )}

            <button
              type="button"
              onClick={onOpenWrapped}
              className="mt-7 flex w-full items-center justify-between gap-3 rounded-3xl bg-[var(--surface)] p-5 text-left ring-1 ring-[var(--gold)]/50"
            >
              <span>
                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
                  <Sparkles size={14} aria-hidden /> Retrospectiva
                </span>
                <span className="font-display mt-1 block text-xl text-[var(--text)]">Seu ano de {s.wrapped.year} em histórias</span>
                <span className="mt-0.5 block text-sm text-[var(--dim)]">{fmtMinutes(s.wrapped.minutes)} · {s.wrapped.films + s.wrapped.series + s.wrapped.anime} títulos · {s.wrapped.episodes} episódios</span>
              </span>
              <ChevronDown size={18} className="-rotate-90 shrink-0 text-[var(--gold)]" aria-hidden />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function WrappedView({ onClose }: { onClose: () => void }) {
  const statsQ = useStats(wrappedYearFor(new Date()));
  const [step, setStep] = useState(0);
  const s = statsQ.data;
  const w = s?.wrapped;
  const totalTitles = w ? w.films + w.series + w.anime : 0;
  const cards: Array<{ kicker: string; body: ReactNode }> = w
    ? [
        {
          kicker: `Retrospectiva ${w.year}`,
          body: (
            <>
              <p className="text-lg text-[var(--dim)]">Você passou</p>
              <p className="font-display mt-1 text-[44px] leading-none text-[var(--gold)]">{fmtMinutes(w.minutes)}</p>
              <p className="mt-2 text-lg text-[var(--text)]">assistindo em {w.year}</p>
              <p className="mt-3 text-sm text-[var(--dim)]">{totalTitles} {totalTitles === 1 ? "título" : "títulos"} e {w.episodes} {w.episodes === 1 ? "episódio" : "episódios"} de companhia.</p>
            </>
          ),
        },
        {
          kicker: "Filmes, séries e animes",
          body: (
            // One straight grid for the four counts: the numbers
            // share a single right-aligned column whose width is
            // set by the widest number (it grows on its own when a
            // count gains digits), and the labels share a single
            // left-aligned column — so the F of "filmes" and the E
            // of "episódios" start on the exact same vertical line
            // and the numbers line up naturally beside them. (The
            // old per-row centering made each number start at a
            // different x, which read as a crooked column of dots.)
            <div className="flex justify-center">
              <div className="grid grid-cols-[auto_auto] items-baseline gap-x-3 gap-y-3">
                {[
                  [`${w.films}`, w.films === 1 ? "filme" : "filmes"],
                  [`${w.series}`, w.series === 1 ? "série" : "séries"],
                  [`${w.anime}`, w.anime === 1 ? "anime" : "animes"],
                  [`${w.episodes}`, w.episodes === 1 ? "episódio" : "episódios"],
                ].map(([n, l]) => (
                  <div key={l} className="contents">
                    <span className="font-display text-right text-4xl tabular-nums text-[var(--text)]">{n}</span>
                    <span className="text-left text-base text-[var(--dim)]">{l}</span>
                  </div>
                ))}
              </div>
            </div>
          ),
        },
        {
          kicker: "Suas companhias do ano",
          body: (
            <>
              {w.topGenre && (
                <p className="text-lg leading-relaxed text-[var(--text)]">
                  O gênero que mais te acompanhou: <strong className="text-[var(--gold)]">{GENRES_PT[w.topGenre] ?? w.topGenre}</strong>
                </p>
              )}
              {w.topDirector && (
                <p className="mt-3 text-lg leading-relaxed text-[var(--text)]">
                  Quem mais apareceu na sua tela: <strong className="text-[var(--gold)]">{w.topDirector}</strong>
                </p>
              )}
              {!w.topGenre && !w.topDirector && <p className="text-lg text-[var(--dim)]">Nenhum título assistido neste ano ainda.</p>}
            </>
          ),
        },
        {
          kicker: "Seu mês mais cinéfilo",
          body: (
            <>
              {w.bestMonth ? (
                <>
                  <p className="font-display text-[40px] capitalize leading-none text-[var(--gold)]">{MONTHS_PT[w.bestMonth.month - 1] ?? ""}</p>
                  <p className="mt-2 text-lg text-[var(--text)]">{fmtMinutes(w.bestMonth.minutes)} de tela num mês só</p>
                </>
              ) : (
                <p className="text-lg text-[var(--dim)]">Sem horas registradas neste ano.</p>
              )}
              {w.avgRating !== null && (
                <p className="mt-3 text-sm text-[var(--dim)]">
                  Você deu nota para {w.ratedCount} {w.ratedCount === 1 ? "título" : "títulos"} — média {fmtRating(w.avgRating)}.
                </p>
              )}
            </>
          ),
        },
        {
          kicker: "O que você mais gostou",
          body: (
            <>
              {w.topRated.length > 0 ? (
                <ul className="space-y-2">
                  {w.topRated.map((t, i) => (
                    <li key={t.id} className="flex items-baseline justify-center gap-2 text-lg text-[var(--text)]">
                      <span className="font-display text-[var(--gold)]">{i + 1}</span> {t.title}
                      <span className="flex items-center gap-1 text-sm font-semibold text-[var(--gold)]">
                        <Star size={13} aria-hidden /> {fmtRating(t.rating)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-lg text-[var(--dim)]">Nenhuma nota pessoal neste ano.</p>
              )}
              {s?.profile && (
                <p className="mt-5 text-base leading-relaxed text-[var(--text)]">
                  Seu perfil de cinéfilo: <strong className="text-[var(--gold)]">{s.profile.title}</strong>
                </p>
              )}
              <p className="mt-2 text-sm text-[var(--dim)]">Que venha {w.year + 1} — a sala é sua.</p>
            </>
          ),
        },
      ]
    : [];
  const card = cards[step] ?? cards[0];
  return (
    <div className="fixed inset-0 z-[70] bg-[var(--bg)]" role="dialog" aria-label="Retrospectiva do ano">
      <OneScreen>
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-3 pt-safe">
          <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--gold)]">
            <Sparkles size={14} aria-hidden /> Retrospectiva {w?.year ?? ""}
          </span>
          <button type="button" onClick={onClose} aria-label="Fechar retrospectiva" className="rounded-full bg-[var(--surface)] p-2 text-[var(--text)]">
            <X size={17} aria-hidden />
          </button>
        </div>
        <OneScreen.Fill scroll>
          <div className="flex min-h-full items-center justify-center px-5 py-6">
            {statsQ.isPending && <p className="text-sm text-[var(--dim)]">Reunindo seu ano…</p>}
            {statsQ.isError && <p className="text-sm text-[var(--dim)]">Não consegui reunir sua retrospectiva agora.</p>}
            {card && (
              <div key={step} className="view-enter w-full max-w-md rounded-[2rem] border border-[var(--gold)]/40 bg-[var(--surface)] px-6 py-10 text-center shadow-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--dim)]">{card.kicker}</p>
                <div className="mt-5">{card.body}</div>
              </div>
            )}
          </div>
        </OneScreen.Fill>
        <div className="mx-auto w-full max-w-2xl px-4 pb-safe">
          <div className="flex h-6 items-center justify-center gap-2 py-2" aria-hidden>
            {cards.map((c, i) => (
              // Every dot is the EXACT same box — same size, same
              // 1px border (transparent on the active one), only the
              // fill changes. No scale, no halo shadow: those made
              // the active dot visually bigger than the rest, so the
              // row looked crooked and shifted as the step changed.
              <span
                key={c.kicker}
                className={`box-border h-2 w-2 shrink-0 rounded-full transition-colors duration-300 ${
                  i === step
                    ? "border border-transparent bg-[var(--gold)]"
                    : "border border-[var(--dim)]/50 bg-transparent"
                }`}
              />
            ))}
          </div>
          <div className="flex gap-2 pb-3">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((v) => Math.max(0, v - 1))}
              className="rounded-full bg-[var(--surface)] px-5 py-3 text-sm font-medium text-[var(--text)] disabled:opacity-40"
            >
              Voltar
            </button>
            {step < cards.length - 1 ? (
              <button
                type="button"
                onClick={() => setStep((v) => Math.min(cards.length - 1, v + 1))}
                className="flex-1 rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205]"
              >
                Continuar
              </button>
            ) : (
              <button type="button" onClick={onClose} className="flex-1 rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205]">
                Fechar
              </button>
            )}
          </div>
        </div>
      </OneScreen>
    </div>
  );
}

// ---------------- APK mode (Capacitor) ----------------
// The same app also ships wrapped as an Android APK (Capacitor).
// Inside the APK there is nothing to "add to the home screen" —
// the app IS installed — so the install button, the install
// tutorial and the install banner all disappear, and the update
// check (Ajustes → Atualizações + the automatic daily one) looks
// for newer APK builds. Detection is exactly the two signals the
// wrapper provides: Capacitor's own isNativePlatform() or the
// __LUMIERE_APK__ flag stamped by the wrapper. In a normal browser
// neither exists and everything stays exactly as it was.
// Diagnostics the local layer (APK/Web) exposes on window, read
// by the Database card in Settings (dev65) so the state can be
// checked on the device itself instead of guessed. Every field
// is optional: a missing global reads as an honest "—", never as
// an invented value.
type LxBackStatus = {
  registered?: boolean;
  // dev66: true once the native MainActivity callback has
  // delivered a press straight to JS (proof on device).
  native?: boolean;
  attempts?: number;
  lastError?: string | null;
  lastPressAt?: number | null;
  lastAction?: string | null;
};
type LxOfflineDbDiag = {
  scans?: number;
  lastAt?: number | null;
  offlineNow?: boolean | null;
  dbEnabled?: boolean | null;
  sheetOffline?: boolean | null;
  buscarDisabled?: boolean | null;
  action?: string | null;
};
type LxDbDiag = {
  choice?: () => boolean | null;
  enabled?: () => boolean;
  status?: () => Record<string, unknown>;
  lastQuery?: () => { candidates?: number; suggestions?: number; at?: number } | null;
  network?: () => { state?: string; forced?: boolean } | null;
  build?: string | number;
};

type LumiereWindow = Window & {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    Plugins?: {
      Network?: {
        getStatus?: () => Promise<{ connected?: boolean }>;
        addListener?: (
          event: string,
          cb: (status: { connected?: boolean }) => void,
        ) => Promise<{ remove?: () => void }> | { remove?: () => void };
      };
      // @capacitor/app: the Android system back button and the
      // only sanctioned way out of the app at the root.
      App?: {
        addListener?: (
          event: string,
          cb: () => void,
        ) => Promise<{ remove?: () => void }> | { remove?: () => void };
        exitApp?: () => void | Promise<void>;
      };
    };
  };
  __LUMIERE_APK__?: boolean;
  __LUMIERE_WEB__?: boolean;
  // Set by the local layer before the app mounts: "apk" when the
  // database packages live on the device (~38 MB), "web" when they
  // live in the browser (~20 MB). Absent on the server version,
  // where the packages are read on the server and nothing
  // downloads — the copy must say exactly which one it is.
  __lxDbSurface?: string;
  // Layer build stamp (dev65): the layer sets this when it can;
  // until then the Database card honestly shows "—".
  __lxLayerBuild?: string | number;
  // Back-button coordination between this source (primary) and
  // the local layer (reserve), dev65. The source stamps
  // __lxBackHandledAt synchronously on every press it acts on
  // and keeps __lxBackOwner === "source" while its listener is
  // registered. The layer's reserve listener must therefore
  // defer its DOM action briefly (about 50 ms) whenever the
  // owner is "source", and only act if __lxBackHandledAt was
  // not stamped for that press — listener order between the
  // layer and the source is not guaranteed, so checking the
  // timestamp immediately is not enough. When the source does
  // not act (e.g. onboarding, whose steps only it does not own)
  // it stamps nothing and the reserve still gets its turn.
  __lxBackHandledAt?: number;
  __lxBackOwner?: string;
  __lxBackSourceStatus?: () => LxBackStatus;
  __lxBackStatus?: () => LxBackStatus;
  // dev66: entry point the native MainActivity OnBackPressedCallback
  // calls directly via evaluateJavascript, bypassing the Capacitor
  // App plugin listener delivery. Returns "exit" only at the root
  // (native then finishes the activity), "handled" otherwise. The
  // local layer installs a DOM fallback first; this source
  // overwrites it on mount and delegates onboarding to it.
  __lxNativeBackPress?: () => string;
  __lxHandleSystemBack?: () => boolean;
  __lxDb?: LxDbDiag;
  __lxOfflineDbDiag?: (() => LxOfflineDbDiag) | LxOfflineDbDiag;
};

function isApkMode(): boolean {
  try {
    const w = window as LumiereWindow;
    if (w.__LUMIERE_APK__ === true) return true;
    return typeof w.Capacitor?.isNativePlatform === "function" && w.Capacitor.isNativePlatform() === true;
  } catch {
    return false;
  }
}

type DatabaseSurface = "apk" | "web" | "server";

function databaseSurface(): DatabaseSurface {
  try {
    const w = window as LumiereWindow;
    if (w.__lxDbSurface === "apk" || isApkMode()) return "apk";
    if (w.__lxDbSurface === "web" || w.__LUMIERE_WEB__ === true) return "web";
  } catch {
    // No window signals: the server version is the honest default.
  }
  return "server";
}

// The running app's version — the APK update check compares the
// newest GitHub release (tag lumiere-apk-vX) against this.
const APP_VERSION_LABEL = "1.0.3";

// ---------------- Database diagnostics (dev65) ----------------
// Visible in the Database card (Settings): layer build, database
// choice, detected network, loaded packages, last database
// search, whether the system back button is registered, its
// last press/action, and what the offline sheet scan last did.
// Read from the layer's globals (__lxDb, __lxBackStatus,
// __lxOfflineDbDiag, __lxLayerBuild) plus this source's own
// back status; anything absent reads as "—". Refreshed once a
// second while Settings is open, so a back press or a search
// shows up without leaving the screen. Discreet by design: it
// is a checking aid, not a feature.
function DatabaseDiagnostics({
  lang,
  databaseEnabled,
}: {
  lang: "pt" | "en";
  databaseEnabled: boolean | null;
}) {
  const [, setTick] = useState(0);
  // dev69: diagnóstico escondido atrás de botão discreto no fim do
  // cartão — só abre se a pessoa clicar ("Analisar banco de dados").
  const [diagOpen, setDiagOpen] = useState(false);
  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, []);
  const en = lang === "en";
  const dash = "—";
  const read = <T,>(fn: () => T | null | undefined): T | null => {
    try {
      const v = fn();
      return v === undefined ? null : v;
    } catch {
      return null;
    }
  };
  const w = (typeof window === "undefined" ? {} : window) as LumiereWindow;

  const layerBuild = read(() => w.__lxLayerBuild ?? w.__lxDb?.build ?? null);
  const buildText =
    layerBuild === null || layerBuild === ""
      ? dash
      : `${layerBuild}${w.__lxDbSurface ? ` (${w.__lxDbSurface})` : ""}`;

  // The layer's choice is authoritative where it exists — a
  // null from it means "not asked yet", not "ask the settings".
  let choice: boolean | null = databaseEnabled;
  try {
    if (typeof w.__lxDb?.choice === "function") choice = w.__lxDb.choice();
  } catch {
    // No readable layer choice: the settings value stands.
  }
  const choiceText =
    choice === true
      ? en ? "Activated" : "Ativado"
      : choice === false
        ? en ? "Deactivated" : "Desativado"
        : en ? "Not asked yet" : "Não perguntado ainda";

  const netState = read(() => w.__lxDb?.network?.()?.state ?? null);
  const netText =
    netState === "forced"
      ? en ? "Forced offline" : "Offline forçado"
      : netState === "offline"
        ? "Offline"
        : netState === "online"
          ? "Online"
          : typeof navigator !== "undefined"
            ? navigator.onLine
              ? "Online"
              : "Offline"
            : dash;

  const packages = read(() => w.__lxDb?.status?.() ?? null);
  let packagesText = dash;
  if (packages && typeof packages === "object") {
    const values = Object.values(packages);
    const loaded = values.filter((v) => typeof v === "number").length;
    const loading = values.some((v) => v === "carregando");
    const failed = values.some((v) => typeof v === "string" && v.indexOf("erro") === 0);
    packagesText =
      values.length === 0
        ? dash
        : `${loaded}/${values.length}${loading ? (en ? " (loading…)" : " (carregando…)") : ""}${failed ? (en ? " (one failed)" : " (um falhou)") : ""}`;
  }

  const lastQuery = read(() => w.__lxDb?.lastQuery?.() ?? null);
  const lastQueryText =
    lastQuery && typeof lastQuery.candidates === "number" && typeof lastQuery.suggestions === "number"
      ? en
        ? `${lastQuery.candidates} candidates → ${lastQuery.suggestions} suggestions`
        : `${lastQuery.candidates} candidatos → ${lastQuery.suggestions} sugestões`
      : dash;

  const sourceBack = read(() => w.__lxBackSourceStatus?.() ?? null);
  const layerBack = read(() => w.__lxBackStatus?.() ?? null);
  const backOwners = [
    sourceBack?.native || layerBack?.native ? (en ? "native" : "nativo") : null,
    sourceBack?.registered ? (en ? "source" : "fonte") : null,
    layerBack?.registered ? (en ? "layer" : "camada") : null,
  ].filter(Boolean);
  const backText =
    backOwners.length > 0
      ? `${en ? "Yes" : "Sim"} (${backOwners.join(" + ")})`
      : sourceBack || layerBack
        ? en ? "No" : "Não"
        : dash;

  const presses = [sourceBack, layerBack].filter(
    (b): b is LxBackStatus => !!b && typeof b.lastPressAt === "number",
  );
  const lastPress = presses.sort((a, b) => (b.lastPressAt ?? 0) - (a.lastPressAt ?? 0))[0];
  const actionText = (action: string | null | undefined): string => {
    switch (action) {
      case "pop-view": return en ? "closed the top screen" : "fechou a tela do topo";
      case "close-sheet": return en ? "closed the add sheet" : "fechou a folha de adicionar";
      case "close-wrapped": return en ? "closed the year review" : "fechou a retrospectiva";
      case "close-stats": return en ? "closed statistics" : "fechou as estatísticas";
      case "close-roulette": return en ? "closed the roulette" : "fechou a roleta";
      case "exit": return en ? "left the app (root)" : "saiu do app (raiz)";
      case "exit-unavailable": return en ? "root, but no exit available" : "raiz, sem saída disponível";
      case "handled": return en ? "handled (layer)" : "tratado (camada)";
      case "reserve": return en ? "left to the layer reserve" : "deixado para a reserva da camada";
      case "none": return en ? "no action" : "sem ação";
      default: return action ? String(action) : dash;
    }
  };
  const lastPressText = lastPress
    ? `${new Date(lastPress.lastPressAt as number).toLocaleTimeString(en ? "en-US" : "pt-BR")} · ${actionText(lastPress.lastAction)}`
    : dash;

  const offlineDiag = read(() =>
    typeof w.__lxOfflineDbDiag === "function" ? w.__lxOfflineDbDiag() : (w.__lxOfflineDbDiag ?? null),
  );
  const sheetText =
    offlineDiag?.action === "buscar-habilitado"
      ? en ? "Search kept enabled offline (database)" : "Buscar mantido ativo offline (banco)"
      : offlineDiag?.action === "sem-banco-manual"
        ? en ? "No database: manual only offline" : "Sem banco: só manual offline"
        : offlineDiag?.action
          ? String(offlineDiag.action)
          : dash;

  // On the server surface there is no local layer and no package
  // on the device to report: the rows say where the database
  // actually lives and what offline can honestly do here,
  // instead of layer readings that would only show "—".
  const rows: Array<[string, string]> =
    databaseSurface() === "server"
      ? [
          [en ? "Version" : "Versão", APP_VERSION_LABEL],
          [en ? "Database" : "Banco", choiceText],
          [
            en ? "Where the database lives" : "Onde fica o banco",
            en ? "On the server — nothing downloads to this device" : "No servidor — nada baixa neste aparelho",
          ],
          [en ? "Detected network" : "Rede detectada", netText],
          [
            en ? "Offline search" : "Busca offline",
            choice === true
              ? en
                ? "Forced offline searches the server; with no internet, manual only"
                : "Offline forçado busca no servidor; sem internet, só o manual"
              : en
                ? "Manual only"
                : "Só o manual",
          ],
        ]
      : [
    [en ? "Layer build" : "Build da camada", buildText],
    [en ? "Database" : "Banco", choiceText],
    [en ? "Detected network" : "Rede detectada", netText],
    [en ? "Packages loaded" : "Pacotes carregados", packagesText],
    [en ? "Last database search" : "Última busca no banco", lastQueryText],
    [en ? "Back button registered" : "Voltar registrado", backText],
    [en ? "Last back press" : "Último toque no voltar", lastPressText],
    [en ? "Offline sheet" : "Folha offline", sheetText],
        ];
  return (
    <div className="mt-3 border-t border-[var(--border)] pt-2">
      <button type="button" aria-expanded={diagOpen} onClick={() => setDiagOpen(!diagOpen)}
        className="text-[11px] font-medium text-[var(--dim)] underline-offset-2 hover:underline">
        {en ? "Analyze database" : "Analisar banco de dados"} {diagOpen ? "▴" : "▾"}
      </button>
      {diagOpen && (
        <>
          <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--dim)]">
            {en ? "Diagnostics" : "Diagnóstico"}
          </p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px] leading-relaxed">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--dim)]">{label}</dt>
                <dd className="text-[var(--text)]">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}

// ---------------- Install ("Adicionar à tela de início") ----------------
// Shared by the welcome screen, the home banner and Ajustes: on
// Android/Chrome the browser offers a real install prompt
// (beforeinstallprompt) which the button triggers; on iOS there
// is no such prompt, so the button opens the step-by-step tutorial
// (InstallTutorial below) with both systems explained.
// Already running from the home screen (standalone) there is nothing
// to offer.
function useInstall() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installHelp, setInstallHelp] = useState(false);
  const [isStandalone] = useState(
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  const runInstall = async () => {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") setInstallEvent(null);
      return;
    }
    setInstallHelp((v) => !v);
  };
  return { installEvent, installHelp, isStandalone, isIos, runInstall };
}

// The install tutorial shows BOTH systems side by side — Android
// explained, then iOS explained — instead of guessing the visitor's
// phone from the user agent: whoever reads it finds their own steps
// at a glance. "iOS", never "iPhone" (Daniel's wording: the system,
// not the device). Shared by the InstallButton and Ajustes so the
// two places can never drift apart.
function InstallTutorial() {
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-[var(--surface)] p-3 text-left">
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--gold)]">Android</p>
        <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--text)]">
          <li>Abra esta página no Chrome.</li>
          <li>Toque no menu do navegador (os três pontinhos).</li>
          <li>Toque em “Instalar app” ou “Adicionar à tela inicial” e confirme.</li>
        </ol>
        <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
          Se a opção não aparecer, feche e abra a página de novo e tente outra vez.
        </p>
      </div>
      <div>
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--gold)]">iOS</p>
        <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-[var(--text)]">
          <li>Abra esta página no Safari.</li>
          <li>Toque no botão Compartilhar (o quadrado com a seta para cima).</li>
          <li>Toque em “Adicionar à Tela de Início” e confirme.</li>
        </ol>
      </div>
      <p className="text-xs leading-relaxed text-[var(--dim)]">
        O Lumière ganha um ícone próprio na tela de início e abre como um app, sem barra de navegador.
      </p>
    </div>
  );
}

function InstallButton({ variant = "gold" }: { variant?: "gold" | "outline" }) {
  const { installEvent, installHelp, isStandalone, runInstall } = useInstall();
  // Inside the APK the app is already installed: no button, no tutorial.
  if (isStandalone || isApkMode()) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => void runInstall()}
        className={
          variant === "gold"
            ? "flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]"
            : "flex items-center gap-1.5 rounded-full border border-[var(--gold)] px-4 py-2 text-sm font-semibold text-[var(--gold)]"
        }
      >
        <Download size={15} aria-hidden /> Adicionar à tela de início
      </button>
      {installHelp && !installEvent && <InstallTutorial />}
    </div>
  );
}

// ---------------- Settings ----------------

// TMDB linking panel — shared by Ajustes → Fontes de imagens and
// the poster/backdrop picker ("Escolher imagem"). The card
// "TMDB para mais pôsteres e fundos" opens a plain-text tutorial
// (create the free account, ask for the API key, paste it here);
// the key field + "Sincronizar com o TMDB" button link the user's
// OWN key and sync the catalog's artwork with TMDB as the main
// base (server-side: the key is validated by TMDB itself, saved,
// and the backdrops re-resolve — it is never shown again and
// never embedded for anyone else). A completed sync is MARKED as
// completed, persistently: the server stamps settings.tmdbSyncedAt
// and the panel shows a gold OK check + "Sincronizado" + when it
// happened, so the sync never finishes in silence again.
// In the picker the panel is only rendered while NOT synced:
// once the OK lands it disappears from there and this panel
// remains only in Ajustes, where the key can be removed.
function TmdbLinkPanel({
  lang,
  tmdbKeySet,
  tmdbSyncedAt,
  onSynced,
}: {
  lang: "pt" | "en";
  tmdbKeySet: boolean;
  tmdbSyncedAt: number;
  onSynced?: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  // The sync that just finished in THIS panel (counts included);
  // the persisted stamp (tmdbSyncedAt prop) takes over on refetch.
  const [justSynced, setJustSynced] = useState<{ at: number; synced: number; total: number } | null>(null);
  const sync = useMutation({
    mutationFn: async (apiKey: string) => await api.syncTmdb({ apiKey }),
    onSuccess: (r) => {
      if (r.status === "synced") {
        setDraft("");
        setMsg(null);
        setJustSynced({ at: r.syncedAt, synced: r.synced, total: r.total });
        queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
        onSynced?.();
      } else if (r.status === "invalid_key") {
        setMsg(
          lang === "en"
            ? "TMDB did not accept this key. Check that you copied the API Key (the long one, from the API area) and try again."
            : "O TMDB não aceitou essa chave. Confira se você copiou a Chave da API (a longa, da área de API) e tente de novo.",
        );
      } else if (r.status === "no_key") {
        setMsg(lang === "en" ? "Paste your TMDB API key in the field first." : "Cole sua chave de API do TMDB no campo primeiro.");
      } else {
        setMsg(lang === "en" ? "Could not reach TMDB right now. Try again in a moment." : "Não consegui falar com o TMDB agora. Tente de novo em instantes.");
      }
    },
    onError: () => setMsg(lang === "en" ? "The sync failed. Try again in a moment." : "A sincronização falhou. Tente de novo em instantes."),
  });
  const remove = useMutation({
    mutationFn: async () => await api.updateSettings({ tmdbApiKey: "" }),
    onSuccess: () => {
      setJustSynced(null);
      setMsg(lang === "en" ? "TMDB key removed." : "Chave do TMDB removida.");
      queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
      onSynced?.();
    },
    onError: () => setMsg(lang === "en" ? "Could not remove the key now." : "Não consegui remover a chave agora."),
  });
  const steps =
    lang === "en"
      ? [
          "Open themoviedb.org and create your free account: tap “Join TMDB” at the top of the site, fill in a username, password and email, then confirm through the email they send you.",
          "Sign in and open your settings: tap your avatar (top corner) and choose “Settings”.",
          "In the settings side menu, open “API”.",
          "Ask for a key: tap “create” / “click here” in the API Key area and fill in the short form (personal use is fine). Accept the terms and submit.",
          "Copy the “API Key” — the long sequence of letters and numbers shown on that page (you do not need the longer read-access token).",
          "Come back here, paste the key in the field below and tap “Sync with TMDB”. Done: posters, backdrops and screenshots now come from TMDB first.",
        ]
      : [
          "Abra themoviedb.org e crie sua conta gratuita: no topo do site, toque em “Junte-se ao TMDB” (Join TMDB), preencha nome de usuário, senha e e-mail, e confirme pelo e-mail que eles enviam.",
          "Entre na sua conta e abra as configurações: toque no seu avatar (canto superior) e escolha “Configurações” (Settings).",
          "No menu lateral das configurações, abra “API”.",
          "Peça uma chave: na área de API, toque em “criar” (create) / “clique aqui” e preencha o formulário curto (uso pessoal serve). Aceite os termos e envie.",
          "Copie a “Chave da API” (API Key) — a sequência longa de letras e números que aparece nessa página (não precisa do token de leitura, que é ainda maior).",
          "Volte aqui, cole a chave no campo abaixo e toque em “Sincronizar com o TMDB”. Pronto: pôsteres, fundos e screenshots passam a vir do TMDB primeiro.",
        ];
  // The completed state: this panel's own just-finished sync wins;
  // otherwise the persisted stamp from the settings. Either way,
  // once a sync completed, the panel SAYS so — OK check included.
  const doneAt = justSynced?.at ?? (tmdbSyncedAt > 0 ? tmdbSyncedAt : 0);
  const isDone = tmdbKeySet && doneAt > 0;
  const doneWhen = isDone
    ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "pt-BR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(doneAt))
    : "";
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <button
        type="button"
        onClick={() => setTutorialOpen((o) => !o)}
        aria-expanded={tutorialOpen}
        className="name-toggle flex w-full items-center gap-3 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--gold)]">
          {isDone ? <Check size={18} aria-hidden /> : <KeyRound size={18} aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--text)]">
            {lang === "en" ? "TMDB for more posters and backdrops" : "TMDB para mais pôsteres e fundos"}
          </span>
          <span className="block text-xs text-[var(--dim)]">
            {isDone
              ? lang === "en"
                ? `Synced — ${doneWhen}`
                : `Sincronizado — ${doneWhen}`
              : tmdbKeySet
                ? lang === "en"
                  ? "Linked — tap to see the tutorial again"
                  : "Vinculado — toque para rever o tutorial"
                : lang === "en"
                  ? "Tap to see how to create the account and get your free key"
                  : "Toque para ver como criar a conta e pedir sua chave gratuita"}
          </span>
        </span>
        <ChevronDown size={16} aria-hidden className={`shrink-0 text-[var(--dim)] transition ${tutorialOpen ? "rotate-180" : ""}`} />
      </button>
      {isDone && (
        <p className="mt-3 flex items-start gap-2.5 rounded-xl bg-[var(--surface2)] p-3 text-[13px] leading-relaxed text-[var(--text)]" role="status">
          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-[var(--on-accent)]">
            <Check size={13} strokeWidth={3} aria-hidden />
          </span>
          <span>
            <span className="font-semibold">{lang === "en" ? "Synced with TMDB." : "Sincronizado com o TMDB."}</span>{" "}
            {justSynced
              ? lang === "en"
                ? `${justSynced.synced} of ${justSynced.total} title backdrops were refreshed from the artwork bases, TMDB first.`
                : `${justSynced.synced} de ${justSynced.total} fundos do catálogo foram atualizados pelas bases de arte, TMDB primeiro.`
              : lang === "en"
                ? `Last sync: ${doneWhen}.`
                : `Última sincronização: ${doneWhen}.`}
          </span>
        </p>
      )}
      {tutorialOpen && (
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-[var(--text)]">
          {steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex gap-2">
        <input
          {...FIELDS.syncTmdb.apiKey}
          type="password"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-label={lang === "en" ? "Your TMDB API key" : "Sua chave de API do TMDB"}
          placeholder={
            tmdbKeySet
              ? "••••••••••••••••"
              : lang === "en"
                ? "Paste your TMDB API key"
                : "Cole sua chave de API do TMDB"
          }
          className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--text)]"
        />
        {tmdbKeySet && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
            className="rounded-full bg-[var(--surface2)] px-4 py-2 text-[13px] font-medium text-[var(--text)] disabled:opacity-40"
          >
            {lang === "en" ? "Remove" : "Remover"}
          </button>
        )}
      </div>
      <button
        type="button"
        disabled={sync.isPending || (!draft.trim() && !tmdbKeySet)}
        onClick={() => sync.mutate(draft.trim())}
        aria-label={
          isDone && !draft.trim()
            ? lang === "en"
              ? "Synced with TMDB — tap to sync again"
              : "Sincronizado com o TMDB — toque para sincronizar de novo"
            : undefined
        }
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[var(--gold)] px-4 py-2.5 text-sm font-semibold text-[#171205] disabled:opacity-40"
      >
        {sync.isPending ? (
          lang === "en" ? (
            "Syncing with TMDB…"
          ) : (
            "Sincronizando com o TMDB…"
          )
        ) : isDone && !draft.trim() ? (
          <>
            <Check size={16} strokeWidth={3} aria-hidden />
            {lang === "en" ? "Synced" : "Sincronizado"}
          </>
        ) : lang === "en" ? (
          "Sync with TMDB"
        ) : (
          "Sincronizar com o TMDB"
        )}
      </button>
      <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">
        {lang === "en"
          ? "Your key stays only in this app, is never shown again and never enters the backup files. Each person uses their own key."
          : "Sua chave fica guardada só neste app, nunca é mostrada de novo e não entra nos arquivos de backup. Cada pessoa usa a própria chave."}
      </p>
      {msg && <p className="mt-2 rounded-xl bg-[var(--surface2)] p-2.5 text-xs text-[var(--text)]">{msg}</p>}
    </div>
  );
}

// ---------------- Updates (Atualizações) ----------------
// Ajustes → Atualizações: "Buscar atualização" asks the server to
// check the GitHub releases of daniel2mt/lumiere (tags
// lumiere-apk-vX) for a newer APK than the running version (1.0.3).
// A newer build shows its version and the download link for the
// release's .apk; otherwise the answer is simply "Você está na
// versão mais recente". The same check also runs automatically
// when the app opens — at most once a day, only online, silent
// when there is nothing new (see the App shell below).
type ApkUpdateResult = Awaited<ReturnType<typeof api.checkApkUpdate>>;

function UpdatesSection({ lang }: { lang: "pt" | "en" }) {
  const en = lang === "en";
  const [phase, setPhase] = useState<"idle" | "checking" | "done" | "error">("idle");
  const [result, setResult] = useState<ApkUpdateResult | null>(null);
  const check = async () => {
    setPhase("checking");
    try {
      const r = await api.checkApkUpdate({});
      if (!r.ok) {
        setPhase("error");
        return;
      }
      setResult(r);
      setPhase("done");
      // A manual check also counts as today's automatic one.
      try {
        window.localStorage.setItem("lumiere-apk-check-at", String(Date.now()));
      } catch {
        // storage unavailable: the automatic check just runs again
      }
    } catch {
      setPhase("error");
    }
  };
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
        {en ? "Updates" : "Atualizações"}
      </h3>
      <p className="mb-3 text-sm leading-relaxed text-[var(--dim)]">
        {en
          ? `You are running version ${APP_VERSION_LABEL}. New APK builds are published on GitHub — check whether one is waiting.`
          : `Você está na versão ${APP_VERSION_LABEL}. As novas versões do APK são publicadas no GitHub — verifique se há uma esperando.`}
      </p>
      <button
        type="button"
        disabled={phase === "checking"}
        onClick={() => void check()}
        className="flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205] disabled:opacity-50"
      >
        <Download size={15} aria-hidden />{" "}
        {phase === "checking" ? (en ? "Checking…" : "Buscando…") : en ? "Check for updates" : "Buscar atualização"}
      </button>
      {phase === "done" && result && result.updateAvailable && (
        <div className="mt-3 rounded-xl bg-[var(--surface)] p-3">
          <p className="text-sm font-semibold text-[var(--text)]">
            {en ? `New version available: ${result.latestVersion}` : `Nova versão disponível: ${result.latestVersion}`}
          </p>
          {result.downloadUrl && (
            <a
              href={result.downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]"
            >
              <Download size={15} aria-hidden /> {en ? "Download the APK" : "Baixar o APK"}
            </a>
          )}
        </div>
      )}
      {phase === "done" && result && !result.updateAvailable && (
        <p className="mt-3 flex items-center gap-1.5 text-sm text-[var(--text)]" role="status">
          <Check size={15} className="text-[var(--gold)]" aria-hidden />
          {en ? "You're on the latest version" : "Você está na versão mais recente"}
        </p>
      )}
      {phase === "error" && (
        <p className="mt-3 text-sm text-[var(--dim)]" role="status">
          {en
            ? "Couldn't check right now — check your connection and try again in a moment."
            : "Não consegui verificar agora — confira sua conexão e tente de novo em instantes."}
        </p>
      )}
    </div>
  );
}

function SettingsView({ state, onResetDone }: { state: State; onResetDone: () => void }) {
  const queryClient = useQueryClient();
  const s = state.settings;
  const update = useMutation({
    mutationFn: async (args: Parameters<typeof api.updateSettings>[0]) => await api.updateSettings(args),
    onSuccess: (_data, args) => {
      queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
      if (args.databaseEnabled !== undefined) {
        queryClient.invalidateQueries({ queryKey: ["title-search-fast"] });
        queryClient.invalidateQueries({ queryKey: ["title-search-refine"] });
        queryClient.invalidateQueries({ queryKey: ["person-bio"] });
      }
    },
  });
  const [themesOpen, setThemesOpen] = useState(false);
  const { installEvent, installHelp, isStandalone, runInstall } = useInstall();
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [choosingDest, setChoosingDest] = useState(false);
  // Google Drive panel: link state comes from the connector itself
  // (never a hand-made sign-in); sync sends the same three files
  // straight into the "Lumiere Backup" folder.
  const [driveMsg, setDriveMsg] = useState<string | null>(null);
  const [driveSyncBusy, setDriveSyncBusy] = useState(false);
  const driveQ = useQuery({
    queryKey: ["drive-status"],
    queryFn: () => api.getDriveStatus({}),
    enabled: s.backupLocation === "drive",
    staleTime: 60_000,
    retry: false,
  });
  const syncDrive = async () => {
    setDriveSyncBusy(true);
    setDriveMsg(null);
    try {
      const r = await api.syncDriveBackup({});
      setDriveMsg(r.message);
      if (r.ok) queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
    } catch {
      setDriveMsg("Não consegui sincronizar com o Google Drive agora. Tente de novo em instantes.");
    } finally {
      setDriveSyncBusy(false);
    }
  };
  // Unlink the Google Drive account: the connector runs the
  // disconnect; when it issues an official URL, the person finishes
  // in the browser — the link stays on screen here even after the
  // backup destination stops being Drive.
  const [driveUnlinkConfirm, setDriveUnlinkConfirm] = useState(false);
  const [driveUnlinkBusy, setDriveUnlinkBusy] = useState(false);
  const [driveDisconnectUrl, setDriveDisconnectUrl] = useState<string | null>(null);
  const [driveUnlinkMsg, setDriveUnlinkMsg] = useState<string | null>(null);
  const unlinkDrive = async () => {
    setDriveUnlinkBusy(true);
    setDriveUnlinkMsg(null);
    try {
      const r = await api.unlinkDrive({});
      setDriveUnlinkMsg(r.message);
      if (r.ok) {
        setDriveDisconnectUrl(r.disconnectUrl);
        setDriveUnlinkConfirm(false);
        queryClient.invalidateQueries({ queryKey: ["drive-status"] });
        queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
      }
    } catch {
      setDriveUnlinkMsg("Não consegui desvincular o Google Drive agora. Tente de novo em instantes.");
    } finally {
      setDriveUnlinkBusy(false);
    }
  };
  // Cache: size/limit come from the server (the limit is the
  // person's own slider, 20–300 MB); clearing is a two-tap confirm.
  const cacheQ = useQuery({
    queryKey: ["cache-info"],
    queryFn: () => api.getCacheInfo({}),
    staleTime: 30_000,
    retry: false,
  });
  const [cacheLimitDraft, setCacheLimitDraft] = useState<number | null>(null);
  // Artwork source keys (TMDB / Fanart.tv): write-only fields — the
  // saved key itself never comes back to the screen, only whether
  // one exists.
  // (The TMDB draft lives inside TmdbLinkPanel, shared with the
  // art picker; only the Fanart draft is local to this view.)
  const [fanartKeyDraft, setFanartKeyDraft] = useState("");
  const [artKeyMsg, setArtKeyMsg] = useState<string | null>(null);
  const [cacheClearConfirm, setCacheClearConfirm] = useState(false);
  const [cacheMsg, setCacheMsg] = useState<string | null>(null);
  // Redefinir o app: full wipe back to the first-run state. Two-tap
  // confirm like the cache clear, but the copy spells out that this
  // one is irreversible and erases the catalog itself.
  const [resetConfirm, setResetConfirm] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const resetMut = useMutation({
    mutationFn: async () => await api.resetApp({}),
    onSuccess: () => {
      setResetConfirm(false);
      // A navegação zera JUNTO com os dados: a raiz leva a aba de
      // volta para Filmes e fecha tudo o que estava aberto, para o
      // app renascer como na primeira abertura — sem passar por
      // Ajustes depois do onboarding.
      onResetDone();
      // Settings are factory defaults again (interests empty), so
      // refetching the state hands the screen back to the first-run
      // welcome/onboarding flow by itself.
      queryClient.invalidateQueries();
    },
    onError: () =>
      setResetMsg(
        s.language === "en"
          ? "I couldn't reset the app just now. Try again in a moment."
          : "Não consegui redefinir o app agora. Tente de novo em instantes.",
      ),
  });
  const clearCacheMut = useMutation({
    mutationFn: async () => await api.clearCache({}),
    onSuccess: (r) => {
      setCacheClearConfirm(false);
      setCacheMsg(
        r.freedBytes > 0
          ? `Cache limpo — ${(r.freedBytes / 1_000_000).toFixed(1).replace(".", ",")} MB liberados. Seu catálogo, capas em uso e notas não foram tocados.`
          : "Cache limpo. Seu catálogo, capas em uso e notas não foram tocados.",
      );
      queryClient.invalidateQueries({ queryKey: ["cache-info"] });
    },
    onError: () => setCacheMsg("Não consegui limpar o cache agora. Tente de novo em instantes."),
  });
  // Automatic backup pending right here (the same rule the top bar
  // uses): the server raised the flag, or the schedule is "on open"
  // and nothing has gone out today.
  const backupDueHere = (() => {
    if (!(s.backupLocation === "local" || s.backupLocation === "drive")) return false;
    if (s.backupDue) return true;
    if (s.backupSchedule === "open") {
      if (!s.backupLastAt) return true;
      const last = new Date(s.backupLastAt);
      const now = new Date();
      return last.getFullYear() !== now.getFullYear() || last.getMonth() !== now.getMonth() || last.getDate() !== now.getDate();
    }
    return false;
  })();
  const importRef = useRef<HTMLInputElement>(null);
  const seg = "rounded-full px-3 py-1.5 text-[13px] font-medium";
  const segOn = "bg-[var(--gold)] font-semibold text-[#171205]";
  const segOff = "bg-[var(--surface)] text-[var(--dim)]";

  // Destinos reais de backup: neste aparelho ou no Google Drive
  // (o único provedor com sincronização de verdade). A antiga opção
  // "outra nuvem" (OneDrive, iCloud…) saiu por enquanto — ela nunca
  // sincronizou, era só o compartilhar do aparelho com outro nome;
  // quem a tinha escolhida volta a ser perguntado na próxima vez.
  // Anotado no DATA-PLAN para as próximas builds.
  const backupDest: "local" | "drive" | null =
    s.backupLocation === "local" || s.backupLocation === "drive" ? s.backupLocation : null;

  // The backup always goes out as one package — the "Lumiere Backup"
  // folder holding the TXT list, the complete JSON and the info.txt
  // (date, app version, catalog size) — never as a lone file download.
  const runBackup = async (dest: "local" | "online" | "drive") => {
    setBackupBusy(true);
    setBackupMsg(null);
    const sent = () => {
      // A completed send also settles the automatic-backup schedule.
      void api.markBackupDone({}).catch(() => undefined);
    };
    try {
      const r = await api.exportBackup({});
      if (dest === "local") {
        const picker = directoryPicker();
        if (picker) {
          try {
            const root = await picker({ mode: "readwrite" });
            const folder = await root.getDirectoryHandle("Lumiere Backup", { create: true });
            const writeInto = async (name: string, text: string) => {
              const fh = await folder.getFileHandle(name, { create: true });
              const ws = await fh.createWritable();
              await ws.write(text);
              await ws.close();
            };
            await writeInto("catalogo.txt", r.txt);
            await writeInto("backup-completo.json", r.json);
            await writeInto("info.txt", r.info);
            setBackupMsg(`Backup salvo com ${r.count} títulos dentro da pasta “Lumiere Backup”: catalogo.txt, backup-completo.json e info.txt.`);
            sent();
            return;
          } catch (e) {
            if (e instanceof DOMException && e.name === "AbortError") {
              setBackupMsg("Você cancelou a escolha da pasta, então o backup não foi salvo.");
              return;
            }
            // Any other failure falls through to the ZIP package below.
          }
        }
        downloadBlob("Lumiere Backup.zip", backupZip(r.txt, r.json, r.info));
        setBackupMsg(`Backup gerado com ${r.count} títulos no arquivo “Lumiere Backup.zip” — dentro dele já vem a pasta “Lumiere Backup” com o TXT da lista, o JSON completo e o info.txt.`);
        sent();
        return;
      }
      const zip = backupZip(r.txt, r.json, r.info);
      const file = new File([zip], "Lumiere Backup.zip", { type: "application/zip" });
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
        share?: (data: { files: File[]; title?: string }) => Promise<void>;
      };
      if (typeof nav.canShare === "function" && typeof nav.share === "function" && nav.canShare({ files: [file] })) {
        try {
          await nav.share({ files: [file], title: "Lumiere Backup" });
          setBackupMsg(
            dest === "drive"
              ? `Backup com ${r.count} títulos pronto: no compartilhar, escolha o Google Drive e salve na pasta “Lumiere Backup” (crie a pasta se ela ainda não existir).`
              : `Backup com ${r.count} títulos pronto para salvar: escolha o Google Drive e guarde na pasta “Lumiere Backup”.`,
          );
          sent();
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") {
            setBackupMsg("O compartilhamento foi cancelado, então o backup não foi salvo na nuvem.");
            return;
          }
        }
      }
      downloadBlob("Lumiere Backup.zip", zip);
      setBackupMsg(
        dest === "drive"
          ? `Backup gerado com ${r.count} títulos no arquivo “Lumiere Backup.zip” — abra o Google Drive, crie a pasta “Lumiere Backup” (se ainda não existir) e envie esse arquivo para dentro dela.`
          : `Backup gerado com ${r.count} títulos no arquivo “Lumiere Backup.zip” — envie esse arquivo para a pasta “Lumiere Backup” do seu Google Drive.`,
      );
      sent();
    } catch {
      setBackupMsg("Não consegui gerar o backup agora. Tente de novo em instantes.");
    } finally {
      setBackupBusy(false);
    }
  };

  const startBackup = () => {
    // First time: ask where the backup should live before generating it.
    if (backupDest) void runBackup(backupDest);
    else setChoosingDest(true);
  };

  const chooseDest = (dest: "local" | "online" | "drive") => {
    setChoosingDest(false);
    update.mutate({ backupLocation: dest });
    // Google Drive opens its own panel instead (link the account,
    // then sync) — it does not fire the share-sheet backup at once.
    if (dest !== "drive") void runBackup(dest);
  };

  return (
    <section aria-label="Ajustes" className="mx-auto max-w-xl space-y-6">
      {/* In the APK the local layer owns this card (it knows the
          package state and whether the choice actually saved);
          rendering this one too would duplicate it with the wrong
          weight. Web and server keep the native card below. The
          diagnostics (dev65) live in the card where it shows, and
          as their own discreet block in the APK, where the card
          itself is the layer's — otherwise the back-button and
          layer-build readings would be invisible exactly on the
          surface they exist for. */}
      {databaseSurface() === "apk" && (
      <div className="rounded-3xl border border-[var(--gold)]/50 bg-[var(--surface)] p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
          <Star size={14} className="text-[var(--gold)]" fill="currentColor" aria-hidden />
          {s.language === "en" ? "Database" : "Banco de dados"}
        </h3>
        <DatabaseDiagnostics lang={s.language === "en" ? "en" : "pt"} databaseEnabled={s.databaseEnabled} />
      </div>
      )}
      {databaseSurface() !== "apk" && (
      <div className="rounded-3xl border border-[var(--gold)]/50 bg-[var(--surface)] p-4">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
          <Star size={14} className="text-[var(--gold)]" fill="currentColor" aria-hidden />
          {s.language === "en" ? "Database" : "Banco de dados"}
        </h3>
        <p className="mt-1 text-sm font-bold text-[var(--gold)]">
          {databaseCopy(s.language === "en" ? "en" : "pt").star}
        </p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--dim)]">
          {databaseCopy(s.language === "en" ? "en" : "pt").text}
          {s.language === "en" ? " Database 1.0." : " Banco 1.0."}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label={s.language === "en" ? "Database" : "Banco de dados"}>
          <button type="button" aria-pressed={s.databaseEnabled === true} onClick={() => update.mutate({ databaseEnabled: true })} className={`${seg} ${s.databaseEnabled === true ? segOn : segOff}`}>
            {s.language === "en" ? "Activate" : "Ativar"}
          </button>
          <button type="button" aria-pressed={s.databaseEnabled === false} onClick={() => update.mutate({ databaseEnabled: false })} className={`${seg} ${s.databaseEnabled === false ? segOn : segOff}`}>
            {s.language === "en" ? "Deactivate" : "Desativar"}
          </button>
          <span className="text-xs text-[var(--dim)]" role="status">
            {s.databaseEnabled === true
              ? s.language === "en" ? "Activated" : "Ativado"
              : s.databaseEnabled === false
                ? s.language === "en" ? "Deactivated" : "Desativado"
                : s.language === "en" ? "Not decided yet" : "Ainda não decidido"}
          </span>
        </div>
        {update.isError && update.variables?.databaseEnabled !== undefined && (
          <p className="mt-2 text-xs font-semibold leading-relaxed text-[#E0654F]" role="alert">
            {s.language === "en"
              ? "I couldn't save that choice. Free up some space and tap again."
              : "Não consegui guardar essa escolha. Libere espaço e toque de novo."}
          </p>
        )}
        <DatabaseDiagnostics lang={s.language === "en" ? "en" : "pt"} databaseEnabled={s.databaseEnabled} />
      </div>
      )}
      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Tema</h3>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tema">
          {(
            [
              ["system", "Sistema"],
              ["dark", "Escuro"],
              ["light", "Claro"],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={s.theme === v} onClick={() => update.mutate({ theme: v })} className={`${seg} ${s.theme === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-[var(--dim)]">No modo Sistema, o Lumière segue o tema atual do seu aparelho.</p>
      </div>

      <div>
        {/* The nine themes stay tucked behind this button so Ajustes
            does not turn into a wall of swatches; opening it reveals
            the grid, with the current theme named on the button. */}
        <button
          type="button"
          aria-expanded={themesOpen}
          aria-label={`Temas — atual: ${s.language === "en" ? (COLOR_THEMES.find((c) => c.id === s.colorTheme)?.en ?? "Projector Light") : (COLOR_THEMES.find((c) => c.id === s.colorTheme)?.pt ?? "Luz de Projetor")}`}
          onClick={() => setThemesOpen((v) => !v)}
          className="name-toggle flex w-full items-center justify-between gap-2 py-0.5"
        >
          <span className="text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Temas</span>
          <span className="flex items-center gap-2">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: (COLOR_THEMES.find((c) => c.id === s.colorTheme) ?? COLOR_THEMES[0]).accent }} />
            <span className="text-sm text-[var(--text)]">{s.language === "en" ? (COLOR_THEMES.find((c) => c.id === s.colorTheme)?.en ?? "Projector Light") : (COLOR_THEMES.find((c) => c.id === s.colorTheme)?.pt ?? "Luz de Projetor")}</span>
            <ChevronDown size={16} aria-hidden className={`text-[var(--dim)] transition ${themesOpen ? "rotate-180" : ""}`} />
          </span>
        </button>
        {themesOpen && (
        <>
        <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Temas de cor">
          {COLOR_THEMES.map((ct) => {
            const selected = (s.colorTheme as ColorThemeId) === ct.id;
            return (
              <button
                key={ct.id}
                type="button"
                aria-pressed={selected}
                onClick={() => update.mutate({ colorTheme: ct.id })}
                className="flex flex-col items-center gap-1.5 rounded-2xl border bg-[var(--surface)] p-2.5"
                style={{ borderColor: selected ? ct.accent : "var(--border)", borderWidth: selected ? 2 : 1 }}
              >
                <span aria-hidden className="relative block h-9 w-full overflow-hidden rounded-lg" style={{ background: ct.bg }}>
                  <span className="absolute bottom-1.5 left-1.5 h-2.5 w-2.5 rounded-full" style={{ background: ct.accent }} />
                  <span className="absolute bottom-[7px] left-6 right-2 h-[3px] rounded-full opacity-70" style={{ background: ct.accent }} />
                </span>
                <span className={`text-center text-[12px] leading-tight ${selected ? "font-semibold text-[var(--text)]" : "text-[var(--dim)]"}`}>
                  {s.language === "en" ? ct.en : ct.pt}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-[var(--dim)]">Cada tema muda o tom de destaque; o fundo continua no preto de cinema, só com um sopro da mesma cor — o Lumière continua o mesmo. Vale no modo escuro e no claro.</p>
        </>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Idioma / Language</h3>
        <div className="flex gap-1.5" role="group" aria-label="Idioma">
          {(
            [
              ["pt", "Português"],
              ["en", "English"],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={s.language === v} onClick={() => update.mutate({ language: v })} className={`${seg} ${s.language === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
      </div>

      {s.interests.includes("anime") && (
        <div>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Títulos de anime</h3>
          <div className="flex gap-1.5" role="group" aria-label="Idioma dos títulos de anime">
            {(
              [
                ["en", "Inglês"],
                ["jp", "Japonês (romaji)"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={s.animeTitleLang === v} onClick={() => update.mutate({ animeTitleLang: v })} className={`${seg} ${s.animeTitleLang === v ? segOn : segOff}`}>{l}</button>
            ))}
          </div>
          <p className="mt-1 text-xs text-[var(--dim)]">Vale para todos os animes, em todas as listas. Dentro da tela de um anime, tocar no nome só mostra o outro nome ali, como consulta — a lista não muda.</p>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Suas abas</h3>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">O que você gosta de assistir — as abas de baixo mostram só o que estiver marcado, nesta ordem: Filmes, Séries e Animes primeiro; depois as categorias que, quando marcadas, saem das abas de origem e ganham aba própria (novelas e doramas, curtas, animação, documentários, reality, stand-up e infantil).</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suas abas e categorias">
          {(
            [
              ["film", "Filmes"],
              ["series", "Séries"],
              ["anime", "Animes"],
              ["novela", "Novelas e doramas"],
              ["shorts", "Curtas-metragens"],
              ["anim", "Animação"],
              ["docs", "Documentários"],
              ["reality", "Reality"],
              ["standup", "Stand-up"],
              ["kids", "Infantil"],
            ] as Array<[Interest, string]>
          ).map(([v, l]) => {
            const selected = s.interests.includes(v);
            return (
              <button
                key={v}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  // At least one category always stays: the last
                  // marked one cannot be unmarked.
                  if (selected && s.interests.length === 1) return;
                  const next = selected ? s.interests.filter((k) => k !== v) : [...s.interests, v];
                  const order: Interest[] = ["film", "series", "anime", "novela", "shorts", "anim", "docs", "reality", "standup", "kids"];
                  update.mutate({ interests: order.filter((k) => next.includes(k)) });
                }}
                className={`${seg} ${selected ? segOn : segOff}`}
              >
                {l}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Extras</h3>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Não são categorias de conteúdo — são extras do app. Vêm ligados; desligue para escondê-los.</p>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Coleções — filmografias e sagas reunidas</p>
        <div className="mb-3 flex gap-1.5" role="group" aria-label="Coleções">
          {(
            [
              [true, "Ligada"],
              [false, "Desligada"],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={s.showCollections === v} onClick={() => update.mutate({ showCollections: v })} className={`${seg} ${s.showCollections === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Roleta — sorteia o que assistir quando bate a dúvida</p>
        <div className="flex gap-1.5" role="group" aria-label="Roleta">
          {(
            [
              [true, "Ligada"],
              [false, "Desligada"],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={s.showRoulette === v} onClick={() => update.mutate({ showRoulette: v })} className={`${seg} ${s.showRoulette === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Movimento e fundo</h3>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Transições suaves ao abrir telas e tocar nos itens</p>
        <div className="mb-3 flex gap-1.5" role="group" aria-label="Transições suaves">
          {(
            [
              [true, "Ligado"],
              [false, "Desligado"],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={s.transitionsEnabled === v} onClick={() => update.mutate({ transitionsEnabled: v })} className={`${seg} ${s.transitionsEnabled === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Degradê do fundo (backdrop) na tela do título</p>
        <div className="flex gap-1.5" role="group" aria-label="Degradê do fundo do título">
          {(
            [
              [true, "Ligado"],
              [false, "Desligado"],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={s.gradientEnabled === v} onClick={() => update.mutate({ gradientEnabled: v })} className={`${seg} ${s.gradientEnabled === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Modo offline</h3>
        <div className="flex gap-1.5" role="group" aria-label="Modo offline">
          {(
            [
              [false, "Automático"],
              [true, "Ativar agora"],
            ] as const
          ).map(([v, l]) => (
            <button key={l} type="button" aria-pressed={s.forceOffline === v} onClick={() => update.mutate({ forceOffline: v })} className={`${seg} ${s.forceOffline === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
        <p className="mt-1 text-xs text-[var(--dim)]">
          No Automático, o app entra em modo offline sozinho quando fica sem internet. No modo offline você vê a lista simples com tudo que já está salvo, pode continuar usando e cadastrando manualmente — e, quando a internet volta, ele sincroniza tudo sozinho.
        </p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Selo da classificação na capa</h3>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Canto do selo de classificação">
          {(
            [
              ["tl", "Canto superior esquerdo"],
              ["tr", "Superior direito"],
              ["bl", "Inferior esquerdo"],
              ["br", "Inferior direito"],
              ["none", "Não mostrar"],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={s.badgeCorner === v} onClick={() => update.mutate({ badgeCorner: v })} className={`${seg} ${s.badgeCorner === v ? segOn : segOff}`}>{l}</button>
          ))}
        </div>
        {s.badgeCorner === "none" && (
          <p className="mt-1 text-xs text-[var(--dim)]">
            O selo está desligado: nenhuma capa mostra a classificação. A classificação de cada título continua salva — é só escolher um canto de novo para o selo voltar.
          </p>
        )}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Backup — seus dados são seus</h3>
        <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
          O backup sempre sai junto, dentro de uma pasta chamada <strong className="text-[var(--text)]">“Lumiere Backup”</strong>, com três arquivos: o <strong className="text-[var(--text)]">TXT</strong> da lista (nome, ano, sua nota e suas notas entre aspas), o <strong className="text-[var(--text)]">JSON completo</strong> (filmes, séries, animes, listas, notas, datas e avaliações) e o <strong className="text-[var(--text)]">info.txt</strong> (a data do backup, a versão do app e quantos filmes há no catálogo) — para nunca perder o catálogo, mesmo se um dia o Lumière sair do ar.
        </p>

        <p className="mb-1.5 text-xs font-medium text-[var(--dim)]">Onde guardar o backup</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Destino do backup">
          <button type="button" aria-pressed={backupDest === "local"} onClick={() => update.mutate({ backupLocation: "local" })} className={`${seg} ${backupDest === "local" ? segOn : segOff}`}>
            Backup offline
          </button>
        </div>
        <p className="mb-1.5 mt-4 text-xs font-medium text-[var(--dim)]">Nuvem</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Nuvem">
          <button type="button" aria-pressed={backupDest === "drive"} onClick={() => update.mutate({ backupLocation: "drive" })} className={`${seg} ${backupDest === "drive" ? segOn : segOff}`}>
            Google Drive
          </button>
        </div>
        {!backupDest && (
          <p className="mt-1 text-xs text-[var(--dim)]">Nenhum destino escolhido ainda — na primeira vez que você fizer backup, o Lumière pergunta onde guardar. Depois você muda aqui quando quiser.</p>
        )}

        {backupDest === "drive" && (
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
            {driveQ.isPending ? (
              <p className="text-sm text-[var(--dim)]">Verificando a sua conta do Google Drive…</p>
            ) : driveQ.data?.unavailable ? (
              <p className="text-sm leading-relaxed text-[var(--text)]">
                O Google Drive está indisponível neste aparelho agora. Enquanto isso, o backup continua saindo pelo compartilhar do aparelho, para você salvar na pasta “Lumiere Backup” do seu Drive.
              </p>
            ) : driveQ.data && !driveQ.data.connected ? (
              <>
                <p className="text-sm font-semibold text-[var(--text)]">Conta do Google Drive não vinculada</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                  Vincule a sua conta para o backup ir direto para a pasta “Lumiere Backup” do seu Drive, sem passar pelo compartilhar. Enquanto não vincular, o backup continua saindo pelo compartilhar do aparelho.
                </p>
                {driveQ.data.connectUrl && (
                  <a
                    href={driveQ.data.connectUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]"
                  >
                    Vincular conta do Google Drive
                  </a>
                )}
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-[var(--text)]">Conta do Google Drive vinculada</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                  O backup vai direto para a pasta “Lumiere Backup” do seu Drive: catalogo.txt, backup-completo.json e info.txt, sempre atualizados.
                </p>
                <button
                  type="button"
                  disabled={driveSyncBusy}
                  onClick={() => void syncDrive()}
                  className="mt-2.5 flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205] disabled:opacity-50"
                >
                  <Download size={15} aria-hidden /> {driveSyncBusy ? "Sincronizando…" : "Sincronizar agora"}
                </button>
                {driveMsg && <p className="mt-2 text-xs leading-relaxed text-[var(--text)]">{driveMsg}</p>}
                {driveUnlinkConfirm ? (
                  <div className="mt-3 border-t border-[var(--border)] pt-3">
                    <p className="text-xs leading-relaxed text-[var(--text)]">
                      Desvincular a conta do Google Drive? O Lumière para de usar o Drive como destino de backup (os arquivos que já estão na pasta “Lumiere Backup” continuam lá). Você pode vincular de novo quando quiser.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={driveUnlinkBusy}
                        onClick={() => void unlinkDrive()}
                        className="rounded-full bg-red-500/90 px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50"
                      >
                        {driveUnlinkBusy ? "Desvinculando…" : "Desvincular"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDriveUnlinkConfirm(false)}
                        className="rounded-full bg-[var(--surface2)] px-4 py-2 text-[13px] font-medium text-[var(--text)]"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDriveUnlinkConfirm(true)}
                    className="mt-3 text-[13px] font-medium text-red-400 underline underline-offset-2"
                  >
                    Desvincular conta do Google Drive
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {(driveUnlinkMsg || driveDisconnectUrl) && backupDest !== "drive" && (
          <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3">
            {driveUnlinkMsg && <p className="text-sm leading-relaxed text-[var(--text)]">{driveUnlinkMsg}</p>}
            {driveDisconnectUrl && (
              <a
                href={driveDisconnectUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]"
              >
                Concluir a desvinculação
              </a>
            )}
          </div>
        )}

        <p className="mb-1.5 mt-4 text-xs font-medium text-[var(--dim)]">Envio automático</p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Envio automático do backup">
          {(
            [
              ["off", "Desligado"],
              ["open", "Ao abrir o app"],
              ["time", "Todo dia num horário"],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              type="button"
              aria-pressed={s.backupSchedule === v}
              onClick={() => update.mutate({ backupSchedule: v, tzOffsetMinutes: new Date().getTimezoneOffset() })}
              className={`${seg} ${s.backupSchedule === v ? segOn : segOff}`}
            >
              {l}
            </button>
          ))}
        </div>
        {s.backupSchedule === "time" && (
          <div className="mt-2 flex items-center gap-2">
            <label htmlFor="lumiere-backup-time" className="text-xs text-[var(--dim)]">Horário do envio</label>
            <input
              id="lumiere-backup-time"
              type="time"
              value={s.backupTime}
              onChange={(e) => {
                if (e.target.value) update.mutate({ backupTime: e.target.value, tzOffsetMinutes: new Date().getTimezoneOffset() });
              }}
              className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text)]"
            />
          </div>
        )}
        <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
          O envio automático vale para o destino escolhido acima — neste aparelho (offline) ou no Google Drive (online). Com o Google Drive vinculado, ele sincroniza sozinho; neste aparelho, o Lumière avisa no topo da tela, pronto para enviar com um toque.
        </p>
        {backupDueHere && (
          <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">
            Backup automático pendente — toque em “Fazer backup agora” para enviar.
            {backupDest === "drive" && driveQ.data?.connected ? " Com o Drive vinculado, você também pode usar “Sincronizar agora”." : ""}
          </p>
        )}

        {choosingDest && (
          <div className="mt-3 rounded-2xl border border-[var(--gold)]/50 bg-[var(--surface)] p-3" role="group" aria-label="Escolher onde guardar o backup">
            <p className="text-sm font-medium text-[var(--text)]">Primeira vez por aqui: onde você quer guardar o backup?</p>
            <div className="mt-2 flex flex-col gap-2">
              <button type="button" onClick={() => chooseDest("local")} className="rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-left text-sm text-[var(--text)]">
                <strong>Backup offline</strong>
                <span className="block text-xs text-[var(--dim)]">A pasta “Lumiere Backup” fica salva neste aparelho, no seu celular ou computador.</span>
              </button>
              <p className="px-1 pt-1 text-xs font-medium text-[var(--dim)]">Nuvem</p>
              <button type="button" onClick={() => chooseDest("drive")} className="rounded-xl bg-[var(--surface2)] px-3 py-2.5 text-left text-sm text-[var(--text)]">
                <strong>Google Drive</strong>
                <span className="block text-xs text-[var(--dim)]">Vincule a sua conta do Google Drive e o backup sincroniza direto para a pasta “Lumiere Backup”.</span>
              </button>
              <button type="button" onClick={() => setChoosingDest(false)} className="self-start rounded-full px-3 py-1.5 text-[13px] text-[var(--dim)]">
                Agora não
              </button>
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={backupBusy} onClick={startBackup} className="flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205] disabled:opacity-50">
            <Download size={15} aria-hidden /> {backupBusy ? "Gerando backup…" : "Fazer backup agora"}
          </button>
          <button type="button" onClick={() => importRef.current?.click()} className="flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)]">
            <Upload size={15} aria-hidden /> Importar backup
          </button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Importar arquivo de backup JSON"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const text = await f.text();
                const r = await api.importBackup({ json: text });
                setBackupMsg(`Importação concluída: ${r.imported} títulos novos, ${r.skipped} já estavam no catálogo.`);
                queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
              } catch {
                setBackupMsg("Não consegui importar esse arquivo. Confira se é um backup JSON do Lumière.");
              }
            }}
          />
        </div>
        {backupMsg && <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">{backupMsg}</p>}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
          {s.language === "en" ? "Image sources" : "Fontes de imagens"}
        </h3>
        <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
          {s.language === "en"
            ? "Posters, backdrops and screenshots are looked up in this order: TMDB (the main base — backdrops and screenshots), Fanart.tv (extra backdrops and posters), TVMaze for series and, for anime, AniList, Kitsu and MyAnimeList together. TMDB and Fanart.tv only answer with a personal API key — free on both sites. With no key saved, the app simply uses the next sources in the order."
            : "Pôsteres, fundos e screenshots são consultados nesta ordem: TMDB (a base principal — fundos e screenshots), Fanart.tv (fundos e pôsteres extras), TVMaze nas séries e, nos animes, AniList, Kitsu e MyAnimeList juntos. O TMDB e o Fanart.tv só respondem com uma chave de API pessoal — gratuita nos dois sites. Sem chave salva, o app usa as fontes seguintes da ordem."}
        </p>
        <div className="mb-3">
          <TmdbLinkPanel lang={s.language === "en" ? "en" : "pt"} tmdbKeySet={s.tmdbKeySet} tmdbSyncedAt={s.tmdbSyncedAt} />
        </div>
        <div className="mb-3">
          <label className="mb-1.5 block text-xs font-medium text-[var(--dim)]" htmlFor="lumiere-fanart-key">
            Fanart.tv — {s.fanartKeySet ? (s.language === "en" ? "key saved" : "chave salva") : s.language === "en" ? "no key" : "nenhuma chave"}
          </label>
          <div className="flex gap-2">
            <input
              {...FIELDS.updateSettings.fanartApiKey}
              id="lumiere-fanart-key"
              type="password"
              autoComplete="off"
              value={fanartKeyDraft}
              onChange={(e) => setFanartKeyDraft(e.target.value)}
              placeholder={s.fanartKeySet ? "••••••••••••••••" : s.language === "en" ? "Paste your Fanart.tv API key" : "Cole sua chave de API do Fanart.tv"}
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
            />
            <button
              type="button"
              disabled={!fanartKeyDraft.trim()}
              onClick={() => {
                update.mutate({ fanartApiKey: fanartKeyDraft.trim() });
                setFanartKeyDraft("");
                setArtKeyMsg(s.language === "en" ? "Fanart.tv key saved." : "Chave do Fanart.tv salva.");
              }}
              className="rounded-full bg-[var(--gold)] px-4 py-2 text-[13px] font-semibold text-[#171205] disabled:opacity-40"
            >
              {s.language === "en" ? "Save" : "Salvar"}
            </button>
            {s.fanartKeySet && (
              <button
                type="button"
                onClick={() => {
                  update.mutate({ fanartApiKey: "" });
                  setArtKeyMsg(s.language === "en" ? "Fanart.tv key removed." : "Chave do Fanart.tv removida.");
                }}
                className="rounded-full bg-[var(--surface)] px-4 py-2 text-[13px] font-medium text-[var(--text)]"
              >
                {s.language === "en" ? "Remove" : "Remover"}
              </button>
            )}
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--dim)]">
            <a href="https://fanart.tv/" target="_blank" rel="noreferrer" className="underline">
              fanart.tv
            </a>{" "}
            — {s.language === "en" ? "the free account's API key lives in the API area of your profile." : "a chave gratuita fica na área de API do seu perfil."}
          </p>
        </div>
        <p className="mb-3 text-[11px] leading-relaxed text-[var(--dim)]">
          {s.language === "en"
            ? "Keys are kept only in this app, are never shown again and never enter the backup files."
            : "As chaves ficam guardadas só neste app, nunca são mostradas de novo e não entram nos arquivos de backup."}
        </p>
        {artKeyMsg && <p className="mb-3 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">{artKeyMsg}</p>}
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Cache</h3>
        <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
          O cache guarda o que o app pode baixar de novo sozinho: resultados de busca, bios, trailers conferidos, imagens de cenas e opções de capa. Seu catálogo, as capas e fundos em uso e suas notas <strong className="text-[var(--text)]">não</strong> são cache — nunca são apagados aqui.
        </p>
        {cacheQ.data ? (
          <p className="mb-3 text-sm text-[var(--text)]">
            Cache atual:{" "}
            <strong>
              {(cacheQ.data.sizeBytes / 1_000_000).toFixed(1).replace(".", ",")} MB
            </strong>{" "}
            <span className="text-[var(--dim)]">
              de {cacheQ.data.limitMb} MB · {cacheQ.data.kvEntries + cacheQ.data.watchEntries} registros e {cacheQ.data.cacheBlobs} imagens guardadas
            </span>
          </p>
        ) : (
          <p className="mb-3 text-sm text-[var(--dim)]">Medindo o cache…</p>
        )}
        <label className="mb-1.5 flex items-center gap-2 text-xs font-medium text-[var(--dim)]" htmlFor="lumiere-cache-limit">
          <span>
            {s.language === "en" ? "Cache limit" : "Limite do cache"}: {cacheLimitDraft ?? s.cacheLimitMb} MB
          </span>
          {(cacheLimitDraft ?? s.cacheLimitMb) === 100 && (
            <span className="rounded-full bg-[var(--gold)] px-2 py-0.5 text-[10px] font-bold text-[var(--on-accent)]">
              {s.language === "en" ? "default" : "padrão"}
            </span>
          )}
        </label>
        <input
          id="lumiere-cache-limit"
          type="range"
          min={20}
          max={300}
          step={10}
          aria-label="Limite do cache em megabytes, de 20 a 300"
          value={cacheLimitDraft ?? s.cacheLimitMb}
          onChange={(e) => setCacheLimitDraft(Number(e.target.value))}
          onPointerUp={() => {
            if (cacheLimitDraft !== null && cacheLimitDraft !== s.cacheLimitMb) update.mutate({ cacheLimitMb: cacheLimitDraft });
          }}
          onBlur={() => {
            if (cacheLimitDraft !== null && cacheLimitDraft !== s.cacheLimitMb) update.mutate({ cacheLimitMb: cacheLimitDraft });
          }}
          className="w-full accent-[var(--gold)]"
        />
        {/* Scale under the slider: ends plus the 100 MB default,
            sitting at its true position on the bar ((100−20)/(300−20)
            ≈ 28.6% across), so the standard mark is visible at a
            glance — Daniel's ruling: 100 MB is THE default. */}
        <div className="relative mb-1 h-4 text-[11px] text-[var(--dim)]">
          <span className="absolute left-0">20 MB</span>
          <span
            className={`absolute -translate-x-1/2 whitespace-nowrap ${(cacheLimitDraft ?? s.cacheLimitMb) === 100 ? "font-semibold text-[var(--gold)]" : ""}`}
            style={{ left: "28.6%" }}
          >
            100 MB · {s.language === "en" ? "default" : "padrão"}
          </span>
          <span className="absolute right-0">300 MB</span>
        </div>
        {(cacheLimitDraft ?? s.cacheLimitMb) !== 100 && (
          <button
            type="button"
            onClick={() => {
              setCacheLimitDraft(null);
              if (s.cacheLimitMb !== 100) update.mutate({ cacheLimitMb: 100 });
            }}
            className="mb-3 text-xs font-medium text-[var(--gold)] underline underline-offset-2"
          >
            {s.language === "en" ? "Back to the default (100 MB)" : "Voltar ao padrão (100 MB)"}
          </button>
        )}
        <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
          Passou do limite, o app apaga sozinho os itens de cache mais antigos — as capas e fundos que você está usando nunca entram nessa limpeza.
        </p>
        {cacheClearConfirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[var(--text)]">Limpar o cache agora?</span>
            <button
              type="button"
              disabled={clearCacheMut.isPending}
              onClick={() => clearCacheMut.mutate()}
              className="rounded-full bg-red-500/90 px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50"
            >
              {clearCacheMut.isPending ? "Limpando…" : "Limpar cache"}
            </button>
            <button
              type="button"
              onClick={() => setCacheClearConfirm(false)}
              className="rounded-full bg-[var(--surface)] px-4 py-2 text-[13px] font-medium text-[var(--text)]"
            >
              Cancelar
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setCacheMsg(null);
              setCacheClearConfirm(true);
            }}
            className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[var(--text)]"
          >
            Limpar cache
          </button>
        )}
        {cacheMsg && <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">{cacheMsg}</p>}
      </div>

      <UpdatesSection lang={s.language === "en" ? "en" : "pt"} />

      {!isApkMode() && (
      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">Instalar o app</h3>
        {isStandalone ? (
          <p className="text-sm text-[var(--dim)]">O Lumière já está instalado na sua tela de início — é por ele que você está aqui.</p>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void runInstall()}
              className="flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]"
            >
              <Download size={15} aria-hidden /> Instalar / Adicionar à tela de início
            </button>
            {installHelp && !installEvent && <InstallTutorial />}
            {!installHelp && (
              <p className="mt-1 text-xs text-[var(--dim)]">Para quem prefere não usar o APK: o Lumière vira um ícone na tela de início e abre como um app.</p>
            )}
          </>
        )}
      </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]">
          {s.language === "en" ? "Reset the app" : "Redefinir o app"}
        </h3>
        <p className="mb-3 text-sm leading-relaxed text-[var(--dim)]">
          {s.language === "en"
            ? "Erase everything and start over from zero: the whole catalog, your ratings, notes, episode progress, collections and settings go away, and the app opens again on the first-run welcome screen — exactly as it did the very first time. This cannot be undone; if you want to keep anything, make a backup first."
            : "Apaga tudo e recomeça do zero: o catálogo inteiro, suas notas, avaliações, progresso de episódios, coleções e ajustes somem, e o app volta a abrir na telinha inicial de boas-vindas — igual à primeira vez. Não tem como desfazer; se quiser guardar alguma coisa, faça um backup antes."}
        </p>
        {resetConfirm ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resetMut.isPending}
              onClick={() => resetMut.mutate()}
              className="rounded-full bg-[#b3402f] px-4 py-2 text-sm font-bold text-[#fff7f2]"
            >
              {resetMut.isPending
                ? s.language === "en"
                  ? "Erasing…"
                  : "Apagando…"
                : s.language === "en"
                  ? "Erase everything and start over"
                  : "Apagar tudo e recomeçar"}
            </button>
            <button
              type="button"
              disabled={resetMut.isPending}
              onClick={() => setResetConfirm(false)}
              className="rounded-full px-4 py-2 text-sm font-medium text-[var(--dim)]"
            >
              {s.language === "en" ? "Cancel" : "Cancelar"}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setResetMsg(null);
              setResetConfirm(true);
            }}
            className="rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-medium text-[#b3402f]"
          >
            {s.language === "en" ? "Reset the app" : "Redefinir o app"}
          </button>
        )}
        {resetMsg && <p className="mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]">{resetMsg}</p>}
      </div>

      <div className="rounded-2xl bg-[var(--surface)] p-4">
        <h3 className="font-display text-base text-[var(--text)]">{s.language === "en" ? "About" : "Sobre"}</h3>
        <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">
          {s.language === "en"
            ? "Lumière · version 1.0.3 — your personal catalog of films, TV shows and anime. Covers and scores come from real databases (OMDb, TVMaze and the image sources you connect) when you add through search; everything you save stays yours, in the catalog and in the backups."
            : "Lumière · versão 1.0.3 — seu catálogo pessoal de filmes, séries e animes. As capas e notas vêm de bases reais (OMDb, TVMaze e as fontes de imagens que você conecta) quando você adiciona pela busca; tudo o que você cadastra fica salvo aqui, no catálogo e nos backups — seus dados são seus."}
        </p>
      </div>
    </section>
  );
}

// Optional title database (dev61): one question, three honest
// readings of where the packages live — on the device in the APK
// (about 38 MB), in the browser on the Web (about 20 MB), or read
// on the server in the original (nothing downloads). The copy is
// shared by the onboarding step, the main-screen balloon and the
// Ajustes card so the three can never drift apart, and it names
// no category: every mother tab is served the same way.
function databaseCopy(lang: Lang): { title: string; star: string; text: string } {
  const en = lang === "en";
  const surface = databaseSurface();
  if (surface === "apk") {
    return {
      title: en ? "Want a faster search?" : "Quer a busca mais rápida?",
      star: en ? "★ About 38 MB" : "★ Cerca de 38 MB",
      text: en
        ? "A database kept on the device, with titles and biographies, so search answers much faster. Without it, the app stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like."
        : "Um banco guardado no aparelho, com títulos e biografias, para a busca responder bem mais rápido. Sem ele, o app fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",
    };
  }
  if (surface === "web") {
    return {
      title: en ? "Want a faster search?" : "Quer a busca mais rápida?",
      star: en ? "★ About 20 MB" : "★ Cerca de 20 MB",
      text: en
        ? "A database kept in this browser, with titles and biographies, so search answers much faster. Without it, the page stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like."
        : "Um banco guardado neste navegador, com títulos e biografias, para a busca responder bem mais rápido. Sem ele, a página fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",
    };
  }
  return {
    title: en ? "Want a faster search?" : "Quer a busca mais rápida?",
    star: en ? "★ 104,070 titles and 20,077 bios" : "★ 104.070 títulos e 20.077 bios",
    text: en
      ? "Read on the server — nothing downloads to your device. Search answers from it first, in Portuguese or English, and the live sources keep completing the list. You can change this whenever you like."
      : "Lidos no servidor — nada baixa no seu aparelho. A busca responde dele primeiro, em português ou inglês, e as fontes ao vivo continuam completando a lista. Você pode mudar quando quiser.",
  };
}

function DatabaseChoiceButtons({
  lang,
  busy,
  onChoose,
  onLater,
}: {
  lang: Lang;
  busy: boolean;
  onChoose: (enabled: boolean) => void;
  onLater: () => void;
}) {
  const en = lang === "en";
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => onChoose(true)}
        className="rounded-full bg-[var(--gold)] px-5 py-2.5 text-sm font-bold text-[#171205] disabled:opacity-50"
      >
        {en ? "Activate" : "Ativar"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => onChoose(false)}
        className="rounded-full bg-[var(--surface2)] px-5 py-2.5 text-sm font-medium text-[var(--text)] disabled:opacity-50"
      >
        {en ? "Don't activate" : "Não ativar"}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={onLater}
        className="rounded-full px-3 py-2 text-[13px] font-medium text-[var(--dim)] disabled:opacity-50"
      >
        {en ? "Decide later" : "Decidir depois"}
      </button>
    </div>
  );
}

// Main-screen balloon for whoever already uses the app and was
// never asked; never over Ajustes or the search sheet. In the APK
// the local layer owns this balloon (same question, with the
// save-error and package state), so this one stays out of its way.
// "Decidir depois" silences it for this session only; the Ajustes
// card always carries the choice.
function DatabaseBalloon({
  lang,
  busy,
  error,
  onChoose,
  onLater,
}: {
  lang: Lang;
  busy: boolean;
  error: boolean;
  onChoose: (enabled: boolean) => void;
  onLater: () => void;
}) {
  const en = lang === "en";
  const copy = databaseCopy(lang);
  return (
    <div
      role="dialog"
      aria-label={en ? "Title database" : "Banco de dados de títulos"}
      className="fixed inset-x-3 bottom-24 z-40 mx-auto max-w-md rounded-3xl border border-[var(--gold)]/60 bg-[var(--surface)] p-4 shadow-2xl"
    >
      <p className="flex items-center gap-1.5 text-[15px] font-semibold text-[var(--text)]">
        <Star size={15} className="shrink-0 text-[var(--gold)]" fill="currentColor" aria-hidden />
        {copy.title}
      </p>
      <p className="mt-1 text-sm font-bold text-[var(--gold)]">{copy.star}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--dim)]">{copy.text}</p>
      {error && (
        <p className="mt-2 text-[13px] font-semibold leading-relaxed text-[#E0654F]" role="alert">
          {en
            ? "I couldn't save that choice. Free up some space and tap again, or decide later."
            : "Não consegui guardar essa escolha. Libere espaço e toque de novo, ou decida depois."}
        </p>
      )}
      <DatabaseChoiceButtons lang={lang} busy={busy} onChoose={onChoose} onLater={onLater} />
    </div>
  );
}

// The database question as its own onboarding step (dev61), right
// after "Começar": a clean page with only this question — discreet
// gold star, the weight for this surface, short honest reversible
// copy — and every answer (activate, don't, later) moves on to
// the categories with nothing floating over them.
function DatabaseStep({
  lang,
  busy,
  error,
  onChoose,
  onLater,
}: {
  lang: Lang;
  busy: boolean;
  error: boolean;
  onChoose: (enabled: boolean) => void;
  onLater: () => void;
}) {
  const en = lang === "en";
  const copy = databaseCopy(lang);
  return (
    <div className="view-enter mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Star size={22} className="text-[var(--gold)]" fill="currentColor" aria-hidden />
      <h2 className="font-display mt-3 text-[26px] leading-tight text-[var(--text)]">{copy.title}</h2>
      <p className="mt-2 text-sm font-bold text-[var(--gold)]">{copy.star}</p>
      <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">{copy.text}</p>
      {error && (
        <p className="mt-3 text-[13px] font-semibold leading-relaxed text-[#E0654F]" role="alert">
          {en
            ? "I couldn't save that choice. Free up some space and tap again, or decide later."
            : "Não consegui guardar essa escolha. Libere espaço e toque de novo, ou decida depois."}
        </p>
      )}
      <DatabaseChoiceButtons lang={lang} busy={busy} onChoose={onChoose} onLater={onLater} />
    </div>
  );
}

// ---------------- Onboarding ----------------
// First opening only: a welcome screen with the app icon breathing in
// a soft golden glow (Daniel's own icon art, 768787_1_6nr8.png), then
// the database question on its own step (dev61 — only while it was
// never answered; a reset clears it, so the step asks again), then a
// profile question — what do you like to watch: films, series, anime,
// any combination. The bottom tabs then show only the chosen kinds,
// and the choice can be changed any time in Ajustes (it lives in
// settings.interests; empty = the onboarding has not happened yet).
type OnbKey = Interest;

function Onboarding({ databaseEnabled, lang }: { databaseEnabled: boolean | null; lang: Lang }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  // Welcome symbol: Daniel chose the CUT-OUT presentation for
  // good — the symbol extracted from its black ground
  // (lumiere-icon-cut.png — the same art with the dark ground as
  // real transparency), floating straight on the page with the
  // breathing light behind it. The A/B switch and the disc option
  // are gone. In light mode the welcome screen sits on PURE WHITE
  // (see .welcome-screen in theme.css): on the off-white page the
  // icon's pale window in the middle all but vanished, while on
  // pure white the whole drawing stays visible, light as it is.
  // Second page of the onboarding: the two EXTRA tabs (Collections
  // and Roulette) — not content categories, so they are asked apart,
  // after the tab choices. Both come marked; the user can unmark
  // either, and change them later in Ajustes → Extras.
  const [extras, setExtras] = useState({ collections: true, roulette: true });
  // Every answer on the database step moves on to the categories —
  // but only once the choice actually saved: advancing on a failed
  // save would silently lose the activation (dev61). A failure
  // stays on the step with the error showing, and "Decidir depois"
  // always moves on, leaving the question for the main screen.
  const dbChoose = useMutation({
    mutationFn: async (enabled: boolean) => await api.updateSettings({ databaseEnabled: enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lumiere-state"] });
      setStep(3);
    },
  });
  // Films and series come pre-marked (and can be unmarked); every
  // other category is optional and starts unmarked. Each optional
  // category carries a short balloon explaining its effect — each
  // one becomes a tab of its own (with its own symbol) and pulls its
  // titles out of the home tabs. Musical is NOT a category — it
  // stays a genre/tag inside Filmes. (Books, comics and manga
  // deliberately stay out of Lumière — a separate future app;
  // shows/concerts belong to a future music app.)
  const [sel, setSel] = useState<Record<OnbKey, boolean>>({
    film: true,
    series: true,
    novela: false,
    anime: false,
    shorts: false,
    anim: false,
    docs: false,
    reality: false,
    standup: false,
    kids: false,
  });
  const save = useMutation({
    mutationFn: async (args: { interests: Interest[]; showCollections: boolean; showRoulette: boolean }) =>
      await api.updateSettings({ interests: args.interests, showCollections: args.showCollections, showRoulette: args.showRoulette }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["lumiere-state"] }),
  });
  const options: Array<{ key: OnbKey; label: string; hint: string; Icon: TabIcon; effect?: string }> = [
    { key: "film", label: "Filmes", hint: "Longas-metragens, de qualquer país e época", Icon: Film },
    { key: "series", label: "Séries", hint: "Temporadas e episódios, no seu ritmo", Icon: MonitorPlay },
    {
      key: "anime",
      label: "Animes",
      hint: "Animação japonesa e asiática, séries e filmes",
      Icon: ToriiIcon,
      effect: "Se marcar, a aba de Animes aparece no menu, ao lado de Filmes e Séries. Sem marcar, ela nem aparece.",
    },
    {
      key: "novela",
      label: "Novelas e doramas",
      hint: "Telenovelas e dramas asiáticos",
      Icon: Heart,
      effect: "Se marcar, novelas e doramas saem das Séries e ficam só na aba delas.",
    },
    {
      key: "shorts",
      label: "Curtas-metragens",
      hint: "Filmes curtos, de até 40 minutos",
      Icon: Timer,
      effect: "Se marcar, os curtas saem dos Filmes e ganham a aba Curtas-metragens.",
    },
    {
      key: "anim",
      label: "Animação",
      hint: "Filmes animados, desenhos e animações em geral",
      Icon: Palette,
      effect: "Se marcar, tudo que é animação fica junto, só na aba Animação.",
    },
    {
      key: "docs",
      label: "Documentários",
      hint: "Filmes documentários e docusséries",
      Icon: Clapperboard,
      effect: "Se marcar, eles saem de Filmes e Séries e ficam só na aba Documentários.",
    },
    {
      key: "reality",
      label: "Reality shows",
      hint: "Reality, competição e convivência",
      Icon: Eye,
      effect: "Se marcar, reality shows saem das Séries e ficam só na aba Reality.",
    },
    {
      key: "standup",
      label: "Stand-up",
      hint: "Especiais de comédia stand-up",
      Icon: Mic,
      effect: "Se marcar, os especiais de stand-up ficam só na aba Stand-up.",
    },
    {
      key: "kids",
      label: "Infantil",
      hint: "Desenhos e conteúdo para crianças",
      Icon: Puzzle,
      effect: "Se marcar, o conteúdo infantil fica só na aba Infantil.",
    },
  ];
  const anySel = Object.values(sel).some(Boolean);
  const derivedInterests = (): Interest[] => {
    const out: Interest[] = [];
    if (sel.film) out.push("film");
    if (sel.series) out.push("series");
    if (sel.anime) out.push("anime");
    if (sel.novela) out.push("novela");
    if (sel.shorts) out.push("shorts");
    if (sel.anim) out.push("anim");
    if (sel.docs) out.push("docs");
    if (sel.reality) out.push("reality");
    if (sel.standup) out.push("standup");
    if (sel.kids) out.push("kids");
    return out;
  };
  if (step === 1) {
    return (
      <div className="welcome-screen view-enter flex min-h-dvh flex-col items-center justify-center overflow-x-clip px-6 py-10 text-center">
        <div className="welcome-stage" aria-hidden>
          <div className="welcome-glow" />
          <img src={lumiereIconCut} alt="" className="welcome-symbol-cut" />
        </div>
        <h1 className="font-display relative z-10 mt-3 text-4xl tracking-wide text-[var(--text)]">Lumière</h1>
        <p className="relative z-10 mt-2 max-w-xs text-sm leading-relaxed text-[var(--dim)]">
          Sua coleção começa aqui, organizada do seu jeito.
        </p>
        <button
          type="button"
          onClick={() => setStep(databaseEnabled === null ? 2 : 3)}
          className="relative z-10 mt-9 rounded-full bg-[var(--gold)] px-7 py-3 text-[15px] font-bold text-[#171205] shadow"
        >
          Começar
        </button>
        {!isApkMode() && (
          <div className="relative z-10 mt-5 flex max-w-xs flex-col items-center">
            <InstallButton variant="outline" />
            <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
              Sem instalar o aplicativo: o Lumière vira um ícone na sua tela de início e abre como um app.
            </p>
          </div>
        )}
      </div>
    );
  }
  if (step === 2) {
    return (
      <DatabaseStep
        lang={lang}
        busy={dbChoose.isPending}
        error={dbChoose.isError}
        onChoose={(v) => dbChoose.mutate(v)}
        onLater={() => setStep(3)}
      />
    );
  }
  if (step === 4) {
    return (
      <OnboardingExtras
        extras={extras}
        setExtras={setExtras}
        saving={save.isPending}
        onBack={() => setStep(3)}
        onFinish={() =>
          save.mutate({
            interests: derivedInterests(),
            showCollections: extras.collections,
            showRoulette: extras.roulette,
          })
        }
      />
    );
  }
  return (
    <div className="view-enter mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <h2 className="font-display text-[26px] leading-tight text-[var(--text)]">O que você gosta de assistir?</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
        Filmes e séries já vêm marcados, mas você pode desmarcar. As outras categorias são opcionais — o balãozinho de cada uma explica rapidinho o que acontece se você marcar. Dá para mudar tudo depois, em Ajustes.
      </p>
      <p className="relative mt-4 rounded-xl bg-[var(--surface2)] px-3.5 py-2.5 text-[13px] leading-relaxed text-[var(--text)]">
        <span className="absolute -top-1 left-6 h-2.5 w-2.5 rotate-45 bg-[var(--surface2)]" aria-hidden />
        E fique tranquilo: o que você <strong>não</strong> ativar não se perde. Tudo continua no seu catálogo, dentro da categoria principal — por exemplo, se você não ativar “Novelas e doramas” e adicionar uma novela, ela fica em Séries, junto das outras séries.
      </p>
      <div className="mt-5 space-y-2.5">
        {options.map(({ key, label, hint, Icon, effect }) => {
          const selected = sel[key];
          return (
            <div key={key}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => setSel((s) => ({ ...s, [key]: !s[key] }))}
                className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                  selected
                    ? "border-[var(--gold)] bg-[color-mix(in_srgb,var(--gold)_12%,var(--surface))]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                }`}
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${selected ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                  <Icon size={20} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-[var(--text)]">{label}</span>
                  <span className="block text-[13px] text-[var(--dim)]">{hint}</span>
                </span>
                {selected && <Check size={19} className="shrink-0 text-[var(--gold)]" aria-hidden />}
              </button>
              {selected && effect && (
                <p className="relative ml-14 mr-1 mt-1.5 rounded-xl bg-[var(--surface2)] px-3 py-2 text-xs leading-relaxed text-[var(--text)]">
                  <span className="absolute -top-1 left-5 h-2.5 w-2.5 rotate-45 bg-[var(--surface2)]" aria-hidden />
                  {effect}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <button
        type="button"
        disabled={!anySel}
        onClick={() => setStep(4)}
        className="mt-7 w-full rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205] shadow disabled:opacity-40"
      >
        Continuar
      </button>
      {!anySel && <p className="mt-2.5 text-center text-xs text-[var(--dim)]">Escolha pelo menos um para continuar.</p>}
    </div>
  );
}

function OnboardingExtras({
  extras,
  setExtras,
  saving,
  onFinish,
  onBack,
}: {
  extras: { collections: boolean; roulette: boolean };
  setExtras: (e: { collections: boolean; roulette: boolean }) => void;
  saving: boolean;
  onFinish: () => void;
  onBack: () => void;
}) {
  const rows: Array<{
    key: "collections" | "roulette";
    label: string;
    hint: string;
    Icon: TabIcon;
  }> = [
    {
      key: "collections",
      label: "Coleções",
      hint: "Filmografias de diretores e atores, e sagas — reunidas numa aba própria",
      Icon: Layers,
    },
    {
      key: "roulette",
      label: "Roleta",
      hint: "Sem ideia do que assistir? A roleta sorteia um título do seu catálogo",
      Icon: Dices,
    },
  ];
  return (
    <div className="view-enter mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <h2 className="font-display text-[26px] leading-tight text-[var(--text)]">E os extras?</h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
        Além das abas de conteúdo, o Lumière tem dois extras. Os dois já vêm ligados — desligue se não quiser usá-los. Dá para mudar depois, em Ajustes → Extras.
      </p>
      <div className="mt-5 space-y-2.5">
        {rows.map(({ key, label, hint, Icon }) => {
          const selected = extras[key];
          return (
            <button
              key={key}
              type="button"
              aria-pressed={selected}
              onClick={() => setExtras({ ...extras, [key]: !selected })}
              className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                selected
                  ? "border-[var(--gold)] bg-[color-mix(in_srgb,var(--gold)_12%,var(--surface))]"
                  : "border-[var(--border)] bg-[var(--surface)]"
              }`}
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${selected ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                <Icon size={20} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold text-[var(--text)]">{label}</span>
                <span className="block text-[13px] text-[var(--dim)]">{hint}</span>
              </span>
              {selected && <Check size={19} className="shrink-0 text-[var(--gold)]" aria-hidden />}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        disabled={saving}
        onClick={onFinish}
        className="mt-7 w-full rounded-full bg-[var(--gold)] py-3 text-[15px] font-bold text-[#171205] shadow disabled:opacity-40"
      >
        {saving ? "Preparando sua sala…" : "Entrar no Lumière"}
      </button>
      <button type="button" onClick={onBack} className="mt-3 w-full py-2 text-sm font-medium text-[var(--dim)]">
        ← Voltar às abas
      </button>
    </div>
  );
}

// ---------------- App root ----------------

type Tab = Interest | "collections" | "settings";

// Full-screen views form a single navigation stack: opening a title or
// a person pushes a view on top, "Voltar" pops it. With one stack, a
// tapped person always appears immediately on top — it can never open
// hidden underneath the detail view it was tapped in.
type View = { type: "item"; item: Item } | { type: "person"; name: string; role: PersonRole };

export function App() {
  const [tab, setTab] = useState<Tab>("film");
  const [viewStack, setViewStack] = useState<View[]>([]);
  const pushView = (v: View) => setViewStack((s) => [...s, v]);
  const popView = () => setViewStack((s) => s.slice(0, -1));
  const openItem = (item: Item) => pushView({ type: "item", item });
  const [addKind, setAddKind] = useState<Kind | null>(null);
  // Latest navigation state for the system back button (dev65,
  // effect below): the listener is registered once and reads
  // this ref, refreshed on every render further down.
  const backStateRef = useRef({
    onboarded: false,
    viewDepth: 0,
    addKind: null as Kind | null,
    sheetHidden: false,
    statsOpen: false,
    wrappedOpen: false,
    rouletteOpen: false,
    closeSheet: () => {},
  });
  // ---- background work: searches and bulk imports ----
  // A bulk job keeps its sheet mounted (hidden) while it is still
  // running, so closing the sheet never interrupts it; the snapshot
  // also lives server-side, so closing the APP does not lose it
  // either — on the next open it is offered back at the top for
  // review or resumption. Searches behave the same way: any search
  // still running when its sheet closes keeps going under a slim
  // top bar that shows its progress and announces its completion.
  const [sheetSession, setSheetSession] = useState(0);
  const [sheetHidden, setSheetHidden] = useState(false);
  const [bulkJob, setBulkJob] = useState<BulkSnapshot | null>(null);
  const [savedJob, setSavedJob] = useState<BulkSnapshot | null>(null);
  const [savedJobDismissed, setSavedJobDismissed] = useState(false);
  const [restoreJob, setRestoreJob] = useState<BulkSnapshot | null>(null);
  const [reviewTick, setReviewTick] = useState(0);
  const [bgSearch, setBgSearch] = useState<SearchActivity | null>(null);
  const [bgSearchSeen, setBgSearchSeen] = useState(true);
  const [searchRestore, setSearchRestore] = useState<{ kind: Kind; query: string } | null>(null);
  const [autoBackupSeen, setAutoBackupSeen] = useState(false);
  const [dbBalloonLater, setDbBalloonLater] = useState(false);
  const [dbBalloonBusy, setDbBalloonBusy] = useState(false);
  const [dbBalloonError, setDbBalloonError] = useState(false);
  const onBulkActivity = useCallback((snap: BulkSnapshot | null) => {
    setBulkJob(snap);
  }, []);
  const onSearchActivity = useCallback((a: SearchActivity | null) => {
    if (!a) return;
    setBgSearch((prev) =>
      prev && prev.query === a.query && prev.kind === a.kind && prev.status === a.status && prev.count === a.count
        ? prev
        : a,
    );
    if (a.status === "done") setBgSearchSeen(false);
  }, []);
  const openAddSheet = (k: Kind) => {
    setSheetSession((s) => s + 1);
    setSearchRestore(null);
    setRestoreJob(null);
    setAddKind(k);
    setSheetHidden(false);
  };
  const closeSheet = () => {
    if (bulkJob && (bulkJob.phase === "detecting" || bulkJob.phase === "adding")) {
      // Still running: hide, don't unmount — the job continues and
      // the top bar takes over showing its progress.
      setSheetHidden(true);
      return;
    }
    if (bulkJob && (bulkJob.phase === "detected" || bulkJob.phase === "added")) {
      // Finished unseen-in-full: keep it one tap away in the bar.
      setSavedJob(bulkJob);
      setSavedJobDismissed(false);
      setBulkJob(null);
    }
    setAddKind(null);
    setSheetHidden(false);
    setSearchRestore(null);
    setBgSearchSeen(true);
  };
  // Library overlays: Statistics, the year-end Wrapped, and the
  // Roulette (which remembers the tab it was opened from).
  const [statsOpen, setStatsOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [rouletteOrigin, setRouletteOrigin] = useState<Interest | null>(null);
  const [rouletteOpen, setRouletteOpen] = useState(false);
  const [wrappedBannerOff, setWrappedBannerOff] = useState(() => {
    try {
      const y = wrappedBannerYear(new Date());
      return y === null || window.localStorage.getItem(`lumiere-wrapped-${y}`) === "off";
    } catch {
      return false;
    }
  });
  const dismissWrappedBanner = () => {
    setWrappedBannerOff(true);
    try {
      const y = wrappedBannerYear(new Date());
      if (y !== null) window.localStorage.setItem(`lumiere-wrapped-${y}`, "off");
    } catch {
      // storage unavailable: the banner just returns next opening
    }
  };
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [dedupeTried, setDedupeTried] = useState(false);
  const [fillTried, setFillTried] = useState(false);
  // "Adicionar à tela de início" banner: shown from the very first
  // opening (for whoever will not install the app) until dismissed —
  // the dismissal is remembered on this device; once the app runs
  // from the home screen (standalone) it never appears.
  const [isStandalone] = useState(
    () =>
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true,
  );
  const [installBannerOff, setInstallBannerOff] = useState(() => {
    try {
      return window.localStorage.getItem("lumiere-install-banner") === "off";
    } catch {
      return false;
    }
  });
  const dismissInstallBanner = () => {
    setInstallBannerOff(true);
    try {
      window.localStorage.setItem("lumiere-install-banner", "off");
    } catch {
      // storage unavailable: the banner just returns next opening
    }
  };

  // Automatic APK update check (APK mode only): when the app
  // opens, at most once a day, and only when there is internet,
  // it quietly asks GitHub whether a newer APK exists. Silent in
  // every outcome — no update, no connection, a failed check —
  // except one: a newer version raises this discreet notice,
  // which stays dismissed for that version once closed. The
  // manual check lives in Ajustes → Atualizações and refreshes
  // the same once-a-day stamp.
  const [apkUpdate, setApkUpdate] = useState<{ version: string; downloadUrl: string | null } | null>(null);
  const [apkNoticeOff, setApkNoticeOff] = useState(false);
  const dismissApkNotice = () => {
    setApkNoticeOff(true);
    if (apkUpdate) {
      try {
        window.localStorage.setItem("lumiere-apk-notice-off", apkUpdate.version);
      } catch {
        // storage unavailable: the notice just returns next opening
      }
    }
  };
  useEffect(() => {
    if (!isApkMode()) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    let last = 0;
    try {
      last = Number(window.localStorage.getItem("lumiere-apk-check-at") ?? 0) || 0;
    } catch {
      return;
    }
    if (Date.now() - last < 24 * 60 * 60 * 1000) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await api.checkApkUpdate({});
        if (cancelled || !r.ok) return;
        try {
          window.localStorage.setItem("lumiere-apk-check-at", String(Date.now()));
        } catch {
          // storage unavailable: the check just runs again next open
        }
        if (r.updateAvailable && r.latestVersion) {
          let off = false;
          try {
            off = window.localStorage.getItem("lumiere-apk-notice-off") === r.latestVersion;
          } catch {
            off = false;
          }
          if (!off) setApkUpdate({ version: r.latestVersion, downloadUrl: r.downloadUrl });
        }
      } catch {
        // silent by design: the automatic check never complains
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const state = useQuery({ queryKey: ["lumiere-state"], queryFn: () => api.getState({}) });

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    // Honest offline detection in the APK (dev62): inside the
    // Android WebView, navigator.onLine stays true in airplane
    // mode and the online/offline events never fire — the app
    // thought it was online with a dead network. The Capacitor
    // Network plugin asks Android itself (getStatus +
    // networkStatusChange) and feeds this same state. In a
    // browser there is no plugin and the events above are the
    // honest signal, exactly as before.
    let cancelled = false;
    let handle: { remove?: () => void } | null = null;
    try {
      const network = (window as LumiereWindow).Capacitor?.Plugins?.Network;
      if (network?.getStatus) {
        void network
          .getStatus()
          .then((status) => {
            if (!cancelled && typeof status?.connected === "boolean") setOnline(status.connected);
          })
          .catch(() => {
            // No status: navigator.onLine keeps ruling.
          });
      }
      if (network?.addListener) {
        const added = network.addListener("networkStatusChange", (status) => {
          if (!cancelled && typeof status?.connected === "boolean") setOnline(status.connected);
        });
        if (added && typeof (added as Promise<{ remove?: () => void }>).then === "function") {
          void (added as Promise<{ remove?: () => void }>)
            .then((h) => {
              if (cancelled) h?.remove?.();
              else handle = h ?? null;
            })
            .catch(() => {
              // Listener refused: the opening status still counts.
            });
        } else {
          handle = (added as { remove?: () => void }) ?? null;
        }
      }
    } catch {
      // No plugin: browser behavior, unchanged.
    }
    return () => {
      cancelled = true;
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      try {
        handle?.remove?.();
      } catch {
        // Already gone.
      }
    };
  }, []);

  // Android system back button, owned by this source (dev65):
  // the Capacitor App "backButton" listener acts directly on
  // React state — popView() for the top screen, closeSheet()
  // for the add sheet, the overlays' own closers — instead of
  // hunting the DOM for a "Voltar"/"Fechar" button to click,
  // which is how a dialog without such a button used to swallow
  // the press. The local layer's DOM listener stays as reserve
  // only: coordination is the flag pair documented on
  // LumiereWindow (__lxBackOwner + __lxBackHandledAt), so one
  // press closes exactly one level. The database balloons are
  // not navigation and are ignored here, as in the layer. At
  // the root (nothing open) the press leaves the app through
  // App.exitApp — with a listener registered Android no longer
  // exits on its own, so the root must say so explicitly; with
  // anything open it never exits. During onboarding this source
  // owns no step state, so it stamps nothing and leaves the
  // press to the layer reserve. Registration retries like the
  // Network listener above: the plugin may not exist yet at
  // mount, and a rejected addListener must not kill back for
  // the whole session. Status is readable in Settings →
  // Database → Diagnostics via __lxBackSourceStatus.
  useEffect(() => {
    const w = window as LumiereWindow;
    const status: Required<LxBackStatus> = {
      registered: false,
      native: false,
      attempts: 0,
      lastError: null,
      lastPressAt: null,
      lastAction: null,
    };
    try {
      w.__lxBackSourceStatus = () => ({ ...status });
    } catch {
      // No window writes: back still works, only unreadable.
    }
    let cancelled = false;
    let handle: { remove?: () => void } | null = null;
    const timers: number[] = [];

    const onBack = (fromNative = false) => {
      const st = backStateRef.current;
      status.lastPressAt = Date.now();
      if (!st.onboarded) {
        // Onboarding steps are not this stack's to pop: no
        // stamp, so the layer reserve gets the press.
        status.lastAction = "reserve";
        return;
      }
      // Stamp before acting: whichever listener runs first,
      // the reserve sees this press as already handled.
      try {
        w.__lxBackHandledAt = status.lastPressAt;
      } catch {
        // Coordination flag unwritable: acting still beats
        // swallowing the press.
      }
      if (st.wrappedOpen) {
        status.lastAction = "close-wrapped";
        setWrappedOpen(false);
      } else if (st.statsOpen) {
        status.lastAction = "close-stats";
        setStatsOpen(false);
      } else if (st.rouletteOpen) {
        status.lastAction = "close-roulette";
        setRouletteOpen(false);
      } else if (st.viewDepth > 0) {
        status.lastAction = "pop-view";
        popView();
      } else if (st.addKind !== null && !st.sheetHidden) {
        status.lastAction = "close-sheet";
        st.closeSheet();
      } else if (fromNative) {
        // Root via the native callback: it finishes the activity
        // itself when this returns "exit" — no plugin exit needed.
        status.lastAction = "exit";
      } else {
        const exitApp = w.Capacitor?.Plugins?.App?.exitApp;
        if (typeof exitApp === "function") {
          status.lastAction = "exit";
          try {
            const r = exitApp();
            if (r && typeof (r as Promise<void>).catch === "function") {
              (r as Promise<void>).catch(() => {
                status.lastAction = "exit-unavailable";
              });
            }
          } catch {
            status.lastAction = "exit-unavailable";
          }
        } else {
          status.lastAction = "exit-unavailable";
        }
      }
    };

    // dev66 native entry: MainActivity's own OnBackPressedCallback
    // calls this directly. Onboarding delegates to the layer
    // fallback captured before overwriting it.
    const layerNativeBack = w.__lxNativeBackPress;
    const nativeBackPress = (): string => {
      status.native = true;
      if (!backStateRef.current.onboarded) {
        status.lastPressAt = Date.now();
        status.lastAction = "reserve";
        if (layerNativeBack && layerNativeBack !== nativeBackPress) {
          try { return layerNativeBack(); } catch { return "handled"; }
        }
        return "handled";
      }
      onBack(true);
      return status.lastAction === "exit" ? "exit" : "handled";
    };
    try {
      w.__lxNativeBackPress = nativeBackPress;
    } catch {
      // Plugin listener remains as the path.
    }

    const install = (): boolean => {
      if (cancelled || status.registered) return status.registered;
      const app = w.Capacitor?.Plugins?.App;
      if (!app?.addListener) {
        if (isApkMode()) status.lastError = "plugin App ausente";
        return false;
      }
      status.attempts += 1;
      try {
        const added = app.addListener("backButton", onBack);
        status.registered = true;
        status.lastError = null;
        try {
          w.__lxBackOwner = "source";
        } catch {
          // See above: unreadable beats unhandled.
        }
        if (added && typeof (added as Promise<{ remove?: () => void }>).then === "function") {
          void (added as Promise<{ remove?: () => void }>)
            .then((h) => {
              if (cancelled) h?.remove?.();
              else handle = h ?? null;
            })
            .catch((e: unknown) => {
              status.registered = false;
              status.lastError = String((e as Error)?.message || e || "addListener rejeitou");
              try {
                if (w.__lxBackOwner === "source") delete w.__lxBackOwner;
              } catch {
                // Owner flag stuck: the reserve defers and the
                // timestamp still guards each press.
              }
              if (!cancelled) {
                [400, 1500, 4000].forEach((ms) => timers.push(window.setTimeout(install, ms)));
              }
            });
        } else {
          handle = (added as { remove?: () => void }) ?? null;
        }
        return true;
      } catch (e) {
        status.lastError = String((e as Error)?.message || e || "addListener falhou");
        return false;
      }
    };

    if (!install()) {
      [400, 1500, 4000].forEach((ms) => timers.push(window.setTimeout(install, ms)));
    }
    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      try {
        handle?.remove?.();
      } catch {
        // Already gone.
      }
      try {
        if (w.__lxNativeBackPress === nativeBackPress) delete w.__lxNativeBackPress;
        if (w.__lxBackOwner === "source") delete w.__lxBackOwner;
      } catch {
        // Nothing to clean that the next mount will not redo.
      }
    };
    // Registered once; live state arrives via backStateRef and
    // the state setters, which are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Um toque não deixa foco preso: em webviews Android, o elemento
  // tocado mantém o foco e o navegador desenha ao redor dele um
  // contorno amarelo persistente — o "contorno de navegador barato"
  // que aparece ao tocar num nome, mesmo com todo o CSS de outline
  // desligado. Então, quando um clique nasce de um toque (dedo ou
  // mouse), o foco do botão/link tocado é solto logo depois do
  // clique: nenhum retângulo fica desenhado na tela. Quem navega
  // por teclado não passa por toque e mantém o foco normalmente;
  // campos de texto, áreas editáveis e listas de opções também —
  // é neles que a pessoa digita e escolhe.
  useEffect(() => {
    let lastPointerAt = 0;
    const onPointerDown = () => {
      lastPointerAt = Date.now();
    };
    const onClick = () => {
      if (Date.now() - lastPointerAt > 1500) return;
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      if (el.matches("button, a, summary, [role='button'], [role='tab']")) {
        window.setTimeout(() => el.blur(), 0);
      }
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // No starter catalog and no auto-seed (Daniel's ruling for 1.0):
  // the app ships empty and stays empty until the person adds their
  // first title — a fresh catalog is the honest first-run state,
  // and Ajustes → Redefinir o app returns it to exactly this.

  // Self-heal: if the catalog ever shows the same work twice (the
  // duplicate bug), merge the copies once, keeping the user's data.
  useEffect(() => {
    if (!state.data || dedupeTried) return;
    const seen = new Set<string>();
    let dup = false;
    for (const i of state.data.items) {
      // Manual livre (dev63) nunca é duplicata: mesmo nome/ano de um
      // título do catálogo é a obra da pessoa, e fica.
      if (i.manual) continue;
      const keys = [
        i.imdbId ? `${i.kind}:imdb:${i.imdbId}` : null,
        i.tvmazeId !== null ? `${i.kind}:maze:${i.tvmazeId}` : null,
        `${i.kind}:title:${i.title.toLowerCase()}:${i.year ?? ""}`,
      ].filter((k): k is string => k !== null);
      if (keys.some((k) => seen.has(k))) {
        dup = true;
        break;
      }
      keys.forEach((k) => seen.add(k));
    }
    if (dup) {
      setDedupeTried(true);
      void api
        .dedupeCatalog({})
        .then(() => state.refetch())
        .catch(() => undefined);
    }
  }, [state, dedupeTried]);

  // One quiet completion pass per opening: titles still missing their
  // real Brazilian rating get a deep search (so N/C only stays where
  // Brazil truly has no rating), anime rows missing their English /
  // romaji titles get them filled — otherwise the anime title language
  // setting cannot apply across the whole Anime tab — and Portuguese
  // synopses are re-resolved OFFICIALLY in the background (TMDB pt-BR
  // / Portuguese Wikipedia, never an AI translation; the server
  // itself tracks which titles are already resolved, so that call
  // simply has nothing to do once the catalog is settled).
  useEffect(() => {
    if (!state.data || fillTried) return;
    const needsRating = state.data.items.some((i) => !i.manual && i.ageRatingBr === null);
    const needsAnimeTitles = state.data.items.some((i) => !i.manual && i.kind === "anime" && !i.titleJp);
    const needsCountries = state.data.items.some((i) => !i.manual && i.countries.length === 0);
    setFillTried(true);
    void (async () => {
      try {
        if (needsRating) await api.fillMissingBrRatings({});
        if (needsAnimeTitles) await api.fillMissingAnimeTitles({});
        if (needsCountries) await api.fillMissingCountries({});
        await api.fillMissingSynopses({});
        await state.refetch();
      } catch {
        // best-effort: whatever stayed missing keeps its honest badge
      }
    })();
  }, [state, fillTried]);

  const data = state.data;
  // Offline: automatic (no connection) or forced from Ajustes. While
  // offline the app shows the simplified saved-data view and never
  // reaches for the network; when the connection returns it refetches
  // and re-runs the completion pass — the automatic sync.
  const forcedOffline = data?.settings.forceOffline === true;
  const offline = forcedOffline || !online;
  // Add sheet offline (dev64): with the database activated AND its
  // packages on this device/browser (APK/Web surfaces), real offline
  // must NOT disable Buscar — the search runs on the local database
  // and the manual stays free beside it. The old expression only
  // exempted forced offline, so airplane mode disabled Buscar even
  // with the database on (Daniel's dev63 report) and only a layer
  // scan fought the disabled attribute. On the server surface the
  // packages live on the server, so real offline keeps the honest
  // manual-only sheet; forced offline keeps its previous meaning.
  const sheetOffline =
    data?.settings.databaseEnabled === true
      ? forcedOffline
        ? false
        : !online && databaseSurface() === "server"
      : offline;
  const [syncNote, setSyncNote] = useState(false);
  const wasOfflineRef = useRef(false);
  useEffect(() => {
    if (offline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      setFillTried(false);
      void state.refetch();
      setSyncNote(true);
      const id = window.setTimeout(() => setSyncNote(false), 4500);
      return () => window.clearTimeout(id);
    }
  }, [offline, state]);
  const lang: Lang = data?.settings.language === "en" ? "en" : "pt";
  const t = STR[lang];
  const themeAttr = data?.settings.theme === "dark" ? "dark" : data?.settings.theme === "light" ? "light" : undefined;

  // While a search runs with its sheet closed, the root holds the
  // same refinement query open (React Query dedupes by key, so
  // this is the same in-flight request the sheet started), and its
  // completion is noticed here.
  const bgSearchQ = useQuery({
    queryKey: ["title-search-refine", bgSearch?.kind ?? "film", lang, bgSearch?.query ?? ""],
    queryFn: async () => await api.searchTitles({ query: bgSearch!.query, kind: bgSearch!.kind, lang, phase: "refine" }),
    enabled: bgSearch !== null && bgSearch.status === "searching" && addKind === null,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  useEffect(() => {
    if (bgSearch && bgSearch.status === "searching" && bgSearchQ.data) {
      setBgSearch({ ...bgSearch, status: "done", count: bgSearchQ.data.suggestions.length });
      setBgSearchSeen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bgSearchQ.data]);
  // A bulk job left saved by a previous session (still running when
  // the app closed, or finished unseen) is offered back at the top.
  const jobsQ = useQuery({ queryKey: ["bg-jobs"], queryFn: () => api.listJobs({}), staleTime: 30_000, retry: false });
  useEffect(() => {
    if (!jobsQ.data || savedJob || bulkJob) return;
    for (const j of jobsQ.data.jobs) {
      try {
        const snap = JSON.parse(j.payload) as BulkSnapshot;
        if (snap && snap.jobId === j.id && Array.isArray(snap.lines)) {
          setSavedJob(snap);
          break;
        }
      } catch {
        // a malformed snapshot is ignored, never fatal
      }
    }
  }, [jobsQ.data, savedJob, bulkJob]);
  // Automatic backup due on open: the server raised the flag (the
  // chosen daily time passed), or the schedule is "on open" and no
  // backup has gone out today. Applies to the offline destination
  // and the cloud ones alike.
  const backupDueNow = (() => {
    if (!data || autoBackupSeen) return false;
    const s = data.settings;
    if (!s.backupLocation) return false;
    if (s.backupDue) return true;
    if (s.backupSchedule === "open") {
      if (!s.backupLastAt) return true;
      const last = new Date(s.backupLastAt);
      const now = new Date();
      return (
        last.getFullYear() !== now.getFullYear() || last.getMonth() !== now.getMonth() || last.getDate() !== now.getDate()
      );
    }
    return false;
  })();

  // The slim top bar: one notice at a time, in priority order — a
  // job saved from a previous session, the live bulk job, a search
  // still running (or just finished) with its sheet closed, then a
  // due automatic backup. It never shows while the add sheet itself
  // is on screen: there, the work is already visible.
  const sheetVisible = addKind !== null && !sheetHidden;
  const bulkCounts = (snap: BulkSnapshot) => {
    const total = snap.lines.length;
    const resolved = snap.lines.filter(
      (l) => l.state === "found" || l.state === "notfound" || l.state === "ask" || l.state === "added",
    ).length;
    const added = snap.lines.filter((l) => l.state === "added").length;
    const found = snap.lines.filter((l) => l.state === "found" || l.state === "added").length;
    return { total, resolved, added, found };
  };
  type TopNotice = {
    text: string;
    busy: boolean;
    progress?: number | null;
    onTap?: () => void;
    onDismiss?: () => void;
    // Finished announcements (never the busy ones) carry an identity
    // and a gentle self-dismissal: the bar puts itself away after 6
    // seconds without deleting anything (see the timer below).
    autoKey?: string;
    onAutoHide?: () => void;
  };
  const topNotice: TopNotice | null = (() => {
    if (sheetVisible || !data) return null;
    if (savedJob && !savedJobDismissed) {
      const c = bulkCounts(savedJob);
      const running = savedJob.phase === "detecting" || savedJob.phase === "adding";
      return {
        busy: false,
        progress: running && c.total > 0 ? c.resolved / c.total : undefined,
        text: running
          ? lang === "en"
            ? `Import paused at ${c.resolved}/${c.total} — tap to continue`
            : `Importação pausada em ${c.resolved}/${c.total} — toque para continuar`
          : lang === "en"
            ? "An import is waiting for your review — tap to review"
            : "Uma importação espera a sua revisão — toque para revisar",
        onTap: () => {
          setRestoreJob(savedJob);
          setSavedJob(null);
          setSheetSession((s) => s + 1);
          setAddKind(savedJob.kind);
          setSheetHidden(false);
        },
        onDismiss: () => {
          void api.deleteJob({ id: savedJob.jobId }).catch(() => undefined);
          setSavedJob(null);
          setSavedJobDismissed(true);
        },
      };
    }
    if (bulkJob) {
      const c = bulkCounts(bulkJob);
      if (bulkJob.phase === "detecting") {
        return {
          busy: true,
          progress: c.total > 0 ? c.resolved / c.total : null,
          onTap: () => setSheetHidden(false),
          text:
            lang === "en"
              ? `Looking up titles… ${c.resolved}/${c.total} — tap to follow`
              : `Procurando títulos… ${c.resolved}/${c.total} — toque para acompanhar`,
        };
      }
      if (bulkJob.phase === "adding") {
        return {
          busy: true,
          progress: c.found > 0 ? c.added / c.found : null,
          onTap: () => setSheetHidden(false),
          text:
            lang === "en"
              ? `Adding to your catalog… ${c.added}/${c.found} — tap to follow`
              : `Adicionando ao catálogo… ${c.added}/${c.found} — toque para acompanhar`,
        };
      }
      if (bulkJob.phase === "detected") {
        return {
          busy: false,
          text:
            lang === "en"
              ? `Search ready: ${c.found} titles found — tap to review`
              : `Busca pronta: ${c.found} títulos encontrados — toque para revisar`,
          onTap: () => {
            setSheetHidden(false);
            setReviewTick((n) => n + 1);
          },
          onDismiss: () => {
            void api.deleteJob({ id: bulkJob.jobId }).catch(() => undefined);
            setBulkJob(null);
            setAddKind(null);
            setSheetHidden(false);
          },
          autoKey: `bulk-detected:${bulkJob.jobId}`,
          onAutoHide: () => {
            // Away on its own — but nothing is lost: the job is
            // parked exactly like a sheet closed after finishing
            // (only quieter: no second bar), and its snapshot also
            // lives server-side, so the review of the found titles
            // is offered again on the next open.
            setSavedJob(bulkJob);
            setSavedJobDismissed(true);
            setBulkJob(null);
            setAddKind(null);
            setSheetHidden(false);
          },
        };
      }
      return {
        busy: false,
        text:
          lang === "en"
            ? `Import finished: ${c.added} added${c.total - c.added > 0 ? `, ${c.total - c.added} did not come in` : ""} — tap to review`
            : `Importação concluída: ${c.added} adicionados${c.total - c.added > 0 ? `, ${c.total - c.added} não entraram` : ""} — toque para revisar`,
        onTap: () => {
          setSheetHidden(false);
          setReviewTick((n) => n + 1);
        },
        onDismiss: () => {
          void api.deleteJob({ id: bulkJob.jobId }).catch(() => undefined);
          setBulkJob(null);
          setAddKind(null);
          setSheetHidden(false);
        },
        autoKey: `bulk-added:${bulkJob.jobId}`,
        onAutoHide: () => {
          // Same parking as the finished search above: the bar goes
          // away, the import's review stays available for later.
          setSavedJob(bulkJob);
          setSavedJobDismissed(true);
          setBulkJob(null);
          setAddKind(null);
          setSheetHidden(false);
        },
      };
    }
    if (bgSearch && bgSearch.status === "searching") {
      return {
        busy: true,
        progress: null,
        text:
          lang === "en"
            ? `Searching for “${bgSearch.query}”… — tap to follow`
            : `Buscando “${bgSearch.query}”… — toque para acompanhar`,
        onTap: () => {
          setSearchRestore({ kind: bgSearch.kind, query: bgSearch.query });
          setSheetSession((s) => s + 1);
          setAddKind(bgSearch.kind);
          setSheetHidden(false);
        },
      };
    }
    if (bgSearch && bgSearch.status === "done" && !bgSearchSeen) {
      return {
        busy: false,
        text:
          lang === "en"
            ? `Search ready: ${bgSearch.count} results for “${bgSearch.query}” — tap to see`
            : `Busca pronta: ${bgSearch.count} resultados para “${bgSearch.query}” — toque para ver`,
        onTap: () => {
          setSearchRestore({ kind: bgSearch.kind, query: bgSearch.query });
          setSheetSession((s) => s + 1);
          setAddKind(bgSearch.kind);
          setSheetHidden(false);
          setBgSearchSeen(true);
        },
        onDismiss: () => setBgSearchSeen(true),
        autoKey: `search-done:${bgSearch.kind}:${bgSearch.query}`,
        onAutoHide: () => setBgSearchSeen(true),
      };
    }
    if (backupDueNow) {
      return {
        busy: false,
        text:
          lang === "en"
            ? "Automatic backup is ready to send — tap to send"
            : "Backup automático pronto para enviar — toque para enviar",
        onTap: () => {
          setTab("settings");
          setAutoBackupSeen(true);
        },
        onDismiss: () => setAutoBackupSeen(true),
      };
    }
    return null;
  })();

  // A finished announcement puts itself away after 6 seconds: the
  // bar is a courtesy, not a fixture — it used to linger across tabs
  // until tapped or dismissed by hand (Daniel's complaint). The
  // timer follows the notice's identity (autoKey), so switching tabs
  // neither restarts nor extends it; a notice replaced by another
  // one, or covered by the add sheet, simply has no running timer.
  // Busy notices (work still running) never auto-hide.
  const noticeAutoHideRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    noticeAutoHideRef.current = topNotice?.onAutoHide ?? null;
  });
  const noticeAutoKey = topNotice?.autoKey ?? null;
  useEffect(() => {
    if (!noticeAutoKey) return;
    const t = setTimeout(() => noticeAutoHideRef.current?.(), 6000);
    return () => clearTimeout(t);
  }, [noticeAutoKey]);

  // Onboarding gate + interest tabs: until the profile question is
  // answered (settings.interests empty) the app shows the welcome
  // flow instead of the catalog; afterwards the bottom tabs show only
  // the chosen kinds, and a tab whose kind was un-chosen in Ajustes
  // falls back to the first chosen kind.
  const interests: Interest[] = data?.settings.interests ?? [];
  const onboarded = interests.length > 0;
  // Coleções is an optional extra tab (Ajustes → Extras; chosen on
  // the onboarding's second page): hidden, it behaves like an
  // un-chosen kind — if it was the open tab, the view falls back to
  // the first chosen kind. The Roleta is NOT a tab anymore: it lives
  // in one place only, a button in the library header, and the same
  // Extras switch (showRoulette) shows or hides that button.
  const showCollections = data?.settings.showCollections ?? true;
  const showRoulette = data?.settings.showRoulette ?? true;
  const effTab: Tab =
    tab === "settings" ||
    (tab === "collections" && showCollections) ||
    (interests as string[]).includes(tab)
      ? tab
      : ((interests[0] as Tab | undefined) ?? "settings");

  // Refresh the system-back snapshot (dev65): closeSheet is
  // re-created every render and captures the live bulk job, so
  // the ref must carry this render's copy, not the first one.
  backStateRef.current = {
    onboarded,
    viewDepth: viewStack.length,
    addKind,
    sheetHidden,
    statsOpen,
    wrappedOpen,
    rouletteOpen,
    closeSheet,
  };

  // Counts follow the same rule as the tabs themselves: a strand tab
  // counts its own titles; a kind tab counts its titles minus the
  // ones living in an active strand tab.
  const countFor = (value: Tab): number => {
    if (!data) return 0;
    if (value === "collections") return data.collections.length;
    if (isStrand(value)) return data.items.filter((i) => strandOf(i) === value).length;
    if (value === "film" || value === "series" || value === "anime") {
      return data.items.filter((i) => {
        if (i.kind !== value) return false;
        const s = strandOf(i);
        return s === null || !interests.includes(s);
      }).length;
    }
    return 0;
  };
  // Which kind the "+" button adds on each tab: novelas and reality
  // are added as series, stand-up specials as films; the docs and
  // kids tabs mix kinds, so they get no add button (add from the
  // home tab and classify the title there).
  const addKindForTab: Kind | null =
    effTab === "film" || effTab === "series" || effTab === "anime"
      ? effTab
      : effTab === "novela" || effTab === "reality"
        ? "series"
        : effTab === "standup" || effTab === "shorts"
          ? "film"
          : null;

  // The gold indicator slides to whichever tab is active: its left
  // position is the active button's center among the VISIBLE tabs
  // (buttons are equal-width flex items), animated by the
  // .nav-indicator CSS transition — which the transitions setting
  // (and reduced motion) switch off, making it jump instantly.
  // The position math must account for the bar's own px-1 padding:
  // percentages resolve against the padding box, while the buttons
  // live in the content box — ignoring the 4px on each side left
  // the strip visibly off-center on the FIRST and LAST tabs
  // (Filmes, Ajustes) while the middle ones looked right. The calc
  // below measures from the content box's left edge, so every tab
  // — corners included — frames the strip exactly the same way.
  const visibleTabs = (
    ["film", "series", "anime", "novela", "shorts", "anim", "docs", "reality", "standup", "kids", "collections", "settings"] as Tab[]
  ).filter(
    (v) =>
      v === "settings" ||
      (v === "collections" && showCollections) ||
      (interests as string[]).includes(v),
  );
  const activeTabIdx = Math.max(0, visibleTabs.indexOf(effTab));

  const navBtn = (value: Tab, label: string, Icon: TabIcon, shortLabel?: string) => (
    <button
      key={value}
      type="button"
      aria-pressed={effTab === value}
      aria-label={label}
      onClick={() => setTab(value)}
      className={`nav-btn flex min-w-0 flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${effTab === value ? "text-[var(--gold)]" : "text-[var(--dim)]"}`}
    >
      <Icon size={20} aria-hidden />
      {shortLabel ? (
        <>
          <span className="hidden truncate min-[480px]:inline">{label}</span>
          <span className="truncate min-[480px]:hidden">{shortLabel}</span>
        </>
      ) : (
        <span className="truncate">{label}</span>
      )}
    </button>
  );

  return (
    <div className="min-h-dvh bg-[var(--bg)] pb-24 text-[var(--text)]" data-theme={themeAttr} data-look={COLOR_THEMES.some((c) => c.id === data?.settings.colorTheme) ? data?.settings.colorTheme : "projector"} data-transitions={data?.settings.transitionsEnabled === false ? "off" : "on"}>
      {data && !onboarded ? (
        <Onboarding databaseEnabled={data.settings.databaseEnabled} lang={lang} />
      ) : (
        <>
      <main className="mx-auto max-w-5xl px-4 pt-safe">
        <header className="flex items-end justify-between pb-3 pt-4">
          <div>
            <h1 className="font-display text-[26px] leading-none tracking-wide text-[var(--text)]">
              {effTab === "film" && t.films}
              {effTab === "series" && t.series}
              {effTab === "anime" && t.anime}
              {effTab === "novela" && t.novelas}
              {effTab === "shorts" && t.shorts}
              {effTab === "anim" && t.anim}
              {effTab === "docs" && t.docs}
              {effTab === "reality" && t.reality}
              {effTab === "standup" && t.standup}
              {effTab === "kids" && t.kids}
              {effTab === "collections" && t.collections}
              {effTab === "settings" && t.settings}
            </h1>
            {data && effTab !== "settings" && (
              <p className="mt-1 text-xs text-[var(--dim)]">
                {effTab === "collections" ? `${countFor(effTab)} coleções` : `${countFor(effTab)} títulos`}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {data && effTab !== "settings" && (
              <button
                type="button"
                onClick={() => setStatsOpen(true)}
                aria-label="Abrir estatísticas"
                title="Estatísticas"
                className="rounded-full bg-[var(--surface)] p-2.5 text-[var(--text)] shadow"
              >
                <BarChart3 size={17} aria-hidden />
              </button>
            )}
            {data && showRoulette && effTab !== "settings" && effTab !== "collections" && (
              <button
                type="button"
                onClick={() => {
                  setRouletteOrigin((interests as string[]).includes(effTab) ? (effTab as Interest) : null);
                  setRouletteOpen(true);
                }}
                aria-label="Abrir a roleta"
                title="Roleta — sortear o que assistir"
                className="rounded-full bg-[var(--surface)] p-2.5 text-[var(--gold)] shadow"
              >
                <Dices size={17} aria-hidden />
              </button>
            )}
            {addKindForTab && (
              <button
                type="button"
                onClick={() => openAddSheet(addKindForTab)}
                aria-label={`${t.add} ${addKindForTab === "film" ? "filme" : addKindForTab === "series" ? "série" : "anime"}`}
                className="flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2.5 text-sm font-bold text-[#171205] shadow"
              >
                <Plus size={17} aria-hidden /> {t.add}
              </button>
            )}
          </div>
        </header>

        {data && !wrappedBannerOff && wrappedBannerYear(new Date()) !== null && effTab !== "settings" && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--gold)]/60 bg-[var(--surface)] px-3.5 py-3">
            <Sparkles size={17} className="mt-0.5 shrink-0 text-[var(--gold)]" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text)]">Sua retrospectiva de {wrappedBannerYear(new Date())} chegou</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                Quantas horas de tela, quantos filmes, séries e animes — o seu ano de cinema, reunido em histórias.
              </p>
              <button
                type="button"
                onClick={() => setWrappedOpen(true)}
                className="mt-2 rounded-full bg-[var(--gold)] px-4 py-2 text-[13px] font-bold text-[#171205]"
              >
                Ver retrospectiva
              </button>
            </div>
            <button
              type="button"
              onClick={dismissWrappedBanner}
              aria-label="Dispensar o aviso da retrospectiva"
              className="shrink-0 rounded-full p-1.5 text-[var(--dim)]"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}

        {data && apkUpdate && !apkNoticeOff && effTab !== "settings" && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--gold)]/50 bg-[var(--surface)] px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text)]">
                {lang === "en" ? `New version available: ${apkUpdate.version}` : `Nova versão disponível: ${apkUpdate.version}`}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                {lang === "en"
                  ? "A newer Lumière APK is ready — download it and install over this one; your catalog stays untouched."
                  : "Um novo APK do Lumière está pronto — baixe e instale por cima deste; seu catálogo fica intacto."}
              </p>
              {apkUpdate.downloadUrl && (
                <a
                  href={apkUpdate.downloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--gold)] px-4 py-2 text-[13px] font-bold text-[#171205]"
                >
                  <Download size={14} aria-hidden /> {lang === "en" ? "Download the APK" : "Baixar o APK"}
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={dismissApkNotice}
              aria-label={lang === "en" ? "Dismiss the update notice" : "Dispensar o aviso de atualização"}
              className="shrink-0 rounded-full p-1.5 text-[var(--dim)]"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}

        {data && !isApkMode() && !isStandalone && !installBannerOff && effTab !== "settings" && (
          <div className="mb-3 flex items-start gap-2 rounded-2xl border border-[var(--gold)]/50 bg-[var(--surface)] px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--text)]">Lumière na sua tela de início</p>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
                Sem instalar o aplicativo: adicione um atalho e abra o Lumière como um app, direto da tela de início do celular.
              </p>
              <div className="mt-2.5">
                <InstallButton />
              </div>
            </div>
            <button
              type="button"
              onClick={dismissInstallBanner}
              aria-label="Dispensar o aviso de adicionar à tela de início"
              className="shrink-0 rounded-full p-1.5 text-[var(--dim)]"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        )}

        {offline ? (
          <p className="mb-3 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[13px] text-[var(--text)]" role="status">
            {forcedOffline ? "App em modo offline — mostrando só o que já está salvo. Ao desativar ou voltar a internet, tudo sincroniza sozinho." : t.offline}
          </p>
        ) : syncNote ? (
          <p className="mb-3 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[13px] text-[var(--text)]" role="status">
            De volta online — catálogo sincronizado.
          </p>
        ) : null}

        {state.isPending && <p className="py-16 text-center text-sm text-[var(--dim)]">Abrindo sua sala de cinema…</p>}
        {state.error && (
          <div className="py-16 text-center">
            <p className="text-sm text-[var(--dim)]">Não consegui carregar o catálogo agora.</p>
            <button type="button" onClick={() => void state.refetch()} className="mt-3 rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-semibold text-[#171205]">
              Tentar de novo
            </button>
          </div>
        )}

        {data && (effTab === "film" || effTab === "series" || effTab === "anime") && (
          <CatalogView kind={effTab} items={data.items} settings={data.settings} lang={lang} offline={offline} onOpen={openItem} />
        )}
        {data && isStrand(effTab) && (
          <CatalogView kind="series" strand={effTab} items={data.items} settings={data.settings} lang={lang} offline={offline} onOpen={openItem} />
        )}
        {data && effTab === "collections" && <CollectionsView state={data} onOpen={openItem} />}
        {data && effTab === "settings" && (
          <SettingsView
            state={data}
            onResetDone={() => {
              setTab("film");
              setViewStack([]);
              setRouletteOpen(false);
              setStatsOpen(false);
              setWrappedOpen(false);
              setAddKind(null);
              setSheetHidden(false);
              setSearchRestore(null);
              setBgSearchSeen(true);
              setBulkJob(null);
              setSavedJob(null);
              setRestoreJob(null);
            }}
          />
        )}
      </main>

      <nav aria-label="Navegação principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]/95 pb-safe backdrop-blur">
        <div className="relative mx-auto flex max-w-xl px-1">
          {visibleTabs.length > 1 && (
            <span
              aria-hidden
              className="nav-indicator"
              style={{ left: `calc(0.25rem + (100% - 0.5rem) * ${((activeTabIdx + 0.5) / visibleTabs.length).toFixed(5)})` }}
            />
          )}
          {interests.includes("film") && navBtn("film", t.films, Film)}
          {interests.includes("series") && navBtn("series", t.series, MonitorPlay, lang === "en" ? "Shows" : undefined)}
          {interests.includes("anime") && navBtn("anime", t.anime, ToriiIcon)}
          {interests.includes("novela") && navBtn("novela", t.novelas, Heart, "Novelas")}
          {interests.includes("shorts") && navBtn("shorts", t.shorts, Timer, "Curtas")}
          {interests.includes("anim") && navBtn("anim", t.anim, Palette)}
          {interests.includes("docs") && navBtn("docs", t.docs, Clapperboard, "Docs")}
          {interests.includes("reality") && navBtn("reality", t.reality, Eye)}
          {interests.includes("standup") && navBtn("standup", t.standup, Mic)}
          {interests.includes("kids") && navBtn("kids", t.kids, Puzzle, "Infantil")}
          {showCollections && navBtn("collections", t.collections, Layers)}
          {navBtn("settings", t.settings, SettingsIcon)}
        </div>
      </nav>
        </>
      )}

      {topNotice && (
        <div className="view-enter fixed inset-x-0 top-0 z-40 px-3 pt-safe">
          <div className="mx-auto max-w-xl rounded-3xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 shadow-xl">
            <div className="flex items-center gap-2">
              {topNotice.busy ? (
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[var(--gold)]" aria-hidden />
              ) : (
                <Check size={15} className="shrink-0 text-[var(--gold)]" aria-hidden />
              )}
              {topNotice.onTap ? (
                <button
                  type="button"
                  onClick={topNotice.onTap}
                  className="min-w-0 flex-1 truncate py-1 text-left text-[13px] font-medium text-[var(--text)]"
                >
                  {topNotice.text}
                </button>
              ) : (
                <p className="min-w-0 flex-1 truncate py-1 text-[13px] font-medium text-[var(--text)]" role="status">
                  {topNotice.text}
                </p>
              )}
              {topNotice.onDismiss && (
                <button
                  type="button"
                  onClick={topNotice.onDismiss}
                  aria-label={lang === "en" ? "Dismiss notice" : "Dispensar aviso"}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--dim)]"
                >
                  <X size={15} aria-hidden />
                </button>
              )}
            </div>
            {topNotice.progress !== undefined && (
              <div
                className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--surface2)]"
                role="progressbar"
                aria-label={lang === "en" ? "Background work progress" : "Progresso do trabalho em segundo plano"}
                aria-valuenow={topNotice.progress === null ? undefined : Math.round(topNotice.progress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                {topNotice.progress === null ? (
                  <div className="bg-progress-bar h-full w-1/3 rounded-full bg-[var(--gold)]" />
                ) : (
                  <div
                    className="h-full rounded-full bg-[var(--gold)] transition-[width] duration-500"
                    style={{ width: `${Math.max(4, Math.round(topNotice.progress * 100))}%` }}
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {data && onboarded && data.settings.databaseEnabled === null && !dbBalloonLater &&
        databaseSurface() !== "apk" &&
        effTab !== "settings" && addKind === null && viewStack.length === 0 &&
        !statsOpen && !rouletteOpen && !wrappedOpen && (
          <DatabaseBalloon
            lang={lang}
            busy={dbBalloonBusy}
            error={dbBalloonError}
            onChoose={(enabled) => {
              // Never silent (dev61): a failed save keeps the
              // balloon open with the error showing, instead of
              // pretending the choice was kept.
              setDbBalloonBusy(true);
              setDbBalloonError(false);
              void api
                .updateSettings({ databaseEnabled: enabled })
                .then(() => state.refetch())
                .catch(() => setDbBalloonError(true))
                .finally(() => setDbBalloonBusy(false));
            }}
            onLater={() => setDbBalloonLater(true)}
          />
        )}
      {addKind && data && (
        <div style={sheetHidden ? { display: "none" } : undefined}>
          <AddSheet
            key={sheetSession}
            kind={addKind}
            lang={lang}
            items={data.items}
            offline={sheetOffline}
            onClose={closeSheet}
            onAdded={(item) => {
              if (bulkJob && (bulkJob.phase === "detecting" || bulkJob.phase === "adding")) {
                // A bulk job is still running behind: hide the
                // sheet instead of unmounting it, and open the item.
                setSheetHidden(true);
              } else {
                if (bulkJob) {
                  setSavedJob(bulkJob);
                  setSavedJobDismissed(false);
                  setBulkJob(null);
                }
                setAddKind(null);
                setSheetHidden(false);
                setSearchRestore(null);
              }
              openItem(item);
            }}
            initialQuery={searchRestore && searchRestore.kind === addKind ? searchRestore.query : ""}
            restore={restoreJob}
            reviewSignal={reviewTick}
            onConsumeRestore={() => setRestoreJob(null)}
            onActivity={onBulkActivity}
            onSearchActivity={onSearchActivity}
          />
        </div>
      )}
      {data &&
        viewStack.map((view, idx) => {
          const zIndex = 40 + idx * 10;
          if (view.type === "person") {
            return (
              <PersonView
                key={`person-${idx}-${view.role}-${view.name}`}
                name={view.name}
                role={view.role}
                items={data.items}
                interests={data.settings.interests}
                badgeCorner={data.settings.badgeCorner}
                animeTitleLang={data.settings.animeTitleLang}
                lang={lang}
                zIndex={zIndex}
                onClose={popView}
                onOpen={openItem}
              />
            );
          }
          const live = data.items.find((i) => i.id === view.item.id);
          if (!live) return null;
          return (
            <ItemDetail
              key={`item-${idx}-${live.id}`}
              item={live}
              allItems={data.items}
              collections={data.collections}
              settings={data.settings}
              lang={lang}
              offline={offline}
              zIndex={zIndex}
              onClose={popView}
              onOpen={openItem}
              onPerson={(name, role) => pushView({ type: "person", name, role })}
            />
          );
        })}

      {data && rouletteOpen && (
        <RouletteView
          state={data}
          originCat={rouletteOrigin}
          onClose={() => setRouletteOpen(false)}
          onOpen={(item) => {
            setRouletteOpen(false);
            openItem(item);
          }}
        />
      )}
      {data && statsOpen && (
        <StatsView
          items={data.items}
          onClose={() => setStatsOpen(false)}
          onOpenWrapped={() => {
            setStatsOpen(false);
            setWrappedOpen(true);
          }}
          onOpenItem={(item) => {
            setStatsOpen(false);
            openItem(item);
          }}
        />
      )}
      {wrappedOpen && <WrappedView onClose={() => setWrappedOpen(false)} />}
    </div>
  );
}
