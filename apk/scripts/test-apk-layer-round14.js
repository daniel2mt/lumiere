// Testes da 14ª rodada do APK Dev (Node, sem navegador):
// carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel e
// exercem o comportamento de verdade:
//
//  1. Apagar por toque longo — Opção A: lxRefreshApp() invalida
//     ["lumiere-state"] primeiro (QueryClient achado nas fibras) e só
//     despacha focus/visibilitychange quando ele não é achado. Vale
//     para o apagar, o favoritar, o assistido e as demais linhas do
//     balão, e para o remover-da-ficha — tudo passa pelo refresh
//     central. Sem cliente, o fallback antigo ainda despacha.
//  2. Aba Coleções — Opção A: pendente = só OK + X; OK = aceitar de
//     verdade (lxCollAccept unifica os dois handlers: materializa com
//     a chave materialized como guarda contra duplicata, esconde o
//     pendente na hora, avisa com a seção certa — "Filmografias" para
//     filmografia, "Minhas coleções" para saga — e invalida o estado).
//     O ✎ da camada saiu (editar volta a ser só o lápis original do
//     cartão guardado) e o "approved" foi apagado como estado.
//
// Uso: node scripts/test-apk-layer-round14.js
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log("  ok:", name);
  else { failures++; console.log("  FALHOU:", name, extra === undefined ? "" : JSON.stringify(extra)); }
}
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, ".."); /* APK oficial: a camada testada é a deste repositório */
function log(...a) { console.log(...a); }

/* ---------- mini-DOM (igual ao da 8ª rodada, + clique em checkbox
   como no navegador: alterna o marcado e dispara change) ---------- */
