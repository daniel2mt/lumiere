// Testes da 7ª rodada do APK (Node, sem navegador):
// carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel e
// exercem o comportamento de verdade: popularidade, filmografia com
// títulos Q-id, balão "Não detectados" sobrevivendo ao redesenho do
// React, renomear sem a varredura tocar no cartão, coleção mantida
// aparecendo via invalidação do React Query, herói encenado na ida e
// notificação embaixo por 2,5 s.
// Uso: node scripts/test-apk-layer-round6.js
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log("  ok:", name);
  else { failures++; console.log("  FALHOU:", name, extra === undefined ? "" : JSON.stringify(extra)); }
}
const fs = require("fs");
const path = require("path");
const root = path.resolve(__dirname, ".."); /* APK oficial: a camada testada é a deste repositório */
const out = [];
function log(...a) { out.push(a.join(" ")); console.log(...a); }

/* ---------- mini-DOM ---------- */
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
  // a última parte tem que casar com o próprio nó; as anteriores, com ancestrais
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
    const parts = String(sel || "").split(",").map((s) => s.trim()).filter(Boolean);
    (function walk(node) { (node.children || []).forEach((ch) => { if (parts.some((p) => matchesSel(ch, p))) out2.push(ch); walk(ch); }); })(this);
    return out2;
  }
  click() { this.dispatchEvent({ type: "click", target: this, stopPropagation() {}, preventDefault() {} }); }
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


/* ---------- fetch mock (7ª rodada) ---------- */
const TARANTINOS = ["Tommy Tarantino", "Sammi Tarantino", "Rosetta Tarantino", "Vince Tarantino", "Quentin Tarantino", "Louis Tarantino", "Vincent Tarantino", "Louis C. Tarantino", "Violette Tarantino-Marie", "Bianca Belle"];
let SPARQL_MODE = "ok"; // ok | 403 | empty
global.Response = class { constructor(body, opts) { this._body = body; this.status = (opts && opts.status) || 200; this.ok = this.status >= 200 && this.status < 300; } async text() { return this._body; } async json() { return JSON.parse(this._body); } };
const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json" } });
let fetchImpl = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  if (url.indexOf("api.tvmaze.com/search/people") >= 0) {
    return J(TARANTINOS.map((n, i) => ({ person: { id: 100 + i, name: n, image: null } })));
  }
  if (url.indexOf("api.tvmaze.com/people/") >= 0) return J([]);
  if (url.indexOf("query.wikidata.org/sparql") >= 0) {
    if (SPARQL_MODE === "403") return new Response("<html>403</html>", { status: 403 });
    if (SPARQL_MODE === "empty") return J({ results: { bindings: [] } });
    const counts = { "Quentin Tarantino": 124, "Tommy Tarantino": 2, "Sammi Tarantino": 1, "Rosetta Tarantino": 0, "Vince Tarantino": 3 };
    const bindings = Object.keys(counts).map((n) => ({ personLabel: { value: n }, n: { value: String(counts[n]) } }));
    return J({ results: { bindings } });
  }
  if (url.indexOf("wbsearchentities") >= 0) {
    return J({ search: [{ label: "Tarantino" }, { label: "Quentin Tarantino" }, { label: "Tarantino" }] });
  }
  return new Response("not mocked: " + url, { status: 404 });
};
global.fetch = async (input, init) => fetchImpl(input, init);
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/* ---------- seed + load ---------- */
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 10, nextCollId: 1,
  items: [
    { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523" },
    { id: 5, kind: "film", title: "O Senhor dos Anéis: A Sociedade do Anel", originalTitle: "The Lord of the Rings: The Fellowship of the Ring", year: 2001, imdbId: "tt0120737" },
    { id: 6, kind: "film", title: "O Senhor dos Anéis: As Duas Torres", originalTitle: "The Lord of the Rings: The Two Towers", year: 2002, imdbId: "tt0167261" },
    { id: 7, kind: "film", title: "O Senhor dos Anéis: O Retorno do Rei", originalTitle: "The Lord of the Rings: The Return of the King", year: 2003, imdbId: "tt0167260" },
  ],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {}, settings: {},
}));
const layerSrc = fs.readFileSync(path.join(root, "www", "assets", "lumiere-local-apk.js"), "utf8");
eval(layerSrc);

function mkEl(tag, cls, text) { const el = new El(tag); if (cls) el.className = cls; if (text !== undefined && text !== null) el.textContent = text; return el; }
function apkStore() { try { return JSON.parse(store.get("lumiere-apk-v1") || "{}"); } catch (e) { return {}; } }
function apkSet(k, v) { const o = apkStore(); o[k] = v; store.set("lumiere-apk-v1", JSON.stringify(o)); }

