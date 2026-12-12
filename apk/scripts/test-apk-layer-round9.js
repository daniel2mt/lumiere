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
// Uso: node scripts/test-apk-layer-round9.js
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
  /* Navegação principal (âncora do aviso) */
  const nav = mkEl("nav", "fixed inset-x-0 bottom-0 z-30");
  nav.setAttribute("aria-label", "Navegação principal");
  nav._rect = { x: 0, y: 780, left: 0, top: 780, width: 390, height: 64 };
  global.document.body.appendChild(nav);

  console.log("== 1. notificação na abertura: aviso retomado não vira aviso novo ==");
  // O app restaura o trabalho guardado (listJobs) ao abrir e monta o
  // aviso junto com a tela — sem nenhum evento novo. É o que o Daniel
  // viu: "quando abre o aplicativo, já vem uma notificação".
  const paused = mkBanner("Uma importação espera a sua revisão — toque para revisar", true);
  global.document.body.appendChild(paused);
  global.__lxToast.scan();
  check("abertura: aviso retomado NÃO ganha animação de entrada", String(paused.className || "").indexOf("lx-toast-anim") < 0, paused.className);
  check("abertura: aviso retomado NÃO ganha barrinha dourada", !paused.querySelector(".lx-toast-bar"), null);
  check("abertura: aviso retomado fica escondido na hora", paused.style.visibility === "hidden", paused.style.visibility);
  // A varredura seguinte (700 ms) não pode trazê-lo de volta (a
  // piscada da 5ª rodada) nem o intervalo do scan.
  await sleep(800);
  global.__lxToast.scan();
  check("abertura: aviso retomado continua escondido na varredura seguinte", paused.style.visibility === "hidden" && String(paused.className || "").indexOf("lx-toast-anim") < 0, paused.style.visibility + " / " + paused.className);
  // O segundo motivo de aviso na abertura: backup devido ("Ao abrir
  // o app" + sem backup hoje) — mesmo tratamento, sem apagar nada.
  // O app só monta UM aviso por vez: tira o pausado da tela antes de
  // pôr o do backup, como o app faria (um só `Be` por vez).
  global.document.body.removeChild(paused);
  const backup = mkBanner("Backup automático pronto para enviar — toque para enviar", true);
  global.document.body.appendChild(backup);
  global.__lxToast.scan();
  check("abertura: aviso de backup devido também fica escondido", backup.style.visibility === "hidden" && String(backup.className || "").indexOf("lx-toast-anim") < 0, backup.style.visibility);
  global.document.body.removeChild(backup);
  global.__lxToast.scan();
  // Janela de abertura passada + primeiro gesto: um aviso que chega
  // AGORA é um aviso de verdade e aparece normalmente.
  await sleep(2600);
  global.document.body.dispatchEvent({ type: "pointerdown", target: global.document.body, stopPropagation() {}, preventDefault() {} });
  const fresh = mkBanner("Adicionado aos favoritos.", true);
  global.document.body.appendChild(fresh);
  global.__lxToast.scan();
  check("depois da abertura: aviso novo aparece (animação + visível)", String(fresh.className || "").indexOf("lx-toast-anim") >= 0 && fresh.style.visibility !== "hidden", fresh.className + " / " + fresh.style.visibility);
  check("depois da abertura: aviso novo fica acima da nav (78px)", String(fresh.style.bottom || "") === "78px", fresh.style.bottom);
  check("depois da abertura: aviso novo ganha barrinha", !!fresh.querySelector(".lx-toast-bar"), null);
  global.document.body.removeChild(fresh);
  global.__lxToast.scan();
  // E o trabalho pausado não foi apagado: quando o app remontar o
  // aviso (um elemento novo, depois da abertura), ele aparece — o
  // caminho de retomar continua existindo.
  const pausedAgain = mkBanner("Uma importação espera a sua revisão — toque para revisar", true);
  global.document.body.appendChild(pausedAgain);
  global.__lxToast.scan();
  check("retomar: aviso remontado depois da abertura aparece de novo", String(pausedAgain.className || "").indexOf("lx-toast-anim") >= 0 && pausedAgain.style.visibility !== "hidden", pausedAgain.className);
  global.document.body.removeChild(pausedAgain);
  global.__lxToast.scan();

  console.log("== 2. importar: negar cada item pendente ==");
  // A lista de detecção do próprio app: cada linha "found" tem só o
  // botão dourado Adicionar — nenhum × para negar (provado no bundle:
  // só "Adicionar ${title} agora" e, em "ask", "Responder").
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
      // O trabalho guardado volta com include=true: é o que o app
      // restaura ao reabrir a tela — a camada tem que desmarcar de novo.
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
  const rows = ul.querySelectorAll("li");
  const dismissBtns = ul.querySelectorAll(".lx-dismiss-import");
  check("importar: cada item pendente (found) ganha um × para negar", dismissBtns.length === 2, dismissBtns.length);
  const nfRow = rows[2];
  check("importar: linha 'não encontrado' não ganha × aqui (já tem o balão 'Não detectados')", !nfRow.querySelector(".lx-dismiss-import"), null);
  const lutaRow = rows[0];
  const lutaCb = lutaRow.querySelector('input[type="checkbox"]');
  const lutaX = lutaRow.querySelector(".lx-dismiss-import");
  check("importar: × do item existe e é clicável", !!lutaX, null);
  if (lutaX) lutaX.click();
  check("importar: dispensar desmarca o 'Incluir' no estado do app", lutaCb.checked === false && appLines[0].include === false, { checked: lutaCb.checked, include: appLines[0].include });
  check("importar: dispensar esconde a linha", lutaRow.style.display === "none", lutaRow.style.display);
  check("importar: dispensa fica guardada", Array.isArray(global.__lxImport.dismissed ? global.__lxImport.dismissed() : null) && global.__lxImport.dismissed().indexOf("Clube da Luta") >= 0, global.__lxImport.dismissed ? global.__lxImport.dismissed() : null);
  bulkBtn.click();
  check("importar: 'Adicionar todos' não leva o item dispensado", addedByBulk.indexOf("Clube da Luta") < 0 && addedByBulk.indexOf("Pulp Fiction") >= 0, addedByBulk);
  // O React redesenha a tela e recria as linhas (trabalho guardado,
  // include=true de novo): a dispensa tem que valer outra vez.
  renderImportRows();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const rows2 = ul.querySelectorAll("li");
  const lutaRow2 = rows2[0];
  const lutaCb2 = lutaRow2.querySelector('input[type="checkbox"]');
  check("importar: após redesenho, o dispensado volta escondido", lutaRow2.style.display === "none", lutaRow2.style.display);
  check("importar: após redesenho, o dispensado volta desmarcado", lutaCb2.checked === false && appLines[0].include === false, { checked: lutaCb2.checked, include: appLines[0].include });
  check("importar: após redesenho, o outro item segue visível com ×", rows2[1].style.display !== "none" && !!rows2[1].querySelector(".lx-dismiss-import"), null);
  // "Detectar títulos" de novo: o dispensado volta, como no
  // "Não detectados" (6ª rodada).
  detectBtn.click();
  await sleep(600);
  global.__lxImport.scan();
  await sleep(50);
  const rows3 = ul.querySelectorAll("li");
  check("importar: 'Detectar títulos' traz o dispensado de volta", rows3[0].style.display !== "none" && rows3[0].querySelector('input[type="checkbox"]').checked === true, rows3[0].style.display);
  global.document.body.removeChild(impRoot);
  global.__lxImport.scan();

  console.log("== 3. duração da notificação em Ajustes ==");
  // Cartão injetado nos Ajustes, no mesmo padrão dos outros cartões
  // da camada (antes do cartão "Sobre").
  const settingsRoot = mkEl("div", "");
  const aboutCard = mkEl("div", "");
  const aboutH3 = mkEl("h3", "font-display mb-2 text-lg", "Sobre");
  aboutCard.appendChild(aboutH3);
  settingsRoot.appendChild(aboutCard);
  global.document.body.appendChild(settingsRoot);
  await sleep(900); // o scan de Ajustes roda a cada 700 ms
  const durCard = global.document.body.querySelector(".lx-toast-duration-card");
  check("ajustes: cartão de duração da notificação aparece", !!durCard, null);
  const slider = durCard ? durCard.querySelector('input[type="range"]') : null;
  check("ajustes: é uma barrinha/slider", !!slider, null);
  if (slider) {
    check("ajustes: slider vai de 0,5 a 4 s", String(slider.getAttribute("min")) === "0.5" && String(slider.getAttribute("max")) === "4", { min: slider.getAttribute("min"), max: slider.getAttribute("max") });
    check("ajustes: slider anda de 0,5 em 0,5 s", String(slider.getAttribute("step")) === "0.5", slider.getAttribute("step"));
    check("ajustes: padrão é 2,5 s", Number(slider.value) === 2.5 && toastDurationMs() === 2500, { value: slider.value, ms: toastDurationMs() });
    const label = durCard.querySelector(".lx-toast-duration-value");
    check("ajustes: mostra o valor escolhido", !!label && String(label.textContent || "").indexOf("2,5") >= 0, label && label.textContent);
    // Mudar para 1 s: o rótulo muda na hora e o valor fica guardado.
    slider.value = "1";
    slider.dispatchEvent({ type: "input", target: slider, stopPropagation() {}, preventDefault() {} });
    slider.dispatchEvent({ type: "change", target: slider, stopPropagation() {}, preventDefault() {} });
    check("ajustes: 1 s fica guardado e passa a valer", apkStore().toastDurationMs === 1000 && toastDurationMs() === 1000, { stored: apkStore().toastDurationMs, ms: toastDurationMs() });
    check("ajustes: rótulo mostra 1 s", !!label && String(label.textContent || "").indexOf("1 s") >= 0, label && label.textContent);
    // 3,5 s não existe na lista pedida (0,5 / 1 / 1,5 / 2 / 2,5 / 3 / 4):
    // a barrinha arredonda para o valor válido mais próximo.
    slider.value = "3.5";
    slider.dispatchEvent({ type: "input", target: slider, stopPropagation() {}, preventDefault() {} });
    slider.dispatchEvent({ type: "change", target: slider, stopPropagation() {}, preventDefault() {} });
    check("ajustes: 3,5 s arredonda para 4 s (não há 3,5 na lista)", apkStore().toastDurationMs === 4000 && Number(slider.value) === 4, { stored: apkStore().toastDurationMs, value: slider.value });
    // Valor guardado inválido não quebra nada: volta ao padrão.
    apkSet("toastDurationMs", 7000);
    check("ajustes: valor inválido guardado volta ao padrão 2,5 s", toastDurationMs() === 2500, toastDurationMs());
    apkSet("toastDurationMs", "abc");
    check("ajustes: valor não-numérico guardado volta ao padrão 2,5 s", toastDurationMs() === 2500, toastDurationMs());
    apkSet("toastDurationMs", null);
  }
  // A duração escolhida vale de verdade: temporizador + barrinha.
  if (slider) {
    slider.value = "1";
    slider.dispatchEvent({ type: "input", target: slider, stopPropagation() {}, preventDefault() {} });
    slider.dispatchEvent({ type: "change", target: slider, stopPropagation() {}, preventDefault() {} });
    const b1 = mkBanner("Teste de 1 s.", true);
    global.document.body.appendChild(b1);
    global.__lxToast.scan();
    const bar1 = b1.querySelector(".lx-toast-bar");
    check("duração: barrinha dourada acompanha 1 s", !!bar1 && String(bar1.style.animationDuration || "") === "1000ms", bar1 && bar1.style.animationDuration);
    await sleep(1600);
    check("duração: aviso de 1 s já sumiu depois de 1,6 s", String(b1.className || "").indexOf("lx-toast-out") >= 0 || b1.style.visibility === "hidden", b1.className + " / " + b1.style.visibility);
    global.document.body.removeChild(b1);
    global.__lxToast.scan();
    slider.value = "4";
    slider.dispatchEvent({ type: "input", target: slider, stopPropagation() {}, preventDefault() {} });
    slider.dispatchEvent({ type: "change", target: slider, stopPropagation() {}, preventDefault() {} });
    const b4 = mkBanner("Teste de 4 s.", true);
    global.document.body.appendChild(b4);
    global.__lxToast.scan();
    const bar4 = b4.querySelector(".lx-toast-bar");
    check("duração: barrinha dourada acompanha 4 s", !!bar4 && String(bar4.style.animationDuration || "") === "4000ms", bar4 && bar4.style.animationDuration);
    await sleep(1500);
    check("duração: aviso de 4 s continua visível depois de 1,5 s", String(b4.className || "").indexOf("lx-toast-out") < 0 && b4.style.visibility !== "hidden", b4.className + " / " + b4.style.visibility);
    global.document.body.removeChild(b4);
    global.__lxToast.scan();
    // O aviso da camada (toque longo etc.) segue a mesma duração.
    slider.value = "0.5";
    slider.dispatchEvent({ type: "input", target: slider, stopPropagation() {}, preventDefault() {} });
    slider.dispatchEvent({ type: "change", target: slider, stopPropagation() {}, preventDefault() {} });
    global.__lxToast.lpToast("Teste rápido.", null);
    await sleep(750);
    check("duração: aviso da camada com 0,5 s já sumiu", !global.document.body.querySelector(".lx-lp-toast"), null);
    apkSet("toastDurationMs", null);
  }
  global.document.body.removeChild(settingsRoot);

  console.log("== regressão: notificação continua acima da nav e clicável ==");
  const navTab = mkEl("button", "");
  navTab.setAttribute("aria-label", "Filmes");
  nav.appendChild(navTab);
  const addBtn = mkEl("button", "");
  addBtn.setAttribute("aria-label", "Adicionar filme");
  let addOpened = 0;
  addBtn.addEventListener("click", () => { addOpened++; });
  global.document.body.appendChild(addBtn);
  const busy = mkBanner("Procurando títulos…", false);
  global.document.body.appendChild(busy);
  global.__lxToast.scan();
  check("regressão: aviso de trabalho fica acima da nav (78px)", String(busy.style.bottom || "") === "78px", busy.style.bottom);
  busy.querySelector("p").click();
  check("regressão: toque no aviso abre a tela de adicionar", addOpened === 1, addOpened);
  global.document.body.removeChild(busy);
  global.document.body.removeChild(addBtn);
  global.__lxToast.scan();

  intervalIds.forEach(clearInterval);
  console.log(failures === 0 ? "TODOS OS TESTES DA 9ª RODADA PASSARAM" : failures + " FALHA(S)");
  process.exit(failures === 0 ? 0 : 1);
})();
