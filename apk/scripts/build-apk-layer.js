// Gera www/assets/lumiere-local-apk.js a partir da camada local da Web
// (lumiere-local-v19.js) + os acréscimos nativos do APK
// (scripts/apk-layer-extra.js).
//
// Regra da rebase (Daniel, 2026-12-09): a fonte é a Lumière original,
// não a Web. A camada da Web é reaproveitada porque ela já é só o
// transporte do servidor atendido no aparelho — mas tudo o que era
// contorno só-da-Web sai, e tudo o que era buraco só-da-Web é
// preenchido com recurso nativo do APK:
//
// REMOVIDO (só existia na Web):
// - a seção injetada ".lx-ext" de sugestões fora da lista: a original
//   já tem a sua, nativa, com prévia clicável, diretor/ator/atriz
//   clicáveis e bios (ação getExternalSuggestions + portal no app).
// - a seção injetada "Atualizações" nos Ajustes + a verificação
//   automática da camada: a original já tem as duas nativas (o app
//   chama a ação checkApkUpdate, portada do servidor no extra).
// - o CSS que escondia o botão da câmera: no APK a câmera é nativa.
// - os stubs de Drive e de foto/arquivo que diziam "precisa de
//   servidor": o extra traz as versões reais (Drive OAuth PKCE,
//   Gemini, PDF/CBZ/CBR).
// - o banco passa a ser "lumiere-apk-db-v1" (a Web usa o dela).
//
// MANTIDO da Web: o transporte local (fetch ./actions), o catálogo em
// localStorage, as buscas diretas às fontes públicas, o microfone de
// sessão única e resistente, o auto-crescimento do campo de notas e o
// sumiço de "Adicionar à tela de início" em modo APK.
//
// O app (dist original) NÃO é editado: a camada só responde às ações
// que ele já chama. Rode: node scripts/build-apk-layer.js
// (ou bash scripts/sync-www.sh, que chama este script).
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
// Fonte da camada local (só o transporte). Ordem de procura:
//   1) LUMIERE_WEB_DIR (override explícito, só para uso local);
//   2) scripts/lumiere-local-v19.js VENDADO neste repositório — é a fonte
//      que o GitHub Actions usa. O runner não tem ~/workspace/ts-spaces
//      e a Web v19 não está versionada em web/ (só a v18), então um
//      caminho da máquina de desenvolvimento aqui quebra o build no CI
//      (foi o que aconteceu no run 48259243303: ENOENT no passo
//      "Gerar camada local do APK + vendors");
//   3) ../web/assets/lumiere-local-v19.js (Web v19 no repositório).
// Nunca um caminho absoluto da máquina de desenvolvimento.
const candidates = [];
if (process.env.LUMIERE_WEB_DIR) {
  candidates.push(path.join(process.env.LUMIERE_WEB_DIR, "lumiere-local-v19.js"));
}
candidates.push(path.join(root, "scripts", "lumiere-local-v19.js"));
candidates.push(path.join(root, "..", "web", "assets", "lumiere-local-v19.js"));
const webLayerPath = candidates.find(function (p) { return fs.existsSync(p); });
if (!webLayerPath) {
  throw new Error("build-apk-layer: lumiere-local-v19.js não encontrado. "
    + "Esperado em apk/scripts/lumiere-local-v19.js (vendado) ou em "
    + "web/assets/lumiere-local-v19.js. Copie a camada da Web v19 para "
    + "apk/scripts/ e tente de novo.");
}
const webDir = path.dirname(webLayerPath);
const extraPath = path.join(root, "scripts", "apk-layer-extra.js");
const outPath = path.join(root, "www", "assets", "lumiere-local-apk.js");

function must(cond, msg) { if (!cond) throw new Error("build-apk-layer: " + msg); }
function cut(src, startMarker, endMarker, label) {
  const a = src.indexOf(startMarker);
  must(a >= 0, "marcador não encontrado (início): " + label);
  const b = src.indexOf(endMarker, a);
  must(b > a, "marcador não encontrado (fim): " + label);
  return src.slice(0, a) + src.slice(b);
}

