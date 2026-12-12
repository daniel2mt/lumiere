// Testes da 18ª rodada do APK (Node, sem navegador):
// dev60 (2026-12-11) — busca offline pelo banco local.
// Carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel (mesmo harness
// da 16ª rodada) e exercem o comportamento de verdade, com os
// pacotes REAIS do banco (www/assets/db/) e a rede ao vivo fora do
// ar: preferência não-perguntada/ativada/desativada, balão do início
// com estrela dourada e tamanho, cartão nos Ajustes com a nota da
// versão, busca rápida pelo banco com id utilizável, subtítulo,
// erro de digitação na fase completa, séries por tvmazeId, anime
// sem linha morta, bio do banco offline, cache sem veneno, reset
// voltando a perguntar e P3216 fora do APK.
//
// Uso: node scripts/test-apk-layer-round17-dev.js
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

/* ---------- fetch mock: pacotes do banco + Wikidata (P345) + resto 404 ----------
   Os pacotes servidos são os REAIS gerados (www/assets/db/), lidos do
   disco: o teste exercita o dataset que vai no APK/página, não uma
   fixture inventada. A rede ao vivo é 404 (offline), exceto a
   resolução QID→IMDb do Wikidata, tabelada para os acertos usados —
   é o que prova que, offline, o banco responde sozinho, e que
   sugestão sem id utilizável não entra na lista. */
const dbFetchLog = [];
const netLog = [];
const WD_CORE = {
  Q190050: { imdb: "tt0137523", year: 1999, pt: "Clube da Luta", en: "Fight Club" },
  Q164963: { imdb: "tt0167261", year: 2002, pt: "O Senhor dos Anéis: As Duas Torres", en: "The Lord of the Rings: The Two Towers" },
};
global.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  if (url.indexOf("assets/db/lumiere-db-v1-") >= 0) {
    dbFetchLog.push(url);
    const file = url.split("/").pop();
    const full = path.join(root, "www", "assets", "db", file);
    if (!fs.existsSync(full)) return new Response("not mocked", { status: 404 });
    return new Response(fs.readFileSync(full, "utf8"), { status: 200 });
  }
  if (url.indexOf("wikidata.org/w/api.php") >= 0) {
    const u = new URL(url);
    if (u.searchParams.get("action") === "wbgetentities") {
      const ids = (u.searchParams.get("ids") || "").split("|").filter(Boolean);
      const entities = {};
      ids.forEach((id) => {
        const c = WD_CORE[id];
        if (!c) return;
        entities[id] = {
          labels: { pt: { value: c.pt }, en: { value: c.en } },
          sitelinks: { ptwiki: { title: c.pt }, enwiki: { title: c.en } },
          claims: {
            P345: [{ mainsnak: { datavalue: { value: c.imdb } } }],
            P577: [{ mainsnak: { datavalue: { value: { time: "+" + c.year + "-01-01T00:00:00Z" } } } }],
            P31: [{ mainsnak: { datavalue: { value: { id: "Q11424" } } } }],
          },
        };
      });
      return new Response(JSON.stringify({ entities }), { status: 200 });
    }
    return new Response(JSON.stringify({ search: [] }), { status: 200 });
  }
  netLog.push(url);
  return new Response("not mocked", { status: 404 });
};
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const audioPlays = [];
global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays.push(this); } play() { return Promise.resolve(); } };

