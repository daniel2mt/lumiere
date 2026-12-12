// Testes da 9ª rodada do APK (Node, sem navegador):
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
// Uso: node scripts/test-apk-layer-round11.js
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

/* ---------- seed + load ---------- */
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 10, nextCollId: 1,
  items: [
    { id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523" },
  ],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {}, settings: {},
}));
const layerSrc = fs.readFileSync(path.join(root, "www", "assets", "lumiere-local-apk.js"), "utf8");
eval(layerSrc);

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
  /* Testes da 11ª rodada do APK (portada do Dev Mode): (a) animação em
     segredo na busca; (b) TMDB no seletor: o cartão dourado agora é
     nativo no App.tsx (build #54) — a camada NÃO injeta cartão nem
     esconde o painel. Uso: node scripts/test-apk-layer-round11.js */
  const layerText = layerSrc;

  console.log("== 1. busca: animação em segredo ao adicionar ==");
  check("quiet: CSS esconde o detalhe com lx-search-quiet", layerText.indexOf("body.lx-search-quiet .detail-open{visibility:hidden!important;animation:none!important}") >= 0, null);
  check("quiet: CSS esconde o clone do herói com lx-search-quiet", layerText.indexOf("body.lx-search-quiet .lx-hero-clone{visibility:hidden!important}") >= 0, null);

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
    add.setAttribute("aria-label", "Adicionar Rambo agora");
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
  check("quiet: clique em Adicionar liga lx-search-quiet no body", global.__lxSearch.quiet(), global.document.body.className);
  check("quiet: pesquisa guardada para restaurar", global.__lxSearch.query() === "rambo", global.__lxSearch.query());
  // O herói NÃO pode voar com a classe ativa: o retorno é
  // curto-circuitado e nenhum clone nasce.
  const tileImg = mkEl("img", "");
  tileImg.setAttribute("alt", "Capa de Rambo");
  tileImg.src = "rambo.jpg";
  tileImg._rect = { x: 10, y: 100, left: 10, top: 100, width: 100, height: 150 };
  global.document.body.appendChild(tileImg);
  const flew = global.__lxHero.back({ src: "rambo.jpg", tileImg: tileImg, rect: { x: 10, y: 100, width: 100, height: 150 }, tag: "poster-rambo" });
  check("quiet: lxHeroStartReturn não voa com lx-search-quiet", flew === false, flew);
  check("quiet: nenhum clone do herói nasce com lx-search-quiet", !global.document.body.querySelector(".lx-hero-clone"), null);
  global.document.body.removeChild(tileImg);
  // A telinha abre e a camada fecha sozinha; a restauração conclui
  // e a classe sai — a busca fica parada o tempo todo.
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
  check("quiet: camada fecha a telinha sozinha", !global.document.body.contains(detail), null);
  global.__lxSearch.suppressCheck();
  await sleep(1200);
  const reopened = global.document.body.querySelector('input[placeholder^="Ex.:"]');
  check("quiet: folha reabriu depois de adicionar", !!reopened, null);
  check("quiet: pesquisa redigitada", !!reopened && reopened.value === "rambo", reopened && reopened.value);
  check("quiet: classe saiu ao concluir a restauração", !global.__lxSearch.quiet(), global.document.body.className);
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  // Segurança, 12ª rodada — o sentido do timer mudou: a adição é
  // lenta (rede: verificação de tipo + OMDb/TVMaze) e o detalhe pode
  // abrir bem depois dos 3 s. Enquanto ele ainda nem apareceu, a
  // classe é rearmada a cada varredura e NÃO sai sozinha; a segurança
  // de 3 s só vale DEPOIS que o detalhe aparece e o fechamento falha.
  const s1 = mountSheet("rambo");
  s1.add.click();
  check("quiet: rearma no segundo Adicionar", global.__lxSearch.quiet(), null);
  await sleep(3400);
  check("quiet: sem detalhe ainda (adição lenta), a classe continua — não expira em 3 s", global.__lxSearch.quiet(), global.document.body.className);
  // Detalhe aparece e o fechamento FALHA (o Voltar não tira a
  // telinha): aí sim a classe sai em ~3 s e o detalhe aparece.
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  const stuck = mkEl("div", "detail");
  const stuckBack = mkEl("button", "");
  stuckBack.setAttribute("aria-label", "Voltar");
  stuckBack.textContent = "Voltar";
  stuck.appendChild(stuckBack);
  stuck.appendChild(mkEl("button", "", "Adicionar a uma coleção"));
  global.document.body.appendChild(stuck);
  global.__lxSearch.suppressCheck();
  await sleep(3400);
  check("quiet: detalhe travado (fechamento falhou) aparece em ~3 s", !global.__lxSearch.quiet(), global.document.body.className);
  check("quiet: detalhe travado continua na tela (só ficou visível)", global.document.body.contains(stuck), null);
  if (stuck.parentElement) stuck.parentElement.removeChild(stuck);

  console.log("== 2. TMDB no seletor: cartão NATIVO no App.tsx (build #54) — a camada NÃO injeta nada ==");
  // O cartão dourado "Conectar TMDB" agora é nativo no App.tsx e o
  // paliativo da camada (lxTmdb, .lx-tmdb-pill, CSS :has() que escondia
  // o painel) foi REMOVIDO da camada portada. A camada não pode criar
  // cartão nem esconder o painel do seletor — o painel fica como o
  // React o montou.
  check("tmdb: camada não expõe __lxTmdb", global.__lxTmdb === undefined, typeof global.__lxTmdb);
  check("tmdb: texto da camada não contém lx-tmdb-pill", layerText.indexOf("lx-tmdb-pill") < 0, null);
  check("tmdb: texto da camada não contém a regra :has() que escondia o painel", layerText.indexOf(":not(.lx-tmdb-open)") < 0, null);
  function mountPicker() {
    const dlg = mkEl("div", "");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-label", "Escolher imagem");
    const panel = mkEl("div", "");
    const pw = mkEl("input", "");
    pw.type = "password";
    panel.appendChild(pw);
    panel.appendChild(mkEl("p", "", "Sincronizar com o TMDB"));
    dlg.appendChild(panel);
    global.document.body.appendChild(dlg);
    return { dlg, panel };
  }
  const pk = mountPicker();
  await sleep(50);
  check("tmdb: camada não injeta cartão no seletor", !global.document.body.querySelector(".lx-tmdb-pill"), null);
  check("tmdb: painel do seletor não é escondido pela camada (display intacto)", pk.panel.style.display !== "none", pk.panel.style.display);
  global.document.body.removeChild(pk.dlg);
  check("tmdb: sem seletor, nenhum cartão existe", !global.document.body.querySelector(".lx-tmdb-pill"), null);

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 11ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
