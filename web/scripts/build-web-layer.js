// Gera web/assets/lumiere-local-v24.js — a camada local da Lumière Web
// v24 (porte do dev69 aprovado por Daniel, versão do app 1.0.3,
// sobre a v23 = Coleções dev67+dev68 / 1.0.2),
// SEM servidor.
//
// Fontes (as oficiais do pacote dev69, nunca uma cópia adaptada):
//   scripts/lumiere-local-v19.js  — transporte local + ações (banco
//                                   local, persistência da ativação
//                                   dev61, rede honesta dev62, manual
//                                   livre + completamento online
//                                   dev63)
//   scripts/apk-layer-extra.js    — acréscimos dev69 (Coleções
//                                   dev67/dev68 + guarda do
//                                   "Exibição" único e diagnóstico
//                                   atrás de "Analisar banco de
//                                   dados", etapa/balão/
//                                   cartão do banco + diagnóstico,
//                                   Buscar offline dev64, voltar
//                                   dev64–dev66)
//   assets/sounds/*.mp3           — sons V6, embutidos em data URI
//                                   (binário não viaja no push;
//                                   embutido, o som vai no JS)
// No repositório as fontes moram em apk/ (irmão de web/); na máquina
// de desenvolvimento, em lumiere-dev-mode/ (scripts/ + www/assets/
// sounds/). LUMIERE_APK_DIR aponta para a raiz que tiver scripts/.
//
// Banco de dados na Web (v24, igual à v23): os pacotes são arquivos
// estáticos do próprio site (web/assets/db/lumiere-db-v1-*.json, os
// mesmos bytes do APK — hashes no manifesto ao lado deles), buscados
// pelo navegador só depois da ativação (etapa do onboarding, balão do
// início / cartão em Ajustes, os mesmos do pacote dev69). Sem
// ativar, nenhum pacote é buscado. As bios (9.998.548 bytes) viajam
// em 3 partes de texto (lumiere-db-v1-bios.json.part1..3, fatias
// exatas do arquivo) porque o push tem limite real de ~5 MB por
// lote; aqui quem remonta é o navegador, concatenando as 3 partes e
// parseando o JSON inteiro — byte a byte o mesmo pacote. Os textos
// dizem a verdade da Web: ★ cerca de 20 MB baixados para este
// navegador (no APK o banco já vai dentro do app, ~38 MB) — inclusive
// a etapa do banco no onboarding, via __lxDbSurface = "web" (o extra
// dev69 carimba "apk"; aqui é sobrescrito para "web", senão a etapa
// prometeria o peso do APK numa página Web).
// Buraco honesto: sem service worker (ideia futura do Daniel), a
// página fechada não abre offline; com a página aberta, a busca
// offline sobre o banco funciona como no APK (pacotes em memória /
// cache HTTP do navegador). A seção "Atualizações" / botão "Buscar
// atualização" NÃO existe na Web (pedido do Daniel, 2026-12-11): ela
// é escondida e a ação neutralizada em lumiere-local-web-v24.js —
// quem quer o APK usa o botão de instalar/baixar; no APK a seção
// continua igual.
//
// O que entra do dev69 sobre a v23: (1) "Exibição" único em
// Coleções — a guarda da camada remove qualquer menu/botão
// Exibição duplicado da camada quando o controle da fonte
// ([data-lx-coll-view-ctrls]) está presente; (2) pacotes/
// diagnóstico do banco escondidos atrás do botão discreto
// "Analisar banco de dados" no cartão (e no app). E segue tudo
// do pacote dev67+dev68 (Coleções) e do dev61–dev66
// que a v22 já trazia (tudo que roda no navegador):
// persistência da ativação do banco em chave pequena própria com
// erro visível (dev61), etapa própria do banco no onboarding
// (dev61, copy Web ~20 MB), detecção offline do navegador +
// defesa do candidato do banco contra falha de rede (dev62),
// manual livre que nunca recebe dado chutado e completamento
// online do que nasceu do banco offline (dev63), Buscar offline
// habilitado pela folha (dev64), voltar pelo histórico do
// navegador/popstate (dev64, na camada só-da-Web) e diagnóstico
// do banco/rede/voltar (dev62/dev65). O que é só-APK e fica fora,
// como buraco honesto: plugin de rede do Android (na Web quem sabe
// é o navegador: navigator.onLine + eventos online/offline),
// callback nativo de voltar do MainActivity e sair do app na raiz
// (na Web, sem diálogo, o voltar é o do navegador), microfone via
// plugin nativo, Gemini/foto/vídeo/arquivo no aparelho, backup
// offline em pasta nativa, Google Drive OAuth (e qualquer client
// ID), haptics via plugin. Da v19 saem as seções injetadas que o
// app já tem nativas (".lx-ext" e "Atualizações").
//
// Guarda JustWatch: o GraphQL do JustWatch só aceita a origem
// https://localhost (a do APK). Fora dela, jwFindTitle devolve null
// SEM fetch — sem CORS morto nem spam no console. Na Web, a
// classificação BR vem do TMDB (com a chave do usuário) e, como
// terceiro canal, do Wikidata P3216 em lumiere-local-web-v24.js
// (P3216 só na Web/página, nunca no APK — regra do Daniel).
//
// Cada corte usa marcadores com must(): se a fonte mudar e um
// marcador sumir, o build PARA em vez de gerar uma camada quebrada.
// Rode: node web/scripts/build-web-layer.js
const fs = require("fs");
const path = require("path");

