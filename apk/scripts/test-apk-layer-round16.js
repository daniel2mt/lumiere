// Testes da 16ª rodada do APK (Node, sem navegador):
// carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel e
// exercem o comportamento de verdade:
//
//  1. Reset NÃO mostra Ajustes — Opção A adaptada à camada (A'): no
//     envoltório do reset, o botão "Filmes" é clicado de forma
//     síncrona ANTES da escrita do cache zerado (que redesenha o app
//     para o boas-vindas e desmonta a barra): o setTab("film") do app
//     já commita e o menu nasce em Filmes, sem vigia, sem véu, sem
//     deslizamento do indicador dourado.
//  2. Redes B+C: sem barra no reset, o MutationObserver armado no
//     reset clica Filmes na montagem da barra (microtarefa, antes do
//     próximo paint); o véu cobre menu+barra só enquanto Ajustes
//     estiver marcada e cai na hora quando o clique confirma, com
//     fallback de 1,5 s; o boas-vindas nunca é coberto; a aba do
//     usuário nunca é roubada; sem reset, nada é clicado.
//  3. Não-regressão da 15ª (só a parte do APK): sem P3216 na camada,
//     TMDB nativo sem paliativo da camada, musiquinha do reset e
//     cache zerado intactos.
//
// O MutationObserver do harness ENTREGA de verdade (ao contrário do
// calço mudo das rodadas anteriores): fireMutations() dispara os
// callbacks registrados, como o navegador faria numa microtarefa
// depois da mutação — é o que prova o "antes do primeiro quadro".
//
// Uso: node scripts/test-apk-layer-round16.js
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
/* 16ª rodada: o observador ENTREGA — fireMutations() dispara os
   callbacks registrados, como o navegador numa microtarefa após a
   mutação (antes do próximo paint). disconnect() tira o observador
   da lista, como o desarme da camada faz. */
const moObservers = [];
global.MutationObserver = class {
  constructor(cb) { this._cb = cb; moObservers.push(this); }
  observe() {}
  disconnect() { const i = moObservers.indexOf(this); if (i >= 0) moObservers.splice(i, 1); }
};
function fireMutations() { moObservers.slice().forEach((o) => { try { o._cb([], o); } catch (e) {} }); }
global.Image = class { constructor() { this.complete = true; this.naturalWidth = 100; } set src(v) { this._src = v; } get src() { return this._src; } decode() { return Promise.resolve(); } };
const intervalIds = [];
const origSetInterval = global.setInterval;
global.setInterval = (fn, ms, ...a) => { const id = origSetInterval(fn, ms, ...a); intervalIds.push(id); return id; };
/* 15ª rodada: a camada só-da-Web ouve window online/focus — o harness
   não tem window.addEventListener; este calço mínimo entrega os
   eventos como o navegador. */