function matchesSimple(node, part) {
  part = (part || "").trim();
  if (!part) return false;
  const m = part.match(/^([a-zA-Z][a-zA-Z0-9]*)?((?:\.[a-zA-Z0-9_-]+)*)((?:\[[^\]]+\])?)$/);
  if (!m) return false;
  if (m[1] && String(node.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false;
  const classes = (m[2].match(/\.[a-zA-Z0-9_-]+/g) || []).map((c) => c.slice(1));
  const have = String(node.className || "").split(/\s+/).filter(Boolean);
  if (!classes.every((c) => have.indexOf(c) >= 0)) return false;
  if (m[3]) {
    const am = m[3].match(/^\[([a-zA-Z0-9_-]+)(\^?=)?"?([^"\]]*)"?\]$/);
    if (!am) return false;
    const v = node.getAttribute ? node.getAttribute(am[1]) : null;
    if (v === null || v === undefined) return false;
    if (am[2] === "=" && String(v) !== am[3]) return false;
    if (am[2] === "^=" && String(v).indexOf(am[3]) !== 0) return false;
  }
  return true;
}
function splitSel(sel) {
  const parts = []; let cur = "", inBr = 0, q = null;
  for (const ch of String(sel || "")) {
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === "[") inBr++;
    if (ch === "]") inBr--;
    if (!inBr && /\s/.test(ch)) { if (cur.trim()) parts.push(cur.trim()); cur = ""; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}
function matchesSel(node, sel) {
  const parts = splitSel(String(sel || "").replace(/\s*>\s*/g, " "));
  if (!parts.length) return false;
  if (!matchesSimple(node, parts[parts.length - 1])) return false;
  let cur = node.parentElement;
  for (let i = parts.length - 2; i >= 0; i--) {
    let found = false;
    while (cur) {
      if (matchesSimple(cur, parts[i])) { found = true; cur = cur.parentElement; break; }
      cur = cur.parentElement;
    }
    if (!found) return false;
  }
  return true;
}
class El {
  constructor(tag) {
    this.tagName = (tag || "div").toUpperCase();
    this.children = []; this.parentElement = null;
    this.className = ""; this.style = {}; this._attrs = {}; this._listeners = {};
    this._text = ""; this.value = ""; this.checked = false; this.disabled = false;
    this.type = ""; this._rect = { x: 0, y: 0, left: 0, top: 0, width: 0, height: 0 };
    this._innerHTML = "";
    const self = this;
    this.classList = {
      add: (...cs) => { const h = String(self.className || "").split(/\s+/).filter(Boolean); cs.forEach((c) => { if (h.indexOf(c) < 0) h.push(c); }); self.className = h.join(" "); },
      remove: (...cs) => { let h = String(self.className || "").split(/\s+/).filter(Boolean); cs.forEach((c) => { h = h.filter((x) => x !== c); }); self.className = h.join(" "); },
      contains: (c) => String(self.className || "").split(/\s+/).indexOf(c) >= 0,
      toggle: (c, f) => { const has = self.classList.contains(c); const want = f === undefined ? !has : !!f; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
    };
    this.style.setProperty = function (k, v) { self.style[k] = v; };
    this.style.removeProperty = function (k) { delete self.style[k]; };
  }
  get textContent() { if (this.children.length) return this.children.map((c) => c.textContent || "").join(""); return this._text; }
  set textContent(v) { this.children = []; this._text = String(v === undefined || v === null ? "" : v); }
  get innerHTML() { return this._innerHTML; }
  set innerHTML(v) { this.children = []; this._innerHTML = String(v || ""); }
  get firstChild() { return this.children[0] || null; }
  get lastChild() { return this.children[this.children.length - 1] || null; }
  get nextSibling() { if (!this.parentElement) return null; const i = this.parentElement.children.indexOf(this); return this.parentElement.children[i + 1] || null; }
  get previousSibling() { if (!this.parentElement) return null; const i = this.parentElement.children.indexOf(this); return this.parentElement.children[i - 1] || null; }
  get nextElementSibling() { return this.nextSibling; }
  get offsetWidth() { return this._rect.width || 260; }
  get offsetHeight() { return this._rect.height || 40; }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { if (k === "type" && this.type) return this.type; return k in this._attrs ? this._attrs[k] : null; }
  removeAttribute(k) { delete this._attrs[k]; }
  addEventListener(t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); }
  removeEventListener(t, fn) { const a = this._listeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  appendChild(c) { this.children.push(c); c.parentElement = this; return c; }
  insertBefore(c, ref) { const i = ref ? this.children.indexOf(ref) : -1; if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c); c.parentElement = this; return c; }
  removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentElement = null; return c; }
  contains(n) { let cur = n; while (cur) { if (cur === this) return true; cur = cur.parentElement; } return false; }
  closest(sel) { let cur = this; while (cur) { if (matchesSel(cur, sel)) return cur; cur = cur.parentElement; } return null; }
  getBoundingClientRect() { return { x: this._rect.x, y: this._rect.y, left: this._rect.left, top: this._rect.top, width: this._rect.width, height: this._rect.height, right: this._rect.left + this._rect.width, bottom: this._rect.top + this._rect.height }; }
  getClientRects() { return this._rect.width ? [this.getBoundingClientRect()] : []; }
  querySelector(sel) { const all = this.querySelectorAll(sel); return all.length ? all[0] : null; }
  querySelectorAll(sel) {
    const out2 = [];
    // A vírgula separa seletores — mas não dentro de colchetes ou
    // aspas: o aria-label da caixa de importação tem vírgula
    // ("Lista de títulos, um por linha") e um split(",") seco
    // quebrava o seletor em dois pedaços que nunca casam.
    const parts = [];
    let cur = "", inBr = 0, q = null;
    for (const ch of String(sel || "")) {
      if (q) { cur += ch; if (ch === q) q = null; continue; }
      if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
      if (ch === "[") inBr++;
      if (ch === "]") inBr--;
      if (ch === "," && !inBr) { if (cur.trim()) parts.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    if (cur.trim()) parts.push(cur.trim());
    (function walk(node) { (node.children || []).forEach((ch) => { if (parts.some((p) => matchesSel(ch, p))) out2.push(ch); walk(ch); }); })(this);
    return out2;
  }
  click() {
    const isCb = this.tagName === "INPUT" && this.type === "checkbox";
    if (isCb) this.checked = !this.checked;
    this.dispatchEvent({ type: "click", target: this, stopPropagation() {}, preventDefault() {} });
    // No navegador, o clique no checkbox dispara change logo depois —
    // é o que o onChange do React lê para atualizar o "Incluir".
    if (isCb) this.dispatchEvent({ type: "change", target: this, stopPropagation() {}, preventDefault() {} });
  }
  dispatchEvent(ev) {
    ev.target = ev.target || this;
    let cur = this;
    while (cur) {
      const fns = (cur._listeners && cur._listeners[ev.type]) || [];
      fns.slice().forEach((fn) => fn.call(cur, ev));
      cur = cur.parentElement;
    }
    if (global.document && global.document._listeners && global.document._listeners[ev.type]) {
      global.document._listeners[ev.type].slice().forEach((fn) => fn.call(global.document, ev));
    }
    return true;
  }
  focus() { if (global.document) global.document.activeElement = this; }
  blur() { if (global.document && global.document.activeElement === this) global.document.activeElement = null; }
}
const store = new Map();
global.window = global;
const docListeners = {};
global.document = {
  head: new El("head"), documentElement: new El("html"), body: new El("body"),
  activeElement: null, visibilityState: "visible",
  createElement: (t) => new El(t),
  querySelector: function (sel) { return this.body.querySelector(sel) || this.head.querySelector(sel); },
  querySelectorAll: function (sel) { return this.body.querySelectorAll(sel).concat(this.head.querySelectorAll(sel)); },
  getElementById: function (id) {
    let found = null;
    (function walk(n) { if (found) return; if (n.getAttribute && n.getAttribute("id") === id) { found = n; return; } (n.children || []).forEach(walk); })(this.body);
    return found;
  },
  addEventListener: function (t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); this._listeners = docListeners; },
  removeEventListener: function (t, fn) { const a = docListeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
  dispatchEvent: function (ev) { (docListeners[ev.type] || []).slice().forEach((fn) => fn.call(this, ev)); return true; },
  _listeners: docListeners,
};
global.document.body.parentElement = global.document.documentElement;
global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
global.navigator = { onLine: true, vibrate: () => {} };
global.location = { href: "https://localhost/", reload: () => {} };
global.innerWidth = 390; global.innerHeight = 844;
global.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
global.getComputedStyle = () => ({ objectPosition: "50% 50%" });
global.Event = class { constructor(type) { this.type = type; } };
global.MutationObserver = class { constructor(cb) { this._cb = cb; } observe() {} disconnect() {} };
global.Image = class { constructor() { this.complete = true; this.naturalWidth = 100; } set src(v) { this._src = v; } get src() { return this._src; } decode() { return Promise.resolve(); } };
const intervalIds = [];
const origSetInterval = global.setInterval;
global.setInterval = (fn, ms, ...a) => { const id = origSetInterval(fn, ms, ...a); intervalIds.push(id); return id; };

/* ---------- fetch mock mínimo (a camada não deve buscar na carga) ---------- */
/* Mock de rede com rota: JustWatch GraphQL responde com a classificação
   BR tabelada (o canal sem chave do multi-fonte); todo o resto é 404
   (sem rede) — é o que prova a ressalva: sem resposta, nada é carimbado. */
const JW_TABLE = {
  "clube da luta": { title: "Clube da Luta", cert: "16", year: 1999, imdbId: "tt0137523" },
  "fight club": { title: "Clube da Luta", cert: "16", year: 1999, imdbId: "tt0137523" },
  "a chegada": { title: "A Chegada", cert: "10", year: 2016, imdbId: "tt2543164" },
  "arrival": { title: "A Chegada", cert: "10", year: 2016, imdbId: "tt2543164" },
  "toy story": { title: "Toy Story", cert: "L", year: 1995, imdbId: "tt0114709" },
  "cidade de deus": { title: "Cidade de Deus", cert: "16", year: 2002, imdbId: "tt0317248" },
  "laranja mecanica": { title: "Laranja Mecânica", cert: "18", year: 1971, imdbId: "tt0066921" },
  "a clockwork orange": { title: "Laranja Mecânica", cert: "18", year: 1971, imdbId: "tt0066921" },
  "o poderoso chefao": { title: "O Poderoso Chefão", cert: "14", year: 1972, imdbId: "tt0068646" },
  "the godfather": { title: "O Poderoso Chefão", cert: "14", year: 1972, imdbId: "tt0068646" },
  "interestelar": { title: "Interestelar", cert: "12", year: 2014, imdbId: "tt0816692" },
  "interstellar": { title: "Interestelar", cert: "12", year: 2014, imdbId: "tt0816692" },
};
function jwNorm(s) { return String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").trim(); }
const OMDB_TABLE = {
  "tt0137523": { Title: "Fight Club", Year: "1999" },
  "tt2543164": { Title: "Arrival", Year: "2016" },
  "tt0114709": { Title: "Toy Story", Year: "1995" },
  "tt0317248": { Title: "City of God", Year: "2002" },
  "tt0068646": { Title: "The Godfather", Year: "1972" },
  "tt0066921": { Title: "A Clockwork Orange", Year: "1971" },
};
global.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  if (url.indexOf("omdbapi.com/") >= 0) {
    // Verificação de tipo (lxVerifyKind) sem a retentativa de 700 ms:
    // sem isto, cada add demorava ~700 ms só no OMDb fora do ar.
    const m = url.match(/[?&]i=(tt\d+)/);
    const hit = m && OMDB_TABLE[m[1]];
    if (!hit) return new Response("not mocked", { status: 404 });
    return new Response(JSON.stringify({ Response: "True", imdbID: m[1], Title: hit.Title, Year: hit.Year,
      Type: "movie", Genre: "Drama", Director: "D. Test", Writer: "W. Test", Actors: "A. Test",
      Plot: "Test plot.", Runtime: "120 min", Country: "United States", Poster: "N/A",
      imdbRating: "8.0", Ratings: [{ Source: "Internet Movie Database", Value: "8.0/10" }] }), { status: 200 });
  }
  if (url.indexOf("apis.justwatch.com/graphql") >= 0) {
    let q = "";
    try { q = JSON.parse(String((init && init.body) || "{}")).variables.searchTitlesFilter.searchQuery || ""; } catch (e) {}
    const hit = JW_TABLE[jwNorm(q)];
    const edges = hit ? [{ node: { objectType: "MOVIE", content: { title: hit.title, ageCertification: hit.cert, originalReleaseYear: hit.year, externalIds: { imdbId: hit.imdbId } } } }] : [];
    return new Response(JSON.stringify({ data: { searchTitles: { edges } } }), { status: 200 });
  }
  return new Response("not mocked", { status: 404 });
};
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/* ---------- Audio stub (a intro não toca na carga: seed é um app já salvo) ---------- */
const audioPlays = [];
global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays.push(this); } play() { return Promise.resolve(); } };