const webDir = path.resolve(__dirname, "..");
// Onde vive o apk/ com as fontes. No repositório é ../apk (irmão de
// web/). LUMIERE_APK_DIR sobrescreve (uso local). O último candidato
// é o layout da máquina de desenvolvimento do coordenador, onde o
// clone do APK mora ao lado do clone da Web — no repositório ele
// simplesmente não existe e é ignorado.
const apkCandidates = [];
if (process.env.LUMIERE_APK_DIR) apkCandidates.push(process.env.LUMIERE_APK_DIR);
apkCandidates.push(path.resolve(webDir, "..", "apk"));
apkCandidates.push(path.resolve(webDir, "..", "..", "lumiere-dev-mode"));
apkCandidates.push(path.resolve(webDir, "..", "..", "lumiere-apk-push", "apk"));
const apkDir = apkCandidates.find(function (p) {
  return fs.existsSync(path.join(p, "scripts", "lumiere-local-v19.js"))
    && fs.existsSync(path.join(p, "scripts", "apk-layer-extra.js"));
});
if (!apkDir) {
  throw new Error("build-web-layer: fontes não encontradas. Esperado "
    + "scripts/lumiere-local-v19.js + apk-layer-extra.js em apk/ ao "
    + "lado de web/ (ou LUMIERE_APK_DIR apontando para a raiz das fontes).");
}
// Sons V6: assets/sounds/ das fontes no repositório; www/assets/sounds/ na
// árvore de desenvolvimento do pacote dev.
const soundsDir = [path.join(apkDir, "assets", "sounds"),
  path.join(apkDir, "www", "assets", "sounds")]
  .find(function (p) { return fs.existsSync(path.join(p, "intro-projetor.mp3")); });
if (!soundsDir) throw new Error("build-web-layer: sons V6 não encontrados em " + apkDir);
const outPath = path.join(webDir, "assets", "lumiere-local-v24.js");

function must(cond, msg) { if (!cond) throw new Error("build-web-layer: " + msg); }
function cut(src, startMarker, endMarker, label) {
  const a = src.indexOf(startMarker);
  must(a >= 0, "marcador não encontrado (início): " + label);
  const b = src.indexOf(endMarker, a);
  must(b > a, "marcador não encontrado (fim): " + label);
  return src.slice(0, a) + src.slice(b);
}
function replaceMust(src, from, to, label) {
  must(src.includes(from), "trecho não encontrado: " + label);
  return src.replace(from, to);
}
function replaceAllMust(src, from, to, label) {
  must(src.includes(from), "trecho não encontrado: " + label);
  return src.split(from).join(to);
}

/* ================= v19: transporte + ações ================= */
let src = fs.readFileSync(path.join(apkDir, "scripts", "lumiere-local-v19.js"), "utf8");

// 1) Cabeçalho v24.
const headEnd = src.indexOf("*/");
must(src.startsWith("/*") && headEnd > 0, "cabeçalho da v19 não encontrado");
src = "/* =====================================================================\n"
  + "   Lumière Web v24 — camada local (substitui SOMENTE o transporte/servidor)\n"
  + "\n"
  + "   O app é o bundle dev69 (lumiere-app-v24.js), igual ao testado\n"
  + "   salvo as 3 ocorrências do rótulo de versão 1.0.2 -> 1.0.3,\n"
  + "   nenhuma outra alteração: ele conversa com o servidor chamando ações\n"
  + "   por POST em \"./actions\" com {action, args} e lendo {data}/{error}.\n"
  + "   Aqui esse contrato é atendido dentro do navegador, SEM servidor:\n"
  + "   catálogo/coleções/ajustes em localStorage (DB_KEY\n"
  + "   \"lumiere-web-db-v1\", a mesma de sempre — nada se perde na troca\n"
  + "   de versão) e buscas direto às fontes públicas com CORS aberto.\n"
  + "   Gerado por web/scripts/build-web-layer.js a partir de\n"
  + "   scripts/lumiere-local-v19.js + apk-layer-extra.js (dev69 +\n"
  + "   banco), com os cortes só-APK documentados no\n"
  + "   gerador. Os pacotes do banco são arquivos estáticos em\n"
  + "   assets/db/ (bios em 3 partes remontadas aqui). O terceiro\n"
  + "   canal da classificação BR (Wikidata) e a remoção da seção\n"
  + "   Atualizações vivem em lumiere-local-web-v24.js.\n"
  + "   ===================================================================== */"
  + src.slice(headEnd + 2);

// 2) O banco da Web não muda de chave.
must(src.includes('var DB_KEY = "lumiere-web-db-v1";'), "DB_KEY da Web não encontrado");

// 2b) Versão do app na Web: 1.0.3. A árvore dev carimba "1.0" na
//     v19 (e "dev69" no extra); a oficial carimba a versão da
//     release. Qualquer que seja o carimbo da fonte, a Web v24
//     diz 1.0.3 — é o que o backup/diagnóstico mostram.
{
  const m = src.match(/var APP_VERSION = "[^"]+";/g) || [];
  must(m.length === 1, "APP_VERSION: esperada 1 ocorrência, achei " + m.length);
  src = src.replace(/var APP_VERSION = "[^"]+";/, 'var APP_VERSION = "1.0.3";');
}

// 3) Guarda JustWatch: só tenta na origem https://localhost.
src = replaceMust(src,
  "  function jwFindTitle(item) {\n    var queries = [];",
  "  function jwFindTitle(item) {\n"
  + "    /* Guarda da Web: o GraphQL do JustWatch só aceita a origem\n"
  + "       https://localhost (a do APK). Numa página Web comum o fetch\n"
  + "       morreria no CORS e sujaria o console a cada título — então\n"
  + "       fora dessa origem nem tenta: devolve null sem rede. Na Web a\n"
  + "       classificação vem do TMDB e do terceiro canal (Wikidata, em\n"
  + "       lumiere-local-web-v24.js); \"onde assistir\" sem chave fica\n"
  + "       sem o canal JustWatch (buraco honesto, nada inventado). */\n"
  + "    try {\n"
  + "      if (!window.location || window.location.origin !== \"https://localhost\") return Promise.resolve(null);\n"
  + "    } catch (e) { return Promise.resolve(null); }\n"
  + "    var queries = [];",
  "guarda JustWatch em jwFindTitle");

// 4) Comentário dos ajustes da Web: itens 4 (.lx-ext) e 5
//    (Atualizações) saem — o app dev66 já tem os dois nativos.
{
  const a = src.indexOf("     4) O botão \"Sugestões fora da minha lista\"");
  must(a >= 0, "item 4 do comentário de ajustes não encontrado");
  const b = src.indexOf("*/", a);
  must(b > a, "fim do comentário de ajustes não encontrado");
  src = src.slice(0, a)
    + "     (As seções que a camada antiga injetava — sugestões fora da\n"
    + "     lista e \"Atualizações\" — saíram: o app do pacote dev69 já tem as\n"
    + "     duas nativas, com prévia clicável, bios e a ação\n"
    + "     checkApkUpdate. Injetar de novo duplicaria a interface.) "
    + src.slice(b);
}

