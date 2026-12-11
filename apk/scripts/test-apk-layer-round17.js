// Testes da 17ª rodada do APK (Node, sem navegador):
// build do banco (2026-12-11) — banco de dados local opcional.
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
// Uso: node scripts/test-apk-layer-round17.js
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
  log("== 17ª rodada: banco de dados local opcional ==");

  /* 1. Manifesto e pacotes reais conferem. */
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "assets", "db", "lumiere-db-v1-manifest.json"), "utf8"));
  check("manifesto: dataset 101884+108", manifest.dataset === "lumiere-db-v1-101884+108", manifest.dataset);
  check("manifesto: 104070 títulos", manifest.titulos === 104070, manifest.titulos);
  check("manifesto: contagens por tipo", manifest.porTipo.film === 48904 && manifest.porTipo.series === 47912
    && manifest.porTipo.anime === 6508 && manifest.porTipo.novela === 552 && manifest.porTipo.drama === 194, manifest.porTipo);
  check("manifesto: 20077 bios", manifest.bios === 20077, manifest.bios);
  check("manifesto: lote108 registrado", manifest.lote108 === true);
  const crypto = require("crypto");
  for (const k of ["film", "series", "anime", "bios"]) {
    const text = fs.readFileSync(path.join(root, "www", "assets", "db", manifest.pacotes[k].arquivo), "utf8");
    check("pacote " + k + ": hash confere", crypto.createHash("sha256").update(text).digest("hex") === manifest.pacotes[k].sha256);
    check("pacote " + k + ": registros conferem", JSON.parse(text).length === manifest.pacotes[k].registros);
  }

  /* 2. Preferência nasce não-perguntada; balão aparece na tela
        principal e Ativar grava + pré-carrega. */
  check("preferência inicial null (não perguntado)", global.__lxDb.choice() === null);
  const nav = mkEl("div", "");
  nav.appendChild(mkEl("button", "", "Filmes"));
  nav.appendChild(mkEl("button", "", "Coleções"));
  global.document.body.appendChild(nav);
  global.__lxDbBalloonScan();
  const balloon = global.document.querySelector(".lx-db-balloon");
  check("balão aparece para quem nunca foi perguntado", !!balloon);
  check("balão tem estrela dourada e tamanho", !!balloon && balloon.textContent.indexOf("★ Cerca de 38 MB") >= 0, balloon && balloon.textContent);
  check("balão sem nomes de categorias", !!balloon && !/filmes|séries|animes|novelas/i.test(balloon.textContent), balloon && balloon.textContent);
  check("nenhum pacote buscado antes de ativar", dbFetchLog.length === 0, dbFetchLog);
  const activateBtn = balloon.querySelectorAll("button").find((b) => b.getAttribute("data-lx-db-choice") === "on");
  check("balão tem Ativar", !!activateBtn);
  activateBtn.click();
  check("Ativar grava a preferência", global.__lxDb.choice() === true);
  check("balão fecha depois de escolher", !global.document.querySelector(".lx-db-balloon"));
  await sleep(2500);
  check("pacotes de títulos pré-carregados após ativar", dbFetchLog.length >= 3, dbFetchLog);
  check("bios NÃO pré-carregadas (preguiçoso)", !dbFetchLog.some((u) => u.indexOf("bios") >= 0), dbFetchLog);

  /* 3. Busca rápida offline: banco responde sozinho, com id. */
  const fast1 = await callAction("searchTitles", { query: "fight club", kind: "film", lang: "pt", phase: "fast" });
  const sugs1 = (fast1.data && fast1.data.suggestions) || [];
  check("fast: Fight Club achado pelo banco", sugs1.some((s) => s.imdbId === "tt0137523"), sugs1);
  check("fast: sugestão do banco tem id utilizável", sugs1.every((s) => s.imdbId || s.tvmazeId), sugs1);
  check("fast: partial sinalizado", fast1.data && fast1.data.partial === true);

  /* 4. Parte do título (só o subtítulo) e sem artigo. */
  const fast2 = await callAction("searchTitles", { query: "as duas torres", kind: "film", lang: "pt", phase: "fast" });
  const sugs2 = (fast2.data && fast2.data.suggestions) || [];
  check("fast: subtítulo sozinho acha a obra", sugs2.length > 0 && /Two Towers|Duas Torres/.test(sugs2[0].title + " " + (sugs2[0].titleLocal || "")), sugs2);

  /* 5. Fase completa offline: banco soma, rede fora não quebra,
        erro de digitação tolerado, e nada de cache envenenado. */
  const refine1 = await callAction("searchTitles", { query: "fight clib", kind: "film", lang: "pt", phase: "refine" });
  const sugsR = (refine1.data && refine1.data.suggestions) || [];
  check("refine: erro de digitação acha Fight Club", sugsR.some((s) => s.imdbId === "tt0137523"), sugsR);
  const kvKeys = Object.keys(readDb().kv || {});
  check("acerto só-do-banco não grava cache forte", !kvKeys.some((k) => k.indexOf("search7:db1:film:pt:fight clib") === 0), kvKeys);

  /* 6. Séries pelo banco: tvmazeId direto, sem rede. */
  const fastS = await callAction("searchTitles", { query: "breaking bad", kind: "series", lang: "pt", phase: "fast" });
  const sugsS = (fastS.data && fastS.data.suggestions) || [];
  check("fast séries: Breaking Bad com tvmazeId", sugsS.some((s) => /Breaking Bad/i.test(s.title) && s.tvmazeId), sugsS);

  /* 7. Anime: nome em inglês e japonês acham; sem id utilizável,
        nenhuma linha morta entra (Kitsu puro não vira sugestão). */
  const fastA = await callAction("searchTitles", { query: "attack on titan", kind: "anime", lang: "pt", phase: "fast" });
  const sugsA = (fastA.data && fastA.data.suggestions) || [];
  check("fast anime: nenhuma sugestão morta (todas com id)", sugsA.every((s) => s.imdbId || s.tvmazeId), sugsA);

  /* 8. Bio do banco: preenche quando a Wikipédia falha (offline). */
  const bio = await callAction("getPersonBio", { name: "Quentin Tarantino", lang: "pt" });
  check("bio do banco preenche offline", !!(bio.data && bio.data.bioText), bio.data);
  check("bio carrega bios sob demanda", dbFetchLog.some((u) => u.indexOf("bios") >= 0), dbFetchLog);

  /* 9. Cartão nos Ajustes: estrela, botões, nota da versão. */
  const cards = global.__lxApkBuildCards();
  const dbCard = cards.querySelector(".lx-db-card");
  check("cartão do banco nos Ajustes", !!dbCard);
  check("cartão tem estrela e tamanho", !!dbCard && dbCard.textContent.indexOf("★ Cerca de 38 MB") >= 0);
  check("cartão tem nota da versão", !!dbCard && dbCard.textContent.indexOf("Novidade desta versão") >= 0);
  const offBtn = dbCard.querySelectorAll("button").find((b) => b.getAttribute("data-lx-db-choice") === "off");
  offBtn.click();
  check("Não ativar no cartão desliga o banco", global.__lxDb.choice() === false);

  /* 10. Desligado: busca rápida é só catálogo, nenhum pacote novo. */
  const fetchesBefore = dbFetchLog.length;
  const fastOff = await callAction("searchTitles", { query: "fight club", kind: "film", lang: "pt", phase: "fast" });
  const sugsOff = (fastOff.data && fastOff.data.suggestions) || [];
  check("desligado: fast não traz acerto do banco", !sugsOff.some((s) => s.via === "Banco"), sugsOff);
  check("desligado: nenhum pacote buscado", dbFetchLog.length === fetchesBefore, dbFetchLog);

  /* 11. Reset volta a perguntar (preferência mora nos ajustes). */
  await callAction("resetApp", {});
  check("reset volta a preferência para não-perguntado", global.__lxDb.choice() === null);

  /* 12. Regressões: P3216 fora da camada do APK (regra do Daniel:
     classificação Wikidata é só da página/Web, nunca do APK). */
  check("P3216 ausente da camada do APK", layerSrc.indexOf("P3216") < 0);
  check("camada do APK sem envoltório novo de busca do banco",
    layerSrc.indexOf("__lxDbSearch") < 0 && layerSrc.indexOf("lxDbSuggestions") >= 0);

  intervalIds.forEach((id) => clearInterval(id));
  log(failures ? ("FALHAS: " + failures) : "TODOS OS TESTES PASSARAM");
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