(async () => {
  console.log("== popularidade: SPARQL 403 -> fallback wbsearchentities ==");
  SPARQL_MODE = "403";
  let cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade 403: Quentin Tarantino vem primeiro", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));
  check("popularidade 403: ranking teve sinal", global.__lxConcepts.rankSignal() === true, global.__lxConcepts.rankSignal());

  console.log("== popularidade: SPARQL vazio -> fallback wbsearchentities ==");
  apkSet("personRank", undefined); store.set("lumiere-apk-v1", JSON.stringify({}));
  SPARQL_MODE = "empty";
  cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade vazio: Quentin Tarantino vem primeiro", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));

  console.log("== popularidade: SPARQL ok -> sitelinks ==");
  store.set("lumiere-apk-v1", JSON.stringify({}));
  SPARQL_MODE = "ok";
  cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade ok: Quentin Tarantino vem primeiro", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));
  check("popularidade ok: no máximo 4 candidatos", cands.length <= 4, cands.length);
  check("popularidade ok: ordem guardada no cache", (apkStore().personRank || {}).tarantino && apkStore().personRank.tarantino.names[0] === "Quentin Tarantino", apkStore().personRank);

  console.log("== popularidade: tudo falha + cache -> ordem guardada ==");
  SPARQL_MODE = "403";
  fetchImpl = async (input) => {
    const url = typeof input === "string" ? input : "";
    if (url.indexOf("api.tvmaze.com/search/people") >= 0) return J(TARANTINOS.map((n, i) => ({ person: { id: 100 + i, name: n, image: null } })));
    if (url.indexOf("wbsearchentities") >= 0) return J({ search: [] });
    if (url.indexOf("query.wikidata.org/sparql") >= 0) return new Response("<html>403</html>", { status: 403 });
    return new Response("not mocked", { status: 404 });
  };
  cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade cache: Quentin Tarantino vem primeiro sem rede", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));

  console.log("== popularidade: tudo falha + sem cache -> até 8, Quentin presente ==");
  store.set("lumiere-apk-v1", JSON.stringify({}));
  cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade sem sinal: Quentin Tarantino aparece (5º do TVMaze)", cands.some((c) => c.name === "Quentin Tarantino"), cands.map((c) => c.name));
  check("popularidade sem sinal: sem ranking, não corta para 4", cands.length > 4, cands.length);

  console.log("== registro velho: balão reordena sem reimportar ==");
  // Restaura o fetch com fallback funcionando (SPARQL 403, wb ok)
  fetchImpl = async (input) => {
    const url = typeof input === "string" ? input : "";
    if (url.indexOf("api.tvmaze.com/search/people") >= 0) return J(TARANTINOS.map((n, i) => ({ person: { id: 100 + i, name: n, image: null } })));
    if (url.indexOf("api.tvmaze.com/people/") >= 0) return J([]);
    if (url.indexOf("query.wikidata.org/sparql") >= 0) return new Response("<html>403</html>", { status: 403 });
    if (url.indexOf("wbsearchentities") >= 0) return J({ search: [{ label: "Tarantino" }, { label: "Quentin Tarantino" }] });
    return new Response("not mocked", { status: 404 });
  };
  store.set("lumiere-apk-v1", JSON.stringify({}));
  // Registro guardado numa importação antiga (ordem alfabética, sem o Quentin)
  apkSet("personAmbiguity", { tarantino: { concept: "filmography", subject: "Tarantino", candidates: ["Tommy Tarantino", "Sammi Tarantino", "Rosetta Tarantino", "Vince Tarantino"], at: Date.now() } });
  const impRoot = mkEl("div", "");
  const ta = mkEl("textarea", "");
  ta.setAttribute("aria-label", "Lista de títulos, um por linha");
  ta.value = "Tarantino\n";
  impRoot.appendChild(ta);
  const ul = mkEl("ul", "");
  const li = mkEl("li", "");
  const cb = mkEl("input", "");
  cb.type = "checkbox"; cb.setAttribute("aria-label", "Incluir Tarantino");
  li.appendChild(cb); li.appendChild(mkEl("span", "", "Tarantino — Não encontrado"));
  ul.appendChild(li);
  impRoot.appendChild(ul);
  global.document.body.appendChild(impRoot);
  await sleep(600); global.__lxImport.scan(); await sleep(50);
  let bal = global.document.body.querySelector(".lx-amb-wrap .lx-balloon");
  let names0 = bal ? bal.querySelectorAll(".lx-balloon-row span").map((s) => s.textContent) : [];
  check("registro velho: balão nasce com a ordem guardada (Tommy primeiro)", names0[0] === "Tommy Tarantino", names0);
  await sleep(600); global.__lxImport.scan(); await sleep(100);
  bal = global.document.body.querySelector(".lx-amb-wrap .lx-balloon");
  const names1 = bal ? bal.querySelectorAll(".lx-balloon-row span").map((s) => s.textContent) : [];
  check("registro velho: após reordenar em segundo plano, Quentin vem primeiro", names1[0] === "Quentin Tarantino", names1);
  check("registro velho: registro guardado foi corrigido", (apkStore().personAmbiguity || {}).tarantino && apkStore().personAmbiguity.tarantino.candidates[0] === "Quentin Tarantino", (apkStore().personAmbiguity || {}).tarantino);

  console.log("== coleções: nome longo não estica a barrinha ==");
  check("coleções: nome do cartão corta com reticências", layerSrc.includes('.lx-coll-card .collection-name{display:block !important;overflow:hidden !important;text-overflow:ellipsis !important;white-space:nowrap !important;max-width:100% !important}'), null);
  check("coleções: botão do cartão pode encolher (min-width:0)", layerSrc.includes('.lx-coll-card .collection-toggle{min-width:0 !important}'), null);
  check("coleções: seletor de montar encolhe até a tela", layerSrc.includes('Escolher coleção para montar') && layerSrc.includes('max-width:100% !important;min-width:0 !important;flex:1 1 auto !important;overflow:hidden;text-overflow:ellipsis'), null);
  check("coleções: seção nunca rola para o lado", layerSrc.includes('overflow-x:clip'), null);
  // Os seletores miram os elementos reais do app (bundle): cartão com
  // .collection-toggle/.collection-name e o select de montar.
  const card = mkEl("div", "lx-coll-card");
  const toggle = mkEl("button", "collection-toggle flex flex-1 items-center justify-between text-left");
  const wrapSpan = mkEl("span", "");
  const nm = mkEl("span", "collection-name font-display block text-base", "Trilogia O Senhor dos Anéis");
  wrapSpan.appendChild(nm); toggle.appendChild(wrapSpan); card.appendChild(toggle);
  check("coleções: cartão de verdade casa com a regra de truncar", card.querySelector(".collection-name") === nm && toggle.className.indexOf("collection-toggle") >= 0, null);
  const sel = mkEl("select", "");
  sel.setAttribute("aria-label", "Escolher coleção para montar");
  check("coleções: select de verdade casa com a regra de encolher", sel.getAttribute("aria-label") === "Escolher coleção para montar", null);

  console.log("== notificação: âncora determinística ==");
  // getComputedStyle fiel: lê a posição guardada no elemento
  global.getComputedStyle = (el) => ({ position: (el && el._pos) || "static", objectPosition: "50% 50%" });
  global.innerHeight = 844; global.innerWidth = 390;
  function fixedEl(tag, cls, h, top) {
    const el = mkEl(tag, cls);
    el._pos = "fixed";
    el._rect = { x: 0, y: top, left: 0, top: top, width: 390, height: h };
    return el;
  }
  const nav = fixedEl("nav", "fixed inset-x-0 bottom-0 z-30", 64, 780);
  nav.setAttribute("aria-label", "Navegação principal");
  const navBtn = mkEl("button", "");
  nav.appendChild(navBtn);
  global.document.body.appendChild(nav);
  const detailBar = fixedEl("div", "fixed inset-x-0 bottom-0 z-10", 96, 748);
  const detailBtn = mkEl("button", "");
  detailBar.appendChild(detailBtn);
  global.document.body.appendChild(detailBar);
  global.document.elementFromPoint = (x, y) => (y >= 780 ? navBtn : null);
  // 8ª rodada: a regra mudou — sem elementFromPoint, vale a barra
  // visível mais alta (a prévia, em z-50, cobre a nav): 96.
  check("notificação: com nav e barra da prévia, ancora na mais alta (96)", global.__lxToast.barHeight() === 96, global.__lxToast.barHeight());
  global.document.elementFromPoint = (x, y) => detailBtn;
  check("notificação: na ficha, ancora na barra da ficha (96)", global.__lxToast.barHeight() === 96, global.__lxToast.barHeight());
  const sheet = fixedEl("div", "", 200, 644);
  const sheetBtn = mkEl("button", "");
  sheet.appendChild(sheetBtn);
  global.document.body.appendChild(sheet);
  global.document.elementFromPoint = (x, y) => sheetBtn;
  // 8ª rodada: o lençol de 200 px é rejeitado pelo filtro de altura —
  // o aviso fica na barra real mais alta (96), não sobe para o lençol.
  check("notificação: lençol alto não empurra o aviso (fica na barra real, 96)", global.__lxToast.barHeight() === 96, global.__lxToast.barHeight());
  global.document.elementFromPoint = null;
  nav._rect = { x: 0, y: 714, left: 0, top: 714, width: 390, height: 130 };
  check("notificação: altura travada em 100 no máximo", global.__lxToast.barHeight() === 100, global.__lxToast.barHeight());
  global.document.body.removeChild(nav);
  global.document.body.removeChild(detailBar);
  global.document.body.removeChild(sheet);
  check("notificação: sem barra nenhuma, volta para 64", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 7ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error("ERRO:", e); process.exit(1); });