// 5) Seção injetada ".lx-ext": fora (nativa no app dev69).
src = cut(src,
  "  /* Sugestões fora da lista dentro da ficha (item 4 acima).",
  "  /* Atualizações do APK (item 5 acima).",
  "seção .lx-ext da v19");

// 6) Seção injetada "Atualizações": fora (nativa no app dev69). A
//    barrinha "Busca pronta" que vem depois FICA.
src = cut(src,
  "  /* Atualizações do APK (item 5 acima).",
  "  /* Barrinha \"Busca pronta\" some sozinha",
  "seção Atualizações injetada da v19");

// 6a) Bios em 3 partes (desde a v21): o pacote de bios tem 9.998.548 bytes
//     e o push real aguenta ~5 MB por lote, então ele viaja como
//     lumiere-db-v1-bios.json.part1..3 (fatias exatas, como no
//     repositório do APK, onde o CI remonta). Na Web, sem servidor
//     nem CI, quem remonta é o navegador: busca as 3 partes como
//     texto, concatena na ordem e parseia — o mesmo JSON, byte a
//     byte. Os outros pacotes vão inteiros, como no APK.
src = replaceMust(src,
  "    st.promise = realFetch(LX_DB_FILES[kind])\n"
  + "      .then(function (r) { if (!r.ok) throw new Error(\"http \" + r.status); return r.json(); })",
  "    /* Web v24: bios em 3 partes de texto (limite do push),\n"
  + "       remontadas aqui byte a byte; os demais pacotes, inteiros. */\n"
  + "    var lxDbFetchRows = (kind === \"bios\")\n"
  + "      ? Promise.all([1, 2, 3].map(function (n) {\n"
  + "          return realFetch(LX_DB_FILES.bios + \".part\" + n).then(function (r) {\n"
  + "            if (!r.ok) throw new Error(\"http \" + r.status); return r.text();\n"
  + "          });\n"
  + "        })).then(function (parts) { return JSON.parse(parts.join(\"\")); })\n"
  + "      : realFetch(LX_DB_FILES[kind])\n"
  + "          .then(function (r) { if (!r.ok) throw new Error(\"http \" + r.status); return r.json(); });\n"
  + "    st.promise = lxDbFetchRows",
  "bios em partes no lxDbLoad");

// 6b) Comentários herdados que diziam "só no APK" onde a Web v24
//     agora também roda o mesmo caminho.
src = replaceMust(src,
  "  /* Classificação brasileira multi-fonte (só no APK — a original tem a\n"
  + "     pesquisa profunda do servidor, e a Web só tem o TMDB):",
  "  /* Classificação brasileira multi-fonte (na Web: TMDB como canal\n"
  + "     principal, JustWatch só em https://localhost, e o terceiro\n"
  + "     canal Wikidata em lumiere-local-web-v24.js):",
  "comentário da classificação multi-fonte");
src = replaceMust(src,
  "      /* APK: a chave acabou de chegar, então a classificação brasileira",
  "      /* A chave acabou de chegar, então a classificação brasileira",
  "comentário do sync TMDB");
src = replaceMust(src,
  "     Access-Control-Allow-Origin para a origem do APK, então a leitura\n"
  + "     funciona direto do WebView. */",
  "     Access-Control-Allow-Origin aberto, então a leitura funciona\n"
  + "     direto do navegador. */",
  "comentário do oEmbed");


// 6c) Rede honesta dev62 sem o plugin do Android: na Web quem sabe
//     é o navegador (navigator.onLine + eventos online/offline,
//     que a fonte já ouve). Sai o plugin de rede (só-APK) e o
//     anúncio que ele fazia; fica o estado lxNet, o diagnóstico
//     lxNetDiag e a defesa do candidato do banco contra falha de
//     rede (lxDbSuggestions), que é a defesa principal na Web.
src = replaceMust(src,
  "  /* Rede detectada com honestidade (dev62). A causa raiz da busca\n"
  + "     offline vazia: no WebView do Android dentro do Capacitor,\n"
  + "     navigator.onLine fica true em modo avião — o WebView não\n"
  + "     aprende conectividade sozinho. Quem sabe a verdade no APK é o\n"
  + "     plugin @capacitor/network, que pergunta ao Android\n"
  + "     (getStatus + networkStatusChange). Na Web/página, quem sabe é\n"
  + "     o navegador: navigator.onLine + eventos online/offline. Os\n"
  + "     dois alimentam o MESMO estado aqui, e a mudança vinda do\n"
  + "     plugin é anunciada com os eventos online/offline de sempre,\n"
  + "     para o estado online do App (que já ouve esses eventos)\n"
  + "     acompanhar sem uma segunda lógica. E mesmo se toda detecção\n"
  + "     mentir, o candidato do banco nunca é descartado por falha de\n"
  + "     rede (ver lxDbSuggestions) — a detecção honesta é a segunda\n"
  + "     defesa, não a única. */",
  "  /* Rede detectada com honestidade (dev62), versão Web: quem sabe\n"
  + "     é o navegador — navigator.onLine + eventos online/offline\n"
  + "     alimentam o estado lxNet (o plugin de rede do Android é\n"
  + "     só-APK e não vem para a Web). E mesmo se a detecção mentir,\n"
  + "     o candidato do banco nunca é descartado por falha de rede\n"
  + "     (ver lxDbSuggestions) — a detecção honesta é a segunda\n"
  + "     defesa, não a única. */",
  "comentário da rede dev62 (Web)");
src = cut(src,
  "  var lxNetPluginWired = false;\n",
  "  function lxNetApply(connected, source) {",
  "plugin de rede (lxNetPlugin)");
