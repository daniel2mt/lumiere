// Testes da 8ª rodada do APK (Node, sem navegador):
// carregam www/assets/lumiere-local-apk.js com um DOM mínimo fiel e
// exercem o comportamento de verdade: notificação sempre logo acima
// da barra inferior (nunca no meio), reancorada a cada varredura,
// achada mesmo sem botão de dispensar, e TODAS as notificações
// clicáveis, levando para o que anunciam.
// Uso: node scripts/test-apk-layer-round8.js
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


/* ---------- fetch mock (7ª rodada, regressão) ---------- */
const TARANTINOS = ["Tommy Tarantino", "Sammi Tarantino", "Rosetta Tarantino", "Vince Tarantino", "Quentin Tarantino", "Louis Tarantino", "Vincent Tarantino", "Louis C. Tarantino", "Violette Tarantino-Marie", "Bianca Belle"];
let SPARQL_MODE = "403";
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
function fixedEl(tag, cls, h, top) {
  const el = mkEl(tag, cls);
  el._rect = { x: 0, y: top, left: 0, top: top, width: 390, height: h };
  return el;
}
function mkBanner(text, withDismiss) {
  const b = mkEl("div", "view-enter fixed inset-x-0 top-0 z-40 px-3 pt-safe");
  const inner = mkEl("div", "flex items-center gap-2 rounded-2xl border px-3 py-2.5 shadow-lg");
  const p = mkEl("p", "flex-1 text-sm font-medium", text);
  inner.appendChild(p);
  if (withDismiss) {
    const x = mkEl("button", "shrink-0 rounded-full p-1");
    x.setAttribute("aria-label", "Dispensar aviso");
    inner.appendChild(x);
  }
  b.appendChild(inner);
  return b;
}
function mkBannerOnTap(text) {
  const b = mkEl("div", "view-enter fixed inset-x-0 top-0 z-40 px-3 pt-safe");
  const inner = mkEl("div", "flex items-center gap-2 rounded-2xl border px-3 py-2.5 shadow-lg");
  const btn = mkEl("button", "flex-1 text-left text-sm font-medium", text);
  const x = mkEl("button", "shrink-0 rounded-full p-1");
  x.setAttribute("aria-label", "Dispensar aviso");
  inner.appendChild(btn); inner.appendChild(x);
  b.appendChild(inner);
  return { banner: b, textBtn: btn, dismissBtn: x };
}

