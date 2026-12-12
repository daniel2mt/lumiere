// Testes da 6ª rodada do APK (Node, sem navegador):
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

/* ---------- fetch stub ---------- */
const TARANTINOS = ["Tommy Tarantino", "Sammi Tarantino", "Rosetta Tarantino", "Vince Tarantino", "Quentin Tarantino", "Louis Tarantino", "Vincent Tarantino", "Louis C. Tarantino", "Violette Tarantino-Marie", "Bianca Belle"];
const OMDB = {
  tt0105236: { Title: "Reservoir Dogs", Year: "1992" }, tt0110912: { Title: "Pulp Fiction", Year: "1994" },
  tt0361748: { Title: "Inglourious Basterds", Year: "2009" }, tt0266697: { Title: "Kill Bill: Vol. 1", Year: "2003" },
  tt0119396: { Title: "Jackie Brown", Year: "1997" }, tt1853728: { Title: "Django Unchained", Year: "2012" },
  tt1028528: { Title: "Death Proof", Year: "2007" }, tt0113101: { Title: "Four Rooms", Year: "1995" },
  tt0137523: { Title: "Fight Club", Year: "1999" }, tt0120737: { Title: "The Fellowship of the Ring", Year: "2001" },
  tt0167261: { Title: "The Two Towers", Year: "2002" }, tt0167260: { Title: "The Return of the King", Year: "2003" },
  tt0111161: { Title: "The Shawshank Redemption", Year: "1994" },
};
global.Response = class { constructor(body, opts) { this._body = body; this.status = (opts && opts.status) || 200; this.ok = this.status >= 200 && this.status < 300; } async text() { return this._body; } async json() { return JSON.parse(this._body); } };
global.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  const J = (o, st) => new Response(JSON.stringify(o), { status: st || 200, headers: { "Content-Type": "application/json" } });
  if (url.indexOf("api.tvmaze.com/search/people") >= 0) {
    return J(TARANTINOS.map((n, i) => ({ person: { id: 100 + i, name: n, image: null } })));
  }
  if (url.indexOf("api.tvmaze.com/people/") >= 0) return J([]);
  if (url.indexOf("query.wikidata.org/sparql") >= 0) {
    const q = decodeURIComponent(url.split("query=")[1] || "");
    if (q.indexOf("COUNT(?sl)") >= 0) {
      const counts = { "Quentin Tarantino": 124, "Tommy Tarantino": 2, "Sammi Tarantino": 1, "Rosetta Tarantino": 0, "Vince Tarantino": 3 };
      const bindings = Object.keys(counts).map((n) => ({ personLabel: { value: n }, n: { value: String(counts[n]) } }));
      return J({ results: { bindings } });
    }
    if (q.indexOf("wdt:P57") >= 0) {
      const rows = [
        ["Q72962", "tt0105236", "1992"], ["Q104123", "tt0110912", "1994"], ["Q153723", "tt0361748", "2009"],
        ["Q165325", "tt0266697", "2003"], ["Kill Bill", null, null], ["Jackie Brown", "tt0119396", "1997"],
        ["Django Unchained", "tt1853728", "2012"], ["Death Proof", "tt1028528", "2007"], ["Four Rooms", "tt0113101", "1995"],
      ];
      return J({ results: { bindings: rows.map((r) => ({ workLabel: { value: r[0] }, ...(r[1] ? { imdb: { value: r[1] } } : {}), ...(r[2] ? { year: { value: r[2] } } : {}) })) } });
    }
    return J({ results: { bindings: [] } });
  }
  if (url.indexOf("omdbapi.com") >= 0) {
    const m = /[?&]i=(tt\d+)/.exec(url);
    if (m && OMDB[m[1]]) {
      const o = OMDB[m[1]];
      return J({ Title: o.Title, Year: o.Year, imdbID: m[1], Type: "movie", Poster: "https://example.com/" + m[1] + ".jpg", Ratings: [{ Source: "Internet Movie Database", Value: "8.3/10" }], Director: "Quentin Tarantino", Actors: "Fulano de Tal, Beltrana de Tal", Genre: "Crime, Drama", Plot: "x", Runtime: "99 min", Country: "USA", Response: "True" });
    }
    return J({ Search: [], Response: "False", Error: "Movie not found!" });
  }
  return new Response("not mocked: " + url, { status: 404 });
};
function callAction(name, args) {
  return global.fetch("./actions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: name, args: args || {} }) }).then((r) => r.json());
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/* ---------- seed + load ---------- */
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 10, nextCollId: 1,
  items: [
    { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523" },
    { id: 2, kind: "film", title: "Pulp Fiction", originalTitle: "Pulp Fiction", year: 1994, imdbId: "tt0110912", director: "Quentin Tarantino" },
    { id: 3, kind: "film", title: "Cães de Aluguel", originalTitle: "Reservoir Dogs", year: 1992, imdbId: "tt0105236", director: "Quentin Tarantino" },
    { id: 4, kind: "film", title: "Kill Bill: Vol. 1", originalTitle: "Kill Bill: Vol. 1", year: 2003, imdbId: "tt0266697", director: "Quentin Tarantino" },
    { id: 5, kind: "film", title: "O Senhor dos Anéis: A Sociedade do Anel", originalTitle: "The Lord of the Rings: The Fellowship of the Ring", year: 2001, imdbId: "tt0120737" },
    { id: 6, kind: "film", title: "O Senhor dos Anéis: As Duas Torres", originalTitle: "The Lord of the Rings: The Two Towers", year: 2002, imdbId: "tt0167261" },
    { id: 7, kind: "film", title: "O Senhor dos Anéis: O Retorno do Rei", originalTitle: "The Lord of the Rings: The Return of the King", year: 2003, imdbId: "tt0167260" },
  ],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {}, settings: {},
}));
const layerSrc = fs.readFileSync(path.join(root, "www", "assets", "lumiere-local-apk.js"), "utf8");
eval(layerSrc);