src = replaceMust(src,
  "    /* Só o plugin anuncia: evento do navegador já nasceu anunciado,\n"
  + "       e reanunciar criaria eco. O anúncio é o que alimenta o\n"
  + "       estado online do App no APK, onde o navegador nunca avisa. */\n"
  + "    if (changed && source === \"capacitor\") lxNetAnnounce();\n",
  "    /* Na Web o evento do navegador já nasceu anunciado; o anúncio\n"
  + "       repetido abaixo (lxNetAnnounce) só garante o estado inicial\n"
  + "       do App, que monta depois desta camada. */\n",
  "anúncio do plugin de rede");
src = cut(src,
  "  function lxNetWirePlugin() {",
  "  try {\n    window.addEventListener(\"online\", function () {",
  "registro do plugin de rede");
src = replaceMust(src,
  "      if (!lxNetPluginWired) lxNetApply(true, \"navegador\");",
  "      lxNetApply(true, \"navegador\");",
  "evento online do navegador");
src = replaceMust(src,
  "    window.addEventListener(\"offline\", function () { if (!lxNetPluginWired) lxNetApply(false, \"navegador\"); });",
  "    window.addEventListener(\"offline\", function () { lxNetApply(false, \"navegador\"); });",
  "evento offline do navegador");
src = cut(src,
  "  /* O plugin pode nascer depois desta camada",
  "  /* O App monta depois desta camada",
  "retentativas do plugin de rede");
src = replaceMust(src,
  "     Ajustes, plugin dizendo sem rede, ou navegador dizendo sem",
  "     Ajustes ou navegador dizendo sem",
  "comentário do lxOfflineNow");
// Copy honesta da Web nos erros de persistência (dev61): é o
// navegador, não "este aparelho".
src = replaceAllMust(src, "neste aparelho", "neste navegador", "erros dev61 (navegador)");

/* ================= extra dev69: só o portátil ================= */
let extra = fs.readFileSync(path.join(apkDir, "scripts", "apk-layer-extra.js"), "utf8");

// 7) Cabeçalho do extra -> porte Web.
const extraHeadEnd = extra.indexOf("*/");
must(extra.startsWith("  /*") && extraHeadEnd > 0, "cabeçalho do extra não encontrado");
extra = "  /* =====================================================================\n"
  + "     Web v24 — acréscimos portados do pacote dev69 + banco (parte portátil)\n"
  + "     ---------------------------------------------------------------------\n"
  + "     Fonte: apk/scripts/apk-layer-extra.js (dev69 + banco\n"
  + "     dev59/dev60), com os cortes\n"
  + "     só-APK do gerador (web/scripts/build-web-layer.js): sem plugin\n"
  + "     de microfone, sem Gemini/foto/arquivo no aparelho, sem backup\n"
  + "     em pasta nativa, sem Drive OAuth (e sem nenhum client ID),\n"
  + "     sem botão voltar do Android, sem haptics de plugin. O que\n"
  + "     fica é o comportamento inteiro que roda num navegador:\n"
  + "     busca quiet/estática, BR ao adicionar, coleções, importar,\n"
  + "     herói/onboarding, sons V6 embutidos, notificações, arte e\n"
  + "     mídia sem chave, estatísticas por abas e o cartão de sons/\n"
  + "     duração nos Ajustes. Nada disto toca no código do app.\n"
  + "     ===================================================================== */"
  + extra.slice(extraHeadEnd + 2);


// 7b) Superfície do banco: o extra dev69 carimba "apk" (~38 MB no
//     aparelho); na Web é "web" (★ cerca de 20 MB baixados para
//     este navegador) — é essa marca que a etapa do banco no
//     onboarding lê para dizer o peso certo. A build da camada
//     vira "1.0.3" (diagnóstico lê "1.0.3 (web)"); o carimbo da
//     fonte pode ser "dev69" (árvore dev) ou a versão da release
//     (árvore oficial) — os dois são aceitos e normalizados.
{
  const stampRe = /  \/\* Superfície do banco \(dev61\):[\s\S]*?\*\/\n  try \{ window\.__lxDbSurface = "apk"; window\.__lxLayerBuild = "[^"]+"; \} catch \(e\) \{ \/\* sem a marca, o app usa o modo APK dele \*\/ \}/;
  must(stampRe.test(extra), "superfície do banco (web): carimbo não encontrado");
  extra = extra.replace(stampRe,
    "  /* Superfície do banco (dev61), versão Web: \"web\" (★ cerca de\n"
    + "     20 MB baixados para este navegador), para a etapa do banco\n"
    + "     no onboarding dizer o peso certo — nunca o peso do APK. */\n"
    + "  try { window.__lxDbSurface = \"web\"; window.__lxLayerBuild = \"1.0.3\"; } catch (e) { /* sem a marca, o app lê a bandeira __LUMIERE_WEB__ */ }");
}

// 8) Armazenamento só-do-APK -> chave própria da Web. (NÃO reusar
//    "lumiere-web-v1": é a OLD_KEY da migração da v19.)
extra = replaceMust(extra,
  "  /* ---- armazenamento só do APK (chaves e tokens, fora do settings) ---- */\n"
  + "  var LX_APK_STORE_KEY = \"lumiere-apk-v1\";\n"
  + "  function lxApkStore() {\n"
  + "    try { var raw = window.localStorage.getItem(LX_APK_STORE_KEY); var o = raw ? JSON.parse(raw) : {}; return isRecord(o) ? o : {}; } catch (e) { return {}; }\n"
  + "  }\n"
  + "  function lxApkSet(k, v) { try { var o = lxApkStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; window.localStorage.setItem(LX_APK_STORE_KEY, JSON.stringify(o)); } catch (e) { /* sem guardar, o recurso pede a chave de novo */ } }\n"
  + "  function lxApkGet(k) { return lxApkStore()[k]; }",
  "  /* ---- armazenamento da camada Web (preferências da camada, fora\n"
  + "     do settings): sons, duração da notificação, estado das\n"
  + "     coleções. Chave própria da Web — sobrevive ao reset do app\n"
  + "     (que zera só o banco do catálogo), como no APK. ---- */\n"
  + "  var LX_WEB_STORE_KEY = \"lumiere-web-layer-v1\";\n"
  + "  function lxWebStore() {\n"
  + "    try { var raw = window.localStorage.getItem(LX_WEB_STORE_KEY); var o = raw ? JSON.parse(raw) : {}; return isRecord(o) ? o : {}; } catch (e) { return {}; }\n"
  + "  }\n"
  + "  function lxWebSet(k, v) { try { var o = lxWebStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; window.localStorage.setItem(LX_WEB_STORE_KEY, JSON.stringify(o)); } catch (e) { /* sem guardar, a preferência volta ao padrão */ } }\n"
  + "  function lxWebGet(k) { return lxWebStore()[k]; }",
  "armazenamento da camada");