let src = fs.readFileSync(webLayerPath, "utf8");
const extra = fs.readFileSync(extraPath, "utf8");

// 1) Cabeçalho: Web -> APK.
const headEnd = src.indexOf("*/");
must(src.startsWith("/*") && headEnd > 0, "cabeçalho da camada Web não encontrado");
src = "/* =====================================================================\n"
  + "   Lumière APK — camada local (substitui SOMENTE o transporte/servidor)\n"
  + "\n"
  + "   O app acima desta camada é o código original da Lumière 1.0, byte a\n"
  + "   byte, copiado do dist original (nunca da Web): ele conversa com o\n"
  + "   servidor chamando ações por POST em \"./actions\" com {action, args}\n"
  + "   e lendo {data} / {error} da resposta. Aqui, esse mesmo contrato é\n"
  + "   atendido dentro do aparelho (localStorage + fontes públicas diretas\n"
  + "   + recursos nativos do APK), sem servidor e sem tocar no app.\n"
  + "   Gerado por scripts/build-apk-layer.js a partir de\n"
  + "   lumiere-local-v19.js (Web) + scripts/apk-layer-extra.js (nativo).\n"
  + "   ===================================================================== */"
  + src.slice(headEnd + 2);

// 2) Banco próprio do APK.
must(src.includes('var DB_KEY = "lumiere-web-db-v1";'), "DB_KEY da Web não encontrado");
src = src.replace('var DB_KEY = "lumiere-web-db-v1";', 'var DB_KEY = "lumiere-apk-db-v1";');

// 3) Stubs de Drive e backup automático -> versões reais no extra.
src = cut(src,
  "  /* Google Drive e o backup automático agendado viviam no servidor:",
  "  /* ---------------- actions: busca ---------------- */",
  "stubs de Drive");
src = src.replace("  /* ---------------- actions: busca ---------------- */",
  "  /* Google Drive, backup automático, checkApkUpdate, fillMissingSynopses,\n"
  + "     identificação por foto/vídeo e leitura de arquivos: as versões reais\n"
  + "     do APK vivem em scripts/apk-layer-extra.js, no fim deste arquivo. */\n"
  + "\n  /* ---------------- actions: busca ---------------- */");

// 4) Stubs de foto/arquivo -> versões reais no extra.
src = cut(src,
  "  /* ---------------- actions: foto / arquivo (precisavam do servidor) ---------------- */",
  "  /* ---------------- actions: episódios ---------------- */",
  "stubs de foto/arquivo");

// 5) Contornos só-da-Web: o comentário dos ajustes (item 1 era a câmera)
//    e a regra CSS que escondia o botão da câmera. Notas e microfone ficam.
const adjStart = src.indexOf("  /* Ajustes que só existem porque isto é a versão web");
must(adjStart >= 0, "bloco de ajustes da Web não encontrado");
const adjEnd = src.indexOf("*/", adjStart);
must(adjEnd > adjStart, "fim do bloco de ajustes não encontrado");
src = src.slice(0, adjStart)
  + "  /* Ajustes que só existem porque a camada local existe (o app continua\n"
  + "     intocado):\n"
  + "     1) Na ficha de um título, o campo de notas é uma área de texto de\n"
  + "        altura fixa (até 8 linhas): no toque, o gesto que começa sobre\n"
  + "        ele não rola a ficha — a página \"trava\" nas notas e não desce\n"
  + "        até o fim. A tentativa anterior era só CSS (field-sizing), que\n"
  + "        nem todo navegador de celular entende. Agora o campo cresce com\n"
  + "        o texto por script (altura = conteúdo, sem rolagem interna) e,\n"
  + "        fora da edição, um arrastar vertical sobre o campo é repassado\n"
  + "        para a rolagem da ficha.\n"
  + "     2) O microfone (busca por voz e ditado das notas): o WebView do\n"
  + "        Android expõe window.webkitSpeechRecognition, mas ele é\n"
  + "        quebrado na prática — o pedido de microfone vai para o host\n"
  + "        do WebView e é negado, então o botão só pisca e morre. Por\n"
  + "        isso o envoltório resistente da Web (que embrulha essa API)\n"
  + "        é REMOVIDO no passo 9, e o polyfill de\n"
  + "        scripts/apk-layer-extra.js entrega window.SpeechRecognition\n"
  + "        por cima do reconhecimento de voz nativo do Android (plugin\n"
  + "        @capacitor-community/speech-recognition), sem chave e sem\n"
  + "        servidor — busca por voz e ditado das notas.\n"
  + "     A câmera NÃO é escondida aqui: no APK ela é nativa (a original\n"
  + "     tira a foto e o vídeo no aparelho) e a identificação usa a chave\n"
  + "     do Gemini do próprio usuário (ver apk-layer-extra.js). */"
  + src.slice(adjEnd + 2);
