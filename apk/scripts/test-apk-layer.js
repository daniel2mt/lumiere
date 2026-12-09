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
global.document = {
  head: new El("head"), documentElement: new El("html"), body: new El("body"),
  createElement: (t) => new El(t),
  querySelector: () => null, querySelectorAll: () => [],
  addEventListener: () => {},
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
global.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : (input && input.url) || "";
  if (url.indexOf("api.github.com/repos/daniel2mt/lumiere/releases") >= 0) {
    return new Response(JSON.stringify(githubReleases), { status: 200, headers: { "Content-Type": "application/json" } });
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
check("sem esconder a câmera", !layerSrc.includes('Identificar pela câmera"]{display:none'));
check("banco próprio do APK", layerSrc.includes("lumiere-apk-db-v1"));
check("sem marca da Web", !layerSrc.includes("lumiere-web-db-v1"));
// Semeia um título sem sinopse PT ANTES de carregar a camada: o
// loadDb() do fim do arquivo lê o banco do store e o guarda em memória,
// então semear depois não apareceria para as ações.
store.set("lumiere-apk-db-v1", JSON.stringify({
  v: 1, nextItemId: 2, nextCollId: 1,
  items: [{ id: 1, kind: "film", title: "Clube da Luta", originalTitle: "Fight Club", year: 1999, imdbId: "tt0137523", synopsisPt: null, synopsisEn: "An insomniac office worker..." }],
  collections: [], links: [], dismissed: [], episodes: [], seasonRatings: [], jobs: [], kv: {}, settings: {},
}));
eval(layerSrc); // carrega a camada (IIFE) com o stub acima

(async () => {
  const st = await callAction("getState", {});
  check("getState responde", !!st.data && Array.isArray(st.data.items), st);
  check("cache padrão 100 MB", st.data && st.data.settings && st.data.settings.cacheLimitMb === 100, st.data && st.data.settings);

  // checkApkUpdate portado do servidor, com release nova no GitHub.
  githubReleases = [
    { tag_name: "lumiere-apk-v1.0.1", draft: false, html_url: "https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.1",
      assets: [{ name: "lumiere-v1.0.1.apk", browser_download_url: "https://github.com/daniel2mt/lumiere/releases/download/lumiere-apk-v1.0.1/lumiere-v1.0.1.apk" }] },
    { tag_name: "lumiere-apk-v1.0.0", draft: false, html_url: "https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.0", assets: [] },
  ];
  const upd = await callAction("checkApkUpdate", {});
  check("checkApkUpdate acha 1.0.1", upd.data && upd.data.updateAvailable === true && upd.data.latestVersion === "1.0.1", upd);
  check("checkApkUpdate traz o .apk", upd.data && upd.data.downloadUrl && upd.data.downloadUrl.endsWith(".apk"), upd.data);
  githubReleases = [{ tag_name: "lumiere-apk-v1.0.0", draft: false, html_url: "x", assets: [] }];
  const upd2 = await callAction("checkApkUpdate", {});
  check("checkApkUpdate sem novidade", upd2.data && upd2.data.updateAvailable === false && upd2.data.latestVersion === "1.0.0", upd2);

  // fillMissingSynopses portado: o título semeado não tem sinopse PT.
  const fill1 = await callAction("fillMissingSynopses", {});
  check("fillMissingSynopses tenta 1 título", fill1.data && fill1.data.tried === 1, fill1);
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

  // Drive com o ID do cliente embutido: desconectado, mas já com a URL
  // de login do Google (o usuário só toca no botão do Drive e entra
  // com a conta dele; ninguém precisa colar ID nenhum).
  const drive = await callAction("getDriveStatus", {});
  check("getDriveStatus traz a URL de login do Google", drive.data && drive.data.connected === false && typeof drive.data.connectUrl === "string" && drive.data.connectUrl.indexOf("accounts.google.com/o/oauth2/v2/auth") > 0 && drive.data.connectUrl.indexOf("client_id=") > 0, drive);

  // Login do Drive abre no navegador do sistema (Custom Tab), nunca no
  // WebView: o Google bloqueia OAuth em WebView (403 disallowed_useragent).
  let browserOpened = null;
  global.Capacitor = { Plugins: { Browser: { open: async (o) => { browserOpened = o.url; }, close: async () => {} } } };
  check("login do Drive abre no navegador do sistema", global.__lxOpenDriveAuth(drive.data.connectUrl) === true && browserOpened === drive.data.connectUrl, browserOpened);
  global.Capacitor = { Plugins: {} };
  check("login do Drive sem o plugin volta falso", global.__lxOpenDriveAuth(drive.data.connectUrl) === false);
  global.Capacitor = undefined;

  // Redirect do Drive é o esquema reverso do client ID — o único que o
  // Google aceita para um cliente OAuth do tipo Android. O esquema
  // antigo app.lumiere.daniel:/oauth2redirect devolvia 400
  // redirect_uri_mismatch ("Access blocked") antes mesmo do login.
  check("URL de login do Drive usa o redirect reverso do client ID",
    drive.data.connectUrl.indexOf("redirect_uri=com.googleusercontent.apps.1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi%3A%2Foauth2redirect") > 0
    && drive.data.connectUrl.indexOf("app.lumiere.daniel") < 0, drive.data.connectUrl);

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
  global.Capacitor = undefined;
  let lxPickerErr = null;
  try { await global.showDirectoryPicker({ mode: "readwrite" }); } catch (e) { lxPickerErr = e; }
  check("sem o plugin Filesystem, o seletor não finge cancelamento",
    !!lxPickerErr && lxPickerErr.name !== "AbortError", lxPickerErr && lxPickerErr.message);

  // Ação de sugestões da original continua existindo (nativa, não injetada).
  const ext = await callAction("getExternalSuggestions", { itemId: 1, lang: "pt" });
  check("getExternalSuggestions responde", !!ext.data && Array.isArray(ext.data.suggestions), ext);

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