extra = replaceAllMust(extra, "lxApkGet(", "lxWebGet(", "renomear lxApkGet");
extra = replaceAllMust(extra, "lxApkSet(", "lxWebSet(", "renomear lxApkSet");
extra = replaceAllMust(extra, "lumiere-apk-v1", "lumiere-web-layer-v1", "chave antiga nos comentários");
extra = replaceAllMust(extra, "lumiere-apk-db-v1", "lumiere-web-db-v1", "banco antigo nos comentários");

// 9) Microfone via plugin nativo: fora. A Web usa o
//    SpeechRecognition do navegador + envoltório resistente da v19.
//    O som/estado do microfone (seção seguinte) fica.
extra = cut(extra,
  "  /* ---- Microfone nativo (SpeechRecognition) ----",
  "  /* ---- Som e estado do microfone (2026-12-09) ----",
  "microfone nativo do extra");
extra = replaceMust(extra,
  "  /* ---- Som e estado do microfone (2026-12-09) ----",
  "  /* Microfone na Web: sem plugin nativo — vale o SpeechRecognition\n"
  + "     do navegador com o envoltório resistente da v19 (sessão única,\n"
  + "     retomadas de no-speech/network). Onde o navegador não tem\n"
  + "     reconhecimento de voz (ex.: Safari antigo), o botão segue o\n"
  + "     comportamento do próprio app. O som e o estado abaixo são os\n"
  + "     mesmos do pacote dev69. */\n"
  + "  /* ---- Som e estado do microfone (2026-12-09) ----",
  "nota do microfone Web");
extra = replaceMust(extra,
  "     O som é um arquivo do APK (assets/sounds/microfone.mp3, copiado\n"
  + "     para www/assets/sounds/ pelo build-apk-layer.js); se ele faltar,\n"
  + "     o microfone segue funcionando sem som. Diagnóstico:",
  "     O som é o microfone.mp3 da V6, embutido em data URI nesta\n"
  + "     camada (ver LX_SOUND_DATA); sem ele, o microfone segue\n"
  + "     funcionando sem som. Diagnóstico:",
  "comentário do som do microfone");
extra = replaceMust(extra,
  "  var LX_MIC_SOUND_URL = \"./assets/sounds/microfone.mp3\";\n",
  "",
  "URL solta do som do microfone (não usada; o som vai embutido)");

// 10) Sons V6 embutidos em data URI (binário não viaja no push).
const LX_SOUNDS = [
  ["intro", "intro-projetor.mp3"],
  ["adicionar", "adicionar.mp3"],
  ["assistido", "assistido.mp3"],
  ["favorito", "favorito.mp3"],
  ["roleta", "roleta.mp3"],
  ["microfone", "microfone.mp3"],
];
const soundData = {};
LX_SOUNDS.forEach(function (pair) {
  const p = path.join(soundsDir, pair[1]);
  must(fs.existsSync(p), "som V6 não encontrado: " + p);
  soundData[pair[0]] = "data:audio/mpeg;base64," + fs.readFileSync(p).toString("base64");
});
extra = replaceMust(extra,
  "     eletrônico. Os 6 MP3 vivem em assets/sounds/ e são copiados para\n"
  + "     www/assets/sounds/ pelo build-apk-layer.js; sem eles o build\n"
  + "     falha (não se finge som que não existe).",
  "     eletrônico. Os 6 MP3 vivem em assets/sounds/ das fontes e o gerador\n"
  + "     da Web os embute em data URI (LX_SOUND_DATA) — binário não\n"
  + "     viaja no push, e sem qualquer um deles o build falha (não se\n"
  + "     finge som que não existe).",
  "comentário dos sons embutidos");
extra = replaceMust(extra,
  "  function lxPlaySoundFile(id, vol) {",
  "  /* Os 6 MP3 da V6 embutidos pelo gerador (data URI): a Web é só\n"
  + "     arquivos de texto no repositório, então o som viaja no JS. */\n"
  + "  var LX_SOUND_DATA = " + JSON.stringify(soundData) + ";\n"
  + "  function lxPlaySoundFile(id, vol) {",
  "embutir LX_SOUND_DATA");
extra = replaceMust(extra,
  "      var a = new Audio(\"./assets/sounds/\" + def.file);",
  "      var a = new Audio(LX_SOUND_DATA[id] || (\"./assets/sounds/\" + def.file));",
  "tocar o som embutido");

// 11) Haptics via plugin: fora; fica navigator.vibrate.
extra = replaceMust(extra,
  "  function lxHapticsPlugin() { try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; } catch (e) { return null; } }\n"
  + "  function lxVibrateOnce(ms) {\n"
  + "    var Hp = lxHapticsPlugin();\n"
  + "    if (Hp && typeof Hp.vibrate === \"function\") {\n"
  + "      try { var r = Hp.vibrate({ duration: ms }); if (r && typeof r.catch === \"function\") r.catch(function () { /* sem háptico, a ação segue */ }); return; } catch (e) { /* cai no vibrate do navegador */ }\n"
  + "    }\n"
  + "    try { if (typeof navigator !== \"undefined\" && typeof navigator.vibrate === \"function\") navigator.vibrate(ms); } catch (e) { /* sem háptico, a ação segue */ }\n"
  + "  }",
  "  /* Na Web não há plugin de haptics: vale o navigator.vibrate do\n"
  + "     navegador (onde ele existe — no iOS, não existe, e o feedback\n"
  + "     tátil simplesmente não acontece; nada quebra). */\n"
  + "  function lxVibrateOnce(ms) {\n"
  + "    try { if (typeof navigator !== \"undefined\" && typeof navigator.vibrate === \"function\") navigator.vibrate(ms); } catch (e) { /* sem háptico, a ação segue */ }\n"
  + "  }",
  "haptics sem plugin");