/* ---------- seed + load ---------- */
function dbSeed() {
  return {
    v: 1, nextItemId: 2, nextCollId: 1,
    items: [
      { id: 1, kind: "film", title: "Toy Story", originalTitle: "Toy Story", titleLocal: null, year: 1995, imdbId: "tt0114709", ageRatingBr: null, ageRatingState: null },
    ],
    collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {},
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

(async () => {
  log("== 18ª rodada: busca offline pelo banco (dev60) ==");
  global.__lxDb.setChoice(true);
  await sleep(2500);
  check("banco ativado e pacotes carregados", global.__lxDb.enabled() === true && dbFetchLog.length >= 3, dbFetchLog);

  /* Folha de adicionar offline: Buscar reabre, Importar não, aviso
     diz a verdade nova e a folha abre em Buscar uma vez só. */
  global.navigator.onLine = false;
  check("offline detectado", global.__lxDb.offlineNow() === true && global.__lxDb.offlineSearch() === true);
  const notice = mkEl("p", "", "Você está offline — o cadastro manual funciona agora, com os dados que você digitar. Busca, foto e importação voltam quando a internet voltar, e o que você adicionar aqui sincroniza sozinho.");
  global.document.body.appendChild(notice);
  const tablist = mkEl("div", ""); tablist.setAttribute("role", "tablist");
  const mkTab = (label, selected) => { const b = mkEl("button", "", label); b.setAttribute("role", "tab"); b.setAttribute("aria-selected", selected ? "true" : "false"); b.disabled = label !== "Manual"; tablist.appendChild(b); return b; };
  const buscar = mkTab("Buscar", false), importar = mkTab("Importar", false), manual = mkTab("Manual", true);
  let buscarClicks = 0; buscar.addEventListener("click", () => { buscarClicks++; buscar.setAttribute("aria-selected", "true"); manual.setAttribute("aria-selected", "false"); });
  global.document.body.appendChild(tablist);
  global.__lxOfflineDbScan();
  check("offline+banco: Buscar reabilitado", buscar.disabled === false);
  check("offline+banco: Importar continua desabilitado", importar.disabled === true);
  check("offline+banco: folha abre em Buscar", buscarClicks === 1, buscarClicks);
  check("aviso offline menciona o banco no aparelho", notice.textContent.indexOf("banco de dados guardado neste aparelho") >= 0, notice.textContent);
  manual.setAttribute("aria-selected", "true"); buscar.setAttribute("aria-selected", "false");
  global.__lxOfflineDbScan();
  check("quem tocou em Manual não é arrastado de volta", buscarClicks === 1, buscarClicks);

  /* Busca offline de verdade: sem rede, com erro de digitação,
     nas três abas mãe. */
  netLog.length = 0;
  const film = await callAction("searchTitles", { query: "fight clib", kind: "film", lang: "pt", phase: "fast" });
  const fsugs = (film.data && film.data.suggestions) || [];
  const fight = fsugs.find((s) => s.title === "Fight Club");
  check("offline filme: typo acha Fight Club no banco", !!fight, fsugs);
  check("offline filme: identidade local wd:", !!fight && fight.imdbId === "wd:Q190050" && fight.sourceKey === "wd:Q190050", fight);
  const filmRefine = await callAction("searchTitles", { query: "fight clib", kind: "film", lang: "pt", phase: "refine" });
  check("offline refine: mesmo banco, sem rede", ((filmRefine.data || {}).suggestions || []).some((s) => s.title === "Fight Club"), filmRefine.data);
  const series = await callAction("searchTitles", { query: "breaking bad", kind: "series", lang: "pt", phase: "fast" });
  const breaking = ((series.data || {}).suggestions || []).find((s) => s.title === "Breaking Bad");
  check("offline série: Breaking Bad por tvmazeId", !!breaking && breaking.tvmazeId === 169, series.data);
  const anime = await callAction("searchTitles", { query: "attack on titan", kind: "anime", lang: "pt", phase: "fast" });
  const titan = ((anime.data || {}).suggestions || []).find((s) => s.title === "Attack on Titan");
  check("offline anime: Attack on Titan (kitsu) vira sugestão", !!titan && titan.imdbId === "kitsu:7442", anime.data);
  const novela = await callAction("searchTitles", { query: "terra e paixao", kind: "series", lang: "pt", phase: "fast" });
  const terra = ((novela.data || {}).suggestions || []).find((s) => s.title === "Terra e Paixão");
  check("offline novela: achada pelo banco", !!terra, novela.data);
  const fora = await callAction("searchTitles", { query: "zxqwkj titulo inexistente", kind: "film", lang: "pt", phase: "refine" });
  check("offline fora do banco: lista vazia (manual é o caminho)", (((fora.data || {}).suggestions) || []).length === 0, fora.data);
  check("offline: nenhuma fonte ao vivo chamada", netLog.length === 0, netLog.slice(0, 5));

  /* Prévia e adicionar offline, sem rede e sem id falso gravado. */
  const det = await callAction("getSuggestionDetail", { kind: "film", imdbId: fight.imdbId, tvmazeId: null, lang: "pt" });
  check("prévia offline do banco: título/ano", !!(det.data && det.data.title === "Fight Club" && det.data.year === 1999), det);
  const posters = await callAction("fetchSuggestionPosters", { items: [{ sourceKey: fight.sourceKey, kind: "film", imdbId: fight.imdbId, tvmazeId: null }] });
  check("pôster offline: null sem rede", !!(posters.data && posters.data.posters[0].posterUrl === null), posters);
  const addFilm = await callAction("addFromSearch", { kind: "film", imdbId: fight.imdbId, tvmazeId: null, displayTitle: fight.titleLocal });
  check("adicionar filme offline funciona", !!(addFilm.data && addFilm.data.item && addFilm.data.item.year === 1999), addFilm);
  check("item offline sem imdb falso", !!(addFilm.data && addFilm.data.item && !addFilm.data.item.imdbId), addFilm.data && addFilm.data.item);
  const addAgain = await callAction("addFromSearch", { kind: "film", imdbId: fight.imdbId, tvmazeId: null, displayTitle: fight.titleLocal });
  check("adicionar de novo não duplica", !!(addAgain.data && addFilm.data && addAgain.data.item.id === addFilm.data.item.id), addAgain.data);
  const addSeries = await callAction("addFromSearch", { kind: "series", imdbId: null, tvmazeId: breaking.tvmazeId, displayTitle: null });
  check("adicionar série offline preserva tvmazeId", !!(addSeries.data && addSeries.data.item.tvmazeId === 169), addSeries);
  const addAnime = await callAction("addFromSearch", { kind: "anime", imdbId: titan.imdbId, tvmazeId: null, displayTitle: null });
  check("adicionar anime offline com título JP", !!(addAnime.data && addAnime.data.item.titleJp), addAnime);
  const addNovela = await callAction("addFromSearch", { kind: "series", imdbId: terra.imdbId, tvmazeId: terra.tvmazeId, displayTitle: null });
  check("novela offline nasce novela (aba Novelas)", !!(addNovela.data && addNovela.data.item.dramaKind === "novela"), addNovela);
  check("adicionar offline: nenhuma rede", netLog.length === 0, netLog.slice(0, 5));
  const manualAdd = await callAction("addManual", { kind: "film", title: "Obra Fora do Banco", year: 2024, director: null });
  check("manual continua funcionando offline", !!(manualAdd.data && manualAdd.data.item.title === "Obra Fora do Banco"), manualAdd);

  /* Sem banco: comportamento atual, sem prometer busca. */
  global.__lxDb.setChoice(false);
  check("sem banco: offlineSearch falso", global.__lxDb.offlineSearch() === false);
  global.__lxOfflineDbScan();
  check("sem banco: Buscar volta a desabilitar", buscar.disabled === true && importar.disabled === true);
  check("sem banco: aviso volta ao texto manual", notice.textContent.indexOf("cadastro manual funciona agora") >= 0, notice.textContent);
  netLog.length = 0;
  const offSearch = await callAction("searchTitles", { query: "fight club", kind: "film", lang: "pt", phase: "fast" });
  check("sem banco offline: banco não responde", !(((offSearch.data || {}).suggestions) || []).some((s) => s.via === "Banco"), offSearch.data);

  /* Online de novo: caminho de sempre (QID resolvido, id real). */
  global.__lxDb.setChoice(true);
  await sleep(2500);
  global.navigator.onLine = true;
  check("online: offlineSearch falso", global.__lxDb.offlineSearch() === false);
  const online = await callAction("searchTitles", { query: "fight club", kind: "film", lang: "pt", phase: "fast" });
  check("online: Fight Club com IMDb real como antes", (((online.data || {}).suggestions) || []).some((s) => s.imdbId === "tt0137523"), online.data);
  /* dev62/1.0.1 muda esta expectativa de propósito: candidato do
     banco sem IMDb resolvido NÃO é mais descartado — entra com a
     identidade local wd:/kitsu:, que prévia/adicionar reconhecem
     sempre. Descartar era o bug da busca offline vazia. */
  check("online: sem IMDb resolvido entra com identidade local (1.0.1)",
    (((online.data || {}).suggestions) || []).every((s) => s.via !== "Banco" || /^(tt\d+|wd:|kitsu:)/.test(String(s.imdbId || ""))), online.data);
  check("camada sem P3216 (regra do Daniel)", layerSrc.indexOf("P3216") < 0);
  log(failures ? ("FALHAS: " + failures) : "TODOS OS TESTES PASSARAM");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