const camRule = '\'button[aria-label^="Identificar pela câmera"],button[aria-label^="Identify by camera"]{display:none!important}\' +';
must(src.includes(camRule), "regra CSS da câmera não encontrada");
src = src.replace(camRule, "");

// 6) Seção injetada ".lx-ext" (sugestões fora da lista da Web): fora.
//    A original já tem a sua, nativa, com prévia clicável e bios.
src = cut(src,
  "  /* Sugestões fora da lista dentro da ficha (item 4 acima).",
  "  /* Atualizações do APK (item 5 acima).",
  "seção .lx-ext");

// 7) Seção injetada "Atualizações" + verificação automática da camada:
//    fora. A original já tem as duas nativas (ação checkApkUpdate).
//    Ficam só luIsApk + luHideInstall, extraídos da própria camada.
function extractFn(name) {
  const m = src.match(new RegExp("    function " + name + "\\(\\) \\{[\\s\\S]*?\\n    \\}\n"));
  must(m, "função não encontrada: " + name);
  return m[0];
}
const luIsApk = extractFn("luIsApk");
const luHideInstall = extractFn("luHideInstall");
must(luIsApk.includes("__LUMIERE_APK__"), "luIsApk extraído incompleto");
must(luHideInstall.includes("Instalar o app"), "luHideInstall extraído incompleto");
src = cut(src,
  "  /* Atualizações do APK (item 5 acima).",
  "  loadDb();",
  "seção Atualizações injetada");
src = src.replace("  loadDb();",
  "  /* APK: \"Adicionar à tela de início\" não faz sentido aqui — o app já\n"
  + "     está instalado. Some a seção \"Instalar o app\" dos Ajustes, os\n"
  + "     botões de instalar e o banner da tela inicial. A seção\n"
  + "     \"Atualizações\" e a verificação automática já existem nativas na\n"
  + "     Lumière original (o app chama a ação checkApkUpdate, portada do\n"
  + "     servidor em apk-layer-extra.js), então nada é injetado aqui. */\n"
  + "  try {\n"
  + luIsApk
  + luHideInstall
  + "    function luScan() { if (luIsApk()) luHideInstall(); }\n"
  + "    setInterval(function () { try { luScan(); } catch (e) { /* os Ajustes seguem sem esconder a instalação */ } }, 700);\n"
  + "  } catch (e) { /* sem o acréscimo, o app segue como está */ }\n"
  + "\n"
  + "  loadDb();");

// 8) Acréscimos nativos do APK entram antes do fechamento do IIFE.
must(src.trimEnd().endsWith("})();"), "fechamento do IIFE não encontrado");
src = src.replace(/\n\}\)\(\);\s*$/, "\n" + extra + "\n})();\n");