function mkEl(tag, cls, text) { const el = new El(tag); if (cls) el.className = cls; if (text !== undefined && text !== null) el.textContent = text; return el; }

(async () => {
  console.log("== popularidade (Tarantino) ==");
  const cands = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade: Quentin Tarantino está entre os candidatos", cands.some((c) => c.name === "Quentin Tarantino"), cands.map((c) => c.name));
  check("popularidade: Quentin Tarantino vem primeiro", cands.length > 0 && cands[0].name === "Quentin Tarantino", cands.map((c) => c.name));
  check("popularidade: no máximo 4 candidatos", cands.length <= 4, cands.length);

  console.log("== filmografia: títulos Q-id resolvidos ==");
  const pw = await callAction("getPersonWorks", { name: "Quentin Tarantino", role: "any", lang: "pt" });
  const pwTitles = (pw.data && pw.data.works || []).map((w) => w.title);
  check("filmografia: Cães de Aluguel (Q72962) resolvido via OMDb", pwTitles.indexOf("Reservoir Dogs") >= 0, pwTitles);
  check("filmografia: Pulp Fiction (Q104123) resolvido via OMDb", pwTitles.indexOf("Pulp Fiction") >= 0, pwTitles);
  check("filmografia: Bastardos Inglórios (Q153723) resolvido via OMDb", pwTitles.indexOf("Inglourious Basterds") >= 0, pwTitles);
  check("filmografia: Kill Bill: Vol. 1 (Q165325) resolvido via OMDb", pwTitles.indexOf("Kill Bill: Vol. 1") >= 0, pwTitles);
  check("filmografia: nenhum título Q-id sobrevive", pwTitles.every((t) => !/^Q\d+$/.test(t)), pwTitles);

  console.log("== filmografia: adicionar só os escolhidos ==");
  const st3pre = await callAction("getState", {});
  const before3 = st3pre.data.items.length;
  const chosenWorks = (pw.data.works || []).filter((w) => w.title === "Django Unchained" || w.title === "Death Proof");
  const nAdd = await global.__lxConcepts.addFilmography("Quentin Tarantino", chosenWorks);
  const st3 = await callAction("getState", {});
  const titles3 = st3.data.items.map((i) => i.title);
  check("filmografia: só os 2 escolhidos entram", nAdd === 2 && titles3.indexOf("Django Unchained") >= 0 && titles3.indexOf("Death Proof") >= 0 && st3.data.items.length === before3 + 2, { nAdd: nAdd, total: st3.data.items.length });
  check("filmografia: os não escolhidos não entram", titles3.indexOf("Jackie Brown") < 0 && titles3.indexOf("Four Rooms") < 0, titles3);

  console.log("== não detectados ==");
  const impRoot = mkEl("div", "");
  const ta = mkEl("textarea", "");
  ta.setAttribute("aria-label", "Lista de títulos, um por linha");
  ta.value = "Filme Que Não Existe (2020)\nOutro Que Não Existe (2021)\n";
  impRoot.appendChild(ta);
  const ul = mkEl("ul", "");
  ["Filme Que Não Existe (2020)", "Outro Que Não Existe (2021)"].forEach((raw) => {
    const li = mkEl("li", "");
    const cb = mkEl("input", "");
    cb.type = "checkbox"; cb.setAttribute("aria-label", "Incluir " + raw);
    li.appendChild(cb); li.appendChild(mkEl("span", "", raw + " — Não encontrado"));
    ul.appendChild(li);
  });
  impRoot.appendChild(ul);
  global.document.body.appendChild(impRoot);
  await sleep(600); // throttle de 500 ms do scan de importação
  global.__lxImport.scan();
  await sleep(50);
  let ndBtn = global.document.body.querySelector(".lx-nd-btn");
  check("não detectados: botão aparece com pendências", !!ndBtn && ndBtn.textContent === "Não detectados (2)", ndBtn && ndBtn.textContent);
  if (ndBtn) {
    ndBtn.click();
    let bal = global.document.body.querySelector(".lx-nd-balloon");
    check("não detectados: balão abre ao clicar no botão", !!bal && bal.style.display === "", bal && bal.style.display);
    const rows = bal ? bal.querySelectorAll(".lx-balloon-row") : [];
    check("não detectados: 2 linhas no balão", rows.length === 2, rows.length);
    // O React redesenha a tela de importar e descarta o embrulho
    // (nó estranho dentro da subárvore dele): a varredura recria e
    // o balão tem que voltar ABERTO, com os mesmos botões.
    const wrapEl = global.document.body.querySelector(".lx-nd-wrap");
    if (wrapEl && wrapEl.parentElement) wrapEl.parentElement.removeChild(wrapEl);
    await sleep(600); global.__lxImport.scan(); await sleep(50);
    bal = global.document.body.querySelector(".lx-nd-balloon");
    check("não detectados: após redesenho do React, o balão volta aberto", !!bal && bal.style.display === "", bal && bal.style.display);
    const rowsAfter = bal ? bal.querySelectorAll(".lx-balloon-row") : [];
    check("não detectados: após redesenho, as linhas voltam", rowsAfter.length === 2, rowsAfter.length);
    if (rowsAfter.length) {
      const cb0 = rowsAfter[0].querySelector('input[type="checkbox"]');
      check("não detectados: checkbox da linha existe", !!cb0);
      const rowBefore = rowsAfter[0];
      if (cb0) { cb0.checked = true; cb0.dispatchEvent({ type: "change", target: cb0, stopPropagation() {}, preventDefault() {} }); await sleep(600); global.__lxImport.scan(); await sleep(50); }
      const stAfterCheck = global.__lxImport.ndState();
      check("não detectados: marcar achado grava o estado", stAfterCheck.items.length === 2 && stAfterCheck.items[0].found === true, stAfterCheck);
      const balAfterCheck = global.document.body.querySelector(".lx-nd-balloon");
      const rowsAfterCheck = balAfterCheck ? balAfterCheck.querySelectorAll(".lx-balloon-row") : [];
      check("não detectados: marcar achado não reconstrói as linhas (mesmo elemento)", rowsAfterCheck.length === 2 && rowsAfterCheck[0] === rowBefore, null);
      check("não detectados: checkbox continua marcado após novo scan", rowsAfterCheck.length === 2 && (rowsAfterCheck[0].querySelector('input[type="checkbox"]') || {}).checked === true, null);
      const x0 = rowsAfterCheck[0].querySelector(".lx-x");
      check("não detectados: botão × da linha existe", !!x0);
      if (x0) { x0.click(); await sleep(600); global.__lxImport.scan(); await sleep(50); }
      check("não detectados: × apaga o item", global.__lxImport.ndState().items.length === 1, global.__lxImport.ndState());
      const bal2 = global.document.body.querySelector(".lx-nd-balloon");
      const achei = bal2 ? (bal2.querySelectorAll("button") || []).find((b) => b.textContent === "Achei todos") : null;
      if (achei) { achei.click(); await sleep(600); global.__lxImport.scan(); await sleep(50); }
      check("não detectados: 'Achei todos' marca o restante", global.__lxImport.ndState().items.length === 1 && global.__lxImport.ndState().items[0].found === true, global.__lxImport.ndState());
      const bal3 = global.document.body.querySelector(".lx-nd-balloon");
      const apagar = bal3 ? (bal3.querySelectorAll("button") || []).find((b) => b.textContent === "Apagar todos") : null;
      if (apagar) { apagar.click(); await sleep(600); global.__lxImport.scan(); await sleep(50); }
      check("não detectados: 'Apagar todos' limpa tudo", global.__lxImport.ndState().items.length === 0, global.__lxImport.ndState());
    }
  }

  console.log("== coleções: renomear sem a varredura tocar no cartão ==");
  const section = mkEl("section", "");
  section.setAttribute("aria-label", "Coleções");
  const h2f = mkEl("h2", "font-display mb-2 text-lg text-[var(--text)]", "Filmografias");
  section.appendChild(h2f);
  const listF = mkEl("div", "mb-5 space-y-2");
  const cardA = mkEl("div", "overflow-hidden rounded-2xl bg-[var(--surface)]");
  const headA = mkEl("div", "flex items-center gap-2 p-3");
  const togA = mkEl("button", "collection-toggle flex flex-1 items-center justify-between text-left");
  togA.setAttribute("aria-expanded", "false");
  const spanA = mkEl("span", "");
  spanA.appendChild(mkEl("span", "collection-name font-display block text-base text-[var(--text)]", "Quentin Tarantino"));
  spanA.appendChild(mkEl("span", "text-xs text-[var(--dim)]", "3 títulos · criada automaticamente"));
  togA.appendChild(spanA);
  headA.appendChild(togA);
  cardA.appendChild(headA);
  listF.appendChild(cardA);
  section.appendChild(listF);
  const h2m = mkEl("h2", "font-display mb-2 text-lg text-[var(--text)]", "Minhas coleções");
  section.appendChild(h2m);
  const listM = mkEl("div", "mb-3 space-y-2");
  const cardS = mkEl("div", "overflow-hidden rounded-2xl bg-[var(--surface)]");
  const headS = mkEl("div", "flex items-center gap-2 p-3");
  const togS = mkEl("button", "collection-toggle flex flex-1 items-center justify-between text-left");
  togS.setAttribute("aria-expanded", "false");
  const spanS = mkEl("span", "");
  spanS.appendChild(mkEl("span", "collection-name font-display block text-base text-[var(--text)]", "Trilogia O Senhor dos Anéis"));
  spanS.appendChild(mkEl("span", "text-xs text-[var(--dim)]", "3 títulos em Filmes"));
  togS.appendChild(spanS);
  headS.appendChild(togS);
  const pencil = mkEl("button", "shrink-0 rounded-full p-2 text-[var(--dim)]");
  pencil.setAttribute("aria-label", "Renomear coleção Trilogia O Senhor dos Anéis");
  headS.appendChild(pencil);
  cardS.appendChild(headS);
  listM.appendChild(cardS);
  section.appendChild(listM);
  const formCreate = mkEl("form", "flex gap-2");
  section.appendChild(formCreate);
  global.document.body.appendChild(section);
  global.__lxColl.scan();
  await sleep(20);
  check("coleções: cartão automático ganha os botões ✓/✕ (14ª rodada: sem ✎)", !!cardA.querySelector(".lx-autocoll-ctrl"), null);
  check("coleções: cartão ganha a classe da camada", cardA.className.indexOf("lx-coll-card") >= 0, cardA.className);
  const renameForm = mkEl("form", "flex flex-1 flex-wrap items-center gap-2");
  const renameInput = mkEl("input", "min-w-0 flex-1 rounded-lg bg-[var(--surface2)] px-2.5 py-1.5 text-sm text-[var(--text)] outline-none");
  renameInput.setAttribute("aria-label", "Novo nome da coleção Trilogia O Senhor dos Anéis");
  renameInput.value = "Trilogia O Senhor dos Anéis";
  renameForm.appendChild(renameInput);
  renameForm.appendChild(mkEl("button", "", "Salvar"));
  renameForm.appendChild(mkEl("button", "", "Cancelar"));
  headS.removeChild(togS); headS.removeChild(pencil);
  headS.appendChild(renameForm);
  renameInput.focus();
  check("coleções: input de renomear no DOM e focado", global.document.body.contains(renameInput) && global.document.activeElement === renameInput, null);
  const reactClassS = "overflow-hidden rounded-2xl bg-[var(--surface)]";
  for (let k = 0; k < 3; k++) {
    renameInput.value += "X";
    renameInput.dispatchEvent({ type: "input", target: renameInput, stopPropagation() {}, preventDefault() {} });
    cardS.className = reactClassS; // React reescreve o className sem as classes da camada
    global.__lxColl.scan();
  }
  check("coleções: formulário de renomear sobrevive às teclas", global.document.body.contains(renameForm), null);
  check("coleções: input mantém o foco e o valor digitado", global.document.activeElement === renameInput && renameInput.value === "Trilogia O Senhor dos AnéisXXX", renameInput.value);
  check("coleções: com o formulário aberto, a varredura tira a classe da camada do cartão", cardS.className.indexOf("lx-coll-card") < 0, cardS.className);
  // Fecha o formulário (como o React faria ao salvar) para a F6 rodar a varredura normal.
  headS.removeChild(renameForm);
  headS.appendChild(togS); headS.appendChild(pencil);
  global.__lxColl.scan();
  await sleep(20);

  console.log("== coleções: manter (✓) e editar (✎) com invalidação ==");
  // Árvore de fibras falsa com um QueryClient: o provedor do app passa
  // o cliente como prop `client`, e a camada o acha pelo formato.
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
  const ctrlA = cardA.querySelector(".lx-autocoll-ctrl");
  check("coleções: controle do cartão automático existe", !!ctrlA, null);
  if (ctrlA) {
    check("coleções: pendente tem só OK + X (14ª rodada: sem ✎ — editar é o lápis do cartão guardado)",
      ctrlA.children.length === 2, ctrlA.children.length);
    const callsBefore = fakeClient.calls.length;
    ctrlA.children[0].click(); // ✓ — 14ª rodada: aceitar de verdade
    const st6 = await callAction("getState", {});
    check("coleções: ✓ cria a coleção guardada (filmografia)", st6.data.collections.some((c) => c.name === "Quentin Tarantino" && c.kind === "filmography"), st6.data.collections.map((c) => c.name));
    check("coleções: ✓ marca materializada (guarda contra duplicata)", !!global.__lxColl.autoState().materialized["filmografia:quentin tarantino"], global.__lxColl.autoState().materialized);
    check("coleções: ✓ não grava mais 'approved' (flag sem efeito, apagada)", global.__lxColl.autoState().approved === undefined, global.__lxColl.autoState());
    check("coleções: ✓ esconde o cartão na hora (otimista)", cardA.style.display === "none", cardA.style.display);
    check("coleções: ✓ invalida a consulta ['lumiere-state'] do React Query", fakeClient.calls.length > callsBefore && fakeClient.calls.some((a) => a && Array.isArray(a.queryKey) && a.queryKey[0] === "lumiere-state"), fakeClient.calls);
    check("coleções: invalidador achou o QueryClient", global.__lxInvalidate.last().found === true, global.__lxInvalidate.last());
    global.__lxColl.scan();
    check("coleções: cartão aceito continua escondido depois da varredura", cardA.style.display === "none", cardA.style.display);
    const created6 = st6.data.collections.find((c) => c.name === "Quentin Tarantino");
    if (created6) await callAction("deleteCollection", { id: created6.id });
  }

  console.log("== herói: encenação da ida (sem flick preto) ==");
  const tile = mkEl("button", "tile-press");
  const tileImg = mkEl("img", "");
  tileImg.setAttribute("alt", "Capa de Clube da Luta");
  tileImg.src = "https://example.com/tt0137523.jpg";
  tileImg._rect = { x: 20, y: 100, left: 20, top: 100, width: 100, height: 150 };
  tile.appendChild(tileImg);
  global.document.body.appendChild(tile);
  global.__lxHero.capture({ target: tileImg });
  const stagedEl = global.document.body.querySelector(".lx-hero-clone");
  check("herói: no toque, o clone já nasce encenado no DOM", !!stagedEl, null);
  check("herói: no toque, o corpo é armado (detalhe monta opaco)", global.__lxHero.armed() === true, null);
  check("herói: no toque, o pôster da grade se esconde (sem imagem dupla)", tileImg.style.visibility === "hidden", tileImg.style.visibility);
  global.document.body.removeChild(tile);
  const detail = mkEl("div", "detail-open");
  detail.setAttribute("aria-label", "Clube da Luta, 1999");
  const wrap = mkEl("div", "detail-poster-in");
  const dImg = mkEl("img", "");
  dImg.src = "https://example.com/tt0137523.jpg";
  dImg._rect = { x: 95, y: 80, left: 95, top: 80, width: 200, height: 300 };
  wrap.appendChild(dImg);
  detail.appendChild(wrap);
  global.document.body.appendChild(detail);
  check("herói: detalhe montado antes do scan ainda não tem .lx-hero", detail.classList.contains("lx-hero") === false, null);
  global.__lxHero.scan();
  check("herói: após o scan, o detalhe ganha .lx-hero", detail.classList.contains("lx-hero") === true, null);
  check("herói: o voo reutiliza o clone encenado (não cria outro)", global.document.body.querySelector(".lx-hero-clone") === stagedEl, null);
  check("herói: após o voo começar, o corpo é desarmado", global.__lxHero.armed() === false, null);
  await sleep(600);
  check("herói: após a aterragem, o detalhe tem .lx-hero-landed", detail.classList.contains("lx-hero-landed") === true, null);
  check("herói: após a aterragem, o pôster da grade volta a ficar visível", tileImg.style.visibility === "", tileImg.style.visibility);
  check("herói: após a aterragem, o clone sai do DOM", global.document.body.querySelector(".lx-hero-clone") === null, null);

  console.log("== notificação: embaixo, 2,5 s, sem atrapalhar ==");
  check("notificação: duração 2,5 s", global.__lxToast.durationMs === 2500, global.__lxToast.durationMs);
  check("notificação: CSS do aviso da camada ancora embaixo", layerSrc.includes(".lx-lp-toast{position:fixed;left:50%;top:auto;bottom:78px"), null);
  check("notificação: CSS do aviso do app ancora embaixo", layerSrc.includes(".lx-toast-bottom{top:auto !important;bottom:calc(var(--lx-toast-bottom,78px)"), null);
  check("notificação: entrada vem de baixo e a saída desce", layerSrc.includes("lxToastIn{from{opacity:0;transform:translateY(24px)") && layerSrc.includes("lx-toast-out{opacity:0 !important;transform:translateY(14px)"), null);
  // O aviso da camada nasce embaixo com a âncora inline (8ª rodada:
  // a variável --lx-toast-bottom foi trocada por estilo inline, porque
  // com a variável inválida o bottom caía para auto).
  global.__lxToast.scan();
  const lpToastEl = global.document.body.querySelector(".lx-lp-toast");
  check("notificação: aviso da camada nasce com a âncora embaixo", !!lpToastEl && lpToastEl.style.bottom === "78px", lpToastEl && lpToastEl.style.bottom);
  // O aviso do app ganha a classe de baixo ao ser adotado pela varredura.
  const appBanner = mkEl("div", "view-enter fixed inset-x-0 top-0 z-40 px-3 pt-safe");
  appBanner.textContent = "Filme adicionado ao catálogo";
  const appX = mkEl("button", "");
  appX.setAttribute("aria-label", "Dispensar aviso");
  appBanner.appendChild(appX);
  global.document.body.appendChild(appBanner);
  global.__lxToast.scan();
  check("notificação: aviso do app ganha a classe de baixo", appBanner.className.indexOf("lx-toast-bottom") >= 0, appBanner.className);
  check("notificação: aviso do app ganha a âncora inline embaixo", appBanner.style.bottom === "78px", appBanner.style.bottom);

  intervalIds.forEach((id) => clearInterval(id));
  if (failures) { console.log("\n" + failures + " TESTE(S) FALHARAM"); process.exit(1); }
  console.log("\nTODOS OS TESTES PASSARAM");
  process.exit(0);
})().catch((e) => { console.error("ERRO:", e && e.stack || e); intervalIds.forEach((id) => clearInterval(id)); process.exit(1); });