(async () => {
  console.log("== notificação: âncora determinística, sem elementFromPoint ==");
  const nav = fixedEl("nav", "fixed inset-x-0 bottom-0 z-30", 64, 780);
  nav.setAttribute("aria-label", "Navegação principal");
  const navFilmes = mkEl("button", "");
  navFilmes.setAttribute("aria-label", "Filmes");
  navFilmes.setAttribute("aria-pressed", "true");
  const navSeries = mkEl("button", "");
  navSeries.setAttribute("aria-label", "Séries");
  const navColecoes = mkEl("button", "");
  navColecoes.setAttribute("aria-label", "Coleções");
  const navAjustes = mkEl("button", "");
  navAjustes.setAttribute("aria-label", "Ajustes");
  nav.appendChild(navFilmes); nav.appendChild(navSeries); nav.appendChild(navColecoes); nav.appendChild(navAjustes);
  global.document.body.appendChild(nav);
  // botão de adicionar no cabeçalho (o que o aviso de importação abre)
  let addSheetOpened = 0;
  const addBtn = mkEl("button", "");
  addBtn.setAttribute("aria-label", "Adicionar filme");
  addBtn.addEventListener("click", () => { addSheetOpened++; });
  global.document.body.appendChild(addBtn);
  // cartões da grade (o que o aviso de favorito/item abre)
  let tileOpened = null;
  const tilesFilm = mkEl("div", "");
  const tileLuta = mkEl("button", "tile-press");
  tileLuta.setAttribute("aria-label", "Clube da Luta, 1999");
  tileLuta.addEventListener("click", () => { tileOpened = "Clube da Luta"; });
  tilesFilm.appendChild(tileLuta);
  const tilesSeries = mkEl("div", "");
  const tileDark = mkEl("button", "tile-press");
  tileDark.setAttribute("aria-label", "Dark, 2017");
  tileDark.addEventListener("click", () => { tileOpened = "Dark"; });
  tilesSeries.appendChild(tileDark);
  global.document.body.appendChild(tilesFilm);
  let navTab = "film";
  navSeries.addEventListener("click", () => { navTab = "series"; if (tilesFilm.parentElement) tilesFilm.parentElement.removeChild(tilesFilm); global.document.body.appendChild(tilesSeries); });
  navFilmes.addEventListener("click", () => { navTab = "film"; if (tilesSeries.parentElement) tilesSeries.parentElement.removeChild(tilesSeries); global.document.body.appendChild(tilesFilm); });
  navColecoes.addEventListener("click", () => { navTab = "collections"; });
  navAjustes.addEventListener("click", () => { navTab = "settings"; });

  check("âncora: no menu, com a nav de 64, a âncora é 64", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());
  // lençol/overlay cobrindo o rodapé (o que a medida antiga pegava):
  // 200 px de altura, fixo embaixo — não pode empurrar o aviso.
  const overlay = fixedEl("div", "fixed inset-x-0 bottom-0", 200, 644);
  global.document.body.appendChild(overlay);
  check("âncora: lençol alto por cima não empurra o aviso (continua 64)", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());
  global.document.body.removeChild(overlay);
  // teclado aberto: a viewport encolhe, a nav continua no fundo novo
  global.innerHeight = 420;
  nav._rect = { x: 0, y: 356, left: 0, top: 356, width: 390, height: 64 };
  check("âncora: com o teclado aberto, a âncora segue a nav (64)", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());
  global.innerHeight = 844;
  nav._rect = { x: 0, y: 780, left: 0, top: 780, width: 390, height: 64 };
  // barra alta demais: trava em 100
  nav._rect = { x: 0, y: 714, left: 0, top: 714, width: 390, height: 130 };
  check("âncora: altura travada em 100 no máximo", global.__lxToast.barHeight() === 100, global.__lxToast.barHeight());
  nav._rect = { x: 0, y: 780, left: 0, top: 780, width: 390, height: 64 };
  // ficha aberta: na original NÃO há barra fixa dentro da ficha — a
  // navegação fica atrás dela; o aviso fica perto do fundo (64).
  const detail = mkEl("div", "detail-open");
  global.document.body.appendChild(detail);
  check("âncora: na ficha, sem barra fixa, ancora na nav (64)", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());
  global.document.body.removeChild(detail);
  // prévia de sugestão aberta: a barra dela (80) é a mais alta e é
  // a que o usuário vê por cima
  const previewBarA = fixedEl("div", "fixed inset-x-0 bottom-0 z-10", 80, 764);
  global.document.body.appendChild(previewBarA);
  check("âncora: com a barra da prévia, ancora nela (80)", global.__lxToast.barHeight() === 80, global.__lxToast.barHeight());
  global.document.body.removeChild(previewBarA);
  // sem barra nenhuma: volta para 64
  global.document.body.removeChild(nav);
  check("âncora: sem barra nenhuma, volta para 64", global.__lxToast.barHeight() === 64, global.__lxToast.barHeight());
  global.document.body.appendChild(nav);

  console.log("== notificação: posição em estilo inline, reancorada sempre ==");
  const busy = mkBanner("Procurando títulos…", false);
  global.document.body.appendChild(busy);
  global.__lxToast.scan();
  check("aviso sem botão de dispensar: o scan acha pela estrutura e move", String(busy.style.bottom || "") === "78px", busy.style.bottom);
  check("aviso sem botão: posição inline, top auto", busy.style.top === "auto", busy.style.top);
  check("aviso sem botão: classe de baixo como rede de segurança", String(busy.className || "").indexOf("lx-toast-bottom") >= 0, busy.className);
  // re-ancoragem: abre a prévia (barra de 80), o MESMO aviso com o
  // MESMO texto tem que subir — na 7ª rodada o guarda congelava a âncora.
  const previewBarB = fixedEl("div", "fixed inset-x-0 bottom-0 z-10", 80, 764);
  global.document.body.appendChild(previewBarB);
  global.__lxToast.scan();
  check("re-ancoragem: mesmo aviso, tela trocada, sobe para 94px", String(busy.style.bottom || "") === "94px", busy.style.bottom);
  global.document.body.removeChild(previewBarB);
  global.__lxToast.scan();
  check("re-ancoragem: prévia fechada, o mesmo aviso desce para 78px", String(busy.style.bottom || "") === "78px", busy.style.bottom);
  global.document.body.removeChild(busy);
  global.__lxToast.scan();

  console.log("== notificação: toque abre o que ela anuncia (aviso do app) ==");
  // aviso com botão onTap do app: o toque no botão roda o onTap e some
  let onTapFired = 0;
  const tap = mkBannerOnTap("3 títulos detectados. Revisar");
  tap.textBtn.addEventListener("click", () => { onTapFired++; });
  global.document.body.appendChild(tap.banner);
  global.__lxToast.scan();
  tap.textBtn.click();
  check("aviso onTap: o toque roda o destino do app (sem loop)", onTapFired === 1, onTapFired);
  check("aviso onTap: o aviso some depois do toque", String(tap.banner.className || "").indexOf("lx-toast-out") >= 0, tap.banner.className);
  global.document.body.removeChild(tap.banner);
  global.__lxToast.scan();
  // aviso de trabalho em andamento (só <p>, sem botão): o toque no
  // corpo abre a tela de adicionar/importar
  const busy2 = mkBanner("Procurando títulos…", false);
  global.document.body.appendChild(busy2);
  global.__lxToast.scan();
  busy2.querySelector("p").click();
  check("aviso buscando: o toque abre a tela de adicionar", addSheetOpened === 1, addSheetOpened);
  check("aviso buscando: o aviso some depois do toque", String(busy2.className || "").indexOf("lx-toast-out") >= 0, busy2.className);
  global.document.body.removeChild(busy2);
  global.__lxToast.scan();
  // aviso de backup: o toque vai para os Ajustes
  const bk = mkBanner("Backup concluído.", false);
  global.document.body.appendChild(bk);
  global.__lxToast.scan();
  bk.querySelector("p").click();
  check("aviso backup: o toque vai para os Ajustes", navTab === "settings", navTab);
  global.document.body.removeChild(bk);
  global.__lxToast.scan();
  // aviso sem destino: o toque ao menos dispensa, nunca fica morto
  const plain = mkBanner("Salvo.", false);
  global.document.body.appendChild(plain);
  global.__lxToast.scan();
  plain.querySelector("p").click();
  check("aviso sem destino: o toque dispensa o aviso", String(plain.className || "").indexOf("lx-toast-out") >= 0, plain.className);
  global.document.body.removeChild(plain);
  global.__lxToast.scan();
  // swipe recente não vira navegação
  const busy3 = mkBanner("Procurando títulos…", false);
  global.document.body.appendChild(busy3);
  global.__lxToast.scan();
  const before = addSheetOpened;
  try { busy3.__lxSwipedAt = Date.now(); } catch (e) {}
  busy3.querySelector("p").click();
  check("swipe recente: o toque depois do swipe não navega", addSheetOpened === before, addSheetOpened);
  global.document.body.removeChild(busy3);
  global.__lxToast.scan();

  console.log("== notificação: aviso da camada (lx-lp-toast) clicável ==");
  global.__lxToast.lpToast("Adicionado aos favoritos.", { item: { title: "Clube da Luta", year: 1999, kind: "film" } });
  let lp = global.document.body.querySelector(".lx-lp-toast");
  check("aviso da camada: nasce embaixo, acima da nav (inline 78px)", lp && String(lp.style.bottom || "") === "78px", lp && lp.style.bottom);
  lp.click();
  check("aviso da camada (item): o toque abre a ficha do título", tileOpened === "Clube da Luta", tileOpened);
  check("aviso da camada (item): o aviso some depois do toque", !global.document.body.querySelector(".lx-lp-toast"), null);
  // item de outra aba: passa pelas abas até achar o cartão
  global.__lxToast.lpToast("Marcado como assistido.", { item: { title: "Dark", year: 2017, kind: "series" } });
  lp = global.document.body.querySelector(".lx-lp-toast");
  lp.click();
  await sleep(900);
  check("aviso da camada (outra aba): o toque abre a ficha na aba certa", tileOpened === "Dark", tileOpened);
  check("aviso da camada (outra aba): o aviso some depois do toque", !global.document.body.querySelector(".lx-lp-toast"), null);
  navFilmes.click();
  // coleção: o toque vai para Coleções
  global.__lxToast.lpToast("Coleção mantida.", { tab: "collections" });
  lp = global.document.body.querySelector(".lx-lp-toast");
  lp.click();
  check("aviso da camada (coleção): o toque vai para Coleções", navTab === "collections", navTab);
  check("aviso da camada (coleção): o aviso some depois do toque", !global.document.body.querySelector(".lx-lp-toast"), null);
  // sem destino: o toque dispensa
  global.__lxToast.lpToast("Copiado para compartilhar.");
  lp = global.document.body.querySelector(".lx-lp-toast");
  const tabBefore = navTab;
  lp.click();
  check("aviso da camada (sem destino): o toque dispensa sem navegar", !global.document.body.querySelector(".lx-lp-toast") && navTab === tabBefore, navTab);
  global.document.body.removeChild(nav);
  global.document.body.removeChild(addBtn);

  console.log("== regressão 7ª rodada: Tarantino com SPARQL 403 ==");
  SPARQL_MODE = "403";
  const cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade 403: Quentin Tarantino vem primeiro", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));

  console.log("== regressão 7ª rodada: coleções com nome longo ==");
  check("coleções: nome do cartão corta com reticências", layerSrc.includes('.lx-coll-card .collection-name{display:block !important;overflow:hidden !important;text-overflow:ellipsis !important;white-space:nowrap !important;max-width:100% !important}'), null);
  check("coleções: botão do cartão pode encolher (min-width:0)", layerSrc.includes('.lx-coll-card .collection-toggle{min-width:0 !important}'), null);
  check("coleções: seção nunca rola para o lado", layerSrc.includes('overflow-x:clip'), null);

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 8ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