extra = replaceMust(extra,
  "     para erro/aviso. Sem o plugin, navigator.vibrate com o mesmo\n"
  + "     padrão ([12, 90, 12]). */",
  "     para erro/aviso, via navigator.vibrate ([12, 90, 12]). */",
  "comentário do haptic duplo");
extra = replaceMust(extra,
  "        if (typeof navigator !== \"undefined\" && typeof navigator.vibrate === \"function\" && !lxHapticsPlugin()) { navigator.vibrate([12, 90, 12]); return; }",
  "        if (typeof navigator !== \"undefined\" && typeof navigator.vibrate === \"function\") { navigator.vibrate([12, 90, 12]); return; }",
  "haptic duplo sem plugin");

// 12) O bloco só-APK inteiro: Gemini/foto/vídeo/arquivo, backup
//     offline em pasta nativa, Drive OAuth PKCE (+ Custom Tab,
//     esconder Drive, linha do último backup) e o registro do botão
//     voltar do Android. Dele só se salva o helper de fechar o
//     diálogo do topo, que o reset-nav usa para drenar overlays.
let backHelper;
{
  const a = extra.indexOf("  function lxBackVisible(el) {");
  must(a >= 0, "lxBackVisible não encontrado");
  const b = extra.indexOf("  function lxInstallBackButton() {", a);
  must(b > a, "lxInstallBackButton não encontrado");
  backHelper = extra.slice(a, b);
  // Sem o aviso fixo do backup offline (não existe na Web).
  backHelper = cut(backHelper,
    "      // 1) Aviso fixo do backup offline da camada: \"Entendi\" dispensa.",
    "      // 2) Diálogo no topo:",
    "passo do aviso offline no helper de voltar");
  backHelper = backHelper.replace("// 2) Diálogo no topo:", "// 1) Diálogo no topo:");
  backHelper = backHelper.replace("// 3) Sem diálogo:", "// 2) Sem diálogo:");
  // Sem sair do app (dev66): na Web não há callback nativo nem
  // "exit" — nada para voltar = false, e o voltar segue o do
  // navegador (popstate, na camada só-da-Web).
  backHelper = replaceMust(backHelper,
    "      // 4) Nada para voltar: raiz. Via callback nativo (dev66),\n"
    + "      //    quem sai é o MainActivity ao ouvir \"exit\"; via plugin,\n"
    + "      //    App.exitApp como antes.\n"
    + "      if (nativePress) return \"exit\";\n"
    + "      var App = lxBackAppPlugin();\n"
    + "      if (App && App.exitApp) { try { App.exitApp(); } catch (e) { /* o app segue aberto */ } }\n"
    + "      return \"handled\";",
    "      // 3) Nada para voltar: na Web não há app para sair.\n"
    + "      return false;",
    "fim do helper de voltar sem exit");
  backHelper = replaceMust(backHelper,
    "function lxHandleSystemBackInternal(nativePress) {",
    "function lxHandleSystemBackInternal() {",
    "helper de voltar sem nativePress");
  must(!backHelper.includes("Capacitor"), "helper de voltar ainda referencia plugin");
  must(!backHelper.includes("exitApp"), "helper de voltar ainda sai do app");
  must(!backHelper.includes("lx-offline-done"), "helper de voltar ainda cita o aviso offline");
  // Estado do diagnóstico (dev65) + entrada pública: o popstate da
  // camada só-da-Web chama __lxHandleSystemBack; o cartão do banco
  // lê __lxBackStatus (registered/native false na Web, honesto).
  backHelper = "  var LX_BACK_STATUS = { registered: false, native: false, attempts: 0, lastError: null, lastPressAt: null, lastAction: null };\n"
    + backHelper
    + "  function lxHandleSystemBack() {\n"
    + "    var r = lxHandleSystemBackInternal();\n"
    + "    LX_BACK_STATUS.lastAction = r === \"handled\" ? \"handled\" : \"none\";\n"
    + "    return r === \"handled\";\n"
    + "  }\n"
    + "  window.__lxBackStatus = function () {\n"
    + "    return { registered: LX_BACK_STATUS.registered, native: LX_BACK_STATUS.native, attempts: LX_BACK_STATUS.attempts,\n"
    + "      lastError: LX_BACK_STATUS.lastError, lastPressAt: LX_BACK_STATUS.lastPressAt,\n"
    + "      lastAction: LX_BACK_STATUS.lastAction };\n"
    + "  };\n";
}
extra = cut(extra,
  "  /* ---- Gemini: a IA de identificação, direto do aparelho ---- */",
  "  /* ---- Mídia do detalhe sem chave (abas Imagens e Vídeo) ----",
  "bloco só-APK (Gemini/arquivo/backup offline/Drive/voltar Android)");
extra = replaceMust(extra,
  "  /* ---- Mídia do detalhe sem chave (abas Imagens e Vídeo) ----",
  "  /* Buracos honestos da Web (o que o bloco cortado fazia no APK):\n"
  + "     identificação por foto/vídeo e leitura de PDF/CBR/CBZ/EPUB não\n"
  + "     rodam no navegador sem servidor — a câmera segue escondida e\n"
  + "     os stubs da v19 respondem (TXT continua lido). Backup offline\n"
  + "     em pasta e Google Drive automático também não: na Web o backup\n"
  + "     é baixar/importar o arquivo (manual), e os stubs de Drive da\n"
  + "     v19 dizem isso. Nenhum client ID do Drive existe neste código.\n"
  + "     Do botão voltar do Android fica só o helper abaixo — sem\n"
  + "     listener nativo — porque o reset-nav o usa para fechar\n"
  + "     overlays ao resetar. Diagnóstico: window.__lxHandleSystemBack. */\n"
  + backHelper
  + "  window.__lxHandleSystemBack = lxHandleSystemBack;\n"
  + "\n"
  + "  /* ---- Mídia do detalhe sem chave (abas Imagens e Vídeo) ----",
  "inserir helper de voltar + nota dos buracos");
