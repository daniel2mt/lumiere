// Harness da camada do APK (Node, sem navegador):
// carrega www/assets/lumiere-local-apk.js com um DOM mínimo e exerce
// as ações pelo mesmo caminho que o app usa (POST ./actions).
// Também carrega www/assets/vendor/unrar.js e abre o test.rar real.
// Uso: node scripts/test-apk-layer.js
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
let failures = 0;
function check(name, cond, extra) {
  if (cond) console.log("  ok:", name);
  else { failures++; console.log("  FALHOU:", name, extra === undefined ? "" : JSON.stringify(extra)); }
}

/* ---------- DOM mínimo ---------- */
const store = new Map();
class El {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.style = {}; this.className = "";
    this.textContent = ""; this.value = ""; this.disabled = false;
  }
  appendChild(c) { this.children.push(c); return c; }
  insertBefore(c) { this.children.push(c); return c; }
  addEventListener() {}
  setAttribute() {}
  querySelector() { return null; }
  querySelectorAll() { return []; }
}
global.window = global;
const docListeners = {};
global.document = {
  head: new El("head"), documentElement: new El("html"), body: new El("body"),
  createElement: (t) => new El(t),
  querySelector: () => null, querySelectorAll: () => [],
  addEventListener: (type, fn) => { (docListeners[type] = docListeners[type] || []).push(fn); },
  removeEventListener: (type, fn) => { const a = docListeners[type] || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
};
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
global.navigator = { onLine: true };
global.location = { href: "https://localhost/" };
global.addEventListener = () => {};
global.Capacitor = undefined;

/* ---------- fetch real (stub) ---------- */
let githubReleases = [];
let tmdbMock = null;
let wikiMock = null;
let jwMock = null;
let omdbMock = null;
let tvmazeMock = null;
let thumbStatus = 200;
global.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  if (url.indexOf("i.ytimg.com/vi/") >= 0) return new Response("", { status: thumbStatus });
  if (url.indexOf("apis.justwatch.com/graphql") >= 0 && jwMock) {
    let body = {};
    try { body = JSON.parse((init && init.body) || "{}"); } catch (e) {}
    return new Response(JSON.stringify(jwMock(body)), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.indexOf("api.themoviedb.org/3") >= 0 && tmdbMock) {
    return new Response(JSON.stringify(tmdbMock(url)), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.indexOf("api.tvmaze.com") >= 0 && tvmazeMock) {
    const r = tvmazeMock(url);
    if (r !== null && r !== undefined) return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.indexOf("omdbapi.com") >= 0 && omdbMock) {
    const r = omdbMock(url);
    if (r !== null && r !== undefined) return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (url.indexOf("api.github.com/repos/daniel2mt/lumiere/releases") >= 0) {
    return new Response(JSON.stringify(githubReleases), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  // Checagem 3 do trailer (verificação tripla): a miniatura tem que
  // existir no CDN do YouTube — o mock a trata como viva.
  if (url.indexOf("i.ytimg.com/vi/") >= 0) {
    return new Response("", { status: 200 });
  }
  if (wikiMock) {
    const r = wikiMock(url);
    if (r !== null && r !== undefined) return new Response(JSON.stringify(r), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return new Response("not mocked: " + url, { status: 404 });
};
global.Response = class {
  constructor(body, opts) {
    this._body = body; this.status = (opts && opts.status) || 200;
    this.ok = this.status >= 200 && this.status < 300;
  }
  async text() { return this._body; }
  async json() { return JSON.parse(this._body); }
};

function callAction(name, args) {
  return global.fetch("./actions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: name, args: args || {} }),
  }).then((r) => r.json());
}

/* ---------- 1) camada do APK ---------- */
console.log("== camada lumiere-local-apk.js ==");
const layerSrc = fs.readFileSync(path.join(root, "www", "assets", "lumiere-local-apk.js"), "utf8");
check("sem resíduo .lx-ext", !layerSrc.includes("lx-ext"));
check("sem resíduo lu-updates", !layerSrc.includes("lu-updates"));
check("sem envoltório de microfone da Web", !layerSrc.includes("VoiceSession"));
check("polyfill nativo do microfone presente", layerSrc.includes("LxSpeechRecognition"));
check("sem esconder a câmera", !layerSrc.includes('Identificar pela câmera"]{display:none'));
check("banco próprio do APK", layerSrc.includes("lumiere-apk-db-v1"));
check("sem marca da Web", !layerSrc.includes("lumiere-web-db-v1"));
check("transições encorpadas na camada gerada (intro e pôsteres, 3ª rodada)",
  layerSrc.includes("lxDetailIn") && layerSrc.includes("translateX(34px)") && layerSrc.includes(".65s"), null);
check("transições do onboarding na camada gerada",
  layerSrc.includes("lx-ob-in-fwd") && layerSrc.includes("lx-ob-in-back")
  && layerSrc.includes("__lxOnboarding") && layerSrc.includes("prefers-reduced-motion")
  && layerSrc.includes("[data-transitions='off']"), null);
// Semeia um título sem sinopse PT ANTES de carregar a camada: o
// loadDb() do fim do arquivo lê o banco do store e o guarda em memória,
// então semear depois não apareceria para as ações.
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 4, nextCollId: 1,
  items: [{ id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523", synopsisPt: null, synopsisEn: "An insomniac office worker...", ageRatingBr: null, ageRatingState: null },
    // Item 2 simula o estrago da versão anterior: carimbado "notfound"
    // sem que nenhuma fonte tivesse respondido de verdade.
    { id: 2, kind: "film", title: "O Senhor dos Anéis: A Sociedade do Anel", originalTitle: "The Lord of the Rings: The Fellowship of the Ring", year: 2001, imdbId: "tt0120737", ageRatingBr: null, ageRatingState: "notfound" },
    // Item 3 simula o selo legado errado: número antigo (12, da edição
    // de 2002) carimbado por um passe antigo do TMDB, sem marcador
    // "brsrc:" — o passe novo tem que re-checá-lo e corrigir para 14.
    { id: 3, kind: "film", title: "O Senhor dos Anéis: A Sociedade do Anel", originalTitle: "The Lord of the Rings: The Fellowship of the Ring", year: 2001, imdbId: "tt0120737", synopsisPt: "Sinopse já resolvida.", synopsisEn: "", ageRatingBr: 12, ageRatingState: "ok" }],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [],
  kv: { "synoff:3": { at: Date.now(), data: JSON.stringify({ ok: true, at: Date.now() }) } }, settings: { backupLocation: "drive" },
}));
// Cenário do aparelho do Daniel (regressão 2026-12-09): o WebView
// EXPÕE webkitSpeechRecognition, mas ele é quebrado — o pedido de
// microfone é negado pelo host e o start() morre com "not-allowed".
// Antes da correção, o envoltório da Web embrulhava essa API e o
// polyfill nativo nunca instalava: o microfone só piscava, mesmo com
// o plugin instalado. A API quebrada tem que existir ANTES do eval.
let brokenNativeStarted = false;
function BrokenWebkitSpeechRecognition() {
  this.lang = ""; this.interimResults = false; this.continuous = false;
  this.onresult = null; this.onend = null; this.onerror = null; this.onstart = null;
}
BrokenWebkitSpeechRecognition.prototype.start = function () {
  brokenNativeStarted = true;
  const self = this;
  setTimeout(function () { if (typeof self.onerror === "function") self.onerror({ error: "not-allowed" }); if (typeof self.onend === "function") self.onend(); }, 0);
};
BrokenWebkitSpeechRecognition.prototype.stop = function () {};
BrokenWebkitSpeechRecognition.prototype.abort = function () {};
global.webkitSpeechRecognition = BrokenWebkitSpeechRecognition;
global.SpeechRecognition = undefined;
eval(layerSrc); // carrega a camada (IIFE) com o stub acima

(async () => {
  const st = await callAction("getState", {});
  check("getState responde", !!st.data && Array.isArray(st.data.items), st);
  check("cache padrão 100 MB", st.data && st.data.settings && st.data.settings.cacheLimitMb === 100, st.data && st.data.settings);

  // checkApkUpdate portado do servidor, com release nova no GitHub.
  githubReleases = [
    { tag_name: "lumiere-apk-v1.0.4", draft: false, html_url: "https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.4",
      assets: [{ name: "lumiere-v1.0.4.apk", browser_download_url: "https://github.com/daniel2mt/lumiere/releases/download/lumiere-apk-v1.0.4/lumiere-v1.0.4.apk" }] },
    { tag_name: "lumiere-apk-v1.0.0", draft: false, html_url: "https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.0", assets: [] },
  ];
  const upd = await callAction("checkApkUpdate", {});
  check("checkApkUpdate acha 1.0.4", upd.data && upd.data.updateAvailable === true && upd.data.latestVersion === "1.0.4", upd);
  check("checkApkUpdate traz o .apk", upd.data && upd.data.downloadUrl && upd.data.downloadUrl.endsWith(".apk"), upd.data);
  githubReleases = [{ tag_name: "lumiere-apk-v1.0.0", draft: false, html_url: "x", assets: [] }];
  const upd2 = await callAction("checkApkUpdate", {});
  check("checkApkUpdate sem novidade", upd2.data && upd2.data.updateAvailable === false && upd2.data.latestVersion === "1.0.0", upd2);

  // fillMissingSynopses portado: os títulos semeados não têm sinopse PT.
  const fill1 = await callAction("fillMissingSynopses", {});
  check("fillMissingSynopses tenta 2 títulos", fill1.data && fill1.data.tried === 2, fill1);
  const fill2 = await callAction("fillMissingSynopses", {});
  check("fillMissingSynopses não repete em 30 dias", fill2.data && fill2.data.tried === 0, fill2);

  // Sem chave do Gemini, a foto avisa em vez de fingir.
  const photo = await callAction("identifyFromPhoto", { mimeType: "image/jpeg", dataBase64: Buffer.from("x").toString("base64") });
  check("identifyFromPhoto sem chave pede a chave", !!photo.error && /Gemini/.test(photo.error), photo);

  // Leitura de TXT: linhas "Nome (ano)" viram títulos.
  const txt = "Clube da Luta (1999)\nO Poderoso Chefão (1972)\n";
  const file = await callAction("extractTitlesFromFile", { fileName: "lista.txt", mimeType: "text/plain", dataBase64: Buffer.from(txt, "utf8").toString("base64") });
  check("extractTitlesFromFile lê TXT", file.data && file.data.titles && file.data.titles.length === 2
    && file.data.titles[0].title === "Clube da Luta" && file.data.titles[0].year === 1999, file);

  // Drive DESATIVADO TEMPORARIAMENTE (erro 400 no login): a opção
  // some dos Ajustes, o destino Drive volta para offline e o
  // getDriveStatus devolve indisponível — mas o código do Drive e o
  // Client ID embutido ficam guardados, sem apagar nada.
  check("Drive desativado mas código e Client ID guardados",
    layerSrc.includes("LX_DRIVE_DISABLED = true")
    && layerSrc.includes("1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi.apps.googleusercontent.com")
    && layerSrc.includes("com.googleusercontent.apps.1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi:/oauth2redirect"), null);
  const drive = await callAction("getDriveStatus", {});
  check("getDriveStatus com Drive desativado devolve indisponível",
    drive.data && drive.data.connected === false && drive.data.connectUrl === null && drive.data.unavailable === true, drive);
  const driveSync = await callAction("syncDriveBackup", {});
  check("syncDriveBackup com Drive desativado não tenta o Google",
    driveSync.data && driveSync.data.ok === false && /desativado temporariamente/.test(driveSync.data.message || ""), driveSync);
  const migrated = JSON.parse(store.get("lumiere-apk-db-v1") || "{}");
  check("destino Drive migra para backup offline",
    migrated.settings && migrated.settings.backupLocation === "local", migrated.settings);

  // Login do Drive abre no navegador do sistema (Custom Tab), nunca no
  // WebView: o Google bloqueia OAuth em WebView (403 disallowed_useragent).
  // (O interceptor continua no código, guardado para quando o Drive voltar.)
  const driveAuthUrl = "https://accounts.google.com/o/oauth2/v2/auth?client_id=x&redirect_uri=y";
  let browserOpened = null;
  global.Capacitor = { Plugins: { Browser: { open: async (o) => { browserOpened = o.url; }, close: async () => {} } } };
  check("login do Drive abre no navegador do sistema", global.__lxOpenDriveAuth(driveAuthUrl) === true && browserOpened === driveAuthUrl, browserOpened);
  global.Capacitor = { Plugins: {} };
  check("login do Drive sem o plugin volta falso", global.__lxOpenDriveAuth(driveAuthUrl) === false);
  global.Capacitor = undefined;

  // Microfone nativo: o WebView do Android EXPÕE webkitSpeechRecognition,
  // mas ele é quebrado (o pedido de microfone é negado pelo host) — por
  // isso o envoltório da Web foi removido no build e o polyfill nativo
  // é instalado sempre, por cima das duas propriedades. Sem o plugin,
  // o microfone devolve erro em vez de piscar sem fazer nada.
  check("microfone nativo existe mesmo sem a API do navegador",
    typeof global.SpeechRecognition === "function" && typeof global.webkitSpeechRecognition === "function", typeof global.SpeechRecognition);
  let micStartOpts = null, micHeard = null, micEnded = false, micErr = null;
  global.Capacitor = { Plugins: { SpeechRecognition: {
    available: async () => ({ available: true }),
    requestPermissions: async () => ({ speechRecognition: "granted" }),
    start: async (o) => { micStartOpts = o; return { matches: ["Clube da Luta"] }; },
    stop: async () => {},
  } } };
  const mic = new global.SpeechRecognition();
  mic.lang = "pt-BR";
  mic.onresult = (ev) => { micHeard = ev.results[0][0].transcript; };
  mic.onend = () => { micEnded = true; };
  mic.onerror = (ev) => { micErr = ev.error; };
  mic.start();
  await new Promise((res) => setTimeout(res, 100));
  check("microfone nativo devolve a transcrição e encerra",
    micHeard === "Clube da Luta" && micEnded === true && micErr === null, { micHeard, micEnded, micErr });
  check("microfone nativo usa o idioma do app e sem popup",
    micStartOpts && micStartOpts.language === "pt-BR" && micStartOpts.popup === false, micStartOpts);
  global.Capacitor = undefined;
  let micErr2 = null, micEnded2 = false;
  const mic2 = new global.SpeechRecognition();
  mic2.onerror = (ev) => { micErr2 = ev.error; };
  mic2.onend = () => { micEnded2 = true; };
  mic2.start();
  await new Promise((res) => setTimeout(res, 100));
  check("microfone sem o plugin dá erro em vez de piscar",
    micErr2 === "not-allowed" && micEnded2 === true, { micErr2, micEnded2 });

  // Regressão do aparelho (2026-12-09): mesmo com o
  // webkitSpeechRecognition quebrado do WebView presente, quem atende
  // é o polyfill nativo — a API quebrada nunca é chamada.
  check("microfone no aparelho usa o polyfill nativo, não a API quebrada",
    global.SpeechRecognition === global.__lxSpeechRecognition
    && global.webkitSpeechRecognition === global.__lxSpeechRecognition, null);
  let deviceHeard = null, deviceEnded = false, deviceErr = null;
  global.Capacitor = { Plugins: { SpeechRecognition: {
    available: async () => ({ available: true }),
    requestPermissions: async () => ({ speechRecognition: "granted" }),
    start: async (o) => { return { matches: ["Clube da Luta"] }; },
    stop: async () => {},
  } } };
  const devMic = new global.SpeechRecognition();
  devMic.lang = "pt-BR";
  devMic.onresult = (ev) => { deviceHeard = ev.results[0][0].transcript; };
  devMic.onend = () => { deviceEnded = true; };
  devMic.onerror = (ev) => { deviceErr = ev.error; };
  devMic.start();
  await new Promise((res) => setTimeout(res, 100));
  check("microfone no aparelho ouve pelo plugin e a API quebrada nunca é chamada",
    deviceHeard === "Clube da Luta" && deviceEnded === true && deviceErr === null && brokenNativeStarted === false,
    { deviceHeard, deviceEnded, deviceErr, brokenNativeStarted });

  // Som e estado do microfone (2026-12-09): ao tocar no microfone, o
  // som toca e o ícone vira um quadrado de stop com "Parar de ouvir";
  // tocando de novo, a sessão para e o som toca mais baixo.
  check("sons V6 presentes na camada e copiados para o www",
    ["intro-projetor.mp3", "adicionar.mp3", "assistido.mp3", "favorito.mp3", "roleta.mp3", "microfone.mp3"].every(function (f) {
      return layerSrc.includes(f) && fs.existsSync(path.join(root, "www", "assets", "sounds", f));
    }) && layerSrc.includes("lx-mic-listening") && layerSrc.includes("__lxSounds")
    && layerSrc.includes("lxSoundsCard") && layerSrc.includes("lxHapticsCard"),
    null);
  check("haptics no package.json do APK",
    JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).dependencies["@capacitor/haptics"] !== undefined, null);
  const audioPlays = [];
  global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays.push(this); } play() { return Promise.resolve(); } };
  function fakeMicBtn(label, pressed) {
    const attrs = { "aria-label": label, "aria-pressed": pressed ? "true" : "false" };
    const classes = new Set();
    return {
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      _attrs: attrs, _classes: classes,
    };
  }
  const micBtn = fakeMicBtn("Buscar por voz", false);
  const realQs = global.document.querySelectorAll;
  global.document.querySelectorAll = () => [micBtn];
  global.__lxMicUi.scan();
  check("microfone parado não mostra stop nem toca som",
    !micBtn._classes.has("lx-mic-listening") && micBtn._attrs["aria-label"] === "Buscar por voz" && audioPlays.length === 0, micBtn._attrs);
  // V7: por padrão só a intro ligada — o microfone mostra o stop,
  // mas NÃO toca; o som só volta quando é ligado em Ajustes → Sons.
  const micBtnOff = fakeMicBtn("Buscar por voz", false);
  global.document.querySelectorAll = () => [micBtnOff];
  micBtnOff._attrs["aria-pressed"] = "true";
  global.__lxMicUi.scan();
  check("só a intro ligada por padrão: microfone mostra stop sem tocar som",
    micBtnOff._classes.has("lx-mic-listening") && audioPlays.length === 0, { plays: audioPlays.length });
  global.document.querySelectorAll = () => [micBtn];
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { microfone: true } }));
  micBtn._attrs["aria-pressed"] = "true";
  global.__lxMicUi.scan();
  check("microfone ouvindo vira stop, muda o rótulo e toca o som (v7, vol 0,6)",
    micBtn._classes.has("lx-mic-listening") && micBtn._attrs["aria-label"] === "Parar de ouvir"
    && audioPlays.length === 1 && audioPlays[0].volume === 0.6
    && String(audioPlays[0].src).indexOf("microfone.mp3") >= 0, { label: micBtn._attrs["aria-label"], plays: audioPlays.length, vol: audioPlays[0] && audioPlays[0].volume });
  micBtn._attrs["aria-pressed"] = "false";
  global.__lxMicUi.scan();
  check("microfone parado de novo volta o rótulo e toca o som mais baixo (0,27)",
    !micBtn._classes.has("lx-mic-listening") && micBtn._attrs["aria-label"] === "Buscar por voz"
    && audioPlays.length === 2 && audioPlays[1].volume === 0.27, { label: micBtn._attrs["aria-label"], plays: audioPlays.length, vol: audioPlays[1] && audioPlays[1].volume });
  global.document.querySelectorAll = realQs;
  delete global.Audio;

  // Transições do onboarding (2026-12-09; etapa do banco dev61):
  // direção, detecção das 4 páginas e só-onboarding (outras telas
  // .view-enter ficam fora).
  const lxOb = global.__lxOnboarding;
  check("transições do onboarding expostas", !!lxOb && typeof lxOb.scan === "function" && typeof lxOb.stepOf === "function", null);
  function fakeStep(className, text) {
    const attrs = {}; const classes = new Set((className || "").split(" ").filter(Boolean));
    return {
      className, textContent: text,
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      _attrs: attrs, _classes: classes,
    };
  }
  const step1 = fakeStep("welcome-screen view-enter flex min-h-dvh", "Lumière Sua coleção começa aqui, organizada do seu jeito. Começar");
  const step2 = fakeStep("view-enter mx-auto flex min-h-dvh", "Quer a busca mais rápida? ★ Cerca de 38 MB Ativar Não ativar Decidir depois");
  const step3 = fakeStep("view-enter mx-auto flex min-h-dvh", "O que você gosta de assistir? Filmes e séries já vêm marcados. Continuar");
  const step4 = fakeStep("view-enter mx-auto flex min-h-dvh", "E os extras? Além das abas de conteúdo. Entrar no Lumière ← Voltar às abas");
  const other = fakeStep("view-enter flex", "Detalhe do filme Clube da Luta");
  check("onboarding: páginas 1/2/3/4 detectadas, outras telas fora",
    lxOb.stepOf(step1) === 1 && lxOb.stepOf(step2) === 2 && lxOb.stepOf(step3) === 3 && lxOb.stepOf(step4) === 4 && lxOb.stepOf(other) === 0,
    [lxOb.stepOf(step1), lxOb.stepOf(step2), lxOb.stepOf(step3), lxOb.stepOf(step4), lxOb.stepOf(other)]);
  const realQs2 = global.document.querySelectorAll;
  global.document.querySelectorAll = () => [step1, step2, step3, step4, other];
  lxOb.scan();
  check("onboarding: páginas entram da direita (para a frente)",
    step1._classes.has("lx-ob-fwd") && step2._classes.has("lx-ob-fwd") && step3._classes.has("lx-ob-fwd") && step4._classes.has("lx-ob-fwd")
    && !other._classes.has("lx-ob-fwd") && !other._classes.has("lx-ob-back")
    && step1._attrs["data-lx-ob"] === "1" && step2._attrs["data-lx-ob"] === "2" && step3._attrs["data-lx-ob"] === "3" && step4._attrs["data-lx-ob"] === "4",
    { s1: [...step1._classes], s2: [...step2._classes], other: [...other._classes] });
  // Voltar: a página seguinte entra da esquerda.
  const step2b = fakeStep("view-enter mx-auto flex min-h-dvh", "O que você gosta de assistir? Continuar");
  lxOb.setDir("back");
  global.document.querySelectorAll = () => [step2b];
  lxOb.scan();
  check("onboarding: voltando, a página entra da esquerda",
    step2b._classes.has("lx-ob-back") && !step2b._classes.has("lx-ob-fwd") && lxOb.getDir() === "back", { cls: [...step2b._classes] });
  lxOb.setDir("fwd");
  global.document.querySelectorAll = realQs2;

  // Transição pôster → detalhe (herói, 2026-12-09, 4ª rodada — run 45):
  // o clique no pôster ficava lento e com a sombra dos outros pôsteres
  // de fundo (o fundo do detalhe animava de transparente). Agora só o
  // pôster viaja (clone, 320 ms ida / 260 ms volta), o fundo nasce
  // opaco e o conteúdo entra em cascata a partir de 170 ms.
  check("herói pôster → detalhe na camada gerada",
    layerSrc.includes("__lxHero") && layerSrc.includes("lx-hero-clone")
    && layerSrc.includes("lx-hero-view-in") && layerSrc.includes("lx-hero-crossfade")
    && layerSrc.includes("cubic-bezier(0.2,0,0,1)"), null);
  const lxHero = global.__lxHero;
  check("herói exposto para diagnóstico", !!lxHero && typeof lxHero.scan === "function"
    && typeof lxHero.tag === "function" && typeof lxHero.flip === "function", null);
  check("herói: tag única poster-{título-ano}",
    lxHero.tag("Clube da Luta, 1999") === "poster-clube-da-luta-1999"
    && lxHero.tag("O Senhor dos Anéis: A Sociedade do Anel, 2001") === "poster-o-senhor-dos-aneis-a-sociedade-do-anel-2001"
    && lxHero.tag("") === "poster-item", [lxHero.tag("Clube da Luta, 1999")]);
  const fl = lxHero.flip({ x: 10, y: 20, width: 100, height: 150 }, { x: 30, y: 40, width: 200, height: 300 });
  check("herói: FLIP calcula o voo do pôster (centro sobre centro, escala única)",
    fl && fl.dx === 70 && fl.dy === 95 && fl.sx === 2 && fl.sy === 2, fl);
  const flSq = lxHero.flip({ x: 0, y: 0, width: 110, height: 110 }, { x: 0, y: 0, width: 128, height: 192 });
  check("herói: no quadrado a escala é única — sem distorcer (cover, centro sobre centro)",
    flSq && flSq.sx === flSq.sy && Math.abs(flSq.sx - 192 / 110) < 0.0001
    && Math.abs((110 * flSq.sx) - 192) < 0.001 && Math.abs((110 * flSq.sy) - 192) < 0.001
    && flSq.dx === 9 && flSq.dy === 41, flSq);
  check("herói: sem movimento reduzido nem transições desligadas no harness",
    lxHero.reduced() === false && lxHero.off() === false, null);
  // Fakes ricos de DOM para o herói (o El mínimo do harness não tem
  // classList nem geometria).
  function fakeHeroEl(tag, cls) {
    const attrs = {}; const classes = new Set((cls || "").split(" ").filter(Boolean));
    const el = {
      tagName: (tag || "DIV").toUpperCase(), className: cls || "", textContent: "",
      children: [], parentElement: null, parentNode: null,
      style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } },
      getAttribute: (k) => (k in attrs ? attrs[k] : null),
      setAttribute: (k, v) => { attrs[k] = String(v); },
      classList: { add: (c) => { classes.add(c); el.className = [...classes].join(" "); },
        remove: (c) => { classes.delete(c); el.className = [...classes].join(" "); },
        contains: (c) => classes.has(c) },
      appendChild(c) { c.parentElement = el; c.parentNode = el; el.children.push(c); return c; },
      removeChild(c) { const i = el.children.indexOf(c); if (i >= 0) el.children.splice(i, 1); c.parentElement = null; c.parentNode = null; return c; },
      addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect: () => ({ left: 0, top: 0, x: 0, y: 0, width: 0, height: 0 }),
      getClientRects: () => [{ width: 10, height: 10 }],
      _attrs: attrs, _classes: classes,
    };
    return el;
  }
  const heroPosterSrc = "https://image.tmdb.org/t/p/w500/poster.jpg";
  const tileImg = fakeHeroEl("IMG");
  tileImg.src = heroPosterSrc;
  tileImg.getBoundingClientRect = () => ({ left: 20, top: 100, x: 20, y: 100, width: 110, height: 165 });
  const tileSpan = fakeHeroEl("SPAN", "relative block w-full aspect-[2/3]");
  tileSpan.appendChild(tileImg);
  const tileBtn = fakeHeroEl("BUTTON", "tile-press group relative block w-full overflow-hidden rounded-xl bg-[var(--surface2)] text-left shadow-sm");
  tileBtn.setAttribute("aria-label", "Clube da Luta, 1999");
  tileBtn.querySelector = (sel) => (sel === 'img[alt^="Capa de "]' ? tileImg : null);
  tileBtn.appendChild(tileSpan);
  const detailImg = fakeHeroEl("IMG");
  detailImg.src = heroPosterSrc;
  detailImg.getBoundingClientRect = () => ({ left: 16, top: 120, x: 16, y: 120, width: 128, height: 192 });
  const posterWrap = fakeHeroEl("DIV", "detail-poster-in relative w-32 shrink-0");
  posterWrap.querySelector = (sel) => (sel === "img" ? detailImg : null);
  posterWrap.appendChild(detailImg);
  const titleCol = fakeHeroEl("DIV", "min-w-0 flex-1");
  const topbar = fakeHeroEl("DIV", "flex items-center justify-between py-3");
  const backBtn = fakeHeroEl("BUTTON", "rounded-full bg-[var(--surface)]/85 px-3.5 py-2 text-sm font-medium");
  backBtn.setAttribute("aria-label", "Voltar");
  backBtn.textContent = "← Voltar";
  topbar.appendChild(backBtn);
  const flexRow = fakeHeroEl("DIV", "flex gap-4");
  flexRow.appendChild(posterWrap);
  flexRow.appendChild(titleCol);
  const synopsis = fakeHeroEl("DIV", "mt-4 text-sm");
  const contentDiv = fakeHeroEl("DIV", "relative mx-auto max-w-2xl px-4 pb-10 pt-safe");
  contentDiv.appendChild(topbar);
  contentDiv.appendChild(flexRow);
  contentDiv.appendChild(synopsis);
  const artDiv = fakeHeroEl("DIV", "absolute inset-x-0 top-0 h-[19rem] overflow-hidden");
  const wrapDiv = fakeHeroEl("DIV", "relative");
  wrapDiv.appendChild(artDiv);
  wrapDiv.appendChild(contentDiv);
  const detailEl = fakeHeroEl("DIV", "detail-open fixed inset-0 overflow-y-auto bg-[var(--bg)]");
  detailEl.setAttribute("aria-label", "Clube da Luta");
  detailEl.querySelector = (sel) => (sel === ".detail-poster-in" ? posterWrap : null);
  detailEl.querySelectorAll = (sel) => [artDiv, topbar, flexRow, synopsis].filter((e) => e._classes.has("lx-hero-fade") || e._classes.has("lx-hero-fade-art"));
  detailEl.appendChild(wrapDiv);
  const heroQs = global.document.querySelector;
  const heroQsAll = global.document.querySelectorAll;
  const heroCreateEl = global.document.createElement;
  const heroBody = global.document.body;
  const fakeBody = fakeHeroEl("BODY");
  global.document.body = fakeBody;
  global.document.createElement = (t) => fakeHeroEl(t);
  let heroDetailOpen = null;
  global.document.querySelector = (sel) => (sel === ".detail-open" ? heroDetailOpen : null);
  global.document.querySelectorAll = (sel) => (sel === 'img[alt^="Capa de "]' ? [tileImg] : []);
  lxHero.capture({ target: tileImg });
  const heroPending = lxHero.pending();
  check("herói: toque no pôster guarda a partida (mesma imagem, tag única)",
    !!heroPending && heroPending.src === heroPosterSrc && heroPending.tag === "poster-clube-da-luta-1999"
    && heroPending.rect && heroPending.rect.x === 20 && heroPending.rect.width === 110, heroPending);
  heroDetailOpen = detailEl;
  lxHero.scan();
  const heroClone = fakeBody.children.find((c) => c.className === "lx-hero-clone");
  check("herói: clone voa do pôster da grade ao pôster do detalhe (320 ms, 12px→0, sem distorcer)",
    !!heroClone && heroClone._attrs["data-lx-hero-tag"] === "poster-clube-da-luta-1999"
    && heroClone.children[0] && heroClone.children[0].src === heroPosterSrc
    && heroClone.style.left === "20px" && heroClone.style.top === "100px"
    && heroClone.style.width === "110px" && heroClone.style.height === "165px"
    && heroClone.style.borderRadius === "0px"
    && String(heroClone.style.transform).indexOf("translate(5px, 33.5px)") === 0
    && String(heroClone.style.transform).indexOf("scale(1.1636") > 0
    && String(heroClone.style.transition).indexOf("320ms") >= 0
    && String(heroClone.style.transition).indexOf("cubic-bezier(0.2,0,0,1)") >= 0,
    heroClone && { transform: heroClone.style.transform, transition: heroClone.style.transition, radius: heroClone.style.borderRadius });
  check("herói: detalhe nasce opaco, pôster escondido, conteúdo em cascata a partir de 170 ms",
    detailEl._classes.has("lx-hero") && posterWrap._classes.has("lx-hero-fade") === false
    && artDiv._classes.has("lx-hero-fade-art")
    && topbar._classes.has("lx-hero-fade") && topbar.style["--lx-hero-delay"] === "170ms"
    && flexRow._classes.has("lx-hero-fade") && flexRow.style["--lx-hero-delay"] === "195ms"
    && synopsis._classes.has("lx-hero-fade") && synopsis.style["--lx-hero-delay"] === "220ms",
    { top: topbar.style["--lx-hero-delay"], flex: flexRow.style["--lx-hero-delay"], syn: synopsis.style["--lx-hero-delay"] });
  await new Promise((res) => setTimeout(res, 450));
  check("herói: na aterragem o pôster de verdade assume por fade e o clone some",
    detailEl._classes.has("lx-hero-landed") && heroClone.style.opacity === "0", { landed: detailEl._classes.has("lx-hero-landed"), op: heroClone.style.opacity });
  await new Promise((res) => setTimeout(res, 700));
  check("herói: depois do voo o clone some e só as classes da cascata saem (o herói fica — tirar o .lx-hero reanimava o fade base e flicava)",
    !fakeBody.children.includes(heroClone) && detailEl._classes.has("lx-hero") && detailEl._classes.has("lx-hero-landed")
    && !topbar._classes.has("lx-hero-fade") && !artDiv._classes.has("lx-hero-fade-art"),
    { body: fakeBody.children.map((c) => c.className), detail: [...detailEl._classes] });
  // Volta: o Voltar da ficha encena a volta na hora — o clone já nasce
  // por cima do pôster do detalhe e os dois pôsteres somem; ao fechar,
  // o clone voa de volta até o pôster na grade em 260 ms, sem o quadro
  // da grade com o pôster parado (a flicada).
  lxHero.capture({ target: backBtn });
  const heroStaged = fakeBody.children.find((c) => c.className === "lx-hero-clone");
  check("herói: no Voltar o clone já nasce encenado (pôsteres escondidos, sem esperar o fechamento)",
    !!heroStaged && detailImg.style.visibility === "hidden" && tileImg.style.visibility === "hidden"
    && heroStaged.style.left === "16px" && heroStaged.style.top === "120px",
    { staged: !!heroStaged, detailVis: detailImg.style.visibility, tileVis: tileImg.style.visibility });
  heroDetailOpen = null;
  lxHero.scan();
  await new Promise((res) => setTimeout(res, 200));
  const heroBackClone = fakeBody.children.find((c) => c.className === "lx-hero-clone");
  check("herói: na volta o clone voa do detalhe à grade (260 ms, 0→12px, sem distorcer)",
    !!heroBackClone && heroBackClone === heroStaged && tileImg.style.visibility === "hidden"
    && String(heroBackClone.style.transform).indexOf("translate(-5px, -33.5px)") === 0
    && String(heroBackClone.style.transform).indexOf("scale(0.859375") > 0
    && String(heroBackClone.style.transition).indexOf("260ms") >= 0
    && heroBackClone.style.borderRadius === "12px",
    heroBackClone && { transform: heroBackClone.style.transform, transition: heroBackClone.style.transition, vis: tileImg.style.visibility });
  await new Promise((res) => setTimeout(res, 400));
  check("herói: na volta o pôster da grade reaparece e o clone some",
    !fakeBody.children.includes(heroBackClone) && tileImg.style.visibility !== "hidden", { vis: tileImg.style.visibility });
  // Sem a mesma imagem no detalhe, não há herói: o detalhe abre direto.
  const otherDetailImg = fakeHeroEl("IMG");
  otherDetailImg.src = "https://image.tmdb.org/t/p/w500/outro.jpg";
  otherDetailImg.getBoundingClientRect = () => ({ left: 16, top: 120, x: 16, y: 120, width: 128, height: 192 });
  const otherWrap = fakeHeroEl("DIV", "detail-poster-in relative w-32 shrink-0");
  otherWrap.querySelector = (sel) => (sel === "img" ? otherDetailImg : null);
  const otherDetail = fakeHeroEl("DIV", "detail-open fixed inset-0 overflow-y-auto bg-[var(--bg)]");
  otherDetail.querySelector = (sel) => (sel === ".detail-poster-in" ? otherWrap : null);
  check("herói: pôster diferente não voa",
    lxHero.forward(otherDetail, { src: heroPosterSrc, rect: { x: 20, y: 100, width: 110, height: 165 }, tag: "poster-clube-da-luta-1999", at: Date.now() }) === false
    && !otherDetail._classes.has("lx-hero"), null);
  // Movimento reduzido e transições desligadas: sem herói (só o crossfade de 150 ms do CSS).
  global.matchMedia = () => ({ matches: true });
  check("herói: movimento reduzido não voa",
    lxHero.reduced() === true
    && lxHero.forward(detailEl, { src: heroPosterSrc, rect: { x: 20, y: 100, width: 110, height: 165 }, tag: "poster-clube-da-luta-1999", at: Date.now() }) === false, null);
  delete global.matchMedia;
  global.document.documentElement.getAttribute = (k) => (k === "data-transitions" ? "off" : null);
  check("herói: transições desligadas não voam",
    lxHero.off() === true
    && lxHero.forward(detailEl, { src: heroPosterSrc, rect: { x: 20, y: 100, width: 110, height: 165 }, tag: "poster-clube-da-luta-1999", at: Date.now() }) === false, null);
  delete global.document.documentElement.getAttribute;
  global.document.querySelector = heroQs;
  global.document.querySelectorAll = heroQsAll;
  global.document.createElement = heroCreateEl;
  global.document.body = heroBody;

  // Sons V6 + hápticos (2026-12-09): classificação dos botões,
  // mestre e por-som, háptico de fallback e intro uma vez só.
  global.Capacitor = undefined;
  const lxS = global.__lxSounds;
  check("central de sons V6 exposta", !!lxS && typeof lxS.play === "function" && typeof lxS.classify === "function", null);
  function fakeActionBtn(label, text, pressed) {
    return { getAttribute: (k) => (k === "aria-label" ? label : (k === "aria-pressed" ? (pressed || null) : null)), textContent: text || "" };
  }
  const clsCases = [
    [fakeActionBtn("Marcar como favorito", "", "false"), "favorito"],
    [fakeActionBtn("Remover dos favoritos", "", "true"), null],
    [fakeActionBtn("Marcar episódio 3 como assistido", "", null), "assistido"],
    [fakeActionBtn("Desmarcar episódio 3 como assistido", "", null), null],
    [fakeActionBtn("Marcar todos os episódios da temporada 2 como assistidos", "", null), "assistido"],
    [fakeActionBtn("Adicionar à coleção Favoritos", "", "false"), "adicionar"],
    [fakeActionBtn("Remover da coleção Favoritos", "", "true"), null],
    [fakeActionBtn("Adicionar Clube da Luta", "", null), "adicionar"],
    [fakeActionBtn(null, "Adicionar ao catálogo", null), "adicionar"],
    [fakeActionBtn(null, "Assistido", "false"), "assistido"],
    [fakeActionBtn(null, "Assistido", "true"), null],
    [fakeActionBtn(null, "Assistir em breve", "false"), "adicionar"],
    [fakeActionBtn(null, "Assistir um dia", "false"), "adicionar"],
    [fakeActionBtn(null, "Girar a roleta", null), "roleta"],
    // Bug da roleta (2026-12-09): o botão já mostra "Girando…" no
    // mesmo toque, então esse texto também tem que valer como girar.
    [fakeActionBtn(null, "Girando…", null), "roleta"],
    [fakeActionBtn(null, "Spinning…", null), "roleta"],
    [fakeActionBtn(null, "Abrir a roleta", null), null],
    [fakeActionBtn("Buscar por voz", "", "false"), null],
  ];
  check("classificação dos botões de som/háptico",
    clsCases.every(function (c) { var r = lxS.classify(c[0]); return (r && r.sound) === c[1] || (!r && c[1] === null); }),
    clsCases.map(function (c) { var r = lxS.classify(c[0]); return (r && r.sound) || null; }));
  const audioPlays2 = [];
  global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays2.push(this); } play() { return Promise.resolve(); } };
  // V7, padrão de fábrica (nada guardado): mestre ligado, só a
  // intro ligada; adicionar, roleta e microfone não tocam.
  store.delete("lumiere-apk-v1");
  check("padrão v7: só a intro ligada, o resto desligado",
    lxS.play("intro") === true && lxS.play("adicionar") === false && lxS.play("roleta") === false && lxS.play("microfone") === false
    && audioPlays2.length === 1 && String(audioPlays2[0].src).indexOf("intro-projetor.mp3") >= 0
    && audioPlays2[0].volume === 1, { plays: audioPlays2.length, vol: audioPlays2[0] && audioPlays2[0].volume });
  // Por-som ligado: adicionar toca, no volume sutil da v7 (0,6).
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { adicionar: true } }));
  check("som ligado por-som toca no volume sutil da v7",
    lxS.play("adicionar") === true && audioPlays2.length === 2
    && String(audioPlays2[1].src).indexOf("adicionar.mp3") >= 0 && audioPlays2[1].volume === 0.6,
    { plays: audioPlays2.length, vol: audioPlays2[1] && audioPlays2[1].volume });
  // Por-som desligado: não toca; prévia ("Ouvir") toca mesmo assim,
  // no mesmo volume sutil do som de verdade.
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { adicionar: false } }));
  check("som desligado por-som não toca", lxS.play("adicionar") === false && audioPlays2.length === 2, { plays: audioPlays2.length });
  check("prévia Ouvir toca mesmo com o som desligado, no volume da v7",
    lxS.play("adicionar", undefined, true) === true && audioPlays2.length === 3 && audioPlays2[2].volume === 0.6,
    { plays: audioPlays2.length, vol: audioPlays2[2] && audioPlays2[2].volume });
  // Mestre desligado: nada toca (prévia à parte).
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: false }));
  check("mestre desligado: nenhum som toca", lxS.play("favorito") === false && audioPlays2.length === 3, { plays: audioPlays2.length });
  // Rede de segurança da roleta: girando na tela sem som tocado no
  // giro → toca uma vez só (a segunda chamada no mesmo giro não repete).
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { roleta: true } }));
  const realQsSel = global.document.querySelector;
  global.document.querySelector = (sel) => (sel === ".roulette-spinning" ? {} : null);
  const playsBeforeSpin = audioPlays2.length;
  check("roleta girando na tela toca o som (rede de segurança)",
    lxS.rouletteSpinCheck() === true && audioPlays2.length === playsBeforeSpin + 1
    && String(audioPlays2[audioPlays2.length - 1].src).indexOf("roleta.mp3") >= 0
    && audioPlays2[audioPlays2.length - 1].volume === 0.7, { plays: audioPlays2.length });
  check("rede da roleta não repete o som no mesmo giro",
    lxS.rouletteSpinCheck() === false && audioPlays2.length === playsBeforeSpin + 1, { plays: audioPlays2.length });
  global.document.querySelector = realQsSel;
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true }));
  // Háptico de fallback (sem plugin): tap = 12 ms; erro = padrão duplo.
  const vibs = [];
  global.navigator.vibrate = function (p) { vibs.push(p); return true; };
  lxS.haptic("tap");
  check("háptico curto usa vibrate(12)", vibs.length === 1 && vibs[0] === 12, { vibs });
  lxS.haptic("double");
  check("háptico de erro usa padrão duplo", vibs.length === 2 && Array.isArray(vibs[1]) && vibs[1][0] === 12 && vibs[1][2] === 12, { vibs });
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, hapticsEnabled: false }));
  lxS.haptic("tap");
  check("feedback tátil desligado não vibra", vibs.length === 2, { vibs });
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true }));
  // Intro: toca uma vez só, na primeira abertura com os sons ligados.
  const introBefore = audioPlays2.length;
  lxS.playIntro();
  await new Promise((res) => setTimeout(res, 20));
  check("intro toca na primeira abertura com sons ligados",
    audioPlays2.length === introBefore + 1 && String(audioPlays2[audioPlays2.length - 1].src).indexOf("intro-projetor.mp3") >= 0, { plays: audioPlays2.length });
  lxS.playIntro();
  await new Promise((res) => setTimeout(res, 20));
  check("intro não toca de novo", audioPlays2.length === introBefore + 1, { plays: audioPlays2.length });
  // BUG da intro no menu (2026-12-09): o app já salvo abria tocando a
  // intro no menu — a intro só pode tocar na primeira abertura, isto
  // é, quando o onboarding ainda não foi concluído (interests vazio,
  // o mesmo sinal que o app usa para mostrar o boas-vindas). O replay
  // único da v7 foi removido: ele fazia a intro tocar uma vez no menu.
  // O marcador vive dentro do banco do app (kv "lx:introPlayed"), que
  // o reset apaga — então o reset volta a tocar a intro mesmo que
  // tenha sido feito ainda no APK antigo (marcador velho ignorado).
  async function setAppInterests(list) {
    await callAction("updateSettings", { interests: list });
  }
  // App já salvo (abre no menu): a intro NÃO toca, mesmo com o
  // marcador gasto da v6/v7 — e o marcador velho é limpo na abertura.
  await setAppInterests(["film", "series"]);
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, introPlayed: true, introReplayV7: true }));
  const savedBefore = audioPlays2.length;
  check("app já salvo: intro não toca no menu",
    lxS.playIntro() === false && audioPlays2.length === savedBefore, { plays: audioPlays2.length });
  check("app já salvo: abrir no menu limpa o marcador velho da intro",
    lxS.introPlayed() === false && !JSON.parse(store.get("lumiere-apk-v1") || "{}").introPlayed, { played: lxS.introPlayed() });
  check("app já salvo sem marcador: intro também não toca",
    lxS.playIntro() === false && audioPlays2.length === savedBefore, { plays: audioPlays2.length });
  // Depois de formatar/resetar (interests vazio de novo): a intro
  // volta a tocar na primeira abertura, mesmo com marcador velho de
  // um reset feito ainda no APK antigo.
  await setAppInterests([]);
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, introPlayed: true, introReplayV7: true }));
  const resetBefore = audioPlays2.length;
  lxS.playIntro();
  await new Promise((res) => setTimeout(res, 20));
  check("depois do reset: intro toca de novo na primeira abertura",
    audioPlays2.length === resetBefore + 1 && String(audioPlays2[audioPlays2.length - 1].src).indexOf("intro-projetor.mp3") >= 0 && lxS.introPlayed() === true, { plays: audioPlays2.length });
  lxS.playIntro();
  await new Promise((res) => setTimeout(res, 20));
  check("depois do reset, a intro não toca de novo",
    audioPlays2.length === resetBefore + 1, { plays: audioPlays2.length });
  // Com a intro desligada, a primeira abertura passa em silêncio e
  // o marcador não é gasto: fica para a primeira abertura com a
  // intro ligada. (Volta ao menu primeiro, para limpar o marcador
  // da abertura anterior, e volta à primeira abertura.)
  await setAppInterests(["film", "series"]);
  lxS.playIntro(); // abertura no menu: limpa o marcador
  await setAppInterests([]);
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true, soundOn: { intro: false } }));
  check("intro desligada não toca nem marca como tocada",
    lxS.playIntro() === false && lxS.introPlayed() === false, { played: lxS.introPlayed() });
  // Autoplay bloqueado: play recusado não marca como tocada e o
  // retry no primeiro toque toca a intro (e rearma se recusar de novo).
  store.set("lumiere-apk-v1", JSON.stringify({ soundsEnabled: true }));
  let audioReject = true;
  global.Audio = class { constructor(src) { this.src = src; this.volume = 1; audioPlays2.push(this); } play() { return audioReject ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve(); } };
  const blockedBefore = audioPlays2.length;
  lxS.playIntro();
  await new Promise((res) => setTimeout(res, 20));
  check("intro recusada pelo autoplay não marca como tocada",
    lxS.introPlayed() === false && audioPlays2.length === blockedBefore + 1, { plays: audioPlays2.length });
  audioReject = false;
  (docListeners.pointerdown || []).slice().forEach((fn) => fn());
  await new Promise((res) => setTimeout(res, 20));
  check("retry no primeiro toque toca a intro",
    lxS.introPlayed() === true && audioPlays2.length === blockedBefore + 2, { plays: audioPlays2.length });
  delete global.Audio;
  delete global.navigator.vibrate;

  // Erro nativo mapeado pela mensagem: "Insufficient permissions"
  // vira not-allowed (antes virava "network" e o app retentava à toa).
  global.Capacitor = { Plugins: { SpeechRecognition: {
    available: async () => ({ available: true }),
    requestPermissions: async () => ({ speechRecognition: "granted" }),
    start: async () => { throw new Error("Insufficient permissions"); },
    stop: async () => {},
  } } };
  let permErr = null, permEnded = false;
  const permMic = new global.SpeechRecognition();
  permMic.onerror = (ev) => { permErr = ev.error; };
  permMic.onend = () => { permEnded = true; };
  permMic.start();
  await new Promise((res) => setTimeout(res, 100));
  check("microfone mapeia 'Insufficient permissions' para not-allowed",
    permErr === "not-allowed" && permEnded === true, { permErr, permEnded });

  // Segundo toque desliga a sessão ativa em vez de abrir outra por cima.
  let toggleStopCalled = false;
  let toggleStartResolve = null;
  global.Capacitor = { Plugins: { SpeechRecognition: {
    available: async () => ({ available: true }),
    requestPermissions: async () => ({ speechRecognition: "granted" }),
    start: async () => new Promise((res) => { toggleStartResolve = res; }),
    stop: async () => { toggleStopCalled = true; if (toggleStartResolve) { const r = toggleStartResolve; toggleStartResolve = null; r({ matches: [] }); } },
  } } };
  let firstEnded = false;
  const firstMic = new global.SpeechRecognition();
  firstMic.onend = () => { firstEnded = true; };
  firstMic.start();
  await new Promise((res) => setTimeout(res, 50));
  const secondMic = new global.SpeechRecognition();
  secondMic.start();
  await new Promise((res) => setTimeout(res, 100));
  check("segundo toque desliga a sessão ativa",
    toggleStopCalled === true && firstEnded === true, { toggleStopCalled, firstEnded });
  global.Capacitor = undefined;

  // Botão voltar do sistema Android (2026-12-09): o app é uma página
  // só sem histórico do navegador, então a setinha do Android não
  // fazia nada dentro do app, como se estivesse desabilitada. A camada
  // registra o "backButton" do plugin @capacitor/app e reproduz o
  // "← Voltar" do app (ou o "Fechar" do overlay no topo); só sai do
  // app quando não há mais nada para voltar.
  check("botão voltar do sistema está na camada gerada",
    layerSrc.includes("backButton") && layerSrc.includes("lxHandleSystemBack")
    && layerSrc.includes("__lxInstallBackButton"), null);
  let backHandler = null, backExited = false;
  global.Capacitor = { Plugins: { App: {
    addListener: async (ev, fn) => { if (ev === "backButton") backHandler = fn; return { remove: async () => {} }; },
    exitApp: async () => { backExited = true; },
  } } };
  check("botão voltar do sistema registra o backButton do App",
    global.__lxInstallBackButton() === true && typeof backHandler === "function", null);
  check("segunda instalação do backButton não registra de novo",
    global.__lxInstallBackButton() === true && typeof backHandler === "function", null);
  function fakeBtn(label, text) {
    const b = { tagName: "BUTTON", style: {}, textContent: text || "",
      getAttribute: (n) => (n === "aria-label" ? label : null),
      getClientRects: () => [{ width: 10, height: 10 }],
      clicked: false, click: function () { this.clicked = true; } };
    return b;
  }
  function fakeDlg(btns) {
    return { getClientRects: () => [{ width: 10, height: 10 }],
      querySelectorAll: (sel) => (sel === "button" ? btns : []) };
  }
  const docQuerySelector = global.document.querySelector;
  const docQuerySelectorAll = global.document.querySelectorAll;
  const backDetail = fakeBtn("Voltar", "← Voltar");
  const detailDlg = fakeDlg([backDetail]);
  global.document.querySelector = () => null;
  global.document.querySelectorAll = (sel) => (sel === '[role="dialog"]' ? [detailDlg] : []);
  backHandler();
  check("botão voltar do sistema clica o Voltar da ficha",
    backDetail.clicked === true && backExited === false, { clicked: backDetail.clicked, backExited });
  // Pôster em tela cheia por cima da ficha: fecha o pôster, não a ficha.
  const backDetail2 = fakeBtn("Voltar", "← Voltar");
  const closePoster = fakeBtn("Fechar pôster em tela cheia", "");
  const detailDlg2 = fakeDlg([backDetail2]);
  const posterDlg = fakeDlg([closePoster]);
  global.document.querySelectorAll = (sel) => (sel === '[role="dialog"]' ? [detailDlg2, posterDlg] : []);
  backHandler();
  check("botão voltar do sistema fecha o overlay no topo (pôster), não a ficha",
    closePoster.clicked === true && backDetail2.clicked === false && backExited === false,
    { closePoster: closePoster.clicked, backDetail2: backDetail2.clicked, backExited });
  // Sem diálogo aberto: sai do app.
  global.document.querySelectorAll = () => [];
  backHandler();
  check("botão voltar do sistema sai do app só quando não há nada para voltar",
    backExited === true, { backExited });
  // Aviso fixo do backup offline: "Entendi" dispensa antes de voltar.
  backExited = false;
  const okBtn = fakeBtn("", "Entendi");
  const doneNotice = { getClientRects: () => [{ width: 10, height: 10 }],
    querySelector: () => okBtn };
  global.document.querySelector = (sel) => (sel === ".lx-offline-done" ? doneNotice : null);
  backHandler();
  check("botão voltar do sistema dispensa o aviso fixo do backup",
    okBtn.clicked === true && backExited === false, { ok: okBtn.clicked, backExited });
  global.document.querySelector = docQuerySelector;
  global.document.querySelectorAll = docQuerySelectorAll;
  global.Capacitor = undefined;

  // Backup offline nativo: o WebView aborta o showDirectoryPicker
  // sozinho e o app entendia como "você cancelou". No APK o seletor
  // é nativo (Filesystem -> Documentos/Lumiere Backup), com a mesma
  // interface que o app já usa (getDirectoryHandle/getFileHandle/
  // createWritable/write/close).
  const fsWrites = [];
  global.Capacitor = { Plugins: { Filesystem: { writeFile: async (o) => { fsWrites.push(o); return { uri: o.path }; } } } };
  const lxRoot = await global.showDirectoryPicker({ mode: "readwrite" });
  const lxFolder = await lxRoot.getDirectoryHandle("Lumiere Backup", { create: true });
  const lxFh = await lxFolder.getFileHandle("catalogo.txt", { create: true });
  const lxWs = await lxFh.createWritable();
  await lxWs.write("Clube da Luta (1999)\n");
  await lxWs.close();
  check("backup offline nativo grava em Documentos/Lumiere Backup",
    fsWrites.length === 1 && fsWrites[0].path === "Lumiere Backup/catalogo.txt"
    && fsWrites[0].directory === "DOCUMENTS" && fsWrites[0].data === "Clube da Luta (1999)\n", fsWrites);
  // Os outros 2 arquivos do backup: ao terminar os 3, a camada mostra
  // um aviso fixo (fica até tocar em "Entendi") com o caminho completo
  // e grava o registro do último backup — nada de piscadinha que some.
  for (const name of ["backup-completo.json", "info.txt"]) {
    const fh = await lxFolder.getFileHandle(name, { create: true });
    const ws = await fh.createWritable();
    await ws.write("{}");
    await ws.close();
  }
  check("backup offline grava os 3 arquivos", fsWrites.length === 3
    && fsWrites.map((w) => w.path).sort().join(",") === "Lumiere Backup/backup-completo.json,Lumiere Backup/catalogo.txt,Lumiere Backup/info.txt", fsWrites.map((w) => w.path));
  const lxApkStore = JSON.parse(store.get("lumiere-apk-v1") || "{}");
  check("backup offline grava o registro do último backup",
    lxApkStore.offlineBackupLast && typeof lxApkStore.offlineBackupLast.at === "number"
    && lxApkStore.offlineBackupLast.files && lxApkStore.offlineBackupLast.files.length === 3, lxApkStore.offlineBackupLast);
  check("backup offline mostra o aviso fixo com o caminho",
    global.document.body.children.some((c) => c.className === "lx-offline-done")
    && JSON.stringify(global.document.body.children).indexOf("Documentos/Lumiere Backup") > 0,
    global.document.body.children.map((c) => c.className));
  global.Capacitor = undefined;
  let lxPickerErr = null;
  try { await global.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { lxPickerErr = e; }
  check("sem o plugin Filesystem, o seletor não finge cancelamento",
    !!lxPickerErr && lxPickerErr.name !== "AbortError", lxPickerErr && lxPickerErr.message);

  // Escolha do local do backup offline: Documentos/Lumiere Backup é
  // o padrão, mas o usuário pode trocar em Ajustes (Download,
  // armazenamento interno ou uma subpasta em Documentos) e o backup
  // passa a gravar lá — o aviso e a linha do último backup mostram
  // o local escolhido.
  check("padrão do backup offline é Documentos/Lumiere Backup",
    global.__lxOfflineFolderLabel() === "Documentos/Lumiere Backup", global.__lxOfflineFolderLabel());
  global.__lxSetOfflineFolder({ directory: "EXTERNAL_STORAGE", parent: "Download" });
  check("pasta escolhida muda o rótulo",
    global.__lxOfflineFolderLabel() === "Download/Lumiere Backup", global.__lxOfflineFolderLabel());
  const fsWrites2 = [];
  global.Capacitor = { Plugins: { Filesystem: { writeFile: async (o) => { fsWrites2.push(o); return { uri: o.path }; } } } };
  const lxRoot2 = await global.showDirectoryPicker({ mode: "readwrite" });
  const lxFolder2 = await lxRoot2.getDirectoryHandle("Lumiere Backup", { create: true });
  const lxFh2 = await lxFolder2.getFileHandle("catalogo.txt", { create: true });
  const lxWs2 = await lxFh2.createWritable();
  await lxWs2.write("Clube da Luta (1999)\n");
  await lxWs2.close();
  check("backup offline grava na pasta escolhida (Download)",
    fsWrites2.length === 1 && fsWrites2[0].path === "Download/Lumiere Backup/catalogo.txt"
    && fsWrites2[0].directory === "EXTERNAL_STORAGE", fsWrites2);
  global.__lxSetOfflineFolder({ directory: "DOCUMENTS", parent: "Meus Filmes" });
  check("subpasta em Documentos vira o local",
    global.__lxOfflineFolderLabel() === "Documentos/Meus Filmes/Lumiere Backup", global.__lxOfflineFolderLabel());
  global.__lxSetOfflineFolder(null);
  check("limpar a escolha volta ao padrão",
    global.__lxOfflineFolderLabel() === "Documentos/Lumiere Backup", global.__lxOfflineFolderLabel());
  global.Capacitor = undefined;

  // Ação de sugestões da original continua existindo (nativa, não injetada).
  const ext = await callAction("getExternalSuggestions", { itemId: 1, lang: "pt" });
  check("getExternalSuggestions responde", !!ext.data && Array.isArray(ext.data.suggestions), ext);

  // Classificação BR (tudo N/C no APK): a camada vendada estava
  // desatualizada e o preenchimento carimbava "notfound" em todo
  // título que o TMDB não resolvia — inclusive sem chave nenhuma —
  // e o selo N/C aparecia em tudo. Agora o preenchimento só marca
  // quando o TMDB responde, re-checa os já carimbados e vale a
  // edição brasileira mais recente.
  const fillNoKey = await callAction("fillMissingBrRatings", {});
  const stNoKey = await callAction("getState", {});
  const it1a = stNoKey.data.items.find((i) => i.id === 1);
  const it3a = stNoKey.data.items.find((i) => i.id === 3);
  check("fillMissingBrRatings sem chave não carimba N/C falso",
    fillNoKey.data && fillNoKey.data.filled === 0 && fillNoKey.data.tried === 2
    && it1a && it1a.ageRatingBr === null && it1a.ageRatingState !== "notfound", fillNoKey);
  // O selo legado (item 3, 12) foi tentado sem fonte nenhuma: sem
  // resposta, o número antigo fica como está — nunca se apaga um selo
  // por falta de rede (rechecked só conta quando uma fonte responde).
  check("fillMissingBrRatings sem fonte não apaga selo legado",
    fillNoKey.data && fillNoKey.data.rechecked === 0 && it3a && it3a.ageRatingBr === 12, fillNoKey);
  // O item 2 já vinha carimbado "notfound" da versão anterior; sem
  // chave não há como re-checá-lo, então o carimbo antigo fica até
  // a chave existir — e é re-checado assim que ela existe.
  tmdbMock = (url) => {
    if (url.indexOf("/configuration") >= 0) return {};
    const m = url.match(/\/find\/(tt\d+)/);
    if (m) return { movie_results: [{ id: m[1] === "tt0137523" ? 550 : 120 }], tv_results: [] };
    if (url.indexOf("/movie/550") >= 0) return { release_dates: { results: [{ iso_3166_1: "BR", release_dates: [{ certification: "18", release_date: "1999-10-15" }, { certification: "16", release_date: "2020-06-01" }] }] } };
    if (url.indexOf("/movie/120") >= 0) return { release_dates: { results: [{ iso_3166_1: "BR", release_dates: [{ certification: "12", release_date: "2002-01-01" }, { certification: "14", release_date: "2026-01-15" }] }] } };
    return {};
  };
  const sync = await callAction("syncTmdb", { apiKey: "TESTKEY" });
  check("syncTmdb aceita a chave", sync.data && sync.data.status === "synced", sync);
  const stRated = await callAction("getState", {});
  const it1b = stRated.data.items.find((i) => i.id === 1);
  const it2b = stRated.data.items.find((i) => i.id === 2);
  check("syncTmdb já preenche a classificação BR (edição mais recente)",
    it1b && it1b.ageRatingBr === 16 && it1b.ageRatingState === "ok"
    && it2b && it2b.ageRatingBr === 14 && it2b.ageRatingState === "ok", stRated.data.items);
  // O selo legado errado (item 3, 12) foi re-checado no mesmo passe e
  // corrigido para 14 — a edição brasileira mais recente.
  const it3b = stRated.data.items.find((i) => i.id === 3);
  check("fillMissingBrRatings re-checa e corrige selo legado",
    it3b && it3b.ageRatingBr === 14 && it3b.ageRatingState === "ok", stRated.data.items);
  tmdbMock = null;

  // Classificação BR multi-fonte (TMDB + JustWatch ageCertification):
  // sem chave do TMDB, o JustWatch assume sozinho; concordando, as
  // duas fontes; discordando, o TMDB vence (edição mais recente).
  let jwAge = "18";
  jwMock = (body) => {
    const q = (body.variables && body.variables.searchTitlesFilter && body.variables.searchTitlesFilter.searchQuery) || "";
    if (q === "Clube da Luta") return { data: { searchTitles: { edges: [{ node: { id: "tm42409", objectType: "MOVIE",
      content: { title: "Clube de Combate", fullPath: "/br/filme/clube-da-luta", originalReleaseYear: 1999, ageCertification: jwAge, externalIds: { imdbId: "tt0137523" } },
      offers: [] } }] } } };
    return { data: { searchTitles: { edges: [] } } };
  };
  const brJwOnly = await callAction("fetchBrRating", { itemId: 1 });
  check("fetchBrRating sem TMDB usa o JustWatch (fonte registrada)",
    brJwOnly.data && brJwOnly.data.rating === 18 && brJwOnly.data.source === "justwatch", brJwOnly);
  tmdbMock = (url) => {
    if (url.indexOf("/configuration") >= 0) return {};
    const m = url.match(/\/find\/(tt\d+)/);
    if (m) return { movie_results: [{ id: m[1] === "tt0137523" ? 550 : 120 }], tv_results: [] };
    if (url.indexOf("/movie/550") >= 0) return { release_dates: { results: [{ iso_3166_1: "BR", release_dates: [{ certification: "18", release_date: "1999-10-15" }, { certification: "16", release_date: "2020-06-01" }] }] } };
    if (url.indexOf("/movie/120") >= 0) return { release_dates: { results: [{ iso_3166_1: "BR", release_dates: [{ certification: "12", release_date: "2002-01-01" }, { certification: "14", release_date: "2026-01-15" }] }] } };
    return {};
  };
  jwAge = "16";
  const brAgree = await callAction("fetchBrRating", { itemId: 1 });
  check("fetchBrRating com as fontes concordando registra tmdb+justwatch",
    brAgree.data && brAgree.data.rating === 16 && brAgree.data.source === "tmdb+justwatch", brAgree);
  jwAge = "18";
  const brDisagree = await callAction("fetchBrRating", { itemId: 1 });
  check("fetchBrRating com as fontes discordando: TMDB vence (edição mais recente)",
    brDisagree.data && brDisagree.data.rating === 16 && brDisagree.data.source === "tmdb", brDisagree);
  tmdbMock = null;
  jwMock = null;

  // Onde assistir (JustWatch): antes o APK só consultava o TMDB — sem
  // chave sincronizada no APK, ou sem imdbId no título, voltava vazio
  // e a seção ficava em "Não encontrei disponibilidade...". Agora há
  // o canal do JustWatch (GraphQL público, sem chave, direto do
  // aparelho), e o TMDB resolve o id por título+ano quando não há
  // imdbId. Nada é inventado: sem título identificado, volta vazio e
  // não grava cache.
  let jwCalls = 0;
  jwMock = (body) => {
    jwCalls++;
    const q = (body.variables && body.variables.searchTitlesFilter && body.variables.searchTitlesFilter.searchQuery) || "";
    if (q === "Clube da Luta") return { data: { searchTitles: { edges: [{ node: { id: "tm42409", objectType: "MOVIE",
      content: { title: "Clube de Combate", fullPath: "/br/filme/clube-da-luta", originalReleaseYear: 1999, externalIds: { imdbId: "tt0137523" } },
      offers: [{ monetizationType: "FLATRATE", package: { packageId: 8, clearName: "Netflix" } },
        { monetizationType: "FLATRATE", package: { packageId: 8, clearName: "Netflix" } },
        { monetizationType: "FLATRATE", package: { packageId: 119, clearName: "Amazon Prime Video" } },
        { monetizationType: "FLATRATE", package: { packageId: 2100, clearName: "Amazon Prime Video with Ads" } },
        { monetizationType: "RENT", package: { packageId: 2, clearName: "Apple TV Store" } }] } }] } } };
    return { data: { searchTitles: { edges: [] } } };
  };
  // A chave "TESTKEY" ficou no banco do sync, mas o TMDB está sem
  // mock (404) — o canal do TMDB falha e o JustWatch assume.
  const watch1 = await callAction("getWatchProviders", { itemId: 1 });
  check("onde assistir sem TMDB vem do JustWatch (assinatura + aluguel)",
    watch1.data && watch1.data.found === true
    && watch1.data.subscription.join(",") === "Netflix,Amazon Prime Video"
    && watch1.data.rent.join(",") === "Apple TV Store"
    && watch1.data.sourceUrl === "https://www.justwatch.com/br/filme/clube-da-luta", watch1);
  const watch1b = await callAction("getWatchProviders", { itemId: 1 });
  check("onde assistir usa o cache de 7 dias (sem nova chamada)",
    watch1b.data && watch1b.data.found === true && jwCalls === 1, { jwCalls });
  // TMDB respondendo vence o JustWatch (força a releitura).
  tmdbMock = (url) => {
    if (url.indexOf("/configuration") >= 0) return {};
    if (url.indexOf("/find/tt0137523") >= 0) return { movie_results: [{ id: 550 }], tv_results: [] };
    if (url.indexOf("/movie/550/watch/providers") >= 0) return { results: { BR: { flatrate: [{ provider_name: "HBO Max" }], link: "https://www.themoviedb.org/movie/550-clube-da-luta/watch" } } };
    return {};
  };
  const watchTmdb = await callAction("getWatchProviders", { itemId: 1, force: true });
  check("onde assistir prefere o TMDB quando ele responde",
    watchTmdb.data && watchTmdb.data.found === true
    && watchTmdb.data.subscription.join(",") === "HBO Max" && jwCalls === 1, watchTmdb);
  tmdbMock = null;
  // Sem título identificado no JustWatch, volta vazio e NÃO grava
  // cache — a próxima abertura tenta de novo.
  const watch2 = await callAction("getWatchProviders", { itemId: 2, force: true });
  check("onde assistir sem identificação volta vazio",
    watch2.data && watch2.data.found === false && watch2.data.subscription.length === 0, watch2);
  const callsBefore = jwCalls;
  await callAction("getWatchProviders", { itemId: 2 });
  check("vazio sem identificação não grava cache (tenta de novo)",
    jwCalls > callsBefore, { jwCalls, callsBefore });
  jwMock = null;

  // Mídia do detalhe sem chave: sem TMDB, filmes voltavam vazios e as
  // abas Imagens/Vídeo nem apareciam. O fallback resolve o trailer
  // oficial pelo título no Wikidata (P1651) com a mesma checagem
  // dupla (oEmbed + título casa com a obra) e imagens da Wikipédia.
  wikiMock = (url) => {
    if (url.indexOf("wbsearchentities") >= 0) return { search: [{ id: "Q184860" }] };
    if (url.indexOf("wbgetentities") >= 0) return { entities: { Q184860: { claims: { P1651: [{ mainsnak: { datavalue: { value: "SUXWAEX2jlg" } } }] } } } };
    if (url.indexOf("youtube.com/oembed") >= 0) return { title: "Fight Club | Official Trailer" };
    if (url.indexOf("wikipedia.org/w/api.php") >= 0) return { query: { pages: { 1: { title: "Clube da Luta", thumbnail: { source: "https://upload.wikimedia.org/fight-club.jpg" } } } } };
    return null;
  };
  const media1 = await callAction("getTitleMedia", { itemId: 1, lang: "pt" });
  check("getTitleMedia sem chave traz trailer verificado e imagem",
    media1.data && media1.data.trailers && media1.data.trailers.length === 1
    && media1.data.trailers[0].videoId === "SUXWAEX2jlg" && media1.data.trailers[0].label === "legendado"
    && media1.data.screenshots && media1.data.screenshots.length === 1
    && media1.data.screenshots[0].indexOf("upload.wikimedia.org") >= 0, media1.data);
  const media1b = await callAction("getTitleMedia", { itemId: 1, lang: "pt" });
  check("getTitleMedia sem chave usa o cache do fallback",
    media1b.data && media1b.data.trailers && media1b.data.trailers[0].videoId === "SUXWAEX2jlg", media1b.data);
  wikiMock = null;

  // Trailer, checagem tripla (2026-12-09): o P1651 REAL do Senhor dos
  // Anéis no Wikidata é o filme inteiro no YouTube Movies, e o título
  // do oEmbed dele nem tem a palavra "trailer" — a verificação antiga
  // descartava o único candidato e não sobrava trailer nenhum. E o
  // envoltório antigo só rodava o fallback com imagens E trailer
  // vazios juntos: com as imagens do TMDB presentes, o trailer vazio
  // voltava direto. O fallback agora roda sempre que não há trailer,
  // mesmo com imagens — e o filme inteiro tem que ser rejeitado.
  tmdbMock = (url) => {
    if (url.indexOf("/configuration") >= 0) return {};
    if (url.indexOf("/find/tt0120737") >= 0) return { movie_results: [{ id: 120 }], tv_results: [] };
    if (url.indexOf("/movie/120/images") >= 0) return { backdrops: [{ file_path: "/anel-bg.jpg" }] };
    if (url.indexOf("/movie/120/videos") >= 0) return { results: [] };
    return {};
  };
  wikiMock = (url) => {
    if (url.indexOf("wbsearchentities") >= 0) return { search: [{ id: "Q127367" }] };
    if (url.indexOf("wbgetentities") >= 0) return { entities: { Q127367: { claims: { P1651: [{ mainsnak: { datavalue: { value: "ct8VQ7sNhlQ" } } }] } } } };
    if (url.indexOf("youtube.com/oembed") >= 0) return { title: "The Lord of the Rings: The Fellowship of the Ring | Official Trailer", author_name: "YouTube Movies" };
    if (url.indexOf("wikipedia.org/w/api.php") >= 0) return { query: { pages: { 1: { title: "O Senhor dos Anéis", thumbnail: { source: "https://upload.wikimedia.org/anel.jpg" } } } } };
    return null;
  };
  const media2 = await callAction("getTitleMedia", { itemId: 2, lang: "pt" });
  check("com imagens do TMDB e sem trailer, o fallback roda mas o filme inteiro do YouTube Movies é rejeitado",
    media2.data && media2.data.trailers && media2.data.trailers.length === 0
    && media2.data.screenshots && media2.data.screenshots.length >= 1
    && media2.data.screenshots[0].indexOf("image.tmdb.org") >= 0, media2.data);
  // Trailer atestado do TMDB (type Trailer) vale mesmo quando o título
  // do YouTube é só o nome da obra, sem a palavra "trailer"; um
  // Featurette nunca vira trailer.
  tmdbMock = (url) => {
    if (url.indexOf("/configuration") >= 0) return {};
    if (url.indexOf("/find/tt0120737") >= 0) return { movie_results: [{ id: 120 }], tv_results: [] };
    if (url.indexOf("/movie/120/images") >= 0) return { backdrops: [{ file_path: "/anel-bg.jpg" }] };
    if (url.indexOf("/movie/120/videos") >= 0) return { results: [
      { site: "YouTube", key: "LOTRTRL1", name: "Official Trailer", type: "Trailer" },
      { site: "YouTube", key: "LOTRCLIP1", name: "Behind the Scenes", type: "Featurette" } ] };
    return {};
  };
  wikiMock = (url) => {
    if (url.indexOf("youtube.com/oembed") >= 0) return { title: "The Lord of the Rings: The Fellowship of the Ring", author_name: "Warner Bros. Pictures" };
    return null;
  };
  const media3 = await callAction("getTitleMedia", { itemId: 3, lang: "pt" });
  check("trailer atestado do TMDB vale sem a palavra trailer e Featurette não vira trailer",
    media3.data && media3.data.trailers && media3.data.trailers.length === 1
    && media3.data.trailers[0].videoId === "LOTRTRL1" && media3.data.trailers[0].label === "oficial", media3.data);
  // Checagem 3: miniatura morta derruba o trailer — ele não pode ser
  // servido como se estivesse no ar — e volta quando ela volta.
  thumbStatus = 404;
  const media3dead = await callAction("getTitleMedia", { itemId: 3, lang: "pt" });
  check("com a miniatura morta, o trailer é descartado em vez de servido",
    media3dead.data && media3dead.data.trailers && media3dead.data.trailers.length === 0, media3dead.data);
  thumbStatus = 200;
  const media3back = await callAction("getTitleMedia", { itemId: 3, lang: "pt" });
  check("com a miniatura de volta, o trailer volta na abertura seguinte",
    media3back.data && media3back.data.trailers && media3back.data.trailers.length === 1
    && media3back.data.trailers[0].videoId === "LOTRTRL1", media3back.data);
  tmdbMock = null;
  wikiMock = null;

  // Arte sem chave (pôster, fundo, backdrops, screenshots) — três
  // fontes em ordem: 1) TMDB (chave do usuário, coleta original);
  // 2) OMDb (chave pública compartilhada, pôster real com identidade
  // conferida); 3) Wikipédia (arquivo "poster" do artigo + stills
  // com o título da obra). Sem chave do TMDB, filmes ficavam sem
  // arte nenhuma no seletor e no fundo do detalhe.
  let omdbCalls = 0;
  omdbMock = (url) => {
    omdbCalls++;
    if (url.indexOf("tt0137523") >= 0 || url.indexOf("Fight%20Club") >= 0)
      return { Title: "Fight Club", Year: "1999", Poster: "https://m.media-amazon.com/images/fight-club-poster.jpg", imdbID: "tt0137523", Response: "True" };
    return { Response: "False", Error: "Movie not found!" };
  };
  wikiMock = (url) => {
    if (url.indexOf("prop=images") >= 0) {
      if (url.indexOf("Clube") >= 0 || url.indexOf("Fight") >= 0)
        return { query: { pages: { 1: { title: "Clube da Luta", images: [
          { title: "File:Fight Club poster.jpg" }, { title: "File:Fight Club fear center.jpg" },
          { title: "File:Brad Pitt at Incirlik2.jpg" }, { title: "File:Flag of the United States.svg" } ] } } } };
      return { query: { pages: { 2: { title: "O Senhor dos Anéis: A Sociedade do Anel", images: [] } } } };
    }
    if (url.indexOf("prop=imageinfo") >= 0)
      return { query: { pages: {
        10: { title: "File:Fight Club poster.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/fight-club-poster-wiki.jpg", url: "https://upload.wikimedia.org/fight-club-poster-wiki.jpg" }] },
        11: { title: "File:Fight Club fear center.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/fight-club-still.jpg" }] },
        12: { title: "File:Brad Pitt at Incirlik2.jpg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/brad-pitt.jpg" }] },
        13: { title: "File:Flag of the United States.svg", imageinfo: [{ thumburl: "https://upload.wikimedia.org/flag.svg" }] } } } };
    if (url.indexOf("prop=pageimages") >= 0) return { query: { pages: { 1: { title: "Clube da Luta" } } } };
    return null;
  };
  const art1 = await callAction("getArtOptions", { itemId: 1 });
  check("getArtOptions sem TMDB traz pôster do OMDb (fonte 2) e still da Wikipédia (fonte 3)",
    art1.data && art1.data.posters && art1.data.posters.length >= 2
    && art1.data.posters[0].url === "https://m.media-amazon.com/images/fight-club-poster.jpg"
    && art1.data.posters.some((p) => p.url === "https://upload.wikimedia.org/fight-club-poster-wiki.jpg")
    && art1.data.backdrops && art1.data.backdrops.length >= 1
    && art1.data.backdrops[0].url === "https://upload.wikimedia.org/fight-club-still.jpg"
    && art1.data.backdrops.every((b) => b.url.indexOf("brad-pitt") < 0 && b.url.indexOf("flag.svg") < 0), art1.data);
  const callsAfterArt = omdbCalls;
  const art1b = await callAction("getArtOptions", { itemId: 1 });
  check("getArtOptions sem chave usa o cache de arte de 7 dias (sem nova chamada ao OMDb)",
    art1b.data && art1b.data.posters && art1b.data.posters.length >= 2 && omdbCalls === callsAfterArt, { omdbCalls, callsAfterArt });
  const bd1 = await callAction("getBackdrop", { itemId: 1 });
  check("getBackdrop sem TMDB usa o still da Wikipédia como fundo",
    bd1.data && bd1.data.url === "https://upload.wikimedia.org/fight-club-still.jpg", bd1.data);
  const art2 = await callAction("getArtOptions", { itemId: 2 });
  check("getArtOptions sem fonte verificada não inventa arte",
    art2.data && art2.data.posters && art2.data.posters.length === 0
    && art2.data.backdrops && art2.data.backdrops.length === 0, art2.data);
  omdbMock = null;
  wikiMock = null;

  // Cartão da chave do Gemini some dos Ajustes quando a chave já está
  // salva (pedido do Daniel, 2026-12-09). A chave NÃO é embutida no
  // APK — ela é a chave pessoal do usuário, guardada só no aparelho
  // (localStorage lumiere-apk-v1). Sem chave salva, o campo continua
  // aparecendo para poder configurar (novo aparelho, outro usuário).
  function walkTexts(el, out) {
    if (!el) return;
    if (typeof el.textContent === "string" && el.textContent) out.push(el.textContent);
    (el.children || []).forEach(function (c) { walkTexts(c, out); });
  }
  check("nenhuma chave do Gemini embutida no APK", !/AIza[0-9A-Za-z_-]{10,}/.test(layerSrc), null);
  store.set("lumiere-apk-v1", JSON.stringify({ geminiApiKey: "chave-de-teste" }));
  const cardsWithKey = global.__lxApkBuildCards();
  const textsWithKey = []; walkTexts(cardsWithKey, textsWithKey);
  /* 17ª rodada: o cartão do banco de dados abre os cartões da camada;
     o status do Gemini vem logo depois dele. */
  check("com chave salva, Ajustes mostra só o status e esconde o campo da API",
    cardsWithKey.children[0].className === "lx-db-card"
    && cardsWithKey.children[1].className === "lx-gemini-status"
    && textsWithKey.join(" ").indexOf("configurada") >= 0
    && textsWithKey.join(" ").indexOf("Trocar chave") >= 0
    && cardsWithKey.children[2].style.display === "none", textsWithKey);
  const photoWithKey = await callAction("identifyFromPhoto", { mimeType: "image/jpeg", dataBase64: Buffer.from("x").toString("base64") });
  check("com chave salva, a identificação usa a chave guardada (não pede outra)",
    !!photoWithKey.error && /respondeu com erro/.test(photoWithKey.error) && !/adicione sua chave/.test(photoWithKey.error), photoWithKey);
  store.set("lumiere-apk-v1", JSON.stringify({}));
  const cardsNoKey = global.__lxApkBuildCards();
  const textsNoKey = []; walkTexts(cardsNoKey, textsNoKey);
  check("sem chave salva, o campo da API continua aparecendo nos Ajustes",
    cardsNoKey.children[0].className !== "lx-gemini-status"
    && cardsNoKey.children[0].style.display !== "none"
    && textsNoKey.join(" ").indexOf("Identificação por foto e vídeo") >= 0, textsNoKey);

  // ---- Update 2026-12-09 (2º commit): sombra, nomes, tipo da obra,
  // não detectados, busca, notificações, coleções e detecção ----
  // Sombreado com degradê desligado: cobre TODA a descrição na frente
  // do cartaz (título, ano, direção, roteiro, elenco, nota), não só o
  // título — a correção do Daniel depois do primeiro sombreado.
  check("sombreado cobre toda a descrição na frente do cartaz",
    global.__lxDetailShadow && global.__lxDetailShadow.applied() === true
    && global.document.head.children.some((el) => String(el.textContent || "").indexOf(".detail-art-text,.detail-art-text *") >= 0
      && String(el.textContent || "").indexOf("0 0 130px") >= 0
      && String(el.textContent || "").indexOf("border-radius:18px") >= 0
      && String(el.textContent || "").indexOf("radial-gradient") >= 0
      && String(el.textContent || "").indexOf("Notas dos sites") >= 0), null);
  // Nomes: a fonte devolve entidades HTML ("Shin&apos;ichiro") e o app
  // mostrava a entidade crua — o Watanabe do Cowboy Bebop.
  check("nomes: entidade HTML vira apóstrofo",
    global.__lxNames && global.__lxNames.clean("Shin&apos;ichiro Watanabe") === "Shin'ichiro Watanabe"
    && global.__lxNames.clean("A &amp; B") === "A & B"
    && global.__lxNames.clean("N/A") === null, null);
  check("nomes: lista limpa, sem N/A e sem duplicar",
    JSON.stringify(global.__lxNames.cleanList(["A &apos;B", "N/A", "A 'B"])) === JSON.stringify(["A 'B"]), null);
  // Tipo da obra: candidatos por tipo verificado.
  check("tipo: candidatos por tipo verificado",
    JSON.stringify(global.__lxKind.candidates("film")) === JSON.stringify(["film"])
    && JSON.stringify(global.__lxKind.candidates("series")) === JSON.stringify(["series"])
    && JSON.stringify(global.__lxKind.candidates("anime")) === JSON.stringify(["anime", "series"])
    && JSON.stringify(global.__lxKind.candidates("anime-movie")) === JSON.stringify(["film", "anime"]), null);
  // Tipo da obra: só as abas ativadas entram nas opções (2ª rodada).
  // Com Animes desativado, um anime episódico só pode ir para Séries.
  await callAction("updateSettings", { interests: ["film", "series"] });
  check("tipo: só abas ativadas aparecem nas opções",
    JSON.stringify(global.__lxKind.activeKinds()) === JSON.stringify(["film", "series"])
    && JSON.stringify(global.__lxKind.filterKinds(["anime", "series"])) === JSON.stringify(["series"])
    && JSON.stringify(global.__lxKind.filterKinds(["film", "anime"])) === JSON.stringify(["film"]), null);
  await callAction("updateSettings", { interests: ["film", "series", "anime"] });
  check("tipo: com tudo ativado, o filtro não tira nada",
    JSON.stringify(global.__lxKind.filterKinds(["anime", "series"])) === JSON.stringify(["anime", "series"]), null);
  // Busca: a supressão continua ligando/desligando (o detalhe em si
  // é testado mais abaixo, com o Voltar falso).
  // Importação: a varredura é agendada (debounce), não a cada mutação.
  check("importação: scan com debounce existe",
    typeof global.__lxImport.scanSoon === "function" && typeof global.__lxImport.watchdog === "function", null);
  // Coleções: trocar de exibição tem trava (clique duplo rápido não
  // troca no meio da troca) e volta para Lista.
  global.__lxColl.switchLayout("carrossel");
  check("coleções: trocar para Carrossel funciona",
    global.__lxColl.view().layout === "carrossel", global.__lxColl.view());
  global.__lxColl.switchLayout("pasta");
  check("coleções: trocar rápido em seguida funciona (trava removida na 3ª rodada)",
    global.__lxColl.view().layout === "pasta", global.__lxColl.view());
  global.__lxColl.switchLayout("lista");
  check("coleções: volta para Lista",
    global.__lxColl.view().layout === "lista", global.__lxColl.view());
  // Tamanho P/M/G no lugar do Pôster/Grade/Lista que não aplicava.
  global.__lxColl.switchSize("small");
  check("coleções: tamanho P aplica",
    global.__lxColl.view().size === "small", global.__lxColl.view());
  global.__lxColl.switchSize("large");
  check("coleções: tamanho G aplica",
    global.__lxColl.view().size === "large", global.__lxColl.view());
  global.__lxColl.switchSize("medium");
  check("coleções: tamanho M volta ao padrão",
    global.__lxColl.view().size === "medium", global.__lxColl.view());
  /* dev69/1.0.3: Pasta/Carrossel dos cartões guardados nascem na
     fonte; o CSS de tamanho da camada vale só para as sugestões. */
  check("coleções: CSS de tamanho e carrossel só nas sugestões (sem zoom gigante)",
    global.document.head.children.some((el) => String(el.textContent || "").indexOf(".lx-layout-pasta.lx-coll-size-small .lx-sugg-list") >= 0
      && String(el.textContent || "").indexOf("repeat(4") >= 0
      && String(el.textContent || "").indexOf(".lx-layout-carrossel.lx-coll-size-small .lx-sugg-car") >= 0), null);
  const ndMerge = global.__lxImport.merge;
  const m1 = ndMerge({ items: [], dismissed: [] }, ["filmografia Tarantino", "Saga Alien"]);
  check("não detectados: merge soma as linhas novas",
    m1.items.length === 2 && m1.items[0].raw === "filmografia Tarantino", m1);
  const m2 = ndMerge({ items: [{ raw: "filmografia Tarantino", found: false }, { raw: "Saga Alien", found: true }], dismissed: [] }, ["Saga Alien"]);
  check("não detectados: linha detectada some, a marcada como achada fica",
    m2.items.length === 1 && m2.items[0].raw === "Saga Alien" && m2.items[0].found === true, m2);
  const m3 = ndMerge({ items: [], dismissed: ["Saga Alien"] }, ["Saga Alien"]);
  check("não detectados: linha dispensada não volta no merge", m3.items.length === 0, m3);
  // Detecção de coleções: sobrenome e nome desambiguado.
  check("detecção: sobrenome e nome desambiguado",
    global.__lxConcepts.fold("Quentin Tarantino") === "quentin tarantino"
    && global.__lxConcepts.surname("Quentin Tarantino") === "tarantino"
    && global.__lxConcepts.disambiguatedName("Alien", "Ridley Scott") === "Alien de Ridley Scott", null);
  // Notificações: 2,5 s (não 6 s) e só encurta o aviso descartável.
  // (1 s na 3ª rodada; 1,5 s na 5ª; 2,5 s embaixo na 6ª rodada, pela
  // pesquisa de design — o aviso não pode atrapalhar o uso.)
  check("notificação dura 2,5 s (6ª rodada)",
    global.__lxToast && global.__lxToast.durationMs === 2500 && global.__lxToast.outMs === 350, null);
  const fakeBanner = (text, hasProgress, hasPulse, hasX) => ({
    textContent: text,
    querySelectorAll: (sel) => {
      if (sel === '[role="progressbar"]') return hasProgress ? [{}] : [];
      if (sel === ".animate-pulse") return hasPulse ? [{}] : [];
      return [];
    },
    querySelector: (sel) => (hasX && (sel.indexOf("Dispensar aviso") >= 0 || sel.indexOf("Dismiss notice") >= 0) ? {} : null),
  });
  check("notificação: encurta o aviso normal",
    global.__lxToast.shouldShorten(fakeBanner("Naruto adicionado ao catálogo", false, false, true)) === true, null);
  check("notificação: não encurta o aviso do backup pronto",
    global.__lxToast.shouldShorten(fakeBanner("Backup automático pronto para enviar", false, false, true)) === false, null);
  check("notificação: não encurta aviso de trabalho em andamento",
    global.__lxToast.shouldShorten(fakeBanner("Buscando…", true, false, true)) === false, null);
  // Busca: supressão da telinha depois do Adicionar.
  check("busca: supressão começa desligada", global.__lxSearch.isArmed() === false, null);
  global.__lxSearch.arm();
  check("busca: arm() liga a supressão", global.__lxSearch.isArmed() === true, null);
  const catDetailBtn = { textContent: "← Voltar",
    parentElement: { textContent: "Assistir em breve · Assistido", parentElement: null },
    clicked: false, click: function () { this.clicked = true; } };
  check("busca: detalhe do catálogo é reconhecível",
    global.__lxSearch.isCatalogDetail(catDetailBtn) === true, null);
  const suggDetailBtn = { textContent: "← Voltar",
    parentElement: { textContent: "Adicionar ao catálogo", parentElement: null },
    clicked: false, click: function () { this.clicked = true; } };
  check("busca: prévia da sugestão não é confundida com detalhe do catálogo",
    global.__lxSearch.isCatalogDetail(suggDetailBtn) === false, null);
  const docQSA2 = global.document.querySelectorAll;
  global.document.querySelectorAll = (sel) => (sel === 'button[aria-label="Voltar"]' ? [catDetailBtn] : []);
  check("busca: fechar o detalhe do catálogo clica o Voltar",
    global.__lxSearch.closeDetail() === true && catDetailBtn.clicked === true, { clicked: catDetailBtn.clicked });
  global.document.querySelectorAll = docQSA2;
  global.document.querySelectorAll = (sel) => (sel === 'button[aria-label="Voltar"]' ? [catDetailBtn] : []);
  check("busca: detalhe do catálogo presente é detectável",
    global.__lxSearch.detailPresent() === true, null);
  global.document.querySelectorAll = docQSA2;
  // 3ª rodada: a telinha abre DEPOIS do clique — não desarmar antes.
  global.__lxSearch.arm();
  global.document.querySelectorAll = () => [];
  global.__lxSearch.suppressCheck();
  check("busca: telinha ainda não abriu não desarma a supressão",
    global.__lxSearch.isArmed() === true, null);
  catDetailBtn.clicked = false;
  global.document.querySelectorAll = (sel) => (sel === 'button[aria-label="Voltar"]' ? [catDetailBtn] : []);
  global.__lxSearch.suppressCheck();
  check("busca: telinha aberta é fechada e a supressão continua armada",
    catDetailBtn.clicked === true && global.__lxSearch.seenDetail() === true && global.__lxSearch.isArmed() === true, null);
  global.document.querySelectorAll = () => [];
  global.__lxSearch.suppressCheck();
  check("busca: depois de ver e fechar a telinha, desarma",
    global.__lxSearch.isArmed() === false, null);
  global.document.querySelectorAll = docQSA2;
  // Tag da busca (4ª rodada — o crash): a correção antiga reescrevia
  // o textContent do botão "Ver detalhes" do React — apagava os filhos
  // (ano, tipo, "ver detalhes") e o React crachava ao reconciliar a
  // linha na próxima tecla. Agora só o nó de texto do tipo muda, e o
  // título vem do aria-label (o nome da obra pode conter "Anime").
  function fakeTextNode(v) { return { nodeType: 3, nodeValue: v }; }
  function fakeSearchRow() {
    const kindNode = fakeTextNode("Filme");
    const yearNode = fakeTextNode("1999");
    const sepNode = fakeTextNode(" · ");
    const goldSpan = { nodeType: 1, textContent: " · ver detalhes" };
    const detailBtn = {
      tagName: "BUTTON", textContent: "1999 · Filme · ver detalhes",
      childNodes: [yearNode, sepNode, kindNode, goldSpan],
      getAttribute: (k) => (k === "aria-label" ? "Ver detalhes de One Piece" : null),
      querySelectorAll: () => [],
    };
    const coverBtn = { tagName: "BUTTON", textContent: "",
      getAttribute: (k) => (k === "aria-label" ? "Ver detalhes de One Piece" : null) };
    const row = {
      tagName: "LI", className: "tile-press",
      querySelectorAll: (sel) => (sel === 'button[aria-label^="Ver detalhes"]' ? [coverBtn, detailBtn] : []),
    };
    return { row, detailBtn, kindNode, yearNode, sepNode, goldSpan };
  }
  const sr = fakeSearchRow();
  const docQSA3 = global.document.querySelectorAll;
  global.document.querySelectorAll = (sel) => (sel === "li.tile-press" ? [sr.row] : []);
  global.__lxSearch.setTrueKind("One Piece", "Série");
  global.__lxSearch.fixTags();
  check("busca: tag mostra o tipo de verdade (One Piece na aba Filmes vira Série)",
    sr.kindNode.nodeValue === "Série" && sr.yearNode.nodeValue === "1999" && sr.sepNode.nodeValue === " · "
    && sr.detailBtn.childNodes.length === 4 && sr.detailBtn.childNodes[3] === sr.goldSpan,
    { kind: sr.kindNode.nodeValue, kids: sr.detailBtn.childNodes.length });
  global.document.querySelectorAll = docQSA3;
  // Busca: o envoltório não espera mais a verificação de tipo (rede)
  // para devolver as sugestões — a verificação roda em segundo plano.
  check("busca: sugestões voltam sem esperar a verificação de tipo",
    layerSrc.includes("/* Em segundo plano: não atrasa as sugestões. */")
    && !layerSrc.includes('LX_SEARCH_TRUE_KIND[lxFold(sg.title) + "|"'), null);
  // 5ª rodada — busca congelando (a 4ª rodada dizia ter resolvido,
  // mas o app continuava congelando nas primeiras letras e ao clicar
  // em importar/pesquisar). Causa-raiz: recursão infinita no
  // searchTitles — os dois envoltórios da camada fechavam sobre a
  // MESMA variável (var lxOrigSearchTitles, içado para o IIFE) e o
  // primeiro passava a chamar a si mesmo por microtasks, sem nunca
  // resolver. Nenhum teste chamava searchTitles — por isso os 191
  // checks passavam com o bug dentro. Estes testes chamam de verdade,
  // com as fontes respondendo vazias (o pior caso: nada no dicionário
  // nem no catálogo para a query).
  const savedWikiSearch = wikiMock, savedOmdbSearch = omdbMock, savedTvmazeSearch = tvmazeMock;
  let netCalls = 0;
  wikiMock = (url) => {
    netCalls++;
    if (url.indexOf("query.wikidata.org/sparql") >= 0) return { results: { bindings: [] } };
    if (url.indexOf("wbsearchentities") >= 0) return { search: [] };
    if (url.indexOf("wbgetentities") >= 0) return { entities: {} };
    if (url.indexOf("opensearch") >= 0) return ["", [], [], []];
    if (url.indexOf("list=search") >= 0) return { query: { search: [] } };
    if (url.indexOf("prop=pageprops") >= 0) return { query: { pages: {} } };
    return null;
  };
  omdbMock = (url) => { netCalls++; return { Response: "False", Error: "Movie not found!" }; };
  tvmazeMock = (url) => { netCalls++; return []; };
  const searchTimeout = (ms) => new Promise((res) => setTimeout(() => res("TIMEOUT"), ms));
  const oneSearch = await Promise.race([
    callAction("searchTitles", { query: "clube da luta", kind: "film", lang: "pt", phase: "fast" }),
    searchTimeout(10000),
  ]);
  check("busca: searchTitles resolve (sem recursão infinita) e acha o catálogo",
    oneSearch !== "TIMEOUT" && !!oneSearch.data && Array.isArray(oneSearch.data.suggestions)
    && oneSearch.data.suggestions.some((s) => s.title === "Clube da Luta"),
    oneSearch === "TIMEOUT" ? "TIMEOUT" : (oneSearch.data && oneSearch.data.suggestions.length));
  // Escrita do cache em lote: durante a rajada de uma busca, nenhuma
  // escrita síncrona do banco inteiro no localStorage (antes eram
  // ~10 por busca, vezes 2 fases por tecla — I/O em disco na thread
  // principal do WebView). O descarregamento vem depois, de uma vez.
  let dbWrites = 0;
  const origSetItem = global.localStorage.setItem;
  global.localStorage.setItem = (k, v) => { if (k === "lumiere-apk-db-v1") dbWrites++; return origSetItem(k, v); };
  await callAction("searchTitles", { query: "breaking bad", kind: "series", lang: "pt", phase: "fast" });
  const writesDuringBurst = dbWrites;
  await new Promise((res) => setTimeout(res, 700));
  global.localStorage.setItem = origSetItem;
  check("busca: nenhuma escrita síncrona do banco durante a busca (cache em lote)",
    writesDuringBurst === 0 && dbWrites <= 2, { writesDuringBurst, dbWrites });
  // Fases da busca (17ª rodada, build do banco): a fase rápida é
  // rápida de verdade (catálogo + banco local, sem rajada ao vivo) e
  // a completa roda a busca inteligente inteira. Elas NÃO compartilham
  // mais a promessa — se compartilhassem, a busca nunca refinaria.
  // O dedupe continua valendo para chamadas idênticas da mesma fase.
  netCalls = 0;
  await callAction("searchTitles", { query: "o senhor dos aneis", kind: "film", lang: "pt", phase: "fast" });
  const callsFast = netCalls;
  netCalls = 0;
  const pair = await Promise.race([
    Promise.all([
      callAction("searchTitles", { query: "o senhor dos aneis", kind: "film", lang: "pt", phase: "fast" }),
      callAction("searchTitles", { query: "o senhor dos aneis", kind: "film", lang: "pt", phase: "refine" }),
    ]),
    searchTimeout(10000),
  ]);
  check("busca: fase rápida sem rajada ao vivo e refine completa (sem dobrar)",
    pair !== "TIMEOUT" && Array.isArray(pair) && pair.length === 2
    && callsFast <= 2 && netCalls > callsFast, { callsFast, callsPair: netCalls });
  // Importação: a linha é pesquisada do mesmo jeito que a busca — o
  // clique em importar/pesquisar também travava pela mesma recursão.
  netCalls = 0;
  const impSearch = await Promise.race([
    callAction("searchTitles", { query: "o poderoso chefao", kind: "film", lang: "pt" }),
    searchTimeout(10000),
  ]);
  check("busca: pesquisa da importação resolve sem travar",
    impSearch !== "TIMEOUT" && !!impSearch.data && Array.isArray(impSearch.data.suggestions), impSearch === "TIMEOUT" ? "TIMEOUT" : netCalls);
  wikiMock = savedWikiSearch; omdbMock = savedOmdbSearch; tvmazeMock = savedTvmazeSearch;
  // Toque longo: balão maior e sem o menu nativo roubando o gesto.
  check("toque longo: balão com letras e ícones maiores, sem menu nativo no pôster",
    layerSrc.includes(".lx-lp-wrap button{display:flex;width:100%;align-items:center;gap:12px")
    && layerSrc.includes("font-size:16px")
    && layerSrc.includes(".lx-lp-wrap button .lx-lp-ic{width:28px")
    && layerSrc.includes("font-size:19px")
    && layerSrc.includes("-webkit-touch-callout:none")
    && layerSrc.includes("LX_LP_START_AT"), null);
  // Notificação: o segundo aviso (mesmo nó, outro texto — ou o mesmo
  // texto repetido) recomeça o 1 s e a barrinha, sem herdar o fim do
  // primeiro; a entrada é 0,35 s (não 0,7 s de um aviso de 1 s).
  check("notificação: entrada curta e recomeço por aviso novo",
    layerSrc.includes("lxToastIn .35s") && layerSrc.includes("LX_TOAST_TEXT")
    && layerSrc.includes("LX_TOAST_HIDE_TIMER"), null);
  // 6ª rodada — notificação: 2,5 s embaixo (acima da tab bar), sem
  // piscar, dispensável com swipe. A piscada: depois de escondido, a
  // varredura tratava o aviso como novo e o trazia de volta a cada
  // 700 ms. O aviso da camada (toque longo) agora também nasce
  // embaixo, como o do app.
  const toastBar = { className: "lx-toast-bar", parentElement: null };
  const fakeToastBanner = {
    className: "view-enter fixed inset-x-0 top-0 z-40 px-3 pt-safe",
    textContent: "Filme adicionado ao catálogo",
    style: {},
    children: [],
    querySelectorAll: (sel) => {
      if (sel === '[role="progressbar"]') return [];
      if (sel === ".animate-pulse") return [];
      return [];
    },
    querySelector: (sel) => {
      if (sel === ".lx-toast-bar") return fakeToastBanner.children.indexOf(toastBar) >= 0 ? toastBar : null;
      if (sel.indexOf("Dispensar aviso") >= 0 || sel.indexOf("Dismiss notice") >= 0) return fakeToastX;
      return null;
    },
    appendChild: (c) => { fakeToastBanner.children.push(c); c.parentElement = fakeToastBanner; return c; },
    removeChild: (c) => { const i = fakeToastBanner.children.indexOf(c); if (i >= 0) fakeToastBanner.children.splice(i, 1); return c; },
  };
  const fakeToastX = { parentElement: fakeToastBanner, getAttribute: () => null, click: function () {} };
  const docQS6 = global.document.querySelector;
  global.document.querySelector = (sel) => (sel.indexOf("Dispensar aviso") >= 0 || sel.indexOf("Dismiss notice") >= 0 ? fakeToastX : null);
  global.__lxToast.scan();
  check("notificação: aviso novo ganha a entrada, a barrinha de 2,5 s e a âncora embaixo",
    fakeToastBanner.className.indexOf("lx-toast-anim") >= 0
    && fakeToastBanner.className.indexOf("lx-toast-bottom") >= 0
    && fakeToastBanner.children.some((c) => c.className === "lx-toast-bar")
    && global.__lxToast.durationMs === 2500, fakeToastBanner.className);
  global.__lxToast.hideVisual(fakeToastBanner);
  global.__lxToast.scan();
  check("notificação: aviso escondido não volta na varredura seguinte (sem piscar)",
    fakeToastBanner.className.indexOf("lx-toast-out") >= 0, fakeToastBanner.className);
  global.document.querySelector = docQS6;
  check("notificação: aviso da camada nasce embaixo (acima da tab bar)",
    layerSrc.includes(".lx-lp-toast{position:fixed;left:50%;top:auto;bottom:78px") && layerSrc.includes("lxToastPlace(t)"), null);
  // 5ª rodada — pré-aquecimento da primeira abertura do detalhe:
  // decodifica os pôsteres visíveis e monta as camadas do herói fora
  // da tela, para a primeira abertura não dar a mini travadinha.
  // 10ª rodada: sem nenhum pôster na grade ainda, o aquecimento
  // retorna false (não marca como feito) para as tentativas de 2 em
  // 2 s tentarem de novo — por isso o teste entrega um pôster ao
  // querySelectorAll (o harness aqui o deixa sempre vazio).
  const warmTile = global.document.createElement("button");
  warmTile.className = "tile-press";
  const warmImg = global.document.createElement("img");
  warmImg.src = "https://example.com/poster-aquecimento.jpg";
  warmTile.appendChild(warmImg);
  global.document.body.appendChild(warmTile);
  const docQSAWarm = global.document.querySelectorAll;
  global.document.querySelectorAll = (sel) => (sel === ".tile-press img" ? [warmImg] : []);
  check("pré-aquecimento: existe e roda sem travar (sem detalhe aberto)",
    typeof global.__lxWarmup === "object" && typeof global.__lxWarmup.run === "function"
    && global.__lxWarmup.run() === true && global.__lxWarmup.done() === true, null);
  global.document.querySelectorAll = docQSAWarm;
  // Não detectados: barra em 100% não é mais "ocupado" — as linhas da
  // caixa passam a contar quando a detecção termina.
  const docQSA4 = global.document.querySelectorAll;
  global.document.querySelectorAll = (sel) => {
    if (sel === '[role="progressbar"]') return [{ getAttribute: () => "100" }];
    return [];
  };
  check("não detectados: barra em 100% não trava o botão", global.__lxImport.isBusy() === false, null);
  global.document.querySelectorAll = (sel) => {
    if (sel === '[role="progressbar"]') return [{ getAttribute: () => "45" }];
    return [];
  };
  check("não detectados: barra no meio continua ocupado", global.__lxImport.isBusy() === true, null);
  global.document.querySelectorAll = docQSA4;
  // Coleções: P/M/G na Lista (grade interna pela classe da seção +
  // densidade da linha), rede de segurança do zoom gigante, botões
  // ✓/✕/✎ menores (38 px) e cada um com a sua coleção (IIFE).
  check("coleções: P/M/G vale na Lista e o fundo do Carrossel não volta",
    layerSrc.includes(".lx-coll-size-small .lx-coll-card div.grid")
    && layerSrc.includes(".lx-layout-lista.lx-coll-size-small .lx-coll-card .collection-name")
    && layerSrc.includes(".lx-layout-lista .lx-car-bg,.lx-layout-lista .lx-folder{display:none !important}")
    && layerSrc.includes("width:38px;height:38px")
    && layerSrc.includes("(function (key, name, auto, header, card)"), null);
  // Estatística: com Animes desabilitado, a linha "No total:" não fala
  // de anime — e os nós de texto continuam lá (só o dado some).
  await callAction("updateSettings", { interests: ["film", "series"] });
  const statNodes = [fakeTextNode("No total: "), fakeTextNode("2h"), fakeTextNode(" · "),
    fakeTextNode("3"), fakeTextNode(" filmes · "), fakeTextNode("1"), fakeTextNode(" séries · "),
    fakeTextNode("2"), fakeTextNode(" animes · "), fakeTextNode("5"), fakeTextNode(" episódios. As horas somam.")];
  const statP = {
    textContent: "No total: 2h · 3 filmes · 1 séries · 2 animes · 5 episódios. As horas somam.",
    childNodes: statNodes,
  };
  const statDlg = { querySelectorAll: (sel) => (sel === "p" ? [statP] : []) };
  const docQS5 = global.document.querySelector;
  const docQSA5 = global.document.querySelectorAll;
  global.document.querySelector = (sel) => (sel === 'div[aria-label="Estatísticas"]' ? statDlg : null);
  global.document.querySelectorAll = (sel) => (sel === "div.contents" ? [] : []);
  global.__lxStats.scan();
  check("estatística: sem a aba Animes, a linha não fala de anime (nós intactos)",
    statNodes[7].nodeValue === "" && statNodes[8].nodeValue === ""
    && statNodes[3].nodeValue === "3" && statNodes[4].nodeValue === " filmes · "
    && statNodes[5].nodeValue === "1" && statNodes[6].nodeValue === " séries · "
    && statNodes[9].nodeValue === "5" && statP.childNodes.length === 11,
    statNodes.map((n) => n.nodeValue));
  // Retrospectiva: a linha da grade de anime some; a de filmes fica.
  const rowAnime = { textContent: "2animes", style: {} };
  const rowFilme = { textContent: "3filmes", style: {} };
  global.document.querySelectorAll = (sel) => (sel === "div.contents" ? [rowAnime, rowFilme] : []);
  global.__lxStats.scan();
  check("estatística: na retrospectiva, a linha de anime some e a de filmes fica",
    rowAnime.style.display === "none" && rowFilme.style.display === "", { anime: rowAnime.style.display, filme: rowFilme.style.display });
  global.document.querySelector = docQS5;
  global.document.querySelectorAll = docQSA5;
  await callAction("updateSettings", { interests: ["film", "series", "anime"] });
  // Coleções: filtro com os 5 tipos marcados por padrão e Lista como padrão.
  check("coleções: 5 tipos visíveis por padrão",
    (() => { const v = global.__lxColl.types().visible;
      return v.filmografia && v.saga && v.universo && v.tema && v.decada
        && !v.estudio && !v.pais && !v.premio && !v.adaptacao && !v.formato; })(), global.__lxColl.types().visible);
  check("coleções: exibição padrão é Lista com tamanho M",
    global.__lxColl.view().layout === "lista" && global.__lxColl.view().size === "medium", global.__lxColl.view());
  // OMDb mock para os testes de tipo/nomes/coleções.
  const savedOmdbMock = omdbMock;
  omdbMock = (url) => {
    const m = /[?&]i=(tt\d+)/.exec(url);
    const id = m ? m[1] : null;
    const base = { Response: "True", Rated: "N/A", Metascore: "N/A", imdbRating: "8.9", imdbVotes: "1000", Ratings: [{ Source: "Internet Movie Database", Value: "8.9/10" }] };
    if (id === "tt0110912") return Object.assign({}, base, { Title: "Pulp Fiction", Year: "1994", Runtime: "154 min", Genre: "Crime, Drama", Director: "Quentin Tarantino", Writer: "Quentin Tarantino", Actors: "John Travolta, Samuel L. Jackson", Plot: "Test.", Language: "English", Country: "United States", Awards: "Won 1 Oscar. 10 wins.", Poster: "N/A", imdbID: id, Type: "movie" });
    if (id === "tt0409591") return Object.assign({}, base, { Title: "Naruto", Year: "2002–2007", Runtime: "23 min", Genre: "Animation, Action, Adventure", Director: "Hayato Date", Writer: "Masashi Kishimoto", Actors: "Junko Takeuchi", Plot: "Test.", Language: "Japanese", Country: "Japan", Awards: "N/A", Poster: "N/A", imdbID: id, Type: "series" });
    if (id === "tt0111161") return Object.assign({}, base, { Title: "Um Sonho de Liberdade", Year: "1994", Runtime: "142 min", Genre: "Drama", Director: "Frank Darabont", Writer: "Stephen King, Frank Darabont", Actors: "Tim Robbins, Morgan Freeman", Plot: "Test.", Language: "English", Country: "United States", Awards: "Nominated for 7 Oscars.", Poster: "N/A", imdbID: id, Type: "movie" });
    if (id === "tt9999999") return Object.assign({}, base, { Title: "Filme Teste", Year: "2020", Runtime: "100 min", Genre: "Drama", Director: "Agnès Varda", Writer: "Jean-Luc Godard &amp; François Truffaut", Actors: "Ator Teste", Plot: "Test.", Language: "French", Country: "France", Awards: "N/A", Poster: "N/A", imdbID: id, Type: "movie" });
    if (id === "tt0120737") return Object.assign({}, base, { Title: "O Senhor dos Anéis: A Sociedade do Anel", Year: "2001", Runtime: "178 min", Genre: "Adventure, Drama, Fantasy", Director: "Peter Jackson", Writer: "J.R.R. Tolkien", Actors: "Elijah Wood", Plot: "Test.", Language: "English", Country: "New Zealand", Awards: "Won 4 Oscars.", Poster: "N/A", imdbID: id, Type: "movie" });
    if (id === "tt0167261") return Object.assign({}, base, { Title: "O Senhor dos Anéis: As Duas Torres", Year: "2002", Runtime: "179 min", Genre: "Adventure, Drama, Fantasy", Director: "Peter Jackson", Writer: "J.R.R. Tolkien", Actors: "Elijah Wood", Plot: "Test.", Language: "English", Country: "New Zealand", Awards: "Won 2 Oscars.", Poster: "N/A", imdbID: id, Type: "movie" });
    if (id === "tt0167260") return Object.assign({}, base, { Title: "O Senhor dos Anéis: O Retorno do Rei", Year: "2003", Runtime: "201 min", Genre: "Adventure, Drama, Fantasy", Director: "Peter Jackson", Writer: "J.R.R. Tolkien", Actors: "Elijah Wood", Plot: "Test.", Language: "English", Country: "New Zealand", Awards: "Won 11 Oscars.", Poster: "N/A", imdbID: id, Type: "movie" });
    return null;
  };
  // Verificação do tipo direto na fonte.
  check("tipo: filme verificado como filme",
    (await global.__lxKind.verify({ kind: "film", imdbId: "tt0110912" })) === "film", null);
  check("tipo: Naruto verificado como anime (não filme)",
    (await global.__lxKind.verify({ kind: "film", imdbId: "tt0409591" })) === "anime", null);
  // Verificação com cache (4ª rodada — busca travando): cada tecla
  // verificava as mesmas sugestões de novo, com idas à rede. A segunda
  // verificação do mesmo imdbId não pode ir à rede outra vez.
  let kindCacheCalls = 0;
  const prevOmdb = omdbMock;
  omdbMock = (url) => { kindCacheCalls++; return prevOmdb(url); };
  check("tipo: verificação do mesmo imdbId usa o cache (1 ida à rede)",
    (await global.__lxKind.verify({ kind: "film", imdbId: "tt0111161" })) === "film"
    && (await global.__lxKind.verify({ kind: "film", imdbId: "tt0111161" })) === "film"
    && kindCacheCalls === 1, { calls: kindCacheCalls });
  omdbMock = prevOmdb;
  // Filme de verdade entra normal na aba Filmes — e o nome com entidade
  // HTML é gravado limpo (o caso do Watanabe, com filme para não cair
  // no balão de escolha de tipo).
  const testFilm = await callAction("addFromSearch", { kind: "film", imdbId: "tt9999999", displayTitle: null });
  check("nomes: escritor com entidade HTML é gravado limpo",
    !!testFilm.data && !!testFilm.data.item
    && JSON.stringify(testFilm.data.item.writers) === JSON.stringify(["Jean-Luc Godard & François Truffaut"]), testFilm);
  // Episódico na importação em massa: não entra como filme — vira dúvida
  // para o balão (rejeita, a linha fica como encontrada).
  global.__lxKind.setBulk(true);
  const narutoBulk = await callAction("addFromSearch", { kind: "film", imdbId: "tt0409591", displayTitle: "Naruto" });
  check("tipo: Naruto em massa não entra como filme (vira dúvida)",
    !!narutoBulk.error && /lx-kind-doubt/.test(narutoBulk.error)
    && global.__lxKind.doubts().some((d) => d.imdbId === "tt0409591" && d.verifiedKind === "anime"
      && JSON.stringify(d.candidates) === JSON.stringify(["anime", "series"])), narutoBulk);
  global.__lxKind.setBulk(false);
  // Decisão lembrada: depois de escolher Anime, adicionar de novo usa a
  // decisão sem perguntar outra vez.
  global.__lxKind.remember({ imdbId: "tt0409591" }, ["anime"]);
  const narutoAgain = await callAction("addFromSearch", { kind: "film", imdbId: "tt0409591", displayTitle: "Naruto" });
  check("tipo: decisão lembrada instala no lugar certo sem perguntar",
    !!narutoAgain.data && !!narutoAgain.data.item && narutoAgain.data.item.kind === "anime", narutoAgain);
  // Sobrenome: "filmografia Tarantino" resolve para Quentin Tarantino.
  const savedTvmazeMock = tvmazeMock;
  tvmazeMock = (url) => {
    if (url.indexOf("search/people") >= 0) return [{ person: { id: 1, name: "Quentin Tarantino" } }];
    if (url.indexOf("people/1/castcredits") >= 0) return [{ _embedded: { show: { id: 1, name: "Pulp Fiction", premiered: "1994-10-14", genres: ["Crime"], rating: { average: 8.9 }, type: "Scripted", status: "Ended", externals: { imdb: "tt0110912" }, image: { medium: null, original: null }, network: null, webChannel: null } } }];
    if (url.indexOf("people/1/crewcredits") >= 0) return [];
    return null;
  };
  const tarantino = await callAction("expandConcept", { concept: "filmography", subject: "Tarantino", kind: "film", lang: "pt" });
  check("detecção: filmografia Tarantino resolve o sobrenome",
    !!tarantino.data && Array.isArray(tarantino.data.suggestions) && tarantino.data.suggestions.length === 1
    && tarantino.data.suggestions[0].title === "Pulp Fiction", tarantino);
  tvmazeMock = savedTvmazeMock;
  // Coleções: apagar arquiva para o restauro, e materializar cria a coleção.
  const made = await callAction("createCollection", { name: "Teste Arquivo", kind: "saga", itemIds: [1] });
  const madeId = made.data && made.data.id;
  check("coleções: criar coleção funciona", !!madeId, made);
  const del = await callAction("deleteCollection", { id: madeId });
  check("coleções: apagar arquiva para restaurar depois",
    !!del.data && global.__lxColl.restoreList().some((r) => r.kind === "deleted" && r.name === "Teste Arquivo"), global.__lxColl.restoreList());
  const matId = global.__lxColl.materialize("universo", "Alien", "saga", [1]);
  const stAfterMat = await callAction("getState", {});
  check("coleções: materializar cria a coleção sugerida",
    !!matId && stAfterMat.data && stAfterMat.data.collections.some((c) => c.name === "Alien"), stAfterMat.data && stAfterMat.data.collections);
  await callAction("deleteCollection", { id: matId });
  // 5ª rodada — coleções: só o ✕ funcionava; o ✓ e o ✎ pareciam não
  // ser clicáveis porque o toque não mudava nada visível (o ✓ só
  // salvava, sem acender nada; o ✎ criava a coleção mas o cartão
  // automático ficava na tela). O teste monta dois cartões
  // automáticos, roda a varredura e clica nos botões de verdade.
  // 14ª rodada Dev: o ✓ virou o aceitar de verdade (materializa na
  // hora) e o ✎ saiu da camada — pendente = só OK + X.
  function fakeCollEl(tag, cls, text) {
    const el = {
      tagName: (tag || "div").toUpperCase(), className: cls || "", textContent: text || "",
      style: {}, children: [], parentElement: null, _attrs: {}, _listeners: {},
      setAttribute: function (k, v) { this._attrs[k] = String(v); },
      getAttribute: function (k) { return k in this._attrs ? this._attrs[k] : null; },
      addEventListener: function (t, fn) { (this._listeners[t] = this._listeners[t] || []).push(fn); },
      click: function () { const ev = { stopPropagation: function () {}, preventDefault: function () {}, target: this }; (this._listeners.click || []).slice().forEach((fn) => fn(ev)); },
      appendChild: function (c) { this.children.push(c); c.parentElement = this; return c; },
      insertBefore: function (c, ref) { const i = ref ? this.children.indexOf(ref) : -1; if (i >= 0) this.children.splice(i, 0, c); else this.children.push(c); c.parentElement = this; return c; },
      removeChild: function (c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentElement = null; return c; },
      closest: function () { return null; },
      querySelector: function (sel) { const all = this.querySelectorAll(sel); return all.length ? all[0] : null; },
      querySelectorAll: function (sel) {
        const out = [];
        const parts = String(sel || "").split(",").map((s) => s.trim()).filter(Boolean);
        function matchOne(node, part) {
          const m = part.match(/^([a-zA-Z][a-zA-Z0-9]*)?((?:\.[a-zA-Z0-9_-]+)*)((?:\[[^\]]+\])?)$/);
          if (!m) return false;
          if (m[1] && String(node.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false;
          const classes = (m[2].match(/\.[a-zA-Z0-9_-]+/g) || []).map((c) => c.slice(1));
          const have = String(node.className || "").split(/\s+/).filter(Boolean);
          if (!classes.every((c) => have.indexOf(c) >= 0)) return false;
          const am = m[3].match(/^\[([a-zA-Z0-9_-]+)(\^?=)?"?([^"\]]*)"?\]$/);
          if (am) {
            const v = node.getAttribute ? node.getAttribute(am[1]) : null;
            if (v === null || v === undefined) return false;
            if (am[2] === "=" && String(v) !== am[3]) return false;
            if (am[2] === "^=" && String(v).indexOf(am[3]) !== 0) return false;
          }
          return true;
        }
        (function walk(node) {
          (node.children || []).forEach((ch) => {
            if (parts.some((p) => matchOne(ch, p))) out.push(ch);
            walk(ch);
          });
        })(this);
        return out;
      },
    };
    Object.defineProperty(el, "firstChild", { get: function () { return this.children[0] || null; } });
    return el;
  }
  function fakeCollCard(name, sub) {
    const card = fakeCollEl("div", "rounded-2xl overflow-hidden bg-[var(--surface)]");
    const header = fakeCollEl("div", "flex items-center gap-2");
    const toggle = fakeCollEl("button", "collection-toggle");
    toggle.appendChild(fakeCollEl("span", "collection-name", name));
    toggle.appendChild(fakeCollEl("span", "", sub));
    toggle.setAttribute("aria-expanded", "false");
    header.appendChild(toggle);
    card.appendChild(header);
    return { card, header, toggle };
  }
  const cardA = fakeCollCard("Quentin Tarantino", "3 títulos · criada automaticamente");
  const cardB = fakeCollCard("Steven Spielberg", "2 títulos · criada automaticamente");
  const collSection = fakeCollEl("section", "");
  collSection.setAttribute("aria-label", "Coleções");
  collSection.appendChild(cardA.card);
  collSection.appendChild(cardB.card);
  const docQS7 = global.document.querySelector;
  const docCE7 = global.document.createElement;
  global.document.querySelector = (sel) => {
    if (sel === 'section[aria-label="Coleções"]') return collSection;
    return null;
  };
  global.document.createElement = (t) => fakeCollEl(t);
  global.__lxColl.scan();
  const ctrlA = cardA.header.querySelector(".lx-autocoll-ctrl");
  const ctrlB = cardB.header.querySelector(".lx-autocoll-ctrl");
  check("coleções: ✓/✕ nascem no cabeçalho do cartão automático (14ª rodada: sem ✎ — editar é só o lápis do cartão guardado)",
    !!ctrlA && ctrlA.children.length === 2 && !!ctrlB && ctrlB.children.length === 2,
    { a: ctrlA && ctrlA.children.length, b: ctrlB && ctrlB.children.length });
  const okA = ctrlA.children[0], noB = ctrlB.children[1];
  okA.click();
  const stAfterOk = await callAction("getState", {});
  check("coleções: ✓ (14ª rodada) cria a coleção de verdade e marca materializada",
    !!global.__lxColl.autoState().materialized["filmografia:quentin tarantino"]
    && stAfterOk.data.collections.some((c) => c.name === "Quentin Tarantino" && c.kind === "filmography"),
    stAfterOk.data.collections.map((c) => c.name));
  check("coleções: ✓ (14ª rodada) não grava mais 'approved' (flag sem efeito, apagada)",
    global.__lxColl.autoState().approved === undefined, global.__lxColl.autoState());
  check("coleções: ✓ (14ª rodada) esconde o cartão na hora (otimista)",
    cardA.card.style.display === "none", cardA.card.style.display);
  noB.click();
  check("coleções: ✕ dispensa (continua funcionando)",
    !!global.__lxColl.autoState().disapproved["filmografia:steven spielberg"],
    global.__lxColl.autoState().disapproved);
  global.__lxColl.scan();
  check("coleções: cartão materializado e dispensado somem da lista",
    cardA.card.style.display === "none" && cardB.card.style.display === "none",
    { a: cardA.card.style.display, b: cardB.card.style.display });
  global.document.querySelector = docQS7;
  global.document.createElement = docCE7;
  const createdEd = stAfterOk.data.collections.find((c) => c.name === "Quentin Tarantino");
  if (createdEd) await callAction("deleteCollection", { id: createdEd.id });
  // Década: com 3 filmes dos anos 1990 no catálogo, a sugestão aparece.
  await callAction("addFromSearch", { kind: "film", imdbId: "tt0110912", displayTitle: null });
  await callAction("addFromSearch", { kind: "film", imdbId: "tt0111161", displayTitle: null });
  global.__lxColl.compute();
  check("coleções: sugestão Por década aparece com 3 títulos",
    global.__lxColl.suggestions().some((s) => s.type === "decada" && s.name === "Década de 1990"), global.__lxColl.suggestions());
  // Sagas: 3 filmes do Senhor dos Anéis viram "Trilogia O Senhor dos
  // Anéis" — antes só apareciam década/atores/diretores.
  await callAction("addFromSearch", { kind: "film", imdbId: "tt0120737", displayTitle: null });
  await callAction("addFromSearch", { kind: "film", imdbId: "tt0167261", displayTitle: null });
  await callAction("addFromSearch", { kind: "film", imdbId: "tt0167260", displayTitle: null });
  global.__lxColl.compute();
  check("coleções: trilogia Senhor dos Anéis é sugerida como saga",
    global.__lxColl.suggestions().some((s) => s.type === "saga" && s.name === "Trilogia O Senhor dos Anéis" && s.itemIds.length === 3), global.__lxColl.suggestions());
  check("coleções: sugestão local de saga existe",
    global.__lxColl.localSuggestions().some((s) => s.type === "saga" && s.name === "Trilogia O Senhor dos Anéis"), global.__lxColl.localSuggestions());
  // 3ª rodada: popularidade — vários Tarantinos, o mais famoso primeiro;
  // e a filmografia tem que adicionar as obras do mais famoso, mesmo
  // quando o primeiro da lista do TVMaze é outro Tarantino sem obras.
  const savedTvmaze2 = tvmazeMock; const savedWiki2 = wikiMock;
  tvmazeMock = (url) => {
    if (url.indexOf("search/people") >= 0) {
      if (url.indexOf("Quentin") >= 0) return [{ person: { id: 1, name: "Quentin Tarantino" } }];
      return [{ person: { id: 2, name: "John Tarantino" } }, { person: { id: 1, name: "Quentin Tarantino" } }];
    }
    if (url.indexOf("people/2/castcredits") >= 0 || url.indexOf("people/2/crewcredits") >= 0) return [];
    if (url.indexOf("people/1/castcredits") >= 0) return [{ _embedded: { show: { id: 1, name: "Pulp Fiction", premiered: "1994-10-14", genres: ["Crime"], rating: { average: 8.9 }, type: "Scripted", status: "Ended", externals: { imdb: "tt0110912" }, image: { medium: null, original: null }, network: null, webChannel: null } } }];
    if (url.indexOf("people/1/crewcredits") >= 0) return [];
    return null;
  };
  wikiMock = (url) => {
    if (url.indexOf("query.wikidata.org/sparql") >= 0) {
      if (url.indexOf("COUNT") >= 0) return { results: { bindings: [
        { personLabel: { value: "Quentin Tarantino" }, n: { value: "150" } },
        { personLabel: { value: "John Tarantino" }, n: { value: "3" } } ] } };
      return { results: { bindings: [] } };
    }
    return null;
  };
  const ranked = await global.__lxConcepts.resolveSurname("Tarantino");
  check("popularidade: Quentin Tarantino vem antes dos outros Tarantinos",
    ranked.length === 2 && ranked[0].name === "Quentin Tarantino" && ranked[1].name === "John Tarantino", ranked);
  const addedN = await global.__lxConcepts.addFilmography("Tarantino");
  check("filmografia: sobrenome ambíguo adiciona as obras do mais famoso",
    addedN === 1, addedN);
  tvmazeMock = savedTvmaze2; wikiMock = savedWiki2;
  // Toque longo no pôster: o balão abre e fecha.
  const fakeTile = { getAttribute: (n) => (n === "aria-label" ? "Pulp Fiction, 1994" : null), textContent: "Pulp Fiction" };
  global.__lxLp.open(fakeTile, 100, 100);
  check("toque longo: balão abre no pôster",
    global.document.body.children.some((c) => String(c.className || "").indexOf("lx-lp-wrap") >= 0), null);
  // O DOM mínimo do harness não implementa querySelector: o close
  // procura o balão nos filhos do body, como o app faria na tela.
  const docQS = global.document.querySelector;
  global.document.querySelector = (sel) => (sel === ".lx-lp-wrap"
    ? (global.document.body.children.find((c) => String(c.className || "").indexOf("lx-lp-wrap") >= 0) || null) : null);
  // O El mínimo do harness não tem removeChild/parentElement: dá ao
  // balão o pai real (o body) para o close() poder removê-lo.
  const lpWrap = global.document.body.children.find((c) => String(c.className || "").indexOf("lx-lp-wrap") >= 0);
  if (lpWrap) lpWrap.parentElement = global.document.body;
  global.document.body.removeChild = (c) => { const i = global.document.body.children.indexOf(c); if (i >= 0) global.document.body.children.splice(i, 1); };
  global.__lxLp.close();
  check("toque longo: balão fecha",
    !global.document.body.children.some((c) => String(c.className || "").indexOf("lx-lp-wrap") >= 0), null);
  global.document.querySelector = docQS;
  omdbMock = savedOmdbMock;

  /* ---------- 2) unrar enrolado, com o test.rar real ---------- */
  console.log("== vendor/unrar.js (test.rar real) ==");
  global.window = global;
  const unrarSrc = fs.readFileSync(path.join(root, "www", "assets", "vendor", "unrar.js"), "utf8");
  eval(unrarSrc);
  check("LxUnrar carregou", typeof global.LxUnrar === "function");
  const rarBuf = fs.readFileSync(path.join(root, "node_modules", "unrar-js", "test", "test.rar"));
  const ab = rarBuf.buffer.slice(rarBuf.byteOffset, rarBuf.byteOffset + rarBuf.byteLength);
  const files = global.LxUnrar(ab) || [];
  check("test.rar abriu", files.length > 0, files.map((f) => f.filename));
  files.forEach((f) => console.log("    -", f.filename, (f.fileData ? f.fileData.length : 0) + " bytes"));
  check("arquivos com conteúdo", files.every((f) => f.fileData && f.fileData.length > 0));

  /* ---------- 3) pdf.js e jszip carregam ---------- */
  console.log("== vendor/pdf.js + jszip ==");
  const pdfjs = require(path.join(root, "node_modules", "pdfjs-dist", "legacy", "build", "pdf.js"));
  check("pdfjsLib carregou", !!pdfjs && typeof pdfjs.getDocument === "function");
  const JSZip = require(path.join(root, "node_modules", "jszip", "dist", "jszip.min.js"));
  const z = new JSZip();
  z.file("lista.txt", "Clube da Luta (1999)\n");
  const zipBuf = await z.generateAsync({ type: "nodebuffer" });
  const zip = await JSZip.loadAsync(zipBuf);
  const names = Object.keys(zip.files);
  check("JSZip abre zip gerado", names.includes("lista.txt"), names);
  const zipTxt = await zip.files["lista.txt"].async("string");
  check("JSZip lê o texto", zipTxt.indexOf("Clube da Luta") === 0, zipTxt);

  console.log(failures === 0 ? "\nTODOS OS TESTES PASSARAM" : "\n" + failures + " TESTE(S) FALHARAM");
  process.exit(failures === 0 ? 0 : 1);
})().catch((e) => { console.error(" harness quebrou:", e); process.exit(1); });
