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
// Uso: node scripts/test-apk-layer-round10.js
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
  /* Navegação principal (âncora do aviso) */
  const nav = mkEl("nav", "fixed inset-x-0 bottom-0 z-30");
  nav.setAttribute("aria-label", "Navegação principal");
  nav._rect = { x: 0, y: 780, left: 0, top: 780, width: 390, height: 64 };
  global.document.body.appendChild(nav);

  console.log("== 1. importar: 'Não encontrado' marcável + Remover ==");
  // A lista de detecção do próprio app: a linha "notfound" tem o
  // checkbox do React DESABILITADO por desenho (checked={include &&
  // state === "found"}, disabled={state !== "found"} — provado no
  // bundle da original) e nenhum botão de remover.
  const appLines = [
    { title: "Clube da Luta", state: "found", include: true },
    { title: "Pulp Fiction", state: "found", include: true },
    { title: "Filme Que Não Existe", state: "notfound", include: false },
  ];
  const addedByBulk = [];
  const impRoot = mkEl("div", "");
  const ta = mkEl("textarea", "");
  ta.setAttribute("aria-label", "Lista de títulos, um por linha");
  ta.value = "Clube da Luta\nPulp Fiction\nFilme Que Não Existe\n";
  impRoot.appendChild(ta);
  const detectBtn = mkEl("button", "", "Detectar títulos");
  impRoot.appendChild(detectBtn);
  const ul = mkEl("ul", "mt-3 space-y-2");
  impRoot.appendChild(ul);
  const bulkBtn = mkEl("button", "", "Adicionar todos os marcados");
  impRoot.appendChild(bulkBtn);
  function renderImportRows() {
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    appLines.forEach((ln) => {
      const li = mkEl("li", "flex items-center gap-2 rounded-xl bg-[var(--surface)] p-2");
      const cb = mkEl("input", "");
      cb.type = "checkbox";
      cb.setAttribute("aria-label", "Incluir " + ln.title);
      cb.checked = ln.state === "found";
      cb.disabled = ln.state !== "found";
      cb.addEventListener("change", () => { ln.include = cb.checked; });
      li.appendChild(cb);
      li.appendChild(mkEl("span", "min-w-0 flex-1", ln.title + (ln.state === "found" ? " — Encontrado" : " — Não encontrado")));
      if (ln.state === "found") {
        const add = mkEl("button", "shrink-0 rounded-full bg-[var(--gold)] px-2.5 py-1.5 text-xs font-semibold");
        add.setAttribute("aria-label", "Adicionar " + ln.title + " agora");
        add.textContent = "Adicionar";
        li.appendChild(add);
      }
      ul.appendChild(li);
    });
  }
  renderImportRows();
  bulkBtn.addEventListener("click", () => {
    appLines.forEach((ln) => { if (ln.include && ln.state === "found") addedByBulk.push(ln.title); });
  });
  detectBtn.addEventListener("click", () => { renderImportRows(); });
  global.document.body.appendChild(impRoot);
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const nfRow = ul.querySelectorAll("li")[2];
  // O primeiro checkbox da linha passa a ser o da camada (inserido
  // antes do do React): o do React é o de aria-label "Incluir ...".
  const nfBoxes = nfRow.querySelectorAll('input[type="checkbox"]');
  let nfReactCb = null;
  for (let i = 0; i < nfBoxes.length; i++) {
    const al = nfBoxes[i].getAttribute ? nfBoxes[i].getAttribute("aria-label") || "" : "";
    if (al.indexOf("Incluir ") === 0) { nfReactCb = nfBoxes[i]; break; }
  }
  const nfLayerCb = nfRow.querySelector(".lx-nf-check");
  check("não encontrado: checkbox do React segue desabilitado (não tocado)", nfReactCb && nfReactCb.disabled === true, nfReactCb && nfReactCb.disabled);
  check("não encontrado: checkbox do React some da vista", nfReactCb && nfReactCb.style.display === "none", nfReactCb && nfReactCb.style.display);
  check("não encontrado: ganha checkbox da camada, marcável", !!nfLayerCb && nfLayerCb.disabled !== true, nfLayerCb && nfLayerCb.disabled);
  check("não encontrado: sem 'Remover' antes de marcar", !ul.querySelector(".lx-nf-remove-btn"), null);
  check("não encontrado: linha 'found' NÃO ganha checkbox da camada", !ul.querySelectorAll("li")[0].querySelector(".lx-nf-check"), null);
  // Marcar: aparece "Remover" embaixo da linha.
  if (nfLayerCb) nfLayerCb.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const rmBtn = ul.querySelector(".lx-nf-remove-btn");
  check("não encontrado: ao marcar, aparece 'Remover' embaixo da linha", !!rmBtn && String(rmBtn.textContent || "") === "Remover", rmBtn && rmBtn.textContent);
  check("não encontrado: marca fica guardada", (global.__lxImport.notfoundMarked ? global.__lxImport.notfoundMarked() : []).indexOf("Filme Que Não Existe") >= 0, global.__lxImport.notfoundMarked ? global.__lxImport.notfoundMarked() : null);
  // Desmarcar: o "Remover" some.
  const nfLayerCb2 = nfRow.querySelector(".lx-nf-check");
  if (nfLayerCb2) nfLayerCb2.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  check("não encontrado: ao desmarcar, 'Remover' some", !ul.querySelector(".lx-nf-remove-btn"), null);
  // Marcar de novo e remover.
  const nfLayerCb3 = nfRow.querySelector(".lx-nf-check");
  if (nfLayerCb3) nfLayerCb3.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const rmBtn2 = ul.querySelector(".lx-nf-remove-btn");
  if (rmBtn2) rmBtn2.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  check("não encontrado: 'Remover' esconde a linha", nfRow.style.display === "none", nfRow.style.display);
  check("não encontrado: remoção fica guardada", (global.__lxImport.notfoundRemoved ? global.__lxImport.notfoundRemoved() : []).indexOf("Filme Que Não Existe") >= 0, global.__lxImport.notfoundRemoved ? global.__lxImport.notfoundRemoved() : null);
  // O React redesenha a tela e recria as linhas: a remoção vale outra vez.
  renderImportRows();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const nfRow2 = ul.querySelectorAll("li")[2];
  check("não encontrado: após redesenho, o removido volta escondido", nfRow2.style.display === "none", nfRow2.style.display);
  // "Detectar títulos" de novo: o removido volta, como os outros dispensados.
  detectBtn.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const nfRow3 = ul.querySelectorAll("li")[2];
  check("não encontrado: 'Detectar títulos' traz o removido de volta", nfRow3.style.display !== "none" && !!nfRow3.querySelector(".lx-nf-check"), nfRow3.style.display);
  global.document.body.removeChild(impRoot);
  global.__lxImport.scan();

  console.log("== 2. busca: Adicionar NÃO fecha a busca ==");
  // A folha de adicionar com busca e resultados; o botão de adicionar
  // da aba remonta a folha (o que o React faz quando a raiz desmonta
  // o AddSheet no onAdded e a camada pede para reabrir).
  // FIDELIDADE AO APP REAL (provado na original, App.tsx:3106-3113):
  // o campo de busca da folha tem placeholder "Ex.: Senhor dos Anéis,
  // 2002" e aria-label "Nome do título" — NUNCA "Buscar". O único
  // input com "Buscar" no placeholder é o filtro do catálogo no menu
  // ("Buscar no catálogo…", App.tsx:1465-1468), que fica ATRÁS da
  // folha: a camada não pode lê-lo nem redigitar nele. O teste monta
  // os dois, com valores diferentes, para provar que a camada usa o
  // certo. Há também o campo do cadastro manual ("Nome do título",
  // sem placeholder, App.tsx:3504), que não é a busca.
  const menuFilter = mkEl("input", "");
  menuFilter.setAttribute("placeholder", "Buscar no catálogo…");
  menuFilter.setAttribute("aria-label", "Buscar no catálogo…");
  menuFilter.value = "filtro do menu";
  global.document.body.appendChild(menuFilter);
  let sheet = null;
  function mountSheet(query) {
    if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
    sheet = mkEl("div", "add-sheet");
    const h2 = mkEl("h2", "", "Adicionar filme");
    sheet.appendChild(h2);
    const inp = mkEl("input", "");
    inp.setAttribute("placeholder", "Ex.: Senhor dos Anéis, 2002");
    inp.setAttribute("aria-label", "Nome do título");
    inp.value = query || "";
    sheet.appendChild(inp);
    const manual = mkEl("input", "");
    manual.setAttribute("aria-label", "Nome do título");
    manual.value = "manual";
    sheet.appendChild(manual);
    const res = mkEl("ul", "");
    const li = mkEl("li", "tile-press");
    const cover = mkEl("button", "");
    cover.setAttribute("aria-label", "Ver detalhes de Clube da Luta (1999)");
    li.appendChild(cover);
    const add = mkEl("button", "");
    add.setAttribute("aria-label", "Adicionar Clube da Luta agora");
    add.textContent = "Adicionar";
    li.appendChild(add);
    res.appendChild(li);
    sheet.appendChild(res);
    global.document.body.appendChild(sheet);
    return { inp, manual, add, cover };
  }
  const navAdd = mkEl("button", "");
  navAdd.setAttribute("aria-label", "Adicionar filme");
  navAdd.addEventListener("click", () => { mountSheet(""); });
  nav.appendChild(navAdd);
  const s0 = mountSheet("clube da luta");
  check("busca: folha com campo de busca montada", !!global.document.body.querySelector('input[placeholder^="Ex.:"]'), null);
  // O clique no Adicionar (mesmo só no cantinho): a camada guarda a
  // pesquisa e o tipo antes de a folha fechar — e lê a busca da folha,
  // não o filtro do catálogo atrás dela.
  s0.add.click();
  check("busca: clique em Adicionar guarda a pesquisa DA FOLHA", global.__lxSearch.query() === "clube da luta", global.__lxSearch.query());
  check("busca: clique em Adicionar guarda o tipo (filme)", global.__lxSearch.kind() === "film", global.__lxSearch.kind());
  check("busca: clique em Adicionar arma a supressão do detalhe", global.__lxSearch.isArmed(), null);
  // O React fecha a folha (onAdded: setAddKind(null)) e abre a
  // telinha do item adicionado.
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  const detail = mkEl("div", "detail");
  const back = mkEl("button", "");
  back.setAttribute("aria-label", "Voltar");
  back.textContent = "Voltar";
  detail.appendChild(back);
  detail.appendChild(mkEl("p", "", "Clube da Luta"));
  detail.appendChild(mkEl("button", "", "Assistir em breve"));
  detail.appendChild(mkEl("button", "", "Adicionar a uma coleção"));
  back.addEventListener("click", () => { if (detail.parentElement) detail.parentElement.removeChild(detail); });
  global.document.body.appendChild(detail);
  check("busca: telinha do item presente", global.__lxSearch.detailPresent(), null);
  global.__lxSearch.suppressCheck();
  await sleep(200);
  check("busca: camada fecha a telinha sozinha", !global.document.body.contains(detail), null);
  global.__lxSearch.suppressCheck();
  // A restauração reabre a folha pelo botão da aba e redigita a
  // pesquisa (a folha monta de forma assíncrona: até 14 × 250 ms).
  await sleep(1200);
  const reopened = global.document.body.querySelector('input[placeholder^="Ex.:"]');
  check("busca: folha reabriu depois de adicionar", !!reopened, null);
  check("busca: pesquisa redigitada no campo DA FOLHA", !!reopened && reopened.value === "clube da luta", reopened && reopened.value);
  const titleInputs = sheet ? sheet.querySelectorAll('input[aria-label="Nome do título"]') : [];
  let manualStill = null;
  for (let mi = 0; mi < titleInputs.length; mi++) {
    if (!titleInputs[mi].getAttribute("placeholder")) manualStill = titleInputs[mi];
  }
  check("busca: redigitação NÃO foi para o campo do cadastro manual", !!manualStill && manualStill.value === "manual", manualStill && manualStill.value);
  check("busca: filtro do catálogo atrás da folha NÃO foi tocado", menuFilter.value === "filtro do menu", menuFilter.value);
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  global.__lxSearch.arm();
  // Prévia: "Adicionar ao catálogo" (sem aria-label, só texto) também
  // fecha a folha pelo onAdded — a supressão tem que armar nele, ou a
  // busca morre sem ninguém para restaurá-la (App.tsx:2239-2240).
  const s1 = mountSheet("clube da luta");
  const preview = mkEl("div", "preview");
  const previewAdd = mkEl("button", "", "Adicionar ao catálogo");
  preview.appendChild(previewAdd);
  sheet.appendChild(preview);
  previewAdd.click();
  check("busca: 'Adicionar ao catálogo' da prévia também arma a supressão", global.__lxSearch.isArmed() && global.__lxSearch.query() === "clube da luta", { armed: global.__lxSearch.isArmed(), query: global.__lxSearch.query() });
  global.__lxSearch.arm();
  if (sheet && sheet.parentElement) sheet.parentElement.removeChild(sheet);
  sheet = null;
  global.document.body.removeChild(menuFilter);
  nav.removeChild(navAdd);

  console.log("== 3. aquecimento do primeiro clique ==");
  // Pôsteres visíveis na grade para aquecer. O primeiro do DOM está
  // ABAIXO da dobra (o Daniel rolou a grade): o aquecimento tem que
  // preferir os visíveis, não os primeiros do DOM — as imagens abaixo
  // da dobra são loading="lazy" e nem foram buscadas.
  const grid = mkEl("div", "");
  const tileOff = mkEl("button", "tile-press");
  const imgOff = mkEl("img", "");
  imgOff.src = "https://example.com/poster-abaixo-da-dobra.jpg";
  tileOff.appendChild(imgOff);
  tileOff._rect = { x: 0, y: 2000, left: 0, top: 2000, width: 120, height: 180 };
  imgOff._rect = { x: 0, y: 2000, left: 0, top: 2000, width: 120, height: 180 };
  grid.appendChild(tileOff);
  for (let i = 0; i < 3; i++) {
    const tile = mkEl("button", "tile-press");
    const img = mkEl("img", "");
    img.src = "https://example.com/poster" + i + ".jpg";
    tile.appendChild(img);
    tile._rect = { x: 0, y: 100 + i * 200, left: 0, top: 100 + i * 200, width: 120, height: 180 };
    img._rect = { x: 0, y: 100 + i * 200, left: 0, top: 100 + i * 200, width: 120, height: 180 };
    grid.appendChild(tile);
  }
  global.document.body.appendChild(grid);
  check("aquecimento: API de diagnóstico existe", !!global.__lxWarmup && typeof global.__lxWarmup.run === "function", null);
  const OrigImage = global.Image;
  const decodedSrcs = [];
  global.Image = class extends OrigImage { set src(v) { decodedSrcs.push(v); super.src = v; } };
  const warmed = global.__lxWarmup.run();
  global.Image = OrigImage;
  check("aquecimento: roda e marca como feito", warmed === true && global.__lxWarmup.done() === true, { warmed, done: global.__lxWarmup.done() });
  check("aquecimento: segunda vez é idempotente (já feito, sem reaquecer)", global.__lxWarmup.run() === true && global.__lxWarmup.done() === true, null);
  check("aquecimento: decodifica os pôsteres visíveis", decodedSrcs.indexOf("https://example.com/poster0.jpg") >= 0, decodedSrcs);
  const warmClone = global.document.body.querySelector(".lx-hero-clone");
  const warmImg = warmClone ? warmClone.querySelector("img") : null;
  check("aquecimento: quadro do clone usa o primeiro pôster VISÍVEL", !!warmImg && warmImg.src === "https://example.com/poster0.jpg", warmImg && warmImg.src);
  check("aquecimento: quadro do clone é em tamanho real (não 2×3 px)", !!warmClone && String(warmClone.style.cssText || "").indexOf("width:120px") >= 0, warmClone && warmClone.style.cssText);
  await sleep(600);
  check("aquecimento: clone fora da tela removido depois do quadro", !global.document.body.querySelector(".lx-hero-clone"), null);
  global.document.body.removeChild(grid);

  console.log("== 4. TMDB discreto no seletor de pôster/fundo ==");
  // O seletor ("Escolher imagem") com o painel do TMDB inteiro,
  // como o React monta quando não há sync.
  const picker = mkEl("div", "fixed inset-0 z-[90] flex items-end justify-center bg-black/70");
  picker.setAttribute("role", "dialog");
  picker.setAttribute("aria-label", "Escolher imagem");
  const pickerSheet = mkEl("div", "relative max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] p-4");
  const pickerH3 = mkEl("h3", "font-display text-lg", "Escolher imagem");
  pickerSheet.appendChild(pickerH3);
  const tmdbWrap = mkEl("div", "mt-4");
  const tmdbPanel = mkEl("div", "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3");
  tmdbPanel.appendChild(mkEl("p", "text-sm font-semibold", "TMDB para mais pôsteres e fundos"));
  const keyInput = mkEl("input", "");
  keyInput.type = "password";
  keyInput.setAttribute("aria-label", "Sua chave de API do TMDB");
  tmdbPanel.appendChild(keyInput);
  const syncBtn = mkEl("button", "", "Sincronizar com o TMDB");
  tmdbPanel.appendChild(syncBtn);
  tmdbWrap.appendChild(tmdbPanel);
  pickerSheet.appendChild(tmdbWrap);
  picker.appendChild(pickerSheet);
  global.document.body.appendChild(picker);
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const pill = global.document.body.querySelector(".lx-tmdb-pill");
  check("tmdb: seletor ganha botãozinho 'Conectar TMDB'", !!pill && String(pill.textContent || "").indexOf("Conectar TMDB") >= 0, pill && pill.textContent);
  check("tmdb: painel grande some da vista (display none)", tmdbPanel.style.display === "none", tmdbPanel.style.display);
  check("tmdb: botãozinho é discreto, no cantinho (à direita)", !!pill && String(pill.className || "").indexOf("lx-tmdb-pill") >= 0, pill && pill.className);
  // Tocar no botãozinho abre o painel completo para colar a chave.
  if (pill) pill.click();
  check("tmdb: tocar no botãozinho abre o painel", tmdbPanel.style.display !== "none" && pill.getAttribute("aria-expanded") === "true", { display: tmdbPanel.style.display, expanded: pill.getAttribute("aria-expanded") });
  // Tocar de novo recolhe.
  if (pill) pill.click();
  check("tmdb: tocar de novo recolhe o painel", tmdbPanel.style.display === "none" && pill.getAttribute("aria-expanded") === "false", tmdbPanel.style.display);
  // Depois de sincronizado, o React desmonta o painel: o botãozinho some junto.
  tmdbWrap.removeChild(tmdbPanel);
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  check("tmdb: sem painel (sincronizado), o botãozinho some do seletor", !global.document.body.querySelector(".lx-tmdb-pill"), null);
  global.document.body.removeChild(picker);
  global.__lxImport.scan();
  // AJUSTES FICA DO JEITO QUE ESTÁ: o mesmo painel fora do seletor
  // não é tocado — nem escondido, nem com botãozinho.
  const settingsRoot = mkEl("div", "");
  const settingsPanel = mkEl("div", "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3");
  settingsPanel.appendChild(mkEl("p", "text-sm font-semibold", "TMDB para mais pôsteres e fundos"));
  const keyInput2 = mkEl("input", "");
  keyInput2.type = "password";
  keyInput2.setAttribute("aria-label", "Sua chave de API do TMDB");
  settingsPanel.appendChild(keyInput2);
  settingsPanel.appendChild(mkEl("button", "", "Sincronizar com o TMDB"));
  settingsRoot.appendChild(settingsPanel);
  global.document.body.appendChild(settingsRoot);
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  check("tmdb: Ajustes NÃO ganha botãozinho", !global.document.body.querySelector(".lx-tmdb-pill"), null);
  check("tmdb: painel de Ajustes continua visível", settingsPanel.style.display !== "none", settingsPanel.style.display);
  global.document.body.removeChild(settingsRoot);
  global.__lxImport.scan();

  console.log("== regressão: dispensar item 'found' continua funcionando ==");
  const impRoot2 = mkEl("div", "");
  const ta2 = mkEl("textarea", "");
  ta2.setAttribute("aria-label", "Lista de títulos, um por linha");
  ta2.value = "Clube da Luta\n";
  impRoot2.appendChild(ta2);
  const ul2 = mkEl("ul", "mt-3 space-y-2");
  impRoot2.appendChild(ul2);
  const li2 = mkEl("li", "flex items-center gap-2 rounded-xl bg-[var(--surface)] p-2");
  const cb2 = mkEl("input", "");
  cb2.type = "checkbox";
  cb2.setAttribute("aria-label", "Incluir Clube da Luta");
  cb2.checked = true;
  li2.appendChild(cb2);
  li2.appendChild(mkEl("span", "min-w-0 flex-1", "Clube da Luta — Encontrado"));
  const add2 = mkEl("button", "shrink-0 rounded-full bg-[var(--gold)] px-2.5 py-1.5 text-xs font-semibold");
  add2.setAttribute("aria-label", "Adicionar Clube da Luta agora");
  add2.textContent = "Adicionar";
  li2.appendChild(add2);
  ul2.appendChild(li2);
  impRoot2.appendChild(mkEl("button", "", "Detectar títulos"));
  global.document.body.appendChild(impRoot2);
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const x2 = li2.querySelector(".lx-dismiss-import");
  check("regressão: item 'found' continua com × para dispensar", !!x2, null);
  if (x2) x2.click();
  check("regressão: dispensar continua escondendo a linha", li2.style.display === "none", li2.style.display);
  global.document.body.removeChild(impRoot2);
  global.__lxImport.scan();

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 10ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