const winListeners = {};
global.addEventListener = function (t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); };
global.removeEventListener = function (t, fn) { const a = winListeners[t] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); };
global.dispatchEvent = function (ev) { (winListeners[ev.type] || []).slice().forEach((fn) => fn.call(global, ev)); return true; };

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
  /* 15ª rodada: Wikidata P3216 (só a página) — busca e entidades. */
  if (url.indexOf("wikidata.org/w/api.php") >= 0) {
    const WD_SEARCH = {
      "central do brasil": [{ id: "Q1054036", label: "Central do Brasil", description: "1998 film by Walter Salles" }],
      "central station": [{ id: "Q1054036", label: "Central Station", description: "1998 film by Walter Salles" }],
      "clube da luta": [{ id: "Q24871", label: "Fight Club", description: "1999 film by David Fincher" }],
      "fight club": [{ id: "Q24871", label: "Fight Club", description: "1999 film by David Fincher" }],
      "a viagem de chihiro": [{ id: "Q230384", label: "A Viagem de Chihiro", description: "2001 animated film" }],
      "spirited away": [{ id: "Q230384", label: "Spirited Away", description: "2001 animated film" }],
      "titulo errado": [{ id: "Q999992", label: "Título Errado", description: "2005 film" }],
      "quarto de jack": [{ id: "Q999993", label: "Quarto de Jack", description: "2015 film by Lenny Abrahamson" }],
      "room": [{ id: "Q999993", label: "Room", description: "2015 film by Lenny Abrahamson" }],
      "falha de rede": [{ id: "Q404", label: "Falha de Rede", description: "2020 film" }],
    };
    function wdEnt(p3216, year, p31, labels) {
      return { labels: labels, claims: {
        P3216: [{ mainsnak: { datavalue: { value: { id: p3216 } } } }],
        P577: [{ mainsnak: { datavalue: { value: { time: "+" + year + "-01-01T00:00:00Z" } } } }],
        P31: [{ mainsnak: { datavalue: { value: { id: p31 } } } }] } };
    }
    const WD_ENTITIES = {
      Q1054036: wdEnt("Q26678733", 1998, "Q11424", { pt: { value: "Central do Brasil" }, en: { value: "Central Station" } }),
      Q24871: wdEnt("Q26678736", 1999, "Q11424", { pt: { value: "Clube da Luta" }, en: { value: "Fight Club" } }),
      Q230384: wdEnt("Q26678731", 2001, "Q202866", { pt: { value: "A Viagem de Chihiro" }, en: { value: "Spirited Away" } }),
      Q999992: wdEnt("Q26678734", 2005, "Q11424", { pt: { value: "Título Errado" } }),
      Q999993: wdEnt("Q26678734", 2015, "Q11424", { pt: { value: "Quarto de Jack" }, en: { value: "Room" } }),
    };
    const u = new URL(url);
    if (u.searchParams.get("action") === "wbsearchentities") {
      const hits = WD_SEARCH[jwNorm(u.searchParams.get("search") || "")] || [];
      return new Response(JSON.stringify({ search: hits }), { status: 200 });
    }
    if (u.searchParams.get("action") === "wbgetentities") {
      const ids = (u.searchParams.get("ids") || "").split("|").filter(Boolean);
      if (ids.indexOf("Q404") >= 0) return new Response("not mocked", { status: 404 });
      const entities = {};
      ids.forEach((id) => { if (WD_ENTITIES[id]) entities[id] = WD_ENTITIES[id]; });
      return new Response(JSON.stringify({ entities }), { status: 200 });
    }
    return new Response("not mocked", { status: 404 });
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
    v: 1, nextItemId: 17, nextCollId: 1,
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
      /* 15ª rodada: sem imdbId (o JustWatch não acha por título e não
         há chave do TMDB) — só o Wikidata P3216 resolve. O 14 tem o
         ano diferente do candidato (1999 vs 2005) e o 16 falha a rede. */
      { id: 12, kind: "film", title: "Central do Brasil", originalTitle: "Central Station", titleLocal: "Central do Brasil", year: 1998, imdbId: null, ageRatingBr: null, ageRatingState: null },
      { id: 13, kind: "film", title: "A Viagem de Chihiro", originalTitle: "Spirited Away", titleLocal: "A Viagem de Chihiro", year: 2001, imdbId: null, ageRatingBr: null, ageRatingState: null },
      { id: 14, kind: "film", title: "Título Errado", originalTitle: null, titleLocal: "Título Errado", year: 1999, imdbId: null, ageRatingBr: null, ageRatingState: null },
      { id: 16, kind: "film", title: "Falha de Rede", originalTitle: null, titleLocal: "Falha de Rede", year: 2020, imdbId: null, ageRatingBr: null, ageRatingState: null },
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
  function installFakeClient() {
    const fakeClient = { calls: [], setCalls: [], data: {},
      setQueryData: function (key, val) { fakeClient.setCalls.push({ key: key, val: val }); fakeClient.data[JSON.stringify(key)] = val; return val; },
      getQueryData: function (key) { return fakeClient.data[JSON.stringify(key)]; },
      invalidateQueries: function (args) { fakeClient.calls.push(args); return Promise.resolve(); },
      queryCache: {}, refetchQueries: function () { return Promise.resolve(); } };
    const providerFiber = { memoizedProps: { client: fakeClient }, child: null, sibling: null, return: null };
    const rootFiber = { memoizedProps: {}, child: providerFiber, sibling: null, return: null };
    providerFiber.return = rootFiber;
    const rootEl = mkEl("div", "");
    rootEl.setAttribute("data-generated-space-root", "");
    rootEl["__reactContainer$test"] = rootFiber;
    global.document.body.appendChild(rootEl);
    return { fakeClient, rootEl };
  }
  /* Testes da 16ª rodada do APK (portada do Dev Mode): (1) A' no reset
     — o clique em Filmes é síncrono, antes do cache zerado redesenhar
     o app para o boas-vindas; (2) redes B+C — observador pré-paint +
     véu com fallback de 1,5 s quando não há barra no reset; o
     boas-vindas nunca é coberto e a aba do usuário nunca é roubada;
     (3) regressão da 15ª rodada, só a parte do APK (§§1 e 8: sem
     P3216 na camada, TMDB nativo sem paliativo, musiquinha intacta).
     Uso: node scripts/test-apk-layer-round16.js */
  const layerText = layerSrc;

  console.log("== 1. sem P3216 na camada do APK (regra do Daniel) ==");
  check("r15 sep: camada do APK sem P3216 (regra do Daniel)", layerText.indexOf("P3216") < 0, null);

  console.log("== 7. reset: A' no reset + redes B+C (pré-paint e véu) ==");
  const { fakeClient, rootEl } = installFakeClient();
  function mountNav2(pressedLabel, orderArr, labels, deadLabels) {
    const nav = mkEl("nav", "fixed bottom-0");
    (labels || ["Filmes", "Séries", "Ajustes"]).forEach(function (label) {
      const b = mkEl("button", "nav-btn", label);
      b.setAttribute("aria-label", label);
      b.setAttribute("aria-pressed", label === pressedLabel ? "true" : "false");
      b.addEventListener("click", function () {
        orderArr.push(label);
        if (deadLabels && deadLabels.indexOf(label) >= 0) return; /* clique sem efeito: aria-pressed não vira */
        nav.querySelectorAll("button.nav-btn").forEach(function (x) { try { x.setAttribute("aria-pressed", x === b ? "true" : "false"); } catch (e) {} });
      });
      nav.appendChild(b);
    });
    global.document.body.appendChild(nav);
    return nav;
  }
  function navPressed(nav, label) {
    var found = false;
    nav.querySelectorAll("button.nav-btn").forEach(function (x) { try { if (x.getAttribute("aria-label") === label && x.getAttribute("aria-pressed") === "true") found = true; } catch (e) {} });
    return found;
  }
  function veilPresent() {
    var found = false;
    (global.document.body.children || []).forEach(function (c) { if (c && c.id === "lx-reset-veil") found = true; });
    return found;
  }
  /* A' — a barra de Ajustes está montada no reset: o clique em
     Filmes cai DENTRO do reset, antes de qualquer onboarding, e o
     menu já nasce em Filmes. */
  const orderA = [];
  const navA = mountNav2("Ajustes", orderA);
  const playsBefore = audioPlays.length;
  const rResetA = await callAction("resetApp", {});
  check("r16 A: reset ok", rResetA.data && rResetA.data.ok === true, rResetA.data);
  check("r16 A: banco zerado (interests [])", JSON.stringify(readDb().settings.interests) === "[]", readDb().settings.interests);
  check("r16 A: estado zerado escrito no cache na hora", fakeClient.setCalls.some((c) => Array.isArray(c.key) && c.key[0] === "lumiere-state" && Array.isArray(c.val.settings.interests) && c.val.settings.interests.length === 0), fakeClient.setCalls);
  check("r16 A: Filmes clicado DENTRO do reset (antes do onboarding)", orderA.length === 1 && orderA[0] === "Filmes", orderA);
  check("r16 A: barra já marca Filmes (sem quadro de Ajustes depois)", navPressed(navA, "Filmes") === true && navPressed(navA, "Ajustes") === false, null);
  check("r16 A: diag registra o clique no reset", global.__lxResetNav.last().clicked === "Filmes" && global.__lxResetNav.last().when === "reset", global.__lxResetNav.last());
  check("r16 A: A' não mostra véu nenhum", veilPresent() === false, null);
  check("r16 A: bandeira segue armada (redes B+C de reserva)", global.__lxResetNav.pending() === true, null);
  check("r16 A: musiquinha do reset intacta (intro toca)", audioPlays.length > playsBefore && audioPlays.some((a) => String(a.src || "").indexOf("intro-projetor.mp3") >= 0), audioPlays.map((a) => a.src));
  /* Com o destino já marcado, concluir o onboarding não clica nada
     de novo: o primeiro quadro do menu já é Filmes. */
  await callAction("updateSettings", { interests: ["film", "series"] });
  fireMutations();
  await sleep(500);
  check("r16 A: após o onboarding, nenhum clique a mais", orderA.length === 1, orderA);
  check("r16 A: vigia desarma (já estava no destino)", global.__lxResetNav.pending() === false, null);
  check("r16 A: sem véu após o onboarding", veilPresent() === false, null);
  global.document.body.removeChild(navA);
  /* B — sem barra no reset (o caso da 15ª): o observador clica na
     montagem da barra, antes do primeiro quadro; com vista aberta,
     o véu cobre o dreno e cai quando o clique confirma. */
  await callAction("resetApp", {});
  check("r16 B: segundo reset rearma a bandeira", global.__lxResetNav.pending() === true, null);
  check("r16 B: sem barra, nada clicado e nenhum véu (boas-vindas intacto)", veilPresent() === false, null);
  fireMutations();
  check("r16 B: sem barra, o observador não clica nada", global.__lxResetNav.last().clicked === null || global.__lxResetNav.last().when === "reset", global.__lxResetNav.last());
  const orderB = [];
  const viewBack = mkEl("button", "rounded-full", "← Voltar");
  viewBack.setAttribute("aria-label", "Voltar");
  viewBack._rect.width = 120; viewBack._rect.height = 40;
  viewBack.addEventListener("click", function () {
    orderB.push("Voltar");
    try { if (viewBack.parentElement) viewBack.parentElement.removeChild(viewBack); } catch (e) {}
  });
  global.document.body.appendChild(viewBack);
  const navB = mountNav2("Ajustes", orderB);
  await callAction("updateSettings", { interests: ["film", "series"] });
  fireMutations(); /* 1ª entrega: a barra montou — o véu cobre o dreno */
  check("r16 B: na montagem, a vista aberta fecha antes (Voltar clicado)", orderB.indexOf("Voltar") >= 0, orderB);
  check("r16 B: com a vista aberta, Filmes ainda não foi clicado", orderB.indexOf("Filmes") < 0, orderB);
  check("r16 B: o véu está de pé enquanto o dreno roda", veilPresent() === true, null);
  check("r16 B: ainda pendente enquanto o dreno roda", global.__lxResetNav.pending() === true, null);
  fireMutations(); /* 2ª entrega: a vista fechou — o clique cai pré-paint */
  check("r16 B: destino é Filmes (botão clicado)", orderB.indexOf("Filmes") >= 0, orderB);
  check("r16 B: Voltar antes de Filmes", orderB.indexOf("Voltar") < orderB.indexOf("Filmes"), orderB);
  check("r16 B: o véu caiu na hora que o clique confirmou", veilPresent() === false, null);
  check("r16 B: diag registra o clique pré-paint", global.__lxResetNav.last().clicked === "Filmes" && global.__lxResetNav.last().when === "pre-paint", global.__lxResetNav.last());
  check("r16 B: vigia desarma depois de clicar", global.__lxResetNav.pending() === false, null);
  await sleep(500);
  check("r16 B: a vigia de intervalo não clica de novo", orderB.filter((x) => x === "Filmes").length === 1, orderB);
  global.document.body.removeChild(navB);
  /* C — o clique sem efeito: o véu fica até o fallback de 1,5 s e
     o app nunca fica preso atrás dele. */
  await callAction("resetApp", {});
  const orderC = [];
  const navC = mountNav2("Ajustes", orderC, ["Filmes", "Séries", "Ajustes"], ["Filmes"]);
  await callAction("updateSettings", { interests: ["film", "series"] });
  fireMutations();
  check("r16 C: o clique foi tentado", orderC.indexOf("Filmes") >= 0, orderC);
  check("r16 C: sem confirmação, Filmes não fica marcado", navPressed(navC, "Filmes") === false, null);
  check("r16 C: sem confirmação, o véu fica de pé", veilPresent() === true, null);
  check("r16 C: sem confirmação, segue pendente (a vigia tenta de novo)", global.__lxResetNav.pending() === true, null);
  await sleep(1700);
  check("r16 C: fallback de 1,5 s tira o véu sozinho", veilPresent() === false, null);
  check("r16 C: véu registra o fallback", global.__lxResetNav.veil().shown === false && String(global.__lxResetNav.veil().reason || "").indexOf("fallback") >= 0, global.__lxResetNav.veil());
  global.__lxResetNav.disarm("manual");
  global.document.body.removeChild(navC);
  /* D — o usuário já trocou de aba à mão: nada é clicado e o véu
     (mostrado no mesmo instante) desce junto com o desarme. */
  await callAction("resetApp", {});
  const orderD = [];
  const navD = mountNav2("Séries", orderD);
  await callAction("updateSettings", { interests: ["film", "series"] });
  fireMutations();
  check("r16 D: usuário em Séries não é roubado (Filmes não clicado)", orderD.indexOf("Filmes") < 0, orderD);
  check("r16 D: vigia desarma sem clicar", global.__lxResetNav.pending() === false, null);
  check("r16 D: o véu desce junto com o desarme", veilPresent() === false, null);
  check("r16 D: motivo registra a escolha do usuário", String((global.__lxResetNav.last() || {}).reason || "").indexOf("usuário") >= 0, global.__lxResetNav.last());
  global.document.body.removeChild(navD);
  /* E — sem Filmes na barra (filmes desmarcado antes do reset): o
     destino cai na primeira aba visível que não seja Ajustes. */
  const orderE = [];
  const navE = mountNav2("Ajustes", orderE, ["Séries", "Ajustes"]);
  await callAction("resetApp", {});
  check("r16 E: sem Filmes, o reset clica a primeira aba (Séries)", orderE.length === 1 && orderE[0] === "Séries", orderE);
  check("r16 E: diag registra Séries no reset", global.__lxResetNav.last().clicked === "Séries" && global.__lxResetNav.last().when === "reset", global.__lxResetNav.last());
  global.document.body.removeChild(navE);
  /* Sem reset, updateSettings não clica em aba nenhuma nem mostra véu. */
  global.__lxResetNav.disarm("manual");
  const orderF = [];
  const navF = mountNav2("Ajustes", orderF);
  await callAction("updateSettings", { interests: ["film", "series", "anime"] });
  fireMutations();
  await sleep(900);
  check("r16 F: sem reset, updateSettings não clica em aba nenhuma", orderF.length === 0, orderF);
  check("r16 F: sem reset, nenhum véu aparece", veilPresent() === false, null);
  global.document.body.removeChild(navF);

  console.log("== 8. não-regressão: TMDB nativo (camada sem paliativo), musiquinha, sem P3216 no APK ==");
  check("r15 regressão: camada NÃO injeta cartão TMDB (nativo no App.tsx, build #54)", layerText.indexOf("lx-tmdb-pill") < 0 && global.__lxTmdb === undefined, null);
  check("r15 regressão: camada NÃO esconde o painel do seletor (:has() removido)", layerText.indexOf(":not(.lx-tmdb-open)") < 0, null);
  check("r15 regressão: __lxBr existe (passe silencioso da 13ª)", !!global.__lxBr, null);
  check("r15 regressão: gancho da intro no reset intacto", layerText.indexOf("__lxIntro") >= 0, null);
  check("r15 regressão: busca estática da 13ª intacta", layerText.indexOf("Opção A literal") >= 0, null);
  check("r15 regressão: selo BR em segundo plano da 13ª intacto", layerText.indexOf("function lxBrQuietFetch(itemId)") >= 0, null);
  check("r15 regressão: NENHUMA classificação Wikidata P3216 na camada do APK (regra do Daniel)", layerText.indexOf("P3216") < 0, null);

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 16ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
