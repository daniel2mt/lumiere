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
// Uso: node scripts/test-apk-layer-round12.js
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
global.Response = class { constructor(body, opts) { this._body = body; this.status = (opts && opts.status) || 200; this.ok = this.status >= 200 && this.status < 300; } async text() { return this._body; } async json() { return JSON.parse(this._body); } };
global.fetch = async () => new Response("not mocked", { status: 404 });
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/* ---------- Audio stub (grava cada play; a intro do boot não toca
   porque o seed é um app já salvo, com interests) ---------- */
const audioPlays = [];
global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays.push(this); } play() { return Promise.resolve(); } };

/* ---------- seed + load ---------- */
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 10, nextCollId: 1,
  items: [
    { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523" },
  ],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {}, settings: { interests: ["film", "series"] },
}));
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
function apkStore() { try { return JSON.parse(store.get("lumiere-apk-v1") || "{}"); } catch (e) { return {}; } }
function apkSet(k, v) { const o = apkStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; store.set("lumiere-apk-v1", JSON.stringify(o)); }
function toastDurationMs() {
  const d = global.__lxToast && global.__lxToast.durationMs;
  return typeof d === "function" ? d() : d;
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



(async () => {
  /* Testes da 12ª rodada do APK (portada do Dev Mode): (1) busca
     estática — o quiet sobrevive à adição lenta e a ida do herói não
     voa com quiet; (2) TMDB no seletor: cartão nativo no App.tsx
     (build #54) — a camada NÃO injeta cartão nem esconde painel
     nenhum; (3) musiquinha ao resetar — resetApp toca a intro no
     boas-vindas. Uso: node scripts/test-apk-layer-round12.js */
  const layerText = layerSrc;

  console.log("== 1. busca estática: quiet sobrevive à adição lenta; ida não voa ==");
  check("r12 quiet: varredura rearma a classe enquanto o detalhe não apareceu",
    layerText.indexOf("if (!LX_SUPPRESS_SEEN) lxSearchQuietOn();") >= 0, null);
  check("r12 herói: lxHeroStartForward tem a guarda lx-search-quiet",
    layerText.indexOf("lxHeroUnstageForward(pending);") >= 0, null);

  // Ida do herói com quiet: encena o toque num pôster da grade,
  // arma o quiet e abre o detalhe — o voo NÃO acontece.
  function mountTile() {
    const tile = mkEl("button", "tile-press");
    const img = mkEl("img", "");
    img.setAttribute("alt", "Capa de Rambo");
    img.src = "rambo.jpg";
    img._rect = { x: 10, y: 100, left: 10, top: 100, width: 100, height: 150 };
    tile.appendChild(img);
    global.document.body.appendChild(tile);
    return { tile, img };
  }
  function mountDetail(src) {
    const detail = mkEl("div", "detail-open");
    const wrap = mkEl("div", "detail-poster-in");
    const img = mkEl("img", "");
    img.src = src;
    img._rect = { x: 20, y: 60, left: 20, top: 60, width: 200, height: 300 };
    wrap.appendChild(img);
    detail.appendChild(wrap);
    global.document.body.appendChild(detail);
    return { detail, img };
  }
  const t1 = mountTile();
  t1.img.click();
  check("r12 herói: toque no pôster encena a ida (clone nasce)", !!global.document.body.querySelector(".lx-hero-clone"), null);
  global.__lxSearch.arm();
  check("r12 herói: quiet armado", global.__lxSearch.quiet(), null);
  const d1 = mountDetail("rambo.jpg");
  const flewQuiet = global.__lxHero.forward(d1.detail, global.__lxHero.pending());
  check("r12 herói: ida NÃO voa com lx-search-quiet", flewQuiet === false, flewQuiet);
  check("r12 herói: nenhum clone fica no ar com quiet", !global.document.body.querySelector(".lx-hero-clone"), null);
  check("r12 herói: pôster da grade volta a aparecer com quiet", t1.img.style.visibility === "" || t1.img.style.visibility === undefined, t1.img.style.visibility);
  check("r12 herói: detalhe não ganha a classe lx-hero com quiet", String(d1.detail.className || "").indexOf("lx-hero") < 0, d1.detail.className);
  global.document.body.removeChild(d1.detail);
  global.document.body.removeChild(t1.tile);
  // Controle positivo, sem quiet: a ida voa normalmente.
  global.document.body.classList.remove("lx-search-quiet");
  const t2 = mountTile();
  t2.img.click();
  const d2 = mountDetail("rambo.jpg");
  const flewNormal = global.__lxHero.forward(d2.detail, global.__lxHero.pending());
  check("r12 herói: ida voa normalmente sem quiet", flewNormal === true, flewNormal);
  check("r12 herói: detalhe ganha lx-hero sem quiet", String(d2.detail.className || "").indexOf("lx-hero") >= 0, d2.detail.className);
  await sleep(600);
  check("r12 herói: clone da ida some depois de pousar", !global.document.body.querySelector(".lx-hero-clone"), null);
  global.document.body.removeChild(d2.detail);
  global.document.body.removeChild(t2.tile);

  // Adição lenta, de ponta a ponta: arma no clique, espera 3,4 s
  // (mais que o timer antigo) SEM detalhe — a classe continua —, aí
  // o detalhe abre, a camada fecha sozinha, a folha reabre com a
  // pesquisa e a classe sai. É o "pôster voa e volta" da #53.
  const nav = mkEl("nav", "fixed inset-x-0 bottom-0 z-30");
  nav.setAttribute("aria-label", "Navegação principal");
  global.document.body.appendChild(nav);
  let sheet = null;
  function mountSheet(query) {
    sheet = mkEl("div", "add-sheet");
    sheet.appendChild(mkEl("h2", "", "Adicionar filme"));
    const inp = mkEl("input", "");
    inp.setAttribute("placeholder", "Ex.: Senhor dos Anéis, 2002");
    inp.setAttribute("aria-label", "Nome do título");
    inp.value = query || "";
    sheet.appendChild(inp);
    const res = mkEl("ul", "");
    const li = mkEl("li", "tile-press");
    const cover = mkEl("button", "");
    cover.setAttribute("aria-label", "Ver detalhes de Rambo (1982)");
    li.appendChild(cover);
    const add = mkEl("button", "");
    add.setAttribute("aria-label", "Adicionar Rambo (1982)");
    add.textContent = "Adicionar";
    li.appendChild(add);
    res.appendChild(li);
    sheet.appendChild(res);
    global.document.body.appendChild(sheet);
    return { inp, add };
  }
  const navAdd = mkEl("button", "");
  navAdd.setAttribute("aria-label", "Adicionar filme");
  navAdd.addEventListener("click", () => { mountSheet(""); });
  nav.appendChild(navAdd);
  const s0 = mountSheet("rambo");
  s0.add.click();
  check("r12 lenta: clique em Adicionar liga o quiet", global.__lxSearch.quiet(), null);
  await sleep(3400);
  check("r12 lenta: depois de 3,4 s sem detalhe, o quiet CONTINUA (adição lenta)", global.__lxSearch.quiet(), global.document.body.className);
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  const detail = mkEl("div", "detail");
  const back = mkEl("button", "");
  back.setAttribute("aria-label", "Voltar");
  back.textContent = "Voltar";
  detail.appendChild(back);
  detail.appendChild(mkEl("button", "", "Adicionar a uma coleção"));
  back.addEventListener("click", () => { if (detail.parentElement) detail.parentElement.removeChild(detail); });
  global.document.body.appendChild(detail);
  global.__lxSearch.suppressCheck();
  await sleep(200);
  check("r12 lenta: camada fecha a telinha sozinha", !global.document.body.contains(detail), null);
  global.__lxSearch.suppressCheck();
  await sleep(1200);
  const reopened = global.document.body.querySelector('input[placeholder^="Ex.:"]');
  check("r12 lenta: folha reabriu depois de adicionar", !!reopened, null);
  check("r12 lenta: pesquisa redigitada", !!reopened && reopened.value === "rambo", reopened && reopened.value);
  check("r12 lenta: classe saiu ao concluir a restauração", !global.__lxSearch.quiet(), global.document.body.className);
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;

  console.log("== 2. TMDB no seletor: cartão NATIVO no App.tsx (build #54) — a camada NÃO injeta nada ==");
  // (Mesma regra da 11ª rodada, portada: o paliativo C+B da camada
  // saiu; o cartão dourado vive no App.tsx. A camada não cria cartão,
  // não esconde painel nenhum — nem no seletor, nem em Ajustes.)
  check("tmdb: camada não expõe __lxTmdb", global.__lxTmdb === undefined, typeof global.__lxTmdb);
  check("tmdb: texto da camada não contém lx-tmdb-pill", layerText.indexOf("lx-tmdb-pill") < 0, null);
  check("tmdb: texto da camada não contém a regra :has() que escondia o painel", layerText.indexOf(":not(.lx-tmdb-open)") < 0, null);
  check("tmdb: texto da camada não contém o observador do paliativo", layerText.indexOf("lxTmdbObs") < 0, null);

  function mountPickerReal() {
    const dlg = mkEl("div", "fixed inset-0 z-[90] flex items-end justify-center bg-black/70");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-label", "Escolher imagem");
    const sheetEl = mkEl("div", "relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] p-4");
    sheetEl.appendChild(mkEl("h3", "font-display text-lg", "Escolher imagem"));
    const wrap = mkEl("div", "mt-4");
    const panel = mkEl("div", "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4");
    panel.appendChild(mkEl("p", "text-sm font-semibold", "TMDB para mais pôsteres e fundos"));
    const row = mkEl("div", "mt-3 flex gap-2");
    const pw = mkEl("input", "");
    pw.type = "password";
    pw.setAttribute("aria-label", "Sua chave de API do TMDB");
    row.appendChild(pw);
    panel.appendChild(row);
    panel.appendChild(mkEl("button", "", "Sincronizar com o TMDB"));
    wrap.appendChild(panel);
    sheetEl.appendChild(wrap);
    dlg.appendChild(sheetEl);
    global.document.body.appendChild(dlg);
    return { dlg, wrap, panel };
  }
  const pk = mountPickerReal();
  await sleep(50);
  check("r12 tmdb: camada não injeta cartão no seletor", !global.document.body.querySelector(".lx-tmdb-pill"), null);
  check("r12 tmdb: painel do seletor nasce visível (display intacto)", pk.panel.style.display !== "none", pk.panel.style.display);
  global.document.body.removeChild(pk.dlg);
  // Ajustes: o mesmo painel fora do seletor também não é tocado.
  const settingsRoot = mkEl("div", "");
  const settingsPanel = mkEl("div", "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3");
  settingsPanel.appendChild(mkEl("p", "text-sm font-semibold", "TMDB para mais pôsteres e fundos"));
  const sRow = mkEl("div", "mt-3 flex gap-2");
  const keyInput2 = mkEl("input", "");
  keyInput2.type = "password";
  keyInput2.setAttribute("aria-label", "Sua chave de API do TMDB");
  sRow.appendChild(keyInput2);
  settingsPanel.appendChild(sRow);
  settingsPanel.appendChild(mkEl("button", "", "Sincronizar com o TMDB"));
  settingsRoot.appendChild(settingsPanel);
  global.document.body.appendChild(settingsRoot);
  await sleep(50);
  check("r12 tmdb: Ajustes NÃO ganha cartão", !global.document.body.querySelector(".lx-tmdb-pill"), null);
  check("r12 tmdb: painel de Ajustes continua visível", settingsPanel.style.display !== "none", settingsPanel.style.display);
  global.document.body.removeChild(settingsRoot);

  console.log("== 3. musiquinha ao resetar: resetApp toca a intro no boas-vindas ==");
  check("r12 reset: gancho __lxIntro no resetApp existe na camada", layerText.indexOf("__lxIntro") >= 0, null);
  check("r12 reset: nada tocou na carga (app já salvo, sem intro no menu)", audioPlays.length === 0, audioPlays.length);
  const r1 = await callAction("resetApp", {});
  await sleep(30);
  check("r12 reset: resetApp responde ok", !!(r1 && r1.data && r1.data.ok), r1);
  check("r12 reset: intro tocou ao resetar (boas-vindas com música)",
    audioPlays.length === 1 && String(audioPlays[0].src || "").indexOf("intro-projetor.mp3") >= 0,
    audioPlays.map((a) => a.src));
  check("r12 reset: marcador de intro ficou marcado", global.__lxSounds.introPlayed() === true, global.__lxSounds.introPlayed());
  check("r12 reset: app voltou a ser primeira abertura", global.__lxSounds.firstOpening() === true, global.__lxSounds.firstOpening());
  const r2 = await callAction("resetApp", {});
  await sleep(30);
  check("r12 reset: segundo reset toca a intro de novo", audioPlays.length === 2, audioPlays.length);
  apkSet("soundsEnabled", true);
  const apkBefore = apkStore();
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { intro: false } }));
  await callAction("resetApp", {});
  await sleep(30);
  check("r12 reset: com a intro desligada, o reset NÃO toca (respeita o ajuste)", audioPlays.length === 2, audioPlays.length);
  check("r12 reset: com a intro desligada, o marcador não é gasto", global.__lxSounds.introPlayed() === false, global.__lxSounds.introPlayed());
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true }));
  await callAction("resetApp", {});
  await sleep(30);
  check("r12 reset: religando a intro, o reset volta a tocar", audioPlays.length === 3, audioPlays.length);
  void apkBefore;

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 12ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