extra = replaceMust(extra,
  "     detalhe rende o item do estado — App.tsx: o item vem de",
  "     detalhe rende o item do estado — App.tsx: o item vem de",
  "sanidade (marcador conhecido do extra)");

// 13) Cartão de Ajustes: sai Gemini + pasta offline; ficam Sons,
//     Feedback tátil e Duração da notificação.
extra = replaceMust(extra,
  "  /* ---- Cartão só do APK nos Ajustes (chave do Gemini) ----\n"
  + "     O campo da chave some quando ela já está salva (só uma linha de\n"
  + "     status + \"Trocar chave\", 2026-12-09): a chave é pessoal, NUNCA\n"
  + "     embutida no APK — sem chave salva, o campo aparece para configurar.\n"
  + "     O Drive não tem cartão aqui (e está desativado temporariamente,\n"
  + "     ver LX_DRIVE_DISABLED): o ID de cliente OAuth já vem embutido\n"
  + "     na camada e o código do Drive fica guardado, sem apagar nada. */",
  "  /* ---- Cartões da camada Web nos Ajustes: Sons, Feedback tátil e\n"
  + "     Duração da notificação. (Os cartões de chave do Gemini e de\n"
  + "     pasta do backup offline são só do APK e não vêm para a Web.) */",
  "cabeçalho do cartão de Ajustes");
extra = replaceAllMust(extra, "LX_APK_T", "LX_WEB_T", "renomear LX_APK_T");
extra = replaceAllMust(extra, "lxApkLang", "lxWebLang", "renomear lxApkLang");
extra = replaceAllMust(extra, "lxApkToggleBtn", "lxWebToggleBtn", "renomear lxApkToggleBtn");
extra = replaceAllMust(extra, "lxApkBuildCards", "lxWebBuildCards", "renomear lxApkBuildCards");
extra = replaceAllMust(extra, "lxApkScanSettings", "lxWebScanSettings", "renomear lxApkScanSettings");
extra = replaceAllMust(extra, "lx-apk-cards", "lx-web-cards", "classe dos cartões");
// Textos do Gemini/pasta (pt, depois en — o segundo corte pega o en).
extra = cut(extra, "        geminiTitle:", "        soundsTitle:", "textos Gemini/pasta (pt)");
extra = cut(extra, "        geminiTitle:", "        soundsTitle:", "textos Gemini/pasta (en)");
// Funções dos cartões cortados.
extra = cut(extra,
  "    function lxApkFieldCard(title, text, ph, getVal, onSave) {",
  "    function lxApkFolderCard() {",
  "cartão da chave Gemini");
extra = cut(extra,
  "    function lxApkFolderCard() {",
  "    /* ---- Cartões só do APK nos Ajustes: Sons V6 + Feedback tátil ----",
  "cartão da pasta offline");
extra = replaceMust(extra,
  "    /* ---- Cartões só do APK nos Ajustes: Sons V6 + Feedback tátil ----\n"
  + "       O mestre de sons começa DESLIGADO; o tátil começa LIGADO. Os\n"
  + "       cartões vivem no mesmo lx-web-cards do Gemini/backup, então o\n"
  + "       scanner os recoloca se o app redesenhar os Ajustes. */",
  "    /* ---- Cartões nos Ajustes: Sons V6 + Feedback tátil ----\n"
  + "       Só a intro vem ligada por padrão; o tátil vem ligado. Os\n"
  + "       cartões vivem num lx-web-cards próprio, então o scanner os\n"
  + "       recoloca se o app redesenhar os Ajustes. */",
  "comentário dos cartões de sons");
// Montagem: só Sons + Tátil + Duração.
extra = cut(extra,
  "      var geminiCard = lxApkFieldCard(",
  "      wrap.appendChild(lxSoundsCard());",
  "montagem dos cartões Gemini/pasta");
extra = replaceMust(extra,
  "    function lxWebBuildCards() {\n      var T = LX_WEB_T[lxWebLang()];\n      var wrap = document.createElement(\"div\");",
  "    function lxWebBuildCards() {\n      var wrap = document.createElement(\"div\");",
  "montagem dos cartões sem textos cortados");
extra = replaceMust(extra,
  "setInterval(function () { try { lxWebScanSettings(); lxApkHideDrive(); lxApkShowLastBackup(); } catch (e) { /* os Ajustes seguem sem os cartões */ } }, 700);",
  "setInterval(function () { try { lxWebScanSettings(); } catch (e) { /* os Ajustes seguem sem os cartões */ } }, 700);",
  "scanner dos Ajustes sem Drive/backup");

// 13b) Textos do banco de dados: a verdade da Web. No APK o banco
//      já vai dentro do app ("guardado no aparelho", estrela de
//      ~38 MB do dataset de origem); na Web os pacotes são baixados
//      do próprio site depois da ativação (cerca de 20 MB no total:
//      títulos ~10,3 MB no pré-carregamento, bios ~10 MB só ao
//      abrir uma bio) e ficam na memória/cache deste navegador.
extra = replaceMust(extra,
  '        dbStar: "★ Cerca de 38 MB",',
  '        dbStar: "★ Cerca de 20 MB",',
  "estrela do banco (pt)");
extra = replaceMust(extra,
  '        dbText: "Um banco guardado no aparelho, com títulos e biografias, para a busca responder bem mais rápido. Sem ele, o app fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",',
  '        dbText: "Um banco com títulos e biografias, baixado para este navegador, para a busca responder bem mais rápido. Sem ele, a página fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",',
  "texto do banco (pt)");
extra = replaceMust(extra,
  '        dbNote: "Agora a Lumière pode guardar um banco de dados no aparelho (★ cerca de 38 MB, títulos e biografias juntos) para a busca responder bem mais rápido.',
  '        dbNote: "Agora a Lumière pode baixar um banco de dados para este navegador (★ cerca de 20 MB, títulos e biografias juntos) para a busca responder bem mais rápido.',
  "nota do banco (pt)");