// 9) Envoltório resistente de microfone da Web: fora. No APK ele é o
//    próprio bug: o WebView do Android expõe window.webkitSpeechRecognition
//    (quebrado — o pedido de microfone é negado pelo host), então o
//    envoltório capturava essa API quebrada e a usava para sempre; e o
//    polyfill nativo de apk-layer-extra.js só instalava quando NENHUMA
//    das duas existia — ou seja, no aparelho de verdade o plugin nativo
//    nunca era usado e o microfone só piscava (foi o que o Daniel
//    continuou vendo depois da "correção" com o plugin). Sem o
//    envoltório, o polyfill do extra assume window.SpeechRecognition
//    e window.webkitSpeechRecognition incondicionalmente. O app já tem
//    a sua própria lógica resistente (lb(): sessão única + retentativas
//    de no-speech/network), então nada se perde.
src = cut(src,
  "  /* Reconhecimento de voz: sessão única e resistente (item 3 acima).",
  "  /* Campo de notas: cresce com o texto e não prende a rolagem (item 2). */",
  "envoltório de microfone da Web");

// Checagens finais: nada só-da-Web pode sobreviver.
["lx-ext", "lu-updates", "luFetchLatest", "luAutoCheck", "lumiere-web-db-v1",
  "precisa da versão com servidor", "não está ligado nesta versão",
  "Identificar pela câmera\"]{display:none", "Nesta versão web", "P3216",
  // Só-da-página/Web (regra do Daniel): nem o canal de classificação
  // da Web nem a notinha do TMDB dela podem entrar no APK — no APK a
  // classificação já funciona e o cartão do TMDB é o nativo, sem
  // duplicar.
  "lxw-tmdb-note", "lx-tmdb-pill", "__lxTmdb", "Na versão Web, a classificação indicativa",
  "__LUMIERE_WEB__"].forEach(function (bad) {
  must(!src.includes(bad), "resíduo só-da-Web sobreviveu: " + bad);
});
["lumiere-apk-db-v1", "checkApkUpdate", "fillMissingSynopses", "identifyFromPhoto",
  "identifyFromFrames", "extractTitlesFromFile", "syncDriveBackup", "unlinkDrive",
  "luHideInstall", "getExternalSuggestions", "LxSpeechRecognition",
  "lxHandleSystemBack", "__lxInstallBackButton", "lx-mic-listening", "__lxMicUi", "microfone.mp3",
  "__lxSounds", "lxPlaySound", "lxHaptic", "intro-projetor.mp3", "adicionar.mp3",
  "assistido.mp3", "favorito.mp3", "roleta.mp3", "__lxHero", "lx-hero-clone",
  "__lxResetNav", "lxResetWriteZeroedCache", "lxResetClickFilmAtReset",
  "lxResetNavPrePaint", "lx-reset-veil",
  "__lxDb", "lxDbSuggestions", "lxDbBio", "databaseEnabled",
  "lumiere-db-v1-film.json", "lumiere-db-v1-series.json",
  "lumiere-db-v1-anime.json", "lumiere-db-v1-bios.json",
  "lx-db-balloon", "lx-db-card",
  // Pacote 1.0.1 (dev61–dev66 aprovado): voltar nativo próprio,
  // detecção offline pelo plugin Network, completamento online do
  // banco e Buscar offline — se algum sumir da camada, o build para.
  "__lxNativeBackPress", "networkStatusChange", "needsEnrich",
  "sheetOffline", "__lxLayerBuild", "__lxBackStatus",
  // Pacote 1.0.3 (dev69 aprovado): um controle Exibição só e
  // diagnóstico do banco atrás do botão Analisar.
  "lx-db-analyze", "data-lx-coll-view-ctrls", "Analisar banco de dados"].forEach(function (good) {
  must(src.includes(good), "faltou na camada do APK: " + good);
});
must(!src.includes("VoiceSession"), "o envoltório de microfone da Web sobreviveu no APK");