/* ---------- seed + load ---------- */
function dbSeed() {
  return {
    v: 1, nextItemId: 12, nextCollId: 1,
    items: [
      { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", titleLocal: "Clube da Luta", year: 1999, imdbId: "tt0137523", ageRatingBr: null, ageRatingState: null },
      { id: 2, kind: "film", title: "A Chegada", originalTitle: "Arrival", titleLocal: "A Chegada", year: 2016, imdbId: "tt2543164", ageRatingBr: null, ageRatingState: null },
      { id: 3, kind: "film", title: "Toy Story", originalTitle: "Toy Story", titleLocal: null, year: 1995, imdbId: "tt0114709", ageRatingBr: null, ageRatingState: null },
      { id: 4, kind: "film", title: "Cidade de Deus", originalTitle: "City of God", titleLocal: "Cidade de Deus", year: 2002, imdbId: "tt0317248", ageRatingBr: null, ageRatingState: null },
      { id: 5, kind: "film", title: "O Poderoso Chefão", originalTitle: "The Godfather", titleLocal: "O Poderoso Chefão", year: 1972, imdbId: "tt0068646", ageRatingBr: null, ageRatingState: null },
      /* 14ª rodada: 3 Tarantino (filmografia automática) + 3 Senhor dos
         Anéis (sugestão "Trilogia O Senhor dos Anéis"). */
      { id: 6, kind: "film", title: "Pulp Fiction", originalTitle: "Pulp Fiction", titleLocal: "Pulp Fiction", year: 1994, imdbId: "tt0110912", director: "Quentin Tarantino", genres: ["Crime", "Drama"], ageRatingBr: null, ageRatingState: null },
      { id: 7, kind: "film", title: "Cães de Aluguel", originalTitle: "Reservoir Dogs", titleLocal: "Cães de Aluguel", year: 1992, imdbId: "tt0105236", director: "Quentin Tarantino", genres: ["Crime", "Drama"], ageRatingBr: null, ageRatingState: null },
      { id: 8, kind: "film", title: "Kill Bill: Volume 1", originalTitle: "Kill Bill: Vol. 1", titleLocal: "Kill Bill: Volume 1", year: 2003, imdbId: "tt0266697", director: "Quentin Tarantino", genres: ["Action", "Crime"], ageRatingBr: null, ageRatingState: null },
      { id: 9, kind: "film", title: "O Senhor dos Anéis: A Sociedade do Anel", originalTitle: "The Lord of the Rings: The Fellowship of the Ring", titleLocal: "O Senhor dos Anéis: A Sociedade do Anel", year: 2001, imdbId: "tt0120737", genres: ["Adventure", "Fantasy"], ageRatingBr: null, ageRatingState: null },
      { id: 10, kind: "film", title: "O Senhor dos Anéis: As Duas Torres", originalTitle: "The Lord of the Rings: The Two Towers", titleLocal: "O Senhor dos Anéis: As Duas Torres", year: 2002, imdbId: "tt0167261", genres: ["Adventure", "Fantasy"], ageRatingBr: null, ageRatingState: null },
      { id: 11, kind: "film", title: "O Senhor dos Anéis: O Retorno do Rei", originalTitle: "The Lord of the Rings: The Return of the King", titleLocal: "O Senhor dos Anéis: O Retorno do Rei", year: 2003, imdbId: "tt0167260", genres: ["Adventure", "Fantasy"], ageRatingBr: null, ageRatingState: null },
    ],
    collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [],
    kv: {
      /* Cache da busca (10 min): a sugestão que a folha desenharia para "rambo"
         na aba Filmes — sem ele, o searchTitles precisaria de rede (OMDb/TVMaze). */
      "search7:db0:film:pt:rambo": { at: Date.now(), data: JSON.stringify([
        { sourceKey: "imdb:tt0137523", kind: "film", title: "Fight Club", titleLocal: "Clube da Luta", year: 1999, posterUrl: null, imdbId: "tt0137523", tvmazeId: null, via: "test" },
      ]) },
    },
    settings: { interests: ["film", "series"] },
  };
}
store.set("lumiere-apk-db-v1", JSON.stringify(dbSeed()));
const layerSrc = fs.readFileSync(path.join(root, "www", "assets", "lumiere-local-apk.js"), "utf8");
eval(layerSrc);

function callAction(name, args) {
  return global.fetch("./actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: name, args: args || {} }),
  }).then((r) => r.json());
}
function mkEl(tag, cls, text) { const el = new El(tag); if (cls) el.className = cls; if (text !== undefined && text !== null) el.textContent = text; return el; }
function readDb() { try { return JSON.parse(store.get("lumiere-apk-db-v1") || "{}"); } catch (e) { return {}; } }
function findDbItem(id) { const d = readDb(); return (d.items || []).find((it) => it.id === id) || null; }
function brCounts() { const c = global.__lxBr && global.__lxBr.counts ? global.__lxBr.counts() : {}; return { calls: c.calls || 0, filled: c.filled || 0, skipped: c.skipped || 0, fills: c.fills || 0 }; }
(async () => {
  /* Testes da 14ª rodada (portada do Dev Mode para o APK oficial): (1) apagar por toque longo invalida ["lumiere-state"]
     na hora, com fallback quando não há QueryClient; (2) aba Coleções:
     pendente = só OK + X, OK = aceitar de verdade (lxCollAccept),
     sem ✎ na camada e sem "approved". Uso: node scripts/test-apk-layer-round14.js */
  const layerText = layerSrc;

  function mountSearchSheet() {
    const sheet = mkEl("div", "add-sheet");
    sheet.appendChild(mkEl("h2", "", "Adicionar filme"));
    const inp = mkEl("input", "");
    inp.setAttribute("placeholder", "Ex.: Senhor dos Anéis, 2002");
    inp.setAttribute("aria-label", "Nome do título");
    inp.value = "rambo";
    sheet.appendChild(inp);
    const ul = mkEl("ul", "space-y-2");
    const li = mkEl("li", "tile-press flex items-center gap-3 rounded-2xl border border-[var(--border)]/60 bg-[var(--surface)] p-2.5");
    const cover = mkEl("button", "shrink-0 overflow-hidden rounded-lg shadow");
    cover.setAttribute("aria-label", "Ver detalhes de Clube da Luta");
    li.appendChild(cover);
    const mid = mkEl("span", "min-w-0 flex-1");
    mid.appendChild(mkEl("button", "block max-w-full truncate text-left text-[15px] font-semibold leading-snug text-[var(--text)]", "Clube da Luta"));
    const detBtn = mkEl("button", "mt-0.5 block text-left text-xs text-[var(--dim)]", "1999 · Filme · ver detalhes");
    detBtn.setAttribute("aria-label", "Ver detalhes de Clube da Luta");
    mid.appendChild(detBtn);
    li.appendChild(mid);
    const add = mkEl("button", "flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50", " Adicionar");
    add.setAttribute("aria-label", "Adicionar Clube da Luta");
    li.appendChild(add);
    ul.appendChild(li);
    sheet.appendChild(ul);
    global.document.body.appendChild(sheet);
    return { sheet, inp, ul, li, cover, detBtn, add };
  }
  function addGhostRow(ul) {
    const li = mkEl("li", "tile-press flex items-center gap-3 rounded-2xl border border-[var(--border)]/60 bg-[var(--surface)] p-2.5");
    const cover = mkEl("button", "shrink-0 overflow-hidden rounded-lg shadow");
    cover.setAttribute("aria-label", "Ver detalhes de Filme Fantasma");
    li.appendChild(cover);
    const mid = mkEl("span", "min-w-0 flex-1");
    const detBtn = mkEl("button", "mt-0.5 block text-left text-xs text-[var(--dim)]", "2000 · Filme · ver detalhes");
    detBtn.setAttribute("aria-label", "Ver detalhes de Filme Fantasma");
    mid.appendChild(detBtn);
    li.appendChild(mid);
    const add = mkEl("button", "flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50", " Adicionar");
    add.setAttribute("aria-label", "Adicionar Filme Fantasma");
    li.appendChild(add);
    ul.appendChild(li);
    return { li, cover, add };
  }

  function installFakeClient() {
    const fakeClient = { calls: [],
      invalidateQueries: function (args) { fakeClient.calls.push(args); return Promise.resolve(); },
      queryCache: {}, getQueryData: function () {}, refetchQueries: function () { return Promise.resolve(); } };
    const providerFiber = { memoizedProps: { client: fakeClient }, child: null, sibling: null, return: null };
    const rootFiber = { memoizedProps: {}, child: providerFiber, sibling: null, return: null };
    providerFiber.return = rootFiber;
    const rootEl = mkEl("div", "");
    rootEl.setAttribute("data-generated-space-root", "");
    rootEl["__reactContainer$test"] = rootFiber;
    global.document.body.appendChild(rootEl);
    return { fakeClient, rootEl };
  }
  function mountTile(title, year) {
    const t = mkEl("button", "tile-press");
    t.setAttribute("aria-label", title + ", " + year);
    const img = mkEl("img", "");
    img.setAttribute("alt", "Capa de " + title);
    t.appendChild(img);
    global.document.body.appendChild(t);
    return t;
  }
  function lpRows() {
    const w = global.document.body.querySelector(".lx-lp-wrap");
    return w ? w.querySelectorAll("button") : [];
  }
  function toastText() {
    const t = global.document.body.querySelector(".lx-lp-toast");
    return t ? String(t.textContent || "") : "";
  }
  function cardButton(card, label) {
    const bs = card.querySelectorAll("button");
    for (let i = 0; i < bs.length; i++) { if (String(bs[i].textContent || "").trim() === label) return bs[i]; }
    return null;
  }

  console.log("== 1. toque longo: apagar invalida o estado na hora (Opção A) ==");
  const { fakeClient, rootEl } = installFakeClient();
  const tile1 = mountTile("Clube da Luta", 1999);
  const callsBefore1 = fakeClient.calls.length;
  global.__lxLp.open(tile1, 100, 100);
  const rows1 = lpRows();
  check("r14 lp: balão abre com as 7 linhas", rows1.length === 7, rows1.length);
  rows1[0].click(); // Apagar da lista
  check("r14 lp apagar: item sumiu do catálogo", !readDb().items.some((it) => it.id === 1), readDb().items.map((it) => it.id));
  check("r14 lp apagar: invalidação ['lumiere-state'] disparada na hora", fakeClient.calls.length > callsBefore1 && fakeClient.calls.some((a) => a && Array.isArray(a.queryKey) && a.queryKey[0] === "lumiere-state"), fakeClient.calls);
  check("r14 lp apagar: invalidador achou o QueryClient", global.__lxInvalidate.last().found === true, global.__lxInvalidate.last());
  check("r14 lp apagar: aviso confirma a remoção", toastText().indexOf("Removido do catálogo.") >= 0, toastText());

  console.log("== 2. toque longo: favoritar e assistido também invalidam ==");
  const tile2 = mountTile("A Chegada", 2016);
  const c2 = fakeClient.calls.length;
  global.__lxLp.open(tile2, 100, 100);
  lpRows()[3].click(); // Favoritar
  check("r14 lp favoritar: favorito marcado no catálogo", (function () { const it = findDbItem(2); return it && it.favorite === true; })(), findDbItem(2));
  check("r14 lp favoritar: invalidação disparada", fakeClient.calls.length > c2, fakeClient.calls.length);
  check("r14 lp favoritar: aviso confirma", toastText().indexOf("Adicionado aos favoritos.") >= 0, toastText());
  const tile3 = mountTile("Toy Story", 1995);
  const c3 = fakeClient.calls.length;
  global.__lxLp.open(tile3, 100, 100);
  lpRows()[1].click(); // Marcar como assistido
  check("r14 lp assistido: status virou watched", (function () { const it = findDbItem(3); return it && it.status === "watched"; })(), findDbItem(3));
  check("r14 lp assistido: invalidação disparada", fakeClient.calls.length > c3, fakeClient.calls.length);

  console.log("== 3. sem QueryClient, o fallback despacha visibilitychange ==");
  global.document.body.removeChild(rootEl);
  let visCount = 0;
  global.document.addEventListener("visibilitychange", function () { visCount++; });
  const tile4 = mountTile("Cidade de Deus", 2002);
  global.__lxLp.open(tile4, 100, 100);
  lpRows()[3].click(); // Favoritar
  await sleep(50);
  check("r14 fallback: sem cliente, invalidador registra found=false", global.__lxInvalidate.last().found === false, global.__lxInvalidate.last());
  check("r14 fallback: visibilitychange despachado (refresh antigo)", visCount >= 1, visCount);
  check("r14 fallback: a ação valeu mesmo sem cliente", (function () { const it = findDbItem(4); return it && it.favorite === true; })(), findDbItem(4));
  global.document.body.appendChild(rootEl);

  console.log("== 4. centralização: todo refresh da camada invalida primeiro ==");
  const refreshSrc = layerText.slice(layerText.indexOf("function lxRefreshApp()"), layerText.indexOf("function lxRefreshAppFallback()"));
  check("r14 central: lxRefreshApp invalida antes de qualquer dispatch", refreshSrc.indexOf("lxInvalidateAppState()") >= 0 && refreshSrc.indexOf("lxInvalidateAppState()") < refreshSrc.indexOf("lxRefreshAppFallback"), refreshSrc.slice(0, 200));
  const detailSrc = layerText.slice(layerText.indexOf("function lxDetailRemoveScan"), layerText.indexOf("window.__lxLp"));
  check("r14 central: remover-da-ficha passa pelo refresh central", detailSrc.indexOf("ACTIONS.deleteItem") >= 0 && detailSrc.indexOf("lxRefreshApp()") >= 0, null);
  const lpSrc = layerText.slice(layerText.indexOf("function lxLpOpen"), layerText.indexOf("function lxLongPressInstall"));
  check("r14 central: balão de toque longo passa pelo refresh central", lpSrc.indexOf("ACTIONS.deleteItem") >= 0 && lpSrc.indexOf("lxRefreshApp()") >= 0, null);

  console.log("== 5. coleções: ✓ da filmografia aceita de verdade ==");
  const collSection = mkEl("section", "");
  collSection.setAttribute("aria-label", "Coleções");
  const cardA = mkEl("div", "rounded-2xl overflow-hidden bg-[var(--surface)]");
  const headA = mkEl("div", "flex items-center gap-2");
  const togA = mkEl("button", "collection-toggle");
  togA.appendChild(mkEl("span", "collection-name", "Quentin Tarantino"));
  togA.appendChild(mkEl("span", "", "3 títulos · criada automaticamente"));
  togA.setAttribute("aria-expanded", "false");
  headA.appendChild(togA);
  cardA.appendChild(headA);
  collSection.appendChild(cardA);
  global.document.body.appendChild(collSection);
  global.__lxColl.scan();
  const ctrlA = cardA.querySelector(".lx-autocoll-ctrl");
  check("r14 filmo: pendente tem só OK + X", !!ctrlA && ctrlA.children.length === 2, ctrlA && ctrlA.children.length);
  check("r14 filmo: sem botão ✎ na camada", !cardA.querySelector('[aria-label^="Editar a coleção"]'), null);
  const callsBefore5 = fakeClient.calls.length;
  ctrlA.children[0].click(); // ✓ — aceitar de verdade
  const st5 = await callAction("getState", {});
  check("r14 filmo: ✓ criou a coleção guardada (filmografia)", st5.data.collections.some((c) => c.name === "Quentin Tarantino" && c.kind === "filmography"), st5.data.collections.map((c) => c.name));
  check("r14 filmo: ✓ marcou materializada", !!global.__lxColl.autoState().materialized["filmografia:quentin tarantino"], global.__lxColl.autoState().materialized);
  check("r14 filmo: ✓ não gravou 'approved'", global.__lxColl.autoState().approved === undefined, global.__lxColl.autoState());
  check("r14 filmo: cartão sumiu na hora (otimista)", cardA.style.display === "none", cardA.style.display);
  check("r14 filmo: aviso diz a seção certa (Filmografias)", toastText().indexOf("Filmografias") >= 0, toastText());
  check("r14 filmo: invalidação disparada", fakeClient.calls.length > callsBefore5 && fakeClient.calls.some((a) => a && Array.isArray(a.queryKey) && a.queryKey[0] === "lumiere-state"), fakeClient.calls.length);
  ctrlA.children[0].click(); // segundo toque (o botão nasce desativado; a guarda materialized segura mesmo assim)
  const st5b = await callAction("getState", {});
  check("r14 filmo: segundo toque não duplica a coleção", st5b.data.collections.filter((c) => c.name === "Quentin Tarantino").length === 1, st5b.data.collections.map((c) => c.name));

  console.log("== 6. coleções: ✓ Manter da sugestão aceita de verdade ==");
  global.__lxColl.compute();
  global.__lxColl.scan();
  check("r14 saga: sugestão Trilogia O Senhor dos Anéis existe", global.__lxColl.suggestions().some((s) => s.type === "saga" && s.name === "Trilogia O Senhor dos Anéis"), global.__lxColl.suggestions().map((s) => s.name));
  const sagaSec = collSection.querySelector('.lx-coll-type[data-type="saga"]');
  const sagaCard = sagaSec && sagaSec.querySelector(".lx-sugg-card");
  check("r14 saga: cartão de sugestão renderizado", !!sagaCard, null);
  check("r14 saga: cartão traz os 3 filmes da trilogia", !!sagaCard && String(sagaCard.textContent || "").indexOf("A Sociedade do Anel") >= 0, sagaCard && String(sagaCard.textContent || "").slice(0, 120));
  const okSaga = sagaCard && cardButton(sagaCard, "✓ Manter");
  check("r14 saga: cartão tem ✓ Manter", !!okSaga, null);
  const callsBefore6 = fakeClient.calls.length;
  if (okSaga) okSaga.click();
  const st6 = await callAction("getState", {});
  check("r14 saga: ✓ criou a coleção guardada (saga)", st6.data.collections.some((c) => c.name === "Trilogia O Senhor dos Anéis" && c.kind === "saga"), st6.data.collections.map((c) => c.name));
  check("r14 saga: cartão sumiu na hora (otimista)", !!sagaCard && !global.document.body.contains(sagaCard), null);
  check("r14 saga: aviso diz a seção certa (Minhas coleções)", toastText().indexOf("Minhas coleções") >= 0, toastText());
  check("r14 saga: invalidação disparada", fakeClient.calls.length > callsBefore6, fakeClient.calls.length);
  check("r14 saga: sugestão some da lista (virou guardada)", !global.__lxColl.suggestions().some((s) => s.name === "Trilogia O Senhor dos Anéis"), global.__lxColl.suggestions().map((s) => s.name));

  console.log("== 7. guarda contra duplicata (lxCollAccept direto) ==");
  const idA = global.__lxColl.accept("saga", "Trilogia O Senhor dos Anéis", "saga", [9, 10, 11], {});
  const idB = global.__lxColl.accept("saga", "Trilogia O Senhor dos Anéis", "saga", [9, 10, 11], {});
  const st7 = await callAction("getState", {});
  check("r14 dup: aceitar duas vezes devolve o mesmo id", idA === idB && !!idA, { idA, idB });
  check("r14 dup: só uma coleção com esse nome", st7.data.collections.filter((c) => c.name === "Trilogia O Senhor dos Anéis").length === 1, st7.data.collections.map((c) => c.name));

  console.log("== 8. ✕ continua dispensando ==");
  const temaSec = collSection.querySelector('.lx-coll-type[data-type="tema"]');
  const temaCard = temaSec && temaSec.querySelector(".lx-sugg-card");
  const noTema = temaCard && cardButton(temaCard, "✕");
  check("r14 dispensa: cartão de tema com ✕ existe", !!noTema, null);
  if (noTema) noTema.click();
  check("r14 dispensa: tema dispensado gravado", Object.keys(global.__lxColl.autoState().disapproved).some((k) => k.indexOf("tema:") === 0), global.__lxColl.autoState().disapproved);
  check("r14 dispensa: cartão dispensado sumiu", !!temaCard && !global.document.body.contains(temaCard), null);

  console.log("== 9. não-regressão: TMDB nativo (camada sem paliativo), musiquinha do reset, sem classificação Wikidata no APK ==");
  check("r14 regressão: camada NÃO injeta cartão TMDB (nativo no App.tsx, build #54)", layerText.indexOf("lx-tmdb-pill") < 0 && global.__lxTmdb === undefined, null);
  check("r14 regressão: camada NÃO esconde o painel do seletor (:has() removido)", layerText.indexOf(":not(.lx-tmdb-open)") < 0, null);
  check("r14 regressão: gancho da intro no reset intacto", layerText.indexOf("__lxIntro") >= 0, null);
  check("r14 regressão: nada tocou na carga (sem intro no menu)", audioPlays.length === 0, audioPlays.length);
  check("r14 regressão: NENHUMA classificação Wikidata P3216 na camada do APK (regra do Daniel)", layerText.indexOf("P3216") < 0, null);
  check("r14 regressão: busca estática da 13ª intacta", layerText.indexOf("Opção A literal") >= 0, null);
  check("r14 regressão: selo BR em segundo plano da 13ª intacto", layerText.indexOf("function lxBrQuietFetch(itemId)") >= 0, null);

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 14ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