extra = replaceMust(extra,
  '        dbStar: "★ About 38 MB",',
  '        dbStar: "★ About 20 MB",',
  "estrela do banco (en)");
extra = replaceMust(extra,
  '        dbText: "A database kept on the device, with titles and biographies, so search answers much faster. Without it, the app stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like.",',
  '        dbText: "A database with titles and biographies, downloaded to this browser, so search answers much faster. Without it, the page stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like.",',
  "texto do banco (en)");
extra = replaceMust(extra,
  '        dbNote: "Lumière can now keep a database on the device (★ about 38 MB, titles and biographies together) so search answers much faster.',
  '        dbNote: "Lumière can now download a database to this browser (★ about 20 MB, titles and biographies together) so search answers much faster.',
  "nota do banco (en)");
extra = replaceMust(extra,
  "a busca usa o banco de dados guardado neste aparelho, e o cadastro manual continua aqui para o que não estiver nele.",
  "a busca usa o banco de dados guardado neste navegador, e o cadastro manual continua aqui para o que não estiver nele.",
  "aviso offline do banco (Web)");

// 13c) Erro de persistência do banco (dev61) na copy da Web.
extra = replaceMust(extra,
  '        dbSaveError: "Não consegui guardar essa escolha neste aparelho. Libere espaço e toque de novo.",',
  '        dbSaveError: "Não consegui guardar essa escolha neste navegador. Libere espaço e toque de novo.",',
  "dbSaveError (pt, navegador)");
extra = replaceMust(extra,
  '        dbSaveError: "I couldn\'t save that choice on this device. Free up some space and tap again.",',
  '        dbSaveError: "I couldn\'t save that choice in this browser. Free up some space and tap again.",',
  "dbSaveError (en, browser)");

// 14) Comentários que ainda diziam APK onde a Web é o assunto.
extra = replaceAllMust(extra,
  "Sem chave do TMDB sincronizada no APK, a",
  "Sem chave do TMDB sincronizada na Web, a",
  "comentário da mídia sem chave");
extra = replaceAllMust(extra,
  "chave separada do APK",
  "chave separada da camada",
  "comentários da chave separada");
extra = replaceAllMust(extra,
  "marcador velho da chave do APK",
  "marcador velho da chave da camada",
  "comentário do marcador da intro");
extra = replaceAllMust(extra,
  "ainda no APK antigo",
  "ainda na versão antiga",
  "comentário da intro antiga");
extra = replaceAllMust(extra,
  "ficar lixo no aparelho de quem já",
  "ficar lixo no navegador de quem já",
  "comentário do lixo da intro");

/* ================= juntar: extra antes do fechamento ================= */
must(src.trimEnd().endsWith("})();"), "fechamento do IIFE não encontrado");
src = src.replace(/\n\}\)\(\);\s*$/, "\n" + extra + "\n})();\n");

/* ================= checagens finais ================= */
["P3216", "apps.googleusercontent.com", "Capacitor", "lumiere-apk-db",
  "lumiere-apk-v1", "lxApk", "LX_APK", "geminiApiKey", "lxGemini",
  "LX_DRIVE", "lxDrive", "lxOfflineFolder", "lxOfflineBackup",
  "lx-offline-done", "lx-offline-last", "lx-offline-folder", "lx-ext",
  "lu-updates", "luFetchLatest", "luAutoCheck", "LxSpeechRecognition",
  "lxSpeechPlugin", "__lxInstallBackButton", "backButton", "exitApp",
  "lxHapticsPlugin", "offlineBackupFolder", "__lxNativeBackPress",
  "lxNetPlugin", "lxNetWirePlugin", "__lxDbSurface = \"apk\"",
  "__lxLayerBuild = \"dev69\"", 'var APP_VERSION = "1.0";',
  "★ Cerca de 38 MB", "★ About 38 MB"].forEach(function (bad) {
  must(!src.includes(bad), "resíduo só-APK sobreviveu na camada Web: " + bad);
});
['var DB_KEY = "lumiere-web-db-v1";', "lumiere-web-layer-v1",
  "window.location.origin !== \"https://localhost\"",
  "checkApkUpdate", "fillMissingSynopses", "lxBrAfterAdd", "__lxBr",
  "lx-search-quiet", "LX_STATIC_LAST_SUGGESTIONS", "__lxHero",
  "__lxResetNav", "__lxSounds", "LX_SOUND_DATA", "lxPlaySound",
  "lxHaptic", "navigator.vibrate", "lxSoundsCard", "lxToastDurationCard",
  "lxHandleSystemBack", "VoiceSession", "getDriveStatus",
  "lxDbCard", "lxDbBalloonScan", "lxDbOfflineSearch", "lxOfflineNow",
  "databaseEnabled", "assets/db/lumiere-db-v1-film.json",
  "lumiere-db-v1-bios.json", ".part", "★ Cerca de 20 MB",
  "extractTitlesFromFile", "identifyFromPhoto",
  'button[aria-label^="Identificar pela câmera"]',
  "getExternalSuggestions", "__lxColl", "lxCollAccept",
  "intro-projetor.mp3", "lxPersistDbChoice", "choiceSaveError",
  "needsEnrich", "lxEnrichPending", "__lxOfflineDbDiag",
  "lxNetDiag", "network: lxNetDiag", "__lxBackStatus",
  'window.__lxDbSurface = "web"', 'window.__lxLayerBuild = "1.0.3"',
  "it.manual", "lxDbBalloon", "dbSaveError",
  'var APP_VERSION = "1.0.3";', "collView", "__lxColl",
  /* dev69: Exibição único (guarda) + diagnóstico atrás do botão */
  "data-lx-coll-view-ctrls", "lx-db-analyze", "Analisar banco de dados",
  "lx-db-diag-wrap"].forEach(function (good) {
  must(src.includes(good), "faltou na camada Web: " + good);
});
const dataUris = (src.match(/data:audio\/mpeg;base64,/g) || []).length;
must(dataUris === 6, "esperados 6 sons embutidos, achei " + dataUris);

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, src);
console.log("wrote", path.relative(webDir, outPath), Buffer.byteLength(src) + " bytes",
  "(fontes em " + apkDir + ")");