// Sons V6 do APK: os 6 MP3 vivem em assets/sounds/ e são copiados
// para www/assets/sounds/ — o `cap sync` leva o www/ para dentro do
// APK. Sem isto o Audio não acha o arquivo no aparelho. Falta de
// qualquer um deles quebra o build de propósito: um APK sem um dos
// sons aprovados não pode sair como se estivesse completo.
var LX_SOUNDS = ["intro-projetor.mp3", "adicionar.mp3", "assistido.mp3", "favorito.mp3", "roleta.mp3", "microfone.mp3"];
var wwwSoundsDir = path.join(root, "www", "assets", "sounds");
fs.mkdirSync(wwwSoundsDir, { recursive: true });
LX_SOUNDS.forEach(function (f) {
  var srcMp3 = path.join(root, "assets", "sounds", f);
  must(fs.existsSync(srcMp3), "som V6 não encontrado: assets/sounds/" + f);
  fs.copyFileSync(srcMp3, path.join(wwwSoundsDir, f));
});

// Pacotes do banco de dados local (build database-only, 2026-12-11):
// gerados por scripts/build-lumiere-db.js para assets/db/ (fora de
// www/, para o sync-www.sh não apagá-los) e copiados para
// www/assets/db/ — o cap sync / a cópia manual levam o www/ para
// dentro do APK, e a página Dev Mode serve os mesmos arquivos
// versionados. Falta de qualquer pacote quebra o build de propósito:
// um APK que promete o banco sem o banco não pode sair. O manifesto
// confere contagens e hashes antes da cópia.
var LX_DB_PACKS = ["lumiere-db-v1-film.json", "lumiere-db-v1-series.json",
  "lumiere-db-v1-anime.json", "lumiere-db-v1-bios.json", "lumiere-db-v1-manifest.json"];
var dbSrcDir = path.join(root, "assets", "db");
var dbOutDir = path.join(root, "www", "assets", "db");
var dbManifestPath = path.join(dbSrcDir, "lumiere-db-v1-manifest.json");
must(fs.existsSync(dbManifestPath),
  "manifesto do banco não encontrado: assets/db/lumiere-db-v1-manifest.json — rode node scripts/build-lumiere-db.js");
var dbManifest = JSON.parse(fs.readFileSync(dbManifestPath, "utf8"));
must(dbManifest.schema === 1 && dbManifest.titulos > 0 && dbManifest.bios > 0,
  "manifesto do banco inválido (schema/contagens)");
var crypto = require("crypto");
fs.mkdirSync(dbOutDir, { recursive: true });
LX_DB_PACKS.forEach(function (f) {
  var srcPack = path.join(dbSrcDir, f);
  var text;
  if (fs.existsSync(srcPack)) {
    text = fs.readFileSync(srcPack, "utf8");
  } else {
    /* Pacote grande demais para um push só (bios, ~10 MB: o snapshot
       do GitHub recusa o corpo da requisição): no repositório ele
       vive em partes .part1/.part2/… e é remontado aqui, byte a
       byte — a conferência de tamanho e hash do manifesto, logo
       abaixo, prova que a remontagem é o pacote aprovado. Local,
       com o arquivo inteiro presente, as partes nem são lidas. */
    var parts = [];
    for (var pi = 1; fs.existsSync(srcPack + ".part" + pi); pi++) {
      parts.push(fs.readFileSync(srcPack + ".part" + pi, "utf8"));
    }
    must(parts.length > 0, "pacote do banco não encontrado: assets/db/" + f);
    text = parts.join("");
  }
  var key = f.replace("lumiere-db-v1-", "").replace(".json", "");
  var entry = dbManifest.pacotes && dbManifest.pacotes[key];
  if (entry) {
    must(entry.bytes === Buffer.byteLength(text), "tamanho do pacote " + f + " não confere com o manifesto");
    must(entry.sha256 === crypto.createHash("sha256").update(text).digest("hex"),
      "hash do pacote " + f + " não confere com o manifesto");
  }
  fs.writeFileSync(path.join(dbOutDir, f), text);
});
console.log("banco local:", dbManifest.dataset, dbManifest.titulos, "títulos,", dbManifest.bios, "bios -> www/assets/db/");

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, src);
console.log("wrote", path.relative(root, outPath), src.length + " bytes");
