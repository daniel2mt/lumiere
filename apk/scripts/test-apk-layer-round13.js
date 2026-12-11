// Testes da 12ª rodada do APK Dev (Node, sem navegador):
// carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel e
// exercem o comportamento de verdade:
//
//  1. Notificação na abertura: um aviso que já nasce montado com o app
//     (importação pausada retomada do trabalho guardado, backup devido)
//     NÃO pode aparecer como notificação nova — sem animação de entrada,
//     sem temporizador, sem barrinha. Só avisos que chegam DEPOIS da
//     abertura (e depois do primeiro gesto) ganham o tratamento de
//     notificação. O trabalho pausado não é apagado: o aviso volta
//     quando o app o remontar (ex.: ao fechar a tela de adicionar).
//  2. Importar — negar pendência: cada título detectado e pendente
//     ("Encontrado — confira se é esse", só com o botão Adicionar) ganha
//     um × para dispensar. Dispensar desmarca o "Incluir" no estado do
//     app (não entra no "Adicionar todos os marcados" nem sozinho),
//     esconde a linha, persiste na varredura seguinte e no redesenho
//     do React, e só volta ao clicar "Detectar títulos" de novo.
//  3. Duração da notificação em Ajustes: barrinha/slider de 0,5 s a 4 s
//     (0,5 / 1 / 1,5 / 2 / 2,5 / 3 / 4 s), padrão 2,5 s, guardada no
//     store da camada — e a duração escolhida vale de verdade no
//     temporizador E na barrinha dourada do aviso (e no aviso da camada).
//
// Uso: node scripts/test-apk-layer-round12-dev.js
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log("  ok:", name);
  else { failures++; console.log("  FALHOU:", name, extra === undefined ? "" : JSON.stringify(extra)); }
}
const fs = require("fs");
const path = require("path");
const root = "/home/hatch/workspace/lumiere-apk";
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
    v: 1, nextItemId: 10, nextCollId: 1,
    items: [
      { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", titleLocal: "Clube da Luta", year: 1999, imdbId: "tt0137523", ageRatingBr: null, ageRatingState: null },
      { id: 2, kind: "film", title: "A Chegada", originalTitle: "Arrival", titleLocal: "A Chegada", year: 2016, imdbId: "tt2543164", ageRatingBr: null, ageRatingState: null },
      { id: 3, kind: "film", title: "Toy Story", originalTitle: "Toy Story", titleLocal: null, year: 1995, imdbId: "tt0114709", ageRatingBr: null, ageRatingState: null },
      { id: 4, kind: "film", title: "Cidade de Deus", originalTitle: "City of God", titleLocal: "Cidade de Deus", year: 2002, imdbId: "tt0317248", ageRatingBr: null, ageRatingState: null },
      { id: 5, kind: "film", title: "O Poderoso Chefão", originalTitle: "The Godfather", titleLocal: "O Poderoso Chefão", year: 1972, imdbId: "tt0068646", ageRatingBr: null, ageRatingState: null },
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
  /* Testes da 13ª rodada (portada do Dev Mode para o APK oficial): (1) busca estática, Opção A literal — Adicionar pela
     busca não desmonta a folha nem abre o detalhe, só marca a linha;
     (2) classificação BR ao adicionar — busca silenciosa em segundo
     plano no onSuccess do add (busca e manual), sem carimbar N/C sem
     rede, e passe único ao fim do lote. Uso: node scripts/test-apk-layer-round13.js */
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

  console.log("== 1. busca estática, Opção A: Adicionar não desmonta a folha nem abre o detalhe ==");
  const s1 = await callAction("searchTitles", { query: "rambo", kind: "film", lang: "pt" });
  check("r13 estática: searchTitles devolve a sugestão semeada (sem rede)", !!(s1 && s1.data && Array.isArray(s1.data.suggestions) && s1.data.suggestions.length === 1), s1);
  check("r13 estática: camada guardou a sugestão da busca", global.__lxSearch.staticSuggestions().length === 1, global.__lxSearch.staticSuggestions());
  const sh = mountSearchSheet();
  let coverClicks = 0;
  sh.cover.addEventListener("click", () => { coverClicks++; });
  const before = readDb().items.length;
  sh.add.click();
  check("r13 estática: clique marca a linha como ocupada na hora", sh.add.textContent.indexOf("Adicionando") >= 0 && sh.add.disabled === true, sh.add.textContent);
  await sleep(400);
  check("r13 estática: linha marcada '✓ No catálogo'", sh.add.textContent === " ✓ No catálogo", sh.add.textContent);
  check("r13 estática: botão marcado (atributo próprio) e ATIVO como o nativo", sh.add.getAttribute("data-lx-static-added") === "1" && sh.add.disabled === false, { attr: sh.add.getAttribute("data-lx-static-added"), disabled: sh.add.disabled });
  check("r13 estática: add registrado como ok", !!(global.__lxSearch.staticLast() && global.__lxSearch.staticLast().ok), global.__lxSearch.staticLast());
  check("r13 estática: sem item duplicado no catálogo", readDb().items.length === before, readDb().items.length);
  check("r13 estática: folha continua montada, consulta intacta", global.document.body.contains(sh.sheet) && sh.inp.value === "rambo", sh.inp.value);
  check("r13 estática: nenhum detalhe abriu", !global.document.body.querySelector(".detail-open"), null);
  const inv1 = global.__lxInvalidate && global.__lxInvalidate.last ? global.__lxInvalidate.last() : null;
  check("r13 estática: invalidação do estado foi tentada (o app refaz o getState)", !!inv1 && Date.now() - inv1.at < 5000, inv1);
  check("r13 BR busca: selo 16 no item adicionado pela busca", (function () { const it = findDbItem(1); return it && it.ageRatingBr === 16 && it.ageRatingState === "ok"; })(), findDbItem(1));
  // Tocar na linha marcada abre a prévia, como o botão nativo "No catálogo".
  sh.add.click();
  await sleep(50);
  check("r13 estática: tocar na linha marcada abre a prévia (capa)", coverClicks === 1, coverClicks);
  check("r13 estática: segundo toque não readiciona", readDb().items.length === before && (global.__lxSearch.staticLast() || {}).ok === true, readDb().items.length);

  console.log("== 2. marca da linha: só o nó de texto muda, o ícone continua no lugar ==");
  const fb = mkEl("button", "flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50");
  fb.setAttribute("aria-label", "Adicionar Rambo");
  const fIcon = mkEl("svg", "");
  fb.appendChild(fIcon);
  const fTx = { nodeType: 3, nodeValue: " Adicionar", parentElement: fb };
  fb.childNodes = [fTx];
  global.__lxSearch.markButton(fb, " ✓ No catálogo", true);
  check("r13 marca: só o valor do nó de texto mudou", fTx.nodeValue === " ✓ No catálogo", fTx.nodeValue);
  check("r13 marca: ícone continua filho do botão (não removido)", fb.children.indexOf(fIcon) === 0, fb.children.length);
  check("r13 marca: ícone escondido sem remover o nó", fIcon.style.display === "none", fIcon.style.display);
  check("r13 marca: botão adicionado fica ATIVO (abre a prévia)", fb.disabled === false, fb.disabled);
  check("r13 marca: classe virou a do 'No catálogo' nativo", String(fb.className || "").indexOf("bg-[var(--surface2)]") >= 0, fb.className);
  global.__lxSearch.restoreButton(fb);
  check("r13 restaura: texto volta a 'Adicionar' e ícone reaparece", fTx.nodeValue === " Adicionar" && fIcon.style.display !== "none", { tx: fTx.nodeValue, display: fIcon.style.display });

  console.log("== 3. varredura reaplica a marca se o React redesenhar a linha ==");
  global.__lxSearch.restoreButton(sh.add);
  check("r13 remark: simulação do redesenho devolveu 'Adicionar'", sh.add.textContent === " Adicionar", sh.add.textContent);
  global.__lxSearch.remark();
  check("r13 remark: varredura remarcou '✓ No catálogo'", sh.add.textContent === " ✓ No catálogo" && sh.add.getAttribute("data-lx-static-added") === "1", sh.add.textContent);
  sh.add.setAttribute("aria-label", "Clube da Luta já está no seu catálogo — ver");
  global.__lxSearch.remark();
  check("r13 remark: linha convergida (nativo) sai do mapa da camada", Object.keys(global.__lxSearch.staticAdded()).length === 0, Object.keys(global.__lxSearch.staticAdded()));
  sh.add.setAttribute("aria-label", "Adicionar Clube da Luta");

  console.log("== 4. sem sugestão, cai no caminho antigo (não perde a adição) ==");
  const ghost = addGhostRow(sh.ul);
  const lastBefore = global.__lxSearch.staticLast();
  ghost.add.click();
  await sleep(50);
  check("r13 fallback: botão sem sugestão NÃO é marcado pela estática", ghost.add.textContent === " Adicionar" && !ghost.add.getAttribute("data-lx-static-added"), ghost.add.textContent);
  check("r13 fallback: caminho antigo armou a supressão (quiet ligado)", global.__lxSearch.quiet() === true, global.document.body.className);
  check("r13 fallback: nenhum add estático novo registrado", global.__lxSearch.staticLast() === lastBefore, global.__lxSearch.staticLast());
  global.document.body.classList.remove("lx-search-quiet");
  global.document.body.removeChild(sh.sheet);
  console.log("== 5. classificação BR no add manual: selo aparece em segundo plano ==");
  global.__lxBr.resetWindow();
  const c5a = brCounts();
  const m1 = await callAction("addManual", { kind: "film", title: "Laranja Mecânica", year: 1971, director: null, genres: [] });
  const id10 = m1 && m1.data && m1.data.item ? m1.data.item.id : null;
  check("r13 BR manual: addManual criou o item", !!id10, m1);
  check("r13 BR manual: item nasce sem selo (antes da busca)", (function () { const it = findDbItem(id10); return it && it.ageRatingBr === null && it.ageRatingState === null; })(), findDbItem(id10));
  await sleep(400);
  check("r13 BR manual: selo 18 resolvido em segundo plano", (function () { const it = findDbItem(id10); return it && it.ageRatingBr === 18 && it.ageRatingState === "ok"; })(), findDbItem(id10));
  check("r13 BR manual: marcador de fonte guardado (justwatch)", (function () { const kv = readDb().kv || {}; const e = kv["brsrc:" + id10]; if (!e) return false; try { const p = JSON.parse(e.data); return p.rating === 18 && p.source === "justwatch"; } catch (err) { return false; } })(), null);
  check("r13 BR manual: uma busca silenciosa preenchida", brCounts().filled - c5a.filled === 1, brCounts());
  const inv5 = global.__lxInvalidate && global.__lxInvalidate.last ? global.__lxInvalidate.last() : null;
  check("r13 BR manual: invalidação ao resolver (o detalhe já aberto mostra o selo)", !!inv5 && Date.now() - inv5.at < 5000, inv5);

  console.log("== 6. ressalva: sem rede, NADA é carimbado (nem N/C) ==");
  global.__lxBr.resetWindow();
  const m2 = await callAction("addManual", { kind: "film", title: "Filme Inexistente XYZ", year: 2020, director: null, genres: [] });
  const id11 = m2 && m2.data && m2.data.item ? m2.data.item.id : null;
  check("r13 BR offline: addManual criou o item desconhecido", !!id11, m2);
  await sleep(400);
  check("r13 BR offline: sem resposta, ageRatingBr continua null", (function () { const it = findDbItem(id11); return it && it.ageRatingBr === null; })(), findDbItem(id11));
  check("r13 BR offline: sem resposta, ageRatingState continua null (NÃO 'notfound')", (function () { const it = findDbItem(id11); return it && it.ageRatingState === null; })(), findDbItem(id11));
  check("r13 BR offline: busca silenciosa registrou 'não achado' sem carimbar", (function () { const c = global.__lxBr.counts(); return c.last && c.last.itemId === id11 && c.last.found === false; })(), global.__lxBr.counts().last);

  console.log("== 7. lote (rajada): um só passe ao fim, não N buscas ==");
  global.__lxBr.resetWindow();
  const c7a = brCounts();
  const b1 = await callAction("addFromSearch", { kind: "film", imdbId: "tt2543164", tvmazeId: null, displayTitle: "A Chegada" });
  const b2 = await callAction("addFromSearch", { kind: "film", imdbId: "tt0114709", tvmazeId: null, displayTitle: null });
  const b3 = await callAction("addFromSearch", { kind: "film", imdbId: "tt0317248", tvmazeId: null, displayTitle: "Cidade de Deus" });
  check("r13 lote: 3 adds do lote responderam ok", !!(b1 && b1.data && b1.data.item) && !!(b2 && b2.data && b2.data.item) && !!(b3 && b3.data && b3.data.item), { b1, b2, b3 });
  check("r13 lote: só os 2 primeiros dispararam busca por item (o 3º virou lote)", brCounts().calls - c7a.calls === 2, brCounts());
  check("r13 lote: passe ao fim ficou pendente (não rodou na hora)", global.__lxBr.pendingFill() === true && brCounts().fills - c7a.fills === 0, brCounts());
  await global.__lxBr.flush();
  await sleep(600);
  check("r13 lote: flush rodou o passe uma só vez", brCounts().fills - c7a.fills === 1, brCounts());
  check("r13 lote: A Chegada com selo 10", (function () { const it = findDbItem(2); return it && it.ageRatingBr === 10 && it.ageRatingState === "ok"; })(), findDbItem(2));
  check("r13 lote: Toy Story com selo Livre (0)", (function () { const it = findDbItem(3); return it && it.ageRatingBr === 0 && it.ageRatingState === "ok"; })(), findDbItem(3));
  check("r13 lote: Cidade de Deus com selo 16", (function () { const it = findDbItem(4); return it && it.ageRatingBr === 16 && it.ageRatingState === "ok"; })(), findDbItem(4));
  check("r13 lote: passe cobriu o resto (Poderoso Chefão 14)", (function () { const it = findDbItem(5); return it && it.ageRatingBr === 14 && it.ageRatingState === "ok"; })(), findDbItem(5));
  check("r13 lote: o desconhecido segue sem selo e sem N/C", (function () { const it = findDbItem(id11); return it && it.ageRatingBr === null && it.ageRatingState === null; })(), findDbItem(id11));

  console.log("== 8. lote por bandeira (LX_BULK_ACTIVE): 1 add já vai para o passe ==");
  global.__lxKind.setBulk(true);
  const c8a = brCounts();
  const m3 = await callAction("addManual", { kind: "film", title: "Interestelar", year: 2014, director: null, genres: [] });
  const id12 = m3 && m3.data && m3.data.item ? m3.data.item.id : null;
  check("r13 bulk flag: add com a bandeira não dispara busca por item", !!id12 && brCounts().calls - c8a.calls === 0, brCounts());
  check("r13 bulk flag: passe ao fim ficou pendente", global.__lxBr.pendingFill() === true, null);
  await global.__lxBr.flush();
  await sleep(600);
  check("r13 bulk flag: flush rodou o passe uma vez", brCounts().fills - c8a.fills === 1, brCounts());
  check("r13 bulk flag: Interestelar com selo 12 pelo passe", (function () { const it = findDbItem(id12); return it && it.ageRatingBr === 12 && it.ageRatingState === "ok"; })(), findDbItem(id12));
  global.__lxKind.setBulk(false);

  console.log("== 9. não-regressão: TMDB nativo (camada sem paliativo), quiet da 12ª, musiquinha do reset ==");
  check("r13 regressão: rearma do quiet da 12ª rodada intacto", layerText.indexOf("if (!LX_SUPPRESS_SEEN) lxSearchQuietOn();") >= 0, null);
  check("r13 regressão: camada NÃO injeta cartão TMDB (nativo no App.tsx, build #54)", layerText.indexOf("lx-tmdb-pill") < 0 && global.__lxTmdb === undefined, null);
  check("r13 regressão: camada NÃO esconde o painel do seletor (:has() removido)", layerText.indexOf(":not(.lx-tmdb-open)") < 0, null);
  check("r13 regressão: gancho da intro no reset intacto", layerText.indexOf("__lxIntro") >= 0, null);
  check("r13 regressão: nada tocou na carga (sem intro no menu)", audioPlays.length === 0, audioPlays.length);
  check("r13 BR: ressalva N/C está no código (não carimba sem rede)", layerText.indexOf("NÃO carimba N/C (notfound)") >= 0, null);
  check("r13 BR: fetchBrRating manual segue carimbando notfound (só o manual)", layerText.indexOf('item.ageRatingState = "notfound"; saveDb();') >= 0, null);
  check("r13 BR: busca silenciosa existe", layerText.indexOf("function lxBrQuietFetch(itemId)") >= 0, null);
  check("r13 estática: Opção A literal no código", layerText.indexOf("Opção A literal") >= 0, null);

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 13ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
