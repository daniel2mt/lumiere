/* =====================================================================
   Lumière Web v24 — camada local (substitui SOMENTE o transporte/servidor)

   O app é o bundle dev69 (lumiere-app-v24.js), igual ao testado
   salvo as 3 ocorrências do rótulo de versão 1.0.2 -> 1.0.3,
   nenhuma outra alteração: ele conversa com o servidor chamando ações
   por POST em "./actions" com {action, args} e lendo {data}/{error}.
   Aqui esse contrato é atendido dentro do navegador, SEM servidor:
   catálogo/coleções/ajustes em localStorage (DB_KEY
   "lumiere-web-db-v1", a mesma de sempre — nada se perde na troca
   de versão) e buscas direto às fontes públicas com CORS aberto.
   Gerado por web/scripts/build-web-layer.js a partir de
   scripts/lumiere-local-v19.js + apk-layer-extra.js (dev69 +
   banco), com os cortes só-APK documentados no
   gerador. Os pacotes do banco são arquivos estáticos em
   assets/db/ (bios em 3 partes remontadas aqui). O terceiro
   canal da classificação BR (Wikidata) e a remoção da seção
   Atualizações vivem em lumiere-local-web-v24.js.
   ===================================================================== */
(function () {
  "use strict";

  var realFetch = window.fetch.bind(window);
  var DB_KEY = "lumiere-web-db-v1";
  /* A escolha do banco de dados também mora numa chave pequena
     separada (dev61): ela era só um campo dentro do banco inteiro,
     e quando o saveDb() falhava por quota do localStorage (cache kv
     sem poda enchendo o armazenamento) a ativação se perdia em
     silêncio ao reabrir o app. A chave pequena grava e é relida
     para conferir; o banco inteiro continua sendo a fonte do resto
     e é reconciliado com ela ao abrir. Deriva do DB_KEY para a Web
     e o APK (que troca o DB_KEY no build) nunca se misturarem. */
  var DB_CHOICE_KEY = DB_KEY + ":database-enabled";
  var OLD_KEY = "lumiere-web-v1";
  var OMDB_KEY = "thewdb";
  var APP_VERSION = "1.0.3";

  /* ---------------- storage ---------------- */
  function defaultSettings() {
    return {
      theme: "system", language: "pt", badgeCorner: "tl", displayMode: "poster",
      displaySize: "medium", sortBy: "added", backupLocation: "", backupSchedule: "off",
      backupTime: "21:00", backupLastAt: 0, backupDue: false, tzOffsetMinutes: 180,
      animeTitleLang: "en", transitionsEnabled: true, gradientEnabled: true,
      forceOffline: false, interests: [], colorTheme: "projector", showRoulette: true,
      showCollections: true, cacheLimitMb: 100, tmdbApiKey: "", tmdbSyncedAt: 0, fanartApiKey: "",
      /* Banco de dados local (opcional, 2026-12-11): null = ainda não
         perguntado (o balão do início pergunta), true = ativado,
         false = não ativado. Vive nos ajustes de propósito: o reset
         zera os ajustes e a pergunta volta no onboarding, como deve
         ser. Quem já usava o app ganha null pelo fillDefaultSettings
         e é perguntado uma vez. */
      databaseEnabled: null
    };
  }
  function defaultDb() {
    return {
      v: 1, nextItemId: 1, nextCollId: 1,
      items: [], collections: [], links: [], dismissed: [],
      episodes: [], seasonRatings: [], jobs: [], kv: {},
      settings: defaultSettings()
    };
  }
  /* Bancos salvos antes de um ajuste existir ganham o valor padrão dele —
     é assim que o limite do cache fica marcado em 100 MB (a barrinha vai de
     20 a 300) para quem nunca mexeu nesse ajuste. */
  function fillDefaultSettings() {
    var d = defaultSettings();
    Object.keys(d).forEach(function (k) { if (db.settings[k] === undefined) db.settings[k] = d[k]; });
  }
  var db = null;
  /* Último erro de gravação, para nunca ser silêncio (dev61): o
     cartão do banco de dados nos Ajustes mostra isto quando a
     escolha não grava, em vez de fingir que ativou. */
  var lxLastSaveError = null;
  var lxDbChoiceError = null;
  /* Tamanho aproximado do cache kv em caracteres (o que o
     localStorage conta), mantido pelo kvPut para aplicar o limite
     de cache de verdade sem serializar o kv inteiro a cada escrita.
     null = ainda não medido; a primeira medição é uma varredura. */
  var lxKvApproxBytes = null;
  function lxKvEntryBytes(key, entry) {
    try { return String(key).length + JSON.stringify(entry).length; } catch (e) { return String(key).length; }
  }
  function lxKvMeasure() {
    var total = 0;
    if (db && db.kv) Object.keys(db.kv).forEach(function (k) { total += lxKvEntryBytes(k, db.kv[k]); });
    lxKvApproxBytes = total;
    return total;
  }
  function lxCacheLimitBytes() {
    var mb = db && db.settings ? Number(db.settings.cacheLimitMb) : NaN;
    if (!isFinite(mb) || mb <= 0) mb = 100;
    return Math.floor(mb * 1024 * 1024);
  }
  /* Poda o cache regenerável (kv) até caber em maxBytes, do mais
     velho para o mais novo — o kv é só cache de busca/arte/bio e
     se refaz sozinho; catálogo, coleções e ajustes nunca são
     podados. Devolve quantas entradas saíram. */
  function lxPruneKv(maxBytes) {
    if (!db || !db.kv) return 0;
    var keys = Object.keys(db.kv);
    if (!keys.length) { lxKvApproxBytes = 0; return 0; }
    var rows = keys.map(function (k) {
      var e = db.kv[k];
      return { k: k, at: e && typeof e.at === "number" ? e.at : 0, bytes: lxKvEntryBytes(k, e) };
    });
    var total = rows.reduce(function (a, r) { return a + r.bytes; }, 0);
    if (total <= maxBytes) { lxKvApproxBytes = total; return 0; }
    rows.sort(function (a, b) { return a.at - b.at; });
    var removed = 0;
    for (var i = 0; i < rows.length && total > maxBytes; i++) {
      delete db.kv[rows[i].k];
      total -= rows[i].bytes;
      removed++;
    }
    lxKvApproxBytes = total;
    return removed;
  }
  function saveDb() {
    if (!db) return false;
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
      lxLastSaveError = null;
      return true;
    } catch (e) {
      lxLastSaveError = e;
    }
    /* Quota (dev61): antes o erro era engolido e tudo o que tinha
       mudado — inclusive ativar o banco — se perdia ao reabrir.
       Agora o cache regenerável é podado aplicando o limite de
       cache de verdade e a gravação tenta de novo; se ainda não
       couber (o limite da barrinha, 20–300 MB, é maior que a quota
       real do localStorage), o alvo cai pela metade a cada
       tentativa até o kv esvaziar — o que não é cache sempre tem
       a chance de gravar. Só desiste quando nem sem cache cabe,
       e aí o erro fica registrado para a tela mostrar. */
    var target = lxCacheLimitBytes();
    for (var attempt = 0; attempt < 24; attempt++) {
      lxPruneKv(target);
      try {
        localStorage.setItem(DB_KEY, JSON.stringify(db));
        lxLastSaveError = null;
        return true;
      } catch (e2) {
        lxLastSaveError = e2;
        if (!db.kv || !Object.keys(db.kv).length) break;
        target = target > 2048 ? Math.floor(target / 2) : 0;
      }
    }
    return false;
  }
  /* Chave pequena da escolha do banco: gravar, reler e conferir.
     Devolve true só quando o que está guardado é exatamente a
     escolha pedida (null = chave ausente, ainda não perguntado). */
  function lxReadDbChoiceKey() {
    try {
      var raw = localStorage.getItem(DB_CHOICE_KEY);
      if (raw === "1") return true;
      if (raw === "0") return false;
      return null;
    } catch (e) { return null; }
  }
  function lxWriteDbChoiceKey(v) {
    try {
      if (v === null) localStorage.removeItem(DB_CHOICE_KEY);
      else localStorage.setItem(DB_CHOICE_KEY, v === true ? "1" : "0");
    } catch (e) { return false; }
    return lxReadDbChoiceKey() === v;
  }
  /* Reconcilia a escolha ao abrir: a chave pequena manda (ela
     sobrevive à quota que derrubava o banco inteiro); sem ela,
     quem já tinha escolhido nos ajustes ganha a chave pequena
     agora, para a escolha nunca mais depender só do banco. */
  function lxReconcileDbChoice() {
    if (!db || !db.settings) return;
    var small = lxReadDbChoiceKey();
    if (small !== null) db.settings.databaseEnabled = small;
    else if (db.settings.databaseEnabled === true || db.settings.databaseEnabled === false) {
      lxWriteDbChoiceKey(db.settings.databaseEnabled);
    }
  }
  /* Escrita do cache em lote (APK, 2026-12-09, 5ª rodada — busca
     congelando): o kvPut antigo serializava o BANCO INTEIRO e
     escrevia no localStorage a cada chamada — e uma busca faz
     ~10 escritas (cache da busca, dicionário pt por resultado,
     pôsteres, títulos localizados), vezes 2 fases por tecla. No
     WebView do Android cada escrita síncrona é I/O em disco na
     thread principal: dezenas delas por tecla travavam a digitação.
     O cache agora só muda na memória e a escrita é uma só, 400 ms
     depois da última mudança da rajada; sair do app (ou escondê-lo)
     descarrega na hora. Só o cache passa por aqui — todo o resto
     (catálogo, coleções, ajustes) continua chamando saveDb() direto
     e na hora. O cache é regenerável: se o app morrer antes do
     descarregamento, o pior que acontece é buscar de novo. */
  var saveDbTimer = null;
  function scheduleSaveDb() {
    try {
      if (saveDbTimer) return;
      saveDbTimer = setTimeout(function () { saveDbTimer = null; saveDb(); }, 400);
    } catch (e) { saveDb(); }
  }
  function flushSaveDb() {
    try { if (saveDbTimer) { clearTimeout(saveDbTimer); saveDbTimer = null; saveDb(); } } catch (e) {}
  }
  try {
    if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", function () { try { if (document.visibilityState === "hidden") flushSaveDb(); } catch (e) {} });
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("pagehide", flushSaveDb);
  } catch (e) { /* sem o descarregamento, vale o temporizador */ }
  function loadDb() {
    if (db) return db;
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) { db = JSON.parse(raw); if (db && db.v === 1 && db.settings) { fillDefaultSettings(); lxReconcileDbChoice(); return db; } }
    } catch (e) { /* fall through to fresh db */ }
    db = defaultDb();
    migrateOldWeb();
    lxReconcileDbChoice();
    saveDb();
    return db;
  }
  /* A coleção que Daniel já tinha nesta versão web (chave antiga)
     entra inteira na nova base — nenhum título se perde na troca. */
  function migrateOldWeb() {
    var old = null;
    try { old = JSON.parse(localStorage.getItem(OLD_KEY) || "null"); } catch (e) { old = null; }
    if (!old || !Array.isArray(old.items)) return;
    var idMap = {};
    old.items.forEach(function (o) {
      var id = db.nextItemId++;
      idMap[o.id] = id;
      var scores = [];
      if (o.scores && typeof o.scores === "object") {
        Object.keys(o.scores).forEach(function (k) {
          var v = o.scores[k];
          if (typeof v === "number" && isFinite(v)) scores.push({ source: k, display: String(v), normalized: Math.round(v * 10) });
        });
      }
      var age = null;
      if (o.ageRating === "L") age = 0;
      else if (o.ageRating && /^\d+$/.test(String(o.ageRating))) age = parseInt(o.ageRating, 10);
      var castNames = o.cast ? String(o.cast).split(",").map(function (s) { return s.trim(); }).filter(Boolean) : [];
      db.items.push({
        id: id, kind: o.type === "tv" ? "series" : (o.type === "anime" ? "anime" : "film"),
        title: o.title || "Sem título", originalTitle: o.originalTitle || null,
        titleEn: null, titleJp: null, titlePref: null,
        year: o.year || null, endYear: null, director: o.director || null,
        writers: [], castNames: castNames, genres: Array.isArray(o.genres) ? o.genres : [],
        countries: [], trueOriginalTitle: null,
        synopsisPt: o.overview || null, synopsisEn: o.overview || null,
        runtimeMin: o.runtimeMin || null, imdbId: null, tvmazeId: null,
        posterUrl: o.poster || null, posterColor: null, backdropUrl: o.backdrop || null,
        customPoster: false, ageRatingBr: age, ageRatingState: age !== null ? "ok" : null,
        status: ["soon", "watched", "someday"].indexOf(o.status) >= 0 ? o.status : "someday",
        favorite: !!o.favorite, personalRating: (o.rating === null || o.rating === undefined || o.rating === "") ? null : Number(o.rating),
        notes: o.notes || "", watchedDate: o.watchedDate || null, scores: scores,
        animType: null, seriesFormat: o.seriesFormat || null,
        dramaKind: o.dramaKind === "novela" || o.dramaKind === "dorama" ? o.dramaKind : null,
        specialKind: o.specialKind === "standup" || o.specialKind === "kids" ? o.specialKind : null,
        shortOverride: null, seriesStatus: null, animeOrigin: null, animeDemographic: null,
        animeThemes: [], animeType: null,
        createdAt: o.addedAt ? new Date(o.addedAt).toISOString() : new Date().toISOString()
      });
      if (Array.isArray(o.seasons)) {
        o.seasons.forEach(function (s, si) {
          var watched = Math.min(Number(s.watched) || 0, Number(s.episodes) || 0);
          for (var ep = 1; ep <= watched; ep++) {
            db.episodes.push({ itemId: id, season: si + 1, episode: ep, epTitle: null, epTitleAlt: null, airdate: null, watched: true, watchedAt: null, rating: null });
          }
        });
      }
    });
    if (Array.isArray(old.collections)) {
      old.collections.forEach(function (c) {
        var cid = db.nextCollId++;
        db.collections.push({ id: cid, name: c.name || "Coleção", kind: c.kind === "saga" ? "saga" : "filmography" });
        (c.itemIds || []).forEach(function (oid) {
          if (idMap[oid]) db.links.push({ collectionId: cid, itemId: idMap[oid] });
        });
      });
    }
    var os = old.settings || {};
    if (os.lang) db.settings.language = os.lang;
    if (os.theme) db.settings.theme = os.theme;
    if (os.badgeCorner) db.settings.badgeCorner = os.badgeCorner;
    if (os.view === "titles") db.settings.displayMode = "titles";
    if (os.view === "posters") db.settings.displayMode = "poster";
    if (os.size === "s") db.settings.displaySize = "small";
    if (os.size === "m") db.settings.displaySize = "medium";
    if (os.size === "l") db.settings.displaySize = "large";
    if (typeof os.tmdbKey === "string" && os.tmdbKey) { db.settings.tmdbApiKey = os.tmdbKey; db.settings.tmdbSyncedAt = Date.now(); }
    if (Array.isArray(os.interests) && os.interests.length) db.settings.interests = os.interests.slice();
    if (typeof os.showCollections === "boolean") db.settings.showCollections = os.showCollections;
    if (typeof os.showRoulette === "boolean") db.settings.showRoulette = os.showRoulette;
    if (typeof os.transitions === "boolean") db.settings.transitionsEnabled = os.transitions;
  }

  /* ---------------- small helpers (same rules as the server) ---------------- */
  function isRecord(v) { return typeof v === "object" && v !== null && !Array.isArray(v); }
  function str(v) { return typeof v === "string" && v !== "N/A" ? v : null; }
  function num(v) { var n = typeof v === "number" ? v : (typeof v === "string" ? Number(v) : NaN); return Number.isFinite(n) ? n : null; }
  function normTitle(t) {
    return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  /* Distância de edição (Damerau–Levenshtein): quantos passos separam
     o que foi digitado do título certo. É o que permite aceitar um erro
     de digitação pequeno — "clubi da luta" está a 1 passo de "clube da
     luta" — sem transformar a busca numa lista de coisas parecidas. */
  function editDist(a, b) {
    var la = a.length, lb = b.length;
    if (a === b) return 0;
    if (!la) return lb;
    if (!lb) return la;
    if (Math.abs(la - lb) > 3) return 99;
    var pp = [], prev = [], cur = [], i, j;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur[0] = i;
      for (j = 1; j <= lb; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        var v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) v = Math.min(v, pp[j - 2] + 1);
        cur[j] = v;
      }
      pp = prev; prev = cur; cur = [];
    }
    return prev[lb];
  }
  /* Interpretação aberta do título: quem busca não precisa escrever o
     título "bonitinho". Três relaxamentos valem para TODA comparação
     de títulos da busca:
     1) O artigo inicial não conta: "senhor dos aneis" e "o senhor dos
        aneis" são o mesmo título — e "o mascara" casa com "a mascara",
        porque o artigo some dos dois lados, mesmo com o gênero trocado.
     2) O título pode ser citado por uma parte só: o nome principal ou
        o subtítulo, separados por ":" ou " – " — "as duas torres",
        sozinho, é "O Senhor dos Anéis: As Duas Torres".
     3) Pontuação e acento já somem no normTitle; as variantes de busca
        geradas para as fontes (queryVariants) usam a mesma ideia. */
  var LEAD_ARTICLES = { o: 1, a: 1, os: 1, as: 1, um: 1, uma: 1, uns: 1, umas: 1, the: 1, an: 1, el: 1, la: 1, los: 1, las: 1, le: 1, les: 1, il: 1, lo: 1, gli: 1, der: 1, die: 1, das: 1, un: 1, una: 1, uno: 1 };
  function stripLeadArticle(norm) {
    var w = String(norm || "").split(" ");
    if (w.length > 1 && LEAD_ARTICLES[w[0]]) w.shift();
    return w.join(" ");
  }
  /* As partes de um título cru: ["O Senhor dos Anéis", "As Duas Torres"]. */
  function titlePartsRaw(t) {
    return String(t || "").split(/\s*[:–—]\s*|\s+-\s+/).map(function (p) { return p.trim(); }).filter(function (p) { return p.length >= 2; });
  }
  /* Variantes do que foi digitado, para perguntar às fontes: sem o
     artigo, com o artigo nos dois gêneros quando ele falta, e sem
     acento. É o que permite à fonte encontrar a obra mesmo quando a
     digitação não é a forma canônica do título. */
  function queryVariants(titleQ) {
    var out = [], seen = {};
    function push(v) { var k = normTitle(v); if (v && k && !seen[k]) { seen[k] = true; out.push(v); } }
    push(titleQ);
    var nq = normTitle(titleQ);
    var core = stripLeadArticle(nq);
    if (core !== nq) push(core);
    else if (nq.split(" ").length >= 2) { push("o " + nq); push("a " + nq); }
    if (nq !== String(titleQ || "").toLowerCase()) push(nq);
    return out.slice(0, 4);
  }
  /* O título é "o mesmo, com um errinho"? Compara o texto digitado com
     o título inteiro e com janelas de palavras dele (um título longo
     como "o senhor dos aneis a sociedade do anel" ainda casa com a
     busca curta). Títulos curtos aceitam 1 passo; os demais, até 2. */
  function fuzzyCore(qn, tn) {
    var maxD = qn.length <= 6 ? 1 : 2;
    if (Math.abs(tn.length - qn.length) <= maxD + 1 && editDist(qn, tn) <= maxD) return true;
    var words = tn.split(" "), qw = qn.split(" ").length, i;
    if (words.length > qw) {
      for (i = 0; i + qw <= words.length; i++) {
        var win = words.slice(i, i + qw).join(" ");
        if (Math.abs(win.length - qn.length) <= maxD + 1 && editDist(qn, win) <= maxD) return true;
      }
    }
    return false;
  }
  function fuzzyTitleHit(qn, tn) {
    if (!qn || !tn || qn.length < 4) return false;
    if (fuzzyCore(qn, tn)) return true;
    /* Sem o artigo dos dois lados, "o mascara" fica a 1 passo de
       "a mascara" — o errinho que antes escondia a obra. */
    var qc = stripLeadArticle(qn), tc = stripLeadArticle(tn);
    if ((qc !== qn || tc !== tn) && qc.length >= 4 && fuzzyCore(qc, tc)) return true;
    return false;
  }
  function hashStr(s) { var h = 0; for (var i = 0; i < s.length; i++) { h = (h * 31 + s.charCodeAt(i)) | 0; } return String(h); }
  function fetchJson(url, timeoutMs) {
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 9000) : null;
    return realFetch(url, ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (timer) clearTimeout(timer); if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function delayMs(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  /* As fontes gratuitas falham de vez em quando (limite de pedidos, rede
     oscilando, resposta lenta). Tentar de novo, com uma pausa curta, evita
     que a mesma busca volte diferente — ou vazia — a cada tentativa. */
  function fetchJsonRetry(url, timeoutMs, attempts) {
    var left = attempts || 2;
    return fetchJson(url, timeoutMs).catch(function (e) {
      if (left <= 1) throw e;
      return delayMs(700).then(function () { return fetchJsonRetry(url, timeoutMs, left - 1); });
    });
  }
  function kvGet(key, maxAgeMs) {
    var e = loadDb().kv[key];
    if (!e) return null;
    if (Date.now() - e.at > maxAgeMs) return null;
    return e.data;
  }
  function kvPut(key, data) {
    var d = loadDb();
    if (lxKvApproxBytes === null) lxKvMeasure();
    if (d.kv[key]) lxKvApproxBytes -= lxKvEntryBytes(key, d.kv[key]);
    d.kv[key] = { at: Date.now(), data: data };
    lxKvApproxBytes += lxKvEntryBytes(key, d.kv[key]);
    /* Limite de cache de verdade (dev61): passou do limite dos
       Ajustes, o mais velho sai na hora — era a poda que faltava
       e deixava o kv crescer até estourar a quota do aparelho. */
    if (lxKvApproxBytes > lxCacheLimitBytes()) lxPruneKv(lxCacheLimitBytes());
    scheduleSaveDb();
  }
  function findItem(id) { var d = loadDb(); for (var i = 0; i < d.items.length; i++) if (d.items[i].id === id) return d.items[i]; return null; }
  function dto(item) { return JSON.parse(JSON.stringify(item)); }
  function settingsDto() {
    var s = loadDb().settings;
    return {
      theme: s.theme, language: s.language, badgeCorner: s.badgeCorner, displayMode: s.displayMode,
      displaySize: s.displaySize, sortBy: s.sortBy, backupLocation: s.backupLocation,
      backupSchedule: s.backupSchedule, backupTime: s.backupTime, backupDue: computeBackupDue(),
      backupLastAt: s.backupLastAt, animeTitleLang: s.animeTitleLang,
      transitionsEnabled: !!s.transitionsEnabled, gradientEnabled: !!s.gradientEnabled,
      forceOffline: !!s.forceOffline, interests: Array.isArray(s.interests) ? s.interests : [],
      colorTheme: s.colorTheme, showRoulette: !!s.showRoulette, showCollections: !!s.showCollections,
      cacheLimitMb: s.cacheLimitMb, tmdbKeySet: !!(s.tmdbApiKey && s.tmdbApiKey.trim()),
      tmdbSyncedAt: s.tmdbSyncedAt || 0, fanartKeySet: !!(s.fanartApiKey && s.fanartApiKey.trim()),
      databaseEnabled: lxDbChoice()
    };
  }
  function computeBackupDue() {
    var s = loadDb().settings;
    if (s.backupSchedule === "off" || s.backupLocation === "") return false;
    if (s.backupSchedule === "open") return Date.now() - (s.backupLastAt || 0) > 20 * 60 * 60 * 1000;
    if (s.backupSchedule === "time") {
      var parts = String(s.backupTime || "21:00").split(":");
      var due = new Date(); due.setHours(Number(parts[0]) || 21, Number(parts[1]) || 0, 0, 0);
      return Date.now() >= due.getTime() && (s.backupLastAt || 0) < due.getTime();
    }
    return !!s.backupDue;
  }
  function computeCollections() {
    var d = loadDb();
    var items = d.items.slice().sort(function (a, b) { return a.id - b.id; });
    var dismissedKeys = {};
    d.dismissed.forEach(function (k) { dismissedKeys[k] = true; });
    var storedOut = d.collections.slice().sort(function (a, b) { return a.id - b.id; }).map(function (c) {
      return { id: c.id, name: c.name, kind: c.kind, auto: false,
        itemIds: d.links.filter(function (l) { return l.collectionId === c.id; }).map(function (l) { return l.itemId; }) };
    });
    var people = {};
    var order = [];
    function addPerson(name, role, itemId) {
      if (!name || name === "N/A") return;
      var key = role + ":" + name.toLowerCase();
      if (!people[key]) { people[key] = { name: name, role: role, itemIds: [] }; order.push(key); }
      if (people[key].itemIds.indexOf(itemId) < 0) people[key].itemIds.push(itemId);
    }
    items.forEach(function (it) {
      addPerson(it.director, "director", it.id);
      (it.writers || []).forEach(function (w) { addPerson(w, "writer", it.id); });
      (it.castNames || []).slice(0, 6).forEach(function (a) { addPerson(a, "actor", it.id); });
    });
    var storedNames = {};
    storedOut.forEach(function (c) { storedNames[c.name.toLowerCase()] = true; });
    var auto = [], prompts = [], autoId = -1;
    order.forEach(function (key) {
      var p = people[key];
      if (p.itemIds.length >= 3 && !storedNames[p.name.toLowerCase()]) {
        auto.push({ id: autoId--, name: p.name, kind: "filmography", auto: true, itemIds: p.itemIds });
      } else if (p.itemIds.length === 2 && !dismissedKeys[key] && !storedNames[p.name.toLowerCase()]) {
        prompts.push({ key: key, name: p.name, role: p.role, itemIds: p.itemIds });
      }
    });
    return { collections: storedOut.concat(auto), prompts: prompts, items: items };
  }
  function findExistingItem(q) {
    var d = loadDb();
    for (var i = 0; i < d.items.length; i++) {
      var it = d.items[i];
      /* Manual livre (dev63) nunca é o "existente" de ninguém: nem
         outro manual de mesmo nome cai nele, nem adicionar pela
         busca/banco devolve o manual em vez da obra do catálogo. */
      if (it.manual) continue;
      if (q.kind && it.kind !== q.kind) continue;
      if (q.imdbId && it.imdbId && it.imdbId === q.imdbId) return it;
      if (q.tvmazeId && it.tvmazeId && it.tvmazeId === q.tvmazeId) return it;
    }
    if (q.title) {
      var nt = normTitle(q.title);
      for (var j = 0; j < d.items.length; j++) {
        var it2 = d.items[j];
        if (it2.manual) continue;
        if (q.kind && it2.kind !== q.kind) continue;
        if (normTitle(it2.title) === nt && (q.year == null || it2.year === q.year || it2.year == null)) return it2;
        if (it2.originalTitle && normTitle(it2.originalTitle) === nt && (q.year == null || it2.year === q.year || it2.year == null)) return it2;
      }
    }
    return null;
  }

  /* ---------------- external sources (the same ones the server used) ---------------- */
  function parseOmdbScores(d) {
    var out = [];
    var ratings = d["Ratings"];
    if (Array.isArray(ratings)) {
      ratings.forEach(function (r) {
        if (!isRecord(r)) return;
        var source = str(r["Source"]), value = str(r["Value"]);
        if (!source || !value) return;
        if (source === "Internet Movie Database") { var n = Number(value.split("/")[0]); if (Number.isFinite(n)) out.push({ source: "IMDb", display: value.replace("/10", ""), normalized: Math.round(n * 10) }); }
        else if (source === "Rotten Tomatoes") { var n2 = Number(value.replace("%", "")); if (Number.isFinite(n2)) out.push({ source: "Rotten Tomatoes", display: value, normalized: n2 }); }
        else if (source === "Metacritic") { var n3 = Number(value.split("/")[0]); if (Number.isFinite(n3)) out.push({ source: "Metacritic", display: value.replace("/100", ""), normalized: n3 }); }
      });
    }
    if (!out.length) {
      var imdb = num(d["imdbRating"]); if (imdb !== null) out.push({ source: "IMDb", display: String(imdb), normalized: Math.round(imdb * 10) });
      var meta = num(d["Metascore"]); if (meta !== null) out.push({ source: "Metacritic", display: String(meta), normalized: meta });
    }
    return out;
  }
  var COUNTRY_CODES = { "United States": "US", "USA": "US", "United Kingdom": "GB", "UK": "GB", "Brazil": "BR", "Brasil": "BR", "Japan": "JP", "South Korea": "KR", "Korea": "KR", "France": "FR", "Germany": "DE", "Italy": "IT", "Spain": "ES", "Canada": "CA", "Australia": "AU", "India": "IN", "China": "CN", "Mexico": "MX", "Argentina": "AR", "Portugal": "PT", "Netherlands": "NL", "Sweden": "SE", "Denmark": "DK", "Norway": "NO", "Finland": "FI", "Poland": "PL", "Russia": "RU", "Taiwan": "TW", "Thailand": "TH", "Hong Kong": "HK", "New Zealand": "NZ", "Ireland": "IE", "Belgium": "BE", "Switzerland": "CH", "Austria": "AT", "Chile": "CL", "Colombia": "CO", "Peru": "PE", "Turkey": "TR", "Israel": "IL", "South Africa": "ZA", "Philippines": "PH", "Indonesia": "ID", "Vietnam": "VN", "Ukraine": "UA", "Czech Republic": "CZ", "Greece": "GR", "Hungary": "HU", "Romania": "RO", "Iceland": "IS" };
  function isoCountries(names) { return names.map(function (n) { return COUNTRY_CODES[n] || n; }); }
  function parseOmdbDetail(d) {
    if (!isRecord(d) || d["Response"] === "False") return null;
    var title = str(d["Title"]); if (!title) return null;
    var years = String(str(d["Year"]) || "").split(/[–-]/).map(function (s) { return Number(s.trim()); });
    var splitCsv = function (v) { var s = str(v); return s ? s.split(",").map(function (x) { return x.trim(); }).filter(Boolean) : []; };
    var rt = str(d["Runtime"]);
    return {
      title: title, year: years[0] && Number.isFinite(years[0]) ? years[0] : null,
      endYear: years[1] && Number.isFinite(years[1]) ? years[1] : null,
      director: str(d["Director"]), writers: splitCsv(d["Writer"]), castNames: splitCsv(d["Actors"]),
      genres: splitCsv(d["Genre"]), countries: isoCountries(splitCsv(d["Country"])),
      plot: str(d["Plot"]), runtimeMin: rt ? num(rt.replace(" min", "")) : null,
      poster: str(d["Poster"]), imdbId: str(d["imdbID"]), type: str(d["Type"]), scores: parseOmdbScores(d)
    };
  }
  function omdbById(imdbId) {
    return fetchJsonRetry("https://www.omdbapi.com/?i=" + encodeURIComponent(imdbId) + "&plot=full&apikey=" + OMDB_KEY, 9000, 2)
      .then(function (d) { return isRecord(d) ? parseOmdbDetail(d) : null; }).catch(function () { return null; });
  }
  function omdbByTitle(title, year) {
    var y = year ? "&y=" + year : "";
    return fetchJsonRetry("https://www.omdbapi.com/?t=" + encodeURIComponent(title) + "&plot=full" + y + "&apikey=" + OMDB_KEY, 9000, 2)
      .then(function (d) { return isRecord(d) ? parseOmdbDetail(d) : null; }).catch(function () { return null; });
  }
  function omdbSearch(query, type) {
    var url = "https://www.omdbapi.com/?s=" + encodeURIComponent(query) + "&type=" + type + "&apikey=" + OMDB_KEY;
    /* A chave gratuita do OMDb tem um limite de pedidos compartilhado:
       quando ele estoura, a resposta é "Request limit reached" — e, sem
       tentar de novo, a busca caía nas fontes reservas e voltava outra
       coisa (ou nada). Erro de rede e limite ganham uma nova tentativa. */
    function attempt(left) {
      return fetchJson(url, 7000).then(function (d) {
        if (isRecord(d) && d["Response"] === "False" && /limit/i.test(String(d["Error"] || "")) && left > 1) {
          return delayMs(1500).then(function () { return attempt(left - 1); });
        }
        if (!isRecord(d) || d["Response"] === "False" || !Array.isArray(d["Search"])) return [];
        var out = [];
        d["Search"].forEach(function (r) {
          if (!isRecord(r)) return;
          var imdbId = str(r["imdbID"]), title = str(r["Title"]);
          if (!imdbId || !title) return;
          out.push({ imdbId: imdbId, title: title, year: num(String(str(r["Year"]) || "").slice(0, 4)), poster: str(r["Poster"]) });
        });
        return out;
      }, function () {
        if (left > 1) return delayMs(700).then(function () { return attempt(left - 1); });
        return [];
      });
    }
    return attempt(2);
  }
  function parseTvmazeShow(s) {
    if (!isRecord(s)) return null;
    var id = num(s["id"]), name = str(s["name"]);
    if (id === null || !name) return null;
    var premiered = str(s["premiered"]), ended = str(s["ended"]);
    var img = isRecord(s["image"]) ? s["image"] : {};
    var ext = isRecord(s["externals"]) ? s["externals"] : {};
    var net = isRecord(s["network"]) ? s["network"] : (isRecord(s["webChannel"]) ? s["webChannel"] : {});
    var country = isRecord(net["country"]) ? net["country"] : {};
    var summary = str(s["summary"]);
    return {
      id: id, imdbId: str(ext["imdb"]), name: name,
      year: premiered ? num(premiered.slice(0, 4)) : null, endYear: ended ? num(ended.slice(0, 4)) : null,
      genres: Array.isArray(s["genres"]) ? s["genres"].filter(function (g) { return typeof g === "string"; }) : [],
      countryCode: str(country["code"]), image: str(img["original"]), imageMedium: str(img["medium"]),
      rating: isRecord(s["rating"]) ? num(s["rating"]["average"]) : null,
      status: str(s["status"]), type: str(s["type"]),
      summary: summary ? summary.replace(/<[^>]*>/g, "").trim() || null : null
    };
  }
  function tvmazeSearch(query) {
    return fetchJsonRetry("https://api.tvmaze.com/search/shows?q=" + encodeURIComponent(query), 7000, 2)
      .then(function (data) {
        if (!Array.isArray(data)) return [];
        var out = [];
        data.forEach(function (e) { if (isRecord(e)) { var p = parseTvmazeShow(e["show"]); if (p) out.push(p); } });
        return out;
      }).catch(function () { return []; });
  }
  function tvmazeShowById(id) {
    return fetchJsonRetry("https://api.tvmaze.com/shows/" + id, 9000, 2)
      .then(function (d) { return parseTvmazeShow(d); }).catch(function () { return null; });
  }
  function kitsuSearch(title) {
    return fetchJson("https://kitsu.io/api/edge/anime?filter[text]=" + encodeURIComponent(title) + "&page[limit]=5")
      .then(function (d) {
        if (!isRecord(d) || !Array.isArray(d["data"])) return null;
        var target = title.toLowerCase();
        for (var i = 0; i < d["data"].length; i++) {
          var entry = d["data"][i];
          if (!isRecord(entry) || !isRecord(entry["attributes"])) continue;
          var attrs = entry["attributes"];
          var titles = isRecord(attrs["titles"]) ? attrs["titles"] : {};
          var en = str(titles["en"]) || str(titles["en_us"]);
          var jp = str(titles["en_jp"]);
          if (![en, jp].some(function (t) { return t !== null && t.toLowerCase() === target; })) continue;
          var coverRec = isRecord(attrs["coverImage"]) ? attrs["coverImage"] : {};
          var posterRec = isRecord(attrs["posterImage"]) ? attrs["posterImage"] : {};
          return { id: String(entry["id"]), titleEn: en, titleJp: jp, score: num(attrs["averageRating"]),
            cover: str(coverRec["original"]) || str(coverRec["large"]), poster: str(posterRec["original"]) || str(posterRec["large"]) };
        }
        return null;
      }).catch(function () { return null; });
  }
  function jikanSearch(query) {
    return fetchJsonRetry("https://api.jikan.moe/v4/anime?q=" + encodeURIComponent(query) + "&limit=10&order_by=popularity&sort=asc", 7000, 2)
      .then(function (d) {
        if (!isRecord(d) || !Array.isArray(d["data"])) return [];
        return d["data"].map(function (x) {
          var imgs = isRecord(x["images"]) && isRecord(x["images"]["jpg"]) ? x["images"]["jpg"] : {};
          return { title: x["title"] || "", titleEn: x["title_english"] || null, titleJp: x["title_japanese"] || null,
            year: x["year"] || (x["aired"] && x["aired"]["from"] ? num(String(x["aired"]["from"]).slice(0, 4)) : null),
            poster: imgs["large_image_url"] || imgs["image_url"] || null, score: typeof x["score"] === "number" ? x["score"] : null,
            synopsis: x["synopsis"] || null, genres: (x["genres"] || []).map(function (g) { return g["name"]; }) };
        }).filter(function (x) { return x.title; });
      }).catch(function () { return []; });
  }
  function wikiFuzzyTitles(query, lang) {
    var host = (lang === "pt" ? "pt" : "en") + ".wikipedia.org";
    return fetchJsonRetry("https://" + host + "/w/api.php?action=opensearch&format=json&origin=*&limit=5&search=" + encodeURIComponent(query), 7000, 2)
      .then(function (d) { return (Array.isArray(d) && Array.isArray(d[1])) ? d[1] : []; })
      .catch(function () { return []; });
  }
  /* O "você quis dizer" da Wikipédia: a busca de texto completo dela
     corrige a grafia mesmo quando não existe artigo com o termo errado
     ("clubi da luta" → "clube da luta"; "breking bad" → "breaking
     bad"). Pergunta nas duas línguas e devolve as sugestões limpas —
     é a correção que as fontes de títulos, todas de casamento exato,
     não fazem sozinhas. */
  function wikiDidYouMean(query, lang) {
    var hosts = lang === "en" ? ["en", "pt"] : ["pt", "en"];
    return Promise.all(hosts.map(function (h) {
      return fetchJsonRetry("https://" + h + ".wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=1&srsearch=" + encodeURIComponent(query), 7000, 2)
        .then(function (d) {
          var qi = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
          var info = isRecord(qi["searchinfo"]) ? qi["searchinfo"] : {};
          return typeof info["suggestion"] === "string" && info["suggestion"] ? info["suggestion"] : null;
        }).catch(function () { return null; });
    })).then(function (r) { return r.filter(Boolean); });
  }
  /* Os títulos que a busca de texto completo da Wikipédia encontra:
     é o caminho que resolve a busca SÓ PELO SUBTÍTULO. Quem digita
     "as duas torres" não tem artigo com esse nome — mas o texto
     completo acha o artigo "O Senhor dos Anéis: As Duas Torres", e é
     esse título inteiro que as outras fontes reconhecem. */
  function wikiSearchTitles(query, lang) {
    var hosts = lang === "en" ? ["en", "pt"] : ["pt", "en"];
    return Promise.all(hosts.map(function (h) {
      return fetchJsonRetry("https://" + h + ".wikipedia.org/w/api.php?action=query&format=json&origin=*&list=search&srlimit=8&srsearch=" + encodeURIComponent(query), 7000, 2)
        .then(function (d) {
          var qi = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
          return (Array.isArray(qi["search"]) ? qi["search"] : []).map(function (r) { return (r && typeof r["title"] === "string") ? r["title"] : null; }).filter(Boolean);
        }).catch(function () { return []; });
    })).then(function (lists) {
      var out = [];
      lists.forEach(function (l) { l.forEach(function (t) { if (out.indexOf(t) < 0) out.push(t); }); });
      return out;
    });
  }
  function wikidataLocalizedTitles(imdbIds, lang) {
    var out = {};
    var ids = [];
    var seen = {};
    (imdbIds || []).forEach(function (id) { if (id && !seen[id]) { seen[id] = true; ids.push(id); } });
    ids = ids.slice(0, 10);
    if (!ids.length) return Promise.resolve(out);
    var cacheKey = "loc:" + lang + ":" + ids.join(",");
    var cached = kvGet(cacheKey, 30 * 24 * 60 * 60 * 1000);
    if (cached !== null) { try { return Promise.resolve(JSON.parse(cached)); } catch (e) { /* refetch */ } }
    var langs = lang === "pt" ? '"pt-br" "pt"' : '"en"';
    var values = ids.map(function (id) { return '"' + id + '"'; }).join(" ");
    var sparql = "SELECT ?imdb ?label WHERE { VALUES ?imdb { " + values + " } ?item wdt:P345 ?imdb. ?item rdfs:label ?label. FILTER(LANG(?label) IN (" + langs.replace(/ /g, ", ") + ")) }";
    return fetchJsonRetry("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 7000, 2)
      .then(function (d) {
        var bindings = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
        bindings.forEach(function (b) {
          var id = isRecord(b["imdb"]) ? b["imdb"]["value"] : null;
          var label = isRecord(b["label"]) ? b["label"]["value"] : null;
          if (id && label && !out[id]) out[id] = label.replace(/\s*\((?:filme|série|serie|film|tv series|telenovela)[^)]*\)\s*$/i, "").trim();
        });
        kvPut(cacheKey, JSON.stringify(out));
        return out;
      }).catch(function () { return out; });
  }
  function tmdbFetch(path, key) {
    var opts = {};
    var url = "https://api.themoviedb.org/3" + path;
    if (key.indexOf("eyJ") === 0) opts.headers = { "Authorization": "Bearer " + key, "accept": "application/json" };
    else url += (path.indexOf("?") >= 0 ? "&" : "?") + "api_key=" + encodeURIComponent(key);
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 9000) : null;
    return realFetch(url, ctrl ? Object.assign(opts, { signal: ctrl.signal }) : opts)
      .then(function (r) { if (timer) clearTimeout(timer); if (!r.ok) throw new Error("tmdb " + r.status); return r.json(); })
      .catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function tmdbImg(p, size) { return p ? "https://image.tmdb.org/t/p/" + (size || "w500") + p : null; }
  function mapBrCert(c) {
    c = String(c || "").trim().toUpperCase();
    if (c === "L" || c === "LIVRE") return 0;
    if (["10", "12", "14", "16", "18"].indexOf(c) >= 0) return parseInt(c, 10);
    return null;
  }
  /* Resolve o título no TMDB: pelo IMDb quando há; senão, buscando pelo
     nome e ano. Filmes tentam "movie" antes; séries e animes, "tv" antes
     (anime de cinema cai no "movie" quando só ele responde). */
  function tmdbSearchOne(media, title, year) {
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    if (!key || !title) return Promise.resolve(null);
    var yp = year ? (media === "movie" ? "&year=" + year : "&first_air_date_year=" + year) : "";
    function pick(d) {
      var res = (d && d["results"]) || [];
      return res.length ? { media: media, id: res[0]["id"] } : null;
    }
    return tmdbFetch("/search/" + media + "?query=" + encodeURIComponent(title) + yp, key)
      .then(function (d) {
        var hit = pick(d);
        if (hit || !year) return hit;
        return tmdbFetch("/search/" + media + "?query=" + encodeURIComponent(title), key).then(pick).catch(function () { return null; });
      })
      .catch(function () { return null; });
  }
  function tmdbResolve(kind, imdbId, title, year) {
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    if (!key) return Promise.resolve(null);
    var order = kind === "film" ? ["movie", "tv"] : ["tv", "movie"];
    function bySearch() {
      return tmdbSearchOne(order[0], title, year).then(function (hit) {
        return hit || tmdbSearchOne(order[1], title, year);
      });
    }
    if (!imdbId) return bySearch();
    return tmdbFetch("/find/" + encodeURIComponent(imdbId) + "?external_source=imdb_id", key)
      .then(function (d) {
        for (var i = 0; i < order.length; i++) {
          var res = d[order[i] + "_results"] || [];
          if (res.length) return { media: order[i], id: res[0]["id"] };
        }
        return bySearch();
      })
      .catch(function () { return bySearch(); });
  }
  /* Busca de títulos no TMDB, no idioma de quem busca. É a fonte que
     entende o título em português: com language=pt-BR, a busca casa com
     o título brasileiro da obra ("Clube da Luta" acha Fight Club) — o
     OMDb e o TVMaze só indexam o título em inglês, por isso a busca em
     português falhava ou voltava vazia de forma intermitente. A busca
     roda nos dois idiomas (o da interface primeiro) e junta tudo; cada
     resultado ganha o imdbId pelos external_ids, para entrar no mesmo
     fluxo de detalhe/adicionar das outras fontes. Sem chave do TMDB
     sincronizada, a função não devolve nada e as outras fontes seguem. */
  function tmdbSearchTitles(query, kind, lang, yearHint) {
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    if (!key || !query) return Promise.resolve([]);
    var media = kind === "film" ? "movie" : "tv";
    var langs = lang === "en" ? ["en-US", "pt-BR"] : ["pt-BR", "en-US"];
    function one(lg) {
      var yp = yearHint ? (media === "movie" ? "&year=" + yearHint : "&first_air_date_year=" + yearHint) : "";
      return tmdbFetch("/search/" + media + "?query=" + encodeURIComponent(query) + "&language=" + lg + "&include_adult=false" + yp, key)
        .then(function (d) { return (d && Array.isArray(d["results"])) ? d["results"] : []; })
        .catch(function () { return []; });
    }
    return Promise.all(langs.map(one)).then(function (lists) {
      var seen = {}, merged = [];
      lists.forEach(function (list) {
        list.forEach(function (r) {
          if (!isRecord(r) || r["id"] === undefined || seen[r["id"]]) return;
          seen[r["id"]] = true; merged.push(r);
        });
      });
      return Promise.all(merged.slice(0, 6).map(function (r) {
        return tmdbFetch("/" + media + "/" + r["id"] + "/external_ids", key)
          .then(function (ext) { return { r: r, imdbId: (ext && typeof ext["imdb_id"] === "string" && ext["imdb_id"]) ? ext["imdb_id"] : null }; })
          .catch(function () { return { r: r, imdbId: null }; });
      }));
    }).then(function (rows) {
      var out = [];
      rows.forEach(function (x) {
        if (!x.imdbId) return;
        var r = x.r;
        var original = str(r["original_title"]) || str(r["original_name"]) || str(r["title"]) || str(r["name"]);
        var local = str(r["title"]) || str(r["name"]);
        if (!original) return;
        var dateStr = str(r["release_date"]) || str(r["first_air_date"]) || "";
        out.push({ imdbId: x.imdbId, title: original,
          titleLocal: (local && normTitle(local) !== normTitle(original)) ? local : null,
          year: dateStr ? num(dateStr.slice(0, 4)) : null,
          poster: tmdbImg(str(r["poster_path"]), "w342") });
      });
      return out;
    }).catch(function () { return []; });
  }
  /* Classificação brasileira oficial do TMDB: release_dates (filmes) ou
     content_ratings (séries/animes), linha do Brasil. */
  function tmdbBrRating(item) {
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    if (!key) return Promise.resolve(null);
    return tmdbResolve(item.kind, item.imdbId, item.originalTitle || item.title, item.year)
      .then(function (ref) {
        if (!ref) return null;
        var path = ref.media === "movie" ? "/movie/" + ref.id + "?append_to_response=release_dates" : "/tv/" + ref.id + "?append_to_response=content_ratings";
        return tmdbFetch(path, key).then(function (det) {
          var results = ref.media === "movie"
            ? ((det["release_dates"] || {})["results"] || [])
            : ((det["content_ratings"] || {})["results"] || []);
          for (var i = 0; i < results.length; i++) {
            if (results[i]["iso_3166_1"] !== "BR") continue;
            if (ref.media === "movie") {
              /* Edição brasileira mais recente, como na original: o
                 TMDB lista cada lançamento (cinema, relançamento,
                 mídia física) e a classificação que vale é a do
                 lançamento mais recente — a primeira da lista pode
                 ser a antiga (ex.: O Senhor dos Anéis: 12 em 2002,
                 14 no relançamento de 2026). */
              var rds = results[i]["release_dates"] || [];
              var dated = [];
              for (var j = 0; j < rds.length; j++) {
                var v = mapBrCert(rds[j]["certification"]);
                if (v !== null) dated.push({ date: String(rds[j]["release_date"] || ""), cert: v });
              }
              dated.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
              if (dated.length) return dated[0].cert;
            } else { var v2 = mapBrCert(results[i]["rating"]); if (v2 !== null) return v2; }
          }
          return null;
        });
      }).catch(function () { return null; });
  }
  /* Sinopse oficial em português, sem tradução automática: primeiro a
     sinopse pt-BR do TMDB; se ele não tiver, a da Wikipédia em
     português; se nenhuma fonte tiver em português, retorna null e o
     app mantém a sinopse em inglês que já veio das outras fontes. */
  function tmdbPtOverview(kind, imdbId, title, year) {
    return tmdbResolve(kind, imdbId, title, year).then(function (ref) {
      if (!ref) return null;
      var key = (loadDb().settings.tmdbApiKey || "").trim();
      return tmdbFetch("/" + ref.media + "/" + ref.id + "?language=pt-BR", key)
        .then(function (d) { var o = str(d["overview"]); return o && o.trim() ? o.trim() : null; })
        .catch(function () { return null; });
    }).catch(function () { return null; });
  }
  function wikiPtSynopsis(title) {
    if (!title) return Promise.resolve(null);
    return fetchJson("https://pt.wikipedia.org/w/api.php?action=opensearch&format=json&origin=*&limit=1&search=" + encodeURIComponent(title))
      .then(function (d) {
        var t = (Array.isArray(d) && Array.isArray(d[1]) && d[1][0]) ? d[1][0] : null;
        if (!t) return null;
        return fetchJson("https://pt.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(t.replace(/ /g, "_")))
          .then(function (s) {
            var ex = str(s["extract"]);
            return ex && ex.trim().length >= 60 ? ex.trim() : null;
          }).catch(function () { return null; });
      }).catch(function () { return null; });
  }
  function fetchPtSynopsis(kind, imdbId, title, year) {
    return tmdbPtOverview(kind, imdbId, title, year).then(function (o) {
      return o || wikiPtSynopsis(title);
    }).catch(function () { return null; });
  }
  function anilistByTitle(title) {
    var query = "query ($s: String) { Media(search: $s, type: ANIME) { title { romaji english native } bannerImage coverImage { extraLarge } trailer { id } averageScore description } }";
    return realFetch("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify({ query: query, variables: { s: title } }) })
      .then(function (r) { if (!r.ok) throw new Error("anilist"); return r.json(); })
      .then(function (d) { return isRecord(d) && isRecord(d["data"]) ? d["data"]["Media"] : null; })
      .catch(function () { return null; });
  }

  /* ---------------- actions: catálogo ---------------- */
  function newItem(partial) {
    var d = loadDb();
    var item = {
      id: d.nextItemId++, kind: "film", title: "Sem título", originalTitle: null, titleEn: null, titleJp: null,
      titlePref: null, year: null, endYear: null, director: null, writers: [], castNames: [], genres: [],
      countries: [], trueOriginalTitle: null, synopsisPt: null, synopsisEn: null, runtimeMin: null,
      imdbId: null, tvmazeId: null, posterUrl: null, posterColor: null, backdropUrl: null, customPoster: false,
      ageRatingBr: null, ageRatingState: null, status: "someday", favorite: false, personalRating: null,
      notes: "", watchedDate: null, scores: [], animType: null, seriesFormat: null, dramaKind: null,
      specialKind: null, shortOverride: null, seriesStatus: null, animeOrigin: null, animeDemographic: null,
      animeThemes: [], animeType: null, manual: false, needsEnrich: false, enrichId: null, enrichTries: 0,
      createdAt: new Date().toISOString()
    };
    Object.assign(item, partial || {});
    d.items.push(item);
    saveDb();
    return item;
  }
  function insertFromSources(args) {
    var pre = findExistingItem({ kind: args.kind, imdbId: args.imdbId, tvmazeId: args.tvmazeId });
    if (pre) return Promise.resolve(dto(pre));
    return Promise.all([
      args.imdbId ? omdbById(args.imdbId) : Promise.resolve(null),
      args.tvmazeId ? tvmazeShowById(args.tvmazeId) : Promise.resolve(null)
    ]).then(function (res) {
      var omdb = res[0], maze = res[1];
      if (!omdb && maze) return omdbByTitle(maze.name, maze.year).then(function (o2) { return finishInsert(args, o2, maze); });
      return finishInsert(args, omdb, maze);
    });
  }
  function finishInsert(args, omdb, maze) {
    if (!omdb && !maze) throw new Error("Não encontrei os dados desse título nas fontes.");
    var resolved = findExistingItem({ kind: args.kind, imdbId: omdb ? omdb.imdbId : null, tvmazeId: maze ? maze.id : null,
      title: args.displayTitle || (omdb ? omdb.title : null) || (maze ? maze.name : null), year: (omdb ? omdb.year : null) || (maze ? maze.year : null) });
    if (resolved) return dto(resolved);
    var title = args.displayTitle || (omdb ? omdb.title : null) || (maze ? maze.name : null) || "Sem título";
    var scores = omdb ? omdb.scores.slice() : [];
    if (!scores.length && maze && maze.rating !== null && maze.rating !== undefined) {
      scores.push({ source: "TVMaze", display: String(maze.rating), normalized: Math.round(maze.rating * 10) });
    }
    var omdbGenres = omdb ? omdb.genres : [];
    var allGenres = omdbGenres.length ? omdbGenres : (maze ? maze.genres : []);
    var isAnimation = allGenres.some(function (g) { return g.toLowerCase() === "animation"; }) || (maze && maze.type === "Animation");
    var seriesFormat = null;
    if (args.kind !== "film") {
      var t = (maze && maze.type ? maze.type : "").toLowerCase();
      var gs = allGenres.map(function (g) { return g.toLowerCase(); });
      if (t === "reality" || gs.indexOf("reality-tv") >= 0 || gs.indexOf("reality") >= 0) seriesFormat = "Reality";
      else if (t === "talk show" || gs.indexOf("talk-show") >= 0 || gs.indexOf("talk") >= 0) seriesFormat = "Talk show";
      else if (t === "documentary" || gs.indexOf("documentary") >= 0) seriesFormat = "Docuseries";
    }
    var dramaKind = null;
    if (args.kind === "series") {
      var gs2 = allGenres.map(function (g) { return g.toLowerCase(); });
      var cs = omdb && omdb.countries.length ? omdb.countries : (maze && maze.countryCode ? [maze.countryCode] : []);
      if (gs2.indexOf("soap") >= 0) dramaKind = "novela";
      else if (cs.some(function (c) { return ["KR", "JP", "CN", "TW", "TH", "HK"].indexOf(c) >= 0; })) dramaKind = "dorama";
    }
    var specialKind = null;
    var gs3 = allGenres.map(function (g) { return g.toLowerCase(); });
    if (gs3.indexOf("stand-up") >= 0 || gs3.indexOf("stand up") >= 0) specialKind = "standup";
    else if (gs3.indexOf("family") >= 0 || gs3.indexOf("children") >= 0) specialKind = "kids";
    var item = newItem({
      kind: args.kind, title: title,
      originalTitle: (omdb ? omdb.title : null) || (maze ? maze.name : null),
      year: (omdb ? omdb.year : null) || (maze ? maze.year : null),
      endYear: (omdb ? omdb.endYear : null) || (maze ? maze.endYear : null),
      director: omdb ? omdb.director : null,
      writers: omdb ? omdb.writers : [], castNames: omdb ? omdb.castNames : [],
      genres: allGenres,
      countries: omdb && omdb.countries.length ? omdb.countries : (maze && maze.countryCode ? [maze.countryCode] : []),
      synopsisPt: null, synopsisEn: (omdb ? omdb.plot : null) || (maze ? maze.summary : null),
      runtimeMin: omdb ? omdb.runtimeMin : null,
      imdbId: (omdb ? omdb.imdbId : null) || args.imdbId, tvmazeId: (maze ? maze.id : null) || args.tvmazeId,
      posterUrl: (omdb ? omdb.poster : null) || (maze ? maze.image : null),
      scores: scores, animType: isAnimation ? "3D / CGI" : null,
      seriesFormat: seriesFormat, dramaKind: dramaKind, specialKind: specialKind,
      seriesStatus: args.kind !== "film" && maze ? (maze.status === "Ended" ? "completed" : (maze.status === "Running" ? "ongoing" : null)) : null,
      animeType: args.kind === "anime" ? (omdb && omdb.type === "movie" ? "movie" : "tv") : null
    });
    function withPtSynopsis(it) {
      return fetchPtSynopsis(it.kind, it.imdbId, it.originalTitle || it.title, it.year).then(function (pt) {
        if (pt) { it.synopsisPt = pt; saveDb(); }
        return dto(it);
      });
    }
    if (args.kind === "anime") {
      item.titleEn = (omdb ? omdb.title : null) || (maze ? maze.name : null);
      return kitsuSearch(item.titleEn || title).then(function (k) {
        if (k) {
          item.titleEn = k.titleEn || item.titleEn;
          item.titleJp = k.titleJp;
          if (k.score !== null && !item.scores.some(function (s) { return s.source === "Kitsu"; })) {
            item.scores.push({ source: "Kitsu", display: Math.round(k.score) + "%", normalized: Math.round(k.score) });
          }
          saveDb();
        }
        return withPtSynopsis(item);
      });
    }
    return withPtSynopsis(item);
  }

  var ACTIONS = {};

  /* Títulos já no catálogo sem sinopse em português ganham a oficial
     aos poucos, em segundo plano, sem travar a abertura do app. */
  var synopsisFillRunning = false;
  function fillMissingSynopsesBg() {
    if (synopsisFillRunning) return;
    var pending = loadDb().items.filter(function (it) {
      /* Manual livre (dev63): sinopse por título nunca entra sozinha. */
      return !it.manual && !it.synopsisPt && kvGet("synpt:" + it.id, 30 * 24 * 60 * 60 * 1000) === null;
    }).slice(0, 3);
    if (!pending.length) return;
    synopsisFillRunning = true;
    var chain = Promise.resolve();
    pending.forEach(function (it) {
      kvPut("synpt:" + it.id, "1");
      chain = chain.then(function () {
        return fetchPtSynopsis(it.kind, it.imdbId, it.originalTitle || it.title, it.year).then(function (pt) {
          if (pt) { it.synopsisPt = pt; saveDb(); }
        });
      });
    });
    chain.then(function () { synopsisFillRunning = false; }, function () { synopsisFillRunning = false; });
  }

  ACTIONS.getState = function () {
    fillMissingSynopsesBg();
    /* Abertura online completa o que nasceu do banco offline
       (dev63) — pendência persistente needsEnrich, com trava de
       repetição dentro de lxEnrichSoon. */
    lxEnrichSoon("abertura", 600);
    var c = computeCollections();
    return { items: c.items.map(dto), collections: c.collections, prompts: c.prompts, settings: settingsDto() };
  };

  ACTIONS.setItemPosterColor = function (args) {
    var it = findItem(args.id); if (it) { it.posterColor = args.color; saveDb(); }
    return { ok: true };
  };

  ACTIONS.saveJob = function (args) {
    var d = loadDb();
    var found = null;
    d.jobs.forEach(function (j) { if (j.id === args.id) found = j; });
    if (found) { found.kind = args.kind; found.status = args.status; found.payload = args.payload; found.updatedAt = Date.now(); }
    else d.jobs.push({ id: args.id, kind: args.kind, status: args.status, payload: args.payload, updatedAt: Date.now() });
    saveDb();
    return { ok: true };
  };
  ACTIONS.listJobs = function () {
    return { jobs: loadDb().jobs.slice().sort(function (a, b) { return b.updatedAt - a.updatedAt; })
      .map(function (j) { return { id: j.id, kind: j.kind, status: j.status, payload: j.payload, updatedAt: j.updatedAt }; }) };
  };
  ACTIONS.deleteJob = function (args) {
    var d = loadDb(); d.jobs = d.jobs.filter(function (j) { return j.id !== args.id; }); saveDb();
    return { ok: true };
  };

  ACTIONS.addFromSearch = function (args) {
    /* Identidade local do banco (wd:/kitsu:, dev62): reconhecida
       SEMPRE que presente, não só offline detectado — era o
       descarte dela que esvaziava a busca em modo avião. Online,
       wd: tenta enriquecer resolvendo o QID para IMDb e seguindo
       o caminho de sempre; se a rede não responder, adiciona do
       registro local mesmo assim. kitsu: não tem IMDb para
       resolver, então nasce do registro local. tvmaze: offline
       com banco adiciona local (dev60); online, caminho de
       sempre. Sem identidade local, insertFromSources como
       sempre. */
    var dbId = lxDbIdOf(args);
    if (dbId && /^(wd|kitsu):/.test(dbId)) {
      if (dbId.indexOf("wd:") === 0 && !lxOfflineNow()) {
        return lxDbResolveImdb(dbId).then(function (imdbId) {
          if (imdbId) {
            return insertFromSources({ kind: args.kind, imdbId: imdbId, tvmazeId: null,
              displayTitle: args.kind === "anime" ? null : (args.displayTitle || null) })
              .then(function (item) { return { item: item }; })
              .catch(function () { return lxDbAddOffline(args); });
          }
          return lxDbAddOffline(args);
        });
      }
      return lxDbAddOffline(args);
    }
    if (lxDbOfflineSearch()) {
      var localAdd = lxDbAddOffline(args);
      if (localAdd) return localAdd;
    }
    return insertFromSources({ kind: args.kind, imdbId: args.imdbId, tvmazeId: args.tvmazeId,
      displayTitle: args.kind === "anime" ? null : (args.displayTitle || null) })
      .then(function (item) { return { item: item }; });
  };
  ACTIONS.addManual = function (args) {
    /* Manual é edição livre (dev63, regra do Daniel): qualquer
       nome, qualquer ano, qualquer direção, com ou sem capa —
       SEMPRE cria um item novo, marcado manual:true, mesmo que já
       exista título igual no catálogo ou outro manual igual. O
       banco serve à busca, nunca ao manual: nenhum preenchimento
       automático (sinopse, selo BR, títulos de anime, capa)
       toca um item manual. Itens antigos sem a marca são
       tratados como não-manuais (não se migra por chute). */
    var year = (typeof args.year === "number" && isFinite(args.year)) ? Math.trunc(args.year) : null;
    var item = newItem({ kind: args.kind, title: String(args.title == null ? "" : args.title),
      year: year, director: args.director || null, genres: args.genres || [], manual: true });
    return { item: dto(item) };
  };
  ACTIONS.updateItem = function (args) {
    var it = findItem(args.id);
    if (!it) throw new Error("Título não encontrado.");
    var fields = ["title", "status", "favorite", "personalRating", "notes", "watchedDate", "ageRatingBr", "ageRatingState",
      "genres", "animType", "seriesFormat", "dramaKind", "specialKind", "shortOverride", "seriesStatus", "titlePref",
      "animeOrigin", "animeDemographic", "animeThemes", "animeType"];
    fields.forEach(function (f) { if (args[f] !== undefined) it[f] = args[f]; });
    saveDb();
    return { ok: true };
  };
  ACTIONS.deleteItem = function (args) {
    var d = loadDb();
    d.items = d.items.filter(function (i) { return i.id !== args.id; });
    d.links = d.links.filter(function (l) { return l.itemId !== args.id; });
    d.episodes = d.episodes.filter(function (e) { return e.itemId !== args.id; });
    d.seasonRatings = d.seasonRatings.filter(function (s) { return s.itemId !== args.id; });
    saveDb();
    return { ok: true };
  };
  ACTIONS.uploadPoster = function (args) {
    var it = findItem(args.itemId); if (!it) throw new Error("Título não encontrado.");
    it.posterUrl = "data:" + (args.mimeType || "image/jpeg") + ";base64," + args.dataBase64;
    it.customPoster = true; saveDb();
    return { ok: true };
  };
  ACTIONS.uploadBackdrop = function (args) {
    var it = findItem(args.itemId); if (!it) throw new Error("Título não encontrado.");
    it.backdropUrl = "data:" + (args.mimeType || "image/jpeg") + ";base64," + args.dataBase64;
    saveDb();
    return { ok: true };
  };

  /* ---------------- actions: coleções ---------------- */
  ACTIONS.createCollection = function (args) {
    var d = loadDb();
    var c = { id: d.nextCollId++, name: args.name, kind: args.kind };
    d.collections.push(c);
    (args.itemIds || []).forEach(function (iid) { d.links.push({ collectionId: c.id, itemId: iid }); });
    saveDb();
    return { id: c.id };
  };
  ACTIONS.renameCollection = function (args) {
    loadDb().collections.forEach(function (c) { if (c.id === args.id) c.name = args.name; });
    saveDb(); return { ok: true };
  };
  ACTIONS.setCollectionItems = function (args) {
    var d = loadDb();
    d.links = d.links.filter(function (l) { return l.collectionId !== args.collectionId; });
    (args.itemIds || []).forEach(function (iid) { d.links.push({ collectionId: args.collectionId, itemId: iid }); });
    saveDb(); return { ok: true };
  };
  ACTIONS.deleteCollection = function (args) {
    var d = loadDb();
    d.collections = d.collections.filter(function (c) { return c.id !== args.id; });
    d.links = d.links.filter(function (l) { return l.collectionId !== args.id; });
    saveDb(); return { ok: true };
  };
  ACTIONS.dismissPrompt = function (args) {
    var d = loadDb();
    if (d.dismissed.indexOf(args.key) < 0) d.dismissed.push(args.key);
    saveDb(); return { ok: true };
  };

  /* ---------------- actions: roleta ---------------- */
  ACTIONS.roulette = function (args) {
    var d = loadDb();
    var rows = d.items.filter(function (r) { return args.kind === "all" || r.kind === args.kind; });
    if (args.itemIds !== null && args.itemIds !== undefined) {
      var ids = {}; args.itemIds.forEach(function (i) { ids[i] = true; });
      rows = rows.filter(function (r) { return ids[r.id]; });
    }
    function aggregate(r) {
      if (!r.scores.length) return null;
      return r.scores.reduce(function (a, b) { return a + b.normalized; }, 0) / r.scores.length;
    }
    var pool = rows.filter(function (r) {
      if (args.onlyUnwatched && r.status === "watched") return false;
      if (args.genre && !r.genres.some(function (g) { return g.toLowerCase() === String(args.genre).toLowerCase(); })) return false;
      if (args.minAggregate !== null && args.minAggregate !== undefined) {
        var agg = aggregate(r); if (agg === null || agg < args.minAggregate) return false;
      }
      if (args.source && args.minSource !== null && args.minSource !== undefined) {
        var s = null;
        r.scores.forEach(function (x) { if (x.source === args.source) s = x; });
        if (!s || s.normalized < args.minSource) return false;
      }
      return true;
    });
    var shuffled = pool.slice().sort(function () { return Math.random() - 0.5; });
    var dtos = shuffled.slice(0, 5).map(dto);
    return { pick: dtos[0] || null, more: dtos.slice(1), poolSize: pool.length };
  };

  /* ---------------- actions: ajustes, backup, cache ---------------- */
  ACTIONS.updateSettings = function (args) {
    var s = loadDb().settings;
    var fields = ["theme", "language", "badgeCorner", "displayMode", "displaySize", "sortBy", "backupLocation",
      "backupSchedule", "backupTime", "animeTitleLang", "transitionsEnabled", "gradientEnabled", "forceOffline",
      "colorTheme", "showRoulette", "showCollections", "cacheLimitMb", "interests"];
    fields.forEach(function (f) { if (args[f] !== undefined) s[f] = args[f]; });
    if (args.tzOffsetMinutes !== undefined) s.tzOffsetMinutes = args.tzOffsetMinutes;
    if (args.tmdbApiKey !== undefined) s.tmdbApiKey = args.tmdbApiKey;
    if (args.fanartApiKey !== undefined) s.fanartApiKey = args.fanartApiKey;
    if (args.databaseEnabled !== undefined) {
      /* Mesma persistência do cartão/balão (chave pequena relida +
         banco com poda em quota) — nenhum caminho grava a escolha
         de um jeito mais fraco que o outro. Se nem a chave pequena
         gravar, o erro sobe para a tela em vez de silêncio. */
      var persisted = lxPersistDbChoice(args.databaseEnabled);
      if (persisted.choice === true) lxDbPreload();
      else lxDbUnload();
      if (!persisted.keySaved) throw new Error("Não consegui guardar a escolha do banco de dados neste navegador. Libere espaço e tente de novo.");
      return { ok: true, databaseSaved: persisted.saved };
    }
    saveDb();
    return { ok: true };
  };
  function buildBackupPayload() {
    var rows = loadDb().items.slice().sort(function (a, b) { return a.title.localeCompare(b.title); });
    var fmt = function (n) { return String(n).replace(".", ","); };
    var lines = rows.map(function (r) {
      var line = r.title + ", " + (r.year !== null && r.year !== undefined ? r.year : "—");
      if (r.personalRating !== null && r.personalRating !== undefined) line += " — " + fmt(r.personalRating);
      if (r.notes && r.notes.trim()) line += " — \"" + r.notes.trim() + "\"";
      return line;
    });
    var txt = "Lumière — meu catálogo (" + rows.length + " títulos)\n\n" + lines.join("\n") + "\n";
    var json = JSON.stringify({
      app: "Lumière", exportedAt: new Date().toISOString(),
      items: rows.map(function (r) {
        return { kind: r.kind, title: r.title, originalTitle: r.originalTitle, year: r.year, endYear: r.endYear,
          director: r.director, writers: r.writers, cast: r.castNames, genres: r.genres, countries: r.countries,
          trueOriginalTitle: r.trueOriginalTitle, status: r.status, favorite: r.favorite,
          personalRating: r.personalRating, notes: r.notes, watchedDate: r.watchedDate,
          ageRatingBr: r.ageRatingBr, ageRatingState: r.ageRatingState, dramaKind: r.dramaKind,
          specialKind: r.specialKind, shortOverride: r.shortOverride, imdbId: r.imdbId, tvmazeId: r.tvmazeId, scores: r.scores,
          manual: r.manual === true, needsEnrich: r.needsEnrich === true, enrichId: r.enrichId || null };
      })
    }, null, 2);
    var films = rows.filter(function (r) { return r.kind === "film"; }).length;
    var when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "full", timeStyle: "short" }).format(new Date());
    var info = "Lumière — informações deste backup\n" + "Data do backup: " + when + "\n" + "Versão do app: " + APP_VERSION + "\n" +
      "Filmes no catálogo: " + films + "\n" + "Títulos no catálogo (filmes, séries e animes): " + rows.length + "\n";
    return { txt: txt, json: json, info: info, count: rows.length };
  }
  ACTIONS.exportBackup = function () { return buildBackupPayload(); };
  ACTIONS.importBackup = function (args) {
    var parsed;
    try { parsed = JSON.parse(args.json); } catch (e) { throw new Error("Arquivo de backup inválido."); }
    if (!isRecord(parsed) || !Array.isArray(parsed["items"])) throw new Error("Arquivo de backup inválido.");
    var d = loadDb();
    var have = {};
    d.items.forEach(function (r) { have[r.kind + ":" + r.title.toLowerCase() + ":" + (r.year === null || r.year === undefined ? "" : r.year)] = true; });
    var imported = 0, skipped = 0;
    parsed["items"].forEach(function (raw) {
      if (!isRecord(raw)) return;
      var title = str(raw["title"]), kindRaw = str(raw["kind"]);
      if (!title || ["film", "series", "anime"].indexOf(kindRaw) < 0) { skipped++; return; }
      var year = num(raw["year"]);
      var key = kindRaw + ":" + title.toLowerCase() + ":" + (year === null ? "" : year);
      if (have[key]) { skipped++; return; }
      have[key] = true;
      var statusRaw = str(raw["status"]);
      var strArr = function (v) { return Array.isArray(v) ? v.filter(function (x) { return typeof x === "string"; }) : []; };
      newItem({
        kind: kindRaw, title: title, originalTitle: str(raw["originalTitle"]), year: year, endYear: num(raw["endYear"]),
        director: str(raw["director"]), writers: strArr(raw["writers"]), castNames: strArr(raw["cast"]),
        genres: strArr(raw["genres"]), countries: strArr(raw["countries"]), trueOriginalTitle: str(raw["trueOriginalTitle"]),
        status: ["soon", "watched", "someday"].indexOf(statusRaw) >= 0 ? statusRaw : "someday",
        favorite: raw["favorite"] === true, personalRating: num(raw["personalRating"]),
        notes: typeof raw["notes"] === "string" ? raw["notes"] : "", watchedDate: str(raw["watchedDate"]),
        ageRatingBr: num(raw["ageRatingBr"]),
        ageRatingState: ["ok", "doubt", "unreleased", "notfound"].indexOf(String(raw["ageRatingState"])) >= 0 ? String(raw["ageRatingState"]) : null,
        dramaKind: raw["dramaKind"] === "novela" || raw["dramaKind"] === "dorama" ? raw["dramaKind"] : null,
        specialKind: raw["specialKind"] === "standup" || raw["specialKind"] === "kids" ? raw["specialKind"] : null,
        shortOverride: raw["shortOverride"] === "yes" || raw["shortOverride"] === "no" ? raw["shortOverride"] : null,
        imdbId: str(raw["imdbId"]), tvmazeId: num(raw["tvmazeId"]),
        manual: raw["manual"] === true, needsEnrich: raw["needsEnrich"] === true && raw["manual"] !== true,
        enrichId: str(raw["enrichId"]),
        scores: Array.isArray(raw["scores"]) ? raw["scores"].filter(function (x) { return isRecord(x) && typeof x["source"] === "string" && typeof x["display"] === "string" && typeof x["normalized"] === "number"; }).map(function (x) { return { source: x["source"], display: x["display"], normalized: x["normalized"] }; }) : []
      });
      imported++;
    });
    return { imported: imported, skipped: skipped };
  };
  ACTIONS.dedupeCatalog = function () {
    var d = loadDb();
    var groups = {};
    var order = [];
    d.items.forEach(function (it) {
      /* Manual livre nunca funde (dev63): duplicata manual é
         escolha da pessoa, não o bug de duplicação. */
      if (it.manual) return;
      var key = null;
      if (it.imdbId) key = it.kind + ":imdb:" + it.imdbId;
      else if (it.tvmazeId) key = it.kind + ":maze:" + it.tvmazeId;
      else key = it.kind + ":t:" + normTitle(it.title) + ":" + (it.year || "");
      if (!groups[key]) { groups[key] = []; order.push(key); }
      groups[key].push(it);
    });
    var removed = 0;
    var rich = function (it) {
      return (it.status === "watched" ? 4 : 0) + (it.favorite ? 2 : 0) + (it.personalRating !== null ? 2 : 0) +
        (it.notes ? 1 : 0) + (it.posterUrl ? 1 : 0) + it.scores.length;
    };
    order.forEach(function (key) {
      var g = groups[key];
      if (g.length < 2) return;
      g.sort(function (a, b) { return rich(b) - rich(a); });
      var keep = g[0];
      for (var i = 1; i < g.length; i++) {
        var dup = g[i];
        ["originalTitle", "titleEn", "titleJp", "year", "endYear", "director", "synopsisPt", "synopsisEn", "runtimeMin",
         "imdbId", "tvmazeId", "posterUrl", "posterColor", "backdropUrl", "ageRatingBr", "ageRatingState", "watchedDate",
         "animType", "seriesFormat", "dramaKind", "specialKind", "seriesStatus", "animeOrigin", "animeDemographic", "animeType"]
          .forEach(function (f) { if ((keep[f] === null || keep[f] === undefined || keep[f] === "") && dup[f] !== null && dup[f] !== undefined && dup[f] !== "") keep[f] = dup[f]; });
        ["writers", "castNames", "genres", "countries", "animeThemes"].forEach(function (f) { if (!keep[f].length && dup[f].length) keep[f] = dup[f]; });
        if (!keep.scores.length && dup.scores.length) keep.scores = dup.scores;
        if (dup.personalRating !== null && keep.personalRating === null) keep.personalRating = dup.personalRating;
        if (dup.favorite) keep.favorite = true;
        if (dup.status === "watched") keep.status = "watched";
        d.links.forEach(function (l) { if (l.itemId === dup.id) l.itemId = keep.id; });
        d.episodes.forEach(function (e) { if (e.itemId === dup.id) e.itemId = keep.id; });
        d.items = d.items.filter(function (x) { return x.id !== dup.id; });
        removed++;
      }
    });
    saveDb();
    return { removed: removed };
  };
  ACTIONS.markBackupDone = function () {
    var s = loadDb().settings; s.backupLastAt = Date.now(); s.backupDue = false; saveDb();
    return { ok: true };
  };
  ACTIONS.getCacheInfo = function () {
    var d = loadDb();
    var size = 0;
    try { size = (localStorage.getItem(DB_KEY) || "").length; } catch (e) { size = 0; }
    return { sizeBytes: size, limitMb: d.settings.cacheLimitMb, kvEntries: Object.keys(d.kv).length, watchEntries: 0, cacheBlobs: 0 };
  };
  ACTIONS.clearCache = function () {
    var d = loadDb(); d.kv = {}; lxKvApproxBytes = 0; saveDb();
    return { freedBytes: 0, sizeBytes: 0 };
  };
  ACTIONS.resetApp = function () {
    db = defaultDb();
    lxKvApproxBytes = 0;
    /* Reset volta a perguntar (dev61): a chave pequena sai junto,
       senão a etapa do banco no onboarding nasceria já decidida. */
    lxDbChoiceError = lxWriteDbChoiceKey(null) ? null : "Não consegui apagar a escolha do banco de dados neste navegador.";
    lxDbUnload();
    saveDb();
    return { ok: true };
  };
  /* Google Drive e o backup automático agendado viviam no servidor:
     na versão web eles não têm como rodar sozinhos. */
  ACTIONS.getDriveStatus = function () { return { connected: false, connectUrl: null, unavailable: true }; };
  ACTIONS.syncDriveBackup = function () { return { ok: false, count: 0, message: "O backup no Google Drive precisa da versão com servidor." }; };
  ACTIONS.unlinkDrive = function () { return { ok: false, disconnectUrl: null, message: "O Google Drive não está ligado nesta versão." }; };
  ACTIONS.runAutoBackup = function () { return { ran: false, due: computeBackupDue() }; };

  /* ---------------- actions: busca ---------------- */
  function localIndexSuggestions(query, kind) {
    var q = normTitle(query);
    if (!q) return [];
    var out = [];
    loadDb().items.forEach(function (it) {
      if (it.kind !== kind) return;
      var rawNames = [it.title, it.originalTitle, it.titleEn, it.titleJp].filter(Boolean);
      var names = rawNames.map(normTitle);
      var qc = stripLeadArticle(q);
      var hit = names.some(function (n) { return n === q || n.indexOf(q) >= 0 || q.indexOf(n) >= 0 || stripLeadArticle(n) === qc || fuzzyTitleHit(q, n); });
      /* Citado por uma parte (só o subtítulo, só o nome principal)
         também acha o título que já está na coleção. */
      if (!hit) hit = rawNames.some(function (rn) { return titleSimilarity(query, rn) >= 0.9; });
      if (!hit) return;
      out.push({ sourceKey: it.imdbId ? "imdb:" + it.imdbId : (it.tvmazeId ? "maze:" + it.tvmazeId : "local:" + it.id),
        kind: kind, title: it.title, titleLocal: null, year: it.year, posterUrl: it.posterUrl,
        imdbId: it.imdbId, tvmazeId: it.tvmazeId, via: "Catálogo" });
    });
    return out;
  }
  /* ---------- Banco de dados local (opcional, 2026-12-11) ----------
     Um acréscimo para a busca ficar mais rápida — NUNCA um substituto
     da busca inteligente. Com o banco ativado, ele entra como mais
     uma fonte dentro de collectSuggestions(), no mesmo jobs[], no
     mesmo entries[], passando pelo mesmo merge/dedupe/ranking de
     sempre; nenhuma fonte ao vivo é desligada, atrasada ou
     condicionada a ele. Título fora do banco continua sendo achado
     pela busca ao vivo, em português ou inglês, com a mesma
     tolerância a erro de digitação de antes.
     O dado chega pronto de scripts/build-lumiere-db.js (um
     transformador único, com portão de validação, a partir dos
     JSONL canônicos): pacotes versionados por aba + bios separadas,
     nomes já normalizados, popularidade em percentil dentro do
     tipo. Nada é corrigido aqui dentro — correção de dado é no
     transformador ou na fonte, nunca remendo em runtime.
     Carregamento preguiçoso: sem ativar, nenhum pacote é buscado nem
     parseado (custo zero). Ativado, só o pacote da aba buscada
     carrega, uma vez, e fica em memória; bios só quando uma bio é
     pedida. Desativar libera a memória. Os pacotes nunca vão para o
     localStorage (quota e escrita síncrona matariam o WebView).
     Sugestão do banco nunca é descartada por falha de rede
     (dev62): com IMDb resolvido ela entra com ele; sem resolução
     (offline, rede morta com onLine mentindo, obra sem P345,
     anime só-Kitsu) entra com a identidade local wd:/kitsu:, que
     prévia e adicionar reconhecem sempre, enriquecendo online
     quando der. Filme, novela e drama só têm QID no banco —
     resolvem em lote pelo mesmo wikidataEntitiesCore de sempre
     (busca Wikidata comum, não é classificação). */
  var LX_DB_FILES = {
    film: "assets/db/lumiere-db-v1-film.json",
    series: "assets/db/lumiere-db-v1-series.json",
    anime: "assets/db/lumiere-db-v1-anime.json",
    bios: "assets/db/lumiere-db-v1-bios.json"
  };
  var lxDbState = {};
  var lxDbLastQuery = null;
  function lxDbChoice() {
    try {
      var small = lxReadDbChoiceKey();
      if (small !== null) return small;
      var v = loadDb().settings.databaseEnabled;
      return v === true ? true : (v === false ? false : null);
    } catch (e) { return null; }
  }
  /* Grava a escolha nos dois lugares e confere relendo (dev61):
     primeiro a chave pequena (sobrevive à quota), depois o banco
     inteiro (com poda do kv se a quota apertar). saved só é true
     quando os dois gravaram; keySaved diz se pelo menos a chave
     pequena — a que decide ao reabrir — ficou guardada. Qualquer
     falha fica em lxDbChoiceError para o cartão mostrar. */
  function lxPersistDbChoice(v) {
    var choice = v === true ? true : (v === false ? false : null);
    var s = loadDb().settings;
    s.databaseEnabled = choice;
    var keySaved = lxWriteDbChoiceKey(choice);
    if (!keySaved) {
      /* Armazenamento cheio até para a chave pequena: gravar o
         banco poda o cache regenerável e libera espaço, aí a
         chave pequena tenta de novo antes de desistir. */
      saveDb();
      keySaved = lxWriteDbChoiceKey(choice);
      if (!keySaved) {
        lxPruneKv(0);
        saveDb();
        keySaved = lxWriteDbChoiceKey(choice);
      }
    }
    var dbSaved = saveDb();
    var verified = lxReadDbChoiceKey() === choice;
    if (keySaved && dbSaved && verified) lxDbChoiceError = null;
    else if (!keySaved || !verified) lxDbChoiceError = "Não consegui guardar a escolha do banco de dados neste navegador. Libere espaço e tente de novo.";
    else lxDbChoiceError = "A escolha do banco de dados ficou guardada, mas o restante do app não coube no armazenamento deste aparelho. Libere espaço para não perder mudanças.";
    return { choice: choice, keySaved: keySaved && verified, dbSaved: dbSaved, saved: keySaved && dbSaved && verified };
  }
  function lxDbEnabled() { return lxDbChoice() === true; }
  /* Rede detectada com honestidade (dev62), versão Web: quem sabe
     é o navegador — navigator.onLine + eventos online/offline
     alimentam o estado lxNet (o plugin de rede do Android é
     só-APK e não vem para a Web). E mesmo se a detecção mentir,
     o candidato do banco nunca é descartado por falha de rede
     (ver lxDbSuggestions) — a detecção honesta é a segunda
     defesa, não a única. */
  var lxNet = { connected: null, source: null, at: 0 };
  function lxNetApply(connected, source) {
    if (typeof connected !== "boolean") return;
    var changed = lxNet.connected !== connected;
    lxNet.connected = connected;
    lxNet.source = source;
    lxNet.at = Date.now();
    /* Na Web o evento do navegador já nasceu anunciado; o anúncio
       repetido abaixo (lxNetAnnounce) só garante o estado inicial
       do App, que monta depois desta camada. */
    /* Rede voltou: completa o que nasceu do banco offline (dev63). */
    if (connected && changed) lxEnrichSoon("rede", 500);
  }
  function lxNetAnnounce() {
    if (lxNet.connected === null) return;
    try { window.dispatchEvent(new Event(lxNet.connected ? "online" : "offline")); } catch (e) {}
  }
  try {
    window.addEventListener("online", function () {
      lxNetApply(true, "navegador");
      lxEnrichSoon("rede", 500);
    });
    window.addEventListener("offline", function () { lxNetApply(false, "navegador"); });
  } catch (e) { /* sem eventos, navigator.onLine continua valendo */ }
  /* O App monta depois desta camada e pode perder o primeiro
     anúncio: repetir o estado atual em seguida é idempotente
     (setOnline com o mesmo valor) e garante que o estado online
     do App nasce honesto mesmo abrindo em modo avião. */
  [900, 3000].forEach(function (ms) { setTimeout(lxNetAnnounce, ms); });
  function lxForceOffline() {
    try { return !!(loadDb().settings && loadDb().settings.forceOffline); } catch (e) { return false; }
  }
  /* Offline de verdade para a camada: modo offline forçado nos
     Ajustes ou navegador dizendo sem
     rede — o mesmo "offline" que a folha de adicionar enxerga. É
     ele que decide quando o banco local vira a busca normal
     (dev60, pedido do Daniel): offline + banco ativado, a busca
     consulta catálogo + banco no aparelho e nenhuma fonte ao vivo
     é chamada; online, nada muda. */
  function lxOfflineNow() {
    if (lxForceOffline()) return true;
    if (lxNet.connected === false) return true;
    try {
      if (typeof navigator !== "undefined" && navigator && navigator.onLine === false) return true;
    } catch (e) {}
    return false;
  }
  /* Diagnóstico da rede para o cartão do banco (dev62): online,
     offline ou forçado, e de onde veio a leitura — para nunca
     mais depurar no escuro no aparelho. */
  function lxNetDiag() {
    var forced = lxForceOffline();
    return {
      state: forced ? "forced" : (lxOfflineNow() ? "offline" : "online"),
      forced: forced,
      connected: lxNet.connected,
      source: lxNet.source,
      navigatorOnLine: (typeof navigator !== "undefined" && navigator) ? navigator.onLine !== false : null,
      at: lxNet.at || null
    };
  }
  function lxDbOfflineSearch() { return lxDbEnabled() && lxOfflineNow(); }
  /* Mesma normalização do transformador (build-lumiere-db.js):
     minúsculas, sem acento, e letras de qualquer alfabeto
     preservadas — o normTitle apaga hangul/kana, e título coreano
     ou japonês do banco precisa continuar buscável pelo nome
     original. Para alfabeto latino os dois coincidem. */
  function lxDbNorm(t) {
    try {
      return String(t || "").toLowerCase().normalize("NFD")
        .replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    } catch (e) { return normTitle(t); }
  }
  function lxDbLoad(kind) {
    var st = lxDbState[kind];
    if (st && st.rows) return Promise.resolve(st.rows);
    if (st && st.promise) return st.promise;
    if (!LX_DB_FILES[kind]) return Promise.resolve(null);
    st = lxDbState[kind] = { rows: null, promise: null, error: null };
    /* Web v24: bios em 3 partes de texto (limite do push),
       remontadas aqui byte a byte; os demais pacotes, inteiros. */
    var lxDbFetchRows = (kind === "bios")
      ? Promise.all([1, 2, 3].map(function (n) {
          return realFetch(LX_DB_FILES.bios + ".part" + n).then(function (r) {
            if (!r.ok) throw new Error("http " + r.status); return r.text();
          });
        })).then(function (parts) { return JSON.parse(parts.join("")); })
      : realFetch(LX_DB_FILES[kind])
          .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); });
    st.promise = lxDbFetchRows
      .then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) throw new Error("pacote vazio");
        st.rows = rows; st.promise = null;
        return rows;
      })
      .catch(function (e) {
        /* Pacote que falha não pode quebrar a busca: a fonte local
           simplesmente não contribui desta vez, e a próxima busca
           tenta de novo. */
        st.error = String(e && e.message || e); st.promise = null;
        return null;
      });
    return st.promise;
  }
  function lxDbUnload() { lxDbState = {}; }
  function lxDbPreload() {
    /* Depois de ativar, os pacotes de títulos carregam em segundo
       plano, um de cada vez, para a primeira busca de cada aba já
       nascer rápida. Bios ficam de fora: só ao tocar numa pessoa. */
    var kinds = ["film", "series", "anime"], i = 0;
    function next() {
      if (i >= kinds.length || !lxDbEnabled()) return;
      lxDbLoad(kinds[i++]).then(function () { setTimeout(next, 350); });
    }
    setTimeout(next, 600);
  }
  function lxDbSetChoice(v) {
    var persisted = lxPersistDbChoice(v);
    if (persisted.choice === true) lxDbPreload();
    else lxDbUnload();
    return persisted.choice;
  }
  /* Pontua um registro do banco contra a consulta já normalizada.
     As mesmas leituras abertas da busca ao vivo: artigo inicial não
     conta, parte do título (nome principal ou subtítulo — já vêm
     como nomes normalizados extras do transformador) vale como
     acerto, e a popularidade só desempata, nunca manda. */
  function lxDbScoreRow(row, qn, qc, qTokens, yearHint) {
    var norms = String(row[row.length - 1] || "").split("\u0001");
    var best = 0;
    for (var i = 0; i < norms.length; i++) {
      var n = norms[i];
      if (!n) continue;
      var sc = 0;
      if (n === qn) sc = 100;
      else if (qc && stripLeadArticle(n) === qc) sc = 96;
      else if (n.indexOf(qn) === 0) sc = 84;
      else if (qc && qc.length >= 3 && stripLeadArticle(n).indexOf(qc) === 0) sc = 80;
      else if (qTokens.length > 1 && qTokens.every(function (t) { return (" " + n + " ").indexOf(" " + t + " ") >= 0; })) sc = 76;
      else if (qn.length >= 3 && n.indexOf(qn) >= 0) sc = 68;
      if (sc > best) best = sc;
    }
    if (!best) return 0;
    if (yearHint !== null && row[5]) {
      if (row[5] === yearHint) best += 14;
      else if (Math.abs(row[5] - yearHint) <= 1) best += 6;
      else best -= 18;
    }
    return best + (row[6] || 0) / 100;
  }
  function lxDbCandidates(rows, titleQ, yearHint, allowFuzzy) {
    var qn = lxDbNorm(titleQ);
    if (!qn) return [];
    var qc = stripLeadArticle(qn);
    var qTokens = qn.split(" ").filter(Boolean);
    var scored = [], seenRow = {};
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var joined = String(row[row.length - 1] || "");
      /* Pré-filtro barato sobre os nomes normalizados juntos: a
         varredura inteira do pacote custa poucos milissegundos, e
         só quem passa daqui ganha a pontuação completa. */
      var pass = joined.indexOf(qn) >= 0
        || (qc && qc.length >= 3 && joined.indexOf(qc) >= 0)
        || (qTokens.length > 1 && qTokens.every(function (t) { return joined.indexOf(t) >= 0; }));
      if (!pass) continue;
      var sc = lxDbScoreRow(row, qn, qc, qTokens, yearHint);
      if (sc >= 60) { scored.push({ row: row, score: sc }); seenRow[row[0]] = true; }
    }
    /* Erro de digitação: só na fase completa (a fase rápida é
       conservadora de propósito — o que ela mostra fica na lista
       mesmo depois do refine) e só quando o acerto limpo foi
       pouco. Pré-filtro pelo começo de uma palavra longa da
       consulta, para não pagar distância de edição em 49 mil
       registros a cada tecla; quem corrige o resto é a busca ao
       vivo, que continua rodando inteira. */
    var strong = scored.filter(function (c) { return c.score >= 84; }).length;
    if (allowFuzzy && strong < 3 && qn.length >= 4) {
      var prefs = qTokens.filter(function (t) { return t.length >= 5; })
        .map(function (t) { return t.slice(0, 3); });
      if (prefs.length) {
        for (var j = 0; j < rows.length; j++) {
          var r2 = rows[j];
          if (seenRow[r2[0]]) continue;
          var j2 = String(r2[r2.length - 1] || "");
          var near = prefs.some(function (p) {
            return j2.indexOf(p) === 0 || j2.indexOf(" " + p) >= 0 || j2.indexOf("\u0001" + p) >= 0;
          });
          if (!near) continue;
          var norms2 = j2.split("\u0001");
          var hit = norms2.some(function (n) { return fuzzyTitleHit(qn, n); });
          if (!hit) continue;
          var sc2 = 62 + (r2[6] || 0) / 100;
          if (yearHint !== null && r2[5]) sc2 += (r2[5] === yearHint ? 14 : (Math.abs(r2[5] - yearHint) <= 1 ? 6 : -18));
          if (sc2 >= 55) scored.push({ row: r2, score: sc2 });
        }
      }
    }
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, 14);
  }
  /* Candidatos do banco viram sugestões no formato de sempre, já
     com id utilizável. Devolve também o melhor acerto limpo, para
     a busca ao vivo poder consultar as fontes em inglês pelo nome
     original quando a consulta veio em português. */
  function lxDbSuggestions(titleQ, kind, lang, yearHint, allowFuzzy, resolveBudgetMs) {
    if (!lxDbEnabled()) return Promise.resolve({ suggestions: [], seed: null });
    return lxDbLoad(kind).then(function (rows) {
      if (!rows) return { suggestions: [], seed: null };
      var cands = lxDbCandidates(rows, titleQ, yearHint, allowFuzzy);
      lxDbLastQuery = { query: titleQ, kind: kind, candidates: cands.length, suggestions: 0, at: Date.now() };
      if (!cands.length) return { suggestions: [], seed: null };
      var seed = null;
      if (cands[0].score >= 96 && cands[0].row[1]
          && lxDbNorm(cands[0].row[1]) !== lxDbNorm(titleQ)) {
        seed = cands[0].row[1];
      }
      /* Candidato do banco NUNCA é descartado por falha de rede
         (dev62, defesa principal — vale APK e Web). Resolver
         QID -> IMDb exige rede: online e com resposta, a sugestão
         nasce com o IMDb de sempre; sem resposta (modo avião com
         navigator.onLine mentindo, Wikidata fora do ar, obra sem
         P345, anime só-Kitsu), ela nasce com a identidade do
         próprio banco (wd:/kitsu: no canal imdbId, que é o único
         campo de texto que a folha devolve ao adicionar/prévia).
         A camada reconhece esse prefixo sempre e adiciona/mostra
         a prévia a partir do registro local, sem gravar id falso
         no item, enriquecendo online quando der. A resolução tem
         orçamento curto: rede morta não pode segurar a fase
         rápida nem a completa — estourou, entra a identidade
         local e a próxima fase tenta resolver de novo. */
      var offlineDb = lxOfflineNow();
      var qids = [];
      if (!offlineDb) cands.forEach(function (c) {
        if (String(c.row[0]).indexOf("wd:") === 0) qids.push(String(c.row[0]).slice(3));
      });
      var resolveP = qids.length
        ? Promise.race([wikidataEntitiesCore(qids),
            delayMs(resolveBudgetMs || 2500).then(function () { return {}; })])
        : Promise.resolve({});
      return resolveP.then(function (coreMap) {
        var out = [];
        cands.forEach(function (c) {
          var row = c.row, id = String(row[0]);
          var original = row[1], pt = row[2], en = row[3];
          var title = en || original;
          var titleLocal = (pt && lxDbNorm(pt) !== lxDbNorm(title)) ? pt : null;
          var year = row[5] || null;
          var imdbId = null, tvmazeId = null, sourceKey = null;
          if (id.indexOf("tvmaze:") === 0) {
            tvmazeId = Number(id.slice(7)) || null;
            if (tvmazeId) sourceKey = "maze:" + tvmazeId;
          } else if (id.indexOf("wd:") === 0) {
            var core = coreMap[id.slice(3)];
            if (core && core.imdbId) {
              imdbId = core.imdbId;
              sourceKey = "imdb:" + imdbId;
              if (!year && core.year) year = core.year;
              if (!titleLocal && core.ptName && lxDbNorm(core.ptName) !== lxDbNorm(title)) titleLocal = core.ptName;
            }
          }
          if (!sourceKey) {
            /* Sem IMDb resolvido, a identidade local É utilizável
               pela camada (prévia/adicionar a reconhecem sempre).
               Descartar aqui era o bug: em modo avião todos os
               filmes e animes do banco sumiam da lista. */
            sourceKey = id;
            if (id.indexOf("wd:") === 0 || id.indexOf("kitsu:") === 0) imdbId = id;
          }
          out.push({ sourceKey: sourceKey, kind: kind, title: title, titleLocal: titleLocal,
            year: year, posterUrl: null, imdbId: imdbId, tvmazeId: tvmazeId, via: "Banco" });
        });
        if (lxDbLastQuery) lxDbLastQuery.suggestions = out.length;
        return { suggestions: out, seed: seed };
      });
    }).catch(function () { return { suggestions: [], seed: null }; });
  }
  /* Bio do banco: só o texto e a ocupação — foto e destaques
     continuam ao vivo (sugestão de pessoa nunca é guardada, regra
     do esquema). Casamento por nome normalizado exato entre nome,
     nome em português e nome em inglês; entre homônimos, o de mais
     sitelinks (o pacote já vem ordenado assim). */
  function lxDbBio(name, lang) {
    if (!lxDbEnabled() || !name) return Promise.resolve(null);
    return lxDbLoad("bios").then(function (rows) {
      if (!rows) return null;
      var qn = lxDbNorm(name);
      if (!qn) return null;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var norms = String(row[row.length - 1] || "").split("\u0001");
        if (norms.indexOf(qn) < 0) continue;
        var occ = (lang === "en" ? (row[7] || row[6]) : (row[6] || row[7])) || null;
        return { bioText: row[4] || null, bioLang: row[5] || null, occupation: occ };
      }
      return null;
    }).catch(function () { return null; });
  }
  /* Registro do banco pelo id local (dev60): prévia e adicionar
     offline leem nome/ano/subtipo daqui, do pacote já no aparelho.
     O pacote da aba é o mesmo da busca — nenhuma fonte nova. */
  function lxDbRowById(kind, dbId) {
    if (!dbId) return Promise.resolve(null);
    var kinds = kind && LX_DB_FILES[kind] ? [kind] : ["film", "series", "anime"];
    var chain = Promise.resolve(null);
    kinds.forEach(function (k) {
      chain = chain.then(function (found) {
        if (found) return found;
        return lxDbLoad(k).then(function (rows) {
          if (!rows) return null;
          for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === String(dbId)) return { kind: k, row: rows[i] };
          return null;
        });
      });
    });
    return chain.catch(function () { return null; });
  }
  function lxDbIdOf(args) {
    if (!args) return null;
    if (typeof args.imdbId === "string" && /^(wd|kitsu):/.test(args.imdbId)) return args.imdbId;
    if (args.tvmazeId !== null && args.tvmazeId !== undefined) return "tvmaze:" + args.tvmazeId;
    return null;
  }
  /* Resolve a identidade local wd: para o IMDb de verdade, com
     orçamento curto (dev62): é o enriquecimento online da prévia,
     do pôster e do adicionar. Sem resposta a tempo, devolve null
     e quem chamou usa o registro local — nunca erro, nunca
     espera longa com a rede morta. */
  function lxDbResolveImdb(dbId) {
    if (!dbId || String(dbId).indexOf("wd:") !== 0) return Promise.resolve(null);
    var qid = String(dbId).slice(3);
    return Promise.race([wikidataEntitiesCore([qid]),
        delayMs(2500).then(function () { return {}; })])
      .then(function (map) {
        var core = map && map[qid];
        return core && core.imdbId ? core.imdbId : null;
      }).catch(function () { return null; });
  }
  function lxDbDetailFromRow(found, lang) {
    var row = found.row;
    var original = row[1], pt = row[2], en = row[3];
    var title = en || original;
    var titleLocal = (pt && lxDbNorm(pt) !== lxDbNorm(title)) ? pt : null;
    return { title: title, titleLocal: titleLocal, year: row[5] || null, endYear: null,
      director: null, writers: [], castNames: [], genres: [], countries: [],
      runtimeMin: null, synopsisPt: null, synopsisEn: null, scores: [], posterUrl: null };
  }
  function lxDbAddOffline(args) {
    var dbId = lxDbIdOf(args);
    if (!dbId) return null;
    return lxDbRowById(args.kind, dbId).then(function (found) {
      if (!found) throw new Error("Não encontrei esse título no banco de dados do aparelho.");
      var row = found.row;
      var kind = args.kind || found.kind;
      var original = row[1], pt = row[2], en = row[3], ja = row[4];
      var title = kind === "anime" ? (en || original) : (args.displayTitle || pt || en || original);
      var existing = findExistingItem({ kind: kind, tvmazeId: dbId.indexOf("tvmaze:") === 0 ? Number(dbId.slice(7)) : null,
        title: title, year: row[5] || null });
      if (!existing) existing = findExistingItem({ kind: kind, title: original, year: row[5] || null });
      if (existing) return { item: dto(existing) };
      var subtype = row.length > 7 && (row[7] === "n" || row[7] === "d") ? row[7] : null;
      var item = newItem({
        kind: kind, title: title, originalTitle: original,
        titleEn: en || null, titleJp: ja || null, year: row[5] || null,
        tvmazeId: dbId.indexOf("tvmaze:") === 0 ? (Number(dbId.slice(7)) || null) : null,
        dramaKind: subtype === "n" ? "novela" : (subtype === "d" ? "dorama" : null),
        /* Nasceu do banco sem as fontes (dev63): pendência
           persistente de completamento. Ao ficar online — ou na
           abertura online — capa, classificação, sinopse e o
           resto chegam sozinhos. Sobrevive fechar/reabrir ainda
           offline porque mora no item, não na sessão. */
        needsEnrich: true, enrichId: dbId, enrichTries: 0
      });
      /* Se já está online (kitsu: nasce local sempre; wd: pode
         nascer local por falha de resolução), completa já em
         seguida, sem esperar a próxima abertura. */
      lxEnrichSoon("adicionar", 900);
      return { item: dto(item) };
    });
  }

  /* ---------------- completamento online do banco (dev63) ----------------
     Relato do Daniel: obra adicionada OFFLINE pela busca/banco
     (nome e dados básicos, sem capa) ao ficar online ganhava só a
     classificação quase automática, mas a capa nunca baixava.
     Causa: nenhum passe preenchia pôster — os passes existentes
     eram selo, sinopse e títulos de anime. Correção: quem nasce
     do registro local nasce needsEnrich:true + enrichId
     (wd:/kitsu:/tvmaze:), e o completamento roda sozinho quando
     a rede volta (plugin/evento online) e na abertura online
     (getState), preenchendo SÓ o que falta — capa, fundo,
     classificação, sinopse, notas, direção/elenco/gêneros quando
     a fonte der. Nunca sobrescreve capa própria/custom, nota
     pessoal, status, favorito, anotações nem o título escolhido.
     Manual livre nunca entra aqui (manual:true é excluído, e
     manual nem ganha needsEnrich). Sem resposta das fontes, a
     pendência fica para a próxima volta da rede; com resposta
     mas sem capa em fonte nenhuma, tenta até 3 aberturas e
     desiste em silêncio (os outros passes seguem valendo). */
  var lxEnrichRunning = false;
  var lxEnrichLastAt = 0;
  var lxEnrichTimer = null;
  function lxEnrichPendingItems() {
    return loadDb().items.filter(function (it) { return it.needsEnrich && !it.manual; });
  }
  function lxEnrichSoon(reason, delay) {
    try {
      if (lxOfflineNow()) return;
      if (!lxEnrichPendingItems().length) return;
      var now = Date.now();
      /* Abertura chama getState muitas vezes: uma tentativa por
         janela curta basta. Volta da rede/adicionar furam a
         janela porque são o momento certo. */
      if (reason === "abertura" && now - lxEnrichLastAt < 20000) return;
      if (lxEnrichTimer) return;
      lxEnrichTimer = setTimeout(function () {
        lxEnrichTimer = null;
        lxEnrichPending(reason);
      }, typeof delay === "number" ? delay : 400);
    } catch (e) { /* sem completamento agora, a pendência fica */ }
  }
  function lxEnrichFill(item, omdb, maze) {
    function fillStr(field, value) {
      if (value && (item[field] === null || item[field] === undefined || item[field] === "")) item[field] = value;
    }
    function fillArr(field, value) {
      if (Array.isArray(value) && value.length && (!Array.isArray(item[field]) || !item[field].length)) item[field] = value.slice();
    }
    if (omdb) {
      fillStr("imdbId", omdb.imdbId);
      fillStr("originalTitle", omdb.title);
      if (item.year === null || item.year === undefined) item.year = omdb.year;
      fillStr("endYear", omdb.endYear);
      fillStr("director", omdb.director);
      fillArr("writers", omdb.writers);
      fillArr("castNames", omdb.castNames);
      fillArr("genres", omdb.genres);
      fillArr("countries", omdb.countries);
      fillStr("synopsisEn", omdb.plot);
      fillStr("runtimeMin", omdb.runtimeMin);
      if (!item.customPoster) fillStr("posterUrl", omdb.poster);
      (omdb.scores || []).forEach(function (sc) {
        if (!item.scores.some(function (x) { return x.source === sc.source; })) item.scores.push(sc);
      });
    }
    if (maze) {
      fillStr("imdbId", maze.imdbId);
      if (!item.tvmazeId) item.tvmazeId = maze.id;
      fillStr("originalTitle", maze.name);
      if (item.year === null || item.year === undefined) item.year = maze.year;
      fillStr("endYear", maze.endYear);
      fillArr("genres", maze.genres);
      if (maze.countryCode) fillArr("countries", [maze.countryCode]);
      fillStr("synopsisEn", maze.summary);
      if (!item.customPoster) fillStr("posterUrl", maze.image || maze.imageMedium);
      if (maze.rating !== null && maze.rating !== undefined
          && !item.scores.some(function (x) { return x.source === "TVMaze"; })) {
        item.scores.push({ source: "TVMaze", display: String(maze.rating), normalized: Math.round(maze.rating * 10) });
      }
      if (!item.seriesStatus && maze.status) {
        item.seriesStatus = maze.status === "Ended" ? "completed" : (maze.status === "Running" ? "ongoing" : null);
      }
    }
  }
  function lxEnrichItem(item) {
    var dbId = item.enrichId || (item.tvmazeId ? "tvmaze:" + item.tvmazeId : null);
    var answered = false;
    var coreP = (dbId && dbId.indexOf("wd:") === 0)
      ? wikidataEntitiesCore([dbId.slice(3)]).then(function (map) { return map[dbId.slice(3)] || null; })
      : Promise.resolve(null);
    return coreP.then(function (core) {
      if (core) {
        answered = true;
        if (core.imdbId && !item.imdbId) item.imdbId = core.imdbId;
        if (core.year && (item.year === null || item.year === undefined)) item.year = core.year;
      }
      var jobs = [];
      if (item.imdbId) jobs.push(omdbById(item.imdbId));
      else jobs.push(omdbByTitle(item.originalTitle || item.titleEn || item.title, item.year));
      jobs.push(item.tvmazeId ? tvmazeShowById(item.tvmazeId) : Promise.resolve(null));
      jobs.push(item.kind === "anime"
        ? kitsuSearch(item.titleEn || item.originalTitle || item.title).catch(function () { return null; })
        : Promise.resolve(null));
      return Promise.all(jobs).then(function (res) {
        var omdb = res[0], maze = res[1], kitsu = res[2];
        if (omdb || maze || kitsu) answered = true;
        lxEnrichFill(item, omdb, maze);
        if (kitsu) {
          if (kitsu.titleEn && !item.titleEn) item.titleEn = kitsu.titleEn;
          if (kitsu.titleJp && !item.titleJp) item.titleJp = kitsu.titleJp;
          if (!item.customPoster && !item.posterUrl && kitsu.poster) item.posterUrl = kitsu.poster;
          if (!item.backdropUrl && kitsu.cover) item.backdropUrl = kitsu.cover;
          if (kitsu.score !== null && kitsu.score !== undefined
              && !item.scores.some(function (x) { return x.source === "Kitsu"; })) {
            item.scores.push({ source: "Kitsu", display: Math.round(kitsu.score) + "%", normalized: Math.round(kitsu.score) });
          }
        }
        /* Capa/fundo pelas artes das fontes (TMDB com chave,
           TVMaze, anime) e, para filme/série do Wikidata, o
           pôster do artigo da Wikipédia — o mesmo caminho da
           busca. Capa própria/custom nunca é tocada. */
        var artP = (!item.posterUrl && !item.customPoster) || !item.backdropUrl
          ? artSources(item).catch(function () { return { posters: [], backdrops: [], online: false }; })
          : Promise.resolve({ posters: [], backdrops: [], online: false });
        return artP.then(function (art) {
          if (art.online) answered = true;
          if (!item.customPoster && !item.posterUrl && art.posters.length) item.posterUrl = art.posters[0];
          if (!item.backdropUrl && art.backdrops.length) item.backdropUrl = art.backdrops[0];
          var wikiP = (!item.customPoster && !item.posterUrl && core)
            ? wikiPosterFor(core.wikiPt || core.ptName || null, core.wikiEn || core.enLabel || item.originalTitle || null)
            : Promise.resolve(null);
          return wikiP.then(function (wikiPoster) {
            if (wikiPoster && !item.customPoster && !item.posterUrl) item.posterUrl = wikiPoster;
            var synP = !item.synopsisPt
              ? fetchPtSynopsis(item.kind, item.imdbId, item.originalTitle || item.title, item.year).catch(function () { return null; })
              : Promise.resolve(null);
            return synP.then(function (pt) {
              if (pt && !item.synopsisPt) item.synopsisPt = pt;
              var brP = item.ageRatingBr === null
                ? multiBrRating(item).catch(function () { return null; })
                : Promise.resolve(null);
              return brP.then(function (found) {
                if (found !== null && item.ageRatingBr === null) {
                  item.ageRatingBr = found.rating;
                  item.ageRatingState = "ok";
                  lxBrMark(item, found.rating, found.source);
                }
                if (answered) {
                  item.enrichTries = (item.enrichTries || 0) + 1;
                  /* Completo, ou fontes responderam e capa não
                     existe em nenhuma depois de 3 tentativas:
                     pendência encerrada. Sem resposta (rede
                     morta disfarçada), fica para a próxima. */
                  if (item.posterUrl || item.customPoster || item.enrichTries >= 3) {
                    item.needsEnrich = false;
                  }
                }
                saveDb();
                return answered;
              });
            });
          });
        });
      });
    }).catch(function () { saveDb(); return false; });
  }
  function lxEnrichPending(reason) {
    if (lxEnrichRunning || lxOfflineNow()) return Promise.resolve(0);
    var pending = lxEnrichPendingItems().slice(0, 10);
    if (!pending.length) return Promise.resolve(0);
    lxEnrichRunning = true;
    lxEnrichLastAt = Date.now();
    var chain = Promise.resolve();
    var done = 0;
    pending.forEach(function (item) {
      chain = chain.then(function () {
        return lxEnrichItem(item).then(function (ok) { if (ok) done++; });
      });
    });
    return chain.then(function () {
      lxEnrichRunning = false;
      saveDb();
      try {
        if (typeof lxInvalidateAppState === "function") lxInvalidateAppState();
        else if (window.__lxInvalidate && window.__lxInvalidate.run) window.__lxInvalidate.run();
      } catch (e) { /* o próximo refetch mostra o completado */ }
      return done;
    }, function () { lxEnrichRunning = false; return done; });
  }
  /* Diagnóstico discreto, no padrão da casa: sem ele, depurar o
     banco no aparelho vira adivinhação. */
  try {
    /* Superfície do banco para o app dizer o peso certo na etapa
       do onboarding (dev61): esta camada é a da Web (~20 MB); os
       acréscimos do APK sobrescrevem para "apk" (~38 MB) no mesmo
       arquivo gerado. Sem camada nenhuma, o app sabe que é a
       versão com servidor e não promete peso nenhum. */
    if (!window.__lxDbSurface) window.__lxDbSurface = "web";
    window.__lxDb = {
      choice: lxDbChoice,
      setChoice: lxDbSetChoice,
      choiceSaveError: function () { return lxDbChoiceError; },
      lastSaveError: function () { return lxLastSaveError ? String(lxLastSaveError.message || lxLastSaveError) : null; },
      enabled: lxDbEnabled,
      load: lxDbLoad,
      files: LX_DB_FILES,
      status: function () {
        var out = {};
        Object.keys(LX_DB_FILES).forEach(function (k) {
          var st = lxDbState[k];
          out[k] = st ? (st.rows ? st.rows.length : (st.error ? "erro: " + st.error : "carregando")) : "não carregado";
        });
        return out;
      },
      lastQuery: function () { return lxDbLastQuery; },
      pendingEnrich: function () { return lxEnrichPendingItems().length; },
      enrichNow: function () { return lxEnrichPending("manual-diag"); },
      network: lxNetDiag,
      offlineNow: lxOfflineNow,
      offlineSearch: lxDbOfflineSearch
    };
  } catch (e) { /* sem diagnóstico, o banco segue igual */ }

  /* ---------- Wikidata direto: núcleo, pôster e família ----------
     A correção que faltava: quase tudo na busca passava pelo OMDb —
     os títulos do Wikidata só viravam sugestão depois de confirmados
     por ele, e a "família" da obra (os outros filmes da saga) só
     aparecia pela busca dele com o título original. A chave do OMDb
     aqui é a pública e compartilhada ("thewdb"), que vive com o
     limite diário estourado: quando ela cai, a busca em português
     desabava para "só o que está no catálogo + a obra identificada
     sem pôster" — e era esse o estado que a pessoa via, por mais que
     o identificador acertasse o título. As funções abaixo tiram o
     OMDb do caminho obrigatório: o núcleo da obra (IMDb, ano, nomes,
     artigos da Wikipédia) sai do próprio item do Wikidata; o pôster
     é a imagem de abertura do artigo da Wikipédia (em português
     primeiro, em inglês na falta), que no artigo de um filme é o
     cartaz; e a família sai da ligação "parte da série" (P179) do
     item — a trilogia inteira de uma saga vem de uma consulta só.
     Tudo fonte pública, sem chave e sem servidor. */
  function wdClaimIds(ent, prop) {
    var claims = ent && isRecord(ent["claims"]) ? ent["claims"][prop] : null;
    var out = [];
    if (!Array.isArray(claims)) return out;
    claims.forEach(function (c) {
      var snak = c && c["mainsnak"];
      var dv = snak && isRecord(snak["datavalue"]) ? snak["datavalue"]["value"] : null;
      if (isRecord(dv) && typeof dv["id"] === "string" && out.indexOf(dv["id"]) < 0) out.push(dv["id"]);
    });
    return out;
  }
  function wdCoreFromEntity(ent) {
    if (!isRecord(ent)) return null;
    function lab(lg) { var v = isRecord(ent["labels"]) ? ent["labels"][lg] : null; return isRecord(v) && typeof v["value"] === "string" ? v["value"] : null; }
    var links = isRecord(ent["sitelinks"]) ? ent["sitelinks"] : {};
    var wikiPt = isRecord(links["ptwiki"]) ? links["ptwiki"]["title"] : null;
    var wikiEn = isRecord(links["enwiki"]) ? links["enwiki"]["title"] : null;
    var ptName = lab("pt-br") || lab("pt") || (wikiPt ? stripArticleSuffix(wikiPt) : null);
    var enLabel = lab("en") || wikiEn;
    var imdbId = wdClaimStr(ent, "P345");
    return { imdbId: (imdbId && /^tt\d+$/.test(imdbId)) ? imdbId : null,
      year: wdClaimYear(ent, "P577") || wdClaimYear(ent, "P580"),
      ptName: ptName, enLabel: enLabel, wikiPt: wikiPt, wikiEn: wikiEn,
      types: wdClaimIds(ent, "P31") };
  }
  function wikidataEntitiesCore(ids) {
    var list = (ids || []).filter(Boolean).slice(0, 20);
    if (!list.length) return Promise.resolve({});
    return fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=" + encodeURIComponent("claims|labels|sitelinks") + "&languages=" + encodeURIComponent("pt-br|pt|en") + "&ids=" + list.join("|"), 9000, 3)
      .then(function (g) {
        var map = (g && isRecord(g["entities"])) ? g["entities"] : {};
        var out = {};
        list.forEach(function (id) { var c = wdCoreFromEntity(map[id]); if (c) out[id] = c; });
        return out;
      }).catch(function () { return {}; });
  }
  function wdKindOk(types, kind) {
    if (kind === "anime" || !types || !types.length) return true;
    var hasFilm = types.some(function (t) { return WD_FILM_TYPES[t]; });
    var hasSeries = types.some(function (t) { return WD_SERIES_TYPES[t]; });
    if (kind === "film") return !(hasSeries && !hasFilm);
    if (kind === "series") return !(hasFilm && !hasSeries);
    return true;
  }
  /* Pôsteres em lote pela imagem de abertura dos artigos da
     Wikipédia: um pedido só para vários títulos. Devolve
     { títuloNormalizado: url }. */
  function wikiPosters(titles, lang) {
    var list = [], seen = {};
    (titles || []).forEach(function (t) { if (t && !seen[normTitle(t)]) { seen[normTitle(t)] = true; list.push(t); } });
    list = list.slice(0, 20);
    if (!list.length) return Promise.resolve({});
    var host = (lang === "en" ? "en" : "pt") + ".wikipedia.org";
    return fetchJsonRetry("https://" + host + "/w/api.php?action=query&format=json&origin=*&prop=pageimages&piprop=thumbnail&pithumbsize=500&redirects=1&titles=" + encodeURIComponent(list.join("|")), 8000, 2)
      .then(function (d) {
        var q = isRecord(d) && isRecord(d["query"]) ? d["query"] : {};
        var pages = isRecord(q["pages"]) ? q["pages"] : {};
        var byTitle = {};
        Object.keys(pages).forEach(function (k) { var pg = pages[k]; if (isRecord(pg) && typeof pg["title"] === "string" && isRecord(pg["thumbnail"]) && typeof pg["thumbnail"]["source"] === "string") byTitle[pg["title"]] = pg["thumbnail"]["source"].split("?")[0]; });
        function resolveTitle(t) {
          var cur = t, guard = 0;
          (Array.isArray(q["normalized"]) ? q["normalized"] : []).forEach(function (n) { if (n && n["from"] === cur) cur = n["to"]; });
          var reds = Array.isArray(q["redirects"]) ? q["redirects"] : [];
          while (guard++ < 5) { var nxt = null; reds.forEach(function (r) { if (r && r["from"] === cur) nxt = r["to"]; }); if (!nxt || nxt === cur) break; cur = nxt; }
          return cur;
        }
        var out = {};
        list.forEach(function (t) { var img = byTitle[resolveTitle(t)]; if (img) out[normTitle(t)] = img; });
        return out;
      }).catch(function () { return {}; });
  }
  function wikiPosterFor(titlePt, titleEn) {
    if (!titlePt && !titleEn) return Promise.resolve(null);
    return wikiPosters(titlePt ? [titlePt] : [], "pt").then(function (m) {
      var u = titlePt ? m[normTitle(titlePt)] : null;
      if (u || !titleEn) return u || null;
      return wikiPosters([titleEn], "en").then(function (m2) { return m2[normTitle(titleEn)] || null; });
    }).catch(function () { return null; });
  }
  /* Preenche o pôster de uma lista de linhas (campos temporários
     _wp/_we = títulos dos artigos em pt/en), em lote: um pedido para
     o português, outro só para quem ficou sem. */
  function fillWikiPosters(rows) {
    if (!rows.length) return Promise.resolve(rows);
    function done(rs) { rs.forEach(function (r) { delete r._wp; delete r._we; }); return rs; }
    return wikiPosters(rows.map(function (r) { return r._wp; }), "pt").then(function (mp) {
      rows.forEach(function (r) { if (r._wp && mp[normTitle(r._wp)]) r.poster = mp[normTitle(r._wp)]; });
      var missing = rows.filter(function (r) { return !r.poster && r._we; });
      if (!missing.length) return rows;
      return wikiPosters(missing.map(function (r) { return r._we; }), "en").then(function (me) {
        missing.forEach(function (r) { if (me[normTitle(r._we)]) r.poster = me[normTitle(r._we)]; });
        return rows;
      });
    }).then(done).catch(function () { return done(rows); });
  }
  function wikidataQidByImdb(imdbId) {
    if (!imdbId) return Promise.resolve(null);
    var ck = "qid:" + imdbId;
    var c = kvGet(ck, 30 * 24 * 60 * 60 * 1000);
    if (c !== null) return Promise.resolve(c ? c : null);
    var sparql = "SELECT ?item WHERE { ?item wdt:P345 \"" + imdbId + "\" } LIMIT 1";
    return fetchJsonRetry("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 8000, 3)
      .then(function (d) {
        var b = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
        var v = b.length && isRecord(b[0]["item"]) ? b[0]["item"]["value"] : null;
        var m = v ? /Q\d+/.exec(v) : null;
        var qid = m ? m[0] : null;
        kvPut(ck, qid || "");
        return qid;
      }).catch(function () { return null; });
  }
  /* A família da obra: quem compartilha a mesma série (P179) no
     Wikidata — os outros filmes da saga, as outras séries da
     franquia — já com IMDb, ano, nome em português e pôster da
     Wikipédia. É o que faz "Senhor dos Anéis" trazer a trilogia
     inteira mesmo com o OMDb fora do ar. */
  function wikidataSeriesSiblings(qid, kind) {
    if (!qid) return Promise.resolve([]);
    function clean(r) { return { imdbId: r.imdbId, title: r.title, titleLocal: r.titleLocal, year: r.year, poster: r.poster }; }
    /* A família de uma obra praticamente não muda: fica guardada
       por 30 dias. Além de acelerar, poupa o SPARQL do Wikidata,
       que limita pedidos em rajada — era ele caindo que, numa
       sequência de buscas, fazia a família sumir de uma hora
       para outra. */
    var ck = "fam:" + qid;
    var cached = kvGet(ck, 30 * 24 * 60 * 60 * 1000);
    if (cached !== null) {
      try {
        var all = JSON.parse(cached);
        if (Array.isArray(all)) return Promise.resolve(all.filter(function (r) { return wdKindOk(r.types, kind); }).map(clean));
      } catch (e) { /* busca ao vivo */ }
    }
    var sparql = "SELECT ?part ?imdb WHERE { wd:" + qid + " wdt:P179 ?series. ?part wdt:P179 ?series. OPTIONAL { ?part wdt:P345 ?imdb. } }";
    return fetchJsonRetry("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 9000, 3)
      .then(function (d) {
        var b = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
        var ids = [];
        b.forEach(function (x) {
          var v = isRecord(x["part"]) ? x["part"]["value"] : null;
          var m = v ? /Q\d+/.exec(v) : null;
          if (m && ids.indexOf(m[0]) < 0 && m[0] !== qid) ids.push(m[0]);
        });
        ids = ids.slice(0, 10);
        if (!ids.length) { kvPut(ck, "[]"); return []; }
        return wikidataEntitiesCore(ids).then(function (map) {
          var rows = [];
          ids.forEach(function (id) {
            var core = map[id];
            if (!core || !core.imdbId) return;
            if (!core.enLabel && !core.ptName) return;
            rows.push({ imdbId: core.imdbId, title: core.enLabel || core.ptName,
              titleLocal: (core.ptName && core.enLabel && normTitle(core.ptName) !== normTitle(core.enLabel)) ? core.ptName : null,
              year: core.year, poster: null, types: core.types, _wp: core.wikiPt || core.ptName, _we: core.wikiEn || core.enLabel });
          });
          /* Se a leitura dos itens falhou (mapa vazio), nada é
             guardado: um "sem família" gravado numa hora ruim
             duraria 30 dias. */
          if (!rows.length) { if (Object.keys(map).length) kvPut(ck, "[]"); return []; }
          return fillWikiPosters(rows).then(function (rs) {
            kvPut(ck, JSON.stringify(rs));
            return rs.filter(function (r) { return wdKindOk(r.types, kind); }).map(clean);
          });
        });
      }).catch(function () { return []; });
  }
  /* Resolve o título no Wikidata, no idioma de quem busca: é o caminho
     que encontra o filme pelo nome em português ("Clube da Luta"), que o
     OMDb — índice em inglês — não conhece. As linhas agora nascem do
     próprio item do Wikidata (rótulo, ano, IMDb): antes elas passavam
     pelo OMDb para existir, e com a chave compartilhada no limite a
     fonte inteira devolvia vazio. O pôster vem depois, pela rota de
     pôsteres das sugestões (Wikipédia), sem depender do OMDb. */
  function wikidataSearchRows(titleQ, kind, lang) {
    var lg = lang === "en" ? "en" : "pt";
    return fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&type=item&limit=8&language=" + lg + "&uselang=" + lg + "&search=" + encodeURIComponent(titleQ), 9000, 3)
      .then(function (d) {
        var ents = (d && Array.isArray(d["search"])) ? d["search"] : [];
        var ids = [];
        ents.forEach(function (e) { if (e && e["id"] && ids.length < 8) ids.push(e["id"]); });
        if (!ids.length) return [];
        return wikidataEntitiesCore(ids).then(function (map) {
          var rows = [];
          ids.forEach(function (id) {
            var core = map[id];
            if (!core || !core.imdbId) return;
            if (!wdKindOk(core.types, kind)) return;
            if (!core.enLabel && !core.ptName) return;
            rows.push({ imdbId: core.imdbId, title: core.enLabel || core.ptName,
              titleLocal: (core.ptName && core.enLabel && normTitle(core.ptName) !== normTitle(core.enLabel)) ? core.ptName : null,
              year: core.year, poster: null, _wp: core.wikiPt || core.ptName, _we: core.wikiEn || core.enLabel });
          });
          return fillWikiPosters(rows).then(function (rs) { return rs.slice(0, 4); });
        });
      })
      .catch(function () { return []; });
  }
  /* ---------- identificador de títulos em português ----------
     O problema: as fontes que confirmam um título (OMDb, TVMaze) só
     indexam o nome em inglês. Quem digita "Clube da Luta" dependia de
     uma cadeia frágil — Wikidata acha o item, o IMDb vem daí, e a
     confirmação final era o OMDb pela chave pública compartilhada,
     que vive estourando o limite; quando ela falhava, a obra sumia e
     a busca em português voltava vazia ou diferente a cada vez.
     Este identificador inverte a ordem: ANTES da busca principal, o
     título digitado é resolvido para a obra (IMDb, título original,
     ano) por similaridade com os títulos em português que a
     Wikipédia e o Wikidata conhecem — rótulo, apelidos e o título do
     artigo em português, que é o nome brasileiro da obra. Com a obra
     identificada, a busca roda também com o título original, que é
     o que as fontes em inglês entendem. E cada identificação
     confirmada é aprendida num dicionário local: da próxima vez, o
     mesmo título em português é reconhecido na hora, sem rede.
     Tudo no navegador, sem servidor e sem chave — a chave do TMDB,
     quando sincronizada, só melhora pôster e detalhes. */
  function simCore(x, y) {
    if (!x || !y) return 0;
    if (x === y) return 1;
    if (x.indexOf(y) >= 0 || y.indexOf(x) >= 0) return 0.93;
    var xs = x.split(" "), ys = y.split(" ");
    var seen = {}, inter = 0;
    xs.forEach(function (w) { seen[w] = true; });
    ys.forEach(function (w) { if (seen[w]) inter++; });
    var jac = inter / (xs.length + ys.length - inter);
    var ed = 0;
    if (Math.abs(x.length - y.length) <= 3) { var d = editDist(x, y); if (d < 90) ed = 1 - d / Math.max(x.length, y.length); }
    var score = Math.max(jac, ed);
    if (jac >= 0.5 && ed >= 0.6) score = Math.max(score, 0.8);
    return score;
  }
  /* Similaridade com interpretação aberta: além do casamento direto,
     compara sem o artigo inicial (teto 0,99 — o título escrito por
     inteiro continua ganhando) e contra cada PARTE do título, nome
     principal e subtítulo (teto 0,97). É o que faz "senhor dos aneis"
     e "as duas torres" apontarem para a mesma obra com força quase
     total, sem precisar da forma canônica. */
  function titleSimilarity(a, b) {
    var x = normTitle(a), y = normTitle(b);
    if (!x || !y) return 0;
    var best = simCore(x, y);
    if (best >= 1) return 1;
    var xc = stripLeadArticle(x), yc = stripLeadArticle(y);
    if (xc !== x || yc !== y) best = Math.max(best, Math.min(0.99, simCore(xc, yc)));
    var pa = titlePartsRaw(a).map(normTitle), pb = titlePartsRaw(b).map(normTitle);
    pb.forEach(function (pn) { if (pn && pn !== y) best = Math.max(best, Math.min(0.97, Math.max(simCore(x, pn), simCore(xc, stripLeadArticle(pn))))); });
    pa.forEach(function (pn) { if (pn && pn !== x) best = Math.max(best, Math.min(0.97, Math.max(simCore(pn, y), simCore(stripLeadArticle(pn), yc)))); });
    if (pa.length > 1 && pb.length > 1) pa.forEach(function (p1) { pb.forEach(function (p2) { if (p1 && p2) best = Math.max(best, Math.min(0.97, simCore(p1, p2))); }); });
    return best;
  }
  /* "ptdict:v3": a v1 podia ter aprendido identificações erradas —
     "o retorno do rei" casava por distância de edição com "O Retorno
     de Jedi" e o dicionário guardava o endereço errado por 180 dias.
     A v2 recomeça limpa e só aprende identificação quase exata (a
     regra está no finishIds). A v3 recomeça de novo: qualquer
     endereço aprendido nas versões anteriores é abandonado, para
     nenhuma busca ficar presa ao comportamento antigo — e os
     registros novos guardam também o item do Wikidata (qid), que é
     a porta da família da obra e do pôster sem OMDb. */
  var PTDICT_KEY = "ptdict:v3";
  function ptDict() {
    var raw = kvGet(PTDICT_KEY, 180 * 24 * 60 * 60 * 1000);
    if (raw) { try { var o = JSON.parse(raw); if (isRecord(o)) return o; } catch (e) { /* relê do zero */ } }
    return {};
  }
  function ptDictLearn(qn, rec) {
    if (!qn || !rec || !rec.imdbId) return;
    var d = ptDict();
    if (d[qn] && d[qn].imdbId === rec.imdbId) return;
    d[qn] = { imdbId: rec.imdbId, titleOrig: rec.titleOrig || null, titlePt: rec.titlePt || null, year: rec.year || null, kind: rec.kind || null, qid: rec.qid || null, at: Date.now() };
    /* Aprende também a forma sem artigo: da próxima vez, escrever o
       título sem o "O"/"A" inicial reconhece a obra sem rede. */
    var qc = stripLeadArticle(qn);
    if (qc && qc !== qn && !d[qc]) d[qc] = d[qn];
    var keys = Object.keys(d);
    if (keys.length > 400) {
      keys.sort(function (a, b) { return (d[a].at || 0) - (d[b].at || 0); });
      keys.slice(0, keys.length - 400).forEach(function (k) { delete d[k]; });
    }
    kvPut(PTDICT_KEY, JSON.stringify(d));
  }
  function wdClaimStr(ent, prop) {
    var claims = ent && isRecord(ent["claims"]) ? ent["claims"][prop] : null;
    if (!Array.isArray(claims)) return null;
    for (var i = 0; i < claims.length; i++) {
      var snak = claims[i] && claims[i]["mainsnak"];
      var dv = snak && isRecord(snak["datavalue"]) ? snak["datavalue"]["value"] : null;
      if (typeof dv === "string" && dv) return dv;
      if (isRecord(dv) && typeof dv["id"] === "string") return dv["id"];
    }
    return null;
  }
  function wdClaimYear(ent, prop) {
    var claims = ent && isRecord(ent["claims"]) ? ent["claims"][prop] : null;
    if (!Array.isArray(claims) || !claims.length) return null;
    var snak = claims[0] && claims[0]["mainsnak"];
    var dv = snak && isRecord(snak["datavalue"]) ? snak["datavalue"]["value"] : null;
    var t = isRecord(dv) ? String(dv["time"] || "") : "";
    var m = t.match(/(\d{4})/);
    return m ? Number(m[1]) : null;
  }
  var WD_FILM_TYPES = { Q11424: true, Q24862: true, Q202866: true, Q506240: true };
  var WD_SERIES_TYPES = { Q5398426: true, Q63952888: true, Q113671041: true };
  function stripArticleSuffix(t) { return String(t || "").replace(/\s*\([^)]*\)\s*$/, "").trim(); }
  /* Resolve o título digitado para a obra. Devolve
     { imdbId, titleOrig, titlePt, year, sim } ou null. */
  function identifyPtTitle(titleQ, kind, lang, yearHint) {
    var qn = normTitle(titleQ);
    if (!qn) return Promise.resolve(null);
    /* O dicionário é consultado também sem o artigo: quem aprendeu
       "o senhor dos aneis" reconhece "senhor dos aneis" na hora. */
    var dict = ptDict();
    var hit = dict[qn] || dict[stripLeadArticle(qn)];
    if (hit && hit.imdbId && (!hit.kind || hit.kind === kind)) return Promise.resolve({ imdbId: hit.imdbId, titleOrig: hit.titleOrig, titlePt: hit.titlePt || titleQ, year: hit.year, sim: 1, qid: hit.qid || null });
    var cat = null;
    loadDb().items.forEach(function (it) {
      if (cat || it.kind !== kind || !it.imdbId) return;
      [it.title, it.originalTitle, it.titleEn].forEach(function (n) {
        if (!cat && n && titleSimilarity(titleQ, n) >= 0.99) cat = { imdbId: it.imdbId, titleOrig: it.originalTitle || it.title, titlePt: it.title, year: it.year, sim: 1, kind: kind };
      });
    });
    if (cat) { ptDictLearn(qn, cat); return Promise.resolve(cat); }
    if (lang !== "pt") return Promise.resolve(null);
    /* O Wikidata separa pt (Portugal) de pt-br (Brasil): o título
       brasileiro costuma ser apelido pt-br — "Clube da Luta" é
       apelido pt-br de um item cujo rótulo pt é "Clube de Combate".
       Procurar só em pt era procurar no idioma errado. */
    /* As fontes são perguntadas com TODAS as variantes da digitação:
       sem artigo, com artigo nos dois gêneros e sem acento. Quem
       escreveu "senhor dos aneis" ou "o mascara" não depende de a
       fonte adivinhar a forma canônica sozinha. */
    var variants = queryVariants(titleQ);
    var searchJobs = [];
    variants.forEach(function (v) {
      ["pt-br", "pt"].forEach(function (lg) {
        searchJobs.push(fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&type=item&limit=6&language=" + lg + "&uselang=" + lg + "&search=" + encodeURIComponent(v), 8000, 3).catch(function () { return null; }));
      });
    });
    var searchP = Promise.all(searchJobs).then(function (rs) {
      var out = [];
      rs.forEach(function (sd) { if (sd && Array.isArray(sd["search"])) sd["search"].forEach(function (e) { if (e && e["id"] && out.indexOf(e["id"]) < 0 && out.length < 10) out.push(e["id"]); }); });
      return out;
    });
    var wikiJobs = variants.map(function (v) {
      return fetchJsonRetry("https://pt.wikipedia.org/w/api.php?action=opensearch&format=json&origin=*&limit=6&search=" + encodeURIComponent(v), 8000, 3).catch(function () { return null; });
    });
    /* A busca de texto completo entra junto: é ela que transforma a
       busca só pelo subtítulo ("as duas torres") no artigo do título
       inteiro, que é o candidato que este identificador sabe resolver.
       E ela entra NA FRENTE da fila de artigos: os títulos dela são
       ordenados por relevância e o primeiro costuma ser o artigo do
       próprio filme — para "o retorno do rei", "The Lord of the
       Rings: The Return of the King". Quando os títulos do opensearch
       iam primeiro, os 8 lugares da fila acabavam antes dele
       ("O Retorno do Filho Pródigo", "O Retorno do Herói", "O Retorno
       do Idiota"...) e o artigo certo nem era examinado — a obra
       ficava invisível para o identificador. */
    var wikiFtP = wikiSearchTitles(titleQ, lang).catch(function () { return []; });
    var wikiP = Promise.all([Promise.all(wikiJobs), wikiFtP]).then(function (res2) {
      var arts = [], seenA = {};
      function pushArts(list, cap) {
        (list || []).slice(0, cap).forEach(function (t) { var k = normTitle(t); if (t && !seenA[k]) { seenA[k] = true; arts.push(t); } });
      }
      pushArts(res2[1], 5);
      res2[0].forEach(function (d) { if (Array.isArray(d) && Array.isArray(d[1])) pushArts(d[1], 99); });
      return ["", arts.slice(0, 8)];
    });
    return Promise.all([searchP, wikiP]).then(function (res) {
      var ids = res[0].slice(), artTitle = {};
      var arts = (Array.isArray(res[1]) && Array.isArray(res[1][1])) ? res[1][1] : [];
      if (!arts.length) return finishIds(ids, artTitle);
      return fetchJsonRetry("https://pt.wikipedia.org/w/api.php?action=query&format=json&origin=*&prop=pageprops&ppprop=wikibase_item&redirects=1&titles=" + encodeURIComponent(arts.slice(0, 8).join("|")), 8000, 3)
        .then(function (pd) {
          var q = isRecord(pd) && isRecord(pd["query"]) ? pd["query"] : {};
          var pages = isRecord(q["pages"]) ? q["pages"] : {};
          var byTitle = {};
          Object.keys(pages).forEach(function (k) { var pg = pages[k]; if (isRecord(pg) && typeof pg["title"] === "string") byTitle[pg["title"]] = pg; });
          /* O título que vale é o do artigo COMO A WIKIPÉDIA O SUGERIU
             (o nome brasileiro, muitas vezes um redirecionamento) —
             não o título final da página, que com frequência é o nome
             em inglês ("Clube da Luta (filme)" leva à página "Fight
             Club"). Segue a cadeia normalized/redirects para ligar um
             ao outro. */
          function resolveTitle(t) {
            var cur = t, guard = 0;
            (Array.isArray(q["normalized"]) ? q["normalized"] : []).forEach(function (n) { if (n && n["from"] === cur) cur = n["to"]; });
            var reds = Array.isArray(q["redirects"]) ? q["redirects"] : [];
            while (guard++ < 5) { var nxt = null; reds.forEach(function (r) { if (r && r["from"] === cur) nxt = r["to"]; }); if (!nxt || nxt === cur) break; cur = nxt; }
            return cur;
          }
          var artIds = [];
          arts.slice(0, 8).forEach(function (t) {
            var pg = byTitle[resolveTitle(t)];
            var item = isRecord(pg) && isRecord(pg["pageprops"]) ? pg["pageprops"]["wikibase_item"] : null;
            if (item) { (artTitle[item] = artTitle[item] || []).push(t); if (artIds.indexOf(item) < 0) artIds.push(item); }
          });
          /* Quem veio do artigo da Wikipédia entra na frente: é o
             candidato que a busca em português realmente apontou. */
          var ordered = artIds.slice();
          ids.forEach(function (x) { if (ordered.indexOf(x) < 0) ordered.push(x); });
          return finishIds(ordered.slice(0, 10), artTitle);
        }).catch(function () { return finishIds(ids, artTitle); });
    });
    function finishIds(ids, artTitle) {
      if (!ids.length) return Promise.resolve(null);
      return fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=" + encodeURIComponent("claims|labels|aliases|sitelinks") + "&languages=" + encodeURIComponent("pt-br|pt|en") + "&ids=" + ids.join("|"), 9000, 3)
        .then(function (g) {
          var map = (g && isRecord(g["entities"])) ? g["entities"] : {};
          var best = null;
          function wdName(rec, lg) { var v = isRecord(rec) ? rec[lg] : null; return isRecord(v) && typeof v["value"] === "string" ? v["value"] : null; }
          ids.forEach(function (id) {
            var ent = map[id];
            if (!ent) return;
            var imdbId = wdClaimStr(ent, "P345");
            if (!imdbId || !/^tt\d+$/.test(imdbId)) return;
            var p31 = wdClaimStr(ent, "P31");
            if (p31 && WD_FILM_TYPES[p31] && kind === "series") return;
            if (p31 && WD_SERIES_TYPES[p31] && kind === "film") return;
            var ptNames = [];
            ["pt-br", "pt"].forEach(function (lg) {
              var lab = wdName(ent["labels"], lg);
              if (lab) ptNames.push(lab);
              var als = isRecord(ent["aliases"]) && Array.isArray(ent["aliases"][lg]) ? ent["aliases"][lg] : [];
              als.forEach(function (a) { if (a && a["value"]) ptNames.push(a["value"]); });
            });
            (artTitle[id] || []).forEach(function (t) { ptNames.push(stripArticleSuffix(t)); });
            /* Nem todo item tem rótulo em inglês; o título do artigo
               da Wikipédia em inglês (sitelink) é o nome original
               canônico e cobre esse buraco. */
            var links = isRecord(ent["sitelinks"]) ? ent["sitelinks"] : {};
            var enWiki = isRecord(links["enwiki"]) ? links["enwiki"]["title"] : null;
            var ptWiki = isRecord(links["ptwiki"]) ? links["ptwiki"]["title"] : null;
            var enLabel = wdName(ent["labels"], "en") || enWiki;
            var simPt = 0, bestPt = null;
            ptNames.forEach(function (n) { var s = titleSimilarity(titleQ, n); if (s > simPt) { simPt = s; bestPt = n; } });
            var sim = Math.max(simPt, enLabel ? titleSimilarity(titleQ, enLabel) : 0);
            if (!bestPt && !enLabel) return;
            /* Filmes guardam a data em P577; séries, na estreia
               (P580) — sem olhar os dois, a série identificada
               voltava sem ano. */
            var year = wdClaimYear(ent, "P577") || wdClaimYear(ent, "P580");
            if (yearHint !== null && year !== null && Math.abs(year - yearHint) > 1 && sim < 0.99) return;
            /* Desempate pela aba: com nomes parecidos nos dois lados,
               a aba de séries/anime prefere a obra seriada e a de
               filmes prefere o filme ("Cavaleiros do Zodíaco" na aba
               de anime é a série de 1986, não o filme de 2023). */
            var kindBonus = 0;
            if (p31) {
              if (kind === "film" && WD_FILM_TYPES[p31]) kindBonus = 0.1;
              if (kind !== "film" && WD_SERIES_TYPES[p31]) kindBonus = 0.1;
            }
            var rank = sim + kindBonus;
            if (!best || rank > best.rank) best = { imdbId: imdbId, titleOrig: enLabel || bestPt, titlePt: bestPt || enLabel, year: year, sim: sim, rank: rank, kind: kind, qid: id, wikiPt: ptWiki, wikiEn: enWiki };
          });
          if (!best || best.sim < 0.62) return null;
          /* Só vira endereço decorado a identificação quase exata:
             título inteiro, título sem o artigo ou uma parte exata
             dele (0,97+). Um casamento por distância de edição —
             "o retorno do rei" a 2 passos de "o retorno de jedi" —
             serve para MOSTRAR a sugestão naquela busca, mas não
             para o dicionário afirmar que é a mesma obra: foi assim
             que a v1 aprendeu o filme errado. A forma canônica
             (titlePt) é sempre aprendida, porque ela é o nome da
             própria obra encontrada, não um palpite. */
          if (best.sim >= 0.95) ptDictLearn(qn, best);
          if (best.titlePt) ptDictLearn(normTitle(best.titlePt), best);
          return best;
        }).catch(function () { return null; });
    }
  }
  /* A obra identificada vira sugestão mesmo quando o OMDb não
     responde (limite da chave compartilhada): título e ano vêm do
     Wikidata, e o pôster — que antes só chegava pelo OMDb — agora é
     a imagem do artigo da Wikipédia da obra, em português primeiro. */
  function identifiedSuggestion(rec, kind) {
    function fromOmdb(d) {
      if (!d) return null;
      if (kind === "film" && d.type !== "movie") return null;
      if (kind === "series" && d.type !== "series") return null;
      return { imdbId: rec.imdbId, title: d.title, titleLocal: (rec.titlePt && normTitle(rec.titlePt) !== normTitle(d.title)) ? rec.titlePt : null, year: d.year, poster: d.poster };
    }
    return omdbById(rec.imdbId).then(fromOmdb).then(function (row) {
      if (!row) {
        row = { imdbId: rec.imdbId, title: rec.titleOrig || rec.titlePt,
          titleLocal: (rec.titlePt && rec.titleOrig && normTitle(rec.titlePt) !== normTitle(rec.titleOrig)) ? rec.titlePt : null,
          year: rec.year, poster: null };
      }
      if (row.poster) return row;
      return wikiPosterFor(rec.wikiPt || rec.titlePt, rec.wikiEn || rec.titleOrig).then(function (p) {
        if (p) row.poster = p;
        return row;
      });
    });
  }

  /* A busca consulta SEMPRE as mesmas fontes, em paralelo, e junta tudo
     com prioridade fixa. Antes era em camadas condicionais: se a fonte
     principal falhava (limite do OMDb, rede), entravam só as reservas —
     e a mesma busca voltava diferente a cada hora. Agora uma fonte que
     falha não muda o formato do resultado; ela só deixa de contribuir
     naquela vez, e as tentativas de novo (fetchJsonRetry) fazem até
     isso ser raro. */
  function collectSuggestions(query, kind, lang, phase) {
    var rawQ = String(query || "").trim();
    var yearHint = null, titleQ = rawQ;
    var ym = rawQ.match(/^(.*?)[,\s]+(19\d{2}|20\d{2})$/);
    if (ym && ym[1].trim().length >= 2) { titleQ = ym[1].trim(); yearHint = Number(ym[2]); }
    var qn = normTitle(titleQ);
    /* "search7": a chave muda de versão a cada correção grande da
       busca — e agora carrega o estado do banco local, para ligar ou
       desligar o banco não servir por 10 minutos o resultado da
       outra configuração. As entradas antigas são abandonadas de
       uma vez, sem esperar a validade. */
    var dbOn = lxDbEnabled();
    var offlineDb = dbOn && lxOfflineNow();
    var cacheKey = "search7:" + (dbOn ? "db1:" : "db0:") + kind + ":" + lang + ":" + rawQ.toLowerCase();
    /* Offline com banco: nem lê nem grava o cache da busca online —
       ele guarda sugestões com id de rede, que offline não adicionam,
       e congelaria a resposta pobre/p rica de outro momento. */
    var cached = offlineDb ? null : kvGet(cacheKey, 10 * 60 * 1000);
    if (cached !== null) { try { var p = JSON.parse(cached); if (Array.isArray(p) && p.length) return Promise.resolve(p); } catch (e) { /* live */ } }
    var entries = [];
    function addOmdb(rows, prio, via) {
      rows.forEach(function (r) {
        entries.push({ prio: prio, sug: { sourceKey: "imdb:" + r.imdbId, kind: kind, title: r.title, titleLocal: null, year: r.year, posterUrl: r.poster, imdbId: r.imdbId, tvmazeId: null, via: via } });
      });
    }
    function addMaze(rows, prio, via) {
      rows.forEach(function (r) {
        entries.push({ prio: prio, sug: { sourceKey: "maze:" + r.id, kind: kind, title: r.name, titleLocal: null, year: r.year, posterUrl: r.imageMedium || r.image, imdbId: r.imdbId, tvmazeId: r.id, via: via } });
      });
    }
    function addJikan(rows, prio, via) {
      rows.forEach(function (r) {
        entries.push({ prio: prio, sug: { sourceKey: "jikan:" + normTitle(r.title), kind: kind, title: r.title, titleLocal: null, year: r.year, posterUrl: r.poster, imdbId: null, tvmazeId: null, via: via } });
      });
    }
    function addWiki(rows, prio, noWd) {
      /* O primeiro acerto do Wikidata é a obra canônica daquele título
         no idioma de quem busca: ele desempata a favor do título certo
         quando várias obras têm o mesmo nome. */
      rows.forEach(function (r, i) {
        entries.push({ prio: prio, wd: (!noWd && i === 0) ? 1 : 0, sug: { sourceKey: "imdb:" + r.imdbId, kind: kind, title: r.title, titleLocal: r.titleLocal || null, year: r.year, posterUrl: r.poster, imdbId: r.imdbId, tvmazeId: null, via: rawQ } });
      });
    }
    function addTmdb(rows, prio) {
      rows.forEach(function (r) {
        entries.push({ prio: prio, sug: { sourceKey: "imdb:" + r.imdbId, kind: kind, title: r.title, titleLocal: r.titleLocal, year: r.year, posterUrl: r.poster, imdbId: r.imdbId, tvmazeId: null, via: "TMDB" } });
      });
    }
    function addIdentified(row) {
      /* A obra que o identificador reconheceu pelo título em
         português é a resposta canônica da busca: entra no topo,
         com o nome brasileiro como título local. */
      entries.push({ prio: 0, wd: 1, sug: { sourceKey: "imdb:" + row.imdbId, kind: kind, title: row.title, titleLocal: row.titleLocal, year: row.year, posterUrl: row.poster, imdbId: row.imdbId, tvmazeId: null, via: rawQ } });
    }
    /* A família da obra identificada — os outros títulos da mesma
       saga — entra pela ligação de série do Wikidata, sem passar
       pelo OMDb: é ela que garante a trilogia inteira na lista
       mesmo quando a chave compartilhada do OMDb está no limite,
       que era justamente quando a busca "não mudava nada". */
    function familyJob(rec, prio) {
      var qp = rec.qid ? Promise.resolve(rec.qid) : wikidataQidByImdb(rec.imdbId);
      return qp.then(function (qid) {
        if (!qid) return null;
        return wikidataSeriesSiblings(qid, kind).then(function (rows) {
          rows.forEach(function (r) {
            if (r.imdbId === rec.imdbId) return;
            entries.push({ prio: prio, sug: { sourceKey: "imdb:" + r.imdbId, kind: kind, title: r.title, titleLocal: r.titleLocal, year: r.year, posterUrl: r.poster, imdbId: r.imdbId, tvmazeId: null, via: rawQ } });
          });
        });
      }).catch(function () { return null; });
    }
    var jobs = [];
    var local = localIndexSuggestions(titleQ, kind);
    local.forEach(function (s) { entries.push({ prio: 0, sug: s }); });
    /* Banco local (se ativado): mais uma fonte, com prioridade alta
       mas não absoluta, fundida pelo mesmo merge de sempre. Na fase
       rápida ele é a resposta (catálogo + banco, sem rajada ao
       vivo) — é aí que a velocidade aparece; na fase completa ele
       soma com TODAS as fontes ao vivo, que rodam inteiras do mesmo
       jeito, com o banco ligado ou desligado. Se o pacote ainda
       está carregando, a fase rápida espera no máximo 1,5 s e
       devolve o catálogo: o refine traz o banco logo em seguida. */
    var dbJob = null;
    if (dbOn) {
      /* Offline, o banco é a busca normal: tolerância a erro de
         digitação já na fase rápida (não há refine ao vivo depois). */
      dbJob = lxDbSuggestions(titleQ, kind, lang, yearHint, offlineDb || phase !== "fast", phase === "fast" ? 1200 : 3000)
        .then(function (res) {
          res.suggestions.forEach(function (s) { entries.push({ prio: 1, sug: s }); });
          return res;
        }).catch(function () { return { suggestions: [], seed: null }; });
    }
    if (phase === "fast" || offlineDb) {
      /* Offline + banco: catálogo + banco e mais nada — nenhuma
         fonte ao vivo é chamada, nas duas fases. Sem banco ou
         online, o caminho é exatamente o de antes. */
      var fastP = dbJob ? (offlineDb ? dbJob : Promise.race([dbJob, delayMs(1500)])) : Promise.resolve(null);
      return fastP.then(function () { return finishSearch(); });
    }
    if (dbJob) {
      jobs.push(dbJob.then(function (res) {
        /* Acerto limpo do banco pelo nome em português: as fontes
           que só indexam inglês são consultadas também pelo nome
           original — o mesmo gesto do identificador, sem depender
           dele. A fusão junta as duplicadas. */
        if (!res || !res.seed) return null;
        var seed = res.seed, subs = [];
        if (kind === "film") {
          subs.push(omdbSearch(seed, "movie").then(function (rows) { addOmdb(rows, 1, seed); }));
          subs.push(tmdbSearchTitles(seed, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
        } else if (kind === "series") {
          subs.push(tvmazeSearch(seed).then(function (rows) { addMaze(rows, 1, seed); }));
          subs.push(tmdbSearchTitles(seed, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
        } else {
          subs.push(tvmazeSearch(seed).then(function (rows) { addMaze(rows, 1, seed); }));
          subs.push(jikanSearch(seed).then(function (rows) { addJikan(rows, 2, seed); }));
          subs.push(tmdbSearchTitles(seed, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 2); }));
        }
        return Promise.all(subs);
      }).catch(function () { return null; }));
    }
    /* Identificação primeiro: resolvido o título em português para a
       obra, a sugestão dela entra direto — e as fontes que só indexam
       inglês (OMDb, TVMaze, Jikan) são consultadas de novo com o
       título ORIGINAL identificado, que é o que elas entendem. É a
       diferença entre "procurar Clube da Luta num índice em inglês" e
       "saber que é Fight Club e procurar Fight Club". */
    var identifyP = identifyPtTitle(titleQ, kind, lang, yearHint);
    jobs.push(identifyP.then(function (rec) {
      if (!rec) return null;
      var subs = [identifiedSuggestion(rec, kind).then(function (row) { if (row) addIdentified(row); }), familyJob(rec, 1)];
      var orig = rec.titleOrig;
      /* A nova rodada com o título original — que enche a lista com
         a família da obra — só acontece com identificação quase
         exata (dicionário e catálogo têm sim = 1). Uma identificação
         por distância de edição pode ser o filme errado ("o retorno
         do rei" → "Return of the Jedi"), e a rodada transformava o
         palpite numa enxurrada da franquia errada, empurrando a obra
         certa para fora da lista. A sugestão identificada, sozinha,
         continua entrando: quando o palpite está certo, ela basta. */
      if (orig && rec.sim >= 0.95 && normTitle(orig) !== normTitle(titleQ)) {
        if (kind === "film") {
          subs.push(omdbSearch(orig, "movie").then(function (rows) { addOmdb(rows, 1, orig); }));
          subs.push(tmdbSearchTitles(orig, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
        } else if (kind === "series") {
          subs.push(tvmazeSearch(orig).then(function (rows) { addMaze(rows, 1, orig); }));
          subs.push(tmdbSearchTitles(orig, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
          subs.push(omdbSearch(orig, "series").then(function (rows) { addOmdb(rows, 2, orig); }));
        } else {
          subs.push(tvmazeSearch(orig).then(function (rows) { addMaze(rows, 1, orig); }));
          subs.push(jikanSearch(orig).then(function (rows) { addJikan(rows, 2, orig); }));
          subs.push(tmdbSearchTitles(orig, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 2); }));
        }
      }
      return Promise.all(subs);
    }).catch(function () { /* sem identificação, a busca segue */ }));
    if (kind === "film") {
      jobs.push(tmdbSearchTitles(titleQ, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
      jobs.push(omdbSearch(titleQ, "movie").then(function (rows) { addOmdb(rows, 1, rawQ); }));
      jobs.push(wikidataSearchRows(titleQ, kind, lang).then(function (rows) { addWiki(rows, 2); }));
      jobs.push(tvmazeSearch(titleQ).then(function (rows) { addMaze(rows, 3, rawQ); }));
    } else if (kind === "series") {
      jobs.push(tmdbSearchTitles(titleQ, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 1); }));
      jobs.push(tvmazeSearch(titleQ).then(function (rows) { addMaze(rows, 1, rawQ); }));
      jobs.push(omdbSearch(titleQ, "series").then(function (rows) { addOmdb(rows, 2, rawQ); }));
      jobs.push(wikidataSearchRows(titleQ, kind, lang).then(function (rows) { addWiki(rows, 3); }));
    } else {
      jobs.push(tvmazeSearch(titleQ).then(function (rows) { addMaze(rows.filter(function (s) { return s.type === "Animation" || (s.genres || []).indexOf("Anime") >= 0; }), 1, rawQ); }));
      jobs.push(tmdbSearchTitles(titleQ, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 2); }));
      jobs.push(jikanSearch(titleQ).then(function (rows) { addJikan(rows, 2, rawQ); }));
      jobs.push(omdbSearch(titleQ, "series").then(function (rows) { addOmdb(rows, 3, rawQ); }));
      jobs.push(wikidataSearchRows(titleQ, kind, lang).then(function (rows) { addWiki(rows, 4); }));
    }
    /* Candidatos com a grafia corrigida entram como última fonte,
       sempre — não só quando o resto falha. Eles vêm de três leituras
       da Wikipédia: os títulos parecidos (opensearch), o "você quis
       dizer" da busca de texto completo, que corrige erro de digitação
       de verdade, e os títulos que o texto completo encontra — é esta
       última que transforma a busca só pelo subtítulo ("as duas
       torres") no título inteiro da obra. Cada candidato passa pelas MESMAS fontes da busca
       principal — inclusive o TMDB, que é quem entende o título em
       português. Antes o candidato (muitas vezes o nome em português,
       ou o nome certo por trás de um errinho) só ia para OMDb/TVMaze,
       que só indexam inglês, e para o Wikidata: a Wikipédia achava o
       nome certo e a busca seguinte não encontrava nada com ele. */
    function cleanCand(c) {
      return String(c || "").replace(/\s*\((?:\d{4}\s+)?(?:filme|film|série|serie|tv series|telenovela|anime)[^)]*\)\s*$/i, "").trim();
    }
    function candidateJobs(cand) {
      var subs = [];
      if (kind === "film") {
        subs.push(tmdbSearchTitles(cand, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 5); }));
        subs.push(omdbSearch(cand, "movie").then(function (rows) { addOmdb(rows, 5, cand); }));
      } else if (kind === "series") {
        subs.push(tmdbSearchTitles(cand, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 5); }));
        subs.push(tvmazeSearch(cand).then(function (rows) { addMaze(rows, 5, cand); }));
        subs.push(omdbSearch(cand, "series").then(function (rows) { addOmdb(rows, 5, cand); }));
      } else {
        subs.push(tvmazeSearch(cand).then(function (rows) { addMaze(rows, 5, cand); }));
        subs.push(tmdbSearchTitles(cand, kind, lang, yearHint).then(function (rows) { addTmdb(rows, 5); }));
        subs.push(jikanSearch(cand).then(function (rows) { addJikan(rows, 5, cand); }));
      }
      subs.push(wikidataSearchRows(cand, kind, lang).then(function (rows) { addWiki(rows, 5, true); }));
      return subs;
    }
    jobs.push(Promise.all([wikiFuzzyTitles(titleQ, lang), wikiDidYouMean(titleQ, lang), wikiSearchTitles(titleQ, lang)]).then(function (got) {
      var seenC = {}, cands = [];
      /* A ordem dos candidatos decide quem é perguntado às fontes —
         só os primeiros da fila entram. Quem manda é a grafia
         corrigida ("você quis dizer") e, logo depois, os títulos da
         busca de texto completo: é ela que traz o título inteiro da
         obra quando a busca é só pelo subtítulo ("o retorno do rei"
         → "The Lord of the Rings: The Return of the King", que o
         OMDb reconhece na hora). Os parecidos do opensearch vinham
         primeiro e tomavam a fila inteira com vizinhos errados
         ("O Retorno do Filho Pródigo", "O Retorno do Jedi"...),
         e o título certo nunca era perguntado a fonte nenhuma. */
      got[1].concat(got[2]).concat(got[0]).forEach(function (c) {
        var cc = cleanCand(c);
        var nc = normTitle(cc);
        if (!cc || nc === normTitle(titleQ) || seenC[nc]) return;
        seenC[nc] = true; cands.push(cc);
      });
      var subs = [];
      cands.slice(0, 5).forEach(function (cand) { subs = subs.concat(candidateJobs(cand)); });
      /* A grafia corrigida também passa pelo identificador: quem
         digitou "clubi da luta" é corrigido para "Clube da Luta" —
         e é ESSE título que o identificador resolve para a obra,
         mesmo com o OMDb fora do ar. */
      if (lang === "pt" && cands.length) {
        subs.push(identifyPtTitle(cands[0], kind, lang, yearHint).then(function (rec) {
          if (!rec) return null;
          /* A obra do candidato só entra se ela também conversa com
             o que a pessoa digitou: a identificação do candidato é
             coerente com o próprio candidato, então, quando a fonte
             devolve um vizinho errado como primeiro candidato ("as
             duas torres" → "Duas Mulheres"), sem esta conferência um
             filme que ninguém procurou era coroado no topo da lista. */
          var qSim = Math.max(titleSimilarity(titleQ, rec.titlePt || ""), titleSimilarity(titleQ, rec.titleOrig || ""));
          if (qSim < 0.62) return null;
          var inner = [identifiedSuggestion(rec, kind).then(function (row) { if (row) addIdentified(row); }), familyJob(rec, 2)];
          var orig2 = rec.titleOrig;
          if (orig2 && rec.sim >= 0.95 && normTitle(orig2) !== normTitle(titleQ) && normTitle(orig2) !== normTitle(cands[0])) {
            if (kind === "film") inner.push(omdbSearch(orig2, "movie").then(function (rows) { addOmdb(rows, 5, orig2); }));
            else inner.push(tvmazeSearch(orig2).then(function (rows) { addMaze(rows, 5, orig2); }));
          }
          return Promise.all(inner);
        }).catch(function () { return null; }));
      }
      return Promise.all(subs);
    }).catch(function () { /* sem Wikipédia, o resto fica */ }));
    return Promise.all(jobs).then(function () { return finishSearch(); });
    /* Fechamento único da busca — fase rápida e fase completa
       passam pelo MESMO merge/dedupe/ranking/cache. É o que impede
       a fase rápida de virar uma segunda busca com regras próprias. */
    function finishSearch() {
      var imdbIds = entries.map(function (e) { return e.sug.imdbId; }).filter(function (id) { return id && /^tt\d+$/.test(id); });
      return (offlineDb ? Promise.resolve({}) : wikidataLocalizedTitles(imdbIds, lang)).then(function (loc) {
        entries.forEach(function (e, idx) {
          var s = e.sug;
          if (s.imdbId && loc[s.imdbId] && normTitle(loc[s.imdbId]) !== normTitle(s.title)) s.titleLocal = loc[s.imdbId];
          var nt = normTitle(s.title), nl = s.titleLocal ? normTitle(s.titleLocal) : "";
          e.exact = (nt === qn || nl === qn) ? 1 : 0;
          /* Acerto "sem perfeição": sem o artigo inicial dos dois
             lados, ou citando só uma parte do título (o nome principal
             ou só o subtítulo), também é acerto exato — "senhor dos
             aneis" e "as duas torres" sobem para o topo como se o
             título inteiro tivesse sido escrito. */
          if (!e.exact) {
            var qc0 = stripLeadArticle(qn);
            if (qc0) {
              var cores = [stripLeadArticle(nt)];
              if (nl) cores.push(stripLeadArticle(nl));
              [s.title, s.titleLocal].forEach(function (t) { if (t) titlePartsRaw(t).forEach(function (p) { cores.push(stripLeadArticle(normTitle(p))); }); });
              if (cores.indexOf(qc0) >= 0) e.exact = 1;
            }
          }
          e.partial = (!e.exact && qn.length >= 4 && (nt.indexOf(qn) === 0 || nl.indexOf(qn) === 0 || nt.indexOf(qn) >= 0 || nl.indexOf(qn) >= 0)) ? 1 : 0;
          if (!e.exact && !e.partial && qn.length >= 4) {
            var qc1 = stripLeadArticle(qn), nc1 = stripLeadArticle(nt), nl1 = nl ? stripLeadArticle(nl) : "";
            if (qc1.length >= 4 && (nc1.indexOf(qc1) >= 0 || (nl1 !== "" && nl1.indexOf(qc1) >= 0) || qc1.indexOf(nc1) >= 0)) e.partial = 1;
          }
          /* Acerto "com um errinho": o título que a fonte devolveu é o
             que a pessoa quis dizer, a poucos passos de edição do que
             ela digitou. Conta como acerto forte na ordenação e libera
             o cache — sem isto, a obra certa voltava perdida no meio
             da lista (ou fora dela) quando a grafia vinha errada. */
          e.fuzzy = (!e.exact && !e.partial && (fuzzyTitleHit(qn, nt) || (nl !== "" && fuzzyTitleHit(qn, nl)))) ? 1 : 0;
          /* Similaridade contínua com o que foi digitado (título e
             título local): desempata a ordenação a favor da obra que
             o título em português realmente nomeia. */
          e.sim = Math.max(titleSimilarity(titleQ, s.title), s.titleLocal ? titleSimilarity(titleQ, s.titleLocal) : 0);
          e.yearHit = (yearHint !== null && s.year !== null) ? (s.year === yearHint ? 2 : (Math.abs(s.year - yearHint) <= 1 ? 1 : 0)) : 0;
          e.seq = idx;
        });
        /* Junta as duplicadas (a mesma obra vinda de duas fontes) numa
           sugestão só, somando o que cada cópia tem de melhor: pôster,
           ids e os sinais de relevância. */
        var survivors = [], byKey = {}, byTitleYear = {}, byImdb = {};
        entries.forEach(function (e) {
          var s = e.sug;
          var tk = normTitle(s.title) + ":" + (s.year || "");
          var sv = byKey[s.sourceKey] || (s.imdbId ? byImdb[s.imdbId] : null) || byTitleYear[tk];
          if (sv) {
            var k = sv.sug;
            if (!k.posterUrl && s.posterUrl) k.posterUrl = s.posterUrl;
            /* Identidade local (wd:/kitsu:) não é IMDb: se outra
               fonte trouxe o IMDb de verdade da mesma obra, ele
               assume — a linha do banco não pode travar a fusão
               com um id que não é do IMDb (dev62). */
            if (s.imdbId && /^tt\d+$/.test(s.imdbId) && !/^tt\d+$/.test(k.imdbId || "")) {
              k.imdbId = s.imdbId; k.sourceKey = "imdb:" + s.imdbId; byImdb[s.imdbId] = sv;
            }
            if (!k.tvmazeId && s.tvmazeId) k.tvmazeId = s.tvmazeId;
            if (!k.titleLocal && s.titleLocal) k.titleLocal = s.titleLocal;
            if ((k.year === null || k.year === undefined) && s.year) k.year = s.year;
            sv.exact = Math.max(sv.exact, e.exact); sv.partial = Math.max(sv.partial, e.partial);
            sv.fuzzy = Math.max(sv.fuzzy || 0, e.fuzzy || 0);
            sv.sim = Math.max(sv.sim || 0, e.sim || 0);
            sv.yearHit = Math.max(sv.yearHit, e.yearHit); sv.wd = Math.max(sv.wd, e.wd || 0);
            sv.prio = Math.min(sv.prio, e.prio);
            return;
          }
          var rec = { sug: s, exact: e.exact, partial: e.partial, fuzzy: e.fuzzy || 0, sim: e.sim || 0, yearHit: e.yearHit, wd: e.wd || 0, prio: e.prio, seq: e.seq };
          byKey[s.sourceKey] = rec; byTitleYear[tk] = rec; if (s.imdbId) byImdb[s.imdbId] = rec;
          survivors.push(rec);
        });
        survivors.sort(function (a, b) {
          return (b.exact - a.exact) || (b.wd - a.wd) || (b.partial - a.partial) || ((b.fuzzy || 0) - (a.fuzzy || 0)) || ((b.sim || 0) - (a.sim || 0)) || (b.yearHit - a.yearHit) || (a.prio - b.prio) || (a.seq - b.seq);
        });
        var out = [];
        var strong = false;
        survivors.forEach(function (sv) {
          /* Acerto forte de verdade é o das fontes da rede. O título
             que já está no catálogo da pessoa NÃO conta: ele entra na
             lista sem rede nenhuma, então uma busca feita num momento
             ruim (OMDb no limite, Wikipédia fora do ar) voltava "só o
             catálogo" — e, gravada no cache como se fosse resultado
             bom, repetia a mesma resposta vazia por 10 minutos, mesmo
             com a rede já boa. Era o "sem o O só aparece o meu; com o
             O aparece tudo": o texto com o O era outra chave de cache
             e buscava ao vivo. */
          /* Acerto só do banco local também não conta como forte,
             pela mesma razão: ele existe sem rede, e guardar a
             resposta de um momento offline congelaria a busca
             pobre por 10 minutos. O banco é rápido o bastante para
             não precisar desse cache. */
          if (sv.sug.via !== "Catálogo" && sv.sug.via !== "Banco" && (sv.exact || sv.partial || sv.wd || sv.fuzzy || (sv.sim || 0) >= 0.8)) strong = true;
          /* Na busca de filmes, o TVmaze (base de séries) é só o último
             recurso: ele só entra como sugestão nova se as fontes de
             cinema acharam quase nada — nunca para encher uma lista boa. */
          if (kind === "film" && sv.prio === 3 && !sv.exact && !sv.wd && out.length >= 3) return;
          if (out.length >= 8) return;
          out.push(sv.sug);
        });
        /* Só guarda no cache uma busca que achou de verdade (acerto
           exato/parcial ou o título canônico do Wikidata). Guardar uma
           resposta fraca — de uma hora em que uma fonte falhou — fazia
           a mesma busca "não funcionar" por 10 minutos seguidos. */
        if (out.length && strong && !offlineDb) kvPut(cacheKey, JSON.stringify(out));
        /* O dicionário do identificador aprende com a busca: todo
           título local confirmado vira endereço da obra, e quando o
           primeiro resultado é exatamente o que foi digitado, a
           própria digitação vira endereço também. Na próxima busca,
           esse título em português é identificado antes de tudo. */
        out.forEach(function (s) {
          if (s.imdbId && /^tt\d+$/.test(s.imdbId) && s.titleLocal) ptDictLearn(normTitle(s.titleLocal), { imdbId: s.imdbId, titleOrig: s.title, titlePt: s.titleLocal, year: s.year, kind: kind });
        });
        var topHit = out[0];
        if (topHit && topHit.imdbId && /^tt\d+$/.test(topHit.imdbId) && (normTitle(topHit.title) === qn || (topHit.titleLocal && normTitle(topHit.titleLocal) === qn)
          || stripLeadArticle(normTitle(topHit.title)) === stripLeadArticle(qn)
          || (topHit.titleLocal && stripLeadArticle(normTitle(topHit.titleLocal)) === stripLeadArticle(qn)))) {
          ptDictLearn(qn, { imdbId: topHit.imdbId, titleOrig: topHit.title, titlePt: topHit.titleLocal || topHit.title, year: topHit.year, kind: kind });
        }
        return out;
      });
    }
  }
  ACTIONS.searchTitles = function (args) {
    return collectSuggestions(args.query, args.kind, args.lang, args.phase)
      .then(function (suggestions) { return { suggestions: suggestions, partial: args.phase === "fast" }; });
  };
  ACTIONS.fetchSuggestionPosters = function (args) {
    return Promise.all(args.items.map(function (it) {
      var p = Promise.resolve(null);
      /* Offline detectado: pôster ao vivo não vem, e tentar só
         atrasa a lista. Identidade local wd: online resolve para
         o IMDb e segue a cadeia de pôster de sempre; kitsu: fica
         sem pôster nesta lista (a prévia mostra o registro). */
      if (lxOfflineNow()) return p.then(function (posterUrl) { return { sourceKey: it.sourceKey, posterUrl: posterUrl }; });
      if (it.imdbId && /^wd:/.test(it.imdbId)) {
        p = lxDbResolveImdb(it.imdbId).then(function (imdbId) {
          return imdbId ? omdbById(imdbId).then(function (d) { return d ? d.poster : null; }) : null;
        }).catch(function () { return null; });
        return p.then(function (posterUrl) { return { sourceKey: it.sourceKey, posterUrl: posterUrl }; });
      }
      if (it.imdbId && /^kitsu:/.test(it.imdbId)) {
        return p.then(function (posterUrl) { return { sourceKey: it.sourceKey, posterUrl: posterUrl }; });
      }
      if (it.imdbId && /^tt\d+$/.test(it.imdbId)) p = omdbById(it.imdbId).then(function (d) { return d ? d.poster : null; })
        .then(function (poster) {
          if (poster) return poster;
          /* OMDb fora do ar não pode mais significar "sem pôster":
             o cartaz vem do artigo da Wikipédia da obra, resolvido
             pelo item do Wikidata daquele IMDb — e fica guardado
             por 30 dias para não repetir a cadeia a cada busca. */
          var ck = "poster:" + it.imdbId;
          var c = kvGet(ck, 30 * 24 * 60 * 60 * 1000);
          if (c !== null) return c ? c : null;
          return wikidataQidByImdb(it.imdbId).then(function (qid) {
            if (!qid) return null;
            return wikidataEntitiesCore([qid]).then(function (map) {
              var core = map[qid];
              if (!core) return null;
              return wikiPosterFor(core.wikiPt || core.ptName, core.wikiEn || core.enLabel).then(function (u) {
                /* Só o pôster ACHADO é guardado: guardar também o
                   "não achou" congelaria por 30 dias um fracasso que
                   pode ter sido só o limite de pedidos da fonte
                   naquela hora — o mesmo veneno dos caches antigos. */
                if (u) kvPut(ck, u);
                return u;
              });
            });
          }).catch(function () { return null; });
        });
      else if (it.tvmazeId !== null && it.tvmazeId !== undefined) p = tvmazeShowById(it.tvmazeId).then(function (s) { return s ? (s.imageMedium || s.image) : null; });
      return p.then(function (posterUrl) { return { sourceKey: it.sourceKey, posterUrl: posterUrl }; });
    })).then(function (posters) { return { posters: posters }; });
  };
  ACTIONS.getSuggestionDetail = function (args) {
    var lang = args.lang || "pt";
    /* Identidade local (wd:/kitsu:) reconhecida sempre (dev62),
       não só offline detectado: online, wd: tenta a prévia rica
       resolvendo o IMDb; sem resposta, a prévia é a do registro
       local. tvmaze: offline com banco lê o registro local
       (dev60); online segue o caminho de sempre abaixo. */
    var localDbId = lxDbIdOf(args);
    if (localDbId && /^(wd|kitsu):/.test(localDbId)) {
      var localDetail = function () {
        return lxDbRowById(args.kind, localDbId).then(function (found) {
          if (!found) throw new Error("Não encontrei esse título no banco de dados do aparelho.");
          return lxDbDetailFromRow(found, lang);
        });
      };
      if (localDbId.indexOf("wd:") === 0 && !lxOfflineNow()) {
        return lxDbResolveImdb(localDbId).then(function (imdbId) {
          if (!imdbId) return localDetail();
          var richArgs = { kind: args.kind, lang: lang, imdbId: imdbId, tvmazeId: null };
          return ACTIONS.getSuggestionDetail(richArgs).catch(function () { return localDetail(); });
        });
      }
      return localDetail();
    }
    if (lxDbOfflineSearch()) {
      var dbId = lxDbIdOf(args);
      if (dbId) return lxDbRowById(args.kind, dbId).then(function (found) {
        if (!found) throw new Error("Não encontrei esse título no banco de dados do aparelho.");
        return lxDbDetailFromRow(found, lang);
      });
    }
    var base = args.imdbId ? omdbById(args.imdbId) : Promise.resolve(null);
    return base.then(function (omdb) {
      if (omdb) {
        return wikidataLocalizedTitles([args.imdbId], lang).then(function (loc) {
          return { title: omdb.title, titleLocal: (args.imdbId && loc[args.imdbId]) || null, year: omdb.year, endYear: omdb.endYear,
            director: omdb.director, writers: omdb.writers, castNames: omdb.castNames, genres: omdb.genres,
            countries: omdb.countries, runtimeMin: omdb.runtimeMin, synopsisPt: null, synopsisEn: omdb.plot,
            scores: omdb.scores, posterUrl: omdb.poster };
        });
      }
      if (args.tvmazeId) {
        return tvmazeShowById(args.tvmazeId).then(function (maze) {
          if (!maze) throw new Error("Não encontrei os dados desse título nas fontes.");
          return omdbByTitle(maze.name, maze.year).then(function (o2) {
            if (o2) return { title: o2.title, titleLocal: null, year: o2.year, endYear: o2.endYear, director: o2.director,
              writers: o2.writers, castNames: o2.castNames, genres: o2.genres, countries: o2.countries,
              runtimeMin: o2.runtimeMin, synopsisPt: null, synopsisEn: o2.plot, scores: o2.scores, posterUrl: o2.poster || maze.image };
            return { title: maze.name, titleLocal: null, year: maze.year, endYear: maze.endYear, director: null, writers: [],
              castNames: [], genres: maze.genres, countries: maze.countryCode ? [maze.countryCode] : [],
              runtimeMin: null, synopsisPt: null, synopsisEn: maze.summary,
              scores: maze.rating !== null ? [{ source: "TVMaze", display: String(maze.rating), normalized: Math.round(maze.rating * 10) }] : [],
              posterUrl: maze.image };
          });
        });
      }
      throw new Error("Não encontrei os dados desse título nas fontes.");
    }).then(function (det) {
      return fetchPtSynopsis(args.kind || (args.tvmazeId ? "series" : "film"), args.imdbId || null, det.title, det.year)
        .then(function (pt) { if (pt) det.synopsisPt = pt; return det; });
    });
  };
  ACTIONS.expandConcept = function (args) {
    if (args.concept === "filmography") {
      return personWorks(args.subject, "any", args.lang, null, "", null, []).then(function (works) {
        return { suggestions: works.slice(0, 12).map(function (w) {
          return { sourceKey: w.imdbId ? "imdb:" + w.imdbId : (w.tvmazeId ? "maze:" + w.tvmazeId : "local:" + normTitle(w.title)),
            kind: args.kind, title: w.title, titleLocal: w.titleLocal, year: w.year, posterUrl: w.posterUrl,
            imdbId: w.imdbId, tvmazeId: w.tvmazeId, via: args.subject };
        }), note: null };
      });
    }
    var type = args.kind === "film" ? "movie" : "series";
    return omdbSearch(args.subject, type).then(function (rows) {
      var subj = normTitle(args.subject);
      var filtered = rows.filter(function (r) { var rt = normTitle(r.title); return rt.indexOf(subj) >= 0 || stripLeadArticle(rt).indexOf(stripLeadArticle(subj)) >= 0; });
      var use = (filtered.length ? filtered : rows).slice(0, 12);
      return { suggestions: use.map(function (r) {
        return { sourceKey: "imdb:" + r.imdbId, kind: args.kind, title: r.title, titleLocal: null, year: r.year,
          posterUrl: r.poster, imdbId: r.imdbId, tvmazeId: null, via: args.subject };
      }), note: null };
    });
  };

  /* ---------------- actions: pessoas ---------------- */
  function personWorks(name, role, lang, currentImdbId, currentTitle, currentYear, currentGenres) {
    var works = [];
    var seen = {};
    function addWork(w) {
      var key = (w.imdbId ? "i:" + w.imdbId : (w.tvmazeId ? "m:" + w.tvmazeId : "t:" + normTitle(w.title) + ":" + (w.year || "")));
      if (seen[key]) return;
      seen[key] = true; works.push(w);
    }
    var mazeP = fetchJson("https://api.tvmaze.com/search/people?q=" + encodeURIComponent(name))
      .then(function (data) {
        if (!Array.isArray(data) || !data.length) return null;
        var person = null;
        data.forEach(function (e) { if (!person && isRecord(e) && isRecord(e["person"])) person = e["person"]; });
        if (!person) return null;
        var pid = person["id"];
        var jobs = [];
        if (role === "any" || role === "actor") jobs.push(fetchJson("https://api.tvmaze.com/people/" + pid + "/castcredits?embed=show").catch(function () { return []; }));
        if (role === "any" || role === "director" || role === "writer") jobs.push(fetchJson("https://api.tvmaze.com/people/" + pid + "/crewcredits?embed=show").catch(function () { return []; }));
        return Promise.all(jobs).then(function (lists) {
          lists.forEach(function (list) {
            if (!Array.isArray(list)) return;
            list.forEach(function (c) {
              if (!isRecord(c) || !isRecord(c["_embedded"])) return;
              var show = parseTvmazeShow(c["_embedded"]["show"]);
              if (!show) return;
              var kind = show.type === "Animation" ? "anime" : "series";
              var shared = (show.genres || []).filter(function (g) { return (currentGenres || []).indexOf(g) >= 0; }).length;
              addWork({ title: show.name, titleLocal: null, year: show.year, kind: kind, imdbId: show.imdbId,
                tvmazeId: show.id, posterUrl: show.imageMedium || show.image, sharedGenres: shared,
                ratingDisplay: show.rating !== null ? String(show.rating) : null });
            });
          });
        });
      }).catch(function () { return null; });
    var sparql = "SELECT ?work ?workLabel ?imdb ?year WHERE { ?person rdfs:label \"" + name.replace(/"/g, "") + "\"@en. ?work wdt:P57 ?person. OPTIONAL { ?work wdt:P345 ?imdb. } OPTIONAL { ?work wdt:P577 ?date. BIND(YEAR(?date) AS ?year) } SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } LIMIT 60";
    var wikiP = (role === "actor") ? Promise.resolve() : fetchJson("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 8000)
      .then(function (d) {
        var bindings = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
        var qidJobs = [];
        bindings.forEach(function (b) {
          var label = isRecord(b["workLabel"]) ? b["workLabel"]["value"] : null;
          var imdb = isRecord(b["imdb"]) ? b["imdb"]["value"] : null;
          var year = isRecord(b["year"]) ? num(b["year"]["value"]) : null;
          if (!label) return;
          if (/^Q\d+$/.test(label)) {
            /* O Wikidata devolve o Q-id como rótulo quando o item não
               tem rótulo em inglês — e são justamente os mais famosos
               que não têm (Cães de Aluguel, Pulp Fiction, Bastardos
               Inglórios, Kill Bill: Vol. 1 do Tarantino voltam como
               Q72962, Q104123, Q153723, Q165325 e eram descartados
               aqui, então a filmografia chegava sem os filmes que
               todo mundo conhece). A consulta traz o IMDb id junto:
               o título de verdade vem do OMDb por ele. Sem IMDb id
               não dá para resolver, e a obra segue descartada. */
            if (imdb) qidJobs.push(omdbById(imdb).then(function (det) {
              if (det && det.title) addWork({ title: det.title, titleLocal: null, year: year || det.year, kind: "film",
                imdbId: imdb, tvmazeId: null, posterUrl: det.poster || null, sharedGenres: 0,
                ratingDisplay: (det.scores && det.scores.length) ? det.scores[0].display : null });
            }).catch(function () { return null; }));
            return;
          }
          addWork({ title: label, titleLocal: null, year: year, kind: "film",
            imdbId: imdb, tvmazeId: null, posterUrl: null, sharedGenres: 0, ratingDisplay: null });
        });
        return Promise.all(qidJobs);
      }).catch(function () { return null; });
    return Promise.all([mazeP, wikiP]).then(function () {
      works.sort(function (a, b) { return (b.sharedGenres - a.sharedGenres) || ((b.year || 0) - (a.year || 0)); });
      var budget = 12;
      return Promise.all(works.map(function (w) {
        if (w.posterUrl || !w.imdbId || budget <= 0) return w;
        budget--;
        return omdbById(w.imdbId).then(function (d) { if (d) { w.posterUrl = d.poster; if (!w.ratingDisplay && d.scores.length) w.ratingDisplay = d.scores[0].display; } return w; });
      }));
    });
  }
  ACTIONS.getPersonWorks = function (args) {
    return personWorks(args.name, args.role, args.lang, args.currentImdbId, args.currentTitle, args.currentYear, args.currentGenres)
      .then(function (works) { return { works: works }; });
  };
  ACTIONS.getPersonBio = function (args) {
    var host = (args.lang === "pt" ? "pt" : "en") + ".wikipedia.org";
    /* Bio do banco local (se ativado) em paralelo: ela preenche o
       texto quando a Wikipédia não tem artigo ou falha, e traz a
       ocupação. Foto e destaques continuam ao vivo — o banco guarda
       só a bio, nunca sugestões. Sem banco, caminho idêntico ao de
       antes. */
    var dbBioP = lxDbBio(args.name, args.lang);
    function withDbBio(result) {
      return dbBioP.then(function (dbBio) {
        if (dbBio) {
          if (!result.bioText && dbBio.bioText) { result.bioText = dbBio.bioText; result.bioLang = dbBio.bioLang; }
          if (!result.occupation && dbBio.occupation) result.occupation = dbBio.occupation;
        }
        return result;
      }).catch(function () { return result; });
    }
    return fetchJson("https://" + host + "/w/api.php?action=opensearch&format=json&origin=*&limit=1&search=" + encodeURIComponent(args.name))
      .then(function (d) {
        var title = (Array.isArray(d) && Array.isArray(d[1]) && d[1][0]) ? d[1][0] : null;
        if (!title) return withDbBio({ photoUrl: null, bioText: null, bioLang: null, birthDate: null, deathDate: null, occupation: null, highlights: [] });
        return fetchJson("https://" + host + "/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_")))
          .then(function (s) {
            var photo = isRecord(s["thumbnail"]) ? str(s["thumbnail"]["source"]) : null;
            if (photo) photo = photo.replace(/\/\d+px-/, "/400px-");
            return personWorks(args.name, "any", args.lang, null, "", null, []).then(function (works) {
              return withDbBio({ photoUrl: photo, bioText: str(s["extract"]), bioLang: str(s["extract"]) ? args.lang : null,
                birthDate: null, deathDate: null, occupation: null, highlights: works.slice(0, 4) });
            });
          });
      }).catch(function () {
        return withDbBio({ photoUrl: null, bioText: null, bioLang: null, birthDate: null, deathDate: null, occupation: null, highlights: [] });
      });
  };
  ACTIONS.getCast = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    if (item.tvmazeId) {
      return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/cast")
        .then(function (data) {
          if (!Array.isArray(data)) return { cast: [] };
          return { cast: data.map(function (e) {
            var person = isRecord(e["person"]) ? e["person"] : {};
            var character = isRecord(e["character"]) ? e["character"] : {};
            var img = isRecord(person["image"]) ? person["image"] : {};
            return { name: str(person["name"]) || "", character: str(character["name"]), photoUrl: str(img["medium"]) || str(img["original"]) };
          }).filter(function (c) { return c.name; }) };
        }).catch(function () { return { cast: [] }; });
    }
    return { cast: (item.castNames || []).map(function (n) { return { name: n, character: null, photoUrl: null }; }) };
  };
  ACTIONS.getPersonPhoto = function (args) {
    return fetchJson("https://api.tvmaze.com/search/people?q=" + encodeURIComponent(args.name))
      .then(function (data) {
        if (Array.isArray(data) && data.length && isRecord(data[0]["person"])) {
          var img = isRecord(data[0]["person"]["image"]) ? data[0]["person"]["image"] : {};
          var u = str(img["medium"]) || str(img["original"]);
          if (u) return { photoUrl: u };
        }
        return { photoUrl: null };
      }).catch(function () { return { photoUrl: null }; });
  };

  /* ---------------- actions: arte, fundo, mídia ---------------- */
  function artSources(item) {
    var posters = [], backdrops = [], online = false;
    var jobs = [];
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    if (key && item.imdbId) {
      jobs.push(tmdbFetch("/find/" + encodeURIComponent(item.imdbId) + "?external_source=imdb_id", key).then(function (d) {
        var res = (item.kind === "film" ? d["movie_results"] : d["tv_results"]) || [];
        if (!res.length) return null;
        var media = item.kind === "film" ? "movie" : "tv";
        return tmdbFetch("/" + media + "/" + res[0]["id"] + "/images", key).then(function (imgs) {
          online = true;
          (imgs["posters"] || []).slice(0, 10).forEach(function (p) { var u = tmdbImg(p["file_path"], "w500"); if (u) posters.push(u); });
          (imgs["backdrops"] || []).slice(0, 10).forEach(function (p) { var u = tmdbImg(p["file_path"], "w1280"); if (u) backdrops.push(u); });
        });
      }).catch(function () { return null; }));
    }
    if (item.tvmazeId) {
      jobs.push(fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/images").then(function (data) {
        if (!Array.isArray(data)) return;
        online = true;
        data.forEach(function (img) {
          var res = isRecord(img["resolutions"]) ? img["resolutions"] : {};
          var orig = isRecord(res["original"]) ? res["original"]["url"] : null;
          if (!orig) return;
          if (img["type"] === "poster") posters.push(orig);
          else if (img["type"] === "background") backdrops.push(orig);
        });
      }).catch(function () { return null; }));
    }
    if (item.kind === "anime") {
      jobs.push(anilistByTitle(item.originalTitle || item.title).then(function (m) {
        if (!m) return;
        online = true;
        if (m["bannerImage"]) backdrops.push(m["bannerImage"]);
        var cover = isRecord(m["coverImage"]) ? m["coverImage"]["extraLarge"] : null;
        if (cover) posters.push(cover);
      }));
      jobs.push(fetchJson("https://api.jikan.moe/v4/anime?q=" + encodeURIComponent(item.originalTitle || item.title) + "&limit=1")
        .then(function (d) {
          var first = isRecord(d) && Array.isArray(d["data"]) ? d["data"][0] : null;
          if (!first || !first["mal_id"]) return null;
          return fetchJson("https://api.jikan.moe/v4/anime/" + first["mal_id"] + "/pictures").then(function (pics) {
            if (!isRecord(pics) || !Array.isArray(pics["data"])) return;
            online = true;
            pics["data"].slice(0, 6).forEach(function (p) {
              var imgs = isRecord(p["jpg"]) ? p["jpg"] : {};
              var u = imgs["large_image_url"] || imgs["image_url"];
              if (u) posters.push(u);
            });
          });
        }).catch(function () { return null; }));
    }
    return Promise.all(jobs).then(function () { return { posters: posters, backdrops: backdrops, online: online }; });
  }
  ACTIONS.getArtOptions = function (args) {
    var item = findItem(args.itemId);
    var s = loadDb().settings;
    if (!item) return { posters: [], backdrops: [], localOnly: true, pendingArt: false, tmdbKeySet: !!s.tmdbApiKey, tmdbSyncedAt: s.tmdbSyncedAt || 0 };
    var saved = kvGet("artopts:" + item.id, 365 * 24 * 60 * 60 * 1000);
    var savedP = [], savedB = [];
    if (saved) { try { var pp = JSON.parse(saved); savedP = pp.posters || []; savedB = pp.backdrops || []; } catch (e) { /* rebuild */ } }
    return artSources(item).then(function (found) {
      function merge(fresh, savedList, current, cap) {
        var out = [], seenU = {};
        function push(u) { if (u && !seenU[u] && out.length < cap) { seenU[u] = true; out.push({ key: "url:" + u, url: u }); } }
        if (current) push(current);
        fresh.forEach(push); savedList.forEach(push);
        return out;
      }
      var posters = merge(found.posters, savedP, item.posterUrl, 12);
      var backdrops = merge(found.backdrops, savedB, item.backdropUrl, 10);
      kvPut("artopts:" + item.id, JSON.stringify({ posters: posters.map(function (o) { return o.url; }), backdrops: backdrops.map(function (o) { return o.url; }) }));
      return { posters: posters, backdrops: backdrops, localOnly: !found.online, pendingArt: false,
        tmdbKeySet: !!(s.tmdbApiKey && s.tmdbApiKey.trim()), tmdbSyncedAt: s.tmdbSyncedAt || 0 };
    });
  };
  ACTIONS.setArtOption = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    var url = args.key.indexOf("url:") === 0 ? args.key.slice(4) : args.key;
    if (args.which === "poster") { item.posterUrl = url; item.customPoster = false; }
    else item.backdropUrl = url;
    saveDb();
    return { ok: true };
  };
  ACTIONS.getBackdrop = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    if (item.backdropUrl) return { url: item.backdropUrl };
    /* Manual: fundo por título também é dado inventado (dev63). */
    if (item.manual) return { url: null };
    return artSources(item).then(function (found) {
      var url = found.backdrops[0] || null;
      if (url) { item.backdropUrl = url; saveDb(); }
      return { url: url };
    });
  };
  /* ---------- mídia do detalhe: imagens e trailers ----------
     A seção "Trailer e imagens" do detalhe só aparece quando esta
     ação devolve algo — e a primeira versão web só consultava o
     TMDB (com a chave do usuário) e o AniList, por isso, sem chave
     sincronizada, o detalhe "acabava nas anotações" para filmes e
     séries. A estratégia aqui é a mesma da versão completa, com as
     fontes que o navegador alcança sem servidor:
       imagens — backdrops do TMDB (chave do usuário), fundos do
       Fanart.tv (chave do usuário), galeria e stills de episódios
       do TVMaze (séries), e o trio de anime (banner do AniList,
       capa larga do Kitsu, still do trailer no Jikan/MyAnimeList);
       trailers — o trailer oficial atestado no Wikidata (P1651),
       o trailer do AniList e o do Jikan (anime) e os vídeos do
       TMDB com type Trailer/Teaser, classificados pelo nome
       (legendado / dublado / oficial).
     Todo candidato a trailer passa pela verificação TRIPLA antes
     de aparecer: 1) oEmbed do YouTube — o vídeo existe, é público
     e incorporável; 2) o título é trailer DESTA obra (palavra
     trailer/teaser/prévia/PV, ou fonte atestada) e não é o filme
     inteiro (YouTube Movies); 3) a miniatura existe no CDN do
     YouTube. O slot dublado ainda exige a prova da dublagem no
     título. Os escolhidos são REVERIFICADOS a cada abertura e
     trocados a partir do pool quando morrem. O que a busca de
     vídeos do YouTube fazia no servidor não tem fonte pública
     equivalente no navegador; sem chave do TMDB, as versões
     legendado/dublado podem não aparecer, mas o trailer oficial
     atestado aparece. Pools e imagens ficam em cache por 30 dias,
     como na versão completa. */
  /* Checagem 1 do trailer (oEmbed): o vídeo existe, é público e pode
     ser incorporado — e o oEmbed devolve o título e o autor dele, que
     as checagens 2 e 3 usam. O oEmbed do YouTube responde com
     Access-Control-Allow-Origin aberto, então a leitura funciona
     direto do navegador. */
  function ytOEmbed(videoId) {
    return fetchJson("https://www.youtube.com/oembed?url=" + encodeURIComponent("https://www.youtube.com/watch?v=" + videoId) + "&format=json", 6000)
      .then(function (d) { return isRecord(d) ? { title: str(d["title"]), author: str(d["author_name"]) } : null; })
      .catch(function () { return null; });
  }
  function ytOEmbedTitle(videoId) {
    return ytOEmbed(videoId).then(function (o) { return o ? o.title : null; });
  }
  /* Checagem 3 do trailer: a miniatura tem que existir no CDN do
     YouTube. O oEmbed pode estar em cache de um vídeo que já saiu do
     ar, ficou privado ou foi removido — a miniatura some junto com
     ele. Uma busca por título, sem tocar no vídeo, não prova nada.
     (i.ytimg.com responde Access-Control-Allow-Origin: *, então o
     fetch direto funciona no WebView.) Sem memo: a reverificação
     de cada abertura tem que baixar a miniatura de novo, senão um
     vídeo que morreu no meio da sessão continuaria "vivo". */
  function ytThumbAlive(videoId) {
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 5000) : null;
    return realFetch("https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg", ctrl ? { signal: ctrl.signal } : {})
      .then(function (r) { if (timer) clearTimeout(timer); return !!r.ok; })
      .catch(function () { if (timer) clearTimeout(timer); return false; });
  }
  /* Checagem 2 do trailer: o título do vídeo tem que ser DESTA obra.
     - "Filme completo" / "full movie" nunca é trailer: é o filme
       inteiro. O P1651 do Wikidata aponta muitas vezes para o filme
       no YouTube Movies, e o título dele é só o nome da obra — sem
       esta regra ele passaria como trailer (foi o que acontecia
       antes, ao contrário: o título não tinha a palavra "trailer" e
       o candidato era descartado sem deixar outro no lugar).
     - Vale a palavra trailer/teaser/prévia/PV (PV é o trailer do
       anime) OU a fonte atestada (vídeo do TMDB com type
       Trailer/Teaser, trailer do Jikan/AniList): a fonte já afirma
       que aquilo é trailer, então basta o título casar com a obra.
       Sem palavra e sem atestado, não vale — nada inventado. */
  function trailerTitleMatches(videoTitle, workTitles, attested) {
    var vt = normTitle(videoTitle);
    if (/(full movie|filme completo|full film|assistir online|watch online)/.test(vt)) return false;
    var hasWord = /\b(trailer|teaser|previa|pv)\b/.test(vt);
    if (!hasWord && !attested) return false;
    var vtTokens = {};
    vt.split(" ").filter(Boolean).forEach(function (t) { vtTokens[t] = true; });
    for (var i = 0; i < workTitles.length; i++) {
      var n = normTitle(workTitles[i]);
      if (!n) continue;
      var tokens = n.split(" ").filter(function (t) { return t.length >= 4; });
      if (!tokens.length) { if (n.length >= 2 && vt.indexOf(n) >= 0) return true; continue; }
      if (tokens.some(function (t) { return vtTokens[t]; })) return true;
    }
    return false;
  }
  function trailerDubEvidence(videoTitle) {
    var n = normTitle(videoTitle);
    return /(dublado|dublagem)/.test(n) || /\bdub\b/.test(n);
  }
  function trailerSubEvidence(videoTitle) {
    var n = normTitle(videoTitle);
    return /(legendado|legendas|subtitulado|subtitled|subtitles)/.test(n);
  }
  /* O trailer oficial atestado no Wikidata: a propriedade P1651 do
     item que tem este IMDb (P345) — resolvido pelo mesmo caminho
     SPARQL que o resto da camada usa para o Wikidata (a API de
     entidades tem limite de rajada mais apertado). Sem chave,
     direto do navegador. */
  function wikidataOfficialTrailer(imdbId) {
    if (!imdbId) return Promise.resolve(null);
    return wikidataQidByImdb(imdbId).then(function (qid) {
      if (!qid) return null;
      var sparql = "SELECT ?v WHERE { wd:" + qid + " wdt:P1651 ?v } LIMIT 1";
      return fetchJsonRetry("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 8000, 2)
        .then(function (d) {
          var b = isRecord(d) && isRecord(d["results"]) && Array.isArray(d["results"]["bindings"]) ? d["results"]["bindings"] : [];
          var v = b.length && isRecord(b[0]["v"]) ? b[0]["v"]["value"] : null;
          return (typeof v === "string" && /^[\w-]{11}$/.test(v)) ? v : null;
        }).catch(function () { return null; });
    }).catch(function () { return null; });
  }
  /* Arte do Jikan/MyAnimeList para um anime: o trailer (id do
     YouTube + still larga) e o pôster, casando pelo título. */
  function jikanArt(title) {
    if (!title) return Promise.resolve(null);
    return fetchJsonRetry("https://api.jikan.moe/v4/anime?q=" + encodeURIComponent(title) + "&limit=5", 7000, 2)
      .then(function (d) {
        var rows = isRecord(d) && Array.isArray(d["data"]) ? d["data"] : [];
        if (!rows.length) return null;
        var target = normTitle(title), pick = null;
        rows.forEach(function (x) {
          if (pick || !isRecord(x)) return;
          if ([x["title"], x["title_english"], x["title_japanese"]].some(function (n) { return n && normTitle(n) === target; })) pick = x;
        });
        var x = pick || rows[0];
        if (!isRecord(x)) return null;
        var tr = isRecord(x["trailer"]) ? x["trailer"] : {};
        var trImgs = isRecord(tr["images"]) ? tr["images"] : {};
        var imgs = isRecord(x["images"]) && isRecord(x["images"]["jpg"]) ? x["images"]["jpg"] : {};
        return { trailerId: str(tr["youtube_id"]),
          still: str(trImgs["maximum_image_url"]) || str(trImgs["large_image_url"]) || null,
          poster: str(imgs["large_image_url"]) || str(imgs["image_url"]) || null };
      }).catch(function () { return null; });
  }
  /* Fundos do Fanart.tv com a chave do próprio usuário (a mesma
     regra da versão completa: filmes pelo IMDb; séries pelo id do
     TVDB que o TVMaze carrega nos externals). */
  function fanartBackgrounds(item) {
    var key = (loadDb().settings.fanartApiKey || "").trim();
    if (!key) return Promise.resolve([]);
    function urls(raw, cap) {
      if (!Array.isArray(raw)) return [];
      return raw.filter(isRecord).slice()
        .sort(function (a, b) { return (num(b["likes"]) || 0) - (num(a["likes"]) || 0); })
        .map(function (x) { return str(x["url"]); }).filter(Boolean).slice(0, cap);
    }
    if ((item.kind === "film" || (item.kind === "anime" && !item.tvmazeId)) && item.imdbId) {
      return fetchJson("https://webservice.fanart.tv/v3/movies/" + encodeURIComponent(item.imdbId) + "?api_key=" + encodeURIComponent(key), 9000)
        .then(function (d) { return isRecord(d) && !("error" in d) ? urls(d["moviebackground"], 4) : []; })
        .catch(function () { return []; });
    }
    if (item.tvmazeId) {
      return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId, 9000).then(function (show) {
        var tvdb = isRecord(show) && isRecord(show["externals"]) ? num(show["externals"]["thetvdb"]) : null;
        if (tvdb === null) return [];
        return fetchJson("https://webservice.fanart.tv/v3/tv/" + tvdb + "?api_key=" + encodeURIComponent(key), 9000)
          .then(function (d) { return isRecord(d) && !("error" in d) ? urls(d["showbackground"], 4) : []; })
          .catch(function () { return []; });
      }).catch(function () { return []; });
    }
    return Promise.resolve([]);
  }
  /* Galeria do TVMaze (fundos, o mais largo primeiro) e, depois,
     stills de episódios das três primeiras temporadas. */
  function tvmazeMediaShots(item) {
    var out = [];
    return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/images", 9000)
      .then(function (data) {
        if (!Array.isArray(data)) return null;
        var backs = [];
        data.forEach(function (img) {
          if (!isRecord(img) || img["type"] !== "background") return;
          var res = isRecord(img["resolutions"]) ? img["resolutions"] : {};
          var orig = isRecord(res["original"]) ? res["original"] : {};
          var u = str(orig["url"]);
          if (u) backs.push({ url: u, width: num(orig["width"]) || 0 });
        });
        backs.sort(function (a, b) { return b.width - a.width; });
        backs.slice(0, 3).forEach(function (b) { out.push(b.url); });
        return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/seasons", 9000).catch(function () { return null; });
      })
      .then(function (seasonsRaw) {
        if (!Array.isArray(seasonsRaw)) return null;
        var seasonIds = seasonsRaw.filter(isRecord).map(function (s) { return num(s["id"]); }).filter(function (x) { return x !== null; }).slice(0, 3);
        var chain = Promise.resolve();
        seasonIds.forEach(function (sId) {
          chain = chain.then(function () {
            return fetchJson("https://api.tvmaze.com/seasons/" + sId + "/episodes", 9000).then(function (eps) {
              if (!Array.isArray(eps)) return;
              var per = 0;
              eps.forEach(function (e) {
                if (per >= 3 || !isRecord(e) || !isRecord(e["image"])) return;
                var u = str(e["image"]["original"]) || str(e["image"]["medium"]);
                if (u) { out.push(u); per++; }
              });
            }).catch(function () { return null; });
          });
        });
        return chain;
      })
      .then(function () { return out; })
      .catch(function () { return out; });
  }
  ACTIONS.getTitleMedia = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    var lang = args.lang === "en" ? "en" : "pt";
    var labelOrder = lang === "pt" ? ["legendado", "dublado", "oficial"] : ["oficial"];
    var workTitles = [item.title, item.originalTitle, item.titleEn, item.titleJp, item.trueOriginalTitle].filter(Boolean);
    var cacheKey = "media:" + item.id + ":" + lang;
    /* AniList e Jikan são consultados uma vez só por abertura,
       embora imagens e trailers usem os dois — e com teto de
       espera, para uma fonte pendurada não segurar a ficha. */
    var animeTitle = item.titleEn || item.originalTitle || item.title;
    var anilistMemo = null, jikanMemo = null;
    function withTimeout(p, ms) {
      return Promise.race([p, new Promise(function (res) { setTimeout(function () { res(null); }, ms); })]);
    }
    function anilistOnce() { if (!anilistMemo) anilistMemo = withTimeout(anilistByTitle(animeTitle), 9000); return anilistMemo; }
    function jikanOnce() { if (!jikanMemo) jikanMemo = withTimeout(jikanArt(animeTitle), 12000); return jikanMemo; }
    /* Verificação tripla do trailer, antes de mostrar qualquer um:
       1) oEmbed — o vídeo existe, é público e incorporável;
       2) o título é desta obra (palavra trailer/teaser/prévia/PV ou
          fonte atestada) e não é o filme inteiro (YouTube Movies);
       3) a miniatura existe no CDN do YouTube. Sem as três, não há
       trailer — e o candidato seguinte do pool é tentado. */
    function verify(videoId, label, attested) {
      return ytOEmbed(videoId).then(function (o) {
        if (!o || !o.title) return false;
        if (o.author === "YouTube Movies") return false;
        if (!trailerTitleMatches(o.title, workTitles, attested)) return false;
        if (label === "dublado" && !trailerDubEvidence(o.title)) return false;
        if (label === "legendado" && trailerDubEvidence(o.title)) return false;
        return ytThumbAlive(videoId);
      });
    }
    function gatherShots() {
      var key = (loadDb().settings.tmdbApiKey || "").trim();
      var at = item.titleEn || item.originalTitle || item.title;
      var jobs = [];
      if (key) {
        jobs.push(tmdbResolve(item.kind, item.imdbId, item.originalTitle || item.title, item.year).then(function (ref) {
          if (!ref) return [];
          return tmdbFetch("/" + ref.media + "/" + ref.id + "/images", key).then(function (imgs) {
            var out = [];
            (imgs["backdrops"] || []).slice(0, 3).forEach(function (p) { var u = tmdbImg(p["file_path"], "w780"); if (u) out.push(u); });
            return out;
          }).catch(function () { return []; });
        }).catch(function () { return []; }));
      } else jobs.push(Promise.resolve([]));
      jobs.push(fanartBackgrounds(item).then(function (urls) { return urls.slice(0, 2); }));
      jobs.push(item.tvmazeId ? tvmazeMediaShots(item) : Promise.resolve([]));
      if (item.kind === "anime") {
        jobs.push(anilistOnce().then(function (m) { return (m && m["bannerImage"]) ? [m["bannerImage"]] : []; }).catch(function () { return []; }));
        jobs.push(kitsuSearch(at).then(function (k) { return (k && k.cover) ? [k.cover] : []; }).catch(function () { return []; }));
        jobs.push(jikanOnce().then(function (a) { return (a && a.still) ? [a.still] : []; }).catch(function () { return []; }));
      }
      return Promise.all(jobs).then(function (lists) {
        var shots = [], seen = {};
        lists.forEach(function (list) {
          list.forEach(function (u) { if (u && !seen[u] && shots.length < 8) { seen[u] = true; shots.push(u); } });
        });
        return shots;
      });
    }
    function gatherPools() {
      var pools = { legendado: [], dublado: [], oficial: [] };
      /* attested[id] = a fonte afirma que o vídeo É trailer (TMDB com
         type Trailer/Teaser, trailer do Jikan/AniList). Para esses, a
         checagem 2 aceita o título casar com a obra mesmo sem a
         palavra "trailer" no título do YouTube. O P1651 do Wikidata
         NÃO é atestado: ele é só "um vídeo" da obra, muitas vezes o
         filme inteiro — por isso continua exigindo a palavra. */
      var attested = {};
      function push(label, id, isAttested) { if (id && pools[label].indexOf(id) < 0 && pools[label].length < 4) { pools[label].push(id); if (isAttested) attested[id] = true; } }
      var jobs = [];
      if (item.kind === "anime") {
        jobs.push(anilistOnce().then(function (m) {
          if (m && isRecord(m["trailer"]) && m["trailer"]["id"]) push("oficial", m["trailer"]["id"], true);
        }).catch(function () { return null; }));
        jobs.push(jikanOnce().then(function (a) { if (a) push("oficial", a.trailerId, true); }).catch(function () { return null; }));
      }
      jobs.push(wikidataOfficialTrailer(item.imdbId).then(function (id) { push("oficial", id, false); }));
      var key = (loadDb().settings.tmdbApiKey || "").trim();
      if (key) {
        jobs.push(tmdbResolve(item.kind, item.imdbId, item.originalTitle || item.title, item.year).then(function (ref) {
          if (!ref) return null;
          return tmdbFetch("/" + ref.media + "/" + ref.id + "/videos", key).then(function (v) {
            (v["results"] || []).forEach(function (x) {
              if (!isRecord(x) || x["site"] !== "YouTube" || typeof x["key"] !== "string") return;
              /* Só Trailer/Teaser entram no pool: Clip, Featurette e
                 Behind the Scenes não são trailer e nunca podem ser
                 mostrados como tal. */
              if (x["type"] !== "Trailer" && x["type"] !== "Teaser") return;
              var name = x["name"] || "";
              var label = trailerDubEvidence(name) ? "dublado" : (trailerSubEvidence(name) ? "legendado" : "oficial");
              push(label, x["key"], true);
            });
          }).catch(function () { return null; });
        }).catch(function () { return null; }));
      }
      return Promise.all(jobs).then(function () { return { pools: pools, attested: attested }; });
    }
    function pickFromPools(pools, attested) {
      var picked = [], used = {};
      function tryLabel(li) {
        if (li >= labelOrder.length) return Promise.resolve(picked);
        var label = labelOrder[li], ids = pools[label] || [];
        function tryId(ii) {
          if (ii >= ids.length) return tryLabel(li + 1);
          var id = ids[ii];
          if (used[id]) return tryId(ii + 1);
          return verify(id, label, !!(attested && attested[id])).then(function (ok) {
            if (ok) { picked.push({ videoId: id, label: label }); used[id] = true; return tryLabel(li + 1); }
            return tryId(ii + 1);
          });
        }
        return tryId(0);
      }
      return tryLabel(0);
    }
    function toTrailer(t) {
      return { videoId: t.videoId, watchUrl: "https://www.youtube.com/watch?v=" + t.videoId,
        embedUrl: "https://www.youtube.com/embed/" + t.videoId,
        thumbUrl: "https://i.ytimg.com/vi/" + t.videoId + "/hqdefault.jpg", label: t.label };
    }
    var media = null;
    var cachedRaw = kvGet(cacheKey, 30 * 24 * 60 * 60 * 1000);
    if (cachedRaw !== null) {
      try { var p = JSON.parse(cachedRaw); if (p && p.v === 1 && Array.isArray(p.shots) && isRecord(p.pools) && Array.isArray(p.picked)) media = p; } catch (e) { media = null; }
    }
    /* Cache antigo não tem o mapa de atestados: vale como "nenhum
       atestado" e a coleta nova re-atesta. */
    if (media && !isRecord(media.attested)) media.attested = {};
    function save() { kvPut(cacheKey, JSON.stringify(media)); }
    function result() { return { screenshots: media.shots, trailers: media.picked.map(toTrailer) }; }
    /* Reverificação a cada abertura: trailer que morreu, ficou
       privado ou deixou de casar sai e é substituído do pool; pool
       seco ganha uma coleta nova. Nada vencido é servido de novo. */
    function revalidate() {
      var good = {};
      return Promise.all(media.picked.map(function (t) {
        return verify(t.videoId, t.label, !!(media.attested && media.attested[t.videoId])).then(function (ok) { if (ok) good[t.label] = t; });
      })).then(function () {
        var missing = labelOrder.filter(function (l) {
          return media.picked.some(function (pk) { return pk.label === l; }) && !good[l];
        });
        if (!missing.length) return null;
        function usedIds() { var s = {}; Object.keys(good).forEach(function (l) { s[good[l].videoId] = true; }); return s; }
        function fillFrom(pools) {
          var chain = Promise.resolve();
          missing.forEach(function (label) {
            chain = chain.then(function () {
              if (good[label]) return null;
              var walk = Promise.resolve();
              (pools[label] || []).forEach(function (id) {
                walk = walk.then(function () {
                  if (good[label] || usedIds()[id]) return null;
                  return verify(id, label, !!(media.attested && media.attested[id])).then(function (ok) { if (ok) good[label] = { videoId: id, label: label }; });
                });
              });
              return walk;
            });
          });
          return chain;
        }
        return fillFrom(media.pools).then(function () {
          var still = missing.filter(function (l) { return !good[l]; });
          if (!still.length) return null;
          return gatherPools().then(function (fresh) {
            still.forEach(function (l) {
              media.pools[l] = fresh.pools[l].concat((media.pools[l] || []).filter(function (id) { return fresh.pools[l].indexOf(id) < 0; })).slice(0, 4);
            });
            media.attested = Object.assign({}, media.attested, fresh.attested);
            return fillFrom(media.pools);
          });
        }).then(function () {
          media.picked = labelOrder.map(function (l) { return good[l]; }).filter(Boolean);
        });
      });
    }
    if (media && media.shots.length === 0 && ((loadDb().settings.tmdbApiKey || "").trim() || (loadDb().settings.fanartApiKey || "").trim())) {
      /* Imagens coletadas antes de Daniel salvar uma chave:
         recolhe uma vez para a base principal preencher a aba. */
      return gatherShots().then(function (shots) {
        media.shots = shots;
        return revalidate().then(function () { save(); return result(); });
      });
    }
    if (!media) {
      return Promise.all([gatherShots(), gatherPools()]).then(function (r) {
        return pickFromPools(r[1].pools, r[1].attested).then(function (picked) {
          media = { v: 1, shots: r[0], pools: r[1].pools, attested: r[1].attested, picked: picked };
          save();
          return result();
        });
      });
    }
    if (media.picked.length === 0) {
      /* Uma coleta que falhou (fonte fora do ar) não pode grudar:
         tenta de novo na abertura seguinte. */
      return gatherPools().then(function (g) {
        return pickFromPools(g.pools, g.attested).then(function (picked) {
          media.pools = g.pools; media.attested = g.attested; media.picked = picked; save(); return result();
        });
      });
    }
    return revalidate().then(function () { save(); return result(); });
  };
  /* Sugestões FORA da lista, do jeito que a versão completa monta —
     e tudo de fontes que o navegador alcança sem servidor: a
     família da obra no Wikidata (P179), as recomendações do TMDB
     com a chave do próprio usuário e, com pouco resultado, outras
     obras do mesmo diretor. A exclusão do que já está no catálogo
     é reaplicada a cada chamada; os candidatos ficam em cache por
     um dia. (A interface do botão vive no código do app; esta é a
     metade de dados, pronta e sem servidor.) */
  ACTIONS.getExternalSuggestions = function (args) {
    var item = findItem(args.itemId);
    if (!item) return { suggestions: [] };
    var lang = args.lang === "en" ? "en" : "pt";
    var kind = item.kind;
    var cacheKey = "extsugg:" + item.id + ":" + lang;
    function finish(cands) {
      var d = loadDb();
      var ownImdb = {}, ownMaze = {}, ownTY = {};
      d.items.forEach(function (r) {
        if (r.imdbId) ownImdb[r.imdbId] = true;
        if (r.tvmazeId) ownMaze[r.tvmazeId] = true;
        [r.title, r.originalTitle, r.titleEn, r.titleJp].forEach(function (t) { if (t) ownTY[normTitle(t) + "|" + (r.year || "")] = true; });
      });
      var kept = cands.filter(function (c) {
        if (c.imdbId && ownImdb[c.imdbId]) return false;
        if (c.tvmazeId && ownMaze[c.tvmazeId]) return false;
        if (ownTY[normTitle(c.title) + "|" + (c.year || "")]) return false;
        if (c.titleLocal && ownTY[normTitle(c.titleLocal) + "|" + (c.year || "")]) return false;
        return true;
      }).slice(0, 12);
      return { suggestions: kept.map(function (c) {
        return { sourceKey: c.imdbId ? "imdb:" + c.imdbId : "tvmaze:" + (c.tvmazeId || 0), kind: kind, title: c.title,
          titleLocal: c.titleLocal, year: c.year, posterUrl: c.posterUrl, imdbId: c.imdbId, tvmazeId: c.tvmazeId, via: c.via };
      }) };
    }
    var cached = kvGet(cacheKey, 24 * 60 * 60 * 1000);
    if (cached !== null) { try { var pc = JSON.parse(cached); if (Array.isArray(pc)) return finish(pc); } catch (e) { /* busca ao vivo */ } }
    var cands = [], seen = {};
    function push(c) {
      var k = c.imdbId ? "imdb:" + c.imdbId : (c.tvmazeId ? "maze:" + c.tvmazeId : "t:" + normTitle(c.title) + ":" + (c.year || ""));
      if (seen[k]) return;
      seen[k] = true; cands.push(c);
    }
    var familyJob = wikidataQidByImdb(item.imdbId).then(function (qid) {
      return wikidataSeriesSiblings(qid, kind).then(function (sibs) {
        sibs.forEach(function (s) {
          push({ imdbId: s.imdbId, tvmazeId: null, title: s.title, titleLocal: lang === "pt" ? s.titleLocal : null,
            year: s.year, posterUrl: s.poster || null, via: "family" });
        });
      });
    }).catch(function () { return null; });
    var tmdbJob = (function () {
      var key = (loadDb().settings.tmdbApiKey || "").trim();
      if (!key) return Promise.resolve(null);
      return tmdbResolve(kind, item.imdbId, item.originalTitle || item.title, item.year).then(function (ref) {
        if (!ref) return null;
        var lg = lang === "pt" ? "pt-BR" : "en-US";
        return tmdbFetch("/" + ref.media + "/" + ref.id + "/recommendations?language=" + lg, key).then(function (d) {
          var results = (d && Array.isArray(d["results"]) ? d["results"] : []).filter(isRecord).slice(0, 10);
          return Promise.all(results.map(function (r) {
            return tmdbFetch("/" + ref.media + "/" + r["id"] + "/external_ids", key)
              .then(function (ext) { return { r: r, imdbId: isRecord(ext) && typeof ext["imdb_id"] === "string" && ext["imdb_id"] ? ext["imdb_id"] : null }; })
              .catch(function () { return { r: r, imdbId: null }; });
          })).then(function (rows) {
            rows.forEach(function (x) {
              if (!x.imdbId) return;
              var r = x.r;
              var original = str(r["original_title"]) || str(r["original_name"]) || str(r["title"]) || str(r["name"]);
              if (!original) return;
              var local = str(r["title"]) || str(r["name"]);
              var dateStr = str(r["release_date"]) || str(r["first_air_date"]) || "";
              push({ imdbId: x.imdbId, tvmazeId: null, title: original,
                titleLocal: lang === "pt" && local && normTitle(local) !== normTitle(original) ? local : null,
                year: dateStr ? num(dateStr.slice(0, 4)) : null,
                posterUrl: tmdbImg(str(r["poster_path"]), "w342"), via: "tmdb" });
            });
          });
        }).catch(function () { return null; });
      }).catch(function () { return null; });
    })();
    return Promise.all([familyJob, tmdbJob]).then(function () {
      function done() { kvPut(cacheKey, JSON.stringify(cands)); return finish(cands); }
      if (cands.length < 4 && item.director) {
        return personWorks(item.director, "director", lang, item.imdbId, item.title, item.year, item.genres || []).then(function (works) {
          works.filter(function (w) { return w.kind === kind; }).slice(0, 8).forEach(function (w) {
            if (!w.imdbId && !w.tvmazeId) return;
            push({ imdbId: w.imdbId, tvmazeId: w.tvmazeId, title: w.title, titleLocal: w.titleLocal, year: w.year, posterUrl: w.posterUrl, via: "director" });
          });
          return done();
        }).catch(function () { return done(); });
      }
      return done();
    });
  };
  ACTIONS.getAnimeInfo = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    return Promise.all([kitsuSearch(item.originalTitle || item.title), jikanSearch(item.originalTitle || item.title)]).then(function (res) {
      var k = res[0], j = res[1][0] || null;
      var scores = [];
      if (k && k.score !== null) scores.push({ source: "Kitsu", display: Math.round(k.score) + "%", normalized: Math.round(k.score) });
      if (j && j.score !== null) scores.push({ source: "MyAnimeList", display: String(j.score), normalized: Math.round(j.score * 10) });
      return { titleEn: (k ? k.titleEn : null) || (j ? j.titleEn : null) || item.titleEn,
        titleJp: (k ? k.titleJp : null) || (j ? j.titleJp : null) || item.titleJp, scores: scores };
    });
  };
  ACTIONS.syncTmdb = function (args) {
    var d = loadDb();
    var key = (args.apiKey || "").trim() || (d.settings.tmdbApiKey || "").trim();
    if (!key) return { status: "no_key", synced: 0, total: d.items.length, syncedAt: 0 };
    return tmdbFetch("/configuration", key).then(function () {
      d.settings.tmdbApiKey = key;
      d.settings.tmdbSyncedAt = Date.now();
      saveDb();
      var done = { status: "synced", synced: d.items.length, total: d.items.length, syncedAt: d.settings.tmdbSyncedAt };
      /* A chave acabou de chegar, então a classificação brasileira
         é preenchida já nesta sincronização — sem isso, os títulos
         ficavam sem selo (ou com o N/C falso da versão anterior) até
         a próxima abertura, porque o passe de preenchimento só roda
         uma vez por abertura. O app invalida o estado quando esta
         promessa resolve, então os selos já aparecem no refetch. */
      return ACTIONS.fillMissingBrRatings().then(function () { return done; }, function () { return done; });
    }).catch(function (e) {
      if (e && /tmdb 401|tmdb 403/.test(String(e.message))) return { status: "invalid_key", synced: 0, total: d.items.length, syncedAt: 0 };
      return { status: "unreachable", synced: 0, total: d.items.length, syncedAt: 0 };
    });
  };
  /* Onde assistir pelo JustWatch, sem chave: a API GraphQL pública que
     o próprio site justwatch.com usa — sem chave, sem login — responde
     direto do aparelho e aceita chamadas da origem do APK
     (https://localhost). A página HTML do JustWatch NÃO serve aqui: ela
     não manda cabeçalho CORS, então o WebView bloquearia a leitura.
     O servidor da original pesquisava a página + busca na web + IA;
     no APK não há servidor nem IA, então o GraphQL é o equivalente sem
     servidor: busca por título, confere a identidade por imdbId ou por
     ano + título parecido, e devolve as ofertas do Brasil por tipo
     (assinatura, grátis, aluguel, compra). Nada é inventado: sem título
     identificado, volta null e nada é gravado em cache, para tentar de
     novo na próxima abertura. */
  var JW_GRAPHQL_URL = "https://apis.justwatch.com/graphql";
  var JW_SEARCH_QUERY = "query GetSearchTitles($country: Country!, $language: Language!, $first: Int!, $source: String!, $searchTitlesFilter: TitleFilter!) { searchTitles(country: $country, language: $language, first: $first, source: $source, filter: $searchTitlesFilter) { edges { node { id objectType content(country: $country, language: $language) { title fullPath originalReleaseYear ageCertification externalIds { imdbId } } offers(country: $country, platform: WEB) { monetizationType package { packageId clearName } } } } } }";
  /* Busca o título no JustWatch e devolve o nó identificado (ou null):
     a busca e a conferência de identidade (imdbId, ou ano + título
     parecido) são as mesmas para "onde assistir" e para a
     classificação — o que muda é só o campo lido do nó. */
  function jwFindTitle(item) {
    /* Guarda da Web: o GraphQL do JustWatch só aceita a origem
       https://localhost (a do APK). Numa página Web comum o fetch
       morreria no CORS e sujaria o console a cada título — então
       fora dessa origem nem tenta: devolve null sem rede. Na Web a
       classificação vem do TMDB e do terceiro canal (Wikidata, em
       lumiere-local-web-v24.js); "onde assistir" sem chave fica
       sem o canal JustWatch (buraco honesto, nada inventado). */
    try {
      if (!window.location || window.location.origin !== "https://localhost") return Promise.resolve(null);
    } catch (e) { return Promise.resolve(null); }
    var queries = [];
    [item.title, item.originalTitle].forEach(function (t) { if (t && queries.indexOf(t) < 0) queries.push(t); });
    if (!queries.length) return Promise.resolve(null);
    function tryQuery(idx) {
      if (idx >= queries.length) return Promise.resolve(null);
      var ctrl = ("AbortController" in window) ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 20000) : null;
      var body = JSON.stringify({ operationName: "GetSearchTitles",
        variables: { country: "BR", language: "pt", first: 5, source: "web", searchTitlesFilter: { searchQuery: queries[idx] } },
        query: JW_SEARCH_QUERY });
      return realFetch(JW_GRAPHQL_URL, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: body, signal: ctrl ? ctrl.signal : undefined })
        .then(function (r) { if (timer) clearTimeout(timer); if (!r.ok) throw new Error("jw http " + r.status); return r.json(); })
        .catch(function (e) { if (timer) clearTimeout(timer); throw e; })
        .then(function (d) {
          var edges = (d && d.data && d.data.searchTitles && d.data.searchTitles.edges) || [];
          var wantType = item.kind === "film" ? "MOVIE" : "SHOW";
          var qn = stripLeadArticle(normTitle(queries[idx]));
          var best = null, bestScore = -1;
          edges.forEach(function (e) {
            var n = e && e.node; if (!n) return;
            var c = n.content || {};
            var score = 0;
            if (item.imdbId && c.externalIds && c.externalIds.imdbId === item.imdbId) score += 10;
            if (n.objectType === wantType) score += 2;
            if (item.year && c.originalReleaseYear === item.year) score += 3;
            var cn = stripLeadArticle(normTitle(c.title || ""));
            if (cn && (cn === qn || fuzzyTitleHit(qn, cn) || fuzzyTitleHit(cn, qn))) score += 3;
            if (score > bestScore) { bestScore = score; best = n; }
          });
          /* Só vale se a identidade foi confirmada: mesmo imdbId, ou
             mesmo ano + título parecido. Sem isso, o primeiro resultado
             da busca poderia ser outra obra com nome parecido. */
          var identified = false;
          if (best) {
            var bc = best.content || {};
            if (item.imdbId && bc.externalIds && bc.externalIds.imdbId === item.imdbId) identified = true;
            else if (item.year && bc.originalReleaseYear === item.year && bestScore >= 5) identified = true;
            else if (!item.year && bestScore >= 5) identified = true;
          }
          if (!identified) return tryQuery(idx + 1);
          return best;
        })
        .catch(function () { return tryQuery(idx + 1); });
    }
    return tryQuery(0);
  }
  function jwWatchProviders(item) {
    return jwFindTitle(item).then(function (best) {
      if (!best) return null;
      var lists = { subscription: [], free: [], rent: [], buy: [] };
      var map = { FLATRATE: "subscription", FREE: "free", RENT: "rent", BUY: "buy" };
      (best.offers || []).forEach(function (o) {
        var list = map[o && o.monetizationType];
        var name = o && o.package && o.package.clearName;
        if (list && name && lists[list].indexOf(name) < 0) lists[list].push(name);
      });
      /* "Netflix Standard with Ads" e "Amazon Prime Video with
         Ads" são o mesmo serviço com anúncio: se o plano sem
         anúncio já está na lista, a variante só polui. */
      Object.keys(lists).forEach(function (k) {
        lists[k] = lists[k].filter(function (name) {
          if (name.indexOf(" with Ads") < 0) return true;
          for (var i = 0; i < lists[k].length; i++) {
            var other = lists[k][i];
            if (other !== name && name.indexOf(other) === 0) return false;
          }
          return true;
        });
      });
      var bc2 = best.content || {};
      return { subscription: lists.subscription, free: lists.free, rent: lists.rent, buy: lists.buy,
        sourceUrl: bc2.fullPath ? "https://www.justwatch.com" + bc2.fullPath : null,
        fetchedAt: Date.now(), found: !!(lists.subscription.length || lists.free.length || lists.rent.length || lists.buy.length) };
    });
  }
  /* Classificação brasileira pelo JustWatch (sem chave): o mesmo nó
     identificado acima traz ageCertification no Brasil — testado ao
     vivo: Clube da Luta 16, Laranja Mecânica 16, Toy Story L, Cidade
     de Deus 16, Dark 16. É o segundo canal do multi-fonte: cobre quem
     não sincronizou o TMDB e os títulos que o TMDB não tem no Brasil.
     Não é perfeito sozinho (O Senhor dos Anéis volta 12, da edição
     de 2002, e A Chegada volta 10) — por isso, quando as fontes
     discordam, o TMDB vence pela regra da edição brasileira mais
     recente. Sem título identificado, volta null e nada é inventado. */
  function jwBrRating(item) {
    return jwFindTitle(item).then(function (best) {
      if (!best) return null;
      return mapBrCert((best.content || {}).ageCertification);
    }).catch(function () { return null; });
  }
  ACTIONS.getWatchProviders = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    var cacheKey = "watch:" + item.id;
    var cached = kvGet(cacheKey, 7 * 24 * 60 * 60 * 1000);
    if (cached && !args.force) { try { return JSON.parse(cached); } catch (e) { /* refetch */ } }
    var key = (loadDb().settings.tmdbApiKey || "").trim();
    var empty = { subscription: [], free: [], rent: [], buy: [], sourceUrl: null, fetchedAt: null, found: false };
    /* Canal 1 — TMDB (só com chave): o id do TMDB agora resolve pelo
       imdbId OU por título+ano, então títulos sem imdbId (importação em
       massa, cadastro manual) também passam por aqui. */
    var tmdbJob = Promise.resolve(null);
    if (key) {
      tmdbJob = tmdbResolve(item.kind, item.imdbId, item.originalTitle || item.title, item.year).then(function (ref) {
        if (!ref) return null;
        return tmdbFetch("/" + ref.media + "/" + ref.id + "/watch/providers", key).then(function (w) {
          var br = isRecord(w["results"]) ? w["results"]["BR"] : null;
          if (!br) return null;
          var names = function (list) { return (list || []).map(function (p) { return p["provider_name"]; }).filter(Boolean); };
          return { subscription: names(br["flatrate"]), free: names(br["free"]), rent: names(br["rent"]), buy: names(br["buy"]),
            sourceUrl: str(br["link"]), fetchedAt: Date.now(), found: !!(br["flatrate"] || br["free"] || br["rent"] || br["buy"]) };
        });
      }).catch(function () { return null; });
    }
    return tmdbJob.then(function (tmdbOut) {
      if (tmdbOut && tmdbOut.found) { kvPut(cacheKey, JSON.stringify(tmdbOut)); return tmdbOut; }
      /* Canal 2 — JustWatch (sem chave): cobre quem não sincronizou o
         TMDB e os títulos que o TMDB não tem no Brasil. */
      return jwWatchProviders(item).then(function (jwOut) {
        if (jwOut) { kvPut(cacheKey, JSON.stringify(jwOut)); return jwOut; }
        if (tmdbOut) { kvPut(cacheKey, JSON.stringify(tmdbOut)); return tmdbOut; }
        return empty;
      });
    }).catch(function () { return empty; });
  };

  /* ---------------- actions: classificação BR e preenchimentos ---------------- */
  /* Classificação brasileira multi-fonte (na Web: TMDB como canal
     principal, JustWatch só em https://localhost, e o terceiro
     canal Wikidata em lumiere-local-web-v24.js):
     - Canal 1, TMDB (só com chave): certificação BR da edição
       brasileira mais recente — é a fonte mais confiável e vence
       quando as fontes discordam (ex.: O Senhor dos Anéis: TMDB 14
       no relançamento de 2026, JustWatch 12 da edição de 2002).
     - Canal 2, JustWatch ageCertification (sem chave): cobre quem não
       sincronizou o TMDB e os títulos que o TMDB não tem no Brasil.
     - Concordam: vale o valor, fonte "tmdb+justwatch". Só um responde:
       vale ele, com a fonte registrada. Nenhum responde: null, sem
       carimbar N/C falso — sem selo é sem selo, honesto.
     Outras fontes foram testadas e descartadas: a Wikipédia em
     português não traz a classificação no infobox do filme; o
     AdoroCinema bloqueia a leitura fora do navegador; o Filmow
     devolve desafio do Cloudflare; o OMDb só traz a classificação
     dos EUA, que não é a brasileira — mapear uma na outra seria
     inventar. A fonte de cada selo fica registrada no marcador
     "brsrc:<id>" (kv), para o passe de preenchimento saber o que já
     foi conferido pelas duas fontes e o que ainda é legado. */
  function lxBrSource(item) {
    try {
      var raw = kvGet("brsrc:" + item.id, 3650 * 24 * 60 * 60 * 1000);
      if (!raw) return null;
      var m = JSON.parse(raw);
      return (m && typeof m.source === "string") ? m : null;
    } catch (e) { return null; }
  }
  function lxBrMark(item, rating, source) {
    try { kvPut("brsrc:" + item.id, JSON.stringify({ rating: rating, source: source, at: Date.now() })); } catch (e) { /* sem o marcador, o selo segue válido */ }
  }
  function multiBrRating(item) {
    return Promise.all([
      tmdbBrRating(item).catch(function () { return null; }),
      jwBrRating(item).catch(function () { return null; })
    ]).then(function (vals) {
      var t = vals[0], j = vals[1];
      if (t !== null && j !== null) {
        if (t === j) return { rating: t, source: "tmdb+justwatch" };
        return { rating: t, source: "tmdb" };
      }
      if (t !== null) return { rating: t, source: "tmdb" };
      if (j !== null) return { rating: j, source: "justwatch" };
      return null;
    });
  }
  ACTIONS.fetchBrRating = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    /* Manual livre NUNCA recebe classificação chutada (dev63) —
       nem pelo botão: o selo do manual só muda pela mão da
       pessoa no seletor. Sem selo, mostra nada (nunca número
       inventado, nunca N/C carimbado por chute). */
    if (item.manual) return { rating: item.ageRatingBr, state: item.ageRatingState, source: null };
    return multiBrRating(item).then(function (found) {
      if (found !== null) {
        item.ageRatingBr = found.rating; item.ageRatingState = "ok";
        lxBrMark(item, found.rating, found.source);
        saveDb();
        return { rating: found.rating, state: "ok", source: found.source };
      }
      item.ageRatingState = "notfound"; saveDb();
      return { rating: null, state: "notfound", source: null };
    });
  };
  ACTIONS.fillMissingBrRatings = function () {
    /* Passe multi-fonte, até 30 títulos por abertura:
       - primeiro os sem classificação (ageRatingBr null), incluindo
         os carimbados "unreleased"/"notfound" — um erro desses não
         pode ficar para sempre;
       - depois, com o orçamento que sobrar, os selos legados: títulos
         que já têm um número mas nunca foram conferidos pelas duas
         fontes (sem marcador "brsrc:"). É o caso do Daniel: selos
         carimbados por passes antigos do TMDB (ex.: O Senhor dos
         Anéis 12, da primeira edição) ficam errados para sempre se
         ninguém os re-checar. O re-cheque só troca o número quando o
         multi-fonte responde com um valor; sem resposta, o selo
         antigo fica como está — nunca se apaga um selo por falta de
         rede. Sem chave do TMDB, o JustWatch assume sozinho. */
    var all = loadDb().items;
    var missing = all.filter(function (r) { return !r.manual && r.ageRatingBr === null; }).slice(0, 30);
    var budget = 30 - missing.length;
    var legacy = budget > 0 ? all.filter(function (r) {
      return !r.manual && r.ageRatingBr !== null && !lxBrSource(r);
    }).slice(0, budget) : [];
    var filled = 0, rechecked = 0;
    var chain = Promise.resolve();
    missing.forEach(function (item) {
      chain = chain.then(function () {
        return multiBrRating(item).then(function (found) {
          if (found !== null) { item.ageRatingBr = found.rating; item.ageRatingState = "ok"; lxBrMark(item, found.rating, found.source); filled++; }
        });
      });
    });
    legacy.forEach(function (item) {
      chain = chain.then(function () {
        return multiBrRating(item).then(function (found) {
          if (found === null) return;
          rechecked++;
          if (found.rating !== item.ageRatingBr) { item.ageRatingBr = found.rating; filled++; }
          item.ageRatingState = "ok";
          lxBrMark(item, found.rating, found.source);
        });
      });
    });
    return chain.then(function () { saveDb(); return { filled: filled, tried: missing.length, rechecked: rechecked }; });
  };
  ACTIONS.fillMissingCountries = function () {
    var missing = loadDb().items.filter(function (r) { return !r.manual && r.imdbId && (!r.countries || !r.countries.length); }).slice(0, 15);
    var filled = 0;
    var chain = Promise.resolve();
    missing.forEach(function (item) {
      chain = chain.then(function () {
        return omdbById(item.imdbId).then(function (d) { if (d && d.countries.length) { item.countries = d.countries; filled++; } });
      });
    });
    return chain.then(function () { saveDb(); return { filled: filled, tried: missing.length }; });
  };
  ACTIONS.fillMissingAnimeTitles = function () {
    var missing = loadDb().items.filter(function (r) { return !r.manual && r.kind === "anime" && !r.titleJp; }).slice(0, 15);
    var filled = 0;
    var chain = Promise.resolve();
    missing.forEach(function (item) {
      chain = chain.then(function () {
        return kitsuSearch(item.originalTitle || item.title).then(function (k) {
          if (k && (k.titleEn || k.titleJp)) {
            filled++;
            if (k.titleEn) item.titleEn = k.titleEn;
            if (k.titleJp) item.titleJp = k.titleJp;
            if (k.score !== null && !item.scores.some(function (s) { return s.source === "Kitsu"; })) {
              item.scores.push({ source: "Kitsu", display: Math.round(k.score) + "%", normalized: Math.round(k.score) });
            }
          }
        });
      });
    });
    return chain.then(function () { saveDb(); return { filled: filled, tried: missing.length }; });
  };
  ACTIONS.getTrueOriginalTitle = function (args) {
    var item = findItem(args.itemId);
    if (!item) throw new Error("Título não encontrado.");
    if (item.trueOriginalTitle) return { title: item.trueOriginalTitle };
    return { title: item.originalTitle && item.originalTitle !== item.title ? item.originalTitle : null };
  };

  /* ---------------- actions: foto / arquivo (precisavam do servidor) ---------------- */
  ACTIONS.identifyFromPhoto = function () { return { guesses: [], suggestions: [] }; };
  ACTIONS.identifyFromFrames = function () { return { guesses: [], suggestions: [] }; };
  ACTIONS.extractTitlesFromFile = function (args) {
    var isText = /text|txt/i.test(args.mimeType || "") || /\.txt$/i.test(args.fileName || "");
    if (!isText) {
      return { titles: [], note: "Nesta versão web, a leitura automática funciona com arquivos de texto (.txt). PDF e quadrinhos (CBR/CBZ) precisavam do servidor." };
    }
    var text = "";
    try {
      var bin = atob(String(args.dataBase64).replace(/\s/g, ""));
      var bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      text = new TextDecoder("utf-8").decode(bytes);
    } catch (e) { return { titles: [], note: "Não consegui ler esse arquivo." }; }
    var titles = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.replace(/^[\s\-•*\d.)\]]+/, "").trim();
      if (!line || line.length > 160) return;
      var year = null;
      var m = line.match(/(.*?)[\s\-–—(]*((?:18|19|20)\d{2})\)?\s*$/);
      if (m) { year = parseInt(m[2], 10); line = m[1].trim(); }
      if (line) titles.push({ title: line, year: year, kind: "film" });
    });
    return { titles: titles, note: null };
  };

  /* ---------------- actions: episódios ---------------- */
  function progressMap(itemId) {
    var map = {};
    loadDb().episodes.forEach(function (e) { if (e.itemId === itemId) map[e.season + "x" + e.episode] = e; });
    return map;
  }
  function upsertEpisode(itemId, season, episode, patch) {
    var d = loadDb();
    var found = null;
    d.episodes.forEach(function (e) { if (e.itemId === itemId && e.season === season && e.episode === episode) found = e; });
    if (!found) { found = { itemId: itemId, season: season, episode: episode, epTitle: null, epTitleAlt: null, airdate: null, watched: false, watchedAt: null, rating: null }; d.episodes.push(found); }
    Object.assign(found, patch);
    saveDb();
    return found;
  }
  ACTIONS.getSeriesEpisodes = function (args) {
    var item = findItem(args.itemId);
    if (!item || !item.tvmazeId) return { available: false, seasons: [], nextEpisode: null };
    var pmap = progressMap(args.itemId);
    var sRatings = {};
    loadDb().seasonRatings.forEach(function (s) { if (s.itemId === args.itemId) sRatings[s.season] = s.rating; });
    return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/seasons").then(function (seasonsRaw) {
      if (!Array.isArray(seasonsRaw)) return { available: false, seasons: [], nextEpisode: null };
      var today = new Date().toISOString().slice(0, 10);
      var nextEpisode = null;
      var chain = Promise.resolve();
      var seasons = [];
      seasonsRaw.slice(0, 40).forEach(function (s) {
        if (!isRecord(s)) return;
        var sNum = num(s["number"]), sId = num(s["id"]);
        if (sNum === null || sId === null) return;
        chain = chain.then(function () {
          return fetchJson("https://api.tvmaze.com/seasons/" + sId + "/episodes").then(function (epsRaw) {
            if (!Array.isArray(epsRaw)) return;
            var episodes = [];
            epsRaw.forEach(function (e) {
              if (!isRecord(e)) return;
              var eNum = num(e["number"]);
              if (eNum === null) return;
              var airdate = str(e["airdate"]);
              var p = pmap[sNum + "x" + eNum];
              var originalName = str(e["name"]) || ("Episódio " + eNum);
              episodes.push({ number: eNum, name: originalName, nameOriginal: originalName, nameAlt: p ? (p.epTitleAlt || null) : null,
                airdate: airdate, rating: isRecord(e["rating"]) ? num(e["rating"]["average"]) : null,
                watched: p ? !!p.watched : false, personalRating: p ? (p.rating !== undefined ? p.rating : null) : null });
              if (airdate && airdate >= today && !nextEpisode) nextEpisode = { season: sNum, episode: eNum, name: str(e["name"]) || "", airdate: airdate };
            });
            if (episodes.length) seasons.push({ number: sNum, seasonRating: (sRatings[sNum] !== undefined ? sRatings[sNum] : null), episodes: episodes });
          }).catch(function () { return null; });
        });
      });
      return chain.then(function () {
        seasons.sort(function (a, b) { return a.number - b.number; });
        return { available: true, seasons: seasons, nextEpisode: nextEpisode };
      });
    }).catch(function () { return { available: false, seasons: [], nextEpisode: null }; });
  };
  ACTIONS.setEpisodeState = function (args) {
    var patch = {};
    if (args.epTitle !== undefined && args.epTitle !== null) patch.epTitle = args.epTitle;
    if (args.airdate !== undefined && args.airdate !== null) patch.airdate = args.airdate;
    if (args.watched !== undefined) { patch.watched = args.watched; patch.watchedAt = args.watched ? Date.now() : null; }
    if (args.rating !== undefined) patch.rating = args.rating;
    upsertEpisode(args.itemId, args.season, args.episode, patch);
    return { ok: true };
  };
  ACTIONS.setSeasonWatched = function (args) {
    var item = findItem(args.itemId);
    if (!item || !item.tvmazeId) return { ok: true };
    return fetchJson("https://api.tvmaze.com/shows/" + item.tvmazeId + "/seasons").then(function (seasonsRaw) {
      var sId = null;
      if (Array.isArray(seasonsRaw)) seasonsRaw.forEach(function (s) { if (isRecord(s) && num(s["number"]) === args.season) sId = num(s["id"]); });
      if (sId === null) return { ok: true };
      return fetchJson("https://api.tvmaze.com/seasons/" + sId + "/episodes").then(function (epsRaw) {
        if (Array.isArray(epsRaw)) {
          epsRaw.forEach(function (e) {
            if (!isRecord(e)) return;
            var eNum = num(e["number"]); if (eNum === null) return;
            upsertEpisode(args.itemId, args.season, eNum, { epTitle: str(e["name"]), airdate: str(e["airdate"]), watched: args.watched, watchedAt: args.watched ? Date.now() : null });
          });
        }
        return { ok: true };
      }).catch(function () { return { ok: true }; });
    }).catch(function () { return { ok: true }; });
  };
  ACTIONS.setSeasonRating = function (args) {
    var d = loadDb();
    var found = null;
    d.seasonRatings.forEach(function (s) { if (s.itemId === args.itemId && s.season === args.season) found = s; });
    if (found) found.rating = args.rating;
    else d.seasonRatings.push({ itemId: args.itemId, season: args.season, rating: args.rating });
    saveDb();
    return { ok: true };
  };

  /* ---------------- actions: estatísticas ---------------- */
  ACTIONS.getStats = function (args) {
    var d = loadDb();
    var allItems = d.items;
    var byId = {};
    allItems.forEach(function (i) { byId[i.id] = i; });
    var watchedEps = d.episodes.filter(function (e) { return e.watched; });
    function localDateOf(ts) { return new Date(ts - args.tzOffsetMinutes * 60000).toISOString().slice(0, 10); }
    var events = [], concluded = [];
    allItems.forEach(function (it) {
      if (it.kind === "film" && it.status === "watched" && it.watchedDate) {
        events.push({ date: it.watchedDate, minutes: it.runtimeMin || 0, kind: "film", itemId: it.id, episode: false });
      }
      if (it.kind !== "film" && it.status === "watched" && it.watchedDate) {
        concluded.push({ date: it.watchedDate, minutes: 0, kind: it.kind, itemId: it.id, episode: false });
      }
    });
    watchedEps.forEach(function (e) {
      var it = byId[e.itemId];
      if (!it || it.kind === "film") return;
      events.push({ date: e.watchedAt ? localDateOf(e.watchedAt) : it.watchedDate, minutes: it.runtimeMin || 0, kind: it.kind, itemId: it.id, episode: true });
    });
    var parts = args.todayLocal.split("-").map(Number);
    var ty = parts[0], tm = parts[1], td = parts[2];
    var todayUtc = Date.UTC(ty, tm - 1, td);
    var dow = (new Date(todayUtc).getUTCDay() + 6) % 7;
    var iso = function (t) { return new Date(t).toISOString().slice(0, 10); };
    var weekStart = iso(todayUtc - dow * 86400000), weekEnd = iso(todayUtc + (6 - dow) * 86400000);
    var monthStart = args.todayLocal.slice(0, 7) + "-01", monthEnd = iso(Date.UTC(ty, tm, 0));
    function periodOf(inRange, allTime) {
      var p = { minutes: 0, films: 0, series: 0, anime: 0, episodes: 0 };
      var titles = {};
      events.forEach(function (ev) {
        if (!allTime && (ev.date === null || !inRange(ev.date))) return;
        p.minutes += ev.minutes;
        if (ev.episode) p.episodes++;
        titles[ev.kind + ":" + ev.itemId] = true;
      });
      concluded.forEach(function (ev) {
        if (!allTime && (ev.date === null || !inRange(ev.date))) return;
        titles[ev.kind + ":" + ev.itemId] = true;
      });
      Object.keys(titles).forEach(function (t) {
        var k = t.split(":")[0];
        if (k === "film") p.films++; else if (k === "series") p.series++; else p.anime++;
      });
      return p;
    }
    var inY = function (y) { return function (dd) { return dd >= y + "-01-01" && dd <= y + "-12-31"; }; };
    var week = periodOf(function (x) { return x >= weekStart && x <= weekEnd; }, false);
    var month = periodOf(function (x) { return x >= monthStart && x <= monthEnd; }, false);
    var year = periodOf(inY(ty), false);
    var allTime = periodOf(function () { return true; }, true);
    var epItemIds = {};
    watchedEps.forEach(function (e) { epItemIds[e.itemId] = true; });
    var universe = allItems.filter(function (i) { return i.status === "watched" || (i.kind !== "film" && epItemIds[i.id]); });
    var genreCounts = {};
    universe.forEach(function (i) { (i.genres || []).forEach(function (g) { genreCounts[g] = (genreCounts[g] || 0) + 1; }); });
    var genreSorted = Object.keys(genreCounts).map(function (g) { return { genre: g, count: genreCounts[g] }; });
    var genresMost = genreSorted.slice().sort(function (a, b) { return b.count - a.count || a.genre.localeCompare(b.genre); }).slice(0, 3);
    var mostNames = {}; genresMost.forEach(function (g) { mostNames[g.genre] = true; });
    var genresLeast = genreSorted.length > 3
      ? genreSorted.slice().sort(function (a, b) { return a.count - b.count || a.genre.localeCompare(b.genre); }).filter(function (g) { return !mostNames[g.genre]; }).slice(0, 3) : [];
    var dirMap = {};
    universe.forEach(function (i) {
      if (!i.director || i.personalRating === null || i.personalRating === undefined) return;
      i.director.split(",").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (name) {
        var cur = dirMap[name] || { sum: 0, count: 0 };
        cur.sum += i.personalRating; cur.count++; dirMap[name] = cur;
      });
    });
    var dirList = Object.keys(dirMap).map(function (name) { return { name: name, avg: Math.round((dirMap[name].sum / dirMap[name].count) * 10) / 10, count: dirMap[name].count }; });
    var directorsMostLiked = dirList.slice().sort(function (a, b) { return b.avg - a.avg || b.count - a.count; }).slice(0, 3);
    var likedNames = {}; directorsMostLiked.forEach(function (x) { likedNames[x.name] = true; });
    var directorsLeastLiked = dirList.length > 1
      ? dirList.slice().sort(function (a, b) { return a.avg - b.avg || b.count - a.count; }).filter(function (x) { return !likedNames[x.name]; }).slice(0, 3) : [];
    var topRated = universe.filter(function (i) { return i.personalRating !== null && i.personalRating !== undefined; })
      .sort(function (a, b) { return (b.personalRating - a.personalRating) || ((b.year || 0) - (a.year || 0)); }).slice(0, 5)
      .map(function (i) { return { id: i.id, title: i.title, year: i.year, rating: i.personalRating, posterUrl: i.posterUrl, kind: i.kind }; });
    var profile = null;
    if (universe.length > 0) {
      var countries = {};
      universe.forEach(function (i) { (i.countries || []).forEach(function (c) { countries[c] = true; }); });
      var countryCount = Object.keys(countries).length;
      var years = universe.map(function (i) { return i.year; }).filter(function (y) { return y !== null && y !== undefined; });
      var avgYear = years.length ? years.reduce(function (a, b) { return a + b; }, 0) / years.length : null;
      var animeShare = universe.filter(function (i) { return i.kind === "anime"; }).length / universe.length;
      var topGenre = genresMost.length ? genresMost[0].genre : null;
      var dirCounts = {};
      universe.forEach(function (i) {
        if (!i.director) return;
        i.director.split(",").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (name) { dirCounts[name] = (dirCounts[name] || 0) + 1; });
      });
      var topDirectorEntry = Object.keys(dirCounts).map(function (k) { return [k, dirCounts[k]]; }).sort(function (a, b) { return b[1] - a[1]; })[0];
      var genreTitles = { "Drama": "Cinéfilo dos grandes dramas", "Comedy": "Cinéfilo do riso solto", "Horror": "Cinéfilo do escuro",
        "Sci-Fi": "Cinéfilo de outros mundos", "Animation": "Cinéfilo dos mundos desenhados", "Romance": "Cinéfilo dos grandes amores",
        "Action": "Cinéfilo da adrenalina", "Crime": "Cinéfilo do submundo", "Documentary": "Cinéfilo do real", "Thriller": "Cinéfilo da tensão" };
      var ptitle = "Cinéfilo eclético";
      if (allTime.episodes >= 200) ptitle = "Maratonista de respeito";
      else if (countryCount >= 10) ptitle = "Explorador de cinemas do mundo";
      else if (avgYear !== null && avgYear <= 1979) ptitle = "Guardião dos clássicos";
      else if (animeShare >= 0.4) ptitle = "Devoto do anime";
      else if (topGenre && genreTitles[topGenre]) ptitle = genreTitles[topGenre];
      var hours = Math.round((allTime.minutes / 60) * 10) / 10;
      var facts = [hours + " horas de tela e " + universe.length + " " + (universe.length === 1 ? "título assistido" : "títulos assistidos")];
      if (topGenre) facts.push("seu gênero de cabeceira é " + topGenre);
      if (countryCount >= 3) facts.push("obras de " + countryCount + " países já passaram por você");
      if (topDirectorEntry && topDirectorEntry[1] >= 2) facts.push("quem mais aparece na sua tela é " + topDirectorEntry[0] + " (" + topDirectorEntry[1] + " títulos)");
      profile = { title: ptitle, blurb: facts.join(" · ") + "." };
    }
    var wIn = inY(args.wrappedYear);
    var wEvents = events.filter(function (e) { return e.date !== null && wIn(e.date); });
    var wPeriod = periodOf(wIn, false);
    var wItemIds = {};
    wEvents.forEach(function (e) { wItemIds[e.itemId] = true; });
    concluded.forEach(function (e) { if (e.date !== null && wIn(e.date)) wItemIds[e.itemId] = true; });
    var wGenreCounts = {}, wDirCounts = {};
    Object.keys(wItemIds).forEach(function (id) {
      var it = byId[id]; if (!it) return;
      (it.genres || []).forEach(function (g) { wGenreCounts[g] = (wGenreCounts[g] || 0) + 1; });
      if (it.director) it.director.split(",").map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (name) { wDirCounts[name] = (wDirCounts[name] || 0) + 1; });
    });
    var monthMinutes = {};
    wEvents.forEach(function (e) { if (!e.date) return; var m = Number(e.date.slice(5, 7)); monthMinutes[m] = (monthMinutes[m] || 0) + e.minutes; });
    var bestMonthEntry = Object.keys(monthMinutes).map(function (k) { return [Number(k), monthMinutes[k]]; }).sort(function (a, b) { return b[1] - a[1]; })[0];
    var wRated = Object.keys(wItemIds).map(function (id) { return byId[id]; }).filter(function (i) { return i && i.personalRating !== null && i.personalRating !== undefined; });
    var wrapped = {
      year: args.wrappedYear, minutes: wPeriod.minutes, films: wPeriod.films, series: wPeriod.series, anime: wPeriod.anime,
      episodes: wPeriod.episodes,
      topGenre: Object.keys(wGenreCounts).map(function (k) { return [k, wGenreCounts[k]]; }).sort(function (a, b) { return b[1] - a[1]; })[0]?.[0] ?? null,
      topDirector: Object.keys(wDirCounts).map(function (k) { return [k, wDirCounts[k]]; }).sort(function (a, b) { return b[1] - a[1]; })[0]?.[0] ?? null,
      bestMonth: bestMonthEntry ? { month: bestMonthEntry[0], minutes: bestMonthEntry[1] } : null,
      ratedCount: wRated.length,
      avgRating: wRated.length ? Math.round((wRated.reduce(function (a, i) { return a + i.personalRating; }, 0) / wRated.length) * 10) / 10 : null,
      topRated: wRated.slice().sort(function (a, b) { return b.personalRating - a.personalRating; }).slice(0, 3)
        .map(function (i) { return { id: i.id, title: i.title, rating: i.personalRating }; })
    };
    return { week: week, month: month, year: year, allTime: allTime, genresMost: genresMost, genresLeast: genresLeast,
      directorsMostLiked: directorsMostLiked, directorsLeastLiked: directorsLeastLiked, topRated: topRated, profile: profile, wrapped: wrapped };
  };

  /* ---------------- transporte: responde "./actions" localmente ---------------- */
  /* Título cuja ficha está aberta: as leituras da ficha (mídia, elenco,
     episódios…) chegam com itemId, e a seção de sugestões externas
     desenhada mais abaixo usa isto para saber de quem são as sugestões. */
  var lxDetailItemId = 0;
  var LX_DETAIL_ACTIONS = { getTitleMedia: 1, getCast: 1, getBackdrop: 1, getSeriesEpisodes: 1, getWatchProviders: 1, getAnimeInfo: 1, getExternalSuggestions: 1 };
  function handleActionCall(bodyText) {
    var body;
    try { body = JSON.parse(bodyText); } catch (e) { return { error: "Pedido inválido." }; }
    var name = body && body.action;
    var args = (body && body.args) || {};
    if (args && typeof args.itemId === "number" && LX_DETAIL_ACTIONS[name]) lxDetailItemId = args.itemId;
    var fn = ACTIONS[name];
    if (!fn) return Promise.resolve({ error: "Ação indisponível nesta versão: " + String(name) });
    return Promise.resolve().then(function () { return fn(args); })
      .then(function (data) { return { data: data === undefined ? {} : data }; })
      .catch(function (err) { return { error: err && err.message ? String(err.message) : "Erro inesperado." }; });
  }
  window.fetch = function (input, init) {
    var url = "";
    var method = "GET";
    try {
      if (typeof input === "string") { url = input; }
      else if (input && typeof input.url === "string") { url = input.url; method = input.method || "GET"; }
      if (init && init.method) method = init.method;
    } catch (e) { url = ""; }
    var isActions = false;
    try {
      var u = new URL(url, window.location.href);
      isActions = method.toUpperCase() === "POST" && /\/actions$/.test(u.pathname);
    } catch (e) { isActions = false; }
    if (!isActions) return realFetch(input, init);
    var bodyText = init && typeof init.body === "string" ? init.body : "{}";
    return handleActionCall(bodyText).then(function (payload) {
      return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
    });
  };
  /* Ajustes que só existem porque isto é a versão web (o app continua
     intocado):
     1) O botão da câmera some da busca: identificar título por foto ou
        vídeo não funciona no navegador — é recurso da versão APK.
     2) Na ficha de um título, o campo de notas é uma área de texto de
        altura fixa (até 8 linhas): no toque, o gesto que começa sobre
        ele não rola a ficha — a página "trava" nas notas e não desce
        até o fim. A tentativa anterior era só CSS (field-sizing), que
        nem todo navegador de celular entende. Agora o campo cresce com
        o texto por script (altura = conteúdo, sem rolagem interna) e,
        fora da edição, um arrastar vertical sobre o campo é repassado
        para a rolagem da ficha.
     3) O microfone (busca por voz e ditado das notas) falhava em todas
        as áreas por dois motivos somados. Primeiro: cada toque no botão
        criava uma sessão nova de reconhecimento de voz sem encerrar a
        anterior — as sessões brigavam entre si e os avisos de fim/erro
        de uma apagavam a luz da outra, e no segundo toque o botão
        piscava fora de sincronia. Segundo: o reconhecimento do
        navegador encerra sozinho depois de poucos segundos de silêncio
        ("no-speech") ou numa oscilação do serviço de voz ("network"),
        e o app entende qualquer fim/erro como "desligou" — a pessoa
        mal tinha começado a falar e o microfone já tinha morrido. O
        reconhecimento passa a ser uma sessão só e resistente: tocar de
        novo com uma sessão ativa encerra a que está ouvindo
        (liga/desliga de verdade), e os fins passageiros reabrem a
        escuta por dentro, sem apagar a luz do botão, até vir um
        resultado, um erro de permissão ou acabarem as tentativas.
     (As seções que a camada antiga injetava — sugestões fora da
     lista e "Atualizações" — saíram: o app do pacote dev69 já tem as
     duas nativas, com prévia clicável, bios e a ação
     checkApkUpdate. Injetar de novo duplicaria a interface.) */
  try {
    var st = document.createElement("style");
    st.textContent =
      'button[aria-label^="Identificar pela câmera"],button[aria-label^="Identify by camera"]{display:none!important}' +
      '.detail-open textarea[name="notes"]{max-height:none;overflow:hidden;touch-action:pan-y}';
    (document.head || document.documentElement).appendChild(st);
  } catch (e) { /* sem o estilo, o app segue como está */ }
  /* Reconhecimento de voz: sessão única e resistente (item 3 acima).
     O app usa só a superfície clássica — lang, interimResults,
     onresult/onend/onerror e start() — então a sessão entregue a ele é
     uma fachada fina sobre sessões nativas descartáveis: cada retomada
     usa uma sessão nativa nova (a antiga já encerrou), e o app só
     recebe o fim quando a escuta acaba de verdade. */
  try {
    ["SpeechRecognition", "webkitSpeechRecognition"].forEach(function (prop) {
      var Native = window[prop];
      if (typeof Native !== "function" || Native.__lumiereVoice) return;
      var activeVoice = null;
      function VoiceSession() {
        var self = this;
        self.lang = "";
        self.interimResults = false;
        self.continuous = false;
        self.maxAlternatives = 1;
        self.onresult = null;
        self.onend = null;
        self.onerror = null;
        self.onstart = null;
        var native = null, running = false, wantOn = false, gotResult = false;
        var retries = 0, startedAt = 0, endSent = false, pendingRestart = false;
        var listeners = {};
        function emit(name, ev) {
          var fn = self["on" + name];
          if (typeof fn === "function") { try { fn(ev); } catch (e) { /* handler do app */ } }
          (listeners[name] || []).slice().forEach(function (f) { try { f(ev); } catch (e) { /* handler do app */ } });
        }
        function finish(ev, isError) {
          if (endSent) return;
          endSent = true; wantOn = false; running = false; pendingRestart = false;
          if (activeVoice === self) activeVoice = null;
          if (isError) emit("error", ev);
          emit("end", ev);
        }
        function arm() {
          native = new Native();
          native.lang = self.lang || "pt-BR";
          native.interimResults = !!self.interimResults;
          native.continuous = false;
          try { native.maxAlternatives = self.maxAlternatives || 1; } catch (e) { /* nem todo navegador aceita */ }
          native.onresult = function (ev) { gotResult = true; emit("result", ev); };
          native.onerror = function (ev) {
            var code = ev && ev.error ? String(ev.error) : "";
            /* Silêncio curto ou oscilação do serviço de voz não são o
               fim da escuta: marca a retomada e espera o "end" que o
               navegador manda logo depois do erro. Permissão negada e
               os demais erros encerram na hora — não adianta insistir. */
            if (wantOn && !gotResult && (code === "no-speech" || code === "network") && retries < 4 && Date.now() - startedAt < 45000) {
              retries++; pendingRestart = true;
              return;
            }
            if (code === "aborted") { finish(ev, false); return; }
            finish(ev, true);
          };
          native.onend = function () {
            running = false;
            if (pendingRestart && wantOn && !endSent) {
              pendingRestart = false;
              setTimeout(function () { if (wantOn && !endSent) launch(); }, 250);
              return;
            }
            if (!endSent) finish(null, false);
          };
          native.onstart = function () { emit("start", null); };
        }
        function launch() {
          arm();
          running = true;
          try { native.start(); } catch (e) {
            running = false;
            if (wantOn && !gotResult && retries < 4) { retries++; setTimeout(function () { if (wantOn && !endSent) launch(); }, 300); return; }
            finish(null, false);
          }
        }
        self.start = function () {
          if (activeVoice && activeVoice !== self) {
            /* Segundo toque, em qualquer área: desliga a sessão que
               está ouvindo em vez de abrir outra por cima dela. O
               "end" da sessão antiga é quem apaga a luz do botão. */
            try { activeVoice.stop(); } catch (e) { /* já acabou */ }
            return;
          }
          if (running || wantOn) return;
          activeVoice = self;
          wantOn = true; gotResult = false; retries = 0; endSent = false; pendingRestart = false;
          startedAt = Date.now();
          launch();
        };
        self.stop = function () {
          wantOn = false; pendingRestart = false;
          if (native && running) { try { native.stop(); } catch (e) { finish(null, false); } }
          else finish(null, false);
          if (activeVoice === self) activeVoice = null;
        };
        self.abort = function () {
          wantOn = false; pendingRestart = false;
          if (native) { try { native.abort(); } catch (e) { /* já acabou */ } }
          finish(null, false);
          if (activeVoice === self) activeVoice = null;
        };
        self.addEventListener = function (name, fn) {
          if (typeof fn !== "function") return;
          (listeners[name] = listeners[name] || []).push(fn);
        };
        self.removeEventListener = function (name, fn) {
          var arr = listeners[name] || [];
          var i = arr.indexOf(fn);
          if (i >= 0) arr.splice(i, 1);
        };
      }
      VoiceSession.__lumiereVoice = true;
      window[prop] = VoiceSession;
    });
  } catch (e) { /* sem o envoltório, a voz segue como o navegador dá */ }
  /* Campo de notas: cresce com o texto e não prende a rolagem (item 2). */
  try {
    var notesSel = '.detail-open textarea[name="notes"]';
    function growNotes(ta) {
      if (!ta) return;
      ta.style.height = "auto";
      ta.style.height = ta.scrollHeight + "px";
    }
    document.addEventListener("input", function (e) {
      if (e.target && e.target.matches && e.target.matches(notesSel)) growNotes(e.target);
    }, true);
    /* A ditadura por voz e a abertura da ficha mudam o texto sem evento
       de digitação: a conferência periódica mantém a altura certa. */
    setInterval(function () { growNotes(document.querySelector(notesSel)); }, 600);
    var noteDrag = null;
    document.addEventListener("touchstart", function (e) {
      noteDrag = null;
      if (!e.touches || e.touches.length !== 1) return;
      var ta = e.target && e.target.closest ? e.target.closest(notesSel) : null;
      if (!ta || document.activeElement === ta) return;
      var sc = ta.closest(".detail-open");
      if (!sc) return;
      noteDrag = { y: e.touches[0].clientY, top: sc.scrollTop, sc: sc, moved: false };
    }, { passive: true });
    document.addEventListener("touchmove", function (e) {
      if (!noteDrag || !e.touches || e.touches.length !== 1) return;
      var dy = noteDrag.y - e.touches[0].clientY;
      if (!noteDrag.moved && Math.abs(dy) < 6) return;
      noteDrag.moved = true;
      noteDrag.sc.scrollTop = noteDrag.top + dy;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    document.addEventListener("touchend", function () {
      if (noteDrag && noteDrag.moved) { var d = noteDrag; setTimeout(function () { if (noteDrag === d) noteDrag = null; }, 400); }
      else noteDrag = null;
    }, { passive: true });
    document.addEventListener("click", function (e) {
      /* O toque que virou rolagem não pode terminar abrindo o teclado. */
      if (noteDrag && noteDrag.moved) { e.preventDefault(); e.stopPropagation(); noteDrag = null; }
    }, true);
  } catch (e) { /* sem o ajuste, a ficha segue como está */ }
  /* Barrinha "Busca pronta" some sozinha (porte da correção da
     original, commit 8a527ece): o app compilado não tem o
     temporizador, então a camada local observa o DOM e dispensa a
     barrinha depois de 6 s, ou ao trocar de aba. Só valem os
     avisos de trabalho concluído; os que esperam uma decisão
     (importação para revisar, backup a enviar) e os de trabalho
     em andamento nunca são tocados.
     - "Busca pronta: N resultados" e "Importação concluída": o X
       faz exatamente o mesmo que o sumiço automático da
       original, então o clique é fiel.
     - "Busca pronta: N títulos encontrados" (importação em massa
       detectada): o X apagaria o trabalho e a revisão se
       perderia — na original o sumiço estaciona o trabalho para
       revisar na próxima abertura. Aqui a barrinha só é
       escondida: o trabalho continua salvo (saveJob/listJobs) e
       a revisão volta a ser oferecida na próxima abertura. */
  try {
    var tnTimer = null, tnBar = null, tnText = "";
    function tnFindBar() {
      try { return document.querySelector("div.fixed.inset-x-0.top-0.z-40"); } catch (e) { return null; }
    }
    function tnKind(text) {
      if (!text) return null;
      if (text.indexOf("resultados para") >= 0 || text.indexOf("results for") >= 0) return "search";
      if (text.indexOf("Importação concluída") >= 0 || text.indexOf("Import finished") >= 0) return "import";
      if (text.indexOf("títulos encontrados") >= 0 || text.indexOf("titles found") >= 0) return "bulk";
      return null;
    }
    function tnDismiss(bar, kind) {
      try {
        if (kind === "bulk") { bar.style.display = "none"; return; }
        var btn = bar.querySelector('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]');
        if (btn) btn.click();
      } catch (e) { /* a barrinha segue até o X */ }
    }
    function tnScan() {
      try {
        var bar = tnFindBar();
        if (!bar) { tnBar = null; tnText = ""; return; }
        var text = bar.textContent || "";
        var kind = tnKind(text);
        if (!kind) { if (tnTimer !== null) { clearTimeout(tnTimer); tnTimer = null; } tnBar = bar; tnText = text; return; }
        if (bar !== tnBar || text !== tnText) {
          if (tnTimer !== null) clearTimeout(tnTimer);
          tnBar = bar; tnText = text;
          tnTimer = setTimeout(function () { tnTimer = null; tnDismiss(bar, kind); }, 6000);
        }
      } catch (e) { /* sem o sumiço, a barrinha segue como está */ }
    }
    document.addEventListener("click", function (e) {
      /* Trocar de aba é deixar a busca para trás: a barrinha vai
         junto, em vez de acompanhar a pessoa pelo app. */
      try {
        if (!e.target || !e.target.closest || !e.target.closest("nav")) return;
        var bar = tnFindBar();
        if (!bar) return;
        var kind = tnKind(bar.textContent || "");
        if (kind === "search" || kind === "bulk") { if (tnTimer !== null) { clearTimeout(tnTimer); tnTimer = null; } tnDismiss(bar, kind); }
      } catch (err) { /* a barrinha segue até o X */ }
    }, true);
    if (typeof MutationObserver !== "undefined") {
      var tnObs = new MutationObserver(function () { tnScan(); });
      tnObs.observe(document.documentElement || document.body, { childList: true, subtree: true, characterData: true });
    }
    setInterval(tnScan, 700);
  } catch (e) { /* sem o sumiço, a barrinha segue como está */ }
  loadDb();
  /* =====================================================================
     Web v24 — acréscimos portados do pacote dev69 + banco (parte portátil)
     ---------------------------------------------------------------------
     Fonte: apk/scripts/apk-layer-extra.js (dev69 + banco
     dev59/dev60), com os cortes
     só-APK do gerador (web/scripts/build-web-layer.js): sem plugin
     de microfone, sem Gemini/foto/arquivo no aparelho, sem backup
     em pasta nativa, sem Drive OAuth (e sem nenhum client ID),
     sem botão voltar do Android, sem haptics de plugin. O que
     fica é o comportamento inteiro que roda num navegador:
     busca quiet/estática, BR ao adicionar, coleções, importar,
     herói/onboarding, sons V6 embutidos, notificações, arte e
     mídia sem chave, estatísticas por abas e o cartão de sons/
     duração nos Ajustes. Nada disto toca no código do app.
     ===================================================================== */

  /* Superfície do banco (dev61), versão Web: "web" (★ cerca de
     20 MB baixados para este navegador), para a etapa do banco
     no onboarding dizer o peso certo — nunca o peso do APK. */
  try { window.__lxDbSurface = "web"; window.__lxLayerBuild = "1.0.3"; } catch (e) { /* sem a marca, o app lê a bandeira __LUMIERE_WEB__ */ }

  /* ---- armazenamento da camada Web (preferências da camada, fora
     do settings): sons, duração da notificação, estado das
     coleções. Chave própria da Web — sobrevive ao reset do app
     (que zera só o banco do catálogo), como no APK. ---- */
  var LX_WEB_STORE_KEY = "lumiere-web-layer-v1";
  function lxWebStore() {
    try { var raw = window.localStorage.getItem(LX_WEB_STORE_KEY); var o = raw ? JSON.parse(raw) : {}; return isRecord(o) ? o : {}; } catch (e) { return {}; }
  }
  function lxWebSet(k, v) { try { var o = lxWebStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; window.localStorage.setItem(LX_WEB_STORE_KEY, JSON.stringify(o)); } catch (e) { /* sem guardar, a preferência volta ao padrão */ } }
  function lxWebGet(k) { return lxWebStore()[k]; }

  /* ---- Agendador coalescido (2026-12-09, 4ª rodada — busca travando) ----
     Nove observadores de mutação no body inteiro, cada um varrendo o
     DOM a cada lote de mutações, mais intervalos de 350–1000 ms: ao
     digitar na busca, cada tecla redesenha as sugestões e dispara
     todos eles de uma vez — e algumas varreduras MEXEM no DOM
     (trocar texto, anexar barra), o que dispara os observadores de
     novo. É a tempestade que congelava o app até crachar. Daqui em
     diante nenhuma varredura roda dentro do callback do observador:
     tudo passa por aqui, que junta os chamados e roda no máximo uma
     vez por janela. O herói do pôster NÃO passa por aqui — ele
     precisa ver o detalhe no mesmo quadro em que monta, e a varredura
     dele é só um querySelector barato. */
  var LX_SOON_TIMERS = {};
  function lxSoon(key, fn, ms) {
    try {
      if (LX_SOON_TIMERS[key]) return;
      LX_SOON_TIMERS[key] = setTimeout(function () {
        LX_SOON_TIMERS[key] = null;
        try { fn(); } catch (e) { /* a varredura segue no próximo intervalo */ }
      }, ms || 150);
    } catch (e) { try { fn(); } catch (e2) {} }
  }

  /* Microfone na Web: sem plugin nativo — vale o SpeechRecognition
     do navegador com o envoltório resistente da v19 (sessão única,
     retomadas de no-speech/network). Onde o navegador não tem
     reconhecimento de voz (ex.: Safari antigo), o botão segue o
     comportamento do próprio app. O som e o estado abaixo são os
     mesmos do pacote dev69. */
  /* ---- Som e estado do microfone (2026-12-09) ----
     Daniel: ao clicar no microfone, quer SENTIR que está mandando
     áudio — um som curto — e ver o ícone mudar enquanto ouve, para
     um simbolozinho de stop, tocando de novo para parar.
     O app já tem um estado "ouvindo" (aria-pressed=true e o botão
     fica vermelho), mas o ícone continua o microfone: nada diz
     "toque para parar". A camada observa os dois botões de voz do
     app ("Buscar por voz" na busca e "Ditar nota por voz" nas notas)
     e, enquanto ouvem:
     - o desenho do microfone some e aparece um quadrado de stop
       (só CSS, classe lx-mic-listening — o React redesenha o botão
       e a classe é recolocada pelo scanner, sem mexer no SVG dele);
     - o rótulo vira "Parar de ouvir" (o segundo toque já para a
       sessão no próprio app);
     - toca o som microfone.mp3 (corda dedilhada + piano, orgânico,
       no estilo da v2 dos outros sons) ao começar a ouvir e, mais
       baixo, ao parar.
     O som é o microfone.mp3 da V6, embutido em data URI nesta
     camada (ver LX_SOUND_DATA); sem ele, o microfone segue
     funcionando sem som. Diagnóstico:
     window.__lxMicUi {scan, play} e window.__lxMicState. */
  /* Rota pela central de sons V6 (abaixo): o microfone respeita
     Ajustes → Sons como os outros 5 sons (antes tocava sempre). */
  function lxPlayMicSound(vol) {
    /* vol é um multiplicador do volume do som (1 ao começar a ouvir,
       0,45 ao parar/enviar): o volume-base é o da v7 (0,6). */
    try {
      var base = (LX_SOUND_DEFS.microfone && typeof LX_SOUND_DEFS.microfone.vol === "number") ? LX_SOUND_DEFS.microfone.vol : 1;
      lxPlaySound("microfone", base * (typeof vol === "number" ? vol : 1));
    } catch (e) { /* sem som, o microfone segue */ }
  }
  var LX_MIC_CSS_DONE = false;
  function lxMicCss() {
    if (LX_MIC_CSS_DONE) return;
    try {
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.textContent = ".lx-mic-listening svg{display:none!important}"
        + ".lx-mic-listening{position:relative;display:inline-flex!important;align-items:center;justify-content:center;animation:lx-mic-pulse 1.4s ease-in-out infinite}"
        + ".lx-mic-listening::after{content:\"\";display:block;width:13px;height:13px;border-radius:3px;background:currentColor}"
        + "@keyframes lx-mic-pulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.45)}50%{box-shadow:0 0 0 7px rgba(239,68,68,0)}}";
      document.head.appendChild(st);
      LX_MIC_CSS_DONE = true;
    } catch (e) { /* sem o CSS, o botão segue vermelho como antes */ }
  }
  function lxMicScan() {
    try {
      if (typeof document === "undefined" || !document.querySelectorAll) return;
      lxMicCss();
      var btns = document.querySelectorAll('button[aria-label="Buscar por voz"], button[aria-label="Ditar nota por voz"], button[aria-label="Parar de ouvir"]');
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        var listening = false, was = false, origLabel = "";
        try { listening = b.getAttribute && b.getAttribute("aria-pressed") === "true"; } catch (e) { listening = false; }
        try { was = b.getAttribute && b.getAttribute("data-lx-mic") === "on"; } catch (e) { was = false; }
        try { origLabel = (b.getAttribute && b.getAttribute("data-lx-mic-label")) || ""; } catch (e) { origLabel = ""; }
        if (listening && !was) {
          try {
            if (!origLabel) { origLabel = b.getAttribute("aria-label") || "Buscar por voz"; b.setAttribute("data-lx-mic-label", origLabel); }
            b.setAttribute("data-lx-mic", "on");
            b.setAttribute("aria-label", "Parar de ouvir");
            if (b.classList) b.classList.add("lx-mic-listening");
          } catch (e) { /* o botão segue vermelho como antes */ }
          lxPlayMicSound(1);
          lxHaptic("tap");
        } else if (!listening && was) {
          try {
            b.setAttribute("data-lx-mic", "off");
            if (origLabel) b.setAttribute("aria-label", origLabel);
            if (b.classList) b.classList.remove("lx-mic-listening");
          } catch (e) { /* o botão segue como antes */ }
          lxPlayMicSound(0.45);
          lxHaptic("tap");
        }
      }
    } catch (e) { /* sem o scanner, o botão segue vermelho como antes */ }
  }
  window.__lxMicUi = { scan: lxMicScan, play: lxPlayMicSound };
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxMicObs = new MutationObserver(function () { lxSoon("mic", lxMicScan, 150); });
      lxMicObs.observe(document.body, { attributes: true, childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, vale o intervalo abaixo */ }
  try { setInterval(function () { lxMicScan(); }, 400); } catch (e) { /* sem o intervalo, vale o observador */ }

  /* ---- Transições do onboarding (2026-12-09, pedido do Daniel) ----
     A introdução já tem uma transição do próprio app: cada página
     (bem-vindo, categorias, extras) nasce com a classe .view-enter,
     um fade de 0,22 s subindo 8 px. O Daniel achou pouco para a
     boas-vindas e pediu uma transição mais bonitinha, com cara de
     boas-vindas mais encorpada — como as transições sutis que ele já
     pediu para o app. O bundle original não é editado (o APK é 1:1
     com a original), então a camada enriquece a entrada por cima:
     - deslize direcional: indo para a frente (Começar / Continuar)
       a página entra da direita; voltando ("← Voltar às abas"), da
       esquerda — o React remonta a página a cada passo, então a
       entrada é detectada por um observador do DOM;
     - cascata: título, texto, cartões e botão sobem um depois do
       outro, com atrasos de 30 ms, rápido e sutil (a página inteira
       entra em ~0,38 s; o último elemento, em ~0,6 s);
     - nada de peso: só CSS, sem travar o toque nem mudar o layout.
     Respeita o "reduzir movimento" do sistema e o Ajustes →
     Transições desligadas do app (data-transitions="off"): nos dois
     casos, a animação some e a página aparece direta, como antes.
     Diagnóstico: window.__lxOnboarding {scan, setDir, getDir,
     stepOf} guarda a direção e identifica a página (1/2/3). */
  var LX_OB_CSS_DONE = false;
  var lxObDir = "fwd";
  function lxObCss() {
    if (LX_OB_CSS_DONE) return;
    try {
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.textContent = "@keyframes lx-ob-in-fwd{0%{opacity:0;transform:translateX(34px) scale(.985)}to{opacity:1;transform:translateX(0)}}"
        + "@keyframes lx-ob-in-back{0%{opacity:0;transform:translateX(-34px) scale(.985)}to{opacity:1;transform:translateX(0)}}"
        + "@keyframes lx-ob-child{0%{opacity:0;transform:translateY(14px)}to{opacity:1;transform:translateY(0)}}"
        + ".lx-ob-fwd.view-enter{animation:.65s cubic-bezier(.22,.8,.3,1) both lx-ob-in-fwd}"
        + ".lx-ob-back.view-enter{animation:.65s cubic-bezier(.22,.8,.3,1) both lx-ob-in-back}"
        + ".lx-ob-fwd>*,.lx-ob-back>*{animation:lx-ob-child .7s cubic-bezier(.22,.8,.3,1) both}"
        + ".lx-ob-fwd>:nth-child(1),.lx-ob-back>:nth-child(1){animation-delay:.04s}"
        + ".lx-ob-fwd>:nth-child(2),.lx-ob-back>:nth-child(2){animation-delay:.09s}"
        + ".lx-ob-fwd>:nth-child(3),.lx-ob-back>:nth-child(3){animation-delay:.24s}"
        + ".lx-ob-fwd>:nth-child(4),.lx-ob-back>:nth-child(4){animation-delay:.19s}"
        + ".lx-ob-fwd>:nth-child(5),.lx-ob-back>:nth-child(5){animation-delay:.14s}"
        + ".lx-ob-fwd>:nth-child(6),.lx-ob-back>:nth-child(6){animation-delay:.28s}"
        + "@keyframes lxDetailIn{0%{opacity:0;transform:translateY(16px) scale(.975)}to{opacity:1;transform:translateY(0) scale(1)}}.view-enter.fixed.inset-0{animation:lxDetailIn .6s cubic-bezier(.22,1,.36,1) both}@media (prefers-reduced-motion:reduce){.lx-ob-fwd.view-enter,.lx-ob-back.view-enter,.lx-ob-fwd>*,.lx-ob-back>*{animation:none!important}}"
        + "[data-transitions='off'] .lx-ob-fwd.view-enter,[data-transitions='off'] .lx-ob-back.view-enter,[data-transitions='off'] .lx-ob-fwd>*,[data-transitions='off'] .lx-ob-back>*{animation:none!important}";
      document.head.appendChild(st);
      LX_OB_CSS_DONE = true;
    } catch (e) { /* sem o CSS, vale o fade simples do app */ }
  }
  /* Só as três páginas do onboarding ganham a transição — .view-enter
     também é usado em outras telas do app, e elas ficam como estão. */
  function lxObStepOf(el) {
    try {
      var cn = String(el.className || "");
      if (cn.indexOf("welcome-screen") >= 0) return 1;
      var txt = el.textContent || "";
      /* Etapa própria do banco (dev61): página só da pergunta,
         entre o boas-vindas e as categorias. */
      if (txt.indexOf("Quer a busca mais rápida?") >= 0 || txt.indexOf("Want a faster search?") >= 0) return 2;
      if (txt.indexOf("O que você gosta de assistir?") >= 0) return 3;
      if (txt.indexOf("E os extras?") >= 0) return 4;
    } catch (e) { /* sem o passo, a página fica como antes */ }
    return 0;
  }
  function lxObScan() {
    try {
      if (typeof document === "undefined" || !document.querySelectorAll) return;
      /* Balão do banco de dados: mesma passada do onboarding, sem
         scanner novo (a função mora no bloco dos cartões, abaixo). */
      try { if (window.__lxDbBalloonScan) window.__lxDbBalloonScan(); } catch (e) {}
      try { if (window.__lxOfflineDbScan) window.__lxOfflineDbScan(); } catch (e) {}
      lxObCss();
      var nodes = document.querySelectorAll(".view-enter");
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        var marked = 0;
        try { marked = el.getAttribute ? Number(el.getAttribute("data-lx-ob") || "0") : 0; } catch (e) { marked = 0; }
        if (marked) continue;
        var step = lxObStepOf(el);
        if (!step) continue;
        try { el.setAttribute("data-lx-ob", String(step)); } catch (e) { /* sem a marca, o escaneador tenta de novo */ }
        try { if (el.classList) el.classList.add(lxObDir === "back" ? "lx-ob-back" : "lx-ob-fwd"); } catch (e) { /* sem a classe, vale o fade simples */ }
      }
    } catch (e) { /* sem o escaneador, a introdução segue como antes */ }
  }
  function lxObNavClick(ev) {
    try {
      var el = ev && ev.target;
      while (el && el.tagName !== "BUTTON" && el.tagName !== "A") el = el.parentElement;
      if (!el) return;
      var txt = (el.textContent || "").trim();
      if (txt === "Começar" || txt === "Continuar" || txt === "Ativar" || txt === "Não ativar" || txt === "Decidir depois"
        || txt === "Activate" || txt === "Don't activate" || txt === "Decide later") lxObDir = "fwd";
      else if (txt.indexOf("Voltar") === 0 || txt.indexOf("← Voltar") === 0) lxObDir = "back";
    } catch (e) { /* sem a direção, vale "para a frente" */ }
  }
  window.__lxOnboarding = {
    scan: lxObScan,
    setDir: function (d) { if (d === "back" || d === "fwd") lxObDir = d; },
    getDir: function () { return lxObDir; },
    stepOf: lxObStepOf,
  };
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("click", lxObNavClick, true);
    }
  } catch (e) { /* sem o ouvinte, a direção fica "para a frente" */ }
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxObObs = new MutationObserver(function () { lxSoon("ob", lxObScan, 150); });
      lxObObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, vale o intervalo abaixo */ }
  try { setInterval(function () { lxObScan(); }, 400); } catch (e) { /* sem o intervalo, vale o observador */ }
  try { lxObScan(); } catch (e) { /* a primeira página aparece sem a transição extra */ }

  /* ---- Transição pôster → detalhe: elemento compartilhado (herói)
     (2026-12-09, 4ª rodada — relato do Daniel no run 45) ----
     O relato: ao clicar num pôster, a transição ficava lenta, meio
     travando, como se ficasse a sombra dos outros pôsteres de fundo
     e só depois transitasse para a tela atual. Causa: a transição
     de teste da original (.detail-open) anima o fundo do detalhe de
     transparente até --bg (lumiere-detail-dim, 0,38 s) — durante
     esse tempo a grade aparece atrás, com a sombra de cada pôster,
     e o pôster do detalhe só cresce de 0,93 com opacidade 0,55.
     A correção (pesquisa de design aprovada) é um herói só do
     pôster, por cima do app original (o bundle não é editado):
     - ao tocar no pôster, só o pôster viaja: um clone da mesma
       imagem (mesma URL, em cache) voa do lugar do pôster na grade
       até o lugar do pôster no detalhe, só com transform+opacity,
       320 ms na ida e 260 ms na volta, cubic-bezier(0.2,0,0,1),
       raio de canto 12px (grade) → 0 (detalhe), tag única
       poster-{título-ano};
     - fundo opaco desde o frame 0: a animação de escurecer some e
       o detalhe nasce já com o fundo cheio — a grade (e a sombra
       dos outros pôsteres) nunca aparece atrás, então a grade some
       junto com a chegada do fundo opaco, nos primeiros ~100 ms;
     - o conteúdo do detalhe entra a partir dos ~170 ms, em cascata
       de 25 ms por bloco (20–30 ms aprovados);
     - sem blur nem sombra animados: o blur do fundo é só o estático
       do detalhe, que entra por fade de opacidade, e a sombra do
       pôster (shadow-xl) só aparece por fade depois da aterragem,
       quando o clone some e o pôster de verdade assume;
     - movimento reduzido: crossfade de 150 ms, sem herói; e com
       Transições desligadas nos Ajustes, nada anima.
     Volta: o Voltar da ficha (e a setinha do Android, que clica
     nesse mesmo botão) encena a volta na hora: o clone nasce por
     cima do pôster do detalhe e os dois pôsteres somem; ao fechar,
     o clone voa de volta até o pôster na grade em 260 ms.
     Flicker (2026-12-09, 4ª rodada — relato do Daniel no run 45):
     ao finalizar a ida e ao apertar para voltar, dava uma flicada.
     Causas: (1) a limpeza tirava o .lx-hero do detalhe 420 ms
     depois de abrir, e o detalhe voltava a animar o fade base de
     0,18 s do zero; (2) na volta, o clone só nascia quando o
     escaneador percebia o detalhe sumido — e nesse intervalo a
     grade já estava lá com o pôster parado; (3) o clone aterrava
     1 px fora do lugar quando o pôster do detalhe assentava. Agora
     as classes do herói ficam no detalhe, a volta é encenada no
     toque do Voltar, e a aterragem (ida e volta) encaixa o clone
     no retângulo medido na hora antes do crossfade. Distorção no
     formato grade: o voo escalava X e Y separados — no quadrado,
     o pôster esticava; agora a escala é única (cover), sem
     distorcer, e o corte do foco no quadrado assenta deslizando.
     Diagnóstico: window.__lxHero {css, scan, capture, tag, flip,
     reduced, off, pending, forward, back, unstage, applied}. */
  var LX_HERO_FWD_MS = 320;
  var LX_HERO_BACK_MS = 260;
  var LX_HERO_EASE = "cubic-bezier(0.2,0,0,1)";
  var LX_HERO_CONTENT_MS = 170;
  var LX_HERO_STAGGER_MS = 25;
  var LX_HERO_TILE_RADIUS = 12;
  var LX_HERO_DETAIL_RADIUS = 0;
  var LX_HERO_CSS =
    ".detail-open{animation:lx-hero-view-in .18s ease-out both!important}"
    + "@keyframes lx-hero-view-in{from{opacity:0}to{opacity:1}}"
    + ".detail-open.lx-hero{animation:none!important}"
    + "body.lx-hero-armed .detail-open{animation:none!important}"
    + "body.lx-hero-armed .detail-open:not(.lx-hero)>.relative>*{opacity:0!important}"
    + ".detail-open.lx-hero .detail-poster-in{visibility:hidden}"
    + ".detail-open.lx-hero.lx-hero-landed .detail-poster-in{visibility:visible;animation:lx-hero-poster-in .12s ease-out both}"
    + "@keyframes lx-hero-poster-in{from{opacity:0}to{opacity:1}}"
    + ".detail-open.lx-hero .lx-hero-fade{animation:lx-hero-content .26s cubic-bezier(0.2,0,0,1) both;animation-delay:var(--lx-hero-delay,170ms)}"
    + "@keyframes lx-hero-content{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}"
    + ".detail-open.lx-hero .lx-hero-fade-art{animation:lx-hero-art .26s cubic-bezier(0.2,0,0,1) both;animation-delay:170ms}"
    + "@keyframes lx-hero-art{from{opacity:0}to{opacity:1}}"
    + ".lx-hero-clone{position:fixed;z-index:200;overflow:hidden;box-shadow:none!important;will-change:transform,border-radius;pointer-events:none;transform-origin:50% 50%}"
    + ".lx-hero-clone img{display:block;width:100%;height:100%;object-fit:cover}"
    /* Formato grade (quadrado): o app calcula o ponto focal do
       pôster depois que a imagem carrega e o corte salta do padrão
       (50%/22%) para o calculado — a "distorçãozinha" ao renderizar.
       Com a transição, o corte assenta deslizando em vez de pular. */
    + ".tile-press .aspect-square img{transition:object-position .35s ease}"
    + "@keyframes lx-hero-crossfade{from{opacity:0}to{opacity:1}}"
    + "@media (prefers-reduced-motion:reduce){.detail-open{animation:lx-hero-crossfade .15s ease-out both!important}.detail-open.lx-hero .lx-hero-fade,.detail-open.lx-hero .lx-hero-fade-art{animation:none!important}}"
    + "[data-transitions='off'] .detail-open,[data-transitions='off'] .detail-open.lx-hero .lx-hero-fade,[data-transitions='off'] .detail-open.lx-hero .lx-hero-fade-art{animation:none!important}"
    /* Dev Mode, 2026-12-10 — animação em segredo na busca: quando a
       classe lx-search-quiet está no body, o detalhe que o onAdded
       abre ao adicionar some por completo (sem crescimento do pôster,
       sem fade) e o clone do herói também some — a tela da busca fica
       parada e só aparece o "✓ No catálogo". Só vale nesse contexto;
       o herói e as transições continuam iguais em todo o resto. */
    + "body.lx-search-quiet .detail-open{visibility:hidden!important;animation:none!important}"
    + "body.lx-search-quiet .lx-hero-clone{visibility:hidden!important}";
  var LX_HERO_CSS_DONE = false;
  var lxHeroPending = null;
  var lxHeroReturn = null;
  var lxHeroClone = null;
  var lxHeroDetailEl = null;
  var lxHeroHadDetail = false;
  var lxHeroDetailGoneAt = 0;
  function lxHeroCss() {
    if (LX_HERO_CSS_DONE) return;
    try {
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.textContent = LX_HERO_CSS;
      document.head.appendChild(st);
      LX_HERO_CSS_DONE = true;
    } catch (e) { /* sem o CSS, vale a transição da original */ }
  }
  function lxHeroReduced() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function lxHeroOff() {
    try {
      var de = document && document.documentElement;
      return !!(de && de.getAttribute && de.getAttribute("data-transitions") === "off");
    } catch (e) { return false; }
  }
  function lxHeroTag(label) {
    var s = String(label || "");
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* sem normalizar, o slug sai com acento */ }
    s = s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48);
    return "poster-" + (s || "item");
  }
  function lxHeroFlip(from, to) {
    try {
      if (!from || !to || !from.width || !to.width || !from.height || !to.height) return null;
      /* Escala ÚNICA (cover) e centro sobre centro (2026-12-09, 4ª
         rodada — distorção no formato grade): o voo antigo escalava
         X e Y separados (scale(sx, sy)) — no quadrado, o pôster
         2:3 vira quadrado na grade e 2:3 no detalhe, então o voo
         esticava a imagem e ela "rendia normal" só na aterragem.
         Com escala única, o pôster cresce sem esticar: o excesso
         corta simetricamente (overflow:hidden do clone) e o centro
         do clone cai no centro do destino — o mesmo corte centrado
         do object-cover do app. No 2:3 (grade normal) nada muda:
         as proporções são iguais e a escala única é a mesma de antes. */
      var s = Math.max(to.width / from.width, to.height / from.height);
      var dx = (to.x + to.width / 2) - (from.x + from.width / 2);
      var dy = (to.y + to.height / 2) - (from.y + from.height / 2);
      return { dx: dx, dy: dy, sx: s, sy: s };
    } catch (e) { return null; }
  }
  function lxHeroObjPos(el) {
    try {
      if (!el || typeof window.getComputedStyle !== "function") return null;
      var cs = window.getComputedStyle(el);
      var p = cs ? cs.objectPosition : null;
      return (p && p !== "50% 50%") ? String(p) : null;
    } catch (e) { return null; }
  }
  function lxHeroRectOf(el) {
    try {
      if (!el || typeof el.getBoundingClientRect !== "function") return null;
      var r = el.getBoundingClientRect();
      if (!r || typeof r.width !== "number" || r.width <= 0 || r.height <= 0) return null;
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    } catch (e) { return null; }
  }
  function lxHeroVisible(el) {
    try {
      if (!el || typeof el.getClientRects !== "function") return true;
      var rs = el.getClientRects();
      return !!(rs && rs.length);
    } catch (e) { return true; }
  }
  function lxHeroUp(el, test) {
    var n = el, guard = 0;
    while (n && guard < 14) {
      guard++;
      try { if (test(n)) return n; } catch (e) { return null; }
      n = n.parentElement || n.parentNode;
    }
    return null;
  }
  function lxHeroIsTile(n) {
    try { return n && n.tagName === "BUTTON" && String(n.className || "").indexOf("tile-press") >= 0; } catch (e) { return false; }
  }
  function lxHeroIsDetail(n) {
    try { return n && String(n.className || "").indexOf("detail-open") >= 0; } catch (e) { return false; }
  }
  function lxHeroIsBackBtn(n) {
    try {
      if (!n || n.tagName !== "BUTTON") return false;
      var label = "";
      try { label = (n.getAttribute && n.getAttribute("aria-label")) || ""; } catch (e) { label = ""; }
      var text = String(n.textContent || "").trim();
      return (/^Voltar/.test(label) || /^Back/.test(label) || /^←\s*Voltar/.test(text) || /^←\s*Back/.test(text));
    } catch (e) { return false; }
  }
  function lxHeroDetach(el) {
    try {
      if (!el) return false;
      var p = el.parentElement || el.parentNode;
      if (p && p.removeChild) { p.removeChild(el); return true; }
    } catch (e) { /* sem o pai, tenta o body */ }
    try {
      if (document.body && document.body.removeChild) { document.body.removeChild(el); return true; }
    } catch (e) { /* sem o body, o clone fica órfão mas invisível */ }
    return false;
  }
  function lxHeroMakeClone(rect, src, tag, radius, objPos) {
    var c = document.createElement("div");
    c.className = "lx-hero-clone";
    try { if (c.setAttribute) c.setAttribute("data-lx-hero-tag", tag); } catch (e) { /* sem a tag, o clone voa igual */ }
    c.style.position = "fixed";
    c.style.left = rect.x + "px";
    c.style.top = rect.y + "px";
    c.style.width = rect.width + "px";
    c.style.height = rect.height + "px";
    c.style.zIndex = "200";
    c.style.borderRadius = radius + "px";
    try { c.style.transformOrigin = "50% 50%"; } catch (e) { /* o padrão do CSS já é o centro */ }
    var img = document.createElement("img");
    try { img.src = src; } catch (e) { /* sem a imagem, o clone voa vazio */ }
    try { img.alt = ""; } catch (e) { /* sem o alt, segue */ }
    /* O corte do clone nasce igual ao do pôster de origem (o ponto
       focal do quadrado, quando houver): sem isto o clone pisca um
       quadro com o corte centrado antes de voar. */
    try { if (objPos && img.style) img.style.objectPosition = objPos; } catch (e) { /* sem o corte, vale o centrado */ }
    c.appendChild(img);
    return c;
  }
  function lxHeroStagger(detail) {
    try {
      if (!detail || !detail.children) return;
      var wrap = null;
      for (var i = 0; i < detail.children.length; i++) {
        var k = detail.children[i];
        if (String(k.className || "").indexOf("relative") >= 0) { wrap = k; break; }
      }
      if (!wrap || !wrap.children) return;
      var content = null;
      for (var j = 0; j < wrap.children.length; j++) {
        var c = wrap.children[j];
        var cn = String(c.className || "");
        if (cn.indexOf("mx-auto") >= 0 && cn.indexOf("max-w-2xl") >= 0) { content = c; continue; }
        try { if (c.classList) c.classList.add("lx-hero-fade-art"); } catch (e) { /* sem a classe, a arte entra direta */ }
      }
      if (!content || !content.children) return;
      for (var g = 0; g < content.children.length; g++) {
        var el = content.children[g];
        try { if (el.classList) el.classList.add("lx-hero-fade"); } catch (e) { /* sem a classe, o bloco entra direto */ }
        var d = LX_HERO_CONTENT_MS + Math.min(g, 7) * LX_HERO_STAGGER_MS;
        try {
          if (el.style && el.style.setProperty) el.style.setProperty("--lx-hero-delay", d + "ms");
          else if (el.style) el.style["--lx-hero-delay"] = d + "ms";
        } catch (e) { /* sem o atraso, vale o padrão de 170 ms */ }
      }
    } catch (e) { /* sem a cascata, o conteúdo entra junto */ }
  }
  function lxHeroCleanup(detail) {
    try {
      if (!detail) return;
      /* A limpeza tira SÓ as classes do conteúdo em cascata — o
         .lx-hero e o .lx-hero-landed FICAM no detalhe (2026-12-09,
         4ª rodada — flicada na aterragem): tirá-los devolvia ao
         detalhe a animação base .detail-open (fade de opacidade
         0,18 s), e o detalhe inteiro piscava de novo 420 ms depois
         de abrir. O detalhe desmonta ao fechar, então as classes
         morrem com ele; o React não as reescreve, porque a classe
         do detalhe no JSX não muda. */
      var all = detail.querySelectorAll ? detail.querySelectorAll(".lx-hero-fade, .lx-hero-fade-art") : [];
      for (var i = 0; i < all.length; i++) {
        try { if (all[i].classList) { all[i].classList.remove("lx-hero-fade"); all[i].classList.remove("lx-hero-fade-art"); } } catch (e) { /* sem a classe, segue */ }
        try { if (all[i].style && all[i].style.removeProperty) all[i].style.removeProperty("--lx-hero-delay"); } catch (e) { /* sem remover, o atraso some com a classe */ }
      }
    } catch (e) { /* sem a limpeza, as classes somem na próxima abertura */ }
  }
  function lxHeroStartForward(detail, pending) {
    try {
      if (lxHeroReduced() || lxHeroOff()) return false;
      /* Dev Mode, 2026-12-10 — 12ª rodada (busca estática): com a
         classe lx-search-quiet ativa, a ida TAMBÉM não voa. O
         detalhe que abre ao Adicionar nasce invisível (CSS do
         quiet) e não há para onde voar — desmonta a encenação (o
         pôster da grade volta a aparecer, sem clone no ar) em vez
         de animar um clone invisível por 320 ms. É o par da guarda
         que já existia na volta (lxHeroStartReturn). */
      try {
        if (document && document.body && document.body.classList && document.body.classList.contains("lx-search-quiet")) {
          try { lxHeroUnstageForward(pending); } catch (e2) { /* sem desfazer, a varredura desmonta */ }
          return false;
        }
      } catch (e) { /* sem a guarda, vale o voo de antes */ }
      if (!detail || !pending) return false;
      var wrap = detail.querySelector ? detail.querySelector(".detail-poster-in") : null;
      var img = wrap && wrap.querySelector ? wrap.querySelector("img") : null;
      if (!img) return false;
      var src = "";
      try { src = img.src || (img.getAttribute && img.getAttribute("src")) || ""; } catch (e) { src = ""; }
      if (!src || src !== pending.src) return false;
      var to = lxHeroRectOf(img);
      if (!to) return false;
      var flip = lxHeroFlip(pending.rect, to);
      if (!flip) return false;
      lxHeroDetailEl = detail;
      try { if (detail.classList) detail.classList.add("lx-hero"); } catch (e) { /* sem a classe, o detalhe entra direto */ }
      lxHeroStagger(detail);
      /* O clone encenado no toque já está no lugar da grade: só pega
         o voo. Sem ele (o detalhe abriu por outro caminho), cria o
         clone agora, como antes. */
      var clone = (pending.staged && pending.staged.parentElement) ? pending.staged : null;
      if (clone) { pending.staged = null; lxHeroClone = clone; }
      else {
        clone = lxHeroMakeClone(pending.rect, pending.src, pending.tag, LX_HERO_TILE_RADIUS, pending.objPos);
        if (!document.body || !document.body.appendChild) return false;
        document.body.appendChild(clone);
        lxHeroClone = clone;
      }
      /* O detalhe já montou opaco e a cascata assumiu o conteúdo:
         desarma o corpo. */
      try { if (document.body && document.body.classList) document.body.classList.remove("lx-hero-armed"); } catch (e) { }
      try { void clone.offsetWidth; } catch (e) { /* sem o reflow, a transição sai do estado inicial mesmo assim */ }
      clone.style.transition = "transform " + LX_HERO_FWD_MS + "ms " + LX_HERO_EASE + ", border-radius " + LX_HERO_FWD_MS + "ms " + LX_HERO_EASE + ", opacity 120ms ease-out";
      clone.style.transform = "translate(" + flip.dx + "px, " + flip.dy + "px) scale(" + flip.sx + ", " + flip.sy + ")";
      clone.style.borderRadius = LX_HERO_DETAIL_RADIUS + "px";
      var landed = false;
      function land() {
        if (landed) return;
        landed = true;
        /* Encaixe antes do crossfade (2026-12-09, 4ª rodada — flicada
           na aterragem): o retângulo do pôster do detalhe pode ter
           andado um pouco desde a partida (a imagem assenta, o
           conteúdo entra em cascata). Se o clone sumir e o pôster
           aparecer 1 px fora do lugar, dá para ver a imagem dupla
           no quadro da troca. Mede de novo e cola o clone no lugar
           exato, sem transição, antes de apagar — o fade acontece
           já alinhado, sem piscar. */
        try {
          var toNow = img ? lxHeroRectOf(img) : null;
          if (toNow) {
            var flipNow = lxHeroFlip(pending.rect, toNow);
            if (flipNow && (Math.abs(flipNow.dx - flip.dx) > 0.5 || Math.abs(flipNow.dy - flip.dy) > 0.5 || Math.abs(flipNow.sx - flip.sx) > 0.001)) {
              clone.style.transition = "none";
              clone.style.transform = "translate(" + flipNow.dx + "px, " + flipNow.dy + "px) scale(" + flipNow.sx + ", " + flipNow.sy + ")";
              try { void clone.offsetWidth; } catch (e) { /* sem o reflow, o encaixe sai no mesmo quadro */ }
              clone.style.transition = "opacity 120ms ease-out";
            }
          }
        } catch (e) { /* sem o encaixe, vale o voo medido na partida */ }
        try { if (detail.classList) detail.classList.add("lx-hero-landed"); } catch (e) { /* sem a classe, o pôster aparece direto */ }
        /* Devolve a visibilidade do pôster da grade (a encenação da ida
           o escondeu): atrás do detalhe ele não aparece, e na volta o
           Voltar o encontra visível, sem herdar o "hidden". */
        try { if (pending.tileImg && pending.tileImg.style) pending.tileImg.style.visibility = pending.tilePrevVis || ""; } catch (e) {}
        try { clone.style.opacity = "0"; } catch (e) { /* sem o fade, o clone some direto */ }
        setTimeout(function () {
          lxHeroDetach(clone);
          if (lxHeroClone === clone) lxHeroClone = null;
        }, 140);
        setTimeout(function () { lxHeroCleanup(detail); }, 420);
      }
      try { if (clone.addEventListener) clone.addEventListener("transitionend", function (ev) { if (ev && ev.propertyName === "transform") land(); }); } catch (e) { /* sem o evento, vale o tempo */ }
      setTimeout(land, LX_HERO_FWD_MS + 10);
      return true;
    } catch (e) { return false; }
  }
  function lxHeroFindTileImg(src) {
    try {
      var list = document.querySelectorAll ? document.querySelectorAll('img[alt^="Capa de "]') : [];
      var found = null;
      for (var i = 0; i < list.length; i++) {
        var im = list[i];
        var s = "";
        try { s = im.src || (im.getAttribute && im.getAttribute("src")) || ""; } catch (e) { s = ""; }
        if (s !== src) continue;
        if (!found) found = im;
        if (lxHeroVisible(im)) return im;
      }
      return found;
    } catch (e) { return null; }
  }
  function lxHeroUnstage(ret) {
    /* Desfaz a encenação da volta (o detalhe não fechou, ou o voo
       não pôde começar): tira o clone e devolve a visibilidade dos
       dois pôsteres, sem deixar nada escondido. */
    try {
      if (!ret) return;
      if (ret.staged) { lxHeroDetach(ret.staged); if (lxHeroClone === ret.staged) lxHeroClone = null; ret.staged = null; }
      if (ret.detailImg && ret.detailImg.style) { try { ret.detailImg.style.visibility = ret.detailPrevVis || ""; } catch (e) {} }
      if (ret.tileImg && ret.tileImg.style) { try { ret.tileImg.style.visibility = ret.tilePrevVis || ""; } catch (e) {} }
    } catch (e) { /* sem desfazer, o próximo voo recria tudo */ }
  }
  function lxHeroUnstageForward(ret) {
    /* Desfaz a encenação da ida (o detalhe não abriu, ou o voo não
       pôde começar): tira o clone, devolve a visibilidade do pôster
       da grade e desarma o corpo, sem deixar nada escondido. */
    try { lxHeroUnstage(ret); } catch (e) {}
    try { if (document.body && document.body.classList) document.body.classList.remove("lx-hero-armed"); } catch (e) {}
  }
  function lxHeroStartReturn(ret) {
    try {
      if (lxHeroReduced() || lxHeroOff()) { lxHeroUnstage(ret); return false; }
      /* Dev Mode, 2026-12-10 — animação em segredo na busca: com a
         classe lx-search-quiet ativa, o voo de volta não acontece —
         desmonta a encenação sem voar (devolve a visibilidade dos
         pôsteres) e volta falso. */
      try { if (document && document.body && document.body.classList && document.body.classList.contains("lx-search-quiet")) { lxHeroUnstage(ret); return false; } } catch (e) {}
      if (!ret) return false;
      var img = ret.tileImg || lxHeroFindTileImg(ret.src);
      if (!img) { lxHeroUnstage(ret); return false; }
      var to = lxHeroRectOf(img);
      if (!to) { lxHeroUnstage(ret); return false; }
      var vw = 0, vh = 0;
      try { vw = window.innerWidth || 0; vh = window.innerHeight || 0; } catch (e) { vw = 0; vh = 0; }
      if (vw && vh && (to.y + to.height < 0 || to.y > vh || to.x + to.width < 0 || to.x > vw)) { lxHeroUnstage(ret); return false; }
      var flip = lxHeroFlip(ret.rect, to);
      if (!flip) { lxHeroUnstage(ret); return false; }
      var prevVis = (typeof ret.tilePrevVis === "string") ? ret.tilePrevVis : "";
      try { if (!ret.staged) { prevVis = img.style ? img.style.visibility || "" : ""; if (img.style) img.style.visibility = "hidden"; } } catch (e) { /* sem esconder, o pôster duplica no voo */ }
      /* O clone encenado no Voltar já está no lugar do detalhe:
         só pega o voo. Sem ele (o detalhe fechou por outro caminho),
         cria o clone agora, como antes. */
      var clone = ret.staged || null;
      if (!clone) {
        clone = lxHeroMakeClone(ret.rect, ret.src, ret.tag, LX_HERO_DETAIL_RADIUS, ret.objPos);
        if (!document.body || !document.body.appendChild) return false;
        document.body.appendChild(clone);
      }
      ret.staged = null;
      lxHeroClone = clone;
      try { void clone.offsetWidth; } catch (e) { /* sem o reflow, segue */ }
      clone.style.transition = "transform " + LX_HERO_BACK_MS + "ms " + LX_HERO_EASE + ", border-radius " + LX_HERO_BACK_MS + "ms " + LX_HERO_EASE;
      clone.style.transform = "translate(" + flip.dx + "px, " + flip.dy + "px) scale(" + flip.sx + ", " + flip.sy + ")";
      clone.style.borderRadius = LX_HERO_TILE_RADIUS + "px";
      var landed = false;
      function land() {
        if (landed) return;
        landed = true;
        /* Encaixe como na ida: a grade pode ter andado um pouco
           (o detalhe desmontou, a lista reapareceu). Cola o clone
           no lugar exato antes de devolver o pôster, senão a imagem
           dupla pisca no quadro da troca. */
        try {
          var toNow = lxHeroRectOf(img);
          if (toNow) {
            var flipNow = lxHeroFlip(ret.rect, toNow);
            if (flipNow && (Math.abs(flipNow.dx - flip.dx) > 0.5 || Math.abs(flipNow.dy - flip.dy) > 0.5 || Math.abs(flipNow.sx - flip.sx) > 0.001)) {
              clone.style.transition = "none";
              clone.style.transform = "translate(" + flipNow.dx + "px, " + flipNow.dy + "px) scale(" + flipNow.sx + ", " + flipNow.sy + ")";
              try { void clone.offsetWidth; } catch (e) { /* sem o reflow, o encaixe sai no mesmo quadro */ }
            }
          }
        } catch (e) { /* sem o encaixe, vale o voo medido na partida */ }
        try { if (img.style) img.style.visibility = prevVis; } catch (e) { /* sem restaurar, o pôster some até a próxima rolagem */ }
        setTimeout(function () {
          lxHeroDetach(clone);
          if (lxHeroClone === clone) lxHeroClone = null;
        }, 40);
      }
      try { if (clone.addEventListener) clone.addEventListener("transitionend", function (ev) { if (ev && ev.propertyName === "transform") land(); }); } catch (e) { /* sem o evento, vale o tempo */ }
      setTimeout(land, LX_HERO_BACK_MS + 10);
      return true;
    } catch (e) { try { lxHeroUnstage(ret); } catch (e2) {} return false; }
  }
  function lxHeroClick(ev) {
    try {
      if (lxHeroReduced() || lxHeroOff()) return;
      var t = ev && ev.target;
      if (!t) return;
      // Dentro do detalhe: só interessa o Voltar (a ida de volta).
      var detail = lxHeroUp(t, lxHeroIsDetail);
      if (detail) {
        var btn = lxHeroUp(t, function (n) { return n && n.tagName === "BUTTON"; });
        if (btn && lxHeroIsBackBtn(btn)) {
          var pw = detail.querySelector ? detail.querySelector(".detail-poster-in") : null;
          var pi = pw && pw.querySelector ? pw.querySelector("img") : null;
          if (pi) {
            var r = lxHeroRectOf(pi);
            var s = "";
            try { s = pi.src || (pi.getAttribute && pi.getAttribute("src")) || ""; } catch (e) { s = ""; }
            if (r && s) {
              var label = "";
              try { label = (detail.getAttribute && detail.getAttribute("aria-label")) || ""; } catch (e) { label = ""; }
              var ret = { src: s, rect: r, tag: lxHeroTag(label), at: Date.now(), objPos: lxHeroObjPos(pi) };
              /* Encenação da volta (2026-12-09, 4ª rodada — flicada
                 ao apertar para voltar): antes, o clone só nascia
                 quando o escaneador percebia o detalhe sumido — e
                 nesse intervalo a grade já estava lá, com o pôster
                 parado no lugar, até o clone aparecer e voar. Agora
                 o clone nasce AQUI, no toque do Voltar, por cima do
                 pôster do detalhe (mesma imagem, mesmo lugar, mesmo
                 corte — invisível), e os dois pôsteres somem na hora:
                 quando o detalhe desmontar, o voo começa no mesmo
                 quadro, sem nenhum quadro da grade com o pôster
                 parado. Vale para o Voltar da ficha e para a setinha
                 do Android, que clica neste mesmo botão. Se o detalhe
                 não fechar, a encenação se desfaz sozinha em 800 ms. */
              try {
                var tileImg = lxHeroFindTileImg(s);
                var tileRect = tileImg ? lxHeroRectOf(tileImg) : null;
                if (tileImg && tileRect) {
                  var vw = 0, vh = 0;
                  try { vw = window.innerWidth || 0; vh = window.innerHeight || 0; } catch (e) { vw = 0; vh = 0; }
                  var off = vw && vh && (tileRect.y + tileRect.height < 0 || tileRect.y > vh || tileRect.x + tileRect.width < 0 || tileRect.x > vw);
                  if (!off) {
                    var staged = lxHeroMakeClone(r, s, ret.tag, LX_HERO_DETAIL_RADIUS, ret.objPos);
                    if (document.body && document.body.appendChild) {
                      document.body.appendChild(staged);
                      lxHeroClone = staged;
                      ret.staged = staged;
                      ret.tileImg = tileImg;
                      ret.tileRect = tileRect;
                      try { ret.detailPrevVis = pi.style ? pi.style.visibility || "" : ""; if (pi.style) pi.style.visibility = "hidden"; } catch (e) {}
                      try { ret.tilePrevVis = tileImg.style ? tileImg.style.visibility || "" : ""; if (tileImg.style) tileImg.style.visibility = "hidden"; } catch (e) {}
                      ret.detailImg = pi;
                      setTimeout(function () {
                        try {
                          if (ret.staged && document.querySelector && document.querySelector(".detail-open")) lxHeroUnstage(ret);
                        } catch (e) { /* sem desfazer, o voo usa o clone encenado */ }
                      }, 800);
                    }
                  }
                }
              } catch (e) { /* sem a encenação, vale o voo criado no fechamento */ }
              lxHeroReturn = ret;
            }
          }
        }
        return;
      }
      // Fora do detalhe: um toque num pôster da grade (ou da busca,
      // das coleções, das sugestões) guarda o ponto de partida.
      var tile = lxHeroUp(t, lxHeroIsTile);
      if (!tile) return;
      var img = tile.querySelector ? tile.querySelector('img[alt^="Capa de "]') : null;
      if (!img) return;
      var r2 = lxHeroRectOf(img);
      var s2 = "";
      try { s2 = img.src || (img.getAttribute && img.getAttribute("src")) || ""; } catch (e) { s2 = ""; }
      if (!r2 || !s2) return;
      var label2 = "";
      try { label2 = (tile.getAttribute && tile.getAttribute("aria-label")) || ""; } catch (e) { label2 = ""; }
      /* Encenação da ida (2026-12-10, 6ª rodada — o micro flick preto
         na primeira abertura): antes, o clone só nascia no escaneador,
         depois que o detalhe montava — e o detalhe nasce com a animação
         .detail-open (opacidade 0 → 1), então o primeiro quadro era só
         o fundo #0E0E11. Agora o clone nasce AQUI, no toque, por cima
         do pôster da grade (mesma imagem, mesmo lugar, mesmo corte —
         invisível), e o corpo é armado para o detalhe montar opaco: o
         primeiro quadro já é o detalhe com o pôster no lugar, sem
         quadro preto. Se o detalhe não abrir, a encenação se desfaz
         sozinha em 800 ms, como na volta. */
      if (lxHeroPending && lxHeroPending.staged) { try { lxHeroUnstage(lxHeroPending); } catch (e) {} }
      lxHeroPending = { src: s2, rect: r2, tag: lxHeroTag(label2), at: Date.now(), objPos: lxHeroObjPos(img) };
      try {
        var fwd = lxHeroPending;
        var stagedF = lxHeroMakeClone(r2, s2, fwd.tag, LX_HERO_TILE_RADIUS, fwd.objPos);
        if (document.body && document.body.appendChild) {
          document.body.appendChild(stagedF);
          lxHeroClone = stagedF;
          fwd.staged = stagedF;
          fwd.tileImg = img;
          try { fwd.tilePrevVis = img.style ? img.style.visibility || "" : ""; if (img.style) img.style.visibility = "hidden"; } catch (e) {}
          try { if (document.body.classList) document.body.classList.add("lx-hero-armed"); } catch (e) {}
          setTimeout(function () {
            try {
              if (fwd.staged && document.querySelector && !document.querySelector(".detail-open")) lxHeroUnstageForward(fwd);
            } catch (e) { /* sem desfazer, o voo usa o clone encenado */ }
          }, 800);
        }
      } catch (e) { /* sem a encenação, vale o voo criado no escaneamento */ }
    } catch (e) { /* sem a captura, o detalhe abre como antes */ }
  }
  function lxHeroScan() {
    try {
      lxHeroCss();
      if (lxHeroReduced() || lxHeroOff()) return;
      var detail = null;
      try { detail = document.querySelector ? document.querySelector(".detail-open") : null; } catch (e) { detail = null; }
      if (detail) {
        lxHeroHadDetail = true;
        lxHeroDetailGoneAt = 0;
        if (lxHeroPending && (Date.now() - lxHeroPending.at) > 800) { try { lxHeroUnstageForward(lxHeroPending); } catch (e) {} lxHeroPending = null; }
        if (detail !== lxHeroDetailEl && lxHeroPending) {
          if (lxHeroStartForward(detail, lxHeroPending)) lxHeroPending = null;
          else { try { lxHeroUnstageForward(lxHeroPending); } catch (e) {} lxHeroPending = null; }
        } else if (!lxHeroPending) {
          /* Detalhe aberto sem toque num pôster (busca, notificação):
             nunca esconde o conteúdo dele. */
          try { if (document.body && document.body.classList) document.body.classList.remove("lx-hero-armed"); } catch (e) {}
        }
        return;
      }
      if (!lxHeroHadDetail) return;
      var ret0 = lxHeroReturn;
      /* Volta encenada: o clone já está no lugar do detalhe — o voo
         começa no mesmo quadro em que ele some, sem esperar os 60 ms
         (que eram o quadro da grade com o pôster parado). */
      if (ret0 && ret0.staged) {
        lxHeroHadDetail = false;
        lxHeroDetailGoneAt = 0;
        lxHeroDetailEl = null;
        lxHeroReturn = null;
        if (ret0 && (Date.now() - ret0.at) <= 1500) lxHeroStartReturn(ret0);
        else lxHeroUnstage(ret0);
        return;
      }
      if (!lxHeroDetailGoneAt) {
        lxHeroDetailGoneAt = Date.now();
        try { setTimeout(function () { lxHeroScan(); }, 70); } catch (e) { /* sem o reagendamento, vale o intervalo */ }
        return;
      }
      if ((Date.now() - lxHeroDetailGoneAt) < 60) return;
      lxHeroHadDetail = false;
      lxHeroDetailGoneAt = 0;
      lxHeroDetailEl = null;
      var ret = lxHeroReturn;
      lxHeroReturn = null;
      if (lxHeroClone) { lxHeroDetach(lxHeroClone); lxHeroClone = null; }
      if (ret && (Date.now() - ret.at) <= 1500) lxHeroStartReturn(ret);
    } catch (e) { /* sem o escaneador, o detalhe abre como antes */ }
  }
  window.__lxHero = {
    css: lxHeroCss, scan: lxHeroScan, capture: lxHeroClick, tag: lxHeroTag, flip: lxHeroFlip,
    reduced: lxHeroReduced, off: lxHeroOff, pending: function () { return lxHeroPending; },
    forward: lxHeroStartForward, back: lxHeroStartReturn, unstage: lxHeroUnstage, unstageForward: lxHeroUnstageForward,
    armed: function () { try { return !!(document.body && document.body.classList && document.body.classList.contains("lx-hero-armed")); } catch (e) { return false; } },
    applied: function () { return LX_HERO_CSS_DONE; },
  };
  try {
    if (typeof document !== "undefined" && document && document.addEventListener) {
      document.addEventListener("click", lxHeroClick, true);
    }
  } catch (e) { /* sem o ouvinte, o detalhe abre como antes */ }
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxHeroObs = new MutationObserver(function () { lxHeroScan(); });
      lxHeroObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, vale o intervalo abaixo */ }
  try { setInterval(function () { lxHeroScan(); }, 350); } catch (e) { /* sem o intervalo, vale o escaneador */ }
  try { lxHeroScan(); } catch (e) { /* sem o escaneador, o detalhe abre como antes */ }

  /* ---- Pré-aquecimento da primeira abertura do detalhe (2026-12-09, 5ª rodada;
     reforçado na 10ª rodada, 2026-12-10)
     Daniel: ao tocar no pôster, a transição é bonita, mas SÓ na
     primeira vez dá uma mini travadinha; na segunda e terceira já não
     trava. É o custo da primeira vez: o pôster do detalhe é maior que
     o da grade (decodificação nova, em tamanho maior), e é a primeira
     vez que o compositor monta as camadas da animação do herói. Não
     dá para pré-compilar shader por JavaScript — mas dá para tirar o
     trabalho pesado do caminho do toque.
     Por que o aquecimento da 5ª rodada não bastava (causa raiz,
     provada no código): (1) ele só decodificava até 4 pôsteres
     visíveis, no tamanho da grade — o pôster do detalhe é OUTRO
     <img> (.detail-poster-in), maior, e a primeira rasterização dele
     em tamanho grande caía no toque; (2) o quadro forçado do clone
     tinha 2×3 px — aquece o transform, mas não a rasterização em
     tamanho real nem a animação de opacidade do detalhe; (3) ele só
     rodava 2,5 s depois de abrir — quem tocava num pôster antes
     disso não tinha aquecimento nenhum. Agora: roda mais cedo
     (1 s), decodifica até 8 pôsteres visíveis, força um quadro do
     clone EM TAMANHO REAL com a transição verdadeira do herói
     (320 ms, mesmo easing, translate+scale+border-radius) e roda de
     novo no primeiro toque se ainda não tiver rodado. Discreto: só
     uma vez, só com o app visível, sem rede nova (as URLs já estão
     em cache) e sem tocar na transição — que continua exatamente
     como aprovada. Se o aparelho estiver com movimento reduzido ou
     transições desligadas, não há nada para aquecer. Diagnóstico:
     window.__lxWarmup {run, done}. */
  var LX_WARMUP_DONE = false;
  function lxWarmup() {
    if (LX_WARMUP_DONE) return true;
    try {
      if (typeof document === "undefined" || !document.body) return false;
      if (document.visibilityState && document.visibilityState !== "visible") return false;
      if (lxHeroReduced() || lxHeroOff()) { LX_WARMUP_DONE = true; return true; }
      if (document.querySelector && document.querySelector(".detail-open")) return false;
      var imgs = [];
      var orderedTiles = [];
      try {
        var nodes = document.querySelectorAll ? document.querySelectorAll(".tile-press img") : [];
        /* Primeiro os visíveis: as imagens da grade são loading="lazy"
           e as abaixo da dobra nem foram buscadas — aquecer as 8
           primeiras do DOM quase nunca inclui o pôster tocado quando
           o Daniel rolou a grade. Visível = retângulo dentro da
           janela; o resto completa por ordem do DOM. */
        var vw = (typeof window !== "undefined" && window.innerWidth) || 0;
        var vh = (typeof window !== "undefined" && window.innerHeight) || 0;
        var vis = [], rest = [];
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          var r = null;
          try { r = n.getBoundingClientRect ? n.getBoundingClientRect() : null; } catch (e) { r = null; }
          var isVis = false;
          try { isVis = !!(r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw); } catch (e) {}
          (isVis ? vis : rest).push(n);
        }
        orderedTiles = vis.concat(rest);
        for (var j = 0; j < orderedTiles.length && imgs.length < 8; j++) {
          var src = orderedTiles[j] && (orderedTiles[j].currentSrc || orderedTiles[j].src);
          if (src && imgs.indexOf(src) < 0) imgs.push(src);
        }
      } catch (e) { /* sem os pôsteres, só o compositor aquece */ }
      imgs.forEach(function (src) {
        try {
          var im = new Image();
          im.decoding = "async";
          im.src = src;
          if (im.decode) im.decode().catch(function () {});
        } catch (e) { /* sem a decodificação, vale o voo normal */ }
        /* Decodifica também no tamanho do detalhe: o <img> do
           detalhe é outro elemento, maior — sem isto, a primeira
           rasterização em tamanho grande caía no toque. */
        try {
          var imBig = new Image();
          imBig.decoding = "async";
          imBig.width = 360;
          imBig.src = src;
          if (imBig.decode) imBig.decode().catch(function () {});
        } catch (e) {}
      });
      try {
        /* Quadro do clone EM TAMANHO REAL, com a transição
           verdadeira do herói (320 ms, mesmo easing): o quadro de
           2×3 px da 5ª rodada não aquecia a rasterização em tamanho
           real. O clone nasce fora da tela (esquerda, -1000 px) e
           invisível (opacity 0), voa 24 px e some — nada aparece. */
        var warm = document.createElement("div");
        warm.className = "lx-hero-clone";
        /* Tamanho do primeiro pôster VISÍVEL (não o primeiro do DOM,
           que pode estar abaixo da dobra): o quadro aquece a
           rasterização no tamanho que o Daniel vai tocar. */
        var firstTile = orderedTiles.length ? orderedTiles[0] : null;
        if (!firstTile) {
          try {
            var tiles = document.querySelectorAll ? document.querySelectorAll(".tile-press img") : [];
            firstTile = tiles && tiles.length ? tiles[0] : null;
          } catch (e) {}
        }
        var wRect = firstTile ? lxHeroRectOf(firstTile) : null;
        var wW = (wRect && wRect.width) || 120, wH = (wRect && wRect.height) || 180;
        warm.style.cssText = "position:fixed;left:-1000px;top:-1000px;width:" + wW + "px;height:" + wH + "px;opacity:0;pointer-events:none";
        var wimg = document.createElement("img");
        if (imgs[0]) wimg.src = imgs[0];
        warm.appendChild(wimg);
        document.body.appendChild(warm);
        try { if (warm.getBoundingClientRect) warm.getBoundingClientRect(); } catch (e) {}
        warm.style.transition = "transform " + LX_HERO_FWD_MS + "ms " + LX_HERO_EASE + ", border-radius " + LX_HERO_FWD_MS + "ms " + LX_HERO_EASE + ", opacity 120ms ease-out";
        warm.style.transform = "translate3d(24px,0,0) scale(1.05)";
        warm.style.borderRadius = LX_HERO_DETAIL_RADIUS + "px";
        var remove = function () { try { if (warm.parentElement) warm.parentElement.removeChild(warm); } catch (e) {} };
        setTimeout(remove, LX_HERO_FWD_MS + 120);
      } catch (e) { /* sem o quadro, vale o voo normal */ }
      /* Sem nenhum pôster na grade ainda (o React não montou, ou o
         catálogo está vazio): não marca como feito — as tentativas
         de 2 em 2 s tentam de novo. Com o catálogo vazio, as 6
         tentativas se esgotam sozinhas e nada quebra. */
      if (!imgs.length) return false;
      LX_WARMUP_DONE = true;
      return true;
    } catch (e) { return false; }
  }
  window.__lxWarmup = { run: lxWarmup, done: function () { return LX_WARMUP_DONE; } };
  /* Disparo com tentativas: o aquecimento de tiro único se perdia
     para a sessão inteira se aos 2,5 s o app estivesse oculto ou um
     detalhe aberto (lxWarmup retorna false e nada tentava de novo).
     Agora tenta 1 s depois de abrir e, se não conseguir, de 2 em 2 s
     até 6 vezes — e o primeiro toque no app também roda na hora. */
  try {
    var LX_WARMUP_TRIES = 0;
    (function lxWarmupTry() {
      LX_WARMUP_TRIES++;
      var ok = false;
      try { ok = lxWarmup(); } catch (e) { ok = false; }
      if (!ok && LX_WARMUP_TRIES < 6) {
        try { setTimeout(lxWarmupTry, 2000); } catch (e) {}
      }
    });
    setTimeout(lxWarmupTry, 1000);
  } catch (e) { /* sem o aquecimento, a primeira abertura custa o normal */ }
  /* Quem toca num pôster antes do aquecimento de 1 s não tinha
     aquecimento nenhum (5ª rodada). O primeiro toque no app roda o
     aquecimento na hora — não a tempo do voo desse toque (que já
     começou), mas a tempo do segundo, e o voo do primeiro já tem o
     clone encenado no toque. */
  try {
    if (typeof document !== "undefined" && document && document.addEventListener) {
      document.addEventListener("pointerdown", function () { try { lxWarmup(); } catch (e) {} }, true);
    }
  } catch (e) {}

  /* ---- Sombra maior nas letras do detalhe com o degradê desligado
     (2026-12-09, pedido do Daniel) ----
     Com o degradê desligado, o texto do detalhe (título, ano, nomes)
     fica direto sobre a imagem de fundo — e o sombreado que já
     existia (.detail-art-text, no CSS da original) às vezes não
     bastava para ler, dependendo da imagem atrás. A camada amplia
     esse sombreado: letras com sombra maior, mais ampla e um tom
     mais esfumaçado/escurecido, como se as letras fizessem sombra —
     só que maior. É só CSS, por cima do da original (mesmos
     Daniel (2026-12-09): não é só o título — é TODA a descrição na
     frente do cartaz (título, ano/duração, direção, roteiro, elenco,
     nota) que às vezes fica ruim de ler conforme a imagem atrás.
     Por isso o sombreado maior e mais escurecido cobre o bloco
     inteiro (.detail-art-text e todos os descendentes), e não só
     alguns seletores. A regra usa os mesmos seletores da original
     (ou * dentro do bloco, mesma especificidade), injetada depois,
     então vence sem !important: nada muda com o degradê ligado, que
     nem usa .detail-art-text. As pastilhas de notas dos sites ficam
     no mesmo cabeçalho sobre o fundo, então levam o mesmo sombreado.
     Diagnóstico: window.__lxDetailShadow {applied} diz se o CSS
     já foi injetado. */
  var LX_DETAIL_SHADOW_DONE = false;
  function lxDetailShadowCss() {
    if (LX_DETAIL_SHADOW_DONE) return;
    try {
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.textContent = ".detail-art-text,.detail-art-text *{text-shadow:0 2px 3px rgba(0,0,0,.97),0 3px 8px rgba(0,0,0,.95),0 6px 18px rgba(0,0,0,.92),0 10px 40px rgba(0,0,0,.88),0 0 70px rgba(0,0,0,.82),0 0 130px rgba(0,0,0,.68)}"
        + ".detail-art-text{border-radius:18px;padding:12px 16px;background:radial-gradient(120% 100% at 50% 40%,rgba(0,0,0,.88) 0%,rgba(0,0,0,.72) 55%,rgba(0,0,0,.32) 85%,rgba(0,0,0,0) 100%)}"
        + "[aria-label=\"Notas dos sites\"] span{text-shadow:0 2px 3px rgba(0,0,0,.97),0 3px 8px rgba(0,0,0,.95),0 6px 18px rgba(0,0,0,.92),0 10px 40px rgba(0,0,0,.88),0 0 70px rgba(0,0,0,.82)}";
      document.head.appendChild(st);
      LX_DETAIL_SHADOW_DONE = true;
    } catch (e) { /* sem o CSS, o sombreado da original segue */ }
  }
  function lxDetailShadowScan() { try { lxDetailShadowCss(); } catch (e) { /* sem o CSS, vale o da original */ } }
  window.__lxDetailShadow = { scan: lxDetailShadowScan, applied: function () { return LX_DETAIL_SHADOW_DONE; } };
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxDetailShadowObs = new MutationObserver(function () { lxDetailShadowScan(); });
      lxDetailShadowObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, vale a injeção direta abaixo */ }
  try { setInterval(function () { lxDetailShadowScan(); }, 1000); } catch (e) { /* sem o intervalo, vale o observador */ }
  try { lxDetailShadowScan(); } catch (e) { /* sem o CSS, vale o da original */ }

  /* ---- Sons V6 + feedback tátil (2026-12-09, padrão oficial) ----
     Daniel aprovou a V6 como o som oficial do Lumière: uma só família
     de timbre (piano/corda de madeira quente, Lá 440 Hz) com o chiado
     suave do projetor a 24 fps onde faz sentido — luz/cinema, nada
     eletrônico. Os 6 MP3 vivem em assets/sounds/ das fontes e o gerador
     da Web os embute em data URI (LX_SOUND_DATA) — binário não
     viaja no push, e sem qualquer um deles o build falha (não se
     finge som que não existe).
     Regras (combinadas com o Daniel, ver PLANO-SONS-E-HAPTICS.md):
     - Por padrão, SÓ a intro ligada (pedido do Daniel, 2026-12-09):
       o mestre em Ajustes → Sons vem ligado, mas só a intro vem
       ligada; adicionar, assistido, favorito, roleta e microfone
       vêm desligados e o usuário liga os que quiser. O interruptor
       guardado de cada som vale mais que esse padrão.
     - Intro SÓ na primeira abertura com os sons ligados (a primeira
       abertura "audível"): o marcador introPlayed só é gravado quando
       a intro toca de verdade — com os sons desligados, a primeira
       abertura passa em silêncio e a intro fica para a primeira
       abertura depois de ligar os sons. Sem autoplay enganado: o
       WebView bloqueia áudio sem gesto do usuário, então se o play
       inicial for recusado, tenta de novo no primeiro toque na tela
       (e rearma a cada recusa, até tocar). Correção 2026-12-09: a
       intro toca SÓ quando o app abre no boas-vindas — isto é,
       quando o onboarding ainda não foi concluído (settings.interests
       vazio, o mesmo sinal que o app usa para mostrar o boas-vindas
       em vez do menu). Num app já salvo, que abre direto no menu, a
       intro NÃO toca — o replay único da v7 (introReplayV7), que
       fazia a intro tocar uma vez no menu depois da correção, foi
       removido. O marcador da intro vive DENTRO do banco do app
       (kv "lx:introPlayed"), não na chave separada da camada: o reset
       do app ("Redefinir o app") zera o banco e, com ele, o
       marcador — então, depois de formatar, a primeira abertura
       volta a tocar a intro, mesmo que o reset tenha sido feito
       ainda na versão antiga. O marcador velho da chave da camada é
       ignorado e apagado quando o app abre no menu.
     - V7 (2026-12-09): tirando a intro (intocada, pico 0,45), os
       outros 5 sons ficaram bem mais sutis — arquivo com pico 0,15
       (v6 era 0,38) e volume de reprodução 0,6 (roleta 0,7), quase
       uma mini vibração, para não sobressair. A prévia "Ouvir" usa
       o mesmo volume do som de verdade.
     - Haptics CURTO e RARO, só em: adicionar, assistido, favoritar,
       confirmar nota, resultado da roleta, ligar/desligar um ajuste,
       erro/aviso (duas curtinhas) e microfone (ao começar a ouvir e
       ao parar/enviar). NADA em abrir detalhe, trocar de aba, rolar,
       digitar ou cada clique. Plugin @capacitor/haptics (vibrate
       curto de 12 ms); sem ele, navigator.vibrate. O plugin usa o
       vibrador da plataforma — que o sistema pode silenciar — e há
       o interruptor em Ajustes → Feedback tátil, LIGADO por padrão.
       Não há API em JS para ler o interruptor de hápticos do sistema.
     - Favorito toca o som SÓ ao marcar (não ao desmarcar); assistido
       e adicionar, só ao marcar/entrar na lista (não ao desfazer).
     - Nota (0–10, filme, temporada e episódio) confirma no blur do
       campo: háptico curto quando o valor mudou — sem som.
     - Roleta: o som toca ao girar; o háptico, quando o resultado
       pousa (.roulette-landed). Bug corrigido (2026-12-09): o botão
       da roleta muda o texto para "Girando…" no MESMO toque (o React
       redesenha antes de o clique chegar ao ouvinte do documento),
       então o classificador, que só conhecia "Girar a roleta", não
       via som nenhum — os outros botões só mudam depois, por isso
       só a roleta falhava. Agora "Girando…" também vale como girar,
       e o observador do DOM toca o som se vir a roleta girando
       (.roulette-spinning) sem que o som já tenha tocado no giro.
     - Erro/aviso: texto de erro vermelho novo na tela ou o erro da
       câmera ("Não foi possível abrir a câmera…") → duas curtinhas,
       no máximo uma vez a cada 5 s.
     Os ganchos são por delegação no DOM (o app original não é
     tocado): o clique lê o estado ANTES da mudança (aria-pressed e
     rótulo no momento do toque), porque o React só redesenha depois
     — EXCETO a roleta, que redesenha no mesmo toque (ver acima).
     Diagnóstico: window.__lxSounds {play, haptic, classify, ...}. */
  var LX_SOUND_DEFS = {
    intro: { file: "intro-projetor.mp3", pt: "Intro do projetor", en: "Projector intro", vol: 1 },
    adicionar: { file: "adicionar.mp3", pt: "Adicionar à lista", en: "Add to list", vol: 0.6 },
    assistido: { file: "assistido.mp3", pt: "Marcar assistido", en: "Mark watched", vol: 0.6 },
    favorito: { file: "favorito.mp3", pt: "Favorito", en: "Favorite", vol: 0.6 },
    roleta: { file: "roleta.mp3", pt: "Roleta", en: "Roulette", vol: 0.7 },
    microfone: { file: "microfone.mp3", pt: "Microfone", en: "Microphone", vol: 0.6 }
  };
  /* Padrão por som quando o usuário nunca mexeu no interruptor
     daquele som: só a intro ligada (pedido do Daniel, 2026-12-09). */
  var LX_SOUND_DEFAULT_ON = { intro: true, adicionar: false, assistido: false, favorito: false, roleta: false, microfone: false };
  var LX_SOUND_IDS = ["intro", "adicionar", "assistido", "favorito", "roleta", "microfone"];
  /* Mestre: ligado por padrão (só a intro soa sem mexer em nada —
     ver LX_SOUND_DEFAULT_ON); desligar o mestre cala tudo. */
  function lxSoundsEnabled() { return lxWebGet("soundsEnabled") !== false; }
  function lxHapticsEnabled() { return lxWebGet("hapticsEnabled") !== false; }
  /* Interruptor por som, sem olhar o mestre: o guardado vale; sem
     nada guardado, vale o padrão (só a intro ligada). */
  function lxSoundSetting(id) {
    var map = lxWebGet("soundOn");
    if (isRecord(map) && typeof map[id] === "boolean") return map[id];
    /* Legado: antes da V6 o microfone tinha o seu próprio
       interruptor (micSound=false); quem o desligou segue sem ele. */
    if (id === "microfone" && lxWebGet("micSound") === false) return false;
    return !!LX_SOUND_DEFAULT_ON[id];
  }
  function lxSoundOn(id) {
    if (!lxSoundsEnabled()) return false;
    return lxSoundSetting(id);
  }
  /* Os 6 MP3 da V6 embutidos pelo gerador (data URI): a Web é só
     arquivos de texto no repositório, então o som viaja no JS. */
  var LX_SOUND_DATA = {"intro":"data:audio/mpeg;base64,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TUGbomWw9Imwrs+uRpywK81ICvhGJoKAxNhPpA6XPGydtm+HzU7wQRiQweLWss2ycbeilnWMEQu+cq4WiVM/+hUeZIex/ldQo0tn/kTRhRFvFmoR6EfR//3f/qT8xb1KCn4N1QAJiJGEFEzKCOCBFlJ0gzBJAhQUwQEExW9hctkxOrtr5MkPxXdMmajC4bkKZZ6CoLzylCiRaiC0+LONUyf4Mc5/Wv8LmFX123cpI/YJ/ekUbxb+vGJFySosRtpABbocNP/7UMTrAAqYpSeMMMqBiZhktPQKMB1VNMaQo4BQYXEuxk0nAzVZGOQ2IBjfw5B+ZedVyZRRYHZxys7IbgU3IJRtf/ORRwwvTPmf59zUcKobxV9gYiIAwJf2sZ9f1Iv+a+i/qRVmRpkBXAVSC4lrI1TRdZPZL5m7KwqdA5qkzIh1JImfNlZVXDKuJUFRJF/3InBRqX/VqAmNVI/8wQlcq6qSX456Hd6c7lXWdSF/Z/d//t+sb/a1VUDQEwB4AMIoIFgRShX3ABRcT2gwEA3qDAj/+1DE7IAMuLsnrCTLAU6X5LGEjWjSp6ECbDC1ib/g3MIM4pyY/iNATSCeY3fV//////+ljbbKjTcYAADPFru2ywcHcf5ljXZl0ZJH/ppgm9dNUaPv9dum6LRZAYjiX7tWEvJPTaf/t7tFI1H03r+n/++SBIpN3oBxJqmiYD6VO4aDQLPzXOKo+XS5QaWlE2WUrjskFEaUMUpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqKIkAABUIjQEcBVUiHv3wB//tQxO0ACxS5HSekS8FnFKS1hhlQQFFVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7QMTxAEn0mR1sJGkA7I/jpYMNIFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxPwAR8CHH6wkysCZjGQw8wyMVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDE34HB1A8eiA0gIA4Ao1QgAAdVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMTWA8AAAf4AAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","adicionar":"data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYyLjEyLjEwMgAAAAAAAAAAAAAA//tAwAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAAJAAAGnAB6enp6enp6enp6eomJiYmJiYmJiYmJmZmZmZmZmZmZmZmpqampqampqampqbm5ubm5ubm5ubm5yMjIyMjIyMjIyMjY2NjY2NjY2NjY2Ojo6Ojo6Ojo6Ojo//////////////8AAAAATGF2YzYyLjI4AAAAAAAAAAAAAAAAJAPMAAAAAAAABpy6lFgdAAAAAAD/+7DEAAAEUCc5VMEAKWoKar87pIEAAC5uAAABLEszsSAQAAA4WLUmZ2/4HD0/5iPAHbDw9/gAgAMAQQJn6FxWC0AAAAAAAAeBUCmcBAlMn6Le4II0zQC4yyHgwGIsyRLUeFcqhgYDA6KgUCArAxySwmAkCMB44QSQU5Kq1r7ersdhycquH/hhhyGcs6X/wdCSjeoIU5a/AAAATSBogSY1mZ8PPMZEuoGSkEoxViMoCqhksO0ohE4N3nv2QUAca8GLCQFdgKCaYuKQjlU8sounaJSmAUYH6P1Yh5ERH9Eq9wdQka4AAAARFgypmYiIHYweUZTl8KUGrFzT6ULnFrShF7pXExbVrVc4SBQNeAIGDYPCQgJMoaAwpeiyz0FApXSdkZQLnb2ZSujCWzq6B0CUrwAAAGcrGUFMUgcHGxCJqnO1yDybz3OQKxCoqfB4zlpNH0jqCBKzzwVhJh1+Bh7+EaI2geXTLaQl0zatCAwBZt7pLFARtge6+giRo84AAABVIKvTQAuSBgm0MJE1VAFsjFRssf8QqAnza1H6Uz4l3qClZirwQTCA6iw5cqsZWCVBzW1HJmDjsvsD3JBnsXCKy9YVTEFNRVXqCZGUzwAAAEAxZVYYCHIRD4wNpyXhGohWnkG2gbADGJtXoYNeOJz/Aom5P8GDJ4sfHmTxRojG81poxVXNEBWUDTgpH5fCjYITUExBTUUzLjEwMKr7CFCCvgAAAGFgxCAsyeISi7gEtdkiXUDM+WFXATIclfBVxSxRnPcIAmKsACFheBsJYEWNryIShwIo9wRqG2NoggftOzrBHzuX/ApStN8AAABFUuEnKP/7EMTwAMUIMV/dhgAgkYYqOY08XQXJ2kQBZsDUrWQqHixIAG2DSn6cU6AofyEAAAQagA4D/CICQCCoGSEZHEAYUiDXwIPGFDLbyOONJFiycwIBAOsidG3v/UpCtQqGqoCXCGD0ej0W//sQxPMAxRQxT8zhhSCPhip5h42NBwAAGhJpcK1oUAYjUOEBzbwou7EbtUVRjHB8SDUBWHQN4cAxAgfQZewvoGFx0B8QxogryICC4avFLitSaNkvEoDmE4VyYUXiLGJd+VBzxzyJjMH/+xDE9gDE4DFTzOHlIJIFqnmcMKU4TKT1F780SLhoQci5Pl4xLpd0f5ohUggXy+mpIyWC9N//8zggPW4FTfFhVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMT5gMTwLVHMRewoi4YqeYetTVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxPsAxOgtU8xF6CiKhar5iD2EVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDE+oDEwC1PzEHoKIuFqXmcPBRVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMT/gESoLVXMQegotIanPraQBFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//swxP+AEWThR/m6AAgAADSDgAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV","assistido":"data:audio/mpeg;base64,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Z78bBEy4QQogZY+CZYDCkQLAgMUD/NyugzOJuE3ClxbBCotX+13yHnyI//sQxP0AxRQxV8xh5OiTBmq5haXFk0TRfKn//5FSkU0yqXikXzT///y6ZGaZqkZJmhdMv////zNM1SMkzQ1MjqzVIyT/////////0ETI6s8lTqlZLDTgAACmIMDmEOCNKM/SCgZSXJP/+xDE/QDFFDFXzGHhqJOGKnj8PDUW00VDNCTyiEhgICFUBAV6KRDYwV/hRoV8U0FNt2VMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMT9gMUsNVPM4SVglYZp+YeZHVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxP2AxPwxU8xhgaiZhel5jDydVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+1DE/4AFCDFT1YeAKxrC6v85QJhVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxOWDxqA3KbzxgCgAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=","favorito":"data:audio/mpeg;base64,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POiggoVpuPwcNEGk+ZJbsyq1//4OTDjE90B8piT/Rr///MgBNThfwtJWhp2sbn///7iRZlDTGD1pVVs/Vpf////sRunzrxu3S7qynLtX//////medhwIDDwiPCL6//sQxPoAREQrTcw86KCUhWe8/LRsgQHAm8H//7wfOARwIGTn///AcH5MQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqr/+xDE9oDEQCtNzD1IoHsFafjMFDSqqgQAB1nRLUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMT5AMSoKz3svawggoVpuPwcNFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxPeAxFArScZh4WB+hWl5h51MVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+1DE/4AExDFL1YWAKoKcKH81kEBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxNkDwLQBGrwAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=","roleta":"data:audio/mpeg;base64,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WovAs4XoMDwFQ3df//ugxP+AB8ibL7kGgAeWwup/P9SA/////////////9VJBGwRvygA0ul6f/////////////7wtbuVu7/e+4BHj2xtEImQuQoxTgkQ3iNk0IUMJVDdOVUpg2VC9ARJLTqqWw7WOTamyUcbXI53Iozlzj+ZnzPecrTUZz+e+eZrfM98bDUQ0RiJdSNolCns0MrDUSuS3qe5bhKiLPBkaE5bUDQhBUFTsO3VVdGCQ19raSJiC/Kg71cYpXj4E3BGR9ChNigAYE9w4TjtlomkAG8pxyrBs5YFRo6r1SbqgJHr1Sb9gxN9Jj41X/aHrGPalSvrhhUOiXET5VxIqISrodPFRESaAkQlEh79MSpMQU1FMy4xMDCqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqlRK4AARphFmaaFEqsVGgOFZg0DVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVV//tgxOgADZS7U/zzACGMG6d89I1cVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVV//sQxOCDwoQtHQCFJKgAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVX/+xDE1gPAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVl5h4mHl7hmhY+mkrcf/7EMTWA8AAAaQAAAAgAAA0gAAABDYZAMA1AXDAzAMIw3UHoMKnC7QQADLTMBIAAjBLgBgxAQDbMJwEnwSACKBGCRghZgH4AkZCgLBmvrncpgBYBWYC6AiGBuB4YQwLRjKIUGLQUOTA//sQxNYDwAABpAAAACAAADSAAAAEXiQAKWpgmAHGA2BqYvgXBjQAwmL0HE0rNgpgSgAmB6ASAgBFzmDCEgYSooxggB+mFeA+ye40mlWKW/pk9E4DCpBVMPoLgxJQ1TGXBuMdIfqVQRD/+xDE1gPAAAGkAAAAIAAANIAAAAQ761WvqVIagYBcwKQGwKAAYnAVRhKgfmHWJqYWAmhhJAWmI6GJWmYZgCIzwQAYWoSYU3aYluhWYSAEZgGBXGEEEWBggjAsA8MFgFMwYQPrlyXT0f/7EMTWA8AAAaQAAAAgAAA0gAAABOs0gGAHZEjgio0B+1YFV1YzBQAyMDUD4RAlp5jII4MAGMI8DcwhgXjAgBIqR+xbivK9igQDsORwLMMlV2pvDz8Sl+wsAGYEIEhgWgtmAgBAYFAI//sQxNYDwAABpAAAACAAADSAAAAEYJAiMDoAMwWwFVmhQBswFwB4jcv2qW9Q2KWVWsIs1zF8mdyNobubsSu3B8OGBiAeYDAHhgNgWmCEBAFAEzAyAAMF0A0QAmGASBqYCABhgDAFGAf/+xDE1gPAAAGkAAAAIAAAP8KAAAQAuYIoBJgIATGAuAfvPHDWq+8Pw7a7nuhnopLPw//////////////MEoCwUA9MBMEIKAPkIDJgEgNmB2BL//////////////j9m+P/n5hgztrU2v/7sMT/gD7eD1X5/yYJmI0qP55gAG0BlFiCVACYP4XwFcNAKomgYR3wUNG6JrmoUJ9Eq0uXIw/NOTItSWzn+tamJUkJdANMBp54CqPTsREhUNJBoc8gIg6uRu86Bi1z5UaCoKvEpj5GdlcRc6RJFnzyJGvMzMxgeI+1tSSJ4c5PyeGAR5tkENEVxPg22xUnMPpN6HhCEG9SxGy+oNMGthtLGYU1UvjM3w1Wqp0mMjCoTdUpwmaMwpQqdBp555GWUBeHaZIRA1ryrXiL5GVd8sdptDWq/9DrAOSLROWCoBYoGg+ZAMB44GgVRkq2quRBsWUUcaSSoplMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sgxP+ATBixQ+ekbqCMBmQkZKTFVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVf/7EMTWA8AAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV1SHd2h1V1V1XW2SNs//sQxNYDwAABpAAAACAAADSAAAAEokgCQJpmCDgTZghASUYD0BmmATgJIcABgYAvMSeC8DBwBOIwNUMuMEIA4lbIQYiIGiGC5ABBiMZB8bR+JGMoVIYUYRmKMmsc8bfekCIiMrPcxc3/+xDE1gPAAAGkAAAAIAAANIAAAAR0lTYZBMaDA03AjLopgdg8APwZaLxhhzHDE8YxLZuF0GTD+aDQRw9CPxdzxtmgg6Z/PZMVjERUNXN4z+ojW5+NHWU0avjLRJwt1LEOR80ELAUjxP/7EMTWA8AAAaQAAAAgAAA0gAAABCMzMpDMSC0CnQDJo1qwDnpYNFs83ugjDRhl8Xwzt4cNTG43+exETDKwkMeiUySeTQI/MaGMxSYwEdTKRoMfmUx4sTLgqsZ/nrDD/FhiBgnARjgc//sQxNYDwAABpAAAACAAADSAAAAEAIkAIBmDgElSEAcwwPTDgfMhAUwMHzGxONOkwwGUgUSjCAS/////edvwaDTCoXMLgEyANjGQyMSAIxELDHxQMvDIzCHzAQ2CDeZYH5gQSmQA4ZH/+xDE1gPAAAGkAAAAIAAANIAAAATHRi8zg0Hg4piAEGLEWZGDfe///3v/3//zGgWMgh0OB7+GJxGGC8wMAjFYHBAYMQAgqAwwkAnrAQUIQSYiB5iMAl5BYTiMQhUYmHgSpaYkH5hoBv/7EMTWA8AAAaQAAAAgAAA0gAAABFqTCQSMEiIweCzG4o5z/////////////////MNgsMGJhkNiwPMAg8FB9Lz/////////////8OMZgcjmPQ0YoAJh8FmWAaYPDSrd6vkwRkskjaSR//uQxP+AAAAB/hQAACfQwub/P8BIwfo9AFoAxEYE2PIcBKT2IVaCX00EKfApBqDUcxKB8yqrWpJsN7eqxF1fFw3AtaqtmxfrVqrKq/KpF1//qqrNSt/DMzFOBoRC4LHvDTg7uQCp6FRoLQmCs8GhKhvlj1Y2ZuERYGn2/2duZuQDvOv1raYpITqhRa2Uz8uA/DXGUYAkFcDgEnr8RUz70dXXV1mGmO7bHszXqw1yIlVWOGshqq7M2zdJqusZoKUCoSBrnQ0DTodrUDoq5T5YGQCZg0d9lwlHlpITPU9Jb1Pnn6F1TEFNRVX//+ibX3AAAHAIBBVgqGsrcnTReMQ3i5ilREhERNKaFCwC5BWJoKaFN//8OCmxX/xMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQQAAAAPIk/MCPxeNN3RVhOBNhMAzKqrLAwAAAAAAYAsGyGJ6BqhgaASuapbOvmACAGYJD5z//twxMsADjTZVfz0AAGbFij89g1kAZwN0xDwNkNb+KDjOwRkswHQBTMAvBlzCMAPwwDEBRM2CB8DDbgVEwGAAZAAFAeAgxl4Cn8lWYcExj8Dv0XrazCmaO8xB3Jm9Dla9TxSYjHIljclW+4a+UWM6RwNCLh4TjW0AHFVfvAAAEqi2UfS9WiaPkWskbU339DqIbSfVMg0BQhEA4+8xWu2GK1ADwcMfzDlMWBCAF4gBwHWlptQAB5CRwxMSXf4YliJYM4bZJWK6gKx5p8AAAB+EH12Fs5QBXD1JeAiImZAsAWFEesggoGRIEL3HzoyoAMCxj8SFL3JUg1jMTE2xKsuMh06uBIwMp9XY7SERU4oNrbgKZrNWvkCofe/AAAAaeBiNfRUlYAeLfiha9U/C/AXXLG6HQjAEs3wmv/7EMTuA8YAMzGjPSToAAA0gAAABFmMyxhd0A6GhPgsMnKjcDEYCBlwkalBoEUbAfwfr5R/ZXDxU0HDDCqqTEFNRar5AML1zgAAAG0Bw3cTHpAKhPC2bCFqMwcgug/zP8D3IAQQDytR//sQxNYDwAABpAAAACAAADSCgAAEYwvqAsDRrwAAwCxNEKsgEK1iRsuQxb70NwcNDMMfREiNHK+qxQStTEFNRVVVVekCotXPAAAAe9DRx0iKcAJGvxQt+sPwHICT0UmRoDtFzBFLMYb/+zDE/4ABvCUcuHAAAiONpf8/wACkrtgflx34JDF7UjgpGPCLwY6UhVgYHIFHA8uS34wW4jJpPbPYRJVMQU1FVekAofSvAAAAagGDZYgDjBlcTEnwURHjMDALaPEofgjYrxLBUu5hyK34B4OlfgYDmGQgFAsUdEcYcbKg/Tb0A5gaStZPBGoIEQliq+ghKkxBTUUzLjEwMPoBwfX/+xDE94DFNDVV3YYAKJWGanmcPJzPAAAAakXocdFCnBASIdgBXQl+kQFy4OBkqBNRjh2upxLq9YJ56V+CJwWCnsIlzQpYIdKR1SEKQH4qXON4RXklJc9s9hEqTEFNRdgAoPOtAAAAYv/7EMT5gMTYMVnMPYion4ZpuY1gRKJHaYgvGDfIixPmoBdTMsoFhN0Qn0KMMIQARB3MOy3UCaPDngBAQSYnqIzIJEdYLDDRAdV/C2YKVDtF4JSASwH1DnquehNMQU1FMy4xMPsBsuWv//sQxPuAxRQxV8xF7CiOhip5nDyNAAAAWcJIVjByKcsiRLnAUtL/yygCnQ5LlAB9A2E1rWtX8BfHmrwLVBRKDQgvNDFgNaIkDCYPpflYovWxbsNXEUPltlrRJUxBTUUzLjEw2RCh9J3/+xDE/ADE4C9XzGHk6JKGKnmMvGXAAABmqEbJC9cOHWBMyfBSEeMwIQlA4CPdCjAVikMSOZM17YLo+U8CXpfZGURpR0ZjAWX2IRqT4gnBzoFlPbSaKI4Y1XwMTEFNRTMuMTAwqtoQsP/7EMT8AMTUMVXMPMqokoYquYw8XdSeAAAAbZUDJw4EvNRSYdgFTRP4cALPCcudgIE10fRIO7Abi5q8AvgGVDkKXoCCxvJAIoRPDpecmRA9BtnwksSQZO2WvC5MQU1FMy4xMDDYEKH0//sQxP0AxPwxUcw8zGiWBip5jLwVnQAAACSh7Rg65YbRFBLYQBOTYWAXmdxTOh3gRisVB5b7BdHlrgBAwrBHUZlHR2EBEwEKip96BZhBmhc4KkCwhxNWar6KMkxBTUUzLjEwMOkBoeP/+xDE+wDExDFVzDxMaI2GKrmIPQW8AAAATWJkN+jRPg5JF+cCDqZ6EAgafJyLqQH6D3Lm8vT+Aulq1wA0AWaOgGOyQg4AhR0RCVA4EcEQq1xkqgr1KTaLaLYlTEFNRTMuMTAwVVXqEP/7EMT9gMT8MUvMPExonAYp+Zw8nbH0nAAAAFqoE2gI1zgQ5GC+EETk2gwXefhidFOByCxImn6BtL2rgLciFDPSUUlJcgAcFCMKsfBUISpYSeBog3C8EL1XqjFMQU1FMy4xMDBV6gGh//sQxPuAxLgxUcw9amiTBip5jDA15KwAAAAOWBy0NCy2LBJpziA9c/ocAuOtDmcoHikUp5M0/YR59N+AkwKEogQtAVEGNT4hRCXHUP0SIvELpVEWTThE77tlVUxBTUUzLjEwMFVV6wL/+xDE+4DE5CtLzGHk4I8F6fmcPJ2x5JwAAABXKLS4B5d5C4pBIwwicm0PAVSwden4HoImE09YNxe18CcoyBVEqqoSxcQDgwGrL1sDVEaRh34GyK4iBmuVY1VlTEFNRTMuMTAwVVVV2f/7EMT6gMR4K03MYeRolAYqOPwwNRDB0psAAABXSTLZ1CKMe6UHogGct2oIIDXkVHoKEplLCzT+BPH0XoJzDAVZiw2gKrALxhYUImo4RyIj9wxdRcR3htoVnotMQU1FMy4xMDBVVVVV//sQxPsAxIApS8fh4yiXBim5jLxVVVVV+0DT874AAABdKZzmqMyYpep7oQhKhYTgbzQq/srjFYgYG+wbS5rwEqRkTGSoShKj0XY4XPUv0FKazIp8EbKJDCtjKugggoK7AAAAAxwaV/j/+xDE+wDEpC1JzGHhaJMGKbmIPQUIZaA3AaPL0k1tw2KkLgI4Q591joP8zUe/WAJAIMHZGZ2N1nogCAAAAAdoQeCYqbOAZVgYkKLVgSTFmwiDlzAoDErphRJQFT/ag2EEmjKV40RpMf/7EMT6AMRoK0vMPWwokgYpuYexTUn72Z1GPDEiSWI2P5/lr2TqwKD3avN8/+e77LGJv+7mPN7////+nzpKcHPy4kC4rUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxPqAxIQtSchh4aiQhio4/DBtVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDE+gDEVCtJzD1qaJOGKXmIPQVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7EMT5gMRkLUXMQegoj4WpuYhhBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//sQxPeAxDgpTcxB6CiEhWl5jDwdVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+zDE/4AE2C1F1YeAKaORpr81gABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+xDE1gPAAAH+HAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ==","microfone":"data:audio/mpeg;base64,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"};
  function lxPlaySoundFile(id, vol) {
    var def = LX_SOUND_DEFS[id];
    if (!def || typeof Audio === "undefined") return null;
    try {
      var a = new Audio(LX_SOUND_DATA[id] || ("./assets/sounds/" + def.file));
      /* Sem volume explícito, usa o volume do som (v7: 0,6 nos
         cliques/microfone, 0,7 na roleta, 1 na intro intocada). */
      a.volume = (typeof vol === "number" ? vol : (typeof def.vol === "number" ? def.vol : 1));
      var p = a.play();
      if (p && typeof p.catch === "function") p.catch(function () { /* sem som, a ação segue */ });
      return p;
    } catch (e) { return null; }
  }
  /* preview=true: o botão "Ouvir" dos Ajustes toca mesmo com o
     mestre desligado — é um toque explícito para conferir o som. */
  function lxPlaySound(id, vol, preview) {
    if (!preview && !lxSoundOn(id)) return false;
    return lxPlaySoundFile(id, vol) !== null || typeof Audio === "undefined" ? true : false;
  }
  /* Na Web não há plugin de haptics: vale o navigator.vibrate do
     navegador (onde ele existe — no iOS, não existe, e o feedback
     tátil simplesmente não acontece; nada quebra). */
  function lxVibrateOnce(ms) {
    try { if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms); } catch (e) { /* sem háptico, a ação segue */ }
  }
  /* kind: "tap" = uma curtinha (12 ms); "double" = duas curtinhas,
     para erro/aviso, via navigator.vibrate ([12, 90, 12]). */
  function lxHaptic(kind) {
    if (!lxHapticsEnabled()) return;
    if (kind === "double") {
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") { navigator.vibrate([12, 90, 12]); return; }
      } catch (e) { /* cai nas duas curtinhas separadas */ }
      lxVibrateOnce(12);
      setTimeout(function () { lxVibrateOnce(12); }, 130);
      return;
    }
    lxVibrateOnce(12);
  }
  /* A intro toca uma vez só, na primeira abertura com os sons
     ligados — e SÓ na primeira abertura. "Primeira abertura" aqui é
     o mesmo que o app entende por boas-vindas: o onboarding ainda
     não foi concluído, isto é, settings.interests está vazio no
     banco do app (lumiere-web-db-v1, o mesmo sinal que o app usa
     para mostrar o boas-vindas em vez do menu). Num app já salvo,
     que abre direto no menu (interests preenchido), a intro NÃO
     toca, mesmo que algum marcador antigo exista. O marcador só é
     gravado quando o play é aceito: se o WebView recusar o áudio
     sem gesto do usuário, tenta de novo no primeiro toque na tela
     (e rearma a cada recusa, até tocar).
     O marcador vive DENTRO do banco do app (kv "lx:introPlayed"),
     e não na chave separada da camada: o reset do app ("Redefinir o
     app") zera o banco — e com ele o marcador — então, depois de
     formatar, a primeira abertura volta a tocar a intro, mesmo que
     o reset tenha sido feito ainda na versão antiga. O replay único da
     v7 (introReplayV7) e o marcador velho da chave da camada
     (introPlayed em lumiere-web-layer-v1) são ignorados: abrir no menu
     apaga os dois, para não ficar lixo no navegador de quem já
     tinha a v7. "Limpar cache" também zera o kv — mas o portão
     (interests) continua bloqueando a intro no menu, então nada
     toca fora da primeira abertura. */
  var LX_INTRO_KV_KEY = "lx:introPlayed";
  function lxIsFirstOpening() {
    try { var s = loadDb().settings; var it = s && s.interests; return !(Array.isArray(it) && it.length > 0); } catch (e) { return true; }
  }
  var lxIntroRetryArmed = false;
  function lxIntroAlreadyPlayed() {
    try { var kv = loadDb().kv; return !!(kv && kv[LX_INTRO_KV_KEY]); } catch (e) { return false; }
  }
  function lxMarkIntroPlayed() {
    try { kvPut(LX_INTRO_KV_KEY, "1"); } catch (e) { /* sem marcar, a intro pode tocar de novo na próxima abertura */ }
    lxClearLegacyIntroMarkers();
  }
  function lxClearLegacyIntroMarkers() {
    lxWebSet("introPlayed", null);
    lxWebSet("introReplayV7", null);
  }
  function lxClearIntroMarkers() {
    try { var d = loadDb(); if (d.kv) delete d.kv[LX_INTRO_KV_KEY]; saveDb(); } catch (e) { /* sem limpar, o portão do menu já bloqueia a intro */ }
    lxClearLegacyIntroMarkers();
  }
  function lxArmIntroRetry() {
    if (lxIntroRetryArmed) return;
    lxIntroRetryArmed = true;
    var retry = function () {
      lxIntroRetryArmed = false;
      try { document.removeEventListener("pointerdown", retry); } catch (e) {}
      try { document.removeEventListener("touchstart", retry); } catch (e) {}
      lxMaybePlayIntro();
    };
    try { document.addEventListener("pointerdown", retry); } catch (e) { /* sem o retry, a intro fica para a próxima abertura */ }
    try { document.addEventListener("touchstart", retry); } catch (e) { /* idem */ }
  }
  function lxMaybePlayIntro() {
    /* App já salvo (abre no menu): nunca toca a intro — e limpa o
       marcador, para que um reset futuro volte a tocar a intro na
       primeira abertura (o reset não apaga esta chave). */
    if (!lxIsFirstOpening()) { lxClearIntroMarkers(); return false; }
    if (lxIntroAlreadyPlayed()) return false;
    if (!lxSoundOn("intro")) return false;
    var p = lxPlaySoundFile("intro", 1);
    if (p && typeof p.then === "function") {
      p.then(function () { lxMarkIntroPlayed(); }).catch(function () { lxArmIntroRetry(); });
      return true;
    }
    /* Sem Audio (nada para tocar) não marca como tocada — tenta de
       novo depois. Com play() sem Promise, o toque foi feito. */
    if (p) { lxMarkIntroPlayed(); return true; }
    return false;
  }
  /* Classifica um botão no momento do toque (estado ANTES da
     mudança): devolve {sound, haptic} ou null. Pura — dá para testar
     sem DOM (window.__lxSounds.classify). */
  function lxClassifyActionBtn(b) {
    if (!b) return null;
    var label = "";
    var text = "";
    var pressed = "";
    try { label = b.getAttribute ? (b.getAttribute("aria-label") || "") : ""; } catch (e) { label = ""; }
    try { text = ((b.textContent || "") + "").trim(); } catch (e) { text = ""; }
    try { pressed = b.getAttribute ? (b.getAttribute("aria-pressed") || "") : ""; } catch (e) { pressed = ""; }
    /* Favorito: som só ao marcar. */
    if (label === "Marcar como favorito") return { sound: "favorito", haptic: "tap" };
    if (label === "Remover dos favoritos") return null;
    /* Assistido: episódio / temporada (só ao marcar). */
    if (label.indexOf("Marcar episódio") === 0 || label.indexOf("Marcar todos os episódios") === 0) return { sound: "assistido", haptic: "tap" };
    if (label.indexOf("Desmarcar episódio") === 0 || label.indexOf("Desmarcar todos os episódios") === 0) return null;
    /* Adicionar a uma coleção (só ao entrar) e à lista de importação. */
    if ((label.indexOf("Adicionar à coleção") === 0 || label.indexOf("Add to collection") === 0) && pressed !== "true") return { sound: "adicionar", haptic: "tap" };
    if (label.indexOf("Remover da coleção") === 0 || label.indexOf("Remove from collection") === 0) return null;
    /* Adicionar ao catálogo: botão da sugestão ("Adicionar X") e o
       botão dourado ("Adicionar ao catálogo" / "Add to catalog"). */
    if (label.indexOf("Adicionar ") === 0 && label.indexOf("Adicionar à tela") !== 0) return { sound: "adicionar", haptic: "tap" };
    if (text === "Adicionar ao catálogo" || text === "Add to catalog") return { sound: "adicionar", haptic: "tap" };
    /* Botões de lista da ficha (role=group aria-label="Lista"):
       o texto é o rótulo; pressed=true = já está nessa lista. */
    if (pressed !== "true" && (text === "Assistido" || text === "Watched")) return { sound: "assistido", haptic: "tap" };
    if (pressed !== "true" && (text === "Assistir em breve" || text === "Assistir um dia" || text === "Watch soon" || text === "Watch someday")) return { sound: "adicionar", haptic: "tap" };
    /* Roleta: o som toca ao girar; o háptico vem quando pousa.
       "Girando…" também vale: o botão muda para esse texto no MESMO
       toque (o React redesenha antes de o clique chegar ao ouvinte
       do documento), então só "Girar a roleta" nunca casava — era
       o bug do som da roleta não aparecer. */
    if (text === "Girar a roleta" || text === "Spin the roulette" || text === "Girando…" || text === "Girando..." || text === "Spinning…" || text === "Spinning...") return { sound: "roleta", haptic: null, roulette: true };
    return null;
  }
  function lxClosestBtn(t) {
    var el = t;
    try { if (el && el.closest) { var c = el.closest("button"); if (c) return c; } } catch (e) { /* cai no laço manual */ }
    while (el) {
      try { if (el.tagName && String(el.tagName).toUpperCase() === "BUTTON") return el; } catch (e) { /* segue subindo */ }
      el = el.parentElement || el.parentNode;
    }
    return null;
  }
  var lxRouletteArmed = false;
  var lxRouletteTimer = null;
  var lxRouletteLastPlay = 0;
  /* Rede de segurança do som da roleta: se o botão já estiver
     girando (.roulette-spinning) e o som não tocou neste giro —
     nem pelo clique, nem por aqui, nos últimos 3 s — toca agora.
     O clique continua sendo o caminho principal; este só cobre o
     caso de o classificador não ter visto o toque. */
  function lxRouletteSpinCheck() {
    try {
      if (typeof document === "undefined" || !document.querySelector) return false;
      if (!document.querySelector(".roulette-spinning")) return false;
      var now = Date.now();
      if (now - lxRouletteLastPlay < 3000) return false;
      if (!lxPlaySound("roleta")) return false;
      lxRouletteLastPlay = now;
      return true;
    } catch (e) { return false; }
  }
  function lxArmRoulette() {
    lxRouletteArmed = true;
    try { if (lxRouletteTimer) clearTimeout(lxRouletteTimer); } catch (e) { /* sem o temporizador, vale o observador */ }
    lxRouletteTimer = setTimeout(function () { lxRouletteArmed = false; }, 20000);
  }
  function lxInSettings(el) {
    var n = el;
    while (n) {
      try {
        if (n.getAttribute && n.getAttribute("aria-label") === "Ajustes") return true;
        if (n.tagName && String(n.tagName).toUpperCase() === "SECTION" && n.getAttribute && n.getAttribute("aria-label") === "Ajustes") return true;
      } catch (e) { /* segue subindo */ }
      n = n.parentElement || n.parentNode;
    }
    return false;
  }
  function lxSoundsClick(ev) {
    try {
      var b = lxClosestBtn(ev && ev.target);
      if (!b) return;
      var cls = lxClassifyActionBtn(b);
      var haptic = null;
      if (cls) {
        if (cls.sound === "roleta") { if (lxPlaySound("roleta")) lxRouletteLastPlay = Date.now(); }
        else if (cls.sound) lxPlaySound(cls.sound);
        if (cls.haptic) haptic = cls.haptic;
        if (cls.roulette) lxArmRoulette();
      }
      /* Ligar/desligar um ajuste: qualquer botão com aria-pressed
         dentro dos Ajustes (tema, idioma, os interruptores daqui). */
      if (!haptic && lxInSettings(b)) {
        try { if (b.getAttribute && b.getAttribute("aria-pressed") !== null) haptic = "tap"; } catch (e) { /* sem háptico */ }
      }
      if (haptic) lxHaptic(haptic);
    } catch (e) { /* sem o gancho, o toque segue normal */ }
  }
  /* Nota 0–10 (filme, temporada, episódio): confirma no blur. O
     háptico curto só dispara quando o valor mudou e não está vazio. */
  var lxRatingPrev = {};
  function lxRatingKey(inp) { try { return inp.getAttribute("aria-label") || ""; } catch (e) { return ""; } }
  function lxIsRatingInput(el) {
    if (!el || !el.getAttribute) return false;
    var label = "";
    try { label = el.getAttribute("aria-label") || ""; } catch (e) { label = ""; }
    return label.indexOf("Sua nota") === 0 || label.indexOf("Your rating") === 0;
  }
  function lxSoundsFocusIn(ev) {
    try {
      var el = ev && ev.target;
      if (!lxIsRatingInput(el)) return;
      lxRatingPrev[lxRatingKey(el)] = (el.value === undefined || el.value === null) ? "" : String(el.value);
    } catch (e) { /* sem o gancho, a nota segue normal */ }
  }
  function lxSoundsFocusOut(ev) {
    try {
      var el = ev && ev.target;
      if (!lxIsRatingInput(el)) return;
      var k = lxRatingKey(el);
      var prev = lxRatingPrev[k];
      var cur = (el.value === undefined || el.value === null) ? "" : String(el.value);
      if (prev !== undefined && prev !== cur && cur.trim() !== "") lxHaptic("tap");
      lxRatingPrev[k] = cur;
    } catch (e) { /* sem o gancho, a nota segue normal */ }
  }
  /* Resultado da roleta + erro/aviso: observador do DOM. */
  var lxErrSeen = [];
  var lxErrLastAt = 0;
  function lxErrMark(el) {
    for (var i = 0; i < lxErrSeen.length; i++) if (lxErrSeen[i] === el) return false;
    lxErrSeen.push(el);
    if (lxErrSeen.length > 40) lxErrSeen.shift();
    return true;
  }
  function lxCheckErrNode(node) {
    if (!node) return;
    var txt = "";
    try { txt = (node.textContent || "") + ""; } catch (e) { txt = ""; }
    if (!txt) return;
    var isCamErr = txt.indexOf("Não foi possível abrir a câmera") >= 0;
    var cls = "";
    try { cls = String(node.className || ""); } catch (e) { cls = ""; }
    var isRed = cls.indexOf("text-red") >= 0 && txt.trim().length > 0;
    if (!isCamErr && !isRed) {
      /* O texto de erro pode estar num filho: olha um nível abaixo. */
      try {
        var kids = node.querySelectorAll ? node.querySelectorAll('[class*="text-red"]') : [];
        for (var i = 0; i < kids.length; i++) {
          var kcls = String(kids[i].className || "");
          if (kcls.indexOf("text-red") >= 0 && (kids[i].textContent || "").trim() && lxErrMark(kids[i])) { lxErrDouble(); return; }
        }
      } catch (e) { /* sem o varrido, vale o nó direto */ }
      return;
    }
    if (lxErrMark(node)) lxErrDouble();
  }
  function lxErrDouble() {
    var now = Date.now();
    if (now - lxErrLastAt < 5000) return;
    lxErrLastAt = now;
    lxHaptic("double");
  }
  function lxFeedbackMutations(list) {
    try {
      lxRouletteSpinCheck();
      if (lxRouletteArmed && typeof document !== "undefined" && document.querySelector) {
        var landed = document.querySelector(".roulette-landed");
        if (landed) { lxRouletteArmed = false; try { if (lxRouletteTimer) clearTimeout(lxRouletteTimer); } catch (e) {} lxHaptic("tap"); }
      }
      for (var i = 0; i < (list || []).length; i++) {
        var m = list[i];
        var added = m && m.addedNodes;
        for (var j = 0; added && j < added.length; j++) lxCheckErrNode(added[j]);
      }
    } catch (e) { /* sem o observador, os sons de toque seguem */ }
  }
  try {
    if (typeof document !== "undefined" && document) {
      if (document.addEventListener) {
        document.addEventListener("click", lxSoundsClick);
        document.addEventListener("focusin", lxSoundsFocusIn);
        document.addEventListener("focusout", lxSoundsFocusOut);
      }
      if (typeof MutationObserver !== "undefined" && document.body) {
        var lxFeedbackObs = new MutationObserver(function (list) { lxSoon("fb", function () { lxFeedbackMutations(list); }, 200); });
        lxFeedbackObs.observe(document.body, { attributes: false, childList: true, subtree: true });
      }
    }
  } catch (e) { /* sem os ganchos, os sons de toque não tocam */ }
  try { lxMaybePlayIntro(); } catch (e) { /* sem a intro, o app segue */ }
  window.__lxSounds = {
    play: lxPlaySound, haptic: lxHaptic, classify: lxClassifyActionBtn,
    playIntro: lxMaybePlayIntro, introPlayed: lxIntroAlreadyPlayed, firstOpening: lxIsFirstOpening, sounds: LX_SOUND_DEFS,
    soundsEnabled: lxSoundsEnabled, hapticsEnabled: lxHapticsEnabled, soundOn: lxSoundOn,
    soundSetting: lxSoundSetting, rouletteSpinCheck: lxRouletteSpinCheck
  };
  /* Dev Mode, 2026-12-10 — 12ª rodada: musiquinha ao resetar (Opção A
     da análise, adaptada à camada — o onSuccess do resetMut vive no
     App.tsx:7670-7681, fora do alcance da camada, que não toca no
     app; o equivalente aqui é o envoltório da action resetApp, que
     é o que o resetMut chama). O reset zera o banco (interests
     vazio de novo, marcador lx:introPlayed apagado junto), mas não
     recarrega a página e ninguém chamava a intro de novo — por isso
     o boas-vindas aparecia em silêncio até fechar e reabrir o app.
     Agora, logo depois que o reset zera o banco, a intro toca: os
     portões de lxMaybePlayIntro já valem — primeira abertura
     (interests vazio), ainda não tocada, som da intro ligado (o
     ajuste de sons vive na chave separada lumiere-web-layer-v1 e sobrevive
     ao reset, então quem desligou a intro continua sem ela); se o
     WebView recusar o áudio sem gesto, o retry no primeiro toque
     assume, como no boot. "Limpar cache" não passa por aqui (só
     zera o kv, interests continua) e segue sem tocar intro.
     15ª rodada (2026-12-11) — reset volta para Filmes (Opção A da
     análise, adaptada à camada — o onSuccess do resetMut vive no
     App.tsx:7788-7801, fora do alcance da camada, que não toca no
     app; o equivalente aqui é o mesmo envoltório da action resetApp).
     Causa, provada no App.tsx: o onSuccess só invalida as consultas
     e NÃO troca a aba — quem estava em Ajustes continua com
     tab === "settings"; e o effTab (App.tsx:9540-9547) mantém
     "settings" mesmo com interests vazio, porque a primeira condição
     é tab === "settings". O boas-vindas até aparece (data &&
     !onboarded → <Onboarding />), mas ao concluir o onboarding o
     app volta para a aba onde estava — Ajustes — em vez de Filmes.
     O equivalente na camada, no mesmo envoltório, em três passos:
     1) estado zerado no cache NA HORA (o reset já zerou o banco;
        aqui o getState() fresco — interests: [] — é escrito com
        setQueryData(["lumiere-state"]) no QueryClient achado nas
        fibras, o mesmo da 6ª rodada, para o boas-vindas renderizar
        sem esperar o refetch do onSuccess);
     2) fechar overlays e esvaziar o viewStack: as fichas/pessoas
        abertas vivem no viewStack do app (App.tsx:9919) e as fichas
        de itens apagados somem sozinhas (live === null → null), mas
        a vista de pessoa e os diálogos (roleta, estatísticas)
        ressurgiriam depois do onboarding — por isso o dreno chama
        lxHandleSystemBack (o voltar do sistema, que clica o
        "Voltar"/"Fechar" do topo) um por vez, com pausa para o
        React redesenhar, e só enquanto houver algo visível — nunca
        chega no passo 4 (sair do app);
     3) destino Filmes: o setTab("film") do app é estado React, fora
        do alcance da camada — o equivalente é armar uma bandeira no
        reset e, quando o onboarding concluir (updateSettings com
        interests saindo de vazio para preenchido), clicar o botão
        "Filmes" da barra inferior (o MESMO botão do app, onClick
        setTab("film")). O clique só acontece se a aba marcada ainda
        for Ajustes (ou nenhuma): se o usuário já tocou noutra aba à
        mão, a bandeira desarma sem roubar o toque dele. Sem "Filmes"
        (o usuário desmarcou filmes no onboarding), cai na primeira
        aba visível que não seja Ajustes. Diagnóstico:
        window.__lxResetNav {pending, last, cache, arm, disarm,
        watch, drain}.
     16ª rodada (2026-12-11) — o pulo Ajustes → Filmes: a vigia da
     15ª só clicava 250–550 ms depois do primeiro quadro do menu
     (intervalo 250 ms + tick inicial 300 ms), e nesse meio-tempo o
     menu nascia em Ajustes com o indicador dourado deslizando por
     toda a barra (transition left .28s, theme.css). Por que a Opção
     A LITERAL (setTab("film") no onSuccess do resetMut, App.tsx)
     não cabe na camada: o setter é o dispatcher de um useState
     minificado dentro da cadeia de hooks do App — sem identidade
     estável para chamar (a ordem dos hooks é artefato do build;
     adivinhar o hook pelo valor "settings" poderia disparar o
     setter errado). Ela continua devida na build #54 do GitHub, em
     App.tsx. O que cabe na camada, e é o MESMO setTab, é o botão
     "Filmes" do próprio app (bundle: onClick:()=>a(A), a=setTab):
     A') no envoltório do reset, o clique é síncrono e ANTES da
     escrita do cache zerado — provado o timing: o resetApp da
     camada é síncrono (db=defaultDb(); saveDb(); sem notificar o
     React) e o onSuccess do resetMut só roda depois que a promise
     da action resolve; ou seja, no envoltório a casca de Ajustes
     com a barra inferior ainda está montada, o clique dispara o
     evento discreto do React (flush síncrono, tab="film" já
     commitado) e só depois o cache zerado redesenha o app para o
     boas-vindas — o menu já nasce em Filmes, sem vigia, sem
     deslizamento. Sem barra montada no reset, valem as redes:
     B) MutationObserver armado no reset: quando a barra (re)monta,
     o callback roda como microtarefa, ANTES do próximo paint, e
     clica Filmes ali — nenhum quadro de Ajustes chega a ser
     pintado; o intervalo de 250 ms fica só como último recurso;
     C) véu: se Ajustes ainda estiver marcada na montagem, um véu
     opaco (cor do fundo do app) cobre menu+barra no mesmo
     microtask, é removido na hora quando o clique confirma (nunca
     chega a pintar) e, se o clique falhar, cai sozinho em 1,5 s —
     o app nunca fica preso atrás dele. O véu NUNCA cobre o
     boas-vindas/onboarding: ele só existe quando há botões
     nav-btn no DOM, e o onboarding substitui a casca inteira (sem
     barra enquanto está na tela). Diagnóstico: __lxResetNav ganha
     veil() e last().when ("reset" | "pre-paint" | "vigia"). */
  var LX_RESET_NAV_PENDING = false;
  var LX_RESET_NAV_SINCE = 0;
  var LX_RESET_NAV_TIMER = null;
  var LX_RESET_NAV_OBS = null;
  var LX_RESET_DRAIN_STEPS = 0;
  var LX_RESET_CACHE_LAST = { at: 0, wrote: false, reason: "não rodou" };
  var LX_RESET_NAV_LAST = { at: 0, clicked: null, reason: null, when: null };
  var LX_RESET_VEIL_EL = null;
  var LX_RESET_VEIL_SINCE = 0;
  var LX_RESET_VEIL_TIMER = null;
  var LX_RESET_VEIL_LAST = { at: 0, shown: false, reason: "não rodou" };
  function lxResetArmNav() {
    LX_RESET_NAV_PENDING = true;
    LX_RESET_NAV_SINCE = Date.now();
    LX_RESET_NAV_LAST = { at: Date.now(), clicked: null, reason: "armado no reset", when: null };
    try { lxResetNavObserve(); } catch (e) { /* sem o observador, vale a vigia de intervalo */ }
  }
  function lxResetNavDisarm(reason) {
    LX_RESET_NAV_PENDING = false;
    if (LX_RESET_NAV_TIMER) { try { clearInterval(LX_RESET_NAV_TIMER); } catch (e) {} LX_RESET_NAV_TIMER = null; }
    if (LX_RESET_NAV_OBS) { try { LX_RESET_NAV_OBS.disconnect(); } catch (e) {} LX_RESET_NAV_OBS = null; }
    if (reason) LX_RESET_NAV_LAST.reason = reason;
  }
  /* Véu (16ª rodada, rede C): cobre menu+barra enquanto Ajustes
     ainda estiver marcada depois do reset. Só existe quando há
     barra no DOM — o boas-vindas/onboarding nunca é coberto. O
     z-80 passa por cima da barra (z-30) e fica abaixo dos diálogos
     e do balão de toque longo. */
  function lxResetVeilShow() {
    try {
      if (LX_RESET_VEIL_EL) return true;
      if (typeof document === "undefined" || !document.body) return false;
      if (!lxResetNavButtons().length) return false;
      var v = document.createElement("div");
      v.id = "lx-reset-veil";
      v.setAttribute("aria-hidden", "true");
      v.style.position = "fixed"; v.style.left = "0"; v.style.top = "0";
      v.style.right = "0"; v.style.bottom = "0"; v.style.zIndex = "80";
      v.style.background = "var(--bg,#0E0E11)"; v.style.pointerEvents = "auto";
      document.body.appendChild(v);
      LX_RESET_VEIL_EL = v;
      LX_RESET_VEIL_SINCE = Date.now();
      LX_RESET_VEIL_LAST = { at: Date.now(), shown: true, reason: "mostrado" };
      if (LX_RESET_VEIL_TIMER) { try { clearTimeout(LX_RESET_VEIL_TIMER); } catch (e) {} }
      LX_RESET_VEIL_TIMER = setTimeout(function () {
        try { if (LX_RESET_VEIL_EL) lxResetVeilHide("fallback 1,5 s"); } catch (e) {}
      }, 1500);
      return true;
    } catch (e) { return false; }
  }
  function lxResetVeilHide(reason) {
    try {
      if (LX_RESET_VEIL_TIMER) { try { clearTimeout(LX_RESET_VEIL_TIMER); } catch (e) {} LX_RESET_VEIL_TIMER = null; }
      if (LX_RESET_VEIL_EL) {
        try { if (LX_RESET_VEIL_EL.parentElement) LX_RESET_VEIL_EL.parentElement.removeChild(LX_RESET_VEIL_EL); } catch (e) {}
        LX_RESET_VEIL_EL = null;
      }
      LX_RESET_VEIL_LAST = { at: Date.now(), shown: false, reason: reason || null };
    } catch (e) {}
  }
  function lxResetWriteZeroedCache() {
    try {
      var client = null;
      try { client = lxFindQueryClient(); } catch (e) {}
      if (!client || typeof client.setQueryData !== "function") {
        LX_RESET_CACHE_LAST = { at: Date.now(), wrote: false, reason: "sem QueryClient" };
        return false;
      }
      var fresh = null;
      try { fresh = ACTIONS.getState(); } catch (e) {}
      if (!fresh || !fresh.settings) {
        LX_RESET_CACHE_LAST = { at: Date.now(), wrote: false, reason: "sem estado zerado" };
        return false;
      }
      try { client.setQueryData(["lumiere-state"], fresh); } catch (e) {
        LX_RESET_CACHE_LAST = { at: Date.now(), wrote: false, reason: String(e && e.message || e) };
        return false;
      }
      LX_RESET_CACHE_LAST = { at: Date.now(), wrote: true, reason: null, interests: fresh.settings.interests };
      return true;
    } catch (e) {
      LX_RESET_CACHE_LAST = { at: Date.now(), wrote: false, reason: String(e && e.message || e) };
      return false;
    }
  }
  function lxResetOverlayPresent() {
    try {
      if (document.querySelector) {
        var w = document.querySelector(".lx-lp-wrap");
        if (w) return true;
        var ds = document.querySelectorAll('[role="dialog"]');
        for (var i = 0; i < ds.length; i++) { if (lxBackVisible(ds[i])) return true; }
      }
    } catch (e) {}
    try { if (lxBackButtonsIn(document).length) return true; } catch (e) {}
    return false;
  }
  function lxResetDrainStep() {
    try { lxLpClose(); } catch (e) {}
    if (!lxResetOverlayPresent()) return false;
    try { lxHandleSystemBack(); } catch (e) { return false; }
    return true;
  }
  function lxResetDrainAsync(done) {
    var left = 8;
    function step() {
      try { lxLpClose(); } catch (e) {}
      if (left <= 0 || !lxResetOverlayPresent()) { if (done) { try { done(); } catch (e) {} } return; }
      left--;
      try { lxHandleSystemBack(); } catch (e) { if (done) { try { done(); } catch (e2) {} } return; }
      setTimeout(step, 250);
    }
    step();
  }
  function lxResetNavButtons() {
    var out = [];
    try {
      if (!document.querySelectorAll) return out;
      var list = document.querySelectorAll("button.nav-btn");
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var label = "";
        try { label = b.getAttribute ? (b.getAttribute("aria-label") || "") : ""; } catch (e) {}
        var pressed = false;
        try { pressed = b.getAttribute ? b.getAttribute("aria-pressed") === "true" : false; } catch (e) {}
        out.push({ el: b, label: label, pressed: pressed });
      }
    } catch (e) {}
    return out;
  }
  function lxResetPickFilmBtn(btns) {
    var i;
    for (i = 0; i < btns.length; i++) { if (/^(Filmes|Movies)$/.test(btns[i].label)) return btns[i]; }
    for (i = 0; i < btns.length; i++) { if (!/^(Ajustes|Settings)$/.test(btns[i].label)) return btns[i]; }
    return null;
  }
  function lxResetFilmPressed(btns, label) {
    for (var i = 0; i < btns.length; i++) { if (btns[i].label === label && btns[i].pressed) return true; }
    return false;
  }
  /* O clique compartilhado das redes B (pré-paint) e da vigia: só
     clica se Ajustes (ou nenhuma) estiver marcada; se o usuário já
     tocou noutra aba à mão, desarma sem roubar o toque. Confirma o
     efeito relendo aria-pressed — o evento discreto do React
     commita o setTab de forma síncrona, então depois do click() a
     aba de destino já está marcada; sem confirmação, não desarma
     (as redes tentam de novo). */
  function lxResetClickFilm(source, reason) {
    try {
      var btns = lxResetNavButtons();
      if (!btns.length) return false;
      var i;
      for (i = 0; i < btns.length; i++) {
        if (btns[i].pressed && !/^(Filmes|Movies|Ajustes|Settings)$/.test(btns[i].label)) {
          lxResetVeilHide("usuário já trocou de aba");
          lxResetNavDisarm("usuário já trocou de aba");
          return false;
        }
      }
      var target = lxResetPickFilmBtn(btns);
      if (!target) { lxResetVeilHide("sem aba de destino"); lxResetNavDisarm("sem aba de destino"); return false; }
      if (target.pressed) {
        LX_RESET_NAV_LAST = { at: Date.now(), clicked: target.label, reason: "já estava no destino", when: source };
        lxResetNavDisarm();
        return true;
      }
      try { target.el.click(); } catch (e) { return false; }
      if (!lxResetFilmPressed(lxResetNavButtons(), target.label)) return false;
      LX_RESET_NAV_LAST = { at: Date.now(), clicked: target.label, reason: reason || source, when: source };
      lxResetNavDisarm();
      return true;
    } catch (e) { return false; }
  }
  /* A' (16ª rodada): o clique NO RESET, síncrono, antes da escrita
     do cache zerado — a barra de Ajustes ainda está montada e o
     setTab("film") do app já commita antes do boas-vindas nascer.
     Sem guarda de "outra aba": no reset o usuário ainda não
     escolheu nada pós-reset (a vigia pós-onboarding é que não pode
     roubar o toque dele). Sem guarda de overlay: o clique é
     programático e atravessa o diálogo de confirmação; o dreno
     fecha as vistas depois. Nunca desarma — as redes B+C seguem
     armadas para o caso de o clique não ter confirmado. */
  function lxResetClickFilmAtReset() {
    try {
      if (!LX_RESET_NAV_PENDING) return false;
      var btns = lxResetNavButtons();
      if (!btns.length) return false;
      var target = lxResetPickFilmBtn(btns);
      if (!target) return false;
      if (target.pressed) {
        LX_RESET_NAV_LAST = { at: Date.now(), clicked: target.label, reason: "já estava no destino", when: "reset" };
        return true;
      }
      try { target.el.click(); } catch (e) { return false; }
      if (!lxResetFilmPressed(lxResetNavButtons(), target.label)) return false;
      LX_RESET_NAV_LAST = { at: Date.now(), clicked: target.label, reason: "no reset, antes do boas-vindas", when: "reset" };
      return true;
    } catch (e) { return false; }
  }
  /* B (16ª rodada): o callback do observador roda como microtarefa,
     antes do próximo paint — o clique cai no mesmo quadro em que a
     barra monta. Sem véu quando o destino já está marcado (caso A'
     funcionou); com overlay aberto, o véu cobre o dreno. */
  function lxResetNavPrePaint() {
    try {
      if (!LX_RESET_NAV_PENDING) return;
      var btns = lxResetNavButtons();
      if (!btns.length) return; /* onboarding ainda na tela: sem barra inferior */
      var target = lxResetPickFilmBtn(btns);
      if (target && target.pressed) { lxResetClickFilm("pre-paint", "já estava no destino"); return; }
      if (lxResetOverlayPresent()) {
        lxResetVeilShow();
        LX_RESET_DRAIN_STEPS++;
        if (LX_RESET_DRAIN_STEPS <= 6) { lxResetDrainStep(); return; }
      }
      LX_RESET_DRAIN_STEPS = 0;
      lxResetVeilShow();
      if (lxResetClickFilm("pre-paint", "antes do primeiro quadro")) lxResetVeilHide("clicou antes do primeiro quadro");
      /* sem confirmação, o véu fica até a vigia confirmar ou o fallback de 1,5 s */
    } catch (e) { /* sem o toque, a aba segue como o app deixou */ }
  }
  function lxResetNavObserve() {
    try {
      if (LX_RESET_NAV_OBS) return;
      if (typeof MutationObserver === "undefined" || !document || !document.body) return;
      LX_RESET_NAV_OBS = new MutationObserver(function () {
        try { lxResetNavPrePaint(); } catch (e) {}
      });
      LX_RESET_NAV_OBS.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
  }
  function lxResetNavTick() {
    try {
      if (!LX_RESET_NAV_PENDING) { lxResetNavDisarm(); return; }
      if (Date.now() - LX_RESET_NAV_SINCE > 15000) { lxResetVeilHide("tempo esgotado sem aba"); lxResetNavDisarm("tempo esgotado sem aba"); return; }
      var btns = lxResetNavButtons();
      if (!btns.length) return; /* onboarding ainda na tela: sem barra inferior */
      if (lxResetOverlayPresent()) {
        LX_RESET_DRAIN_STEPS++;
        if (LX_RESET_DRAIN_STEPS <= 6) { lxResetDrainStep(); return; }
        /* Diálogo sem voltar/fechar emperrado: não trava o destino. */
      }
      LX_RESET_DRAIN_STEPS = 0;
      if (lxResetClickFilm("vigia", "pós-onboarding")) lxResetVeilHide("vigia confirmou o destino");
    } catch (e) { /* sem o toque, a aba segue como o app deixou */ }
  }
  function lxResetNavWatch() {
    try {
      if (LX_RESET_NAV_TIMER) { try { clearInterval(LX_RESET_NAV_TIMER); } catch (e) {} LX_RESET_NAV_TIMER = null; }
      LX_RESET_DRAIN_STEPS = 0;
      try { lxResetNavObserve(); } catch (e) {}
      LX_RESET_NAV_TIMER = setInterval(function () { try { lxResetNavTick(); } catch (e) {} }, 250);
      setTimeout(function () { try { lxResetNavTick(); } catch (e) {} }, 300);
    } catch (e) {}
  }
  try {
    window.__lxResetNav = {
      pending: function () { return LX_RESET_NAV_PENDING; },
      last: function () { return LX_RESET_NAV_LAST; },
      cache: function () { return LX_RESET_CACHE_LAST; },
      veil: function () { return LX_RESET_VEIL_LAST; },
      arm: lxResetArmNav,
      disarm: function () { lxResetNavDisarm("manual"); },
      watch: lxResetNavWatch,
      drain: function (done) { lxResetDrainAsync(done); }
    };
  } catch (e) {}
  /* O fim do onboarding (o save do Onboarding chama updateSettings
     com interests): só arma a vigia quando o reset pediu E os
     interests estavam vazios antes — uma troca de interesses em
     Ajustes, sem reset, não mexe na aba. 16ª rodada: o observador
     pré-paint (rede B) já foi armado no reset; aqui só entra a
     vigia de intervalo, como último recurso. */
  try {
    var lxOrigUpdateSettingsNav = ACTIONS.updateSettings;
    if (typeof lxOrigUpdateSettingsNav === "function" && !ACTIONS.updateSettings.__lxResetNav) {
      var lxWrappedUpdateSettingsNav = function (args) {
        var completing = false;
        try {
          if (LX_RESET_NAV_PENDING && args && Array.isArray(args.interests) && args.interests.length > 0) {
            if (Date.now() - LX_RESET_NAV_SINCE > 10 * 60 * 1000) lxResetNavDisarm("bandeira expirada");
            else {
              var before = null;
              try { before = loadDb().settings.interests; } catch (e) {}
              completing = !before || before.length === 0;
            }
          }
        } catch (e) {}
        var r = lxOrigUpdateSettingsNav(args);
        if (completing) { try { lxResetNavWatch(); } catch (e) {} }
        return r;
      };
      lxWrappedUpdateSettingsNav.__lxResetNav = true;
      ACTIONS.updateSettings = lxWrappedUpdateSettingsNav;
    }
  } catch (e) { /* sem o gancho, o destino pós-onboarding segue o do app */ }
  try {
    var lxOrigResetApp = ACTIONS.resetApp;
    if (typeof lxOrigResetApp === "function" && !ACTIONS.resetApp.__lxIntro) {
      var lxWrappedResetApp = function (args) {
        var r = lxOrigResetApp(args);
        try { lxResetArmNav(); } catch (e) { /* sem a bandeira, o destino segue o do app */ }
        /* 16ª rodada, A': o clique em Filmes VEM ANTES da escrita
           do cache zerado — é ela que redesenha o app para o
           boas-vindas e desmonta a barra; depois dela, o clique já
           não teria onde cair. */
        try { lxResetClickFilmAtReset(); } catch (e) { /* sem o clique, valem as redes B+C */ }
        try { lxMaybePlayIntro(); } catch (e) { /* sem a intro, o boas-vindas segue em silêncio */ }
        try { lxResetWriteZeroedCache(); } catch (e) { /* sem o cache, vale o refetch do onSuccess */ }
        try { lxResetDrainAsync(); } catch (e) { /* sem o dreno, as vistas somem no refetch */ }
        return r;
      };
      lxWrappedResetApp.__lxIntro = true;
      ACTIONS.resetApp = lxWrappedResetApp;
    }
  } catch (e) { /* sem o gancho, o reset segue como antes */ }

  /* ---- checkApkUpdate (portado do servidor: fetchApkUpdate) ---- */
  function lxCompareVersions(a, b) {
    var pa = String(a).split(".").map(function (n) { return Number(n) || 0; });
    var pb = String(b).split(".").map(function (n) { return Number(n) || 0; });
    var len = Math.max(pa.length, pb.length);
    for (var i = 0; i < len; i++) { var d = (pa[i] || 0) - (pb[i] || 0); if (d !== 0) return d; }
    return 0;
  }
  ACTIONS.checkApkUpdate = function () {
    var base = { ok: false, currentVersion: APP_VERSION, latestVersion: null, updateAvailable: false, downloadUrl: null, releaseUrl: null };
    return fetchJsonRetry("https://api.github.com/repos/daniel2mt/lumiere/releases?per_page=50", 9000, 2).then(function (raw) {
      if (!Array.isArray(raw)) return base;
      var best = null;
      raw.forEach(function (rel) {
        if (!rel || rel.draft === true) return;
        var m = /^lumiere-apk-v(\d+(?:\.\d+)*)$/.exec(String(rel.tag_name || ""));
        if (!m || !m[1]) return;
        var version = m[1];
        if (best && lxCompareVersions(version, best.version) <= 0) return;
        var downloadUrl = null;
        var assets = Array.isArray(rel.assets) ? rel.assets : [];
        for (var i = 0; i < assets.length; i++) {
          var nm = String(assets[i].name || "").toLowerCase();
          if (/\.apk$/.test(nm) && assets[i].browser_download_url) { downloadUrl = assets[i].browser_download_url; break; }
        }
        var releaseUrl = typeof rel.html_url === "string" ? rel.html_url : null;
        best = { version: version, downloadUrl: downloadUrl || releaseUrl, releaseUrl: releaseUrl };
      });
      if (!best) return { ok: true, currentVersion: APP_VERSION, latestVersion: null, updateAvailable: false, downloadUrl: null, releaseUrl: null };
      return { ok: true, currentVersion: APP_VERSION, latestVersion: best.version, updateAvailable: lxCompareVersions(best.version, APP_VERSION) > 0, downloadUrl: best.downloadUrl, releaseUrl: best.releaseUrl };
    }).catch(function () { return base; });
  };

  /* ---- fillMissingSynopses (portado do servidor, marcadores synoff:) ---- */
  ACTIONS.fillMissingSynopses = function () {
    var d = loadDb();
    var pending = [];
    for (var i = 0; i < d.items.length && pending.length < 3; i++) {
      var it = d.items[i];
      /* Manual livre (dev63): sinopse por título nunca entra. */
      if (it.manual) continue;
      var raw = kvGet("synoff:" + it.id, 3650 * 24 * 60 * 60 * 1000);
      var settled = false;
      if (raw !== null) {
        try {
          var mark = JSON.parse(raw);
          if (mark.ok === true) settled = true;
          else if (typeof mark.at === "number" && Date.now() - mark.at < 30 * 24 * 60 * 60 * 1000) settled = true;
        } catch (e) { /* marcador ilegível: resolve de novo */ }
      }
      if (!settled) pending.push(it);
    }
    var filled = 0;
    var chain = Promise.resolve();
    pending.forEach(function (item) {
      chain = chain.then(function () {
        return fetchPtSynopsis(item.kind, item.imdbId, item.originalTitle || item.title, item.year).then(function (pt) {
          if (pt) {
            filled++;
            item.synopsisPt = pt; saveDb();
            kvPut("synoff:" + item.id, JSON.stringify({ ok: true, at: Date.now() }));
          } else {
            if (item.synopsisPt !== null && item.synopsisPt !== undefined) { item.synopsisPt = null; saveDb(); }
            kvPut("synoff:" + item.id, JSON.stringify({ ok: false, at: Date.now() }));
          }
        }).catch(function () { kvPut("synoff:" + item.id, JSON.stringify({ ok: false, at: Date.now() })); });
      });
    });
    return chain.then(function () { return { filled: filled, tried: pending.length }; });
  };

  /* Buracos honestos da Web (o que o bloco cortado fazia no APK):
     identificação por foto/vídeo e leitura de PDF/CBR/CBZ/EPUB não
     rodam no navegador sem servidor — a câmera segue escondida e
     os stubs da v19 respondem (TXT continua lido). Backup offline
     em pasta e Google Drive automático também não: na Web o backup
     é baixar/importar o arquivo (manual), e os stubs de Drive da
     v19 dizem isso. Nenhum client ID do Drive existe neste código.
     Do botão voltar do Android fica só o helper abaixo — sem
     listener nativo — porque o reset-nav o usa para fechar
     overlays ao resetar. Diagnóstico: window.__lxHandleSystemBack. */
  var LX_BACK_STATUS = { registered: false, native: false, attempts: 0, lastError: null, lastPressAt: null, lastAction: null };
  function lxBackVisible(el) {
    if (!el || typeof el !== "object") return false;
    try {
      if (el.style && (el.style.display === "none" || el.style.visibility === "hidden")) return false;
      if (typeof el.getClientRects === "function") {
        var r = el.getClientRects();
        if (r && typeof r.length === "number") return r.length > 0;
      }
      if (typeof el.getBoundingClientRect === "function") {
        var b = el.getBoundingClientRect();
        if (b && typeof b.width === "number") return b.width > 0 || b.height > 0;
      }
      return true; // sem geometria (harness): visível se o estilo não esconde
    } catch (e) { return false; }
  }
  function lxBackButtonsIn(scope) {
    var out = [];
    try {
      var list = scope && scope.querySelectorAll ? scope.querySelectorAll("button") : [];
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!lxBackVisible(b)) continue;
        var label = "";
        try { label = (b.getAttribute && b.getAttribute("aria-label")) || ""; } catch (e) { label = ""; }
        var text = (b.textContent || "").trim();
        if (/^Voltar/.test(label) || /^Back/.test(label) || /^←\s*Voltar/.test(text) || /^←\s*Back/.test(text)) out.push({ kind: "back", el: b });
        else if (/^Fechar/.test(label) || /^Close/.test(label)) out.push({ kind: "close", el: b });
      }
    } catch (e) { /* sem botões, segue */ }
    return out;
  }
  function lxHandleSystemBackInternal() {
    LX_BACK_STATUS.lastPressAt = Date.now();
    try {
      if (typeof document === "undefined" || !document) return false;
      // 1) Diálogo no topo: a última [role="dialog"] visível da página
      //    (a ordem do DOM é a ordem de empilhamento do app).
      var dialogs = [];
      if (document.querySelectorAll) {
        var all = document.querySelectorAll('[role="dialog"]');
        for (var i = 0; i < all.length; i++) {
          /* O balão do banco é [role="dialog"] colado no fim do
             body (z-index máximo), mas não é tela empilhada: se ele
             contar como diálogo do topo, o voltar morre nele sem
             fechar o detalhe embaixo (dev64). Ele é ignorado aqui;
             quem dispensa o balão é a escolha dele. */
          var cn = String(all[i].className || "");
          if (cn.indexOf("lx-db-balloon") >= 0) continue;
          var al = "";
          try { al = (all[i].getAttribute && all[i].getAttribute("aria-label")) || ""; } catch (e) { al = ""; }
          if (al === "Banco de dados de títulos" || al === "Title database") continue;
          if (lxBackVisible(all[i])) dialogs.push(all[i]);
        }
      }
      for (var d = dialogs.length - 1; d >= 0; d--) {
        var cands = lxBackButtonsIn(dialogs[d]);
        var back = null, close = null;
        cands.forEach(function (c) { if (c.kind === "back") back = c.el; else if (!close) close = c.el; });
        if (back) { back.click(); return "handled"; }
        if (close) { close.click(); return "handled"; }
        /* diálogo sem voltar/fechar NÃO engole o toque (dev65):
           cai para o diálogo de baixo / página. */
      }
      // 2) Sem diálogo: último "Voltar" visível da página, senão "Fechar".
      var page = lxBackButtonsIn(document);
      var pback = null, pclose = null;
      page.forEach(function (c) { if (c.kind === "back") pback = c.el; else if (!pclose) pclose = c.el; });
      if (pback) { pback.click(); return "handled"; }
      if (pclose) { pclose.click(); return "handled"; }
      // 3) Nada para voltar: na Web não há app para sair.
      return false;
    } catch (e) { return false; }
  }
  /* Registro com retentativas (dev64, relato do Daniel no dev63):
     o registro antigo era tiro único na carga da camada — se o
     plugin @capacitor/app ainda não existisse nesse instante, ou
     se o addListener rejeitasse depois, a flag já estava marcada
     e o voltar do Android morria em silêncio para sempre, mesmo
     com o detalhe aberto. Agora é o mesmo cuidado da detecção de
     rede (dev62): tenta agora e de novo em seguida, rejeição
     desmarca e agenda nova tentativa, e o estado fica legível em
     window.__lxBackStatus para conferir no aparelho. */
  function lxHandleSystemBack() {
    var r = lxHandleSystemBackInternal();
    LX_BACK_STATUS.lastAction = r === "handled" ? "handled" : "none";
    return r === "handled";
  }
  window.__lxBackStatus = function () {
    return { registered: LX_BACK_STATUS.registered, native: LX_BACK_STATUS.native, attempts: LX_BACK_STATUS.attempts,
      lastError: LX_BACK_STATUS.lastError, lastPressAt: LX_BACK_STATUS.lastPressAt,
      lastAction: LX_BACK_STATUS.lastAction };
  };
  window.__lxHandleSystemBack = lxHandleSystemBack;

  /* ---- Mídia do detalhe sem chave (abas Imagens e Vídeo) ----
     O bundle da original já tem as abas Imagens e Vídeo e o trailer
     com verificação tripla — elas só aparecem quando getTitleMedia
     devolve alguma coisa. Sem chave do TMDB sincronizada na Web, a
     coleta original volta vazia para filmes (backdrops e vídeos do
     TMDB pedem chave; Fanart também; TVMaze só cobre séries e o trio
     de anime só cobre animes). E mesmo COM chave, quando o TMDB não
     tem vídeo da obra, o trailer ficava vazio sem segunda chance:
     o envoltório antigo só rodava o fallback com imagens E trailer
     vazios juntos — com as imagens do TMDB presentes, ele devolvia
     a base direto. Por isso este acréscimo agora roda sempre que
     NÃO HÁ TRAILER, mesmo com imagens: resolve o trailer oficial
     pelo título no Wikidata (P1651) e verifica cada candidato com a
     MESMA verificação tripla da original (oEmbed + título casa com
     a obra e não é o filme inteiro + miniatura viva), e traz até 2
     imagens da Wikipédia do título. Nada é inventado: sem candidato
     verificado, não há trailer; sem imagem da Wikipédia, não há aba
     de imagens. O resultado fica em cache por 7 dias (lx-media-fb),
     com a presença da chave do TMDB na chave do cache, para um vazio
     guardado sem chave não grudar depois do sync. Com a chave do
     TMDB sincronizada e vídeo no TMDB, a coleta original já devolve
     tudo e este caminho nem roda. */
  function lxWikidataTrailerIds(titles) {
    var seenQ = {};
    function searchOne(lg, q) {
      return fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&type=item&limit=6&language=" + lg + "&uselang=" + lg + "&search=" + encodeURIComponent(q), 9000, 2)
        .then(function (d) { var out = []; (d && Array.isArray(d.search) ? d.search : []).forEach(function (e) { if (e && e.id && !seenQ[e.id]) { seenQ[e.id] = true; out.push(e.id); } }); return out; })
        .catch(function () { return []; });
    }
    var qs = (titles || []).filter(Boolean).slice(0, 3);
    var chain = Promise.resolve([]);
    qs.forEach(function (q) {
      chain = chain.then(function (acc) {
        if (acc.length >= 6) return acc;
        return searchOne("pt", q).then(function (a) { return searchOne("en", q).then(function (b) { return acc.concat(a, b).slice(0, 6); }); });
      });
    });
    return chain.then(function (ids) {
      if (!ids.length) return [];
      return fetchJsonRetry("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=claims&ids=" + ids.join("|"), 9000, 2)
        .then(function (g) {
          var ents = (g && isRecord(g.entities)) ? g.entities : {};
          var out = [];
          ids.forEach(function (id) {
            var claims = ents[id] && isRecord(ents[id].claims) ? ents[id].claims["P1651"] : null;
            (claims || []).forEach(function (c) {
              var dv = c && c.mainsnak && isRecord(c.mainsnak.datavalue) ? c.mainsnak.datavalue.value : null;
              if (typeof dv === "string" && /^[\w-]{11}$/.test(dv) && out.indexOf(dv) < 0) out.push(dv);
            });
          });
          return out;
        }).catch(function () { return []; });
    });
  }
  function lxVerifyTrailer(videoId, label, workTitles) {
    /* Verificação tripla, igual à da original: 1) oEmbed — o vídeo
       existe e é incorporável; 2) o título é desta obra e não é o
       filme inteiro (YouTube Movies); 3) a miniatura existe no CDN.
       O P1651 do Wikidata NÃO é atestado (é só "um vídeo" da obra),
       então continua exigindo a palavra trailer/teaser/prévia/PV. */
    return ytOEmbed(videoId).then(function (o) {
      if (!o || !o.title) return false;
      if (o.author === "YouTube Movies") return false;
      if (!trailerTitleMatches(o.title, workTitles, false)) return false;
      if (label === "dublado" && !trailerDubEvidence(o.title)) return false;
      if (label === "legendado" && trailerDubEvidence(o.title)) return false;
      return ytThumbAlive(videoId);
    });
  }
  function lxMediaKeyless(item, lang) {
    var workTitles = [item.title, item.originalTitle, item.titleEn, item.titleJp, item.trueOriginalTitle].filter(Boolean);
    var label = lang === "en" ? "oficial" : "legendado";
    var trailerP = lxWikidataTrailerIds(workTitles).then(function (ids) {
      var chain = Promise.resolve(null);
      ids.slice(0, 4).forEach(function (id) {
        chain = chain.then(function (found) {
          if (found) return found;
          return lxVerifyTrailer(id, label, workTitles).then(function (ok) {
            return ok ? { videoId: id, watchUrl: "https://www.youtube.com/watch?v=" + id, embedUrl: "https://www.youtube.com/embed/" + id, thumbUrl: "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg", label: label } : null;
          });
        });
      });
      return chain;
    }).catch(function () { return null; });
    var shotsP = lxKeylessShots(item, lang).catch(function () { return []; });
    return Promise.all([trailerP, shotsP]).then(function (r) {
      return { shots: r[1] || [], trs: r[0] ? [r[0]] : [] };
    });
  }
  try {
    var lxOrigGetTitleMedia = ACTIONS.getTitleMedia;
    if (typeof lxOrigGetTitleMedia === "function" && !ACTIONS.getTitleMedia.__lxKeyless) {
      var lxWrappedGetTitleMedia = function (args) {
        var item = null;
        try { item = findItem(args.itemId); } catch (e) { item = null; }
        return Promise.resolve().then(function () { return lxOrigGetTitleMedia(args); }).catch(function () { return null; }).then(function (res) {
          var base = res && isRecord(res) ? res : { screenshots: [], trailers: [] };
          var shots = Array.isArray(base.screenshots) ? base.screenshots : [];
          var trs = Array.isArray(base.trailers) ? base.trailers : [];
          /* O fallback roda sempre que NÃO HÁ TRAILER — mesmo com
             imagens. Antes ele só rodava com imagens e trailer vazios
             juntos: com a chave do TMDB as imagens vinham (backdrops)
             e o trailer vazio voltava direto, sem nenhuma segunda
             chance — era exatamente o "imagem legal, mas nenhum
             trailer" do Daniel. As imagens da base ficam na frente;
             as do fallback só completam. */
          if (trs.length || !item) return base;
          var lang = args.lang === "en" ? "en" : "pt";
          /* A chave do TMDB muda o que a coleta original consegue:
             o cache do fallback carrega a presença dela, para um
             vazio guardado sem chave não grudar depois do sync. */
          var hasKey = false;
          try { hasKey = !!(loadDb().settings.tmdbApiKey || "").trim(); } catch (e) { hasKey = false; }
          var ck = "lx-media-fb:" + item.id + ":" + lang + ":" + (hasKey ? "k1" : "k0");
          try {
            var cached = kvGet(ck, 7 * 24 * 60 * 60 * 1000);
            if (cached) { var p = JSON.parse(cached); if (p && Array.isArray(p.shots) && Array.isArray(p.trs)) return { screenshots: shots.concat(p.shots.filter(function (u) { return shots.indexOf(u) < 0; })).slice(0, 8), trailers: p.trs }; }
          } catch (e) { /* sem cache, tenta a coleta sem chave */ }
          return lxMediaKeyless(item, lang).then(function (fb) {
            var out = { screenshots: shots.concat((fb.shots || []).filter(function (u) { return shots.indexOf(u) < 0; })).slice(0, 8), trailers: fb.trs };
            try { kvPut(ck, JSON.stringify(out)); } catch (e) { /* sem cache, o detalhe segue */ }
            return out;
          }).catch(function () { return base; });
        });
      };
      lxWrappedGetTitleMedia.__lxKeyless = true;
      ACTIONS.getTitleMedia = lxWrappedGetTitleMedia;
    }
  } catch (e) { /* sem o fallback, a mídia segue como antes */ }

  /* ---- Arte sem chave: pôster, fundo, backdrops e screenshots ----
     Três fontes, em ordem de prioridade, para quem não sincroniza a
     chave do TMDB (2026-12-09, pedido do Daniel):
       1) TMDB (chave do usuário) — a coleta original, intocada
          (artSources / getTitleMedia): pôsteres, backdrops e
          screenshots. Quando ela devolve alguma coisa, nada aqui roda.
       2) OMDb (sem chave do usuário — usa a chave pública
          compartilhada "thewdb", a mesma que a camada já usa nas
          buscas): o pôster real da obra, por imdbId ou por título+ano.
          Testado ao vivo: Clube da Luta devolve o pôster oficial. A
          identidade é conferida (título ou ano tem que casar) e "N/A"
          é descartado; se o limite diário compartilhado estourar, só
          esta fonte falha e a próxima assume.
       3) Wikipédia (sem chave): o artigo pt/en da obra. O pôster vem
          do arquivo "poster" do artigo — a miniatura da página NÃO
          traz o pôster (ele é non-free e o pageimages o exclui,
          testado ao vivo com Clube da Luta) — e os stills vêm dos
          outros arquivos do artigo cujo nome traz o título da obra
          (ex.: "Fight Club fear center.jpg"). Fotos de atores, logos
          e SVGs são descartados.
     Fontes descartadas ao vivo: iTunes Search API (devolve 0
     resultados daqui) e Fanart.tv (exige chave); o JustWatch GraphQL
     não expõe pôster/backdrop na consulta usada. Nada é inventado:
     sem pôster verificado numa fonte, não há pôster; sem still, não
     há backdrop — e, sem still nenhum, o fundo usa o próprio pôster,
     que é o último recurso que o app já usa. Cache de 7 dias
     (lx-art-fb). */
  function lxOmdbPoster(item) {
    var workTitles = [item.title, item.originalTitle, item.titleEn, item.titleJp, item.trueOriginalTitle].filter(Boolean);
    function check(d) {
      if (!d || !d.poster || !/^https?:\/\//.test(d.poster)) return null;
      var ok = false;
      if (item.year && d.year && d.year === item.year) ok = true;
      workTitles.forEach(function (t) { if (d.title && normTitle(d.title) === normTitle(t)) ok = true; });
      return ok ? d.poster : null;
    }
    var p = null;
    if (item.imdbId) p = omdbById(item.imdbId).then(check).catch(function () { return null; });
    else p = Promise.resolve(null);
    return p.then(function (u) {
      if (u) return u;
      var t = item.originalTitle || item.title;
      return omdbByTitle(t, item.year).then(check).catch(function () { return null; });
    });
  }
  function lxWikiArticleImages(titles, lang) {
    var out = { poster: null, stills: [] };
    var words = {};
    (titles || []).forEach(function (t) {
      String(t || "").toLowerCase().split(/[^a-z0-9à-ú]+/).forEach(function (w) { if (w && w.length >= 4) words[w] = true; });
    });
    function oneHost(host) {
      var list = (titles || []).filter(Boolean).slice(0, 3);
      if (!list.length) return Promise.resolve(out);
      var q = "https://" + host + "/w/api.php?action=query&format=json&origin=*&prop=images&redirects=1&imlimit=50&titles=" + encodeURIComponent(list.join("|"));
      return fetchJsonRetry(q, 9000, 2).then(function (d) {
        var pages = isRecord(d) && isRecord(d["query"]) ? d["query"]["pages"] : {};
        var files = [];
        Object.keys(pages).forEach(function (k) {
          var imgs = isRecord(pages[k]) && Array.isArray(pages[k]["images"]) ? pages[k]["images"] : [];
          imgs.forEach(function (im) { if (im && typeof im["title"] === "string" && files.indexOf(im["title"]) < 0) files.push(im["title"]); });
        });
        if (!files.length) return out;
        var q2 = "https://" + host + "/w/api.php?action=query&format=json&origin=*&prop=imageinfo&iiprop=url&iiurlwidth=800&titles=" + encodeURIComponent(files.slice(0, 20).join("|"));
        return fetchJsonRetry(q2, 9000, 2).then(function (d2) {
          var p2 = isRecord(d2) && isRecord(d2["query"]) ? d2["query"]["pages"] : {};
          Object.keys(p2).forEach(function (k) {
            var pg = p2[k]; if (!isRecord(pg)) return;
            var ii = Array.isArray(pg["imageinfo"]) ? pg["imageinfo"][0] : null;
            var u = ii && (ii["thumburl"] || ii["url"]);
            var name = String(pg["title"] || "").toLowerCase();
            if (!u || !/\.(jpg|jpeg|png)$/.test(name)) return;
            if (/(poster|pôster|cartaz)/.test(name)) { if (!out.poster) out.poster = u; return; }
            if (/logo|svg|banner|icon/.test(name)) return;
            var hit = false;
            Object.keys(words).forEach(function (w) { if (name.indexOf(w) >= 0) hit = true; });
            if (hit && out.stills.indexOf(u) < 0 && out.stills.length < 4) out.stills.push(u);
          });
          return out;
        }).catch(function () { return out; });
      }).catch(function () { return out; });
    }
    var host = (lang === "en" ? "en" : "pt") + ".wikipedia.org";
    var other = (lang === "en" ? "pt" : "en") + ".wikipedia.org";
    return oneHost(host).then(function (r) {
      if (r.poster || r.stills.length) return r;
      return oneHost(other);
    });
  }
  function lxKeylessShots(item, lang) {
    var workTitles = [item.title, item.originalTitle, item.titleEn, item.titleJp, item.trueOriginalTitle].filter(Boolean);
    return lxWikiArticleImages(workTitles, lang).then(function (art) {
      var out = (art.stills || []).slice(0, 4);
      return wikiPosters(workTitles, lang).then(function (byTitle) {
        Object.keys(byTitle).forEach(function (k) { var u = byTitle[k]; if (u && out.indexOf(u) < 0) out.push(u); });
        if (art.poster && out.indexOf(art.poster) < 0) out.push(art.poster);
        if (out.length) return out.slice(0, 4);
        return lxOmdbPoster(item).then(function (u) { return u ? [u] : []; });
      }).catch(function () { return out; });
    }).catch(function () { return []; });
  }
  function lxKeylessArt(item, lang) {
    var ck = "lx-art-fb:" + item.id + ":" + (lang === "en" ? "en" : "pt");
    try {
      var cached = kvGet(ck, 7 * 24 * 60 * 60 * 1000);
      if (cached) { var p = JSON.parse(cached); if (p && Array.isArray(p.posters) && Array.isArray(p.backdrops)) return Promise.resolve(p); }
    } catch (e) { /* sem cache, coleta de novo */ }
    var workTitles = [item.title, item.originalTitle, item.titleEn, item.titleJp, item.trueOriginalTitle].filter(Boolean);
    return Promise.all([
      lxOmdbPoster(item).catch(function () { return null; }),
      lxWikiArticleImages(workTitles, lang).catch(function () { return { poster: null, stills: [] }; }),
      wikiPosters(workTitles, lang).catch(function () { return {}; })
    ]).then(function (r) {
      var posters = [], backdrops = [];
      function pushP(u) { if (u && posters.indexOf(u) < 0) posters.push(u); }
      function pushB(u) { if (u && backdrops.indexOf(u) < 0) backdrops.push(u); }
      pushP(r[0]);
      pushP(r[1] && r[1].poster);
      Object.keys(r[2] || {}).forEach(function (k) { pushP(r[2][k]); });
      (r[1] && r[1].stills || []).forEach(pushB);
      if (!backdrops.length && posters.length) pushB(posters[0]);
      var out = { posters: posters, backdrops: backdrops };
      try { kvPut(ck, JSON.stringify(out)); } catch (e) { /* sem cache, a arte segue */ }
      return out;
    });
  }
  try {
    var lxOrigGetArtOptions = ACTIONS.getArtOptions;
    if (typeof lxOrigGetArtOptions === "function" && !ACTIONS.getArtOptions.__lxKeylessArt) {
      var lxWrappedGetArtOptions = function (args) {
        var item = null;
        try { item = findItem(args.itemId); } catch (e) { item = null; }
        return Promise.resolve().then(function () { return lxOrigGetArtOptions(args); }).catch(function () { return null; }).then(function (res) {
          var base = res && isRecord(res) ? res : { posters: [], backdrops: [], localOnly: true };
          var posters = Array.isArray(base.posters) ? base.posters.slice() : [];
          var backdrops = Array.isArray(base.backdrops) ? base.backdrops.slice() : [];
          if ((posters.length && backdrops.length) || !item) return base;
          var lang = "pt";
          try { lang = (loadDb().settings.language === "en") ? "en" : "pt"; } catch (e) { /* pt */ }
          return lxKeylessArt(item, lang).then(function (fb) {
            var found = false;
            fb.posters.forEach(function (u) {
              if (!posters.some(function (o) { return o && o.url === u; })) { posters.push({ key: "url:" + u, url: u }); found = true; }
            });
            fb.backdrops.forEach(function (u) {
              if (!backdrops.some(function (o) { return o && o.url === u; })) { backdrops.push({ key: "url:" + u, url: u }); found = true; }
            });
            if (!found) return base;
            try { kvPut("artopts:" + item.id, JSON.stringify({ posters: posters.map(function (o) { return o.url; }), backdrops: backdrops.map(function (o) { return o.url; }) })); } catch (e) { /* sem cache, a ficha segue */ }
            return { posters: posters, backdrops: backdrops, localOnly: false,
              tmdbKeySet: base.tmdbKeySet, tmdbSyncedAt: base.tmdbSyncedAt || 0 };
          }).catch(function () { return base; });
        });
      };
      lxWrappedGetArtOptions.__lxKeylessArt = true;
      ACTIONS.getArtOptions = lxWrappedGetArtOptions;
    }
    var lxOrigGetBackdrop = ACTIONS.getBackdrop;
    if (typeof lxOrigGetBackdrop === "function" && !ACTIONS.getBackdrop.__lxKeylessArt) {
      var lxWrappedGetBackdrop = function (args) {
        var item = null;
        try { item = findItem(args.itemId); } catch (e) { item = null; }
        /* Manual livre (dev63): fundo por título não é inventado,
           nem pelo fallback sem chave. */
        if (item && item.manual) return Promise.resolve({ url: item.backdropUrl || null });
        return Promise.resolve().then(function () { return lxOrigGetBackdrop(args); }).catch(function () { return null; }).then(function (res) {
          var url = res && isRecord(res) ? res.url : null;
          if (url || !item) return { url: url || null };
          var lang = "pt";
          try { lang = (loadDb().settings.language === "en") ? "en" : "pt"; } catch (e) { /* pt */ }
          return lxKeylessArt(item, lang).then(function (fb) {
            var u = (fb.backdrops && fb.backdrops[0]) || null;
            if (u) { try { item.backdropUrl = u; saveDb(); } catch (e) { /* sem salvar, o fundo segue */ } }
            return { url: u };
          }).catch(function () { return { url: null }; });
        });
      };
      lxWrappedGetBackdrop.__lxKeylessArt = true;
      ACTIONS.getBackdrop = lxWrappedGetBackdrop;
    }
  } catch (e) { /* sem o fallback, a arte segue como antes */ }

  /* ---- Cartões da camada Web nos Ajustes: Sons, Feedback tátil e
     Duração da notificação. (Os cartões de chave do Gemini e de
     pasta do backup offline são só do APK e não vêm para a Web.) */
  try {
    var LX_WEB_T = {
      pt: {
        soundsTitle: "Sons",
        soundsText: "Sons curtos de cinema (V6, piano e corda de madeira com o chiado do projetor), agora bem mais sutis (v7). Por padrão, só a intro do projetor vem ligada; os outros vêm desligados e podem ser ligados aqui. A intro do projetor toca só na primeira abertura com os sons ligados.",
        soundsOn: "Ligado",
        soundsOff: "Desligado",
        soundsListen: "Ouvir",
        soundsMasterOn: "Sons ligados",
        soundsMasterOff: "Sons desligados",
        hapticsTitle: "Feedback tátil",
        hapticsText: "Uma vibração curtinha só nos momentos importantes: adicionar, assistido, favorito, confirmar nota, resultado da roleta, ligar/desligar um ajuste, erro/aviso e microfone. Nada em abrir detalhe, trocar de aba, rolar ou digitar.",
        toastDurationTitle: "Duração da notificação",
        toastDurationText: "Quanto tempo o aviso fica na tela: de meio segundo a 4 segundos. Vale para os avisos do app e para os avisos da camada (toque longo, coleção, favorito). O padrão é 2,5 s.",
        dbTitle: "Banco de dados",
        dbStar: "★ Cerca de 20 MB",
        dbText: "Um banco com títulos e biografias, baixado para este navegador, para a busca responder bem mais rápido. Sem ele, a página fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",
        dbOn: "Banco ativado — a busca fica mais rápida.",
        dbOff: "Banco desativado — o app fica mais leve.",
        dbActivate: "Ativar",
        dbDeactivate: "Não ativar",
        dbLater: "Decidir depois",
        dbBalloonTitle: "Quer a busca mais rápida?",
        dbSaveError: "Não consegui guardar essa escolha neste navegador. Libere espaço e toque de novo.",
        dbPackages: function (loaded, total) { return "Pacotes do banco: " + loaded + " de " + total + " carregados."; },
        dbPackagesLoading: "Pacotes do banco: carregando…",
        dbPackagesError: "Pacotes do banco: um pacote não carregou. A busca continua pelas fontes de sempre; feche e abra o app para tentar de novo.",
        dbDiag: function (net, last) {
          var rede = net === "forced" ? "offline forçado" : (net === "offline" ? "offline" : "online");
          var busca = last ? (" Última busca no banco: " + last.candidates + " candidatos → " + last.suggestions + " sugestões.") : "";
          return "Rede detectada: " + rede + "." + busca;
        },
        dbNoteTitle: "Novidade desta versão",
        dbNote: "Agora a Lumière pode baixar um banco de dados para este navegador (★ cerca de 20 MB, títulos e biografias juntos) para a busca responder bem mais rápido. É opcional: sem ele, o app fica mais leve e a busca inteligente continua exatamente como antes, encontrando também o que não está no banco. Ative ou não no início ou em Ajustes, e mude quando quiser."
      },
      en: {
        soundsTitle: "Sounds",
        soundsText: "Short cinema sounds (V6, piano and warm wood strings with soft projector hiss), now much softer (v7). By default, only the projector intro is on; the others start off and can be switched on here. The projector intro only plays on the first opening with sounds on.",
        soundsOn: "On",
        soundsOff: "Off",
        soundsListen: "Listen",
        soundsMasterOn: "Sounds on",
        soundsMasterOff: "Sounds off",
        hapticsTitle: "Haptic feedback",
        hapticsText: "One short vibration only at the moments that matter: adding, watched, favorite, confirming a rating, roulette result, switching a setting on/off, error/warning, and microphone. Nothing when opening a detail, switching tabs, scrolling or typing.",
        toastDurationTitle: "Notification duration",
        toastDurationText: "How long a notice stays on screen: from half a second to 4 seconds. Applies to the app's notices and to the layer's notices (long press, collection, favorite). Default is 2.5 s.",
        dbTitle: "Database",
        dbStar: "★ About 20 MB",
        dbText: "A database with titles and biographies, downloaded to this browser, so search answers much faster. Without it, the page stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like.",
        dbOn: "Database on — search is faster.",
        dbOff: "Database off — the app stays lighter.",
        dbActivate: "Activate",
        dbDeactivate: "Don't activate",
        dbLater: "Decide later",
        dbBalloonTitle: "Want a faster search?",
        dbSaveError: "I couldn't save that choice in this browser. Free up some space and tap again.",
        dbPackages: function (loaded, total) { return "Database packages: " + loaded + " of " + total + " loaded."; },
        dbPackagesLoading: "Database packages: loading…",
        dbPackagesError: "Database packages: one package didn't load. Search keeps working through the usual sources; close and reopen the app to try again.",
        dbDiag: function (net, last) {
          var rede = net === "forced" ? "forced offline" : (net === "offline" ? "offline" : "online");
          var busca = last ? (" Last database search: " + last.candidates + " candidates → " + last.suggestions + " suggestions.") : "";
          return "Detected network: " + rede + "." + busca;
        },
        dbNoteTitle: "New in this version",
        dbNote: "Lumière can now download a database to this browser (★ about 20 MB, titles and biographies together) so search answers much faster. It is optional: without it, the app stays lighter and the smart search keeps working exactly as before, also finding what is not in the database. Turn it on or off at the start or in Settings, and change it whenever you like."
      }
    };
    function lxWebLang() { try { return loadDb().settings.language === "en" ? "en" : "pt"; } catch (e) { return "pt"; } }
    /* ---- Cartões nos Ajustes: Sons V6 + Feedback tátil ----
       Só a intro vem ligada por padrão; o tátil vem ligado. Os
       cartões vivem num lx-web-cards próprio, então o scanner os
       recoloca se o app redesenhar os Ajustes. */
    function lxWebToggleBtn(on, onText, offText) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (on ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
      b.textContent = on ? onText : offText;
      return b;
    }
    function lxSoundsCard() {
      var T = LX_WEB_T[lxWebLang()];
      var sec = document.createElement("div");
      sec.className = "lx-sounds-card";
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = T.soundsTitle;
      sec.appendChild(h);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = T.soundsText;
      sec.appendChild(p);
      var masterRow = document.createElement("div");
      masterRow.className = "mb-2 flex items-center gap-2";
      var masterLabel = document.createElement("span");
      masterLabel.className = "flex-1 text-sm font-medium text-[var(--text)]";
      masterRow.appendChild(masterLabel);
      var masterBtn = lxWebToggleBtn(lxSoundsEnabled(), T.soundsOn, T.soundsOff);
      masterRow.appendChild(masterBtn);
      sec.appendChild(masterRow);
      var list = document.createElement("div");
      list.className = "lx-sounds-list space-y-1.5";
      LX_SOUND_IDS.forEach(function (id) {
        var def = LX_SOUND_DEFS[id];
        var row = document.createElement("div");
        row.className = "flex items-center gap-2 rounded-xl bg-[var(--surface)] px-3 py-2";
        var name = document.createElement("span");
        name.className = "min-w-0 flex-1 truncate text-sm text-[var(--text)]";
        name.textContent = lxWebLang() === "en" ? def.en : def.pt;
        row.appendChild(name);
        var hearBtn = document.createElement("button");
        hearBtn.type = "button";
        hearBtn.className = "shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)]";
        hearBtn.textContent = T.soundsListen;
        hearBtn.addEventListener("click", function () { lxPlaySound(id, undefined, true); });
        row.appendChild(hearBtn);
        var map = lxWebGet("soundOn");
        /* Estado do interruptor: o guardado vale; sem nada guardado,
           só a intro vem ligada (padrão da v7). Não usa lxSoundOn
           aqui porque o mestre desligado não apaga o por-som. */
        var savedOn = lxSoundSetting(id);
        var tog = lxWebToggleBtn(savedOn, T.soundsOn, T.soundsOff);
        tog.addEventListener("click", function () {
          var m = lxWebGet("soundOn");
          if (!isRecord(m)) m = {};
          /* now = estado ANTES do toque (o interruptor do som). */
          var now = lxSoundSetting(id);
          m[id] = !now;
          lxWebSet("soundOn", m);
          var isOn = m[id] !== false;
          tog.setAttribute("aria-pressed", isOn ? "true" : "false");
          tog.textContent = isOn ? T.soundsOn : T.soundsOff;
          tog.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (isOn ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
        });
        row.appendChild(tog);
        list.appendChild(row);
      });
      sec.appendChild(list);
      function syncMaster() {
        var on = lxSoundsEnabled();
        masterLabel.textContent = on ? T.soundsMasterOn : T.soundsMasterOff;
        masterBtn.setAttribute("aria-pressed", on ? "true" : "false");
        masterBtn.textContent = on ? T.soundsOn : T.soundsOff;
        masterBtn.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (on ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
        list.style.display = on ? "" : "none";
      }
      masterBtn.addEventListener("click", function () {
        lxWebSet("soundsEnabled", !lxSoundsEnabled());
        syncMaster();
      });
      syncMaster();
      return sec;
    }
    function lxHapticsCard() {
      var T = LX_WEB_T[lxWebLang()];
      var sec = document.createElement("div");
      sec.className = "lx-haptics-card";
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = T.hapticsTitle;
      sec.appendChild(h);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = T.hapticsText;
      sec.appendChild(p);
      var row = document.createElement("div");
      row.className = "flex items-center gap-2";
      var label = document.createElement("span");
      label.className = "flex-1 text-sm font-medium text-[var(--text)]";
      label.textContent = T.hapticsTitle;
      row.appendChild(label);
      var tog = lxWebToggleBtn(lxHapticsEnabled(), T.soundsOn, T.soundsOff);
      tog.addEventListener("click", function () {
        var now = lxHapticsEnabled();
        lxWebSet("hapticsEnabled", !now);
        var isOn = !now;
        tog.setAttribute("aria-pressed", isOn ? "true" : "false");
        tog.textContent = isOn ? T.soundsOn : T.soundsOff;
        tog.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (isOn ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
      });
      row.appendChild(tog);
      sec.appendChild(row);
      return sec;
    }
    function lxToastDurationCard() {
      /* Barrinha de duração da notificação (9ª rodada, 2026-12-10):
         0,5 s a 4 s, só nos passos 0,5 / 1 / 1,5 / 2 / 2,5 / 3 / 4 s —
         o slider anda de 0,5 em 0,5, mas 3,5 não existe na lista, então
         o valor é arredondado para o passo válido mais próximo (o
         empate vai para cima: 3,5 vira 4). Guardado no store da
         camada (toastDurationMs) e lido por lxToastDurationMs() no
         temporizador, na barrinha dourada e no aviso da camada. */
      var T = LX_WEB_T[lxWebLang()];
      var sec = document.createElement("div");
      sec.className = "lx-toast-duration-card";
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = T.toastDurationTitle;
      sec.appendChild(h);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = T.toastDurationText;
      sec.appendChild(p);
      var row = document.createElement("div");
      row.className = "flex items-center gap-3";
      var slider = document.createElement("input");
      slider.type = "range";
      slider.setAttribute("min", "0.5"); slider.setAttribute("max", "4"); slider.setAttribute("step", "0.5");
      slider.setAttribute("aria-label", T.toastDurationTitle);
      slider.className = "min-w-0 flex-1";
      slider.style.accentColor = "#D4A94E";
      var val = document.createElement("span");
      val.className = "lx-toast-duration-value w-14 shrink-0 text-right text-sm font-semibold text-[var(--text)]";
      function fmt(ms) {
        var s = ms / 1000;
        var str = lxWebLang() === "en" ? String(s) : String(s).replace(".", ",");
        return str + " s";
      }
      function snap(sec) {
        var best = LX_TOAST_DURATIONS[0], bd = Infinity;
        LX_TOAST_DURATIONS.forEach(function (d) { var dd = Math.abs(d - sec * 1000); if (dd <= bd) { bd = dd; best = d; } });
        return best;
      }
      function apply() {
        var ms = snap(Number(slider.value));
        slider.value = String(ms / 1000);
        val.textContent = fmt(ms);
        lxWebSet("toastDurationMs", ms);
      }
      slider.addEventListener("input", apply);
      slider.addEventListener("change", apply);
      var cur = lxToastDurationMs();
      slider.value = String(cur / 1000);
      val.textContent = fmt(cur);
      row.appendChild(slider); row.appendChild(val);
      sec.appendChild(row);
      return sec;
    }
    /* Cartão do banco de dados (build database-only, 2026-12-11):
       a mesma pergunta do balão do início, morando nos Ajustes para
       mudar quando quiser — estrela dourada, tamanho total, Ativar /
       Não ativar ali mesmo, sem nomes de categorias. A nota da
       versão (patch note) mora aqui também, para o Daniel ver nos
       Dev Modes antes de ela acompanhar o banco na versão oficial. */
    function lxDbBtnStyle(active) {
      return "rounded-full px-4 py-2 text-sm font-bold "
        + (active ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
    }
    function lxDbCardSync() {
      try {
        var T = LX_WEB_T[lxWebLang()];
        var cards = document.querySelectorAll(".lx-db-card");
        for (var i = 0; i < cards.length; i++) {
          var choice = lxDbChoice();
          var status = cards[i].querySelector(".lx-db-status");
          if (status) status.textContent = choice === true ? T.dbOn : (choice === false ? T.dbOff : "");
          /* Nada de silêncio (dev61): se a escolha não gravou, o
             cartão diz; e o estado dos pacotes (carregados, erro)
             aparece aqui, vindo do __lxDb.status() — sem nomear
             categoria nenhuma, só a contagem. */
          var saveError = null;
          try { saveError = window.__lxDb && window.__lxDb.choiceSaveError ? window.__lxDb.choiceSaveError() : null; } catch (e) { saveError = null; }
          var err = cards[i].querySelector(".lx-db-error");
          if (err) err.textContent = saveError ? T.dbSaveError : "";
          var packs = cards[i].querySelector(".lx-db-packages");
          if (packs) {
            var packText = "";
            if (choice === true) {
              var st = {};
              try { st = window.__lxDb && window.__lxDb.status ? window.__lxDb.status() : {}; } catch (e) { st = {}; }
              var total = 0, loaded = 0, loading = false, failed = false;
              Object.keys(st).forEach(function (k) {
                total++;
                if (typeof st[k] === "number") loaded++;
                else if (String(st[k]).indexOf("erro") === 0) failed = true;
                else if (st[k] === "carregando") loading = true;
              });
              packText = failed ? T.dbPackagesError : (loading ? T.dbPackagesLoading : T.dbPackages(loaded, total));
            }
            packs.textContent = packText;
          }
          /* Diagnóstico visível (dev62): rede detectada (online /
             offline / forçado) e última busca do banco
             (candidatos → sugestões), para ler no celular sem
             depurar no escuro. */
          var diag = cards[i].querySelector(".lx-db-diag");
          if (diag) {
            var diagText = "";
            try {
              var net = window.__lxDb && window.__lxDb.network ? window.__lxDb.network() : null;
              var last = window.__lxDb && window.__lxDb.lastQuery ? window.__lxDb.lastQuery() : null;
              if (net) diagText = T.dbDiag(net.state, last);
            } catch (e) { diagText = ""; }
            diag.textContent = diagText;
          }
          var btns = cards[i].querySelectorAll("button");
          for (var b = 0; b < btns.length; b++) {
            var val = btns[b].getAttribute("data-lx-db-choice");
            var active = (val === "on" && choice === true) || (val === "off" && choice === false);
            btns[b].className = lxDbBtnStyle(active);
            btns[b].setAttribute("aria-pressed", active ? "true" : "false");
          }
        }
      } catch (e) { /* sem sincronizar, o cartão segue com o estado do clique */ }
    }
    function lxDbCard() {
      var T = LX_WEB_T[lxWebLang()];
      var sec = document.createElement("div");
      sec.className = "lx-db-card";
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = T.dbTitle;
      sec.appendChild(h);
      var star = document.createElement("p");
      star.className = "mb-1 text-sm font-bold";
      star.style.color = "#D4A94E";
      star.textContent = T.dbStar;
      sec.appendChild(star);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = T.dbText;
      sec.appendChild(p);
      var row = document.createElement("div");
      row.className = "flex items-center gap-2";
      [["on", T.dbActivate, true], ["off", T.dbDeactivate, false]].forEach(function (opt) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("data-lx-db-choice", opt[0]);
        btn.textContent = opt[1];
        btn.addEventListener("click", function () {
          lxDbSetChoice(opt[2]);
          lxDbCardSync();
        });
        row.appendChild(btn);
      });
      sec.appendChild(row);
      var status = document.createElement("p");
      status.className = "lx-db-status mt-2 text-xs leading-relaxed text-[var(--dim)]";
      sec.appendChild(status);
      var err = document.createElement("p");
      err.className = "lx-db-error mt-1 text-xs font-semibold leading-relaxed";
      err.style.color = "#E0654F";
      err.setAttribute("role", "alert");
      sec.appendChild(err);
      /* dev69: pacotes/diagnóstico escondidos atrás de botão
         discreto no fim do cartão — só abre se clicar. O "0 de 4"
         assustava: pacotes só pré-carregam ao ativar/buscar, abrir
         o app já ativado mostrava 0/4 sem nada estar errado. */
      var diagWrap = document.createElement("div");
      diagWrap.className = "lx-db-diag-wrap";
      diagWrap.style.display = "none";
      var packs = document.createElement("p");
      packs.className = "lx-db-packages mt-1 text-xs leading-relaxed text-[var(--dim)]";
      diagWrap.appendChild(packs);
      var diag = document.createElement("p");
      diag.className = "lx-db-diag mt-1 text-xs leading-relaxed text-[var(--dim)]";
      diagWrap.appendChild(diag);
      var analyzeBtn = document.createElement("button");
      analyzeBtn.type = "button";
      analyzeBtn.className = "lx-db-analyze mt-2 text-[11px] font-medium text-[var(--dim)]";
      analyzeBtn.setAttribute("aria-expanded", "false");
      analyzeBtn.textContent = (lxWebLang() === "en" ? "Analyze database" : "Analisar banco de dados") + " ▾";
      analyzeBtn.addEventListener("click", function () {
        var open = diagWrap.style.display !== "none";
        diagWrap.style.display = open ? "none" : "";
        analyzeBtn.setAttribute("aria-expanded", open ? "false" : "true");
        analyzeBtn.textContent = (lxWebLang() === "en" ? "Analyze database" : "Analisar banco de dados") + (open ? " ▾" : " ▴");
        lxDbCardSync();
      });
      sec.appendChild(analyzeBtn);
      sec.appendChild(diagWrap);
      var noteH = document.createElement("p");
      noteH.className = "mt-3 text-xs font-semibold uppercase tracking-wide text-[var(--dim)]";
      noteH.textContent = T.dbNoteTitle;
      sec.appendChild(noteH);
      var note = document.createElement("p");
      note.className = "mt-1 text-sm leading-relaxed text-[var(--dim)]";
      note.textContent = T.dbNote;
      sec.appendChild(note);
      setTimeout(lxDbCardSync, 0);
      return sec;
    }
    /* Balão da tela principal (dev61): só para quem já usava o app
       e nunca foi perguntado. Quem está chegando responde na etapa
       própria do onboarding (App.tsx, depois do "Começar") — o
       gatilho de onboarding deste balão saiu, para a pergunta não
       aparecer duas vezes nem sobre as categorias. Mora no
       escaneador que já existe (lxObScan) — nenhum scanner novo.
       Nunca sobre os Ajustes (lá mora o cartão) nem sobre a folha
       de busca aberta; o campo "Buscar no catálogo…" da tela
       principal NÃO bloqueia (era ele que calava o balão para quem
       já usava o app). "Decidir depois" cala o balão nesta sessão;
       a pergunta volta na próxima abertura e fica sempre nos
       Ajustes.
       A guarda vale também para o balão já nascido, não só para o
       nascimento (captura de 2026-12-11): enquanto o estado carrega,
       a casca do app já mostra Coleções + Ajustes antes de saber se
       o onboarding aconteceu, o balão nascia ali e, colado no body
       fora do React, sobrevivia flutuando sobre o boas-vindas,
       escondendo o "Começar". Agora ele só nasce com uma aba de
       conteúdo na barra (quem já escolheu categorias — a casca de
       carregamento só tem Coleções/Ajustes) e qualquer varredura
       fora da tela principal remove o que existir. */
    var lxDbBalloonDismissed = false;
    function lxDbBalloonScan() {
      try {
        if (typeof document === "undefined" || !document.body || !document.querySelectorAll) return;
        var existing = document.querySelector(".lx-db-balloon");
        function dropBalloon() {
          try { if (existing && existing.parentElement) existing.parentElement.removeChild(existing); } catch (e) {}
          existing = null;
        }
        if (lxDbBalloonDismissed || lxDbChoice() !== null) { dropBalloon(); return; }
        /* Onboarding inteiro (boas-vindas, etapa do banco, categorias,
           extras — os mesmos passos que a transição reconhece):
           nunca balão por cima, nem o que nasceu antes dele. */
        var views = document.querySelectorAll(".view-enter");
        for (var v = 0; v < views.length; v++) {
          if (lxObStepOf(views[v])) { dropBalloon(); return; }
        }
        var heads = document.querySelectorAll("h3");
        for (var i = 0; i < heads.length; i++) {
          var ht = (heads[i].textContent || "").trim();
          if (ht === "Sobre" || ht === "About") { dropBalloon(); return; }
        }
        /* Só a folha de busca/adicionar aberta bloqueia — pelo
           diálogo dela, não por qualquer campo de busca da tela. */
        var dialogs = document.querySelectorAll('[role="dialog"]');
        for (var d = 0; d < dialogs.length; d++) {
          var label = dialogs[d].getAttribute ? String(dialogs[d].getAttribute("aria-label") || "") : "";
          if (label === "Adicionar título" || label === "Add title") { dropBalloon(); return; }
          if (label.indexOf("Banco de dados") === 0 || label.indexOf("Title database") === 0) { dropBalloon(); return; }
        }
        /* Tela principal = casca do app montada, com a barra de
           abas mãe (rótulos exatos; no onboarding os botões de
           categoria carregam a dica junto e nunca casam). Não
           depende de Coleções estar ligada: qualquer combinação
           de abas mãe conta igual — mas exige uma aba de conteúdo,
           porque Coleções + Ajustes sozinhas são a casca de
           carregamento de quem ainda nem respondeu o onboarding. */
        var navLabels = ["Filmes", "Movies", "Séries", "TV Shows", "Animes", "Anime",
          "Novelas e Doramas", "Novelas & Doramas", "Documentários", "Documentaries",
          "Reality", "Stand-up", "Infantil", "Kids", "Curtas-metragens", "Short Films",
          "Animação", "Animation", "Coleções", "Collections", "Ajustes", "Settings"];
        var btns = document.querySelectorAll("button");
        var navSeen = {};
        var contentSeen = false;
        for (var b = 0; b < btns.length; b++) {
          var bt = (btns[b].textContent || "").trim();
          if (navLabels.indexOf(bt) >= 0) {
            navSeen[bt] = true;
            if (bt !== "Coleções" && bt !== "Collections" && bt !== "Ajustes" && bt !== "Settings") contentSeen = true;
          }
        }
        if (Object.keys(navSeen).length < 2 || !contentSeen) { dropBalloon(); return; }
        if (existing) return;
        var T = LX_WEB_T[lxWebLang()];
        var box = document.createElement("div");
        box.className = "lx-db-balloon";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-label", T.dbBalloonTitle);
        box.style.position = "fixed";
        box.style.left = "16px";
        box.style.right = "16px";
        box.style.bottom = "calc(88px + env(safe-area-inset-bottom, 0px))";
        box.style.zIndex = "2147483000";
        box.style.background = "var(--surface, #17171c)";
        box.style.color = "var(--text, #F5F1E8)";
        box.style.border = "1px solid var(--border, rgba(212,169,78,.35))";
        box.style.borderRadius = "20px";
        box.style.padding = "16px";
        box.style.boxShadow = "0 18px 48px rgba(0,0,0,.45)";
        var title = document.createElement("p");
        title.className = "text-base font-bold";
        title.textContent = T.dbBalloonTitle;
        box.appendChild(title);
        var star = document.createElement("p");
        star.className = "mt-1 text-sm font-bold";
        star.style.color = "#D4A94E";
        star.textContent = T.dbStar;
        box.appendChild(star);
        var text = document.createElement("p");
        text.className = "mt-1 text-sm leading-relaxed";
        text.style.color = "var(--dim, #8A8A93)";
        text.textContent = T.dbText;
        box.appendChild(text);
        var balloonErr = document.createElement("p");
        balloonErr.className = "lx-db-balloon-error mt-2 text-xs font-semibold leading-relaxed";
        balloonErr.style.color = "#E0654F";
        balloonErr.setAttribute("role", "alert");
        box.appendChild(balloonErr);
        var row = document.createElement("div");
        row.className = "mt-3 flex items-center gap-2";
        function closeBalloon() { try { if (box.parentElement) box.parentElement.removeChild(box); } catch (e) {} }
        [["on", T.dbActivate, true], ["off", T.dbDeactivate, false]].forEach(function (opt) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.setAttribute("data-lx-db-choice", opt[0]);
          btn.className = lxDbBtnStyle(opt[2]);
          btn.textContent = opt[1];
          btn.addEventListener("click", function () {
            lxDbSetChoice(opt[2]);
            /* Se não gravou, o balão fica e diz — fechar em
               silêncio era o bug de perder a ativação (dev61). */
            var saveError = null;
            try { saveError = window.__lxDb && window.__lxDb.choiceSaveError ? window.__lxDb.choiceSaveError() : null; } catch (e) { saveError = null; }
            if (saveError) { balloonErr.textContent = T.dbSaveError; lxDbCardSync(); return; }
            closeBalloon();
            lxDbCardSync();
          });
          row.appendChild(btn);
        });
        var later = document.createElement("button");
        later.type = "button";
        later.className = "px-2 py-2 text-sm font-semibold";
        later.style.color = "var(--dim, #8A8A93)";
        later.textContent = T.dbLater;
        later.addEventListener("click", function () {
          lxDbBalloonDismissed = true;
          closeBalloon();
        });
        row.appendChild(later);
        box.appendChild(row);
        document.body.appendChild(box);
      } catch (e) { /* sem o balão, a pergunta fica nos Ajustes */ }
    }
    try { window.__lxDbBalloonScan = lxDbBalloonScan; } catch (e) {}
    /* Busca offline pelo banco (dev60, pedido do Daniel): offline, a
       folha de adicionar desabilita Buscar/Importar e força o Manual
       (App.tsx, AddSheet). Com o banco ativado, a busca normal volta
       a existir sobre o banco no aparelho — então esta varredura, na
       mesma passada do escaneador que já existe, reabilita SÓ a aba
       Buscar (Importar continua offline), troca o aviso para dizer a
       verdade nova e abre a folha já em Buscar uma única vez por
       abertura (a marca no tablist impede lutar com quem tocar em
       Manual depois). Sem banco, ou online, nada é tocado: o estado
       do app segue como sempre foi. Vale para qualquer aba/categoria
       — a folha é a mesma, só muda o tipo buscado. */
    var LX_OFFLINE_DB_DIAG = { scans: 0, lastAt: null, offlineNow: null, dbEnabled: null, sheetOffline: null, buscarDisabled: null, action: null };
    function lxOfflineDbScan() {
      try {
        if (typeof document === "undefined" || !document.querySelectorAll) return;
        var lists = document.querySelectorAll('[role="tablist"]');
        if (!lists.length) return;
        /* O aviso da folha é a prova de que o APP se acha offline.
           A varredura antiga desistia quando a leitura de rede da
           camada dizia online (lxOfflineNow falso) — se as duas
           leituras divergirem no aparelho, o app desabilita o
           Buscar e ninguém reabilita (relato do Daniel, dev63:
           botão de busca desabilitado offline, sem conseguir
           testar). Agora quem manda é a folha: aviso offline
           presente OU Buscar desabilitado OU camada offline —
           qualquer um dispara a conferência. A correção de verdade
           também está na fonte (App.tsx, sheetOffline, dev64);
           esta varredura é a garantia no bundle Dev atual e a
           segunda defesa depois da portagem. */
        var notice = null;
        var ps = document.querySelectorAll("p");
        for (var q = 0; q < ps.length; q++) {
          var pt = ps[q].textContent || "";
          if (pt.indexOf("Você está offline") === 0 && (pt.indexOf("cadastro manual") >= 0 || pt.indexOf("banco de dados") >= 0)) { notice = ps[q]; break; }
        }
        var offlineNow = false;
        try { offlineNow = !!lxOfflineNow(); } catch (e) { offlineNow = false; }
        for (var i = 0; i < lists.length; i++) {
          var btns = lists[i].querySelectorAll ? lists[i].querySelectorAll('button[role="tab"]') : [];
          var buscar = null, manual = null, importar = null;
          for (var b = 0; b < btns.length; b++) {
            var t = (btns[b].textContent || "").trim();
            if (t === "Buscar") buscar = btns[b];
            else if (t === "Manual") manual = btns[b];
            else if (t === "Importar") importar = btns[b];
          }
          if (!buscar || !manual) continue;
          var sheetOffline = !!notice || !!buscar.disabled;
          if (!offlineNow && !sheetOffline) continue;
          var dbOn = false;
          try { dbOn = !!lxDbEnabled(); } catch (e) { dbOn = false; }
          LX_OFFLINE_DB_DIAG.scans++;
          LX_OFFLINE_DB_DIAG.lastAt = Date.now();
          LX_OFFLINE_DB_DIAG.offlineNow = offlineNow;
          LX_OFFLINE_DB_DIAG.dbEnabled = dbOn;
          LX_OFFLINE_DB_DIAG.sheetOffline = sheetOffline;
          if (dbOn) {
            if (buscar.disabled) buscar.disabled = false;
            try { buscar.removeAttribute("disabled"); } catch (e) {}
            try { buscar.removeAttribute("aria-disabled"); } catch (e) {}
            if (notice) notice.textContent = "Você está offline — a busca usa o banco de dados guardado neste navegador, e o cadastro manual continua aqui para o que não estiver nele. Foto e importação voltam quando a internet voltar.";
            var marked = lists[i].getAttribute ? lists[i].getAttribute("data-lx-offline-db") : null;
            if (!marked) {
              try { lists[i].setAttribute("data-lx-offline-db", "1"); } catch (e) {}
              if (manual.getAttribute && manual.getAttribute("aria-selected") === "true") {
                try { buscar.click(); } catch (e) {}
              }
            }
            LX_OFFLINE_DB_DIAG.action = "buscar-habilitado";
          } else if (offlineNow || sheetOffline) {
            /* Sem banco: comportamento honesto anterior — manual
               livre, Buscar/Importar desabilitados offline. */
            if (!buscar.disabled) buscar.disabled = true;
            if (importar && !importar.disabled) importar.disabled = true;
            if (notice && notice.textContent.indexOf("banco de dados guardado") >= 0) {
              notice.textContent = "Você está offline — o cadastro manual funciona agora, com os dados que você digitar. Busca, foto e importação voltam quando a internet voltar, e o que você adicionar aqui sincroniza sozinho.";
            }
            try { lists[i].removeAttribute("data-lx-offline-db"); } catch (e) {}
            LX_OFFLINE_DB_DIAG.action = "sem-banco-manual";
          }
          LX_OFFLINE_DB_DIAG.buscarDisabled = !!buscar.disabled;
        }
      } catch (e) { /* sem a varredura, a folha segue no manual offline */ }
    }
    try { window.__lxOfflineDbScan = lxOfflineDbScan; } catch (e) {}
    try { window.__lxOfflineDbDiag = function () { return LX_OFFLINE_DB_DIAG; }; } catch (e) {}
    function lxWebBuildCards() {
      var wrap = document.createElement("div");
      wrap.className = "lx-web-cards";
      wrap.appendChild(lxDbCard());
      wrap.appendChild(lxSoundsCard());
      wrap.appendChild(lxHapticsCard());
      wrap.appendChild(lxToastDurationCard());
      return wrap;
    }
    window.__lxWebBuildCards = lxWebBuildCards;
    function lxWebScanSettings() {
      var heads = document.querySelectorAll("h3");
      var aboutCard = null;
      for (var i = 0; i < heads.length; i++) {
        var t = (heads[i].textContent || "").trim();
        if ((t === "Sobre" || t === "About") && String(heads[i].className || "").indexOf("font-display") >= 0) { aboutCard = heads[i].parentElement; break; }
      }
      if (!aboutCard || !aboutCard.parentElement) return;
      var parent = aboutCard.parentElement;
      for (var c = 0; c < parent.children.length; c++) {
        if (String(parent.children[c].className || "").indexOf("lx-web-cards") >= 0) { lxDbCardSync(); return; }
      }
      parent.insertBefore(lxWebBuildCards(), aboutCard);
    }
    setInterval(function () { try { lxWebScanSettings(); } catch (e) { /* os Ajustes seguem sem os cartões */ } }, 700);
  } catch (e) { /* sem os cartões, o app segue como está */ }

  /* ---- Nomes de pessoas e títulos: decodificar entidades HTML das fontes (2026-12-09)
     Daniel: o Watanabe do Cowboy Bebop aparecia com um nome esquisito, cheio de
     coisa/barra/traço. Causa confirmada: o OMDb devolve entidades HTML nos
     nomes — ex.: Writer "Shin&apos;ichiro Watanabe" — e o app gravava e
     mostrava a entidade crua. A limpeza decodifica as entidades (nomes,
     títulos) e descarta "N/A" como nome, e roda também uma migração única
     nos itens já salvos, para não deixar a bagunça na tela. Nada é inventado:
     só se desfaz a codificação da fonte; acento que a fonte não traz não é
     adivinhado. Diagnóstico: window.__lxNames {clean, cleanList, cleanStored}. */
  function lxDecodeEntities(s) {
    if (typeof s !== "string") return s;
    var out = s;
    var named = { "&amp;": "&", "&apos;": "'", "&quot;": '"', "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&eacute;": "é", "&egrave;": "è", "&agrave;": "à", "&aacute;": "á", "&acirc;": "â", "&atilde;": "ã", "&ccedil;": "ç", "&iacute;": "í", "&oacute;": "ó", "&ocirc;": "ô", "&otilde;": "õ", "&uacute;": "ú", "&uuml;": "ü", "&ntilde;": "ñ" };
    var changed = true, guard = 0;
    while (changed && guard < 4) {
      changed = false; guard++;
      Object.keys(named).forEach(function (k) { if (out.indexOf(k) >= 0) { out = out.split(k).join(named[k]); changed = true; } });
      out = out.replace(/&#(\d+);/g, function (m, n) { changed = true; return String.fromCharCode(Number(n) || 0); });
      out = out.replace(/&#x([0-9a-fA-F]+);/g, function (m, n) { changed = true; return String.fromCharCode(parseInt(n, 16) || 0); });
    }
    return out;
  }
  function lxCleanPersonName(name) {
    if (typeof name !== "string") return null;
    var s = lxDecodeEntities(name).replace(/\s+/g, " ").trim();
    if (!s || /^n\/a$/i.test(s)) return null;
    return s;
  }
  function lxCleanNameList(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    list.forEach(function (n) { var c = lxCleanPersonName(n); if (c && out.indexOf(c) < 0) out.push(c); });
    return out;
  }
  function lxCleanTitleString(t) {
    if (typeof t !== "string") return t;
    return lxDecodeEntities(t).replace(/\s+/g, " ").trim();
  }
  function lxCleanItemNames(item) {
    if (!item || typeof item !== "object") return false;
    var changed = false;
    ["title", "originalTitle", "titleEn", "titleJp"].forEach(function (f) {
      if (typeof item[f] === "string") { var c = lxCleanTitleString(item[f]); if (c !== item[f]) { item[f] = c; changed = true; } }
    });
    var d = lxCleanPersonName(item.director);
    if (d !== item.director) { item.director = d; changed = true; }
    ["writers", "castNames"].forEach(function (f) {
      var l = lxCleanNameList(item[f]);
      if (JSON.stringify(l) !== JSON.stringify(item[f] || [])) { item[f] = l; changed = true; }
    });
    return changed;
  }
  function lxCleanStoredNames() {
    try {
      var d = loadDb();
      var changed = false;
      (d.items || []).forEach(function (it) { if (lxCleanItemNames(it)) changed = true; });
      if (changed) saveDb();
      return changed;
    } catch (e) { return false; }
  }
  try { lxCleanStoredNames(); } catch (e) { /* sem a migração, os nomes novos já vêm limpos */ }
  function lxCleanSuggestion(s) {
    if (!s || typeof s !== "object") return s;
    if (typeof s.title === "string") s.title = lxCleanTitleString(s.title);
    if (typeof s.titleLocal === "string") s.titleLocal = lxCleanTitleString(s.titleLocal);
    return s;
  }
  try {
    var lxOrigGetSuggestionDetail = ACTIONS.getSuggestionDetail;
    if (typeof lxOrigGetSuggestionDetail === "function" && !ACTIONS.getSuggestionDetail.__lxNames) {
      var lxWrappedGetSuggestionDetail = function (args) {
        return Promise.resolve().then(function () { return lxOrigGetSuggestionDetail(args); }).then(function (det) {
          if (det && typeof det === "object") {
            if (typeof det.title === "string") det.title = lxCleanTitleString(det.title);
            if (typeof det.titleLocal === "string") det.titleLocal = lxCleanTitleString(det.titleLocal);
            var d = lxCleanPersonName(det.director);
            if (d !== det.director) det.director = d;
            det.writers = lxCleanNameList(det.writers);
            det.castNames = lxCleanNameList(det.castNames);
          }
          return det;
        });
      };
      lxWrappedGetSuggestionDetail.__lxNames = true;
      ACTIONS.getSuggestionDetail = lxWrappedGetSuggestionDetail;
    }
    var lxOrigGetCast = ACTIONS.getCast;
    if (typeof lxOrigGetCast === "function" && !ACTIONS.getCast.__lxNames) {
      var lxWrappedGetCast = function (args) {
        return Promise.resolve().then(function () { return lxOrigGetCast(args); }).then(function (res) {
          if (res && Array.isArray(res.cast)) res.cast.forEach(function (c) { if (c && typeof c.name === "string") { var n = lxCleanPersonName(c.name); if (n) c.name = n; } });
          return res;
        });
      };
      lxWrappedGetCast.__lxNames = true;
      ACTIONS.getCast = lxWrappedGetCast;
    }
    var lxOrigGetPersonWorks = ACTIONS.getPersonWorks;
    if (typeof lxOrigGetPersonWorks === "function" && !ACTIONS.getPersonWorks.__lxNames) {
      var lxWrappedGetPersonWorks = function (args) {
        return Promise.resolve().then(function () { return lxOrigGetPersonWorks(args); }).then(function (res) {
          if (res && Array.isArray(res.works)) res.works.forEach(lxCleanSuggestion);
          return res;
        });
      };
      lxWrappedGetPersonWorks.__lxNames = true;
      ACTIONS.getPersonWorks = lxWrappedGetPersonWorks;
    }
    /* ATENÇÃO (2026-12-09, 5ª rodada — busca congelando): cada
       envoltório de searchTitles TEM que fechar sobre a sua própria
       variável com o original. Antes, os dois envoltórios usavam o
       MESMO nome (var lxOrigSearchTitles, içado para o IIFE inteiro):
       o segundo bloco reatribuía a variável para o primeiro
       envoltório, e o primeiro passava a chamar A SI MESMO para
       sempre — uma recursão infinita por microtasks que travava a
       thread principal no primeiro searchTitles de cada tecla (e
       em cada linha da importação), sem nunca resolver. O app
       congelava nas primeiras letras e só voltava fechando e
       abrindo. Cada envoltório agora tem o seu nome próprio. */
    var lxOrigSearchTitlesNames = ACTIONS.searchTitles;
    if (typeof lxOrigSearchTitlesNames === "function" && !ACTIONS.searchTitles.__lxNames) {
      var lxWrappedSearchTitles = function (args) {
        return Promise.resolve().then(function () { return lxOrigSearchTitlesNames(args); }).then(function (res) {
          if (res && Array.isArray(res.suggestions)) res.suggestions.forEach(lxCleanSuggestion);
          return res;
        });
      };
      lxWrappedSearchTitles.__lxNames = true;
      ACTIONS.searchTitles = lxWrappedSearchTitles;
    }
  } catch (e) { /* sem os envoltórios, os nomes novos seguem como a fonte manda */ }
  window.__lxNames = { clean: lxCleanPersonName, cleanList: lxCleanNameList, cleanStored: lxCleanStoredNames, decode: lxDecodeEntities, cleanTitle: lxCleanTitleString };

  /* ---- Reconhecimento do tipo da obra (2026-12-09)
     Daniel: "Naruto" na aba Filmes era instalado como filme, mesmo sendo
     episódico; numa filmografia, uma série ficava em Filmes sem marcar
     episódios. Regra: episódico não instala como filme. Se a obra pode ir
     para outras categorias, oferecer as opções na hora de adicionar —
     inclusive em dois lugares ao mesmo tempo, com caixinha por lugar.
     Na importação em massa, os duvidosos não entram silenciosos na
     categoria errada: ficam por último, num balão, para ele marcar o tipo.
     Como funciona: o envoltório de addFromSearch verifica o tipo de verdade
     na fonte (TVMaze para séries/animes, OMDb para filmes) ANTES de inserir.
     1 chamada de verificação por adição, nunca por busca. Decisões lembradas
     por imdbId/tvmazeId, para não perguntar de novo. Diagnóstico:
     window.__lxKind {verify, candidates, decisions, doubts, setBulk, isBulk}. */
  var LX_KIND_LABEL = { film: "Filme", series: "Série", anime: "Anime" };
  var LX_BULK_ACTIVE = false;
  function lxKindKey(args) {
    if (!args) return null;
    if (args.imdbId) return "imdb:" + args.imdbId;
    if (args.tvmazeId) return "maze:" + args.tvmazeId;
    return null;
  }
  function lxKindDecisions() { var o = lxWebGet("kindDecisions"); return isRecord(o) ? o : {}; }
  function lxKindRemember(key, kinds) { try { var o = lxKindDecisions(); o[key] = kinds; lxWebSet("kindDecisions", o); } catch (e) { /* sem lembrar, pergunta de novo */ } }
  function lxKindDoubts() { var o = lxWebGet("kindDoubts"); return Array.isArray(o) ? o : []; }
  function lxKindDoubtKey(args) { return lxKindKey(args) || ("title:" + normTitle(String((args && args.displayTitle) || ""))); }
  function lxKindRecordDoubt(args, verified, candidates) {
    try {
      var list = lxKindDoubts();
      var key = lxKindDoubtKey(args);
      if (!list.some(function (d) { return d.key === key; })) {
        list.push({ key: key, imdbId: args.imdbId || null, tvmazeId: args.tvmazeId || null,
          displayTitle: args.displayTitle || null, requestedKind: args.kind || null,
          verifiedKind: verified, candidates: candidates.slice(), addedKinds: [], at: Date.now() });
        lxWebSet("kindDoubts", list);
      }
    } catch (e) { /* sem o balão de dúvidas, a linha fica como encontrada */ }
  }
  function lxIsAnimeType(genres, countries, isMovie) {
    var g = (genres || []).map(function (x) { return String(x).toLowerCase(); });
    var c = (countries || []).map(function (x) { return String(x).toUpperCase(); });
    var anim = g.indexOf("animation") >= 0 || g.indexOf("anime") >= 0;
    var jp = c.indexOf("JP") >= 0 || c.indexOf("JPN") >= 0 || c.indexOf("JAPAN") >= 0;
    return anim && jp;
  }
  /* Cache da verificação de tipo (2026-12-09, 4ª rodada — busca
     travando): omdbById/tvmazeShowById não guardam nada — cada tecla
     digitada verificava as mesmas sugestões de novo, com 1–2 idas à
     rede por sugestão. A promessa é guardada por imdbId/tvmazeId e
     reutilizada; a falha também é guardada (null), para não insistir. */
  var LX_KIND_VERIFY_CACHE = {};
  function lxVerifyKind(args) {
    if (!args) return Promise.resolve(null);
    var ck = (args.imdbId ? "imdb:" + args.imdbId : args.tvmazeId ? "maze:" + args.tvmazeId : null);
    if (ck && LX_KIND_VERIFY_CACHE[ck]) return LX_KIND_VERIFY_CACHE[ck];
    var p = lxVerifyKindFresh(args);
    if (ck) LX_KIND_VERIFY_CACHE[ck] = p;
    return p;
  }
  function lxVerifyKindFresh(args) {
    /* Identidade local do banco offline (wd:/kitsu:): não há fonte
       para verificar sem rede — o tipo é o da aba onde se buscou,
       que é o tipo do pacote consultado. */
    if (args.imdbId && /^(wd|kitsu):/.test(String(args.imdbId))) return Promise.resolve(null);
    try { if (lxDbOfflineSearch()) return Promise.resolve(null); } catch (e) {}
    if (args.tvmazeId && !args.imdbId) {
      return tvmazeShowById(args.tvmazeId).then(function (show) {
        if (!show) return null;
        var anime = (String(show.type || "").toLowerCase() === "animation" && lxIsAnimeType(show.genres, [show.countryCode], false))
          || (show.genres || []).some(function (g) { return String(g).toLowerCase() === "anime"; });
        return anime ? "anime" : "series";
      }).catch(function () { return null; });
    }
    if (args.imdbId) {
      return omdbById(args.imdbId).then(function (d) {
        if (!d) return null;
        var t = String(d.type || "").toLowerCase();
        if (t === "movie") return lxIsAnimeType(d.genres, d.countries, true) ? "anime-movie" : "film";
        if (t === "series" || t === "episode") return lxIsAnimeType(d.genres, d.countries, false) ? "anime" : "series";
        return null;
      }).catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function lxKindCandidates(verified) {
    if (verified === "film") return ["film"];
    if (verified === "series") return ["series"];
    if (verified === "anime") return ["anime", "series"];
    if (verified === "anime-movie") return ["film", "anime"];
    return null;
  }
  /* Só as abas ativadas como padrão (settings.interests) entram nas
     opções de onde adicionar (2026-12-09, 2ª rodada): se Animes não
     está ativado, não aparece "Anime" para confundir — um anime
     episódico cai em Série, que é o lugar episódico ativado. Sem
     interesses guardados (onboarding não concluído), vale tudo. */
  function lxActiveInterests() {
    try {
      var d = loadDb();
      var it = d && d.settings && d.settings.interests;
      return Array.isArray(it) && it.length ? it.slice() : null;
    } catch (e) { return null; }
  }
  function lxFilterKinds(cands) {
    var act = lxActiveInterests();
    if (!act) return cands;
    var f = (cands || []).filter(function (k) { return act.indexOf(k) >= 0; });
    return f.length ? f : null;
  }
  function lxShowKindChooser(args, verified, candidates) {
    return new Promise(function (resolve) {
      try {
        if (typeof document === "undefined" || !document.body) { resolve([verified === "anime-movie" ? "film" : verified]); return; }
        var overlay = document.createElement("div");
        overlay.className = "lx-kind-chooser";
        overlay.setAttribute("role", "dialog");
        overlay.setAttribute("aria-label", "Onde adicionar");
        var title = args.displayTitle || args.imdbId || args.tvmazeId || "";
        var why = verified === "film" ? "é um filme" : verified === "series" ? "é uma série (episódica)" : verified === "anime" ? "é um anime (episódico)" : "é um filme de anime";
        var html = "<div style=\"position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);padding:16px\">"
          + "<div style=\"width:100%;max-width:380px;border-radius:20px;border:1px solid var(--border);background:var(--surface);padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.4)\">"
          + "<p style=\"margin:0 0 4px;font-family:var(--font-display,inherit);font-size:18px;color:var(--text)\">Onde adicionar &ldquo;" + String(title).replace(/</g, "&lt;") + "&rdquo;?</p>"
          + "<p style=\"margin:0 0 12px;font-size:13px;color:var(--dim)\">A fonte diz que " + why + ", então não vai para Filmes como filme. Marque onde quer guardar — pode ser mais de um lugar.</p>";
        candidates.forEach(function (k, i) {
          var pre = (i === 0) ? " checked" : "";
          html += "<label style=\"display:flex;align-items:center;gap:10px;padding:9px 4px;font-size:15px;color:var(--text)\"><input type=\"checkbox\" data-kind=\"" + k + "\"" + pre + " style=\"width:18px;height:18px;accent-color:#D4A94E\"> " + LX_KIND_LABEL[k] + "</label>";
        });
        html += "<div style=\"display:flex;gap:8px;margin-top:14px\"><button type=\"button\" data-act=\"ok\" style=\"flex:1;border-radius:999px;background:#D4A94E;padding:11px;font-size:14px;font-weight:700;color:#171205\">Adicionar</button>"
          + "<button type=\"button\" data-act=\"cancel\" style=\"flex:1;border-radius:999px;background:var(--surface2);padding:11px;font-size:14px;color:var(--text)\">Cancelar</button></div>"
          + "</div></div>";
        overlay.innerHTML = html;
        var done = false;
        function finish(v) { if (done) return; done = true; try { overlay.remove(); } catch (e) { try { overlay.parentElement.removeChild(overlay); } catch (e2) {} } resolve(v); }
        overlay.addEventListener("click", function (ev) {
          var t = ev.target;
          var act = t && t.getAttribute ? t.getAttribute("data-act") : null;
          if (act === "cancel") { finish(null); return; }
          if (act === "ok") {
            var boxes = overlay.querySelectorAll ? overlay.querySelectorAll("input[type=\"checkbox\"]") : [];
            var picked = [];
            for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) picked.push(boxes[i].getAttribute("data-kind"));
            finish(picked.length ? picked : null);
          }
        });
        document.body.appendChild(overlay);
      } catch (e) { resolve([verified === "anime-movie" ? "film" : verified]); }
    });
  }
  function lxCleanAddedResult(res) {
    try {
      if (res && res.item) {
        lxCleanItemNames(res.item);
        var it = findItem(res.item.id);
        if (it && lxCleanItemNames(it)) saveDb();
      }
    } catch (e) {}
    return res;
  }
  var lxOrigAddFromSearch = null;
  try {
    lxOrigAddFromSearch = ACTIONS.addFromSearch;
    if (typeof lxOrigAddFromSearch === "function" && !ACTIONS.addFromSearch.__lxKind) {
      var lxWrappedAddFromSearch = function (args) {
        var key = lxKindKey(args);
        var decided = key ? lxKindDecisions()[key] : null;
        function insertAll(kinds) {
          var chain = Promise.resolve(null);
          var first = null;
          kinds.forEach(function (k) {
            chain = chain.then(function () {
              var a2 = { kind: k, imdbId: args.imdbId, tvmazeId: args.tvmazeId, displayTitle: args.displayTitle };
              return lxOrigAddFromSearch(a2).then(function (res) {
                if (res && res.item && !first) first = res.item;
                lxCleanAddedResult(res);
                return res;
              });
            });
          });
          return chain.then(function () { return first ? { item: first } : null; });
        }
        if (decided && decided.length) return insertAll(decided);
        return lxVerifyKind(args).then(function (verified) {
          if (!verified) return lxOrigAddFromSearch(args).then(function (res) { return lxCleanAddedResult(res); });
          var candidates = lxFilterKinds(lxKindCandidates(verified)) || [];
          if (!candidates.length) return lxOrigAddFromSearch(args).then(function (res) { return lxCleanAddedResult(res); });
          var requested = args.kind;
          var onlyTrue = candidates.length === 1 && candidates[0] === requested;
          if (onlyTrue) return lxOrigAddFromSearch(args).then(function (res) { return lxCleanAddedResult(res); });
          if (LX_BULK_ACTIVE) {
            lxKindRecordDoubt(args, verified, candidates);
            return Promise.reject(new Error("lx-kind-doubt"));
          }
          return lxShowKindChooser(args, verified, candidates).then(function (picked) {
            if (!picked) return Promise.reject(new Error("lx-kind-cancel"));
            if (key) lxKindRemember(key, picked);
            return insertAll(picked);
          });
        });
      };
      lxWrappedAddFromSearch.__lxKind = true;
      ACTIONS.addFromSearch = lxWrappedAddFromSearch;
    }
  } catch (e) { /* sem o envoltório, a adição segue como a original */ }
  /* Tag da busca com o tipo de verdade (2026-12-09, 3ª rodada):
     a sugestão vem com o kind da aba em que se buscou ("Filme" na
     aba Filmes, mesmo para One Piece), e é esse kind que a tela
     mostra embaixo do título. Aqui o envoltório de searchTitles
     verifica o tipo de verdade na fonte (o mesmo lxVerifyKind do
     Adicionar) e guarda o rótulo certo por título — a varredura
     da busca troca a tag na tela. O kind da sugestão em si não
     muda (o Adicionar continua usando o envoltório de tipo).
     4ª rodada — busca travando: o envoltório ESPERAVA todas as
     verificações (rede!) antes de devolver as sugestões — cada
     tecla ficava presa ao OMDb/TVMaze mais lento, e a rede
     inundava. Agora as sugestões voltam na hora e a verificação
     roda em segundo plano, com cache (lxVerifyKind); a varredura
     troca a tag assim que o tipo chega. O mapa é limitado (as 300
     verificações mais recentes) para a varredura não crescer sem
     fim a cada busca. */
  var LX_SEARCH_TRUE_KIND = {};
  var LX_SEARCH_TRUE_KIND_ORDER = [];
  function lxSearchTrueKindPut(title, label) {
    try {
      var k = lxFold(title);
      if (!k) return;
      if (!(k in LX_SEARCH_TRUE_KIND)) {
        LX_SEARCH_TRUE_KIND_ORDER.push(k);
        if (LX_SEARCH_TRUE_KIND_ORDER.length > 300) {
          var old = LX_SEARCH_TRUE_KIND_ORDER.shift();
          delete LX_SEARCH_TRUE_KIND[old];
        }
      }
      LX_SEARCH_TRUE_KIND[k] = label;
    } catch (e) { /* sem guardar, a tag segue como a da aba */ }
  }
  /* Nome próprio aqui também (ver o aviso no envoltório __lxNames
     acima): se esta variável se chamasse lxOrigSearchTitles como
     antes, ela reatribuiria o envoltório anterior e o faria chamar
     a si mesmo para sempre. */
  var lxOrigSearchTitlesTrueKind = null;
  try {
    lxOrigSearchTitlesTrueKind = ACTIONS.searchTitles;
    if (typeof lxOrigSearchTitlesTrueKind === "function" && !ACTIONS.searchTitles.__lxTrueKind) {
      var lxWrappedSearchTitles = function (args) {
        return lxOrigSearchTitlesTrueKind(args).then(function (res) {
          var list = (res && Array.isArray(res.suggestions)) ? res.suggestions : [];
          /* Em segundo plano: não atrasa as sugestões. */
          list.forEach(function (sg) {
            var a = { kind: sg.kind, imdbId: sg.imdbId, tvmazeId: sg.tvmazeId, displayTitle: sg.title };
            lxVerifyKind(a).then(function (v) {
              if (!v) return;
              var label = v === "film" ? "Filme" : v === "series" ? "Série" : "Anime";
              lxSearchTrueKindPut(sg.title, label);
              try { lxSearchFixTags(); } catch (e) { /* a varredura pega no próximo intervalo */ }
            }).catch(function () {});
          });
          return res;
        });
      };
      lxWrappedSearchTitles.__lxTrueKind = true;
      ACTIONS.searchTitles = lxWrappedSearchTitles;
    }
  } catch (e) { /* sem o envoltório, a tag segue como a da aba */ }
  /* Dedupe de chamadas iguais em voo (2026-12-09, 5ª rodada — busca
     congelando; chave corrigida na build do banco, 2026-12-11):
     chamadas idênticas compartilham a mesma promessa. A chave inclui
     a FASE e o estado do banco local: desde que a fase rápida virou
     rápida de verdade (catálogo + banco, sem rajada ao vivo) e a
     completa roda a busca inteligente inteira, fast e refine NÃO são
     mais o mesmo trabalho — compartilhar a promessa entre elas faria
     a busca nunca refinar. Idem ligar/desligar o banco no meio de
     uma busca. Sem debounce aqui — o app já debounceia a digitação
     em 200 ms; isto só impede o trabalho duplicado. */
  var LX_SEARCH_INFLIGHT = {};
  function lxSearchDedupeKey(args) {
    try {
      var q = String((args && args.query) || "").trim().toLowerCase();
      if (!q) return null;
      return q + "|" + String((args && args.kind) || "") + "|" + String((args && args.lang) || "")
        + "|" + String((args && args.phase) || "") + "|" + (lxDbEnabled() ? "db1" : "db0");
    } catch (e) { return null; }
  }
  var lxOrigSearchTitlesDedupe = null;
  try {
    lxOrigSearchTitlesDedupe = ACTIONS.searchTitles;
    if (typeof lxOrigSearchTitlesDedupe === "function" && !ACTIONS.searchTitles.__lxDedupe) {
      var lxWrappedSearchTitlesDedupe = function (args) {
        var key = lxSearchDedupeKey(args);
        if (key && LX_SEARCH_INFLIGHT[key]) return LX_SEARCH_INFLIGHT[key];
        var p = null;
        try {
          p = Promise.resolve().then(function () { return lxOrigSearchTitlesDedupe(args); });
        } catch (e) { return Promise.reject(e); }
        if (key) {
          LX_SEARCH_INFLIGHT[key] = p;
          var clear = function () { try { if (LX_SEARCH_INFLIGHT[key] === p) delete LX_SEARCH_INFLIGHT[key]; } catch (e) {} };
          p.then(clear, clear);
        }
        return p;
      };
      lxWrappedSearchTitlesDedupe.__lxDedupe = true;
      ACTIONS.searchTitles = lxWrappedSearchTitlesDedupe;
    }
  } catch (e) { /* sem o dedupe, cada fase busca por conta própria */ }
  window.__lxSearchDedupe = { inflight: function () { return Object.keys(LX_SEARCH_INFLIGHT).length; } };
  function lxTextNodesOf(el) {
    var out = [];
    try {
      var kids = el.childNodes || [];
      for (var i = 0; i < kids.length; i++) {
        var n = kids[i];
        if (n && n.nodeType === 3) out.push(n);
      }
    } catch (e) {}
    return out;
  }
  function lxSearchFixTags() {
    try {
      if (!document.querySelectorAll) return;
      /* Barato e cedo: sem tipo verificado, não há nada para trocar
         — e sem a tela de busca, nem as linhas existem. */
      if (!Object.keys(LX_SEARCH_TRUE_KIND).length) return;
      var rows = document.querySelectorAll("li.tile-press");
      if (!rows.length) return;
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var btns = row.querySelectorAll ? row.querySelectorAll('button[aria-label^="Ver detalhes"]') : [];
        var detailBtn = null, title = "";
        for (var b = 0; b < btns.length; b++) {
          /* A tag vive no botão de texto ("2024 · Filme · ver
             detalhes"); o botão da capa só tem a imagem. O título
             vem do aria-label dele — preciso, sem adivinhar pelo
             texto da linha (o nome da obra pode conter "Anime"). */
          var bt = String(btns[b].textContent || "");
          if (/\b(Filme|Série|Anime)\b/.test(bt)) { detailBtn = btns[b]; break; }
        }
        if (!detailBtn) continue;
        var al = "";
        try { al = detailBtn.getAttribute ? detailBtn.getAttribute("aria-label") || "" : ""; } catch (e) { al = ""; }
        title = al.replace(/^Ver detalhes de\s*/, "").trim();
        if (!title) continue;
        var label = LX_SEARCH_TRUE_KIND[lxFold(title)];
        if (!label) continue;
        /* Troca SÓ o nó de texto do tipo — nunca textContent no
           botão (2026-12-09, 4ª rodada — busca travando): o botão é
           do React e tem filhos (ano, " · ", tipo, o "ver detalhes"
           dourado). Reescrever o textContent apagava os filhos e o
           React crachava ao reconciliar a linha na próxima tecla.
           O nó de texto do tipo é um filho direto do botão; trocar
           só o dado dele não tira nem põe nó nenhum, e o React
           deixa quieto até redesenhar a linha. */
        var nodes = lxTextNodesOf(detailBtn);
        for (var n = 0; n < nodes.length; n++) {
          var data = String(nodes[n].nodeValue || "");
          if (/\b(Filme|Série|Anime)\b/.test(data)) {
            var fixed = data.replace(/\b(Filme|Série|Anime)\b/, label);
            if (fixed !== data) { try { nodes[n].nodeValue = fixed; } catch (e) {} }
            break;
          }
        }
      }
    } catch (e) {}
  }
  window.__lxKind = { verify: lxVerifyKind, candidates: lxKindCandidates, decisions: lxKindDecisions,
    activeKinds: lxActiveInterests, filterKinds: lxFilterKinds,
    doubts: lxKindDoubts, setBulk: function (b) { LX_BULK_ACTIVE = !!b; }, isBulk: function () { return LX_BULK_ACTIVE; },
    label: function (k) { return LX_KIND_LABEL[k] || k; }, chooser: lxShowKindChooser, origAdd: function () { return lxOrigAddFromSearch; },
    remember: function (args, kinds) { var k = lxKindKey(args); if (k) lxKindRemember(k, kinds); } };

  /* ---- Detecção de coleções: sobrenome e ambiguidade (2026-12-09)
     Daniel: "filmografia Tarantino" não reconhecia Tarantino — só com o
     nome completo. E "Saga Alien" tem que perguntar: saga de filmes com
     alienígena, saga Alien do Ridley Scott, ou as duas — e criar a coleção
     com nome claro, tipo "Alien de Ridley Scott", para quem clicar entender
     de qual Alien se trata. Na dúvida, perguntar em vez de não entender.
     Como funciona: o envoltório de expandConcept resolve sobrenome (um nome
     só) pela busca de pessoas do TVMaze; se houver um candidato claro, a
     filmografia vem com o nome completo; se houver vários, a dúvida fica
     guardada para o balão da tela de importar perguntar. Para sagas/
     trilogias, quando o assunto também é uma obra sozinha (o filme Alien),
     a ambiguidade fica guardada para o mesmo balão, com o diretor da obra
     para desambiguar o nome da coleção. Diagnóstico: window.__lxConcepts. */
  function lxFold(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  function lxSurnameOf(name) {
    var parts = lxFold(name).split(" ").filter(Boolean);
    return parts.length ? parts[parts.length - 1] : "";
  }
  var LX_RANK_SIGNAL = false; /* a última ordenação achou fama de verdade? */
  function lxPersonRankCache() { var o = lxWebGet("personRank"); return isRecord(o) ? o : {}; }
  function lxPersonRankSave(fold, names) {
    try { var o = lxPersonRankCache(); o[fold] = { names: names.slice(), at: Date.now() }; lxWebSet("personRank", o); } catch (e) {}
  }
  function lxPersonRankApply(fold, cands) {
    /* Ordem guardada de uma ordenação que deu certo antes: aplica aos
       candidatos frescos, pelo nome — sem rede. */
    try {
      var rec = lxPersonRankCache()[fold];
      if (!rec || !Array.isArray(rec.names) || !rec.names.length) return null;
      var pos = {};
      rec.names.forEach(function (n, i) { pos[lxFold(n)] = i; });
      var ranked = cands.slice();
      ranked.sort(function (a, b) {
        var pa = (pos[lxFold(a.name)] === undefined ? 1e6 : pos[lxFold(a.name)]);
        var pb = (pos[lxFold(b.name)] === undefined ? 1e6 : pos[lxFold(b.name)]);
        return pa - pb;
      });
      var hit = ranked.some(function (c) { return pos[lxFold(c.name)] !== undefined; });
      return hit ? ranked : null;
    } catch (e) { return null; }
  }
  function lxRankByPopularity(cands, query) {
    /* Popularidade (2026-12-09, 3ª rodada): vários "Tarantino" e o
       mais famoso, Quentin Tarantino, não aparecia primeiro. O nº de
       sitelinks no Wikidata é o termômetro de fama que dá para medir
       no aparelho: ordena os candidatos por ele, sem inventar nada.
       Se a fonte falhar, vale a ordem do TVMaze, como antes.
       7ª rodada (2026-12-10) — por que o Quentin CONTINUAVA sem
       ficar em primeiro na build #49, mesmo com o corte corrigido
       na 6ª: o ranking dependia de UMA única chamada ao SPARQL, sem
       reserva e sem memória. Provado ao vivo (repro com a camada
       real e rede de verdade): o SPARQL devolve 403 "Please
       identify your user agent" quando o fetch não manda um
       User-Agent de navegador — e, no aparelho, a chamada pode
       estourar o tempo ou ser limitada; sem contagem, o retorno era
       a ordem alfabética do TVMaze e o corte deixava o Quentin
       (5º) de fora. E o registro guardado ("personAmbiguity") de
       uma importação antiga nunca era reordenado: o app guarda o
       trabalho de detecção e NÃO chama expandConcept de novo para
       linhas já detectadas (estado "ask"/"found"), então o balão
       mostrava para sempre os candidatos velhos, do tempo do bug.
       Agora a fama tem três camadas: (1) sitelinks do SPARQL, com
       uma tentativa de novo; (2) se falhar, a busca de entidades do
       Wikidata (wbsearchentities — a mesma API que o app já usa
       para pôsteres), que devolve os nomes por relevância e põe o
       Quentin em 2º para "Tarantino"; (3) a ordem guardada da
       última ordenação que deu certo, aplicada sem rede. Sem sinal
       nenhum de fama, não corta mais para 4 em ordem alfabética —
       devolve até 8, para o famoso (5º) ao menos aparecer. */
    LX_RANK_SIGNAL = false;
    if (!cands || cands.length < 2) return Promise.resolve(cands || []);
    var fold = lxFold(query || "");
    var cached = lxPersonRankApply(fold, cands);
    function sparqlRank() {
      var values = cands.map(function (c) { return "\"" + String(c.name).replace(/"/g, "") + "\"@en"; }).join(" ");
      var sparql = "SELECT ?person ?personLabel (COUNT(?sl) AS ?n) WHERE { VALUES ?lab { " + values + " } "
        + "?person rdfs:label ?lab; wdt:P31 wd:Q5. OPTIONAL { ?sl schema:about ?person. } "
        + "SERVICE wikibase:label { bd:serviceParam wikibase:language \"en\". } } GROUP BY ?person ?personLabel ORDER BY DESC(?n)";
      var fn = (typeof fetchJsonRetry === "function") ? fetchJsonRetry : fetchJson;
      return fn("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 9000, 2)
        .then(function (res) {
          var counts = {};
          var bindings = isRecord(res) && isRecord(res["results"]) && Array.isArray(res["results"]["bindings"]) ? res["results"]["bindings"] : [];
          bindings.forEach(function (b) {
            var nm = isRecord(b["personLabel"]) ? b["personLabel"]["value"] : null;
            var n = isRecord(b["n"]) ? Number(b["n"]["value"]) || 0 : 0;
            if (nm) counts[lxFold(nm)] = n;
          });
          if (!Object.keys(counts).length) return null;
          var ranked = cands.slice();
          ranked.sort(function (a, b) { return (counts[lxFold(b.name)] || 0) - (counts[lxFold(a.name)] || 0); });
          var top = counts[lxFold(ranked[0].name)] || 0;
          if (top <= 0) return null;
          return ranked;
        }).catch(function () { return null; });
    }
    function wbRank() {
      /* Busca de entidades: um sobrenome, uma chamada — os
         resultados vêm por relevância. O candidato cujo nome exato
         aparece mais cedo vence; quem não aparece fica por último,
         na ordem do TVMaze. */
      var fn = (typeof fetchJsonRetry === "function") ? fetchJsonRetry : fetchJson;
      return fn("https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&origin=*&type=item&limit=10&language=en&search=" + encodeURIComponent(query || ""), 9000, 2)
        .then(function (res) {
          var list = isRecord(res) && Array.isArray(res["search"]) ? res["search"] : [];
          if (!list.length) return null;
          var pos = {};
          list.forEach(function (s, i) {
            var lab = isRecord(s) ? String(s["label"] || "") : "";
            if (lab && pos[lxFold(lab)] === undefined) pos[lxFold(lab)] = i;
          });
          var hit = cands.some(function (c) { return pos[lxFold(c.name)] !== undefined; });
          if (!hit) return null;
          var ranked = cands.slice();
          ranked.sort(function (a, b) {
            var pa = (pos[lxFold(a.name)] === undefined ? 1e6 : pos[lxFold(a.name)]);
            var pb = (pos[lxFold(b.name)] === undefined ? 1e6 : pos[lxFold(b.name)]);
            return pa - pb;
          });
          return ranked;
        }).catch(function () { return null; });
    }
    return sparqlRank().then(function (ranked) {
      if (ranked) { LX_RANK_SIGNAL = true; lxPersonRankSave(fold, ranked.map(function (c) { return c.name; })); return ranked; }
      return wbRank();
    }).then(function (ranked) {
      if (ranked) { LX_RANK_SIGNAL = true; lxPersonRankSave(fold, ranked.map(function (c) { return c.name; })); return ranked; }
      if (cached) { LX_RANK_SIGNAL = true; return cached; }
      return cands;
    });
  }
  function lxResolvePersonSurname(query) {
    return fetchJson("https://api.tvmaze.com/search/people?q=" + encodeURIComponent(query))
      .then(function (data) {
        if (!Array.isArray(data)) return [];
        var q = lxFold(query);
        var out = [];
        data.forEach(function (e) {
          if (!isRecord(e) || !isRecord(e["person"])) return;
          var name = String(e["person"]["name"] || "");
          if (!name) return;
          var sur = lxSurnameOf(name);
          if (sur === q || lxFold(name) === q) {
            if (!out.some(function (o) { return o.name === name; })) out.push({ name: name, id: e["person"]["id"] || null });
          }
        });
        /* Popularidade (2026-12-10, 6ª rodada — o corte era antes
           do ranking: o TVMaze devolve os Tarantinos em ordem
           alfabética e o Quentin é o 5º, então o slice(0, 4) o
           deixava de fora e ele nunca podia ficar em primeiro, por
           mais famoso que fosse. Agora os 10 primeiros vão para o
           ranking por sitelinks e só depois ficam os 4 primeiros.
           7ª rodada: com fama de verdade, ficam os 4 primeiros;
           sem nenhum sinal de fama, ficam até 8 — cortar para 4
           em ordem alfabética era o que sumia com o Quentin. */
        return lxRankByPopularity(out.slice(0, 10), query).then(function (ranked) { return (ranked || []).slice(0, LX_RANK_SIGNAL ? 4 : 8); });
      }).catch(function () { return []; });
  }
  function lxAmbiguityStore(key) { var o = lxWebGet(key); return isRecord(o) ? o : {}; }
  function lxAmbiguityPut(key, sub, rec) { try { var o = lxAmbiguityStore(key); o[sub] = rec; lxWebSet(key, o); } catch (e) {} }
  function lxAmbiguityGet(key, sub) { return lxAmbiguityStore(key)[sub] || null; }
  function lxSagaDisambiguatedName(subject, director) {
    var s = String(subject || "").trim();
    if (director) return s + " de " + director;
    return s;
  }
  var lxOrigExpandConcept = null;
  try {
    lxOrigExpandConcept = ACTIONS.expandConcept;
    if (typeof lxOrigExpandConcept === "function" && !ACTIONS.expandConcept.__lxConcept) {
      var lxWrappedExpandConcept = function (args) {
        var concept = args && args.concept;
        var subject = args && typeof args.subject === "string" ? args.subject.trim() : "";
        var singleWord = subject && subject.split(/\s+/).length === 1;
        if (concept === "filmography" && singleWord) {
          return lxResolvePersonSurname(subject).then(function (cands) {
            if (cands.length === 1) {
              return personWorks(cands[0].name, "any", args.lang, null, "", null, []).then(function (works) {
                return { suggestions: works.slice(0, 12).map(function (w) {
                  return { sourceKey: w.imdbId ? "imdb:" + w.imdbId : (w.tvmazeId ? "maze:" + w.tvmazeId : "local:" + normTitle(w.title)),
                    kind: w.kind, title: w.title, titleLocal: w.titleLocal, year: w.year, posterUrl: w.posterUrl,
                    imdbId: w.imdbId, tvmazeId: w.tvmazeId, via: cands[0].name };
                }), note: null };
              }).catch(function () { return lxOrigExpandConcept(args); });
            }
            if (cands.length > 1) {
              lxAmbiguityPut("personAmbiguity", normTitle(subject), { concept: "filmography", subject: subject,
                candidates: cands.map(function (c) { return c.name; }), at: Date.now() });
              /* As sugestões vêm do mais popular (cands[0], já
                 ordenado por fama) — o balão continua perguntando,
                 mas a lista não fica vazia nem com o Tarantino
                 errado. */
              return personWorks(cands[0].name, "any", args.lang, null, "", null, []).then(function (works) {
                return { suggestions: works.slice(0, 12).map(function (w) {
                  return { sourceKey: w.imdbId ? "imdb:" + w.imdbId : (w.tvmazeId ? "maze:" + w.tvmazeId : "local:" + normTitle(w.title)),
                    kind: w.kind, title: w.title, titleLocal: w.titleLocal, year: w.year, posterUrl: w.posterUrl,
                    imdbId: w.imdbId, tvmazeId: w.tvmazeId, via: cands[0].name };
                }), note: null };
              }).catch(function () { return lxOrigExpandConcept(args); });
            }
            return lxOrigExpandConcept(args);
          }).catch(function () { return lxOrigExpandConcept(args); });
        }
        return Promise.resolve().then(function () { return lxOrigExpandConcept(args); }).then(function (res) {
          if ((concept === "saga" || concept === "trilogy") && subject && res && Array.isArray(res.suggestions) && res.suggestions.length > 1) {
            omdbByTitle(subject).then(function (d) {
              if (d && d.title && normTitle(d.title) === normTitle(subject)) {
                lxAmbiguityPut("sagaAmbiguity", normTitle(subject), { concept: concept, subject: subject,
                  workTitle: d.title, workYear: d.year || null, workDirector: d.director || null,
                  count: res.suggestions.length, at: Date.now() });
              }
            }).catch(function () {});
          }
          return res;
        });
      };
      lxWrappedExpandConcept.__lxConcept = true;
      ACTIONS.expandConcept = lxWrappedExpandConcept;
    }
  } catch (e) { /* sem o envoltório, a detecção segue como a original */ }
  function lxAddFilmography(name, worksOpt) {
    var prevBulk = LX_BULK_ACTIVE;
    LX_BULK_ACTIVE = true;
    function worksFor(nm) { return personWorks(nm, "any", "pt", null, "", null, []).catch(function () { return []; }); }
    /* A telinha de seleção (6ª rodada) já buscou as obras e o Daniel
       escolheu quais quer: usa a lista dele, sem buscar de novo. Uma
       lista vazia vinda de lá significa "não há obras" — não tenta
       outros candidatos nem inventa nada. Sem lista, busca como antes. */
    var worksP = Array.isArray(worksOpt) ? Promise.resolve(worksOpt) : worksFor(name).then(function (works) {
      if (works && works.length) return works;
      /* O nome pode ser só o sobrenome, ou a primeira pessoa achada
         não tem obras: tenta os outros candidatos com o mesmo
         sobrenome, em ordem de fama, até um dar obras. */
      return lxResolvePersonSurname(name).then(function (cands) {
        var chain = Promise.resolve([]);
        (cands || []).forEach(function (c) {
          chain = chain.then(function (got) {
            if (got && got.length) return got;
            return worksFor(c.name);
          });
        });
        return chain;
      });
    });
    return worksP.then(function (works) {
      var chain = Promise.resolve(0);
      works.slice(0, 12).forEach(function (w) {
        chain = chain.then(function (n) {
          /* As obras do TVMaze vêm como "series" mesmo quando são
             filmes (Pulp Fiction é um "show" lá) — e em modo massa o
             envoltório de tipo rejeita a adição quando o tipo pedido
             difere do verificado, virando dúvida. Era o bug da 3ª
             rodada: "só carrega e não adiciona nada". Aqui o tipo é
             verificado antes, e a adição já pede o tipo certo. */
          return lxVerifyKind({ kind: w.kind, imdbId: w.imdbId, tvmazeId: w.tvmazeId, displayTitle: null }).then(function (v) {
            var k = v === "anime-movie" ? "film" : (v || w.kind);
            return ACTIONS.addFromSearch({ kind: k, imdbId: w.imdbId, tvmazeId: w.tvmazeId, displayTitle: null })
              .then(function () { return n + 1; }).catch(function () { return n; });
          }).catch(function () { return n; });
        });
      });
      return chain;
    }).then(function (n) { LX_BULK_ACTIVE = prevBulk; return n; },
      function (e) { LX_BULK_ACTIVE = prevBulk; throw e; });
  }
  window.__lxConcepts = { fold: lxFold, surname: lxSurnameOf, resolveSurname: lxResolvePersonSurname, rankByPopularity: lxRankByPopularity,
    rankSignal: function () { return LX_RANK_SIGNAL; }, rankCacheApply: lxPersonRankApply,
    ambiguity: lxAmbiguityGet, disambiguatedName: lxSagaDisambiguatedName, addFilmography: lxAddFilmography };

  /* ---- Tela de importar: não detectados, dúvidas de tipo e coleção (2026-12-09)
     Daniel: ao importar sagas/filmografias, o que não for detectado tem que
     aparecer num botãozinho "não detectados" na mesma tela, com a caixinha
     de "achei" DENTRO do mesmo balão, mais "achei todos", "apagar todos" e
     apagar por item. O botão só aparece quando há pendências; balão vazio,
     botão some. Os títulos em dúvida sobre o tipo não entram na categoria
     errada: ficam por último no balão para ele marcar Filme/Série/Anime.
     E quando um grupo (saga/filmografia) entra no catálogo, um balão
     pergunta em qual coleção deixar — saga desambiguada ("Alien de Ridley
     Scott"), tema, ou as duas. Diagnóstico: window.__lxImport {scan, merge}. */
  function lxEl(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }
  function lxNdState() { var o = lxWebGet("notDetected"); return isRecord(o) && Array.isArray(o.items) ? o : { items: [], dismissed: [] }; }
  function lxNdSave(s) { try { lxWebSet("notDetected", s); } catch (e) {} }
  function lxNdMerge(stored, currentRaws) {
    var st = stored && Array.isArray(stored.items) ? stored.items : [];
    var dismissed = stored && Array.isArray(stored.dismissed) ? stored.dismissed : [];
    var cur = {};
    (currentRaws || []).forEach(function (r) { cur[r] = true; });
    var items = [];
    st.forEach(function (it) {
      if (!it || !it.raw) return;
      if (cur[it.raw]) { if (items.indexOf(it) < 0) items.push(it); }
      else if (it.found) { items.push(it); }
    });
    (currentRaws || []).forEach(function (r) {
      if (dismissed.indexOf(r) >= 0) return;
      if (!items.some(function (it) { return it.raw === r; })) items.push({ raw: r, found: false });
    });
    return { items: items, dismissed: dismissed };
  }
  function lxNdPending(st) { return st.items.filter(function (it) { return !it.found; }).length; }
  function lxImportRows() {
    var out = [];
    try {
      var lis = document.querySelectorAll ? document.querySelectorAll("li") : [];
      for (var i = 0; i < lis.length; i++) {
        var li = lis[i];
        var txt = String(li.textContent || "");
        if (txt.indexOf("Não encontrado") < 0) continue;
        var raw = null;
        var boxes = li.querySelectorAll ? li.querySelectorAll("input[type=\"checkbox\"]") : [];
        for (var j = 0; j < boxes.length; j++) {
          var al = boxes[j].getAttribute ? boxes[j].getAttribute("aria-label") || "" : "";
          if (al.indexOf("Incluir ") === 0) { raw = al.slice(8); break; }
        }
        if (!raw) {
          var m = txt.split("Não encontrado")[0].trim();
          raw = m || null;
        }
        if (raw) out.push({ raw: raw, li: li });
      }
    } catch (e) {}
    return out;
  }
  function lxVisibleLineTitles() {
    var titles = [];
    try {
      var lis = document.querySelectorAll ? document.querySelectorAll("li") : [];
      for (var i = 0; i < lis.length; i++) {
        var li = lis[i];
        var boxes = li.querySelectorAll ? li.querySelectorAll("input[type=\"checkbox\"]") : [];
        for (var j = 0; j < boxes.length; j++) {
          var al = boxes[j].getAttribute ? boxes[j].getAttribute("aria-label") || "" : "";
          if (al.indexOf("Incluir ") === 0) titles.push(al.slice(8));
        }
      }
    } catch (e) {}
    return titles;
  }
  function lxNormTitleLoose(t) {
    return normTitle(String(t || "").replace(/\s*\(\d{4}\)\s*$/, "").trim());
  }
  /* ---- Importar: negar cada item pendente (9ª rodada, 2026-12-10)
     Daniel: na tela de importar, o que o app achou e está pendente
     para adicionar não tinha × nem nada para negar — só "Adicionar".
     Provado no bundle da original: cada linha "found" tem o checkbox
     "Incluir ..." e o botão dourado "Adicionar ${title} agora", e
     nada para dispensar (em "ask", só "Responder"; em "notfound",
     nada — estes já vão para o balão "Não detectados", que tem ×).
     A camada põe um × no fim de cada linha pendente: o toque
     desmarca o "Incluir" no estado do app (o clique no checkbox é o
     que o onChange do React lê — sem ele, o "Adicionar todos os
     marcados" levaria o item mesmo escondido), esconde a linha e
     guarda a dispensa no store da camada. Na varredura seguinte e
     no redesenho do React (o trabalho guardado volta com include
     marcado), a linha volta desmarcada e escondida — como o
     "Não detectados" depois da 8ª rodada. Só volta ao clicar
     "Detectar títulos" de novo. Diagnóstico: window.__lxImport
     {dismissed, dismissRender}. */
  function lxDismissedImport() { var o = lxWebGet("dismissedImport"); return Array.isArray(o) ? o : []; }
  function lxDismissImportSave(list) { try { lxWebSet("dismissedImport", list); } catch (e) {} }
  function lxImportFoundRows() {
    var out = [];
    try {
      var lis = document.querySelectorAll ? document.querySelectorAll("li") : [];
      for (var i = 0; i < lis.length; i++) {
        var li = lis[i];
        var boxes = li.querySelectorAll ? li.querySelectorAll('input[type="checkbox"]') : [];
        var cb = null;
        for (var j = 0; j < boxes.length; j++) {
          var al = boxes[j].getAttribute ? boxes[j].getAttribute("aria-label") || "" : "";
          if (al.indexOf("Incluir ") === 0) { cb = boxes[j]; break; }
        }
        if (!cb || cb.disabled) continue;
        var hasAdd = false;
        try {
          var btns = li.querySelectorAll ? li.querySelectorAll("button") : [];
          for (var k = 0; k < btns.length; k++) {
            var bl = btns[k].getAttribute ? btns[k].getAttribute("aria-label") || "" : "";
            if (bl.indexOf("Adicionar ") === 0 && bl.slice(-6) === " agora") { hasAdd = true; break; }
          }
        } catch (e) {}
        if (!hasAdd) continue;
        out.push({ li: li, cb: cb, key: (cb.getAttribute("aria-label") || "").slice(8) });
      }
    } catch (e) {}
    return out;
  }
  /* ---- Importar: "Não encontrado" marcável + Remover (10ª rodada, 2026-12-10)
     Daniel: na tela de importar, o título não encontrado fica embaixo
     com uma caixinha de marcar que NÃO dá para marcar. Causa, provada
     no bundle da original (App.tsx, linhas da lista de importação em
     massa): o checkbox da linha é `checked={line.include &&
     line.state === "found"}` e `disabled={line.state !== "found"}` —
     ou seja, para "notfound" ele nasce desabilitado POR DESENHO, e
     mesmo o onChange não marcaria nada (o checked é controlado pelo
     estado "found"). Não há botão de remover para essas linhas (só o
     × do balão "Não detectados", que não esconde a linha da lista).
     A camada NÃO toca no checkbox do React (ele alimenta o "Adicionar
     todos os marcados", que só leva "found"): ela esconde o checkbox
     desabilitado da linha "notfound" e põe no lugar um checkbox
     próprio, marcável, guardado no store da camada; ao marcar,
     aparece embaixo da linha um botão "Remover". Remover esconde a
     linha, guarda a remoção (não volta no redesenho nem na varredura
     seguinte) e tira o título também do balão "Não detectados".
     Só volta ao clicar "Detectar títulos" de novo — o mesmo
     combinado dos outros dispensados. Diagnóstico: window.__lxImport
     {notfoundMarked, notfoundRemoved}. */
  function lxNotFoundMarked() { var o = lxWebGet("notfoundMarked"); return Array.isArray(o) ? o : []; }
  function lxNotFoundMarkedSave(list) { try { lxWebSet("notfoundMarked", list); } catch (e) {} }
  function lxNotFoundRemoved() { var o = lxWebGet("notfoundRemoved"); return Array.isArray(o) ? o : []; }
  function lxNotFoundRemovedSave(list) { try { lxWebSet("notfoundRemoved", list); } catch (e) {} }
  function lxNotFoundRender() {
    var rows = lxImportRows();
    var marked = lxNotFoundMarked();
    var removed = lxNotFoundRemoved();
    rows.forEach(function (r) {
      if (!r.raw || !r.li) return;
      var li = r.li;
      var parent = li.parentElement;
      var removeRow = null;
      try { removeRow = parent ? parent.querySelector('.lx-nf-remove-row[data-lx-raw="' + r.raw + '"]') : null; } catch (e) { removeRow = null; }
      if (removed.indexOf(r.raw) >= 0) {
        try { li.style.display = "none"; } catch (e) {}
        try { if (removeRow && removeRow.parentElement) removeRow.parentElement.removeChild(removeRow); } catch (e) {}
        return;
      }
      try { if (li.style && li.style.display === "none") li.style.display = ""; } catch (e) {}
      var reactCb = null;
      try {
        var boxes = li.querySelectorAll ? li.querySelectorAll('input[type="checkbox"]') : [];
        for (var j = 0; j < boxes.length; j++) {
          var al = boxes[j].getAttribute ? boxes[j].getAttribute("aria-label") || "" : "";
          if (al.indexOf("Incluir ") === 0) { reactCb = boxes[j]; break; }
        }
      } catch (e) {}
      if (reactCb) { try { reactCb.style.display = "none"; } catch (e) {} }
      var isMarked = marked.indexOf(r.raw) >= 0;
      var cb = null;
      try { cb = li.querySelector ? li.querySelector(".lx-nf-check") : null; } catch (e) {}
      if (!cb) {
        cb = document.createElement("input");
        cb.type = "checkbox";
        cb.className = "lx-nf-check";
        cb.setAttribute("aria-label", "Marcar " + r.raw + " para remover");
        cb.addEventListener("change", function () {
          var list = lxNotFoundMarked();
          var at = list.indexOf(r.raw);
          if (cb.checked && at < 0) list.push(r.raw);
          if (!cb.checked && at >= 0) list.splice(at, 1);
          lxNotFoundMarkedSave(list);
          LX_ND_SIG = null;
          try { lxImportScan(); } catch (e) {}
        });
        try { li.insertBefore(cb, li.firstChild); } catch (e) { try { li.appendChild(cb); } catch (e2) {} }
      }
      try { cb.checked = isMarked; } catch (e) {}
      if (isMarked) {
        if (!removeRow && parent) {
          removeRow = lxEl("div", "lx-nf-remove-row");
          try { removeRow.setAttribute("data-lx-raw", r.raw); } catch (e) {}
          var rm = lxEl("button", "lx-ghost-btn lx-nf-remove-btn", "Remover");
          rm.type = "button";
          rm.setAttribute("aria-label", "Remover " + r.raw + " da importação");
          rm.addEventListener("click", function () {
            var rem = lxNotFoundRemoved();
            if (rem.indexOf(r.raw) < 0) rem.push(r.raw);
            lxNotFoundRemovedSave(rem);
            var mk = lxNotFoundMarked();
            var mi = mk.indexOf(r.raw);
            if (mi >= 0) { mk.splice(mi, 1); lxNotFoundMarkedSave(mk); }
            /* Tira também do balão "Não detectados": a linha
               continua "Não encontrado" na lista e o merge a traria
               de volta ao balão (6ª rodada). */
            var s2 = lxNdState();
            if ((s2.dismissed || []).indexOf(r.raw) < 0) s2.dismissed = (s2.dismissed || []).concat([r.raw]);
            lxNdSave(s2);
            try { li.style.display = "none"; } catch (e) {}
            LX_ND_SIG = null;
            try { lxImportScan(); } catch (e) {}
          });
          removeRow.appendChild(rm);
          try { parent.insertBefore(removeRow, li.nextSibling); } catch (e) { try { parent.appendChild(removeRow); } catch (e2) {} }
        }
      } else if (removeRow) {
        try { if (removeRow.parentElement) removeRow.parentElement.removeChild(removeRow); } catch (e) {}
      }
    });
  }
  /* ---- Seletor de pôster/fundo: TMDB discreto (10ª rodada, 2026-12-10)
     Daniel: o balão para colar a API do TMDB no seletor ("Escolher
     imagem") é grande demais e incomoda quem não vai colar a chave.
     Causa, provada no bundle da original (App.tsx:5226-5236): o
     seletor renderiza o TmdbLinkPanel INTEIRO (campo + botão
     "Sincronizar com o TMDB" em largura total) sempre que não há
     sync — só o tutorial de 6 passos é recolhível. O mesmo
     componente é usado em Ajustes (App.tsx:8270), sem condição de
     esconder — por isso a correção NÃO mexe no componente: a camada
     só esconde o painel DENTRO do seletor (o portal com
     aria-label "Escolher imagem") e põe no lugar um botãozinho
     discreto "Conectar TMDB" no cantinho. Quem quiser, toca e o
     painel completo abre ali mesmo; quem não quiser, nem percebe.
     Depois de sincronizado, o React desmonta o painel sozinho
     (a condição lê settings.tmdbKeySet && tmdbSyncedAt) e a varredura
     tira o botãozinho junto — o seletor continua aberto com as
     novas opções do TMDB. Ajustes fica do jeito que está: o painel
     de lá não está dentro do portal do seletor e não é tocado.
     12ª rodada (2026-12-10) — o FLICK continuava: o painel nascia
     visível e só sumia quando a varredura (debounce 400 ms +
     throttle 500 ms) criava o cartão. A Opção A da análise (não
     renderizar o painel no seletor, com o cartão dourado nativo no
     lugar) exigiria editar o App.tsx / o bundle original — fora do
     alcance da camada Dev, que não toca no app. Aplicado o
     paliativo C+B, declarado: (C) CSS estático em lxImportCss, que
     já nasce escondendo a raiz do painel só dentro do seletor
     (:has() + :not(.lx-tmdb-open)); (B) observador dedicado e
     síncrono que cria o cartão assim que o seletor monta, mais a
     reconciliação idempotente se o React remontar o painel.
     Diagnóstico: window.__lxTmdb {scan}. */
  function lxTmdbPickerRoot() {
    try {
      if (!document.querySelectorAll) return null;
      var dialogs = document.querySelectorAll('div[role="dialog"]');
      for (var i = 0; i < dialogs.length; i++) {
        var al = dialogs[i].getAttribute ? dialogs[i].getAttribute("aria-label") || "" : "";
        if (al === "Escolher imagem" || al === "Choose image") return dialogs[i];
      }
    } catch (e) {}
    return null;
  }
  function lxTmdbPanelRoot(picker) {
    try {
      if (!picker || !picker.querySelectorAll) return null;
      var inputs = picker.querySelectorAll('input[type="password"]');
      for (var i = 0; i < inputs.length; i++) {
        var el = inputs[i], guard = 0;
        while (el && guard < 6) {
          guard++;
          var txt = String(el.textContent || "");
          if (txt.indexOf("Sincronizar com o TMDB") >= 0 || txt.indexOf("Sync with TMDB") >= 0) return el;
          el = el.parentElement;
        }
      }
    } catch (e) {}
    return null;
  }
  function lxTmdbPickerScan() {
    try {
      lxImportCss();
      var picker = lxTmdbPickerRoot();
      var pill = null;
      try { pill = document.querySelector ? document.querySelector(".lx-tmdb-pill") : null; } catch (e) {}
      if (!picker) { try { if (pill && pill.parentElement) pill.parentElement.removeChild(pill); } catch (e) {} return; }
      var panel = lxTmdbPanelRoot(picker);
      if (!panel) { try { if (pill && pill.parentElement) pill.parentElement.removeChild(pill); } catch (e) {} return; }
      var en = false;
      try { en = (picker.getAttribute && picker.getAttribute("aria-label") || "") === "Choose image"; } catch (e) {}
      if (!pill) {
        /* Dev Mode, 2026-12-10 — botão TMDB mais visível: Daniel
           achou o botãozinho da 10ª rodada muito colado e
           escondidinho — muita gente nem saberia que ele existe.
           Agora é um cartão dourado em destaque (borda dourada,
           título em negrito, setinha) com uma anotaçãozinha embaixo
           explicando o benefício ("Conecte-se para ter mais
           pôsteres e fundos"), sem poluir: continua sendo só um
           botão, no mesmo lugar, e o painel completo abre ao
           tocar. Ajustes continua intacto. */
        pill = lxEl("button", "lx-tmdb-pill", "");
        pill.type = "button";
        pill.setAttribute("aria-label", en ? "Connect TMDB" : "Conectar TMDB");
        pill.setAttribute("aria-expanded", "false");
        var row = lxEl("span", "lx-tmdb-row", "");
        var dot = lxEl("span", "lx-tmdb-dot", "");
        row.appendChild(dot);
        row.appendChild(lxEl("span", null, en ? "Connect TMDB" : "Conectar TMDB"));
        row.appendChild(lxEl("span", "lx-tmdb-chev", "›"));
        pill.appendChild(row);
        pill.appendChild(lxEl("span", "lx-tmdb-note", en ? "Connect to get more posters and backdrops" : "Conecte-se para ter mais pôsteres e fundos"));
        pill.addEventListener("click", function () {
          try {
            var p2 = lxTmdbPanelRoot(lxTmdbPickerRoot());
            if (!p2) return;
            /* 12ª rodada: o estado aberto vive no aria-expanded do
               cartão — e abre/fecha por DOIS mecanismos juntos: a
               classe lx-tmdb-open suspende o esconderijo do CSS
               estático (sem ela o !important venceria o inline), e
               o display inline é o fallback para WebView sem :has()
               (onde a regra estática cai e só o inline esconde). */
            var open = pill.getAttribute("aria-expanded") !== "true";
            try {
              if (p2.classList) { if (open) p2.classList.add("lx-tmdb-open"); else p2.classList.remove("lx-tmdb-open"); }
            } catch (e) { /* sem a classe, vale o display inline */ }
            p2.style.display = open ? "" : "none";
            pill.setAttribute("aria-expanded", open ? "true" : "false");
          } catch (e) {}
        });
        try {
          var wrap = panel.parentElement;
          if (wrap && wrap.parentElement) wrap.parentElement.insertBefore(pill, wrap);
          else if (panel.parentElement) panel.parentElement.insertBefore(pill, panel);
        } catch (e) {}
        try { panel.style.display = "none"; } catch (e) {}
      } else if (pill && panel) {
        /* 12ª rodada: o cartão já existe mas o React remontou o
           painel (elemento novo, sem classe e sem display inline):
           o CSS estático já o esconde, mas reconcilia o estado para
           o cartão e o painel concordarem — se o cartão dizia
           aberto, o painel novo abre junto. Idempotente: sem
           remontagem, não mexe em nada. */
        try {
          var wantOpen = pill.getAttribute && pill.getAttribute("aria-expanded") === "true";
          try {
            if (panel.classList) { if (wantOpen) panel.classList.add("lx-tmdb-open"); else panel.classList.remove("lx-tmdb-open"); }
          } catch (e) { /* sem a classe, vale o display inline */ }
          try { panel.style.display = wantOpen ? "" : "none"; } catch (e) {}
        } catch (e) { /* sem reconciliar, o CSS estático esconde */ }
      }
    } catch (e) { /* o seletor segue com o painel como antes */ }
  }
  window.__lxTmdb = { scan: lxTmdbPickerScan, picker: lxTmdbPickerRoot, panel: lxTmdbPanelRoot };
  /* 12ª rodada (flick do TMDB, paliativo C+B): observador DEDICADO
     ao seletor — síncrono, sem o debounce de 400 ms nem o throttle
     de 500 ms da varredura de importação. O painel nasce escondido
     pelo CSS estático; o observador só precisa criar o cartão
     dourado assim que o seletor monta. A varredura de importação
     (lxImportScan) e o intervalo de 1 s continuam como retaguarda.
     Idempotente: com o cartão já criado, a varredura só reconcilia
     o estado e não mexe no DOM. */
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxTmdbObs = new MutationObserver(function () { try { lxTmdbPickerScan(); } catch (e) { /* sem o cartão, o painel segue escondido pelo CSS */ } });
      lxTmdbObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, valem a varredura e o intervalo */ }
  function lxImportDismissRender() {
    var rows = lxImportFoundRows();
    if (!rows.length) return;
    var dismissed = lxDismissedImport();
    rows.forEach(function (r) {
      if (!r.key) return;
      if (dismissed.indexOf(r.key) >= 0) {
        try { if (r.cb.checked) r.cb.click(); } catch (e) {}
        try { r.li.style.display = "none"; } catch (e) {}
        return;
      }
      if (r.li.querySelector && r.li.querySelector(".lx-dismiss-import")) return;
      if (r.li.style && r.li.style.display === "none") return;
      var x = lxEl("button", "lx-x lx-dismiss-import", "×");
      x.type = "button";
      x.setAttribute("aria-label", "Não adicionar " + r.key);
      x.addEventListener("click", function () {
        try { if (r.cb.checked) r.cb.click(); } catch (e) {}
        try { r.li.style.display = "none"; } catch (e) {}
        var list = lxDismissedImport();
        if (list.indexOf(r.key) < 0) list.push(r.key);
        lxDismissImportSave(list);
        try { lxLpToast("Não vai ser adicionado.", { sheet: "add" }); } catch (e) {}
      });
      try { r.li.appendChild(x); } catch (e) {}
    });
  }
  var LX_ND_SIG = null, LX_KD_SIG = null, LX_AMB_SIG = null, LX_AMB_RERANKED = {};
  var LX_ND_ITEMS_SIG = null, LX_ND_OPEN = false;
  function lxImportCss() {
    try {
      if (document.getElementById && document.getElementById("lx-import-css")) return;
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.id = "lx-import-css";
      st.textContent = ".lx-balloon{border:1px solid var(--border);background:var(--surface);border-radius:16px;padding:12px;margin-top:8px}"
        + ".lx-balloon h4{margin:0 0 8px;font-size:14px;font-weight:600;color:var(--text)}"
        + ".lx-balloon-row{display:flex;align-items:center;gap:8px;padding:7px 2px;border-top:1px solid var(--border)}"
        + ".lx-balloon-row:first-of-type{border-top:none}"
        + ".lx-balloon-row input[type=checkbox]{width:18px;height:18px;accent-color:#D4A94E;flex-shrink:0}"
        + ".lx-balloon-row span{flex:1;font-size:14px;color:var(--text)}"
        + ".lx-balloon-row .lx-x{flex-shrink:0;border-radius:999px;background:var(--surface2);color:var(--dim);width:26px;height:26px;font-size:14px;line-height:1}"
        + ".lx-balloon-actions{display:flex;gap:8px;margin-top:10px}"
        + ".lx-balloon-actions button{flex:1;border-radius:999px;padding:9px 6px;font-size:13px;font-weight:600}"
        + ".lx-gold-btn{border-radius:999px;background:#D4A94E;color:#171205;padding:9px 14px;font-size:13px;font-weight:700}"
        + ".lx-ghost-btn{border-radius:999px;background:var(--surface2);color:var(--text);padding:9px 14px;font-size:13px}"
        + ".lx-kind-btns{display:flex;gap:6px;flex-shrink:0}"
        + ".lx-kind-btns button{border-radius:999px;background:var(--surface2);color:var(--text);padding:6px 10px;font-size:12px;font-weight:600}"
        + ".lx-kind-btns button[disabled]{background:#D4A94E;color:#171205;opacity:.85}"
        + ".lx-dismiss-import{flex-shrink:0;border-radius:999px;background:var(--surface2);color:var(--dim);width:30px;height:30px;font-size:15px;line-height:1}"
        + ".lx-nf-check{width:20px;height:20px;accent-color:#D4A94E;flex-shrink:0}"
        + ".lx-nf-remove-row{padding:2px 0 8px 44px}"
        + ".lx-nf-remove-btn{border-radius:999px;background:var(--surface2);color:var(--text);padding:6px 14px;font-size:12px;font-weight:600}"
        + ".lx-tmdb-pill{display:block;width:100%;text-align:left;border-radius:16px;border:1px solid rgba(212,169,78,.55);background:var(--surface2);color:var(--text);padding:11px 13px;margin:6px 0 2px;box-shadow:0 0 0 1px rgba(212,169,78,.12)}"
        + ".lx-tmdb-row{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700}"
        + ".lx-tmdb-dot{width:9px;height:9px;border-radius:999px;background:#D4A94E;flex-shrink:0;box-shadow:0 0 6px rgba(212,169,78,.8)}"
        + ".lx-tmdb-chev{margin-left:auto;color:#D4A94E;font-size:17px;line-height:1;font-weight:700}"
        + ".lx-tmdb-note{display:block;margin-top:3px;font-size:11px;line-height:1.35;color:var(--dim);font-weight:400}"
        /* 12ª rodada (flick do TMDB, paliativo C+B): o painel nasce
           ESCONDIDO por CSS estático, desde o primeiro quadro — sem
           esperar a varredura (debounce 400 ms + throttle 500 ms),
           que era o flick: o painel grande aparecia e só depois o
           cartão dourado o cobria. A regra mira a raiz do painel
           pelo campo de chave que só ele tem (o input de senha é
           filho direto de uma div, que é filha direta da raiz do
           painel — App.tsx: TmdbLinkPanel, div.mt-3 > input) e SÓ
           dentro do seletor "Escolher imagem" (role=dialog com esse
           aria-label, pt/en): o painel de Ajustes não está dentro
           desse diálogo e não é tocado. :has() existe no WebView
           moderno (Chrome 105+); sem ele a regra cai e vale o
           fallback de sempre (o observador dedicado + a varredura
           põem style.display=none no painel). A classe
           lx-tmdb-open (posta pelo cartão ao abrir) suspende o
           esconderijo — sem ela, nem o display inline abriria o
           painel, porque o !important do CSS venceria. */
        + "div[role=\"dialog\"][aria-label=\"Escolher imagem\"] div:has(>div>input[aria-label=\"Sua chave de API do TMDB\"]):not(.lx-tmdb-open){display:none!important}"
        + "div[role=\"dialog\"][aria-label=\"Escolher imagem\"] div:has(>div>input[aria-label=\"Your TMDB API key\"]):not(.lx-tmdb-open){display:none!important}"
        + "div[role=\"dialog\"][aria-label=\"Choose image\"] div:has(>div>input[aria-label=\"Sua chave de API do TMDB\"]):not(.lx-tmdb-open){display:none!important}"
        + "div[role=\"dialog\"][aria-label=\"Choose image\"] div:has(>div>input[aria-label=\"Your TMDB API key\"]):not(.lx-tmdb-open){display:none!important}";
      document.head.appendChild(st);
    } catch (e) {}
  }
  function lxFindAfterListAnchor() {
    try {
      var rows = lxImportRows();
      if (rows.length && rows[0].li && rows[0].li.parentElement) return rows[0].li.parentElement;
      var ta = document.querySelector ? document.querySelector("textarea[aria-label=\"Lista de títulos, um por linha\"]") : null;
      if (ta && ta.parentElement) return ta.parentElement;
    } catch (e) {}
    return null;
  }
  function lxNdRender(anchor) {
    var st = lxNdState();
    var pending = lxNdPending(st);
    var sig = st.items.map(function (it) { return it.raw + ":" + (it.found ? "1" : "0"); }).join("|");
    var itemsSig = st.items.map(function (it) { return it.raw; }).join("|");
    var wrap = document.querySelector ? document.querySelector(".lx-nd-wrap") : null;
    if (!st.items.length) { if (wrap && wrap.parentElement) wrap.parentElement.removeChild(wrap); LX_ND_SIG = null; LX_ND_ITEMS_SIG = null; LX_ND_OPEN = false; return; }
    if (!anchor) return;
    if (!wrap) {
      wrap = lxEl("div", "lx-nd-wrap");
      try { anchor.parentElement.insertBefore(wrap, anchor.nextSibling); } catch (e) { anchor.appendChild(wrap); }
      /* Embrulho novo nasce sem linhas: o sig não pode dizer que está
         tudo desenhado, senão o balão volta aberto mas vazio. */
      LX_ND_SIG = null; LX_ND_ITEMS_SIG = null;
    }
    var btn = wrap.querySelector ? wrap.querySelector(".lx-nd-btn") : null;
    if (!btn) {
      btn = lxEl("button", "lx-nd-btn lx-ghost-btn");
      btn.type = "button";
      btn.addEventListener("click", function () {
        /* O aberto/fechado vivia só no style.display do balão: quando
           o React redesenhava a tela de importar, o embrulho era
           descartado e recriado FECHADO — e o toque caía num nó
           destacado, sem resultado (2026-12-10, 6ª rodada). Agora o
           estado vive numa variável e é restaurado a cada desenho. */
        LX_ND_OPEN = !LX_ND_OPEN;
        var bal = wrap.querySelector(".lx-nd-balloon");
        if (bal) bal.style.display = LX_ND_OPEN ? "" : "none";
      });
      wrap.appendChild(btn);
      var bal = lxEl("div", "lx-nd-balloon lx-balloon");
      bal.style.display = LX_ND_OPEN ? "" : "none";
      wrap.appendChild(bal);
    }
    btn.style.display = pending > 0 ? "" : "none";
    btn.textContent = "Não detectados (" + pending + ")";
    var bal0 = wrap.querySelector ? wrap.querySelector(".lx-nd-balloon") : null;
    if (bal0) bal0.style.display = LX_ND_OPEN ? "" : "none";
    if (sig === LX_ND_SIG) return;
    LX_ND_SIG = sig;
    var bal2 = wrap.querySelector(".lx-nd-balloon");
    if (!bal2) return;
    bal2.style.display = LX_ND_OPEN ? "" : "none";
    if (itemsSig === LX_ND_ITEMS_SIG) {
      /* Só o "achado" mudou: atualiza os checkboxes no lugar, sem
         reconstruir o balão — reconstruir aqui trocava o elemento
         debaixo do dedo no meio do toque e o clique se perdia. */
      var rows0 = bal2.querySelectorAll ? bal2.querySelectorAll(".lx-balloon-row") : [];
      for (var ri = 0; ri < rows0.length; ri++) {
        var raw0 = rows0[ri].getAttribute ? rows0[ri].getAttribute("data-lx-raw") : null;
        if (raw0 === null || raw0 === undefined) continue;
        var it0 = null;
        for (var ii = 0; ii < st.items.length; ii++) { if (st.items[ii].raw === raw0) { it0 = st.items[ii]; break; } }
        if (!it0) continue;
        var cb0 = rows0[ri].querySelector ? rows0[ri].querySelector('input[type="checkbox"]') : null;
        if (cb0) cb0.checked = !!it0.found;
      }
      return;
    }
    LX_ND_ITEMS_SIG = itemsSig;
    while (bal2.firstChild) bal2.removeChild(bal2.firstChild);
    bal2.appendChild(lxEl("h4", null, "Não detectados — pesquise depois ou adicione pela busca"));
    st.items.forEach(function (it) {
      var row = lxEl("div", "lx-balloon-row");
      try { if (row.setAttribute) row.setAttribute("data-lx-raw", it.raw); } catch (e) { /* sem o dado, a atualização no lugar não acha a linha */ }
      var cb = document.createElement("input");
      cb.type = "checkbox"; cb.checked = !!it.found;
      cb.setAttribute("aria-label", "Marcar como achado: " + it.raw);
      cb.addEventListener("change", function () {
        var s2 = lxNdState();
        s2.items.forEach(function (x) { if (x.raw === it.raw) x.found = cb.checked; });
        lxNdSave(s2); LX_ND_SIG = null; lxImportScan();
      });
      row.appendChild(cb);
      row.appendChild(lxEl("span", null, it.raw));
      var x = lxEl("button", "lx-x", "×");
      x.type = "button"; x.setAttribute("aria-label", "Apagar " + it.raw);
      x.addEventListener("click", function () {
        var s2 = lxNdState();
        s2.items = s2.items.filter(function (x2) { return x2.raw !== it.raw; });
        /* Sem pôr o raw em `dismissed`, a varredura seguinte o
           recolocava: a linha continua "Não encontrado" na lista e o
           merge a traz de volta — o × parecia não fazer nada (6ª
           rodada). Dispensado só volta ao clicar "Detectar títulos".
           10ª rodada: o × do balão também esconde a linha "Não
           encontrado" da lista (o mesmo combinado do Remover). */
        if ((s2.dismissed || []).indexOf(it.raw) < 0) s2.dismissed = (s2.dismissed || []).concat([it.raw]);
        var rem0 = lxNotFoundRemoved();
        if (rem0.indexOf(it.raw) < 0) rem0.push(it.raw);
        lxNotFoundRemovedSave(rem0);
        lxNdSave(s2); LX_ND_SIG = null; lxImportScan();
      });
      row.appendChild(x);
      bal2.appendChild(row);
    });
    var acts = lxEl("div", "lx-balloon-actions");
    var all = lxEl("button", "lx-gold-btn", "Achei todos");
    all.type = "button";
    all.addEventListener("click", function () {
      var s2 = lxNdState();
      s2.items.forEach(function (x) { x.found = true; });
      lxNdSave(s2); LX_ND_SIG = null; lxImportScan();
    });
    var del = lxEl("button", "lx-ghost-btn", "Apagar todos");
    del.type = "button";
    del.addEventListener("click", function () {
      var s2 = lxNdState();
      var dis = s2.dismissed || [];
      s2.items.forEach(function (x) { if (dis.indexOf(x.raw) < 0) dis.push(x.raw); });
      lxNdSave({ items: [], dismissed: dis }); LX_ND_SIG = null; lxImportScan();
    });
    acts.appendChild(all); acts.appendChild(del);
    bal2.appendChild(acts);
  }
  function lxKindDoubtRender(anchor) {
    var doubts = lxKindDoubts();
    var sig = doubts.map(function (d) { return d.key + ":" + (d.addedKinds || []).join(","); }).join("|");
    var wrap = document.querySelector ? document.querySelector(".lx-kd-wrap") : null;
    if (!doubts.length) { if (wrap && wrap.parentElement) wrap.parentElement.removeChild(wrap); LX_KD_SIG = null; return; }
    if (!anchor) return;
    if (!wrap) {
      wrap = lxEl("div", "lx-kd-wrap");
      try { anchor.parentElement.insertBefore(wrap, anchor.nextSibling); } catch (e) { anchor.appendChild(wrap); }
      LX_KD_SIG = null; /* embrulho novo nasce vazio: redesenha mesmo com o sig igual */
    }
    if (sig === LX_KD_SIG) return;
    LX_KD_SIG = sig;
    while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
    var bal = lxEl("div", "lx-balloon");
    bal.appendChild(lxEl("h4", null, "Estes títulos são série, filme ou anime? Marque o tipo certo"));
    doubts.forEach(function (d) {
      var doubtKinds = lxFilterKinds(d.candidates || ["film", "series", "anime"]);
      if (!doubtKinds) return; /* nenhum lugar ativado serve para esta obra: ela fica na dúvida, sem entrar na categoria errada */
      var row = lxEl("div", "lx-balloon-row");
      row.appendChild(lxEl("span", null, d.displayTitle || d.key));
      var btns = lxEl("div", "lx-kind-btns");
      doubtKinds.forEach(function (k) {
        var b = lxEl("button", null, LX_KIND_LABEL[k]);
        b.type = "button";
        if ((d.addedKinds || []).indexOf(k) >= 0) { b.disabled = true; b.textContent = "✓ " + LX_KIND_LABEL[k]; }
        b.addEventListener("click", function () {
          b.disabled = true; b.textContent = "Adicionando…";
          var orig = (window.__lxKind && window.__lxKind.origAdd) ? window.__lxKind.origAdd() : null;
          if (!orig) return;
          orig({ kind: k, imdbId: d.imdbId, tvmazeId: d.tvmazeId, displayTitle: d.displayTitle }).then(function () {
            var list = lxKindDoubts();
            list.forEach(function (x) { if (x.key === d.key && (x.addedKinds || []).indexOf(k) < 0) x.addedKinds.push(k); });
            try { lxWebSet("kindDoubts", list); } catch (e) {}
            try {
              var done = (list.filter(function (x) { return x.key === d.key; })[0] || {}).addedKinds || [k];
              if (window.__lxKind && window.__lxKind.remember) window.__lxKind.remember({ imdbId: d.imdbId, tvmazeId: d.tvmazeId }, done);
            } catch (e) {}
            LX_KD_SIG = null; lxImportScan();
          }).catch(function () { b.disabled = false; b.textContent = LX_KIND_LABEL[k]; });
        });
        btns.appendChild(b);
      });
      row.appendChild(btns);
      var x = lxEl("button", "lx-x", "×");
      x.type = "button"; x.setAttribute("aria-label", "Dispensar dúvida de " + (d.displayTitle || d.key));
      x.addEventListener("click", function () {
        try { lxWebSet("kindDoubts", lxKindDoubts().filter(function (y) { return y.key !== d.key; })); } catch (e) {}
        LX_KD_SIG = null; lxImportScan();
      });
      row.appendChild(x);
      bal.appendChild(row);
    });
    wrap.appendChild(bal);
  }
  function lxPersonAmbRender(anchor) {
    var store = lxAmbiguityStore("personAmbiguity");
    var keys = Object.keys(store);
    var wrap = document.querySelector ? document.querySelector(".lx-amb-wrap") : null;
    var raws = lxImportRows().map(function (r) { return r.raw; });
    var relevant = keys.filter(function (k) {
      var rec = store[k];
      return rec && raws.some(function (r) { return lxFold(r).indexOf(lxFold(rec.subject)) >= 0; });
    });
    var sig = relevant.map(function (k) { return k + ":" + store[k].candidates.join(","); }).join("|");
    if (!relevant.length) { if (wrap && wrap.parentElement) wrap.parentElement.removeChild(wrap); LX_AMB_SIG = null; return; }
    if (!anchor) return;
    if (!wrap) {
      wrap = lxEl("div", "lx-amb-wrap");
      try { anchor.parentElement.insertBefore(wrap, anchor.nextSibling); } catch (e) { anchor.appendChild(wrap); }
      LX_AMB_SIG = null; /* embrulho novo nasce vazio: redesenha mesmo com o sig igual */
    }
    if (sig === LX_AMB_SIG) return;
    LX_AMB_SIG = sig;
    while (wrap.firstChild) wrap.removeChild(wrap.firstChild);
    relevant.forEach(function (k) {
      var rec = store[k];
      /* 7ª rodada — registro velho: o balão mostrava os candidatos
         guardados numa importação antiga, do tempo em que o ranking
         cortava antes de ordenar, e o app nunca chama expandConcept
         de novo para linhas já detectadas (o trabalho de detecção
         fica guardado e as linhas "ask"/"found" são puladas). Por
         isso o Quentin continuava sem aparecer em primeiro mesmo
         com o ranking corrigido. Na hora de mostrar, reordena pelo
         ranking guardado; sem ranking guardado, resolve em segundo
         plano uma vez por sessão e, se a ordem mudar, grava o
         registro novo e pede outro desenho no próximo escaneamento. */
      try {
        var cachedOrder = lxPersonRankApply(lxFold(rec.subject), rec.candidates.map(function (n) { return { name: n }; }));
        if (cachedOrder) {
          var newNames = cachedOrder.map(function (c) { return c.name; });
          if (newNames.join("|") !== rec.candidates.join("|")) {
            rec.candidates = newNames;
            var o2 = lxAmbiguityStore("personAmbiguity"); o2[k] = rec; lxWebSet("personAmbiguity", o2);
            LX_AMB_SIG = null;
          }
        } else if (!LX_AMB_RERANKED[lxFold(rec.subject)]) {
          LX_AMB_RERANKED[lxFold(rec.subject)] = true;
          lxResolvePersonSurname(rec.subject).then(function (cands) {
            if (cands && cands.length) {
              var names = cands.map(function (c) { return c.name; });
              var o3 = lxAmbiguityStore("personAmbiguity");
              if (o3[k] && o3[k].candidates.join("|") !== names.join("|")) {
                o3[k].candidates = names; lxWebSet("personAmbiguity", o3);
                LX_AMB_SIG = null;
              }
            }
          }).catch(function () {});
        }
      } catch (e) {}
      var bal = lxEl("div", "lx-balloon");
      bal.appendChild(lxEl("h4", null, "“" + rec.subject + "” pode ser mais de uma pessoa — de quem é a filmografia?"));
      rec.candidates.forEach(function (name) {
        var row = lxEl("div", "lx-balloon-row");
        row.appendChild(lxEl("span", null, name));
        var b = lxEl("button", "lx-gold-btn", "Adicionar filmografia");
        b.type = "button";
        b.addEventListener("click", function () {
          /* Telinha de seleção (2026-12-10, 6ª rodada — antes o toque
             adicionava às cegas e sumia: se as obras já estavam no
             catálogo, nada de novo aparecia e parecia que o botão não
             funcionava. Agora o Daniel vê as obras antes de confirmar
             e escolhe quais quer, como nas filmografias detectadas. */
          b.disabled = true; b.textContent = "Buscando obras…";
          personWorks(name, "any", "pt", null, "", null, []).catch(function () { return []; }).then(function (works) {
            works = (works || []).slice(0, 12);
            if (!works.length) {
              /* A detecção foi feita de verdade e não há obras: avisa
                 com a notificaçãozinha e DEIXA o balão onde está, para
                 o Daniel saber que não é bug. */
              try { lxLpToast("Não há filmografia de " + name + ".", { sheet: "add" }); } catch (e) {}
              b.disabled = false; b.textContent = "Adicionar filmografia";
              return;
            }
            while (bal.firstChild) bal.removeChild(bal.firstChild);
            bal.appendChild(lxEl("h4", null, "Filmografia de " + name + " — escolha as obras"));
            var selRow = lxEl("div", "lx-balloon-row");
            var selAll = document.createElement("input");
            selAll.type = "checkbox"; selAll.checked = true;
            selAll.setAttribute("aria-label", "Selecionar todas as obras de " + name);
            selRow.appendChild(selAll);
            selRow.appendChild(lxEl("span", null, "Selecionar todas"));
            bal.appendChild(selRow);
            var boxes = [];
            works.forEach(function (w) {
              var r2 = lxEl("div", "lx-balloon-row");
              var cb = document.createElement("input");
              cb.type = "checkbox"; cb.checked = true;
              cb.setAttribute("aria-label", "Adicionar " + w.title + (w.year ? " (" + w.year + ")" : ""));
              boxes.push(cb);
              r2.appendChild(cb);
              r2.appendChild(lxEl("span", null, w.title + (w.year ? " (" + w.year + ")" : "")));
              bal.appendChild(r2);
            });
            var acts = lxEl("div", "lx-balloon-actions");
            var add = lxEl("button", "lx-gold-btn", "Adicionar selecionados (" + works.length + ")");
            add.type = "button";
            var back = lxEl("button", "lx-ghost-btn", "Voltar");
            back.type = "button";
            function refreshCount() {
              var n = boxes.filter(function (x) { return x.checked; }).length;
              add.textContent = "Adicionar selecionados (" + n + ")";
              add.disabled = n === 0;
            }
            selAll.addEventListener("change", function () {
              boxes.forEach(function (x) { x.checked = selAll.checked; });
              refreshCount();
            });
            boxes.forEach(function (x) { x.addEventListener("change", function () {
              selAll.checked = boxes.every(function (y) { return y.checked; });
              refreshCount();
            }); });
            add.addEventListener("click", function () {
              var chosen = works.filter(function (w, i) { return boxes[i] && boxes[i].checked; });
              add.disabled = true; back.disabled = true; add.textContent = "Adicionando…";
              lxAddFilmography(name, chosen).then(function (n) {
                try { lxLpToast(n > 0 ? n + " da filmografia de " + name + " no catálogo." : "Os filmes de " + name + " já estão no seu catálogo.", chosen && chosen[0] ? { item: chosen[0] } : null); } catch (e) {}
                var s2 = lxNdState();
                s2.items = s2.items.filter(function (x) { return lxFold(x.raw).indexOf(lxFold(rec.subject)) < 0; });
                lxNdSave(s2);
                var o = lxAmbiguityStore("personAmbiguity"); delete o[k]; try { lxWebSet("personAmbiguity", o); } catch (e) {}
                LX_AMB_SIG = null; LX_ND_SIG = null;
                setTimeout(function () { lxImportScan(); }, 600);
              }).catch(function () { add.disabled = false; back.disabled = false; refreshCount(); });
            });
            back.addEventListener("click", function () { LX_AMB_SIG = null; lxImportScan(); });
            acts.appendChild(add); acts.appendChild(back);
            bal.appendChild(acts);
          });
        });
        row.appendChild(b);
        bal.appendChild(row);
      });
      wrap.appendChild(bal);
    });
  }
  function lxCollNameForLabel(label, concept, subject, director) {
    var subj = String(subject || label || "").trim();
    if (concept === "filmography") return subj;
    if (concept === "saga") return director ? lxSagaDisambiguatedName(subj, director) : ("Saga " + subj);
    if (concept === "trilogy") return "Trilogia " + subj;
    return label || subj;
  }
  function lxReviewGroups() {
    var groups = [];
    try {
      var btns = document.querySelectorAll ? document.querySelectorAll("button") : [];
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        if (String(b.textContent || "").trim() !== "Selecionar o grupo") continue;
        var block = b.parentElement;
        var guard = 0;
        while (block && guard < 6) {
          guard++;
          var hasGrid = false, hasCount = false;
          try {
            var divs = block.querySelectorAll ? block.querySelectorAll("div") : [];
            for (var di = 0; di < divs.length; di++) { if (String(divs[di].className || "").indexOf("grid") >= 0) { hasGrid = true; break; } }
            var sps = block.querySelectorAll ? block.querySelectorAll("span") : [];
            for (var si = 0; si < sps.length; si++) { if (/títulos?/.test(String(sps[si].textContent || ""))) { hasCount = true; break; } }
          } catch (e) {}
          if (hasGrid && hasCount) break;
          block = block.parentElement;
        }
        if (!block) continue;
        var label = "";
        var spans = block.querySelectorAll ? block.querySelectorAll("span") : [];
        for (var j = 0; j < spans.length; j++) {
          var t = String(spans[j].textContent || "").trim();
          if (t && t !== "Outros títulos" && /título/.test(t) === false && t.length < 80) { label = t; break; }
        }
        var grid = null;
        var grids = block.querySelectorAll ? block.querySelectorAll("div") : [];
        for (var k = 0; k < grids.length; k++) {
          if (String(grids[k].className || "").indexOf("grid") >= 0) { grid = grids[k]; break; }
        }
        groups.push({ label: label, block: block, grid: grid, selectBtn: b });
      }
    } catch (e) {}
    return groups;
  }
  function lxFindItemByTitle(title) {
    try {
      var d = loadDb();
      var nt = lxNormTitleLoose(title);
      var yearM = /\((\d{4})\)\s*$/.exec(String(title || ""));
      var year = yearM ? Number(yearM[1]) : null;
      var found = null;
      (d.items || []).forEach(function (it) {
        if (lxNormTitleLoose(it.title) === nt || (it.originalTitle && lxNormTitleLoose(it.originalTitle) === nt)) {
          if (year === null || it.year === year) found = it;
        }
      });
      return found;
    } catch (e) { return null; }
  }
  function lxSagaCollRender() {
    var groups = lxReviewGroups();
    if (!groups.length) return;
    var asked = lxWebGet("sagaCollAsked") || {};
    if (!isRecord(asked)) asked = {};
    groups.forEach(function (g) {
      if (!g.label || !g.grid || !g.block) return;
      var added = [];
      try {
        var cells = g.grid.querySelectorAll ? g.grid.querySelectorAll("button") : [];
        for (var i = 0; i < cells.length; i++) {
          var c = cells[i];
          if (String(c.textContent || "").indexOf("Adicionado") < 0) continue;
          var t = String(c.textContent || "").replace(/Adicionado\s*✓?/g, "").trim();
          if (t) added.push(t);
        }
      } catch (e) {}
      if (!added.length) return;
      var sig = g.label + "|" + added.slice().sort().join("|");
      if (asked[sig]) return;
      var existing = g.block.querySelector ? g.block.querySelector(".lx-saga-coll") : null;
      if (existing) return;
      var rawLabel = g.label.replace(/^[A-Za-zÀ-ú]+ · /, "");
      var subject = rawLabel.replace(/^(Saga|Trilogia|Coletânea|Filmografia)\s+/i, "").trim();
      var concept = /^filmografia/i.test(g.label) ? "filmography" : /^trilogia/i.test(g.label) ? "trilogy" : "saga";
      var amb = lxAmbiguityGet("sagaAmbiguity", normTitle(subject));
      var sagaName = lxCollNameForLabel(g.label, concept, subject, amb ? amb.workDirector : null);
      var bal = lxEl("div", "lx-balloon lx-saga-coll");
      bal.appendChild(lxEl("h4", null, "A coleção “" + g.label + "” entrou no catálogo. Em qual coleção deixar?"));
      var itemIds = [];
      added.forEach(function (t) { var it = lxFindItemByTitle(t); if (it) itemIds.push(it.id); });
      var opts = [];
      function addOpt(label, note, val) {
        var row = lxEl("div", "lx-balloon-row");
        var cb = document.createElement("input");
        cb.type = "checkbox"; cb.checked = (val === "new");
        cb.setAttribute("data-opt", val);
        cb.addEventListener("change", function () {});
        row.appendChild(cb);
        var sp = lxEl("span", null, label + (note ? " — " + note : ""));
        row.appendChild(sp);
        bal.appendChild(row);
        opts.push({ cb: cb, val: val });
      }
      addOpt("Criar “" + sagaName + "”", added.length + " títulos", "new");
      if (amb) addOpt("Tema: " + subject, "coleção vazia, para montar depois", "theme");
      var stored = [];
      try { stored = (loadDb().collections || []).filter(function (c) { return c.kind === "saga" || c.kind === "filmography"; }); } catch (e) {}
      stored.forEach(function (c) { addOpt("Na coleção “" + c.name + "”", "já existe", "existing:" + c.id); });
      var acts = lxEl("div", "lx-balloon-actions");
      var ok = lxEl("button", "lx-gold-btn", "Guardar na coleção");
      ok.type = "button";
      ok.addEventListener("click", function () {
        ok.disabled = true; ok.textContent = "Guardando…";
        var picked = opts.filter(function (o) { return o.cb.checked; }).map(function (o) { return o.val; });
        try {
          picked.forEach(function (v) {
            if (v === "new") {
              if (itemIds.length) ACTIONS.createCollection({ name: sagaName, kind: concept === "filmography" ? "filmography" : "saga", itemIds: itemIds });
            } else if (v === "theme") {
              ACTIONS.createCollection({ name: "Tema: " + subject, kind: "saga", itemIds: [] });
            } else if (v.indexOf("existing:") === 0) {
              var cid = Number(v.slice(9));
              var d = loadDb();
              var c = (d.collections || []).filter(function (x) { return x.id === cid; })[0];
              if (c) {
                var ids = (d.links || []).filter(function (l) { return l.collectionId === cid; }).map(function (l) { return l.itemId; });
                itemIds.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
                ACTIONS.setCollectionItems({ collectionId: cid, itemIds: ids });
              }
            }
          });
        } catch (e) {}
        var a2 = lxWebGet("sagaCollAsked") || {};
        if (!isRecord(a2)) a2 = {};
        a2[sig] = Date.now();
        try { lxWebSet("sagaCollAsked", a2); } catch (e) {}
        try { if (bal.parentElement) bal.parentElement.removeChild(bal); } catch (e) {}
        lxRefreshApp();
      });
      var no = lxEl("button", "lx-ghost-btn", "Agora não");
      no.type = "button";
      no.addEventListener("click", function () {
        var a2 = lxWebGet("sagaCollAsked") || {};
        if (!isRecord(a2)) a2 = {};
        a2[sig] = Date.now();
        try { lxWebSet("sagaCollAsked", a2); } catch (e) {}
        try { if (bal.parentElement) bal.parentElement.removeChild(bal); } catch (e) {}
      });
      acts.appendChild(ok); acts.appendChild(no);
      bal.appendChild(acts);
      try { g.block.appendChild(bal); } catch (e) {}
      /* Notificação duplicada (3ª rodada): o balão da coleção já é
         a notificação — o aviso de cima some junto com ele. */
      try { var tb = document.querySelector ? document.querySelector(".lx-toast-anim") : null; if (tb && typeof lxToastHideVisual === "function") lxToastHideVisual(tb); } catch (e) {}
    });
  }
  function lxRefreshApp() {
    /* 14ª rodada Dev (2026-12-11) — Opção A: invalidar primeiro.
       O estado do app é a consulta ["lumiere-state"] do React Query,
       com staleTime de 30 s e refetchOnWindowFocus desligado — por
       isso despachar focus/visibilitychange não refazia nada e o
       apagar por toque longo (e o remover-da-ficha, e as demais
       linhas do balão) só sumia no próximo refetch. Agora todo
       refresh da camada invalida a consulta pelo QueryClient achado
       nas fibras (lxInvalidateAppState, 6ª rodada); só quando ele
       não é achado é que cai no dispatch antigo, como fallback.
       Vale para TODOS os handlers da camada, porque todos passam
       por aqui — nada de invalidar em cada handler. */
    try {
      if (typeof lxInvalidateAppState === "function") {
        var p = lxInvalidateAppState();
        if (p && typeof p.then === "function") {
          p.then(function (found) { if (!found) lxRefreshAppFallback(); });
          return;
        }
      }
    } catch (e) {}
    lxRefreshAppFallback();
  }
  function lxRefreshAppFallback() {
    /* O refresh antigo: despacha focus/visibilitychange. Cada
       dispatch no seu próprio try — sem QueryClient e sem
       window.dispatchEvent (só document), o segundo ainda roda. */
    try {
      if (typeof window !== "undefined" && window.dispatchEvent) window.dispatchEvent(new Event("focus"));
    } catch (e) {}
    try {
      if (typeof document !== "undefined" && document.dispatchEvent) document.dispatchEvent(new Event("visibilitychange"));
    } catch (e) {}
  }
  function lxFindQueryClient() {
    try {
      var roots = [];
      if (document.querySelector) {
        var gen = document.querySelector("[data-generated-space-root]");
        if (gen) roots.push(gen);
        var r2 = document.getElementById ? document.getElementById("root") : null;
        if (r2) roots.push(r2);
      }
      if (document.body) roots.push(document.body);
      var start = null;
      for (var i = 0; i < roots.length && !start; i++) {
        var el = roots[i], keys = null;
        try { keys = Object.keys(el); } catch (e) { keys = null; }
        if (!keys) continue;
        for (var k = 0; k < keys.length; k++) {
          if (keys[k].indexOf("__reactContainer$") === 0 || keys[k].indexOf("__reactFiber$") === 0) { start = el[keys[k]]; break; }
        }
      }
      if (!start) return null;
      var root = start, guard = 0;
      while (root && root.return && guard < 100) { root = root.return; guard++; }
      function isClient(v) {
        return !!(v && typeof v.invalidateQueries === "function" && (v.queryCache || typeof v.getQueryData === "function" || typeof v.refetchQueries === "function"));
      }
      var queue = [root], qi = 0, checked = 0;
      while (qi < queue.length && checked < 8000) {
        var f = queue[qi++];
        if (!f) continue;
        checked++;
        var mp = null;
        try { mp = f.memoizedProps; } catch (e) { mp = null; }
        if (mp) {
          if (isClient(mp.client)) return mp.client;
          if (isClient(mp.value)) return mp.value;
        }
        var child = null, sib = null;
        try { child = f.child; } catch (e) {}
        try { sib = f.sibling; } catch (e) {}
        if (child) queue.push(child);
        if (sib) queue.push(sib);
      }
      return null;
    } catch (e) { return null; }
  }
  var LX_INVALIDATE_LAST = { at: 0, found: false, error: null };
  function lxInvalidateAppState() {
    /* Invalida a consulta ["lumiere-state"] do React Query (2026-12-10,
       6ª rodada — a coleção mantida só aparecia em Minhas coleções
       depois de reload/fechar e abrir: o estado do app é uma consulta
       com staleTime de 30 s e refetchOnWindowFocus desligado, e
       despachar focus/visibilitychange não a refaz. A camada não tem
       acesso ao QueryClient — acha ele pela árvore de fibras do React,
       sem tocar no código do app. Sem ele, volta ao comportamento
       antigo. Diagnóstico: window.__lxInvalidate {run, last}. */
    return new Promise(function (resolve) {
      try {
        var client = lxFindQueryClient();
        LX_INVALIDATE_LAST = { at: Date.now(), found: !!client, error: null };
        if (!client) { resolve(false); return; }
        var done = false;
        function ok() { if (!done) { done = true; resolve(true); } }
        setTimeout(function () { if (!done) { done = true; resolve(true); } }, 1500);
        try {
          var p = client.invalidateQueries({ queryKey: ["lumiere-state"] });
          if (p && typeof p.then === "function") p.then(ok, function (e) { LX_INVALIDATE_LAST.error = String(e && e.message || e); ok(); });
          else ok();
        } catch (e) {
          try {
            var p2 = client.refetchQueries({ queryKey: ["lumiere-state"] });
            if (p2 && typeof p2.then === "function") p2.then(ok, function () { ok(); });
            else ok();
          } catch (e2) { LX_INVALIDATE_LAST.error = String(e2 && e2.message || e2); resolve(false); }
        }
      } catch (e) { LX_INVALIDATE_LAST.error = String(e && e.message || e); resolve(false); }
    });
  }
  try { window.__lxInvalidate = { run: lxInvalidateAppState, last: function () { return LX_INVALIDATE_LAST; } }; } catch (e) {}
  /* Balão de toque longo no pôster + remover da ficha (2026-12-09, 3ª rodada):
     segurar o dedo num filme/série/anime do menu abre um balão com
     apagar, assistido, assistir em breve, favoritar, coleção,
     detalhes e compartilhar. Na ficha, um botão "Remover do catálogo"
     com confirmação em dois toques. */
  var LX_LP_DONE = false, LX_LP_TIMER = null, LX_LP_TILE = null, LX_LP_SUPPRESS_UNTIL = 0, LX_LP_START_AT = 0;
  function lxLpCss() {
    try {
      if (document.getElementById && document.getElementById("lx-lp-css")) return;
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style"); st.id = "lx-lp-css";
      st.textContent = "@keyframes lxLpIn{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:translateY(0) scale(1)}}"
        + ".lx-lp-wrap{position:fixed;z-index:120;min-width:250px;max-width:min(86vw,300px);border:1px solid var(--border);background:var(--surface);border-radius:18px;padding:10px;box-shadow:0 18px 44px rgba(0,0,0,.55);animation:lxLpIn .28s cubic-bezier(.22,1,.36,1) both}"
        + ".lx-lp-title{font-family:var(--font-display,inherit);font-size:18px;font-weight:500;color:var(--text);padding:4px 8px 8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
        + ".lx-lp-wrap button{display:flex;width:100%;align-items:center;gap:12px;text-align:left;border-radius:12px;padding:13px 12px;font-size:16px;color:var(--text);background:transparent}"
        + ".lx-lp-wrap button:active{background:var(--surface2)}"
        + ".lx-lp-wrap button .lx-lp-ic{width:28px;text-align:center;color:#D4A94E;font-size:19px}"
        + ".lx-lp-wrap button.lx-lp-danger{color:#E5484D}.lx-lp-wrap button.lx-lp-danger .lx-lp-ic{color:#E5484D}"
        + ".lx-lp-sub{border-top:1px solid var(--border);margin-top:4px;padding-top:4px}"
        + ".lx-lp-sub button{padding:11px 12px 11px 38px;font-size:15px;color:var(--dim)}"
        /* O toque longo não chegava no pôster nem no texto (2026-12-09,
           4ª rodada): o WebView, ao segurar numa imagem ou num texto,
           dispara o menu nativo/seleção e cancela o toque (pointercancel)
           — só o vazio do cartão deixava o temporizador viver. Sem o
           menu nativo e sem seleção no cartão, o gesto é nosso. */
        + ".tile-press{-webkit-touch-callout:none!important;-webkit-user-select:none!important;user-select:none!important}"
        + ".tile-press img{-webkit-user-drag:none!important}"
        + ".lx-lp-toast{position:fixed;left:50%;top:auto;bottom:78px;transform:translateX(-50%);z-index:130;background:var(--surface);border:1px solid #D4A94E;color:var(--text);border-radius:999px;padding:9px 16px;font-size:13.5px;font-weight:600;box-shadow:0 10px 28px rgba(0,0,0,.45);animation:lxLpIn .3s cubic-bezier(.22,1,.36,1) both;cursor:pointer;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}"
        + ".lx-remove-btn{display:flex;width:100%;align-items:center;justify-content:center;gap:8px;border:1px solid rgba(229,72,77,.45);color:#E5484D;border-radius:999px;padding:11px 14px;font-size:14px;font-weight:600;margin-top:10px;background:transparent}"
        + ".lx-remove-btn.lx-remove-arm{border-color:#E5484D;background:rgba(229,72,77,.14);font-weight:700}";
      document.head.appendChild(st);
    } catch (e) {}
  }
  /* Aviso da camada, clicável (8ª rodada — antes era
     pointer-events:none, então o toque morria: aparecia e não abria
     nada). O destino vem no segundo argumento, guardado no elemento:
     {tab} (ir para a aba), {item:{title,year,kind}} (abrir a ficha),
     {sheet:'add', kind} (abrir a tela de adicionar/importar). Sem
     destino, o toque esconde o aviso — nunca fica morto. */
  function lxLpToast(text, target) {
    try {
      lxLpCss();
      var old = document.querySelector ? document.querySelector(".lx-lp-toast") : null;
      if (old && old.parentElement) old.parentElement.removeChild(old);
      var t = lxEl("div", "lx-lp-toast", text);
      try { t.__lxTarget = target || null; } catch (e) {}
      /* Embaixo, acima da tab bar, como o aviso do app (6ª rodada),
         com a mesma âncora inline da 8ª rodada (sem variável): 2,5 s. */
      try { lxToastPlace(t); } catch (e) {}
      if (t.addEventListener) {
        t.addEventListener("click", function () {
          try {
            var ok = lxToastGoTo(t.__lxTarget);
            if (t.parentElement) t.parentElement.removeChild(t);
            if (!ok) { /* sem destino: o toque ao menos o dispensou */ }
          } catch (e) { try { if (t.parentElement) t.parentElement.removeChild(t); } catch (e2) {} }
        });
      }
      document.body.appendChild(t);
      /* Segue a duração escolhida em Ajustes (9ª rodada), como o
         aviso do app — antes era 2,5 s fixos. */
      setTimeout(function () { try { if (t.parentElement) t.parentElement.removeChild(t); } catch (e) {} }, lxToastDurationMs());
    } catch (e) {}
  }
  function lxLpClose() {
    try {
      var w = document.querySelector ? document.querySelector(".lx-lp-wrap") : null;
      if (w && w.parentElement) w.parentElement.removeChild(w);
    } catch (e) {}
  }
  function lxLpTileItem(tile) {
    try {
      var al = tile.getAttribute ? tile.getAttribute("aria-label") || "" : "";
      var title = al.replace(/,\s*\d{4}\s*$/, "").trim();
      if (!title) title = String(tile.textContent || "").trim().split("\n")[0];
      return lxFindItemByTitle(title);
    } catch (e) { return null; }
  }
  function lxLpOpen(tile, x, y) {
    try {
      lxLpCss(); lxLpClose();
      var item = lxLpTileItem(tile);
      if (!item) { lxLpToast("Não achei este título no catálogo.", { sheet: "add" }); return; }
      var wrap = lxEl("div", "lx-lp-wrap");
      wrap.appendChild(lxEl("div", "lx-lp-title", item.title + (item.year ? " (" + item.year + ")" : "")));
      function row(icon, label, danger, fn) {
        var b = lxEl("button", danger ? "lx-lp-danger" : null);
        b.type = "button";
        b.appendChild(lxEl("span", "lx-lp-ic", icon));
        b.appendChild(lxEl("span", null, label));
        b.addEventListener("click", function (ev) { ev.stopPropagation(); fn(b); });
        wrap.appendChild(b);
        return b;
      }
      row("🗑", "Apagar da lista", true, function () {
        lxLpClose();
        try { ACTIONS.deleteItem({ id: item.id }); } catch (e) {}
        lxRefreshApp(); lxLpToast("Removido do catálogo.", { tab: item.kind });
      });
      var watched = item.status === "watched";
      row("✓", watched ? "Desmarcar como assistido" : "Marcar como assistido", false, function () {
        lxLpClose();
        try { ACTIONS.updateItem({ id: item.id, status: watched ? "someday" : "watched" }); } catch (e) {}
        lxRefreshApp(); lxLpToast(watched ? "Desmarcado como assistido." : "Marcado como assistido.", { item: item });
      });
      row("◷", "Marcar para assistir em breve", false, function () {
        lxLpClose();
        try { ACTIONS.updateItem({ id: item.id, status: "soon" }); } catch (e) {}
        lxRefreshApp(); lxLpToast("Na lista de assistir em breve.", { item: item });
      });
      var fav = !!item.favorite;
      row("★", fav ? "Desfavoritar" : "Favoritar", false, function () {
        lxLpClose();
        try { ACTIONS.updateItem({ id: item.id, favorite: !fav }); } catch (e) {}
        lxRefreshApp(); lxLpToast(fav ? "Removido dos favoritos." : "Adicionado aos favoritos.", { item: item });
      });
      var collRow = row("▣", "Adicionar a uma coleção", false, function () {
        var sub = wrap.querySelector(".lx-lp-sub");
        if (sub) { sub.style.display = sub.style.display === "none" ? "" : "none"; return; }
        sub = lxEl("div", "lx-lp-sub");
        var colls = [];
        try { colls = (loadDb().collections || []).slice(); } catch (e) {}
        if (!colls.length) sub.appendChild(lxEl("div", "lx-lp-title", "Nenhuma coleção ainda"));
        colls.forEach(function (c) {
          var b = lxEl("button", null, "＋ " + c.name);
          b.type = "button";
          b.addEventListener("click", function (ev) {
            ev.stopPropagation();
            try {
              var d = loadDb();
              var ids = (d.links || []).filter(function (l) { return l.collectionId === c.id; }).map(function (l) { return l.itemId; });
              if (ids.indexOf(item.id) < 0) ids.push(item.id);
              ACTIONS.setCollectionItems({ collectionId: c.id, itemIds: ids });
            } catch (e) {}
            lxLpClose(); lxRefreshApp(); lxLpToast("Adicionado à coleção “" + c.name + "”.", { tab: "collections" });
          });
          sub.appendChild(b);
        });
        wrap.appendChild(sub);
      });
      row("⤢", "Ver detalhes", false, function () {
        lxLpClose();
        LX_LP_SUPPRESS_UNTIL = 0;
        try { tile.click(); } catch (e) {}
      });
      row("↗", "Compartilhar", false, function () {
        lxLpClose();
        var text = item.title + (item.year ? " (" + item.year + ")" : "") + " — no meu catálogo Lumière";
        try {
          var sh = lxSharePlugin && lxSharePlugin();
          if (sh && sh.share) { sh.share({ title: "Lumière", text: text, dialogTitle: "Compartilhar" }); return; }
        } catch (e) {}
        try {
          if (navigator && navigator.share) { navigator.share({ title: "Lumière", text: text }); return; }
        } catch (e) {}
        try {
          if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { lxLpToast("Copiado para compartilhar.", { item: item }); });
            return;
          }
        } catch (e) {}
        lxLpToast(text, { item: item });
      });
      document.body.appendChild(wrap);
      var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
      var ww = wrap.offsetWidth || 260, wh = wrap.offsetHeight || 300;
      var left = Math.max(8, Math.min(x - ww / 2, vw - ww - 8));
      var top = Math.max(8, Math.min(y - 24, vh - wh - 8));
      wrap.style.left = left + "px"; wrap.style.top = top + "px";
      setTimeout(function () {
        document.addEventListener("pointerdown", function h(ev) {
          if (wrap.contains(ev.target)) return;
          document.removeEventListener("pointerdown", h);
          lxLpClose();
        });
      }, 50);
    } catch (e) {}
  }
  function lxLongPressInstall() {
    if (LX_LP_DONE) return;
    try {
      if (typeof document === "undefined" || !document.addEventListener) return;
      LX_LP_DONE = true;
      var startX = 0, startY = 0;
      function isMenuTile(el) {
        if (!el || !el.closest) return null;
        var tile = el.closest("button.tile-press");
        if (!tile) return null;
        if (tile.closest("li")) return null;
        if (tile.closest('[role="dialog"]')) return null;
        if (tile.closest('section[aria-label="Coleções"]')) return null;
        return tile;
      }
      document.addEventListener("pointerdown", function (ev) {
        var tile = isMenuTile(ev && ev.target);
        if (!tile) return;
        LX_LP_TILE = tile; startX = ev.clientX || 0; startY = ev.clientY || 0;
        LX_LP_START_AT = Date.now();
        clearTimeout(LX_LP_TIMER);
        LX_LP_TIMER = setTimeout(function () {
          LX_LP_TIMER = null;
          LX_LP_SUPPRESS_UNTIL = Date.now() + 900;
          lxLpOpen(tile, startX, startY);
          try { if (navigator && navigator.vibrate) navigator.vibrate(12); } catch (e) {}
        }, 550);
      }, true);
      document.addEventListener("pointermove", function (ev) {
        if (!LX_LP_TIMER) return;
        if (Math.abs((ev.clientX || 0) - startX) > 12 || Math.abs((ev.clientY || 0) - startY) > 12) { clearTimeout(LX_LP_TIMER); LX_LP_TIMER = null; }
      }, true);
      document.addEventListener("pointerup", function () { clearTimeout(LX_LP_TIMER); LX_LP_TIMER = null; }, true);
      document.addEventListener("pointercancel", function () {
        /* O WebView cancela o toque quando começa o gesto nativo de
           segurar (menu da imagem, seleção de texto) — e ele só
           começa depois de ~450 ms segurando. Se já segurou o
           suficiente, o cancelamento É o toque longo: abre o balão
           em vez de desistir. Antes disso, cancela como sempre. */
        if (LX_LP_TIMER && LX_LP_TILE && (Date.now() - LX_LP_START_AT) >= 450) {
          clearTimeout(LX_LP_TIMER); LX_LP_TIMER = null;
          LX_LP_SUPPRESS_UNTIL = Date.now() + 900;
          lxLpOpen(LX_LP_TILE, startX, startY);
          try { if (navigator && navigator.vibrate) navigator.vibrate(12); } catch (e) {}
          return;
        }
        clearTimeout(LX_LP_TIMER); LX_LP_TIMER = null;
      }, true);
      document.addEventListener("click", function (ev) {
        if (Date.now() < LX_LP_SUPPRESS_UNTIL && LX_LP_TILE && LX_LP_TILE.contains(ev.target)) {
          ev.stopPropagation(); ev.preventDefault();
        }
      }, true);
      document.addEventListener("contextmenu", function (ev) {
        /* O menu nativo nunca aparece em cima do pôster: ele é o
           que roubava o toque longo (e o balão) no aparelho. */
        if (isMenuTile(ev.target)) ev.preventDefault();
      }, true);
    } catch (e) {}
  }
  function lxDetailRemoveScan() {
    try {
      lxLpCss();
      if (!document.querySelectorAll) return;
      var btns = document.querySelectorAll('button[aria-label="Voltar"]');
      for (var i = 0; i < btns.length; i++) {
        if (!lxSearchIsCatalogDetail(btns[i])) continue;
        var el = btns[i], guard = 0, container = null;
        while (el && guard < 12) { guard++; if (String(el.className || "").indexOf("view-enter") >= 0) { container = el; break; } el = el.parentElement; }
        if (!container) continue;
        if (container.querySelector && container.querySelector(".lx-remove-btn")) continue;
        var titleEl = container.querySelector ? container.querySelector(".font-display") : null;
        var title = titleEl ? String(titleEl.textContent || "").trim() : "";
        if (!title) continue;
        var item = lxFindItemByTitle(title);
        if (!item) continue;
        var anchorBtn = null;
        var all = container.querySelectorAll ? container.querySelectorAll("button") : [];
        for (var j = 0; j < all.length; j++) {
          if (String(all[j].textContent || "").indexOf("Adicionar a uma coleção") >= 0) { anchorBtn = all[j]; break; }
        }
        var rm = lxEl("button", "lx-remove-btn", "🗑  Remover do catálogo");
        rm.type = "button";
        rm.addEventListener("click", function () {
          if (rm.getAttribute("data-arm") !== "1") {
            rm.setAttribute("data-arm", "1");
            rm.classList.add("lx-remove-arm");
            rm.textContent = "Tocar de novo para confirmar a remoção";
            setTimeout(function () { try { rm.setAttribute("data-arm", "0"); rm.classList.remove("lx-remove-arm"); rm.textContent = "🗑  Remover do catálogo"; } catch (e) {} }, 3000);
            return;
          }
          try { ACTIONS.deleteItem({ id: item.id }); } catch (e) {}
          lxLpToast("Removido do catálogo.", { tab: item.kind });
          lxCloseCatalogDetail();
          lxRefreshApp();
        });
        try {
          if (anchorBtn && anchorBtn.parentElement) anchorBtn.parentElement.appendChild(rm);
          else container.appendChild(rm);
        } catch (e) {}
        break;
      }
    } catch (e) {}
  }

  window.__lxLp = { install: lxLongPressInstall, open: lxLpOpen, close: lxLpClose, toast: lxLpToast, detailRemoveScan: lxDetailRemoveScan };
  function lxImportScanSoon() {
    /* Debounce: a detecção mexe no DOM o tempo todo (barra de
       progresso, linhas aparecendo) — varrer a tela inteira a cada
       mutação saturava a thread e travava o app (run 43). */
    if (LX_IMPORT_SCAN_PENDING) return;
    LX_IMPORT_SCAN_PENDING = true;
    setTimeout(function () { LX_IMPORT_SCAN_PENDING = false; lxImportScan(); }, 400);
  }
  var LX_IMPORT_LAST_SCAN = 0;
  var LX_IMPORT_SCANNING = false;
  var LX_IMPORT_SCAN_PENDING = false;
  var LX_IMPORT_PROGRESS = { text: "", at: 0, warned: false };
  function lxImportBusy() {
    /* A detecção está rodando enquanto houver uma barra de progresso
       que ainda não chegou ao fim (2026-12-09, 4ª rodada — o botão
       "Não detectados" não aparecia): a barra ficava no DOM em 100%
       depois de a detecção terminar, e o teste antigo ("existe uma
       barra") dizia "ocupado" para sempre — as linhas da caixa nunca
       contavam como não detectadas. Barra sem valor é indeterminada
       (rodando); com 100 ou mais, terminou. */
    try {
      if (!document.querySelectorAll) return false;
      var bars = document.querySelectorAll('[role="progressbar"]');
      if (!bars || !bars.length) return false;
      for (var i = 0; i < bars.length; i++) {
        var v = null;
        try { v = bars[i].getAttribute ? bars[i].getAttribute("aria-valuenow") : null; } catch (e) { v = null; }
        if (v === null || v === undefined || v === "") return true;
        if (Number(v) < 100) return true;
      }
      return false;
    } catch (e) { return false; }
  }
  function lxImportScan() {
    if (LX_IMPORT_SCANNING) return;
    if (Date.now() - LX_IMPORT_LAST_SCAN < 500) return;
    LX_IMPORT_SCANNING = true;
    LX_IMPORT_LAST_SCAN = Date.now();
    try {
      lxImportCss();
      var ta = document.querySelector ? document.querySelector("textarea[aria-label=\"Lista de títulos, um por linha\"]") : null;
      LX_BULK_ACTIVE = !!ta;
      if (ta) {
        var btns = document.querySelectorAll ? document.querySelectorAll("button") : [];
        for (var i = 0; i < btns.length; i++) {
          var b = btns[i];
          if (String(b.textContent || "").trim() === "Detectar títulos" && !b.getAttribute("data-lx-nd-detect")) {
            b.setAttribute("data-lx-nd-detect", "1");
            b.addEventListener("click", function () {
              var s2 = lxNdState(); s2.dismissed = []; lxNdSave(s2); LX_ND_SIG = null;
              /* Detectar de novo traz os dispensados de volta — o
                 mesmo combinado do "Não detectados" (6ª rodada). */
              lxDismissImportSave([]);
              lxNotFoundRemovedSave([]);
              lxNotFoundMarkedSave([]);
            });
          }
        }
      }
      var rows = lxImportRows();
      var raws = rows.map(function (r) { return r.raw; });
      /* Botão "Não detectados" sumia (3ª rodada): se o app não mostra
         nenhuma linha "Não encontrado", o raws ficava vazio e o botão
         nunca nascia. Agora, com a detecção parada (sem barra de
         progresso), as linhas da caixa que não viraram título
         detectado também contam como não detectadas. */
      if (ta) {
        var busy = lxImportBusy();
        if (!busy) {
          var visible2 = lxVisibleLineTitles();
          String(ta.value || "").split("\n").forEach(function (line) {
            var l = line.trim(); if (!l) return;
            var nl = lxNormTitleLoose(l);
            var seen = visible2.some(function (v) { return lxNormTitleLoose(v) === nl; });
            if (!seen && raws.indexOf(l) < 0) raws.push(l);
          });
        }
      }
      var merged = lxNdMerge(lxNdState(), raws);
      if (JSON.stringify(merged.items) !== JSON.stringify(lxNdState().items)) lxNdSave(merged);
      var anchor = lxFindAfterListAnchor();
      lxNdRender(anchor);
      lxImportDismissRender();
      lxNotFoundRender();
      lxTmdbPickerScan();
      var visible = lxVisibleLineTitles();
      var doubts = lxKindDoubts().filter(function (d) {
        if (!visible.length) return true;
        var nt = lxNormTitleLoose(d.displayTitle || "");
        return visible.some(function (v) { return lxNormTitleLoose(v) === nt; });
      });
      if (doubts.length !== lxKindDoubts().length) { try { lxWebSet("kindDoubts", doubts); } catch (e) {} }
      lxKindDoubtRender(anchor);
      lxPersonAmbRender(anchor);
      lxSagaCollRender();
      lxImportWatchdog();
    } catch (e) { /* a tela de importar segue sem os balões */ }
    LX_IMPORT_SCANNING = false;
  }
  function lxImportWatchdog() {
    /* Se a detecção ficar parada no mesmo ponto por 45 s, oferece
       recarregar o app: o catálogo está no aparelho, e a detecção
       volta como "pausada — toque para continuar" (estado da
       original), sem perder o que já foi detectado. */
    try {
      var bar = null;
      if (document.querySelectorAll) {
        var bars = document.querySelectorAll('[role="progressbar"]');
        if (bars && bars.length) bar = bars[0];
      }
      var ta = document.querySelector ? document.querySelector("textarea[aria-label=\"Lista de títulos, um por linha\"]") : null;
      if (!ta || !bar) { LX_IMPORT_PROGRESS = { text: "", at: 0, warned: false }; return; }
      var txt = String(bar.textContent || "") + "|" + String(bar.getAttribute ? (bar.getAttribute("aria-valuenow") || "") : "");
      if (txt !== LX_IMPORT_PROGRESS.text) { LX_IMPORT_PROGRESS = { text: txt, at: Date.now(), warned: false }; return; }
      if (LX_IMPORT_PROGRESS.warned || Date.now() - LX_IMPORT_PROGRESS.at < 45000) return;
      LX_IMPORT_PROGRESS.warned = true;
      var old = document.querySelector ? document.querySelector(".lx-stuck-balloon") : null;
      if (old) return;
      var bal = lxEl("div", "lx-balloon lx-stuck-balloon");
      bal.appendChild(lxEl("h4", null, "A detecção parece travada neste ponto há um tempo"));
      bal.appendChild(lxEl("p", null, "O catálogo está salvo no aparelho. Recarregando, a detecção volta como pausada e dá para continuar de onde parou."));
      var rb = lxEl("button", "lx-gold-btn", "Recarregar o app");
      rb.type = "button";
      rb.addEventListener("click", function () { try { window.location.reload(); } catch (e) {} });
      bal.appendChild(rb);
      var anchor = lxFindAfterListAnchor();
      if (anchor && anchor.parentElement) anchor.parentElement.insertBefore(bal, anchor.nextSibling);
    } catch (e) {}
  }
  window.__lxImport = { scan: lxImportScan, scanSoon: lxImportScanSoon, watchdog: lxImportWatchdog, merge: lxNdMerge, ndState: lxNdState,
    dismissed: lxDismissedImport, dismissRender: lxImportDismissRender, notfoundRender: lxNotFoundRender,
    notfoundMarked: lxNotFoundMarked, notfoundRemoved: lxNotFoundRemoved,
    doubts: lxKindDoubts, bulkActive: function () { return LX_BULK_ACTIVE; }, isBusy: lxImportBusy,
    reviewGroups: lxReviewGroups, refresh: lxRefreshApp };
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxImportObs = new MutationObserver(function () { lxImportScanSoon(); });
      lxImportObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { lxImportScanSoon(); }, 1000); } catch (e) {}
  try { lxImportScan(); } catch (e) {}

  /* ---- Busca: título/capa abrem a prévia, Adicionar só adiciona (2026-12-09)
     Daniel: clicar no título ou na capa tem que abrir a telinha da obra;
     clicar em "Adicionar" não pode abrir a aba — já adiciona e dá o ok,
     para adicionar várias de uma vez sem voltar uma por uma. Na original,
     a capa e o "ver detalhes" já abrem a prévia, mas o título só alterna
     nome original/local (ou é texto morto). O envoltório de addFromSearch
     já resolve o tipo; aqui a camada: (1) o clique no título abre a prévia
     (clica no botão "Ver detalhes" da linha); (2) o clique em Adicionar
     arma a supressão: quando a telinha do item adicionado abrir, ela é
     fechada sozinha — o aviso "você adicionou" e o "No catálogo" ficam.
     Só vale para o Adicionar da lista de busca; na prévia, adicionar
     continua abrindo o item (lá ele já está vendo a obra). Diagnóstico:
     window.__lxSearch {arm, isArmed, closeDetail}.
     13ª rodada (2026-12-11, Dev Mode — busca ESTÁTICA, Opção A literal):
     a 12ª rodada escondia o detalhe e REABRIA a folha do zero (a raiz
     desmonta o AddSheet no onAdded e a camada reabre com key={sheetSession}
     + redigita a consulta): a folha renascia baixa e crescia em degraus —
     o "a tela diminui e volta" que o Daniel continuou vendo na #54. A
     Opção A literal cabe na camada, sem tocar no bundle: o clique em
     Adicionar é engolido na captura (o React nunca vê o clique, o onAdded
     nunca roda) e a camada adiciona ela mesma, com os MESMOS argumentos
     que o app mandaria (kind, imdbId, tvmazeId, displayTitle); a linha é
     marcada na hora ("✓ No catálogo") e o estado do app é invalidado por
     lxInvalidateAppState (o QueryClient achado pelas fibras, 6ª rodada) —
     sem ele, o item não apareceria na grade até o próximo refetch, porque
     o cache tem staleTime de 30 s e refetchOnWindowFocus desligado. Com a
     invalidação, o React refaz o getState e a própria linha vira "já está
     no seu catálogo" nativamente; a marca da camada é só o retorno imediato
     (e a varredura a reaplica se o React redesenhar a linha antes de a
     invalidação pousar). A folha, a consulta, os resultados e o scroll
     nunca se mexem; o detalhe só abre se o usuário tocar na linha depois
     (capa/título), como antes. Se a sugestão da linha não for resolvida
     (lista desalinhada, sem memória da busca), cai no caminho antigo (arma
     a supressão e deixa o React adicionar) — nunca se perde uma adição por
     causa da estática. Só vale para o Adicionar da LISTA de busca; na
     prévia e no cadastro manual, adicionar continua abrindo o item (e a
     12ª rodada continua valendo lá). Diagnóstico: window.__lxSearch
     {staticAdd, staticAdded, staticLast, staticSuggestions, remark} e
     window.__lxBr. */
  var LX_SUPPRESS_DETAIL_UNTIL = 0;
  var LX_SUPPRESS_CLOSED = false;
  var LX_SUPPRESS_SEEN = false;
  var LX_SEARCH_QUERY = "";
  var LX_SEARCH_KIND = "";
  var LX_SEARCH_LAST_TRY = 0;
  var LX_SEARCH_RESTORED = false;
  var LX_SEARCH_QUIET_TIMER = null;
  /* Dev Mode, 2026-12-10 — animação em segredo na busca (Opção A da
     análise): enquanto a classe lx-search-quiet está no body, o
     detalhe que abre ao adicionar nasce invisível (CSS acima) e os
     voos do herói são curto-circuitados — a tela da busca fica
     parada e só aparece o "✓ No catálogo". Liga em lxSearchArm()
     (clique em Adicionar) e desliga quando lxSearchRestore()
     conclui. 12ª rodada — o timer de segurança de 3 s NÃO vale
     enquanto o detalhe ainda nem apareceu: a adição é lenta (o
     envoltório de tipo verifica o tipo na rede e o insertFromSources
     busca OMDb/TVMaze), então o detalhe pode abrir bem depois dos
     3 s — e sem a classe ele nasceria visível e o voo de volta
     apareceria: o "pôster voa e volta" da build #53. A varredura
     (lxSearchSuppressCheck, a cada 400 ms) rearma a classe enquanto
     o detalhe não foi visto; a segurança de 3 s continua valendo
     DEPOIS que ele aparece (LX_SUPPRESS_SEEN): se o fechamento
     falhar, a classe sai e o detalhe aparece normalmente — a tela
     nunca fica "morta" com um detalhe invisível preso. Teto
     absoluto: a janela de supressão (30 s). */
  function lxSearchQuietOn() {
    try {
      if (LX_SEARCH_QUIET_TIMER) { try { clearTimeout(LX_SEARCH_QUIET_TIMER); } catch (e) {} LX_SEARCH_QUIET_TIMER = null; }
      if (document && document.body && document.body.classList) document.body.classList.add("lx-search-quiet");
      LX_SEARCH_QUIET_TIMER = setTimeout(function () { lxSearchQuietOff(); }, 3000);
    } catch (e) {}
  }
  function lxSearchQuietOff() {
    try {
      if (LX_SEARCH_QUIET_TIMER) { try { clearTimeout(LX_SEARCH_QUIET_TIMER); } catch (e) {} LX_SEARCH_QUIET_TIMER = null; }
      if (document && document.body && document.body.classList) document.body.classList.remove("lx-search-quiet");
    } catch (e) {}
  }
  function lxSearchRestoreDone() { LX_SEARCH_RESTORED = true; lxSearchQuietOff(); }
  function lxSearchRetypeQuery() {
    /* Devolve a pesquisa no campo da busca, pelo setter nativo
       (o React só lê o valor se ele passar pelo setter do
       prototype) + evento input, para a busca refazer com o
       cache (10 min) e os resultados voltarem na hora. */
    try {
      var inp = lxSearchInputEl();
      if (!inp || !LX_SEARCH_QUERY) return false;
      /* O setter nativo do prototype: sem ele, o React ignora a
         atribuição direta. A consulta do descritor pode lançar se
         HTMLInputElement não existir (ex.: mini-DOM dos testes):
         nesse caso cai para a atribuição direta, em vez de a
         redigitação falhar em silêncio. */
      var setter = null;
      try {
        var proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
        if (proto) setter = Object.getOwnPropertyDescriptor(proto, "value");
      } catch (e) { setter = null; }
      if (setter && setter.set) setter.set.call(inp, LX_SEARCH_QUERY);
      else inp.value = LX_SEARCH_QUERY;
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    } catch (e) { return false; }
  }
  function lxSearchInputEl() {
    /* O campo de busca DO ADDSHEET — não o filtro do catálogo.
       Provado na original (App.tsx:3106-3113, igual nas duas cópias):
       o input da busca tem placeholder "Ex.: Senhor dos Anéis, 2002"
       e aria-label "Nome do título". O placeholder "Buscar" NÃO
       existe nele: o único input com placeholder "Buscar ..." é o
       filtro do catálogo no menu ("Buscar no catálogo…", App.tsx
       1465-1468), que fica atrás da folha e quase sempre vazio. A
       versão anterior da camada procurava "Buscar" e por isso
       (a) lia a pesquisa errada (vazia) no clique em Adicionar e
       (b) achava que a busca "ainda estava lá" com a folha fechada
       — falso-positivo permanente. O aria-label não serve sozinho:
       o cadastro manual tem outro input com o mesmo "Nome do
       título" (App.tsx:3504), sem placeholder — só o placeholder
       "Ex.:" é único da busca. */
    try {
      if (!document.querySelectorAll) return null;
      var ins = document.querySelectorAll("input");
      for (var i = 0; i < ins.length; i++) {
        var ph = String((ins[i].getAttribute && ins[i].getAttribute("placeholder")) || "");
        if (ph.indexOf("Ex.:") === 0) return ins[i];
      }
    } catch (e) {}
    return null;
  }
  function lxSearchIsCatalogDetail(btn) {
    try {
      var el = btn, guard = 0, txt = "";
      while (el && guard < 10) { guard++; txt = String(el.textContent || ""); if (txt.indexOf("Adicionar ao catálogo") >= 0) return false; if (txt.indexOf("Assistir em breve") >= 0 || txt.indexOf("Adicionar a uma coleção") >= 0) return true; el = el.parentElement; }
    } catch (e) {}
    return false;
  }
  function lxSearchDetailPresent() {
    try {
      if (!document.querySelectorAll) return false;
      var btns = document.querySelectorAll('button[aria-label="Voltar"]');
      for (var i = 0; i < btns.length; i++) if (lxSearchIsCatalogDetail(btns[i])) return true;
    } catch (e) {}
    return false;
  }
  function lxCloseCatalogDetail() {
    try {
      if (!document.querySelectorAll) return false;
      var btns = document.querySelectorAll('button[aria-label="Voltar"]');
      var best = null, bestScore = -1;
      for (var i = 0; i < btns.length; i++) {
        if (!lxSearchIsCatalogDetail(btns[i])) continue;
        /* O Voltar certo é o da telinha do item: o ancestral dele tem
           "Adicionar a uma coleção". O Voltar da tela de busca (que
           voltaria para o menu) não tem esse ancestral — clicar nele
           era o que fechava a busca (run 43). Em dúvida, pega o
           ÚLTIMO Voltar de detalhe (o mais acima na tela). */
        var el = btns[i], guard = 0, score = 0;
        while (el && guard < 10) {
          guard++;
          var t = String(el.textContent || "");
          if (t.indexOf("Adicionar a uma coleção") >= 0) { score = 2; break; }
          if (t.indexOf("Assistir em breve") >= 0) score = 1;
          el = el.parentElement;
        }
        if (score >= bestScore) { best = btns[i]; bestScore = score; }
      }
      if (best) { best.click(); return true; }
    } catch (e) {}
    return false;
  }
  function lxSearchRestore() {
    /* Depois de fechar a telinha, a busca tem que continuar lá: se a
       tela de busca sumiu junto, reabre a busca e devolve a pesquisa.
       10ª rodada (2026-12-10) — a restauração das rodadas 43/44
       NUNCA funcionou, e essa é a causa raiz do "a busca some ao
       adicionar" pela terceira vez: ela clicava num botão com o
       texto "Buscar" — mas esse botão só existe DENTRO da folha de
       adicionar (a aba "Buscar" do AddSheet, App.tsx:3075); com a
       folha fechada (a raiz desmonta o AddSheet no onAdded, App.tsx:
       9653-9675, setAddKind(null) + openItem), não há botão nenhum
       com esse texto na tela do menu, o clique caía no vazio e o
       LX_SEARCH_RESTORED era marcado como feito mesmo sem reabrir
       nada. Agora a restauração reabre a folha pelo botão de
       adicionar da aba (lxOpenAddSheetForKind, o mesmo caminho que
       já funciona nos avisos da camada) e só marca como restaurado
       depois de o campo de busca existir e a pesquisa ter sido
       redigitada — com tentativas, porque a folha monta de forma
       assíncrona. */
    try {
      if (LX_SEARCH_RESTORED || !LX_SEARCH_QUERY) return;
      if (lxSearchInputEl()) { if (lxSearchRetypeQuery()) { lxSearchRestoreDone(); return; } }
      var kind = LX_SEARCH_KIND || lxCurrentTabKind() || "film";
      if (kind === "collections" || kind === "settings") kind = "film";
      var opened = false;
      try { opened = lxOpenAddSheetForKind(kind); } catch (e) { opened = false; }
      if (!opened) { lxSearchRestoreDone(); return; }
      var tries = 0;
      (function waitInput() {
        tries++;
        try {
          if (lxSearchInputEl()) { if (lxSearchRetypeQuery()) { lxSearchRestoreDone(); return; } }
        } catch (e) {}
        if (tries < 14) { try { setTimeout(waitInput, 250); } catch (e) { lxSearchRestoreDone(); } }
        else lxSearchRestoreDone();
      })();
    } catch (e) {}
  }
  function lxSearchSuppressCheck() {
    if (Date.now() > LX_SUPPRESS_DETAIL_UNTIL || LX_SUPPRESS_CLOSED) return;
    /* 12ª rodada (busca estática): enquanto o detalhe ainda não
       apareceu, rearma a classe a cada varredura — a adição lenta
       (rede: verificação de tipo + OMDb/TVMaze) pode levar bem mais
       que os 3 s do timer de segurança, e sem a classe o detalhe
       nasceria visível com o voo de volta. Depois que o detalhe
       aparece (LX_SUPPRESS_SEEN) NÃO rearma: se o fechamento
       falhar, a classe sai em até 3 s e o detalhe aparece. */
    if (!LX_SUPPRESS_SEEN) lxSearchQuietOn();
    /* A telinha abre DEPOIS do clique (a adição é assíncrona): nas
       primeiras passadas ela ainda não existe, e isso NÃO é motivo
       para desarmar — o run 44 desarmava aqui e a telinha abria
       depois, sem ninguém para fechá-la. Só desarma depois de já
       ter visto a telinha e ela ter sumido de verdade. */
    if (!lxSearchDetailPresent()) {
      if (LX_SUPPRESS_SEEN) { LX_SUPPRESS_CLOSED = true; lxSearchRestore(); }
      return;
    }
    LX_SUPPRESS_SEEN = true;
    if (Date.now() - LX_SEARCH_LAST_TRY < 120) return;
    LX_SEARCH_LAST_TRY = Date.now();
    lxCloseCatalogDetail();
  }
  function lxSearchArm() {
    /* Guarda a pesquisa e o tipo ANTES de a folha fechar, e arma a
       supressão do detalhe por 30 s. Chamado no clique em Adicionar
       — depois que a folha fecha, não há mais de onde ler. */
    try { var inp = lxSearchInputEl(); LX_SEARCH_QUERY = inp ? String(inp.value || "") : ""; } catch (e) { LX_SEARCH_QUERY = ""; }
    try {
      /* O tipo da folha: a aba ativa na navegação — cai para o
         título da folha ("Adicionar filme/série/anime") se a
         navegação não responder. */
      LX_SEARCH_KIND = lxCurrentTabKind() || "";
      if (!LX_SEARCH_KIND) {
        var heads = document.querySelectorAll ? document.querySelectorAll("h2") : [];
        for (var hi = 0; hi < heads.length; hi++) {
          var ht = String(heads[hi].textContent || "");
          if (ht.indexOf("Adicionar filme") >= 0) { LX_SEARCH_KIND = "film"; break; }
          if (ht.indexOf("Adicionar série") >= 0) { LX_SEARCH_KIND = "series"; break; }
          if (ht.indexOf("Adicionar anime") >= 0) { LX_SEARCH_KIND = "anime"; break; }
        }
      }
    } catch (e) { LX_SEARCH_KIND = ""; }
    LX_SUPPRESS_DETAIL_UNTIL = Date.now() + 30000;
    LX_SUPPRESS_CLOSED = false;
    LX_SUPPRESS_SEEN = false;
    LX_SEARCH_RESTORED = false;
    lxSearchQuietOn();
  }
  function lxSearchArmForSheetButton(t) {
    /* Prévia e cadastro manual (10ª rodada, análise profunda): os
       botões "Adicionar ao catálogo" (prévia, App.tsx:2239-2240, e
       cadastro manual, App.tsx:3537) e "Já está no seu catálogo —
       abrir" (prévia, App.tsx:2225) chamam o mesmo onAdded da raiz
       (desmontam a folha e abrem o detalhe) mas NÃO estão em
       li.tile-press — o listener antigo nunca armava a supressão
       neles, e a busca morria sem ninguém para restaurá-la. Esses
       botões não têm aria-label: identifica pelo texto. Só arma com
       a folha aberta (o campo de busca existe): no menu ou no
       detalhe não há botão com esse texto, e a guarda impede armar
       por engano. */
    try {
      if (!lxSearchInputEl()) return false;
      var b = t && t.closest ? t.closest("button") : null;
      if (!b) return false;
      var txt = String(b.textContent || "").trim();
      if (txt.indexOf("Adicionar ao catálogo") === 0 || txt.indexOf("Add to catalog") === 0 ||
          txt.indexOf("Já está no seu catálogo") === 0 || txt.indexOf("Already in your catalog") === 0) {
        lxSearchArm();
        return true;
      }
    } catch (e) {}
    return false;
  }
  /* ---- Busca estática, Opção A literal (13ª rodada, Dev Mode) ----
     Memória da última busca: o envoltório guarda as sugestões que a
     camada serviu (na ordem em que a folha as desenha), para o clique
     em Adicionar saber qual item adicionar sem perguntar ao React. A
     ordem é a da lista: a folha desenha f.map(...) sobre as sugestões
     (App.tsx, aba de busca), e o envoltório de dedupe garante que as
     duas fases (fast/refine) compartilham a mesma lista. */
  var LX_STATIC_LAST_SUGGESTIONS = [];
  var LX_STATIC_ADDED = {};
  var LX_STATIC_ADDED_ORDER = [];
  var LX_STATIC_LAST = null;
  var LX_STATIC_ADDED_CLASS = "flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-medium text-[var(--text)]";
  var LX_STATIC_ADD_CLASS = "flex shrink-0 items-center gap-1 rounded-full bg-[var(--gold)] px-3 py-1.5 text-[13px] font-semibold text-[#171205] disabled:opacity-50";
  var lxOrigSearchTitlesStatic = null;
  try {
    lxOrigSearchTitlesStatic = ACTIONS.searchTitles;
    if (typeof lxOrigSearchTitlesStatic === "function" && !ACTIONS.searchTitles.__lxStatic) {
      var lxWrappedSearchTitlesStatic = function (args) {
        return lxOrigSearchTitlesStatic(args).then(function (res) {
          try {
            var list = (res && Array.isArray(res.suggestions)) ? res.suggestions : [];
            LX_STATIC_LAST_SUGGESTIONS = list.slice();
          } catch (e) {}
          return res;
        });
      };
      lxWrappedSearchTitlesStatic.__lxStatic = true;
      ACTIONS.searchTitles = lxWrappedSearchTitlesStatic;
    }
  } catch (e) { /* sem a memória, a estática cai no caminho antigo */ }
  /* Título que a linha mostra (titleLocal quando há, senão o original)
     e o displayTitle que o app mandaria no add (kl, App.tsx: o
     titleLocal, ou null quando é igual ao original / anime). */
  function lxStaticDisplayTitle(sg) {
    try {
      if (sg && sg.kind !== "anime" && sg.titleLocal && String(sg.titleLocal).toLowerCase() !== String(sg.title || "").toLowerCase()) return sg.titleLocal;
    } catch (e) {}
    return sg ? sg.title : "";
  }
  function lxStaticKl(sg) {
    try {
      if (sg && sg.kind !== "anime" && sg.titleLocal && String(sg.titleLocal).toLowerCase() !== String(sg.title || "").toLowerCase()) return sg.titleLocal;
    } catch (e) {}
    return null;
  }
  function lxStaticRowTitle(row) {
    try {
      var btns = row.querySelectorAll ? row.querySelectorAll('button[aria-label^="Ver detalhes"]') : [];
      for (var i = 0; i < btns.length; i++) {
        var al = "";
        try { al = btns[i].getAttribute ? btns[i].getAttribute("aria-label") || "" : ""; } catch (e) { al = ""; }
        if (al.indexOf("Ver detalhes de ") === 0) return al.slice("Ver detalhes de ".length).trim();
      }
    } catch (e) {}
    return "";
  }
  function lxStaticRowYear(row) {
    try {
      var btns = row.querySelectorAll ? row.querySelectorAll('button[aria-label^="Ver detalhes"]') : [];
      for (var i = 0; i < btns.length; i++) {
        var tx = String(btns[i].textContent || "");
        var m = tx.match(/\b(19|20)\d{2}\b/);
        if (m) return Number(m[0]);
      }
    } catch (e) {}
    return null;
  }
  function lxStaticRowKey(title, year) {
    try { return lxFold(title) + "|" + (year === null || year === undefined ? "" : String(year)); } catch (e) { return ""; }
  }
  function lxStaticSuggestionForRow(row) {
    try {
      var list = LX_STATIC_LAST_SUGGESTIONS;
      if (!list || !list.length) return null;
      var rowTitle = lxStaticRowTitle(row);
      var rowYear = lxStaticRowYear(row);
      if (!rowTitle) return null;
      var rt = lxFold(rowTitle);
      function matches(sg) {
        if (!sg) return false;
        var okTitle = (sg.title && lxFold(sg.title) === rt) || (sg.titleLocal && lxFold(sg.titleLocal) === rt);
        if (!okTitle) return false;
        if (rowYear !== null && sg.year !== null && sg.year !== undefined && Number(sg.year) !== rowYear) return false;
        return true;
      }
      /* Primeiro o índice da linha na lista de resultados (a ordem é
         a mesma); se as fases desalinharam a lista, procura por
         título+ano — e só vale se for único. */
      var idx = -1;
      var parent = row.parentElement;
      if (parent && parent.children) {
        var n = 0;
        for (var i = 0; i < parent.children.length; i++) {
          var ch = parent.children[i];
          if (ch && ch.tagName === "LI" && String(ch.className || "").indexOf("tile-press") >= 0) {
            if (ch === row) { idx = n; break; }
            n++;
          }
        }
      }
      if (idx >= 0 && idx < list.length && matches(list[idx])) return list[idx];
      var found = null, count = 0;
      for (var j = 0; j < list.length; j++) { if (matches(list[j])) { found = list[j]; count++; } }
      if (count === 1) return found;
      return null;
    } catch (e) { return null; }
  }
  function lxStaticMarkButton(btn, label, added) {
    /* Marca o botão SEM trocar os filhos: só o valor do nó de texto
       (o React reconcilia os filhos e crachava quando o textContent
       apagava o ícone — ver lxSearchFixTags), a classe, o disabled e
       um atributo próprio. Ocupado ("Adicionando…") desativa o botão,
       como o app faz com a mutação pendente; adicionado ("✓ No
       catálogo") DEIXA o botão ativo — igual ao botão nativo "No
       catálogo", que abre a prévia ao toque. O React deixa quieto até
       redesenhar a linha; quando redesenha, a varredura reaplica pela
       chave. Sem nós de texto (mini-DOM dos testes), cai para textContent. */
    try {
      var nodes = lxTextNodesOf(btn);
      var done = false;
      for (var i = 0; i < nodes.length; i++) {
        var v = String(nodes[i].nodeValue || "");
        if (v.indexOf("Adicionar") >= 0 || v.indexOf("No catálogo") >= 0 || v.indexOf("Adicionando") >= 0) {
          try { nodes[i].nodeValue = label; done = true; } catch (e) {}
          break;
        }
      }
      if (!done) { try { btn.textContent = label; } catch (e) {} }
      try {
        var svgs = btn.querySelectorAll ? btn.querySelectorAll("svg") : [];
        for (var j = 0; j < svgs.length; j++) { try { if (svgs[j].style) svgs[j].style.display = added ? "none" : ""; } catch (e) {} }
      } catch (e) {}
      try { btn.disabled = !added; } catch (e) {}
      try {
        if (added) btn.setAttribute("data-lx-static-added", "1");
        else if (btn.removeAttribute) btn.removeAttribute("data-lx-static-added");
      } catch (e) {}
      try { if (added) btn.className = LX_STATIC_ADDED_CLASS; } catch (e) {}
    } catch (e) {}
  }
  function lxStaticRestoreButton(btn) {
    try {
      var nodes = lxTextNodesOf(btn);
      var done = false;
      for (var i = 0; i < nodes.length; i++) {
        var v = String(nodes[i].nodeValue || "");
        if (v.indexOf("Adicionando") >= 0 || v.indexOf("No catálogo") >= 0) {
          try { nodes[i].nodeValue = " Adicionar"; done = true; } catch (e) {}
          break;
        }
      }
      if (!done) { try { btn.textContent = " Adicionar"; } catch (e) {} }
      try {
        var svgs = btn.querySelectorAll ? btn.querySelectorAll("svg") : [];
        for (var j = 0; j < svgs.length; j++) { try { if (svgs[j].style) svgs[j].style.display = ""; } catch (e) {} }
      } catch (e) {}
      try { btn.disabled = false; } catch (e) {}
      try { if (btn.removeAttribute) btn.removeAttribute("data-lx-static-added"); } catch (e) {}
      try { btn.className = LX_STATIC_ADD_CLASS; } catch (e) {}
    } catch (e) {}
  }
  function lxStaticRemember(key, title, itemId) {
    try {
      if (!key) return;
      if (!(key in LX_STATIC_ADDED)) {
        LX_STATIC_ADDED_ORDER.push(key);
        if (LX_STATIC_ADDED_ORDER.length > 50) { var old = LX_STATIC_ADDED_ORDER.shift(); delete LX_STATIC_ADDED[old]; }
      }
      LX_STATIC_ADDED[key] = { at: Date.now(), title: title, itemId: itemId || null };
    } catch (e) {}
  }
  function lxStaticRemark() {
    /* Reaplica a marca nas linhas que a camada já adicionou, se o
       React as redesenhou antes de a invalidação pousar (a linha volta
       a mostrar "Adicionar" com o estado velho). Quando a linha já
       convergiu para o botão nativo ("já está no seu catálogo"), a
       chave sai do mapa — a marca da camada não é mais necessária.
       Chaves com mais de 120 s expiram (a folha já fechou). */
    try {
      if (!document.querySelectorAll) return;
      var keys = Object.keys(LX_STATIC_ADDED);
      if (!keys.length) return;
      var now = Date.now();
      for (var k = 0; k < keys.length; k++) {
        var ent = LX_STATIC_ADDED[keys[k]];
        if (!ent || now - ent.at > 120000) delete LX_STATIC_ADDED[keys[k]];
      }
      if (!Object.keys(LX_STATIC_ADDED).length) return;
      var rows = document.querySelectorAll("li.tile-press");
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i];
        var key = lxStaticRowKey(lxStaticRowTitle(row), lxStaticRowYear(row));
        if (!key || !(key in LX_STATIC_ADDED)) continue;
        var doneBtn = null, addBtn = null;
        try {
          var btns = row.querySelectorAll ? row.querySelectorAll("button") : [];
          for (var b = 0; b < btns.length; b++) {
            var al = "";
            try { al = btns[b].getAttribute ? btns[b].getAttribute("aria-label") || "" : ""; } catch (e) { al = ""; }
            if (al.indexOf("já está no seu catálogo") >= 0) doneBtn = btns[b];
            if (al.indexOf("Adicionar ") === 0) addBtn = btns[b];
          }
        } catch (e) {}
        if (doneBtn) { delete LX_STATIC_ADDED[key]; continue; }
        if (addBtn) lxStaticMarkButton(addBtn, " ✓ No catálogo", true);
      }
    } catch (e) {}
  }
  function lxStaticTryAdd(ev, row, addBtn) {
    /* O clique em Adicionar da lista de busca: engole o evento (o
       React nunca vê o clique — sem onAdded, sem desmontar a folha,
       sem abrir o detalhe) e adiciona pela camada, chamando a ação
       direto (lxCall vive num bloco da camada da Web e não está no
       alcance daqui; a chamada direta passa pelos mesmos envoltórios
       — tipo e classificação BR — que o transporte usaria). Devolve
       false quando a estática não se aplica — o ouvinte cai no caminho
       antigo (arma a supressão e deixa o React adicionar). */
    try {
      if (addBtn.getAttribute && addBtn.getAttribute("data-lx-static-added")) {
        var cover = row.querySelector ? row.querySelector('button[aria-label^="Ver detalhes"]') : null;
        if (cover) { try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {} cover.click(); }
        return true;
      }
      /* Ocupado (adição da camada em voo, ou o app com a mutação
         pendente): engole sem readicionar. */
      if (addBtn.disabled) return true;
      var sug = lxStaticSuggestionForRow(row);
      if (!sug) return false;
      try { ev.preventDefault(); ev.stopPropagation(); } catch (e) {}
      var key = lxStaticRowKey(lxStaticRowTitle(row), lxStaticRowYear(row));
      lxStaticMarkButton(addBtn, " Adicionando…", false);
      lxCallAddFromSearch({ kind: sug.kind, imdbId: sug.imdbId, tvmazeId: sug.tvmazeId, displayTitle: lxStaticKl(sug) })
        .then(function (res) {
          var item = res && res.item;
          lxStaticRemember(key, lxStaticDisplayTitle(sug), item && item.id);
          LX_STATIC_LAST = { at: Date.now(), key: key, itemId: item && item.id, ok: true };
          lxStaticMarkButton(addBtn, " ✓ No catálogo", true);
          try { lxInvalidateAppState(); } catch (e) {}
          try { lxStaticRemark(); } catch (e) {}
        })
        .catch(function (err) {
          LX_STATIC_LAST = { at: Date.now(), key: key, ok: false, error: String(err && err.message || err) };
          lxStaticRestoreButton(addBtn);
        });
      return true;
    } catch (e) { return false; }
  }
  function lxCallAddFromSearch(args) {
    try {
      var p = ACTIONS.addFromSearch(args);
      return (p && typeof p.then === "function") ? p : Promise.resolve(p);
    } catch (e) { return Promise.reject(e); }
  }
  /* ---- Classificação BR ao adicionar (13ª rodada, Dev Mode) ----
     Causa raiz: o item nasce com ageRatingBr null / ageRatingState null
     (newItem/finishInsert) e nada no fluxo de adição resolve a
     classificação — o TMDB/JustWatch só rodam no passe em lote da
     abertura (fillMissingBrRatings, até 30) ou pelo botão manual
     "Buscar classificação BR". Agora o onSuccess do add (busca e
     manual) dispara a busca em segundo plano, sem travar a abertura do
     detalhe: o selo aparece no detalhe já aberto pela invalidação (o
     detalhe rende o item do estado — App.tsx: o item vem de
     F.items.find(id) — o mesmo caminho do botão manual, que invalida
     depois de buscar). Para o lote, a Opção B como complemento: rajada
     de adições (importação em massa, filmografia) roda fillMissingBrRatings
     uma só vez ao fim, em vez de N buscas — detectada pela bandeira
     LX_BULK_ACTIVE ou por 3+ adições em 8 s.
     Ressalva OBRIGATÓRIA: a busca silenciosa NÃO carimba N/C (notfound)
     por falta de rede — usa a semântica do passe (não carimba nada
     quando null). Só carimba quando uma fonte responde com um valor;
     sem resposta, o selo fica para o passe da próxima abertura ou para
     o botão manual. Por isso NÃO se usa ACTIONS.fetchBrRating aqui
     (ela carimba notfound quando multiBrRating volta null). */
  var LX_BR_QUIET = { calls: 0, filled: 0, skipped: 0, fills: 0, last: null };
  var LX_BR_ADD_TIMES = [];
  var LX_BR_FILL_TIMER = null;
  var LX_BR_FILL_PENDING = false;
  function lxBrQuietFetch(itemId) {
    LX_BR_QUIET.calls++;
    try {
      var item = findItem(itemId);
      if (!item) { LX_BR_QUIET.skipped++; return; }
      /* Manual livre NUNCA recebe selo chutado (dev63). */
      if (item.manual) { LX_BR_QUIET.skipped++; return; }
      if (item.ageRatingBr !== null) { LX_BR_QUIET.skipped++; return; }
      multiBrRating(item).then(function (found) {
        if (found === null) {
          LX_BR_QUIET.last = { at: Date.now(), itemId: itemId, found: false };
          return;
        }
        try {
          item.ageRatingBr = found.rating;
          item.ageRatingState = "ok";
          lxBrMark(item, found.rating, found.source);
          saveDb();
        } catch (e) {}
        LX_BR_QUIET.filled++;
        LX_BR_QUIET.last = { at: Date.now(), itemId: itemId, found: true, rating: found.rating, source: found.source };
        try { lxInvalidateAppState(); } catch (e) {}
      }).catch(function () { /* sem rede: nada é carimbado */ });
    } catch (e) {}
  }
  function lxBrFillOnce() {
    try {
      LX_BR_QUIET.fills++;
      return Promise.resolve().then(function () { return ACTIONS.fillMissingBrRatings(); }).then(function () {
        try { lxInvalidateAppState(); } catch (e) {}
        return true;
      }).catch(function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }
  function lxBrFlush() {
    try {
      if (LX_BR_FILL_TIMER) { try { clearTimeout(LX_BR_FILL_TIMER); } catch (e) {} LX_BR_FILL_TIMER = null; }
      if (!LX_BR_FILL_PENDING) return Promise.resolve(false);
      LX_BR_FILL_PENDING = false;
      return lxBrFillOnce();
    } catch (e) { return Promise.resolve(false); }
  }
  function lxBrAfterAdd(itemId) {
    try {
      if (!itemId) return;
      /* Offline: classificação BR espera a internet voltar (o passe
         da abertura resolve) — sem tentativa de rede à toa. */
      try { if (lxOfflineNow()) return; } catch (e) {}
      var now = Date.now();
      LX_BR_ADD_TIMES.push(now);
      while (LX_BR_ADD_TIMES.length && now - LX_BR_ADD_TIMES[0] > 8000) LX_BR_ADD_TIMES.shift();
      var bulk = false;
      try { bulk = !!LX_BULK_ACTIVE; } catch (e) { bulk = false; }
      if (!bulk && LX_BR_ADD_TIMES.length >= 3) bulk = true;
      if (bulk) {
        LX_BR_FILL_PENDING = true;
        if (LX_BR_FILL_TIMER) { try { clearTimeout(LX_BR_FILL_TIMER); } catch (e) {} LX_BR_FILL_TIMER = null; }
        LX_BR_FILL_TIMER = setTimeout(function () {
          LX_BR_FILL_TIMER = null; LX_BR_FILL_PENDING = false;
          lxBrFillOnce();
        }, 5000);
        return;
      }
      lxBrQuietFetch(itemId);
    } catch (e) {}
  }
  var lxOrigAddFromSearchBr = null;
  try {
    lxOrigAddFromSearchBr = ACTIONS.addFromSearch;
    if (typeof lxOrigAddFromSearchBr === "function" && !ACTIONS.addFromSearch.__lxBr) {
      var lxWrappedAddFromSearchBr = function (args) {
        return Promise.resolve().then(function () { return lxOrigAddFromSearchBr(args); }).then(function (res) {
          try { if (res && res.item && res.item.id) lxBrAfterAdd(res.item.id); } catch (e) {}
          return res;
        });
      };
      lxWrappedAddFromSearchBr.__lxBr = true;
      ACTIONS.addFromSearch = lxWrappedAddFromSearchBr;
    }
  } catch (e) { /* sem o envoltório, o selo fica para o passe da abertura */ }
  var lxOrigAddManualBr = null;
  try {
    lxOrigAddManualBr = ACTIONS.addManual;
    if (typeof lxOrigAddManualBr === "function" && !ACTIONS.addManual.__lxBr) {
      var lxWrappedAddManualBr = function (args) {
        /* Manual livre (dev63): adicionar à mão não dispara busca
           de classificação — selo só pela mão da pessoa. */
        return lxOrigAddManualBr(args);
      };
      lxWrappedAddManualBr.__lxBr = true;
      ACTIONS.addManual = lxWrappedAddManualBr;
    }
  } catch (e) { /* sem o envoltório, o selo fica para o passe da abertura */ }
  window.__lxBr = { quiet: lxBrQuietFetch, afterAdd: lxBrAfterAdd, flush: lxBrFlush, fillOnce: lxBrFillOnce,
    counts: function () { return LX_BR_QUIET; }, pendingFill: function () { return LX_BR_FILL_PENDING; },
    resetWindow: function () { try { LX_BR_ADD_TIMES.length = 0; } catch (e) {} } };
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("click", function (ev) {
        try {
          var t = ev.target;
          if (!t || !t.closest) return;
          if (lxSearchArmForSheetButton(t)) return;
          var row = t.closest("li.tile-press");
          if (!row) return;
          var addBtn = t.closest('button[aria-label^="Adicionar "]');
          if (addBtn) {
            /* 13ª rodada — busca estática (Opção A): a camada adiciona
               e engole o clique; só cai no caminho antigo quando a
               estática não resolve a sugestão da linha. */
            if (lxStaticTryAdd(ev, row, addBtn)) return;
            lxSearchArm();
            return;
          }
          if (t.closest('button[aria-label^="Ver detalhes"]')) return;
          if (t.closest('button[aria-label*="catálogo"]')) return;
          var cover = row.querySelector ? row.querySelector('button[aria-label^="Ver detalhes"]') : null;
          if (cover) { ev.preventDefault(); ev.stopPropagation(); cover.click(); }
        } catch (e) { /* a linha segue como a original */ }
      }, true);
    }
  } catch (e) {}
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxSearchObs = new MutationObserver(function () { lxSoon("search", lxSearchSuppressCheck, 120); });
      lxSearchObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { lxSearchSuppressCheck(); lxSearchFixTags(); lxStaticRemark(); }, 400); } catch (e) {}
  window.__lxSearch = { arm: function () { LX_SUPPRESS_DETAIL_UNTIL = Date.now() + 30000; LX_SUPPRESS_CLOSED = false; LX_SUPPRESS_SEEN = false; LX_SEARCH_RESTORED = false; lxSearchQuietOn(); },
    suppressCheck: lxSearchSuppressCheck, seenDetail: function () { return LX_SUPPRESS_SEEN; },
    isArmed: function () { return Date.now() <= LX_SUPPRESS_DETAIL_UNTIL && !LX_SUPPRESS_CLOSED; },
    quiet: function () { try { return !!(document && document.body && document.body.classList && document.body.classList.contains("lx-search-quiet")); } catch (e) { return false; } },
    closeDetail: lxCloseCatalogDetail, isCatalogDetail: lxSearchIsCatalogDetail, detailPresent: lxSearchDetailPresent,
    fixTags: lxSearchFixTags, setTrueKind: lxSearchTrueKindPut, restore: lxSearchRestore, retype: lxSearchRetypeQuery,
    query: function () { return LX_SEARCH_QUERY; }, kind: function () { return LX_SEARCH_KIND; },
    trueKinds: function () { return LX_SEARCH_TRUE_KIND; },
    staticAdd: lxStaticTryAdd, staticAdded: function () { return LX_STATIC_ADDED; },
    staticLast: function () { return LX_STATIC_LAST; },
    staticSuggestions: function () { return LX_STATIC_LAST_SUGGESTIONS; },
    remark: lxStaticRemark, markButton: lxStaticMarkButton, restoreButton: lxStaticRestoreButton }; 

  /* ---- Notificações de cima: 1,5 s, listrinha dourada, entrada e saída fluidas (2026-12-09)
     Daniel: em vez de 6 segundos, 1 no máximo, com uma transiçãozinha
     de vir e uma de ir embora — até quando ele clicar no xzinho; na
     5ª rodada ele achou 1 s rápido demais e pediu 1,5 s. A original
     some aos 6 s sem transição (o timer vive no efeito do app, fora do
     alcance da camada). A camada: observa o aviso, dá a entrada suave
     (0,35 s), põe uma listrinha dourada que diminui de fora para dentro
     como um contador, e aos 1,5 s faz a saída suave (0,35 s) e o esconde —
     o app continua com o timer dele (6 s) e com a ação que o aviso faria
     ao sumir; só a parte visível encurta. O xzinho intercepta o clique,
     anima a saída e só então deixa o clique chegar ao app. Avisos de
     trabalho em andamento (barra de progresso) e o do backup pronto não
     encurtam: eles esperam o trabalho ou o toque do Daniel. Se o app
     reutilizar o mesmo banner para outro aviso (ou repetir o mesmo
     texto), o temporizador e a barrinha recomeçam — o segundo aviso não
     herda o fim do primeiro. E um aviso já escondido NÃO volta: antes,
     a varredura o tratava como novo e ele piscava (sumia e reaparecia).
     O aviso do app já nasce em cima (fixed top-0); o aviso da camada
     (lx-lp-toast, do toque longo) também vai para cima agora — antes
     ele nascia embaixo e a notificação aparecia ora em cima, ora
     embaixo. Diagnóstico: window.__lxToast {durationMs, ...}. */
  var LX_TOAST_MS = 2500;
  var LX_TOAST_OUT_MS = 350;
  /* Duração da notificação em Ajustes (9ª rodada, 2026-12-10): a
     barrinha/slider vai de 0,5 s a 4 s, só nestes passos — 0,5 / 1 /
     1,5 / 2 / 2,5 / 3 / 4 s (não há 3,5). O valor fica guardado no
     store da camada (toastDurationMs) e vale no temporizador E na
     barrinha dourada (a animação dela é posta em linha, com a mesma
     duração). Sem valor guardado — ou com um inválido — vale 2,5 s. */
  var LX_TOAST_DURATIONS = [500, 1000, 1500, 2000, 2500, 3000, 4000];
  function lxToastDurationMs() {
    var n = NaN;
    try { n = Number(lxWebGet("toastDurationMs")); } catch (e) {}
    if (LX_TOAST_DURATIONS.indexOf(n) >= 0) return n;
    return LX_TOAST_MS;
  }
  /* Abertura sem notificação (9ª rodada, 2026-12-10): o app restaura
     o trabalho guardado ao abrir (listJobs → aviso de importação
     pausada) e, com o backup "Ao abrir o app", o aviso de backup
     devido — os dois já nascem montados com a tela, sem nenhum evento
     novo. A varredura tratava esse aviso de abertura como aviso novo
     (animação de entrada, reancoragem, temporizador de 2,5 s), e era
     ele que o Daniel via ao abrir o app. A supressão é só para os
     textos de estado retomado (provados no bundle: a importação
     pausada, a busca pronta/importação concluída de um trabalho
     guardado e o backup devido): um aviso de trabalho em andamento
     ("Procurando títulos…") ou um aviso novo qualquer continua com
     o tratamento normal, mesmo na abertura — ele só nasce de algo
     que o usuário fez na sessão. Um aviso retomado, visto pela
     primeira vez antes do primeiro gesto — ou dentro de 2,5 s da
     abertura — some na hora, sem animação, sem barrinha e sem
     temporizador. O trabalho não é apagado: o aviso volta quando o
     app o remontar (um elemento novo, depois da abertura — ex.: ao
     fechar a tela de adicionar), e o toque nele retoma a importação
     como antes. */
  var LX_TOAST_BOOT_AT = Date.now();
  var LX_TOAST_BOOT_MS = 2500;
  var LX_TOAST_GESTURE = false;
  var LX_TOAST_BOOT_SUPPRESSED = null;
  var LX_TOAST_BOOT_TEXTS = [/Importação pausada em/i, /Uma importação espera a sua revisão/i,
    /Import paused at/i, /An import is waiting for your review/i,
    /Busca pronta: .* títulos encontrados/i, /Search ready: .* titles found/i,
    /Importação concluída:/i, /Import finished:/i,
    /Backup automático pronto para enviar/i, /Automatic backup is ready to send/i];
  function lxToastIsBootNotice(txt) {
    for (var i = 0; i < LX_TOAST_BOOT_TEXTS.length; i++) { if (LX_TOAST_BOOT_TEXTS[i].test(txt)) return true; }
    return false;
  }
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      var lxToastGesture = function () { LX_TOAST_GESTURE = true; };
      document.addEventListener("pointerdown", lxToastGesture, true);
      document.addEventListener("click", lxToastGesture, true);
    }
  } catch (e) {}
  var LX_TOAST_PASS = false;
  var LX_TOAST_EL = null;
  var LX_TOAST_TIMER = null;
  var LX_TOAST_HIDE_TIMER = null;
  var LX_TOAST_TEXT = null;
  var LX_TOAST_BAR = null;
  var LX_TOAST_HIDDEN = false;
  function lxToastCss() {
    try {
      if (document.getElementById && document.getElementById("lx-toast-css")) return;
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.id = "lx-toast-css";
      st.textContent = "@keyframes lxToastIn{from{opacity:0;transform:translateY(24px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}"
        + "@keyframes lxToastBar{from{width:100%}to{width:0}}"
        + ".lx-toast-anim{position:relative;animation:lxToastIn .35s cubic-bezier(.22,1,.36,1) both}"
        + ".lx-toast-bar{position:absolute;left:12px;right:12px;bottom:0;height:3px;border-radius:999px;background:#D4A94E;animation:lxToastBar 2.5s linear both;pointer-events:none}"
        + ".lx-toast-out{opacity:0 !important;transform:translateY(14px) scale(.985) !important;transition:opacity .35s cubic-bezier(.22,1,.36,1),transform .35s cubic-bezier(.22,1,.36,1) !important;pointer-events:none !important}"
        /* Aviso embaixo, acima da tab bar (2026-12-10, 6ª rodada —
           pesquisa de design: em cima ele competia com a barra de
           status/notch, cobria o cabeçalho e ficava longe do polegar;
           embaixo, ancorado acima da navegação, não cobre a tab bar
           nem atrapalha o uso — é só um aviso suave, de 2,5 s, que
           sai com um swipe para baixo ou para o lado).
           8ª rodada: a posição agora vai em estilo inline por
           lxToastPlace (a classe fica só como rede de segurança),
           porque a posição por classe + variável caía para auto
           quando a variável falhava. */
        + ".lx-toast-bottom{top:auto !important;bottom:calc(var(--lx-toast-bottom,78px) + env(safe-area-inset-bottom,0px)) !important;left:12px !important;right:12px !important;border-radius:16px !important}";
      document.head.appendChild(st);
    } catch (e) {}
  }
  function lxToastFindBanner(fromEl) {
    try {
      var el = fromEl, guard = 0;
      while (el && guard < 8) {
        var cls = String(el.className || "");
        if (cls.indexOf("view-enter") >= 0 && cls.indexOf("fixed") >= 0 && cls.indexOf("top-0") >= 0) return el;
        el = el.parentElement; guard++;
      }
      /* Sem o botão de dispensar não há banner para achar — a varredura
         antiga listava TODAS as divs do documento a cada mutação (e
         durante a digitação na busca, isso era a cada tecla). */
    } catch (e) {}
    return null;
  }
  function lxToastShouldShorten(banner) {
    try {
      var txt = String(banner.textContent || "");
      if (/backup/i.test(txt)) return false;
      if (banner.querySelectorAll) {
        var bars = banner.querySelectorAll('[role="progressbar"]');
        if (bars && bars.length) return false;
        var dots = banner.querySelectorAll(".animate-pulse");
        if (dots && dots.length) return false;
      }
      if (banner.querySelector) {
        var x = banner.querySelector('button[aria-label="Dispensar aviso"]') || banner.querySelector('button[aria-label="Dismiss notice"]');
        if (!x) return false;
      }
      return true;
    } catch (e) { return false; }
  }
  function lxToastHideVisual(banner) {
    try {
      if (!banner) return;
      var cls = String(banner.className || "");
      if (cls.indexOf("lx-toast-out") < 0) banner.className = cls + " lx-toast-out";
      /* Aviso já escondido: a varredura não pode tratá-lo como aviso
         novo e trazê-lo de volta (2026-12-09, 5ª rodada — a piscada:
         sumia aos 1,5 s e reaparecia no escaneamento seguinte, porque
         o guarda da varredura só deixava passar quem NÃO tinha a
         saída — e o aviso escondido tinha). */
      if (banner === LX_TOAST_EL) LX_TOAST_HIDDEN = true;
      if (LX_TOAST_HIDE_TIMER) { clearTimeout(LX_TOAST_HIDE_TIMER); LX_TOAST_HIDE_TIMER = null; }
      LX_TOAST_HIDE_TIMER = setTimeout(function () { try { banner.style.visibility = "hidden"; } catch (e) {} }, LX_TOAST_OUT_MS);
    } catch (e) {}
  }
  /* Âncora da notificação (8ª rodada, 2026-12-10) — reescrita.
     O que o repro provou (harness com layout fiel, /tmp/lx8):
     - A âncora antiga era "determinística" só no papel: media a barra
       com elementFromPoint num único pixel (vw/2, vh-4) e varria
       "body *" — o que estivesse por cima naquele instante (overlay,
       lençol, o próprio aviso) decidia a âncora; e a varredura só
       media UMA vez por aviso (o guarda de "mesmo aviso, mesmo texto"
       voltava cedo), então a âncora congelava na primeira medida e
       nunca acompanhava a troca de tela.
     - Avisos SEM botão de dispensar (os de trabalho em andamento:
       "Procurando títulos…", "Adicionando ao catálogo…", "Buscando…")
       nunca eram movidos: a varredura voltava cedo sem o botão e o
       aviso ficava no top-0 original.
     - A posição dependia de classe + variável customizada: com a
       variável inválida, o bottom caía para auto e o aviso ia para a
       posição estática no fluxo da página (abaixo da dobra).
     Correção da âncora (revisão da 8ª rodada): no código real da
     original NÃO existe barra fixa dentro da ficha — as únicas barras
     "fixed inset-x-0 bottom-0" são a navegação principal e a barra do
     SuggestionPreview ("Adicionar ao catálogo"). O modelo de "barra
     da ficha" da 6ª/7ª rodada não existe no app. Por isso a âncora
     não procura mais uma barra por nome: entre TODAS as barras fixas
     visíveis no rodapé, vale a MAIS ALTA — é a que o usuário vê por
     cima (nav 64 no menu; barra da prévia quando ela está aberta).
     Sem elementFromPoint e sem varrer o documento; sem cache; com
     trava entre 56 e 100 px. E a posição vai em estilo inline (não
     em classe/variável), reancorada a cada varredura — nunca congela. */
  function lxToastBarHeight() {
    function clampBar(h) { return Math.max(56, Math.min(100, h)); }
    try {
      var vh = window.innerHeight || 0;
      var els = document.querySelectorAll ? document.querySelectorAll(".fixed.inset-x-0.bottom-0") : [];
      var cands = [];
      for (var i = 0; i < els.length; i++) cands.push(els[i]);
      /* A navegação principal é a barra canônica do rodapé: entra
         também pelo aria-label, para a âncora não depender só das
         classes dela. */
      try {
        var nav = document.querySelector ? document.querySelector('nav[aria-label="Navegação principal"]') : null;
        if (nav && cands.indexOf(nav) < 0) cands.push(nav);
      } catch (e) {}
      var tallest = null;
      for (var j = 0; j < cands.length; j++) {
        var r = null;
        try { r = cands[j] && cands[j].getBoundingClientRect ? cands[j].getBoundingClientRect() : null; } catch (e) {}
        if (!r) continue;
        if (r.height >= 30 && r.height <= 140 && r.bottom >= vh - 2 && r.width > 0) {
          if (tallest === null || r.height > tallest) tallest = r.height;
        }
      }
      if (tallest !== null) return clampBar(tallest);
      return 64;
    } catch (e) { return 64; }
  }
  /* Posição em estilo inline (8ª rodada): top:auto + bottom em px,
     sem depender de classe nem de variável customizada — estilo inline
     sobrevive ao redesenho do React (o app não tem prop style no
     banner) e não cai para auto se uma variável falhar. */
  function lxToastPlace(el) {
    try {
      if (!el || !el.style) return;
      var h = lxToastBarHeight();
      el.style.position = "fixed";
      el.style.top = "auto";
      el.style.bottom = (h + 14) + "px";
      el.style.left = "12px";
      el.style.right = "12px";
    } catch (e) {}
  }
  /* Reancora a cada varredura, mesmo para o mesmo aviso com o mesmo
     texto: a âncora acompanha a tela que o usuário está vendo agora,
     nunca congela na primeira medida. */
  function lxToastReanchor() {
    try {
      /* Um aviso escondido (o da abertura, suprimido, ou um já
         encerrado pelo temporizador) não é reancorado: ele fica
         exatamente como o app o deixou, só invisível. */
      if (LX_TOAST_EL && LX_TOAST_EL.parentElement && !LX_TOAST_HIDDEN) lxToastPlace(LX_TOAST_EL);
      var lp = document.querySelector ? document.querySelector(".lx-lp-toast") : null;
      if (lp) lxToastPlace(lp);
    } catch (e) {}
  }
  /* ---- Navegação dos avisos (8ª rodada): toda notificação é
     clicável e leva para o que ela anuncia. O aviso do app já tem um
     botão onTap na maioria dos casos (o texto é um <button>); quando
     não tem (avisos de trabalho em andamento, texto em <p>), a camada
     resolve o destino pelo texto. O aviso da camada (lx-lp-toast)
     nasce com o destino guardado no elemento. */
  var LX_TOAST_TABS = {
    film: ["Filmes", "Movies"], series: ["Séries", "TV Shows", "Shows"],
    anime: ["Animes", "Anime"], collections: ["Coleções", "Collections"],
    settings: ["Ajustes", "Settings"]
  };
  function lxGotoTab(tab) {
    try {
      var labels = LX_TOAST_TABS[tab] || [tab];
      var nav = document.querySelector ? document.querySelector('nav[aria-label="Navegação principal"]') : null;
      var scope = nav || document;
      for (var i = 0; i < labels.length; i++) {
        var b = null;
        try { b = scope.querySelector ? scope.querySelector('button[aria-label="' + labels[i] + '"]') : null; } catch (e) {}
        if (b) { try { b.click(); return true; } catch (e) { return false; } }
      }
    } catch (e) {}
    return false;
  }
  function lxCurrentTabKind() {
    try {
      var nav = document.querySelector ? document.querySelector('nav[aria-label="Navegação principal"]') : null;
      var scope = nav || document;
      var pressed = scope.querySelector ? scope.querySelector('button[aria-pressed="true"]') : null;
      if (!pressed) return null;
      var lab = String(pressed.getAttribute ? pressed.getAttribute("aria-label") || "" : "");
      if (/Filmes|Movies/i.test(lab)) return "film";
      if (/Séries|TV Shows|Shows/i.test(lab)) return "series";
      if (/Animes|Anime/i.test(lab)) return "anime";
      if (/Coleç|Collections/i.test(lab)) return "collections";
      if (/Ajustes|Settings/i.test(lab)) return "settings";
    } catch (e) {}
    return null;
  }
  function lxOpenAddSheetForKind(kind) {
    try {
      var labels = { film: ["Adicionar filme", "Add filme"], series: ["Adicionar série", "Add série"], anime: ["Adicionar anime", "Add anime"] }[kind] || [];
      for (var i = 0; i < labels.length; i++) {
        var b = document.querySelector ? document.querySelector('button[aria-label="' + labels[i] + '"]') : null;
        if (b) { try { b.click(); return true; } catch (e) { return false; } }
      }
      /* Sem botão de adicionar nesta tela (ex.: Coleções/Ajustes):
         vai para a aba do tipo e tenta de novo. */
      if (kind && lxGotoTab(kind)) {
        setTimeout(function () { try { lxOpenAddSheetForKind(kind); } catch (e) {} }, 400);
        return true;
      }
    } catch (e) {}
    return false;
  }
  function lxOpenTileByTitle(title, year, kind) {
    /* Abre a ficha do título clicando no cartão dele. Procura na aba
       atual; se não achar, passa pelas abas de tipo em sequência
       (o tipo guardado nem sempre está certo — ex.: obra de uma
       filmografia sem kind — então não confia num só palpite). */
    try {
      var order = [];
      if (kind) order.push(kind);
      ["film", "series", "anime"].forEach(function (k) { if (order.indexOf(k) < 0) order.push(k); });
      function findHere() {
        var tiles = document.querySelectorAll ? document.querySelectorAll("button.tile-press") : [];
        for (var i = 0; i < tiles.length; i++) {
          var al = String(tiles[i].getAttribute ? tiles[i].getAttribute("aria-label") || "" : "");
          if (al.indexOf(title) === 0 && (!year || al.indexOf(String(year)) >= 0)) {
            try { tiles[i].click(); return true; } catch (e) { return false; }
          }
        }
        return false;
      }
      if (findHere()) return true;
      var idx = 0;
      (function next() {
        if (idx >= order.length) return;
        var k = order[idx++];
        if (lxGotoTab(k)) setTimeout(function () { try { if (!findHere()) next(); } catch (e) {} }, 400);
        else next();
      })();
      return true;
    } catch (e) {}
    return false;
  }
  /* Destino de um aviso da camada, guardado no elemento em __lxTarget:
     {tab} (ir para a aba), {item:{title,year,kind}} (abrir a ficha),
     {sheet:'add', kind} (abrir a tela de adicionar/importar). */
  function lxToastGoTo(target) {
    try {
      if (!target) return false;
      if (target.item) {
        var it = target.item;
        return lxOpenTileByTitle(it.title, it.year, it.kind);
      }
      if (target.sheet === "add") {
        var k = target.kind || lxCurrentTabKind() || "film";
        if (k === "collections" || k === "settings") k = "film";
        return lxOpenAddSheetForKind(k);
      }
      if (target.tab) return lxGotoTab(target.tab);
    } catch (e) {}
    return false;
  }
  function lxToastTargetFromText(txt) {
    try {
      var t = String(txt || "");
      if (/backup/i.test(t)) return { tab: "settings" };
      if (/importa|busca pronta|procurando|adicionando|revis/i.test(t)) return { sheet: "add" };
    } catch (e) {}
    return null;
  }
  function lxToastSwipe(banner) {
    /* Dispensar com swipe para baixo ou para o lado (o xzinho
       continua valendo): o aviso é um aviso, não uma interrupção.
       Um swipe marca a hora, para o toque não virar navegação. */
    try {
      if (!banner || banner.__lxSwipe || !banner.addEventListener) return;
      banner.__lxSwipe = true;
      var sx = 0, sy = 0;
      banner.addEventListener("touchstart", function (ev) {
        try { var t = ev.touches && ev.touches[0]; if (t) { sx = t.clientX; sy = t.clientY; } } catch (e) {}
      }, { passive: true });
      banner.addEventListener("touchend", function (ev) {
        try {
          var t = ev.changedTouches && ev.changedTouches[0];
          if (!t) return;
          var dx = t.clientX - sx, dy = t.clientY - sy;
          if (dy > 40 || Math.abs(dx) > 60) {
            try { banner.__lxSwipedAt = Date.now(); } catch (e) {}
            lxToastHideVisual(banner);
            var x = banner.querySelector ? banner.querySelector('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]') : null;
            if (x) setTimeout(function () { LX_TOAST_PASS = true; try { x.click(); } catch (e) {} setTimeout(function () { LX_TOAST_PASS = false; }, 100); }, LX_TOAST_OUT_MS);
          }
        } catch (e) {}
      }, { passive: true });
    } catch (e) {}
  }
  function lxToastClick(banner) {
    /* Toque no aviso leva para o que ele anuncia (8ª rodada — antes
       o aviso só notificava: o texto do app já é um botão onTap na
       maioria dos casos, mas a camada nunca ligava o toque a nada, e
       os avisos de trabalho em andamento nem botão têm).
       Cuidado com o loop: o clique num botão interno borbulha para o
       banner — se o listener do banner clicasse no botão de novo, o
       clique voltaria para cá para sempre. Por isso o listener do
       banner NUNCA clica em botão: quando o toque cai num botão, o
       destino é do próprio botão (o onTap do app) e a camada só some
       com o aviso; só quando o toque cai no corpo do aviso (texto
       em <p>, sem botão) é que a camada resolve o destino pelo
       texto. O xzinho continua com o tratamento próprio (não cai
       aqui: o clique nele é parado na fase de captura) e um swipe
       recente não navega. */
    try {
      if (!banner || banner.__lxClick || !banner.addEventListener) return;
      banner.__lxClick = true;
      banner.addEventListener("click", function (ev) {
        try {
          if (LX_TOAST_PASS) return;
          var sw = 0;
          try { sw = banner.__lxSwipedAt || 0; } catch (e) {}
          if (sw && Date.now() - sw < 400) return;
          var t = ev.target;
          if (t && t.closest) {
            var x = t.closest('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]');
            if (x) return;
            var innerBtn = t.closest("button");
            if (innerBtn) {
              lxToastHideVisual(banner);
              return;
            }
          }
          var tgt = lxToastTargetFromText(String(banner.textContent || ""));
          var done = false;
          if (tgt) done = lxToastGoTo(tgt);
          lxToastHideVisual(banner);
          if (!done) {
            var xb = banner.querySelector ? banner.querySelector('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]') : null;
            if (xb) setTimeout(function () { LX_TOAST_PASS = true; try { xb.click(); } catch (e) {} setTimeout(function () { LX_TOAST_PASS = false; }, 100); }, LX_TOAST_OUT_MS);
          }
        } catch (e) { /* o aviso segue como a original */ }
      });
    } catch (e) {}
  }
  function lxToastScan() {
    try {
      lxToastCss();
      /* Reancora sempre, mesmo para o mesmo aviso: a âncora acompanha
         a tela atual (8ª rodada). */
      lxToastReanchor();
      /* O banner é achado pelo botão de dispensar quando existe — e,
         sem ele (avisos de trabalho em andamento, que não têm botão),
         pela própria estrutura: div.view-enter.fixed.top-0 na raiz.
         Sem isso, os avisos de importação/busca ficavam no top-0. */
      var xBtn = null;
      try {
        if (document.querySelector) xBtn = document.querySelector('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]');
      } catch (e) { xBtn = null; }
      var banner = null;
      if (xBtn) banner = lxToastFindBanner(xBtn);
      if (!banner) {
        try {
          if (document.querySelector) banner = document.querySelector(".view-enter.fixed.top-0");
        } catch (e) { banner = null; }
      }
      if (!banner) { LX_TOAST_EL = null; LX_TOAST_TEXT = null; LX_TOAST_BAR = null; LX_TOAST_HIDDEN = false; return; }
      var txt = String(banner.textContent || "");
      if (banner === LX_TOAST_EL && txt === LX_TOAST_TEXT && String(banner.className || "").indexOf("lx-toast-out") < 0) return;
      /* O mesmo aviso, já escondido: fica escondido até o app tirá-lo
         (ou trocar o texto / montar outro banner). Sem isto, cada
         varredura (700 ms) e cada mutação o traziam de volta. */
      if (banner === LX_TOAST_EL && txt === LX_TOAST_TEXT && LX_TOAST_HIDDEN) return;
      /* Aviso que já nasce com o app (9ª rodada — ver LX_TOAST_BOOT_AT
         acima): estado retomado na abertura, não um aviso novo. Some
         na hora, sem animação e sem temporizador; o guarda de
         "escondido" acima impede que as varreduras seguintes o
         tragam de volta. */
      var lxToastIsNew = !(banner === LX_TOAST_EL && txt === LX_TOAST_TEXT);
      if (lxToastIsNew && lxToastIsBootNotice(txt) && (!LX_TOAST_GESTURE || Date.now() - LX_TOAST_BOOT_AT < LX_TOAST_BOOT_MS)) {
        if (LX_TOAST_TIMER) { clearTimeout(LX_TOAST_TIMER); LX_TOAST_TIMER = null; }
        if (LX_TOAST_HIDE_TIMER) { clearTimeout(LX_TOAST_HIDE_TIMER); LX_TOAST_HIDE_TIMER = null; }
        LX_TOAST_EL = banner;
        LX_TOAST_TEXT = txt;
        LX_TOAST_HIDDEN = true;
        LX_TOAST_BAR = null;
        LX_TOAST_BOOT_SUPPRESSED = { text: txt, at: Date.now() };
        try { banner.style.visibility = "hidden"; } catch (e) {}
        return;
      }
      /* Aviso novo — ou o mesmo nó com outro texto (o app reutiliza
         o banner), ou o mesmo texto depois de já ter saído: o segundo
         aviso herdava o temporizador e a barra do primeiro e sumia
         antes dos 2,5 s. Recomeça tudo: cancela o esconder pendente,
         tira a saída, recria a barrinha (a animação recomeça) e
         arma 2,5 s. */
      if (LX_TOAST_TIMER) { clearTimeout(LX_TOAST_TIMER); LX_TOAST_TIMER = null; }
      if (LX_TOAST_HIDE_TIMER) { clearTimeout(LX_TOAST_HIDE_TIMER); LX_TOAST_HIDE_TIMER = null; }
      if (banner !== LX_TOAST_EL) LX_TOAST_EL = banner;
      LX_TOAST_TEXT = txt;
      LX_TOAST_HIDDEN = false;
      try {
        var cls = String(banner.className || "");
        if (cls.indexOf("lx-toast-anim") < 0) banner.className = cls + " lx-toast-anim";
        banner.className = String(banner.className || "").replace("lx-toast-out", "").replace(/\s+/g, " ").trim();
        try { banner.style.visibility = ""; } catch (e) {}
      } catch (e) {}
      try {
        var cls2 = String(banner.className || "");
        if (cls2.indexOf("lx-toast-bottom") < 0) banner.className = cls2 + " lx-toast-bottom";
        lxToastPlace(banner);
        lxToastSwipe(banner);
        lxToastClick(banner);
      } catch (e) {}
      if (LX_TOAST_BAR && LX_TOAST_BAR.parentElement) { try { LX_TOAST_BAR.parentElement.removeChild(LX_TOAST_BAR); } catch (e) {} }
      LX_TOAST_BAR = null;
      if (lxToastShouldShorten(banner) && banner.querySelector && !banner.querySelector(".lx-toast-bar")) {
        try {
          var bar = document.createElement("div"); bar.className = "lx-toast-bar";
          /* A barrinha acompanha a duração escolhida em Ajustes
             (9ª rodada): a regra do CSS é 2,5 s fixos — o estilo em
             linha, com a duração de agora, vence a regra. */
          try { bar.style.animationDuration = lxToastDurationMs() + "ms"; } catch (e) {}
          banner.appendChild(bar); LX_TOAST_BAR = bar;
        } catch (e) {}
      }
      if (lxToastShouldShorten(banner)) {
        LX_TOAST_TIMER = setTimeout(function () { lxToastHideVisual(banner); }, lxToastDurationMs());
      }
    } catch (e) { /* o aviso segue com o tempo da original */ }
  }
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("click", function (ev) {
        try {
          if (LX_TOAST_PASS) return;
          var t = ev.target;
          if (!t || !t.closest) return;
          var btn = t.closest('button[aria-label="Dispensar aviso"], button[aria-label="Dismiss notice"]');
          if (!btn) return;
          var banner = lxToastFindBanner(btn);
          if (!banner) return;
          ev.preventDefault(); ev.stopPropagation();
          lxToastHideVisual(banner);
          setTimeout(function () {
            LX_TOAST_PASS = true;
            try { btn.click(); } catch (e) {}
            setTimeout(function () { LX_TOAST_PASS = false; }, 100);
          }, LX_TOAST_OUT_MS);
        } catch (e) { /* o xzinho segue como a original */ }
      }, true);
    }
  } catch (e) {}
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxToastObs = new MutationObserver(function () { lxSoon("toast", lxToastScan, 120); });
      lxToastObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { lxToastScan(); }, 700); } catch (e) {}
  try { setInterval(function () { lxLongPressInstall(); lxDetailRemoveScan(); }, 700); } catch (e) {}
  try { lxToastScan(); } catch (e) {}
  window.__lxToast = { durationMs: LX_TOAST_MS, durations: LX_TOAST_DURATIONS, defaultMs: LX_TOAST_MS, outMs: LX_TOAST_OUT_MS, shouldShorten: lxToastShouldShorten,
    bootWindowMs: LX_TOAST_BOOT_MS, bootSuppressed: function () { return LX_TOAST_BOOT_SUPPRESSED; }, isBootNotice: lxToastIsBootNotice,
    barHeight: lxToastBarHeight, anchor: lxToastBarHeight, place: lxToastPlace, reanchor: lxToastReanchor,
    gotoTab: lxGotoTab, openTile: lxOpenTileByTitle, openAddSheet: lxOpenAddSheetForKind, goTo: lxToastGoTo,
    lpToast: lxLpToast,
    hideVisual: lxToastHideVisual, findBanner: lxToastFindBanner, scan: lxToastScan,
    text: function () { return LX_TOAST_TEXT; }, el: function () { return LX_TOAST_EL; } };
  /* durationMs lê a duração de agora (9ª rodada): número no objeto
     para os testes antigos (`=== 2500` no padrão), mas ao vivo — o
     valor muda quando o usuário mexe na barrinha em Ajustes. */
  try { Object.defineProperty(window.__lxToast, "durationMs", { get: lxToastDurationMs, configurable: true, enumerable: true }); } catch (e) {}

  /* ---- Estatística: os nomes seguem as abas habilitadas (2026-12-09, 4ª rodada)
     Daniel: na barrinha de baixo da estatística, estava falando "anime"
     mesmo com a aba de animes desabilitada. A tela de Estatísticas (e a
     Retrospectiva, que mostra os mesmos números) lista os três tipos
     sempre — "N filmes · N séries · N animes" — sem olhar os interesses
     (settings.interests). A camada ajusta o que está na tela: na linha
     "No total:", os trechos dos tipos desabilitados somem (só o nó de
     texto, sem tirar nem pôr nó — o mesmo cuidado da tag da busca, para
     o React não crachar); na Retrospectiva, as linhas da grade somem e
     o "Filmes, séries e animes" vira só os tipos habilitados ("Filmes",
     "Filmes e séries"...). Episódios só aparecem quando há aba episódica
     (Séries ou Anime) habilitada. Sem interesses guardados (onboarding
     incompleto), vale tudo — nada some. Se o Daniel habilitar a aba
     depois, tudo volta (os textos originais ficam guardados no elemento).
     Diagnóstico: window.__lxStats {scan}. */
  var LX_STATS_KIND_WORDS = { film: ["filme", "filmes"], series: ["série", "séries"], anime: ["anime", "animes"] };
  var LX_STATS_KIND_NAMES = { film: "Filmes", series: "Séries", anime: "Animes" };
  function lxStatsEnabled() {
    var act = null;
    try { act = lxActiveInterests(); } catch (e) { act = null; }
    if (!act) return { film: true, series: true, anime: true };
    return { film: act.indexOf("film") >= 0, series: act.indexOf("series") >= 0, anime: act.indexOf("anime") >= 0 };
  }
  function lxStatsKindOfWord(w) {
    var lw = String(w || "").toLowerCase();
    var keys = ["film", "series", "anime"];
    for (var i = 0; i < keys.length; i++) {
      if (LX_STATS_KIND_WORDS[keys[i]].indexOf(lw) >= 0) return keys[i];
    }
    return null;
  }
  function lxStatsFixTotalLine(p, enabled) {
    try {
      if (!p || !p.childNodes) return;
      if (!p.__lxStatsOrig) {
        var orig = [];
        for (var i = 0; i < p.childNodes.length; i++) {
          var n0 = p.childNodes[i];
          orig.push(n0 && n0.nodeType === 3 ? String(n0.nodeValue || "") : null);
        }
        p.__lxStatsOrig = orig;
      }
      var nodes = p.childNodes;
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        if (!n || n.nodeType !== 3) continue;
        var data = String(n.nodeValue || "");
        var m = /^\s*(filmes|séries|animes)\s*·?\s*$/i.exec(data);
        if (!m) continue;
        var kind = lxStatsKindOfWord(m[1]);
        if (!kind) continue;
        /* O número vem no nó de texto anterior ("3", " filmes · "). */
        var prev = null;
        for (var k = j - 1; k >= 0; k--) {
          if (nodes[k] && nodes[k].nodeType === 3) { prev = nodes[k]; break; }
        }
        var isCount = prev && /^\s*\d+\s*$/.test(String(prev.nodeValue || ""));
        if (enabled[kind]) {
          try { n.nodeValue = p.__lxStatsOrig[j]; } catch (e) {}
          if (isCount) { try { prev.nodeValue = p.__lxStatsOrig[k]; } catch (e) {} }
        } else {
          try { n.nodeValue = ""; } catch (e) {}
          if (isCount) { try { prev.nodeValue = ""; } catch (e) {} }
        }
      }
    } catch (e) { /* a linha segue como a original */ }
  }
  function lxStatsScan() {
    try {
      if (typeof document === "undefined" || !document.querySelector) return;
      var dlg = null;
      try { dlg = document.querySelector('div[aria-label="Estatísticas"]'); } catch (e) { dlg = null; }
      var hasRows = false;
      try { hasRows = !!(document.querySelectorAll && document.querySelectorAll("div.contents").length); } catch (e) { hasRows = false; }
      if (!dlg && !hasRows) return;
      var enabled = lxStatsEnabled();
      if (dlg && dlg.querySelectorAll) {
        var ps = dlg.querySelectorAll("p");
        for (var i = 0; i < ps.length; i++) {
          var t = String(ps[i].textContent || "");
          if (t.indexOf("No total:") === 0) lxStatsFixTotalLine(ps[i], enabled);
        }
      }
      /* Retrospectiva: o "Filmes, séries e animes" e as linhas da grade. */
      var kickers = [];
      try { kickers = document.querySelectorAll ? document.querySelectorAll("p") : []; } catch (e) { kickers = []; }
      for (var ki = 0; ki < kickers.length; ki++) {
        var el = kickers[ki];
        var et = String(el.textContent || "").trim();
        if (et !== "Filmes, séries e animes" && et !== "Filmes" && et !== "Filmes e séries" && et !== "Filmes e animes"
          && et !== "Séries" && et !== "Séries e animes" && et !== "Animes") continue;
        if (!el.__lxStatsKickerOrig) el.__lxStatsKickerOrig = et;
        var names = [];
        if (enabled.film) names.push("Filmes");
        if (enabled.series) names.push("Séries");
        if (enabled.anime) names.push("Animes");
        var joined = names.length > 2 ? names.slice(0, -1).join(", ") + " e " + names[names.length - 1]
          : names.length === 2 ? names[0] + " e " + names[1]
          : names.length === 1 ? names[0] : el.__lxStatsKickerOrig;
        var kids = el.childNodes || [];
        for (var ci = 0; ci < kids.length; ci++) {
          if (kids[ci] && kids[ci].nodeType === 3) { try { kids[ci].nodeValue = joined; } catch (e) {} break; }
        }
      }
      var rows = [];
      try { rows = document.querySelectorAll ? document.querySelectorAll("div.contents") : []; } catch (e) { rows = []; }
      for (var ri = 0; ri < rows.length; ri++) {
        var row = rows[ri];
        var rt = String(row.textContent || "").trim();
        var rm = /^(\d+)\s*(filme|filmes|série|séries|anime|animes|episódio|episódios)$/i.exec(rt);
        if (!rm) continue;
        var rkind = lxStatsKindOfWord(rm[2]);
        var show = true;
        if (rkind) show = !!enabled[rkind];
        else show = enabled.series || enabled.anime; /* episódios: só com aba episódica */
        try { row.style.display = show ? "" : "none"; } catch (e) { /* a linha segue visível */ }
      }
    } catch (e) { /* a estatística segue como a original */ }
  }
  window.__lxStats = { scan: lxStatsScan };
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxStatsObs = new MutationObserver(function () { lxSoon("stats", lxStatsScan, 200); });
      lxStatsObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { lxStatsScan(); }, 1000); } catch (e) {}
  try { lxStatsScan(); } catch (e) {}

  /* ---- Aba Coleções: tipos, aprovação, restauro, edição e exibição (2026-12-09)
     Daniel: a lista não é só filmografias — entram sagas, trilogias,
     coletâneas e os tipos sugeridos (universo, estúdio, década, país, tema,
     prêmio, adaptação, formato), com o nome certo de cada um. O sistema tem
     que DETECTAR tudo isso, não só diretores/atores. As automáticas vêm com
     um símbolozinho de aprovação (✓ fica, ✕ dispensa); o que for dispensado
     ou apagado volta por um botãozinho no canto; e dá para apagar e EDITAR
     as automáticas (tirar/colocar títulos), porque o algoritmo falha.
     O filtro deixa marcar quais tipos ficam visíveis — padrão: Filmografias,
     Sagas, Universos, Por tema e Por década; o resto fica escondido mas
     continua se atualizando, e aparece quando marcado. "Todas" mostra tudo,
     "Padrão" volta aos 5. Exibição: Lista (padrão), Pasta (quadradinho com
     pôsteres pequenininhos) e Carrossel (cartões largos com imagem de fundo,
     deslizando para o lado) — as três com P/M/G (Pôster/Quadrado/Texto) e
     com transiçãozinha de abrir. Tudo no desenho do Lumière: preto cinema
     #0E0E11, dourado #D4A94E, simples e minimalista. Diagnóstico:
     window.__lxColl {types, view, suggestions, scan, compute}. */
  var LX_COLL_TYPES = [
    { id: "filmografia", label: "Filmografias" },
    { id: "saga", label: "Sagas" },
    { id: "universo", label: "Universos" },
    { id: "tema", label: "Por tema" },
    { id: "decada", label: "Por década" },
    { id: "estudio", label: "Por estúdio" },
    { id: "pais", label: "Por país" },
    { id: "premio", label: "Por prêmio" },
    { id: "adaptacao", label: "Por adaptação" },
    { id: "formato", label: "Por formato" }
  ];
  var LX_COLL_DEFAULT_VISIBLE = { filmografia: true, saga: true, universo: true, tema: true, decada: true,
    estudio: false, pais: false, premio: false, adaptacao: false, formato: false };
  var LX_GENRE_PT = { Action: "Ação", Adventure: "Aventura", Animation: "Animação", Biography: "Biografia",
    Children: "Infantil", Comedy: "Comédia", Crime: "Crime", Documentary: "Documentário", Drama: "Drama",
    Family: "Família", Fantasy: "Fantasia", History: "História", Horror: "Terror", Music: "Música",
    Musical: "Musical", Mystery: "Mistério", Romance: "Romance", "Science-Fiction": "Ficção científica",
    "Sci-Fi": "Ficção científica", Short: "Curta-metragem", Sport: "Esporte", Thriller: "Suspense",
    War: "Guerra", Western: "Faroeste", Anime: "Anime", News: "Notícias", Reality: "Reality", "Talk Show": "Talk show" };
  var LX_COUNTRY_PT = { BR: "Brasil", US: "Estados Unidos", GB: "Reino Unido", FR: "França", DE: "Alemanha",
    IT: "Itália", ES: "Espanha", IR: "Irã", JP: "Japão", KR: "Coreia do Sul", CN: "China", HK: "Hong Kong",
    TW: "Taiwan", IN: "Índia", MX: "México", AR: "Argentina", CA: "Canadá", AU: "Austrália", RU: "Rússia",
    SE: "Suécia", NO: "Noruega", DK: "Dinamarca", FI: "Finlândia", NL: "Países Baixos", BE: "Bélgica",
    CH: "Suíça", AT: "Áustria", PT: "Portugal", PL: "Polônia", CZ: "Chéquia", HU: "Hungria", GR: "Grécia",
    TR: "Turquia", IL: "Israel", EG: "Egito", ZA: "África do Sul", NG: "Nigéria", CO: "Colômbia",
    CL: "Chile", PE: "Peru", VE: "Venezuela", UY: "Uruguai", NZ: "Nova Zelândia", IE: "Irlanda" };
  function lxCollTypesState() {
    var o = lxWebGet("collectionTypes");
    var vis = {};
    LX_COLL_TYPES.forEach(function (t) { vis[t.id] = LX_COLL_DEFAULT_VISIBLE[t.id]; });
    if (isRecord(o) && isRecord(o.visible)) {
      Object.keys(o.visible).forEach(function (k) { if (k in vis) vis[k] = !!o.visible[k]; });
    }
    return { visible: vis };
  }
  function lxCollTypesSave(st) { try { lxWebSet("collectionTypes", st); } catch (e) {} }
  function lxCollViewState() {
    var o = lxWebGet("collView");
    var v = { layout: "lista", size: "medium" };
    if (isRecord(o)) {
      if (o.layout === "pasta" || o.layout === "carrossel") v.layout = o.layout;
      if (o.size === "small" || o.size === "large") v.size = o.size;
    }
    return v;
  }
  function lxCollViewSave(v) { try { lxWebSet("collView", v); } catch (e) {} }
  function lxCollAutoState() {
    /* 14ª rodada Dev (2026-12-11): "approved" foi apagado como
       estado. Era só uma flag que o ✓ da filmografia gravava sem
       nenhum efeito — a coleção só nascia de verdade no ✎, e o
       Daniel lia o ✓ como "não clicável". Agora o ✓ é o aceitar de
       verdade (lxCollAccept: materializa na hora); estados antigos
       que ainda trazem "approved" guardado são ignorados, e a
       próxima gravação já o descarta. */
    var o = lxWebGet("autoCollState");
    if (!isRecord(o)) return { disapproved: {}, deleted: [], materialized: {} };
    return { disapproved: isRecord(o.disapproved) ? o.disapproved : {},
      deleted: Array.isArray(o.deleted) ? o.deleted : [], materialized: isRecord(o.materialized) ? o.materialized : {} };
  }
  function lxCollAutoSave(s) { try { lxWebSet("autoCollState", s); } catch (e) {} }
  function lxCollKey(type, name) { return type + ":" + lxFold(name); }
  function lxCollNetCache() { var o = lxWebGet("collNetCache"); return isRecord(o) ? o : {}; }
  function lxCollNetSave(c) { try { lxWebSet("collNetCache", c); } catch (e) {} }
  var LX_COLL_SUGGESTIONS = [];
  var LX_COLL_SIG = null;
  var LX_COLL_WORK = null;
  var LX_COLL_CSS_DONE = false;
  function lxCollCss() {
    if (LX_COLL_CSS_DONE) return;
    try {
      if (typeof document === "undefined" || !document.head) return;
      var st = document.createElement("style");
      st.textContent = "@keyframes lxCollOpen{from{opacity:0;transform:translateY(8px) scale(.985)}to{opacity:1;transform:translateY(0) scale(1)}}"
        + "@keyframes lxCollIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}"
        + ".lx-coll-open{animation:lxCollOpen .32s ease-out both}"
        + ".lx-coll-layout-anim{animation:lxCollIn .3s ease-out both}"
        + ".lx-coll-ctrl{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:2px 0 10px}"
        + ".lx-coll-ctrl .lx-coll-lbl{font-size:11px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--dim);margin-right:2px}"
        + ".lx-coll-chip{border-radius:999px;background:var(--surface2);color:var(--text);padding:6px 12px;font-size:12.5px;font-weight:500;white-space:nowrap}"
        + ".lx-coll-chip[aria-pressed=true]{background:#D4A94E;color:#171205;font-weight:700}"
        + ".lx-coll-mini{border-radius:999px;background:var(--surface2);color:var(--dim);padding:6px 10px;font-size:12px;white-space:nowrap}"
        + ".lx-autocoll-ctrl{display:flex;gap:8px;align-items:center;flex-shrink:0;position:relative;z-index:5}"
        + ".lx-autocoll-ctrl button{display:flex;align-items:center;justify-content:center;border-radius:999px;width:38px;height:38px;font-size:15px;line-height:1;color:var(--dim);background:var(--surface2);border:1px solid var(--border);pointer-events:auto;position:relative;z-index:5}"
        + ".lx-autocoll-ctrl button.lx-ok{background:#D4A94E;color:#171205;font-weight:700;border-color:#D4A94E;box-shadow:0 2px 10px rgba(212,169,78,.35)}"
        + ".lx-autocoll-ctrl button.lx-ok[aria-pressed=true]{box-shadow:inset 0 0 0 2px rgba(23,18,5,.4),0 2px 10px rgba(212,169,78,.35)}"
        + ".lx-sugg-card{overflow:hidden;border-radius:16px;background:var(--surface);margin-bottom:8px}"
        + ".lx-sugg-head{display:flex;align-items:center;gap:8px;padding:12px}"
        + ".lx-layout-lista .lx-sugg-card{position:relative}"
        + ".lx-layout-lista .lx-sugg-actions{position:absolute;right:12px;top:12px;display:flex;gap:6px}"
        + ".lx-layout-lista .lx-sugg-name{padding-right:118px}"
        + ".lx-sugg-name{flex:1;min-width:0;text-align:left}"
        + ".lx-sugg-name b{display:block;font-family:var(--font-display,inherit);font-size:16px;font-weight:500;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
        + ".lx-sugg-name span{font-size:12px;color:var(--dim)}"
        + ".lx-sugg-titles{padding:0 12px 12px;font-size:13px;color:var(--text)}"
        + ".lx-sugg-titles div{padding:5px 0;border-top:1px solid var(--border)}"
        + ".lx-rm{position:absolute;top:4px;right:4px;z-index:2;width:22px;height:22px;border-radius:999px;background:rgba(14,14,17,.75);color:#F5F1E8;font-size:13px;line-height:1;display:flex;align-items:center;justify-content:center}"
        + ".lx-coll-size-small{grid-template-columns:repeat(4,minmax(0,1fr)) !important}"
        + ".lx-coll-size-large{grid-template-columns:repeat(2,minmax(0,1fr)) !important}"
        /* P/M/G na Lista (2026-12-09, 4ª rodada): o tamanho só valia
           na Pasta e no Carrossel — na Lista não havia regra nenhuma
           e o clique não mudava nada visível. Agora o tamanho vale
           também na Lista: a grade de dentro da coleção aberta segue
           o P/M/G pela classe da seção (que o React não reescreve —
           a classe direta na grade some no redesenho), e a linha da
           coleção fica mais compacta no P e maior no G. */
        + ".lx-coll-size-small .lx-coll-card div.grid{grid-template-columns:repeat(4,minmax(0,1fr)) !important}"
        + ".lx-coll-size-large .lx-coll-card div.grid{grid-template-columns:repeat(2,minmax(0,1fr)) !important}"
        + ".lx-layout-lista.lx-coll-size-small .lx-coll-card .collection-name{font-size:14px !important}"
        + ".lx-layout-lista.lx-coll-size-small .lx-coll-card>div.flex{padding:8px 12px !important}"
        + ".lx-layout-lista.lx-coll-size-large .lx-coll-card .collection-name{font-size:19px !important}"
        + ".lx-layout-lista.lx-coll-size-large .lx-coll-card>div.flex{padding:16px 14px !important}"
        /* Rede de segurança do zoom gigante (2026-12-09, 4ª rodada):
           ao voltar para Lista, o fundo do Carrossel e a pastinha
           ficavam no cartão (o código que os tirava nunca rodava na
           Lista) — e sem o pai posicionado, o fundo cobria a tela.
           Na Lista eles nunca aparecem; na Pasta, nunca o fundo. */
        + ".lx-layout-lista .lx-car-bg,.lx-layout-lista .lx-folder{display:none !important}"
        + ".lx-layout-pasta .lx-car-bg{display:none !important}"
        /* dev68: Pasta/Carrossel dos cartoes guardados/pendentes nascem
           na fonte com anatomia propria; a camada nao encolhe mais a
           linha da Lista. As regras abaixo valem so para as listas de
           sugestoes da camada (lx-sugg-list), na mesma anatomia. */
        + ".lx-layout-pasta .lx-sugg-list{display:grid;gap:10px}"
        + ".lx-layout-pasta.lx-coll-size-small .lx-sugg-list{grid-template-columns:repeat(4,minmax(0,1fr))}"
        + ".lx-layout-pasta.lx-coll-size-medium .lx-sugg-list{grid-template-columns:repeat(3,minmax(0,1fr))}"
        + ".lx-layout-pasta.lx-coll-size-large .lx-sugg-list{grid-template-columns:repeat(2,minmax(0,1fr))}"
        + ".lx-layout-carrossel .lx-sugg-list{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px}"
        + ".lx-sugg-list>*{min-width:0;margin-bottom:0 !important}"
        + ".lx-sugg-pasta .lx-sugg-head{display:block;padding:8px 10px 10px}"
        + ".lx-sugg-pasta .lx-sugg-name b{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;font-size:15px;line-height:1.25}"
        + ".lx-sugg-pasta .lx-sugg-name span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
        + ".lx-sugg-pasta .lx-sugg-actions{display:flex;gap:6px;padding:0 10px 10px}"
        + ".lx-sugg-titles-open .lx-sugg-head{position:relative !important}"
        + ".lx-sugg-titles-open .lx-sugg-name b{color:var(--text) !important;text-shadow:none}"
        + ".lx-sugg-titles-open .lx-sugg-name span{color:var(--dim) !important}"
        + ".lx-sugg-titles-open .lx-sugg-titles{position:relative;z-index:2;background:var(--surface)}"
        + ".lx-sugg-titles-open .lx-sugg-actions{position:relative !important;right:auto;bottom:auto;padding:0 12px 12px}"
        + ".lx-sugg-pasta .lx-sugg-actions .lx-ok-chip{flex:1}"
        + ".lx-sugg-car{position:relative;aspect-ratio:16/10;flex-shrink:0;scroll-snap-align:start;background:#141418}"
        + ".lx-layout-carrossel.lx-coll-size-small .lx-sugg-car{flex-basis:44%}"
        + ".lx-layout-carrossel.lx-coll-size-medium .lx-sugg-car{flex-basis:68%}"
        + ".lx-layout-carrossel.lx-coll-size-large .lx-sugg-car{flex-basis:86%}"
        + ".lx-sugg-car .lx-sugg-head{position:absolute;left:0;right:0;bottom:0;z-index:2;display:block;padding:12px;pointer-events:none}"
        + ".lx-sugg-car .lx-sugg-name{pointer-events:none;max-width:72%}"
        + ".lx-sugg-car .lx-sugg-name b{color:#F5F1E8;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;text-shadow:0 2px 10px rgba(0,0,0,.8)}"
        + ".lx-sugg-car .lx-sugg-name span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:rgba(245,241,232,.75)}"
        + ".lx-sugg-car .lx-sugg-actions{position:absolute;right:8px;bottom:8px;z-index:3;display:flex;gap:6px}"
        + ".lx-sugg-titles-open{grid-column:1/-1;flex-basis:100% !important;aspect-ratio:auto !important}"
        + ".lx-autocoll-slot .lx-autocoll-ctrl{display:flex;width:100%}"
        + ".lx-autocoll-slot .lx-autocoll-ctrl button{flex:1;height:36px;border-radius:999px}"
        + "[data-coll-layout=carrossel] .lx-autocoll-slot .lx-autocoll-ctrl{width:auto}"
        + "[data-coll-layout=carrossel] .lx-autocoll-slot .lx-autocoll-ctrl button{flex:0 0 auto;width:38px;background:rgba(14,14,17,.55);color:#F5F1E8;backdrop-filter:blur(4px)}"
        + "[data-coll-layout=carrossel] .lx-autocoll-slot .lx-autocoll-ctrl button.lx-ok{background:#D4A94E;color:#171205}"
        + ".lx-folder{position:relative;border-radius:0;overflow:hidden;background:var(--surface2);aspect-ratio:1/1;margin-bottom:0;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:2px;padding:2px}"
        + ".lx-folder img{width:100%;height:100%;object-fit:cover;border-radius:8px}"
        + ".lx-folder .lx-fb{display:flex;align-items:center;justify-content:center;background:#1a1a1e;color:#D4A94E;font-size:20px;font-weight:700;border-radius:8px}"
        + ".lx-layout-pasta .lx-sugg-list .lx-coll-open-card{grid-column:1/-1}"
        + ".lx-car-bg{position:absolute;inset:0;background-size:cover;background-position:center;pointer-events:none}"
        + ".lx-car-bg:after{content:\"\";position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,14,17,.15),rgba(14,14,17,.82))}"
        + ".lx-layout-carrossel .lx-sugg-card{position:relative}"
        + ".lx-restore-btn{border-radius:999px;background:var(--surface);border:1px solid #D4A94E;color:#D4A94E;font-size:12.5px;font-weight:600;padding:7px 12px;white-space:nowrap}"
        + ".lx-coll-menu-btn{border-radius:999px;background:var(--surface2);color:var(--text);padding:8px 14px;font-size:13px;font-weight:600;white-space:nowrap}"
        + ".lx-coll-menu-btn[aria-expanded=true]{background:#D4A94E;color:#171205;font-weight:700}"
        + ".lx-coll-menu{border:1px solid var(--border);background:var(--surface);border-radius:16px;padding:10px;margin:2px 0 10px}"
        + ".lx-coll-menu .lx-coll-ctrl{margin:0}"
        /* Nomes longos não esticam a barrinha (2026-12-10, 7ª rodada):
           provado no código do app — o nome da coleção
           (.collection-name) só tem transição de cor, sem
           truncamento e sem limite, e o botão do cartão é flex sem
           min-width:0; como flex não encolhe abaixo do conteúdo,
           "Trilogia O Senhor dos Anéis" / "Filmografia de Peter
           Jackson" empurravam a linha para fora da tela e o app
           ganhava rolagem para o lado, tudo torto. O mesmo valia
           para o seletor de "Montar a coleção": um <select> nativo
           mede a largura pela opção mais comprida. Agora o nome
           corta com reticências (engole um pouco as palavras, como
           o Daniel pediu), o seletor encolhe até a largura da tela
           e a seção nunca rola para o lado. */
        + ".lx-coll-card .collection-toggle{min-width:0 !important}"
        + ".lx-coll-card .collection-toggle>span{min-width:0 !important;overflow:hidden !important}"
        + ".lx-coll-card .collection-name{display:block !important;overflow:hidden !important;text-overflow:ellipsis !important;white-space:nowrap !important;max-width:100% !important}"
        + "section[aria-label=\"Coleções\"] select[aria-label=\"Escolher coleção para montar\"]{max-width:100% !important;min-width:0 !important;flex:1 1 auto !important;overflow:hidden;text-overflow:ellipsis}"
        + "section[aria-label=\"Coleções\"] form input[aria-label=\"Nome da nova coleção\"]{min-width:0 !important;flex:1 1 auto !important}"
        + "section[aria-label=\"Coleções\"]{overflow-x:clip}"
        + "@media (prefers-reduced-motion:reduce){.lx-coll-open,.lx-coll-layout-anim{animation:none}}";
      document.head.appendChild(st);
      LX_COLL_CSS_DONE = true;
    } catch (e) {}
  }
  function lxCollCardOf(toggle) {
    var el = toggle, guard = 0;
    while (el && guard < 6) {
      var cls = String(el.className || "");
      if (cls.indexOf("rounded-2xl") >= 0 && cls.indexOf("overflow-hidden") >= 0) return el;
      el = el.parentElement; guard++;
    }
    return toggle ? toggle.parentElement : null;
  }
  function lxCollToggleName(toggle) {
    var nm = toggle.querySelector ? toggle.querySelector(".collection-name") : null;
    return nm ? String(nm.textContent || "").trim() : "";
  }
  function lxCollToggleSub(toggle) {
    try {
      var spans = toggle.querySelectorAll ? toggle.querySelectorAll("span") : [];
      for (var i = 0; i < spans.length; i++) {
        var t = String(spans[i].textContent || "");
        if (t.indexOf("título") >= 0) return spans[i];
      }
    } catch (e) {}
    return null;
  }
  function lxCollIsAuto(toggle) {
    var sub = lxCollToggleSub(toggle);
    return !!sub && String(sub.textContent || "").indexOf("criada automaticamente") >= 0;
  }
  function lxCollAutoItemIds(name) {
    try {
      var cc = computeCollections();
      var all = cc.collections || [];
      for (var i = 0; i < all.length; i++) {
        if (all[i].auto && lxFold(all[i].name) === lxFold(name)) return all[i].itemIds || [];
      }
    } catch (e) {}
    return [];
  }
  function lxCollStoredByName(name) {
    try {
      var d = loadDb();
      var list = (d.collections || []).filter(function (c) { return lxFold(c.name) === lxFold(name); });
      if (!list.length) return null;
      var c = list[0];
      var ids = (d.links || []).filter(function (l) { return l.collectionId === c.id; }).map(function (l) { return l.itemId; });
      return { coll: c, itemIds: ids };
    } catch (e) { return null; }
  }
  function lxCollStoredById(id) {
    try {
      var d = loadDb();
      var c = (d.collections || []).filter(function (x) { return x.id === id; })[0];
      if (!c) return null;
      var ids = (d.links || []).filter(function (l) { return l.collectionId === c.id; }).map(function (l) { return l.itemId; });
      return { coll: c, itemIds: ids };
    } catch (e) { return null; }
  }
  function lxCollMaterialize(type, name, kind, itemIds) {
    try {
      var ex = lxCollStoredByName(name);
      var st = lxCollAutoState();
      /* Já existe como coleção de verdade (ou acabou de ser criada):
         marca como materializada do mesmo jeito — senão o cartão
         automático ficava na tela para sempre e o toque no ✓ parecia
         não fazer nada (2026-12-09, 5ª rodada). */
      if (ex) { st.materialized[lxCollKey(type, name)] = ex.coll.id; lxCollAutoSave(st); return ex.coll.id; }
      var res = ACTIONS.createCollection({ name: name, kind: kind, itemIds: itemIds || [] });
      st.materialized[lxCollKey(type, name)] = res && res.id;
      lxCollAutoSave(st);
      return res && res.id;
    } catch (e) { return null; }
  }
  function lxCollAccept(type, name, kind, itemIds, opts) {
    /* 14ª rodada Dev (2026-12-11) — Opção A: pendente = só OK + X,
       e OK = aceitar de verdade. Os dois handlers de OK da aba
       Coleções (o ✓ da filmografia e o ✓ Manter dos cartões de
       sugestão) eram diferentes e nenhum dos dois aceitava de
       verdade na hora: o da filmografia só gravava a flag
       "approved" sem efeito (o verdadeiro OK era o ✎, que agora
       não existe mais), e o da sugestão materializava mas sem
       invalidar o estado — a guardada só aparecia no próximo
       refetch. Agora os dois passam por aqui: materializar (com a
       chave materialized como guarda contra duplicata — dois toques
       rápidos devolvem a mesma coleção, nunca duas), esconder o
       pendente na hora (otimista, sem esperar o refetch), avisar
       com o nome certo da seção (Filmografias para filmografia,
       Minhas coleções para saga e demais tipos) e invalidar o
       estado do app para a guardada aparecer. O botão já nasce
       desativado no toque, para o duplo toque não duplicar. */
    opts = opts || {};
    var key = lxCollKey(type, name);
    var btn = opts.button || null;
    try { if (btn) btn.disabled = true; } catch (e) {}
    var id = lxCollMaterialize(type, name, kind, itemIds);
    /* Otimista e imediato: o pendente some na hora; a invalidação
       abaixo refaz o getState e o React desenha a guardada, e a
       varredura confirma depois. Sem isto, o OK parecia não fazer
       nada até o refetch. */
    try { if (typeof opts.hide === "function") opts.hide(); } catch (e) {}
    var where = (type === "filmografia" || kind === "filmography") ? "Filmografias" : "Minhas coleções";
    try { lxLpToast(id ? "Coleção guardada em " + where + " — toque nela para editar o nome." : "Não consegui guardar a coleção — tente de novo.", { tab: "collections" }); } catch (e) {}
    /* dev67: o aviso nunca tampa o proximo OK/X. */
    try { var toastEl = document.querySelector(".lx-lp-toast"); if (toastEl) toastEl.style.pointerEvents = "none"; } catch (e) {}
    /* dev67: UMA atualizacao so. Antes: invalidate + refresh +
       rebuild de sugestoes + scan + scan de novo em 800 ms, tudo ao
       mesmo tempo travando o aparelho. O pendente ja sumiu otimista;
       a invalidacao redesenha a guardada e a varredura periodica
       confirma depois, sem competir com o toque. */
    try { lxInvalidateAppState().catch(function () {}); } catch (e) {}
    return id;
  }
  function lxCollPosterOf(itemId) {
    try {
      var it = findItem(itemId);
      return it ? (it.posterUrl || it.backdropUrl || null) : null;
    } catch (e) { return null; }
  }
  function lxCollFolderHtml(itemIds) {
    var cells = "";
    var shown = (itemIds || []).slice(0, 4);
    for (var i = 0; i < 4; i++) {
      var id = shown[i];
      var url = id ? lxCollPosterOf(id) : null;
      var title = "";
      if (id) { try { var it = findItem(id); title = it ? it.title : ""; } catch (e) {} }
      if (url) cells += "<img src=\"" + String(url).replace(/"/g, "") + "\" alt=\"\" loading=\"lazy\">";
      else cells += "<span class=\"lx-fb\">" + (title ? String(title).trim().charAt(0).toUpperCase() : "·") + "</span>";
    }
    return cells;
  }
  /* Sagas conhecidas por palavra-chave do título (2026-12-09, 2ª
     rodada): o catálogo sozinho não diz que 3 filmes são uma saga —
     sem este mapa, "O Senhor dos Anéis" só virava década/atores. A
     chave é o título dobrado (sem acento); o nome é o oficial da
     saga, e trilogy:true marca as trilogias conhecidas. */
  var LX_KNOWN_SAGAS = [
    { keys: ["senhor dos aneis", "lord of the rings"], name: "O Senhor dos Anéis", trilogy: true },
    { keys: ["harry potter"], name: "Harry Potter", trilogy: false },
    { keys: ["star wars", "guerra nas estrelas"], name: "Star Wars", trilogy: false },
    { keys: ["alien"], name: "Alien", trilogy: false },
    { keys: ["predador", "predator"], name: "Predador", trilogy: false },
    { keys: ["poderoso chefao", "godfather"], name: "O Poderoso Chefão", trilogy: true },
    { keys: ["matrix"], name: "Matrix", trilogy: true },
    { keys: ["vingadores", "avengers"], name: "Vingadores", trilogy: false },
    { keys: ["homem aranha", "spider man"], name: "Homem-Aranha", trilogy: false },
    { keys: ["batman"], name: "Batman", trilogy: false },
    { keys: ["james bond", "007"], name: "James Bond", trilogy: false },
    { keys: ["velozes e furiosos", "fast and furious"], name: "Velozes e Furiosos", trilogy: false },
    { keys: ["missao impossivel", "mission impossible"], name: "Missão: Impossível", trilogy: false },
    { keys: ["jurassic"], name: "Jurassic Park", trilogy: false },
    { keys: ["piratas do caribe", "pirates of the caribbean"], name: "Piratas do Caribe", trilogy: false },
    { keys: ["indiana jones"], name: "Indiana Jones", trilogy: false },
    { keys: ["rocky"], name: "Rocky", trilogy: false },
    { keys: ["rambo"], name: "Rambo", trilogy: false },
    { keys: ["exterminador", "terminator"], name: "O Exterminador do Futuro", trilogy: false },
    { keys: ["de volta para o futuro", "back to the future"], name: "De Volta para o Futuro", trilogy: true },
    { keys: ["toy story"], name: "Toy Story", trilogy: false },
    { keys: ["shrek"], name: "Shrek", trilogy: false },
    { keys: ["mad max"], name: "Mad Max", trilogy: false },
    { keys: ["planeta dos macacos", "planet of the apes"], name: "Planeta dos Macacos", trilogy: false },
    { keys: ["duro de matar", "die hard"], name: "Duro de Matar", trilogy: false }
  ];
  function lxCollSuggestionsLocal() {
    var out = [];
    try {
      var d = loadDb();
      var items = d.items || [];
      /* Sagas/trilogias conhecidas a partir dos títulos do catálogo:
         2 ou mais filmes da mesma saga viram sugestão — "Trilogia O
         Senhor dos Anéis" com 3 filmes, "Saga Alien" com mais. */
      LX_KNOWN_SAGAS.forEach(function (sg) {
        var ids = [];
        items.forEach(function (it) {
          var hay = lxFold(it.title) + " " + lxFold(it.originalTitle || "");
          if (sg.keys.some(function (k) { return hay.indexOf(k) >= 0; }) && ids.indexOf(it.id) < 0) ids.push(it.id);
        });
        /* O mesmo filme duas vezes no catálogo não infla a saga: conta
           uma vez por título+ano (a trilogia tem 3, não 4). */
        var seenT = {};
        ids = ids.filter(function (id) {
          var it = null;
          items.forEach(function (x) { if (x.id === id) it = x; });
          var k = it ? lxNormTitleLoose(it.title) + "|" + (it.year || "") : String(id);
          if (seenT[k]) return false; seenT[k] = true; return true;
        });
        if (ids.length >= 2) {
          var isTri = sg.trilogy && ids.length === 3;
          out.push({ type: "saga", name: (isTri ? "Trilogia " : "Saga ") + sg.name, sub: isTri ? "Trilogia" : "Saga", kind: "saga", itemIds: ids.slice() });
        }
      });
      function group(keyFn, type, nameFn, subFn) {
        var map = {}, order = [];
        items.forEach(function (it) {
          var keys = keyFn(it) || [];
          keys.forEach(function (k) {
            if (!k) return;
            if (!map[k]) { map[k] = []; order.push(k); }
            if (map[k].indexOf(it.id) < 0) map[k].push(it.id);
          });
        });
        order.forEach(function (k) {
          if (map[k].length >= 3) out.push({ type: type, name: nameFn(k), sub: subFn(k), kind: "saga", itemIds: map[k].slice() });
        });
      }
      group(function (it) { return (it.genres || []).map(function (g) { return LX_GENRE_PT[g] || null; }); },
        "tema", function (k) { return k; }, function () { return "Tema"; });
      group(function (it) { return it.year ? [Math.floor(it.year / 10) * 10] : []; },
        "decada", function (k) { return "Década de " + k; }, function () { return "Década"; });
      group(function (it) { return (it.countries || []).map(function (c) { return LX_COUNTRY_PT[c] || c; }); },
        "pais", function (k) { return k; }, function () { return "País"; });
      group(function (it) {
        var r = [];
        if (it.runtimeMin && it.runtimeMin <= 40) r.push("curtas");
        if ((it.genres || []).some(function (g) { return String(g).toLowerCase() === "animation" || String(g).toLowerCase() === "anime"; })) r.push("animacao");
        return r;
      }, "formato", function (k) { return k === "curtas" ? "Curtas-metragens" : "Animação"; },
        function () { return "Formato"; });
    } catch (e) {}
    return out;
  }
  function lxCollMergeSuggestions(local, net) {
    var all = local.concat(net || []);
    var seen = {};
    var storedNames = {};
    try { (loadDb().collections || []).forEach(function (c) { storedNames[lxFold(c.name)] = true; }); } catch (e) {}
    var st = lxCollAutoState();
    var out = [];
    all.forEach(function (s) {
      var key = lxCollKey(s.type, s.name);
      if (seen[key] || storedNames[lxFold(s.name)] || st.disapproved[key]) return;
      seen[key] = true;
      out.push(s);
    });
    out.sort(function (a, b) { return (b.itemIds.length - a.itemIds.length); });
    return out.slice(0, 40);
  }
  var LX_COLL_TICK_PENDING = false;
  function lxCollScheduleTick(delay) {
    if (LX_COLL_TICK_PENDING) return;
    LX_COLL_TICK_PENDING = true;
    setTimeout(function () { LX_COLL_TICK_PENDING = false; lxCollNetTick(); }, delay);
  }
  function lxCollNetTick() {
    try {
      if (!LX_COLL_WORK) {
        var d = loadDb();
        var ids = [];
        (d.items || []).forEach(function (it) { if (it.imdbId && ids.indexOf(it.imdbId) < 0) ids.push(it.imdbId); });
        LX_COLL_WORK = { ids: ids, idx: 0, omdbDone: 0, phase: "series" };
      }
      var work = LX_COLL_WORK;
      var cache = lxCollNetCache();
      var now = Date.now();
      var TTL = 30 * 24 * 60 * 60 * 1000;
      function fresh(rec) { return rec && (now - (rec.at || 0) < TTL); }
      if (work.phase === "series" || work.phase === "adapt") {
        var batch = [];
        while (work.idx < work.ids.length && batch.length < 10) {
          var id = work.ids[work.idx++];
          var rec = cache[id];
          if (work.phase === "series" ? !(rec && fresh(rec) && ("seriesQid" in rec)) : !(rec && fresh(rec) && ("adapt" in rec))) batch.push(id);
        }
        if (!batch.length) {
          work.phase = work.phase === "series" ? "adapt" : "omdb";
          work.idx = 0;
          if (work.phase === "omdb") return lxCollNetTick();
          lxCollScheduleTick(300);
          return;
        }
        var values = batch.map(function (x) { return "\"" + x + "\""; }).join(" ");
        var sparql = work.phase === "series"
          ? "SELECT ?imdb ?item ?series ?seriesLabel WHERE { VALUES ?imdb { " + values + " } ?item wdt:P345 ?imdb. OPTIONAL { ?item wdt:P179 ?series. ?series rdfs:label ?seriesLabel. FILTER(LANG(?seriesLabel) IN (\"pt-br\", \"pt\", \"en\")) } }"
          : "SELECT ?imdb ?sourceType WHERE { VALUES ?imdb { " + values + " } ?item wdt:P345 ?imdb. ?item wdt:P144 ?source. ?source wdt:P31 ?sourceType. }";
        fetchJsonRetry("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql), 9000, 2)
          .then(function (res) {
            var bindings = isRecord(res) && isRecord(res["results"]) && Array.isArray(res["results"]["bindings"]) ? res["results"]["bindings"] : [];
            var byId = {};
            bindings.forEach(function (b) {
              var imdb = isRecord(b["imdb"]) ? b["imdb"]["value"] : null;
              if (!imdb) return;
              if (!byId[imdb]) byId[imdb] = { seriesQid: null, seriesLabel: null, adapt: null };
              if (work.phase === "series") {
                var sq = isRecord(b["series"]) ? /Q\d+/.exec(b["series"]["value"]) : null;
                var sl = isRecord(b["seriesLabel"]) ? b["seriesLabel"]["value"] : null;
                if (sq) { byId[imdb].seriesQid = sq[0]; if (sl && !byId[imdb].seriesLabel) byId[imdb].seriesLabel = sl; }
              } else {
                var st = isRecord(b["sourceType"]) ? /Q\d+/.exec(b["sourceType"]["value"]) : null;
                if (st) {
                  var q = st[0];
                  var a = null;
                  if (["Q571", "Q8261", "Q2085381", "Q7725634"].indexOf(q) >= 0) a = "livros";
                  else if (["Q1004", "Q8274", "Q245878"].indexOf(q) >= 0) a = "quadrinhos";
                  else if (["Q7889", "Q7397"].indexOf(q) >= 0) a = "jogos";
                  else if (["Q11424", "Q24869"].indexOf(q) >= 0) a = "remakes";
                  if (a) byId[imdb].adapt = a;
                }
              }
            });
            var c2 = lxCollNetCache();
            batch.forEach(function (id) {
              var r = c2[id] || { at: now };
              var got = byId[id];
              if (work.phase === "series") { r.seriesQid = got ? got.seriesQid : null; r.seriesLabel = got ? got.seriesLabel : null; }
              else { r.adapt = got ? got.adapt : null; }
              r.at = now; c2[id] = r;
            });
            lxCollNetSave(c2);
            lxCollBuildNetSuggestions();
            lxCollScheduleTick(600);
          }).catch(function () { lxCollScheduleTick(2000); });
        return;
      }
      if (work.phase === "omdb") {
        if (work.omdbDone >= 10) return;
        var next = null;
        while (work.idx < work.ids.length) {
          var id2 = work.ids[work.idx++];
          var rec2 = cache[id2];
          if (!(rec2 && fresh(rec2) && ("studio" in rec2))) { next = id2; break; }
        }
        if (!next) return;
        work.omdbDone++;
        fetchJsonRetry("https://www.omdbapi.com/?i=" + encodeURIComponent(next) + "&plot=short&apikey=" + OMDB_KEY, 9000, 2)
          .then(function (raw) {
            var c2 = lxCollNetCache();
            var r = c2[next] || { at: now };
            var prod = isRecord(raw) ? String(raw["Production"] || "") : "";
            r.studio = prod ? prod.split(",")[0].trim() || null : null;
            var aw = isRecord(raw) ? String(raw["Awards"] || "") : "";
            var prize = null;
            if (/Won \d+ Oscars?/i.test(aw)) prize = "Vencedores do Oscar";
            else if (/Nominated for \d+ Oscars?/i.test(aw)) prize = "Indicados ao Oscar";
            else if (/Won \d+ Golden Globes?/i.test(aw)) prize = "Vencedores do Globo de Ouro";
            else if (/Won \d+ BAFTAs?/i.test(aw)) prize = "Vencedores do BAFTA";
            r.prize = prize;
            r.at = now; c2[next] = r;
            lxCollNetSave(c2);
            lxCollBuildNetSuggestions();
            lxCollScheduleTick(500);
          }).catch(function () { lxCollScheduleTick(2000); });
      }
    } catch (e) {}
  }
  function lxCollBuildNetSuggestions() {
    try {
      var d = loadDb();
      var items = d.items || [];
      var cache = lxCollNetCache();
      var net = [];
      var seriesGroups = {};
      var adaptGroups = {};
      var studioGroups = {};
      var prizeGroups = {};
      items.forEach(function (it) {
        var rec = it.imdbId ? cache[it.imdbId] : null;
        if (!rec) return;
        if (rec.seriesQid && rec.seriesLabel) {
          if (!seriesGroups[rec.seriesQid]) seriesGroups[rec.seriesQid] = { label: rec.seriesLabel, itemIds: [], repQid: null };
          if (seriesGroups[rec.seriesQid].itemIds.indexOf(it.id) < 0) seriesGroups[rec.seriesQid].itemIds.push(it.id);
        }
        if (rec.adapt) {
          if (!adaptGroups[rec.adapt]) adaptGroups[rec.adapt] = [];
          if (adaptGroups[rec.adapt].indexOf(it.id) < 0) adaptGroups[rec.adapt].push(it.id);
        }
        if (rec.studio) {
          if (!studioGroups[rec.studio]) studioGroups[rec.studio] = [];
          if (studioGroups[rec.studio].indexOf(it.id) < 0) studioGroups[rec.studio].push(it.id);
        }
        if (rec.prize) {
          if (!prizeGroups[rec.prize]) prizeGroups[rec.prize] = [];
          if (prizeGroups[rec.prize].indexOf(it.id) < 0) prizeGroups[rec.prize].push(it.id);
        }
      });
      Object.keys(seriesGroups).forEach(function (qid) {
        var g = seriesGroups[qid];
        if (g.itemIds.length >= 2) {
          /* Grupo de filmes da mesma série (P179) é saga, não
             universo: "Trilogia O Senhor dos Anéis" com 3 filmes,
             "Saga Alien" com mais. Universo fica para os grupos
             mistos/séries. */
          var allFilms = true;
          try {
            g.itemIds.forEach(function (id) {
              var it2 = null;
              items.forEach(function (x) { if (x.id === id) it2 = x; });
              if (!it2 || it2.kind !== "film") allFilms = false;
            });
          } catch (e) { allFilms = false; }
          if (allFilms) {
            var isTri = g.itemIds.length === 3;
            net.push({ type: "saga", name: (isTri ? "Trilogia " : "Saga ") + g.label, sub: isTri ? "Trilogia" : "Saga", kind: "saga", itemIds: g.itemIds.slice(), parts: g.itemIds.length });
          } else {
            net.push({ type: "universo", name: g.label, sub: "Universo", kind: "saga", itemIds: g.itemIds.slice(), parts: null });
          }
        }
      });
      var adaptNames = { livros: "Adaptações de livros", quadrinhos: "Adaptações de quadrinhos", jogos: "Adaptações de jogos", remakes: "Remakes" };
      Object.keys(adaptGroups).forEach(function (a) {
        if (adaptGroups[a].length >= 3) net.push({ type: "adaptacao", name: adaptNames[a] || a, sub: "Adaptação", kind: "saga", itemIds: adaptGroups[a].slice() });
      });
      Object.keys(studioGroups).forEach(function (s) {
        if (studioGroups[s].length >= 3) net.push({ type: "estudio", name: s, sub: "Estúdio", kind: "saga", itemIds: studioGroups[s].slice() });
      });
      Object.keys(prizeGroups).forEach(function (p) {
        if (prizeGroups[p].length >= 3) net.push({ type: "premio", name: p, sub: "Prêmio", kind: "saga", itemIds: prizeGroups[p].slice() });
      });
      LX_COLL_SUGGESTIONS = lxCollMergeSuggestions(lxCollSuggestionsLocal(), net);
    } catch (e) {}
  }
  function lxCollRestoreList() {
    var st = lxCollAutoState();
    var list = [];
    Object.keys(st.disapproved).forEach(function (k) {
      var r = st.disapproved[k];
      list.push({ key: k, kind: "disapproved", name: r.name, type: r.type, itemIds: r.itemIds || [] });
    });
    (st.deleted || []).forEach(function (r, i) {
      list.push({ key: "deleted:" + i, kind: "deleted", name: r.name, type: "colecao", itemIds: r.itemIds || [], collKind: r.kind });
    });
    try {
      var d = loadDb();
      (d.dismissed || []).forEach(function (k) {
        var m = /^(director|writer|actor):(.+)$/.exec(String(k));
        if (m) list.push({ key: "prompt:" + k, kind: "prompt", name: m[2], type: "filmografia", dismissKey: k });
      });
    } catch (e) {}
    return list;
  }
  var LX_COLL_SWITCH_AT = 0;
  var LX_COLL_APPLIED = { layout: null, size: null };
  function lxCollSwitchLayout(layout) {
    /* Trava de troca removida (3ª rodada): o bloqueio de 350 ms
       descartava o segundo clique e a exibição às vezes não trocava
       — e a troca que já tinha começado ficava presa, com uma capa
       em zoom gigante ocupando a tela. A troca é idempotente e o
       lxCollScan é barato: trocar para a exibição atual não faz
       nada, e qualquer outro clique vale na hora. */
    var v = lxCollViewState(); if (v.layout === layout) return;
    v.layout = layout; lxCollViewSave(v);
    try { window.dispatchEvent(new CustomEvent("lx-coll-view", { detail: v })); } catch (e) {}
    lxCollScan();
  }
  function lxCollSwitchSize(size) {
    var v = lxCollViewState(); if (v.size === size) return;
    v.size = size; lxCollViewSave(v);
    try { window.dispatchEvent(new CustomEvent("lx-coll-view", { detail: v })); } catch (e) {}
    lxCollScan();
  }
  function lxCollScan() {
    try {
      /* A aba Coleções não está na tela durante a importação — e a
         varredura dela (sugestões de rede, grupos) competia com a
         detecção e ajudava a travar o app (run 43). */
      var impTa = document.querySelector ? document.querySelector("textarea[aria-label=\"Lista de títulos, um por linha\"]") : null;
      if (impTa) return;
      lxCollCss();
      var section = document.querySelector ? document.querySelector('section[aria-label="Coleções"]') : null;
      var restoreBtn = document.querySelector ? document.querySelector(".lx-restore-btn") : null;
      if (!section) { if (restoreBtn) restoreBtn.style.display = "none"; return; }
      var view = lxCollViewState();
      var types = lxCollTypesState();
      section.classList ? null : null;
      /* Renomeando (2026-12-10, 6ª rodada — as letras distorcidas ao
         editar): o input é controlado e o React redesenha o cartão a
         cada tecla, zerando as classes da camada; a varredura as
         recolocava em até 1 s e as regras !important de Lista P/G
         (padding do cabeçalho, tamanho do nome) ligavam e desligavam
         enquanto o Daniel digitava — o formulário refluía a cada
         tecla e as letras saíam da caixa. Enquanto houver um
         formulário de renomear aberto, a camada não toca em nada na
         seção: tira as classes dela do cartão uma vez e volta na
         próxima varredura. Quando o formulário fecha, a varredura
         normal recoloca tudo. */
      var renInput = section.querySelector ? section.querySelector('form input[aria-label^="Novo nome"]') : null;
      if (renInput) {
        var renCard = renInput, renGuard = 0;
        while (renCard && renGuard < 6) {
          var rcls = String(renCard.className || "");
          if (rcls.indexOf("rounded-2xl") >= 0 && rcls.indexOf("overflow-hidden") >= 0) break;
          renCard = renCard.parentElement; renGuard++;
        }
        if (renCard) {
          try {
            renCard.className = String(renCard.className || "").replace("lx-coll-card", "").replace("lx-coll-open-card", "").replace(/\s+/g, " ").trim();
          } catch (e) {}
        }
        return;
      }
      /* Trava anti-zoom (3ª rodada): se alguma capa dentro das
         Coleções estiver maior que a tela (o bug do zoom gigante),
         volta sozinha para Lista em vez de travar o app. 4ª rodada:
         valia só no Carrossel — e o culpado era o fundo do Carrossel
         (.lx-car-bg, uma div com a imagem de fundo, não um <img>),
         que ficava no cartão ao voltar para Lista e cobria a tela
         inteira. Agora a trava olha imgs E fundos/pastas, em
         qualquer exibição. */
      try {
        var vw = window.innerWidth || 360, vh = window.innerHeight || 640, zoomed = false;
        var cimgs = section.querySelectorAll ? section.querySelectorAll("img") : [];
        for (var zi = 0; zi < cimgs.length; zi++) {
          var r = cimgs[zi].getBoundingClientRect ? cimgs[zi].getBoundingClientRect() : null;
          if (r && r.width > vw * 0.98 && r.height > vh * 0.55) { zoomed = true; break; }
        }
        if (!zoomed && section.querySelectorAll) {
          var bigs = section.querySelectorAll(".lx-car-bg, .lx-folder");
          for (var bi = 0; bi < bigs.length; bi++) {
            var rb = bigs[bi].getBoundingClientRect ? bigs[bi].getBoundingClientRect() : null;
            if (rb && rb.width > vw * 0.98 && rb.height > vh * 0.55) { zoomed = true; break; }
          }
        }
        if (zoomed && view.layout !== "lista") { view.layout = "lista"; lxCollViewSave(view); }
        if (zoomed && view.layout === "lista") {
          var stray = section.querySelectorAll ? section.querySelectorAll(".lx-car-bg, .lx-folder") : [];
          for (var si = 0; si < stray.length; si++) {
            try { if (stray[si].parentElement) stray[si].parentElement.removeChild(stray[si]); } catch (e) {}
          }
        }
      } catch (e) {}
      if (String(section.className || "").indexOf("lx-layout-") < 0) LX_COLL_APPLIED = { layout: null, size: null };
      if (LX_COLL_APPLIED.layout !== view.layout || LX_COLL_APPLIED.size !== view.size) {
        var cls = String(section.className || "");
        ["lx-layout-lista", "lx-layout-pasta", "lx-layout-carrossel"].forEach(function (c) { cls = cls.replace(c, ""); });
        ["lx-coll-size-small", "lx-coll-size-medium", "lx-coll-size-large"].forEach(function (c) { cls = cls.replace(c, ""); });
        section.className = (cls + " lx-layout-" + view.layout + " lx-coll-size-" + view.size).replace(/\s+/g, " ").trim();
        LX_COLL_APPLIED = { layout: view.layout, size: view.size };
      }
      /* dev69: um controle Exibição só. O oficial 1.0.2 portou a
         camada antiga (menu Exibição da camada) sobre o controle novo
         da fonte e duplicou na tela. Se a fonte está presente, qualquer
         menu/botão Exibição da camada é removido — nunca dois. */
      try {
        if (section.querySelector && section.querySelector("[data-lx-coll-view-ctrls]")) {
          var dupBtns = section.querySelectorAll(".lx-coll-ctrls [data-lx-view-btn], .lx-coll-ctrls [data-lx-menu=\"view\"]");
          for (var dbi = 0; dbi < dupBtns.length; dbi++) if (dupBtns[dbi].parentElement) dupBtns[dbi].parentElement.removeChild(dupBtns[dbi]);
          var dupPanels = section.querySelectorAll(".lx-coll-ctrls .lx-coll-menu[data-menu=\"view\"]");
          for (var dpi = 0; dpi < dupPanels.length; dpi++) if (dupPanels[dpi].parentElement) dupPanels[dpi].parentElement.removeChild(dupPanels[dpi]);
        }
      } catch (e) {}
      var head = section.querySelector ? section.querySelector(".lx-coll-ctrls") : null;
      if (!head) {
        /* Dois botõezinhos, e as opções abrem num painel ao clicar
           (2026-12-09, 2ª rodada): a parte de cima tinha 18 botões
           na tela e virava uma bagunça. Agora só "Exibição" e "Tipos
           de coleção" ficam visíveis, mais o "Guardadas" do histórico. */
        head = lxEl("div", "lx-coll-ctrls");
        var topRow = lxEl("div", "lx-coll-ctrl");
        function lxCollMenuBtn(label, menuId) {
          var mb = lxEl("button", "lx-coll-menu-btn", label);
          mb.type = "button"; mb.setAttribute("aria-expanded", "false"); mb.setAttribute("data-lx-menu", menuId);
          mb.addEventListener("click", function () {
            var open = mb.getAttribute("aria-expanded") === "true";
            var panels = head.querySelectorAll ? head.querySelectorAll(".lx-coll-menu") : [];
            for (var pi = 0; pi < panels.length; pi++) panels[pi].style.display = "none";
            var btns = head.querySelectorAll ? head.querySelectorAll(".lx-coll-menu-btn") : [];
            for (var bi = 0; bi < btns.length; bi++) btns[bi].setAttribute("aria-expanded", "false");
            if (!open) {
              var panel = head.querySelector ? head.querySelector('.lx-coll-menu[data-menu="' + menuId + '"]') : null;
              if (panel) panel.style.display = "";
              mb.setAttribute("aria-expanded", "true");
            }
          });
          return mb;
        }
        /* dev68: Exibicao/Tamanho moram na fonte; aqui so Tipos e Guardadas. */
        var typePanel = lxEl("div", "lx-coll-menu");
        typePanel.setAttribute("data-menu", "types"); typePanel.style.display = "none";
        var trow = lxEl("div", "lx-coll-ctrl");
        trow.appendChild(lxEl("span", "lx-coll-lbl", "Tipos"));
        LX_COLL_TYPES.forEach(function (t) {
          var c = lxEl("button", "lx-coll-chip", t.label);
          c.type = "button"; c.setAttribute("aria-pressed", types.visible[t.id] ? "true" : "false");
          c.setAttribute("data-type", t.id);
          c.addEventListener("click", function () {
            var s = lxCollTypesState(); s.visible[t.id] = !s.visible[t.id]; lxCollTypesSave(s); lxCollScan();
          });
          trow.appendChild(c);
        });
        var all = lxEl("button", "lx-coll-mini", "Todas");
        all.type = "button";
        all.addEventListener("click", function () {
          var s = lxCollTypesState();
          LX_COLL_TYPES.forEach(function (t) { s.visible[t.id] = true; });
          lxCollTypesSave(s); lxCollScan();
        });
        var def = lxEl("button", "lx-coll-mini", "Padrão");
        def.type = "button";
        def.addEventListener("click", function () {
          lxCollTypesSave({ visible: Object.assign({}, LX_COLL_DEFAULT_VISIBLE) }); lxCollScan();
        });
        trow.appendChild(all); trow.appendChild(def);
        typePanel.appendChild(trow);
        head.appendChild(typePanel);
        var srcCtrls = section.querySelector ? section.querySelector("[data-lx-coll-view-ctrls]") : null;
        if (srcCtrls && srcCtrls.nextSibling) section.insertBefore(head, srcCtrls.nextSibling);
        else if (srcCtrls) section.appendChild(head);
        else if (section.firstChild) section.insertBefore(head, section.firstChild);
        else section.appendChild(head);
      } else {
        var chips = head.querySelectorAll ? head.querySelectorAll(".lx-coll-chip") : [];
        for (var ci = 0; ci < chips.length; ci++) {
          var ch = chips[ci];
          var lay = ch.getAttribute ? ch.getAttribute("data-layout") : null;
          var sz = ch.getAttribute ? ch.getAttribute("data-size") : null;
          var ty = ch.getAttribute ? ch.getAttribute("data-type") : null;
          if (lay) ch.setAttribute("aria-pressed", view.layout === lay ? "true" : "false");
          else if (sz) ch.setAttribute("aria-pressed", view.size === sz ? "true" : "false");
          else if (ty) ch.setAttribute("aria-pressed", types.visible[ty] ? "true" : "false");
        }
      }
      var h2s = section.querySelectorAll ? section.querySelectorAll("h2") : [];
      for (var hi = 0; hi < h2s.length; hi++) {
        var h = h2s[hi];
        var ht = String(h.textContent || "").trim();
        var vis = null, typeId = null;
        if (ht === "Filmografias") { vis = types.visible.filmografia; typeId = "filmografia"; }
        else if (ht === "Minhas coleções") { vis = types.visible.saga; typeId = "saga"; }
        if (vis === null) continue;
        h.style.display = vis ? "" : "none";
        var sib = h.nextElementSibling;
        var guard = 0;
        while (sib && guard < 4) {
          guard++;
          var tag = sib.tagName || "";
          if (tag === "H2") break;
          if (sib.className && String(sib.className).indexOf("lx-") === 0) break;
          if (typeId === "saga" && tag === "FORM") { sib.style.display = vis ? "" : "none"; break; }
          sib.style.display = vis ? "" : "none";
          sib = sib.nextElementSibling;
        }
      }
      var lists = section.querySelectorAll ? section.querySelectorAll("div.mb-5.space-y-2, div.mb-3.space-y-2") : [];
      for (var li2 = 0; li2 < lists.length; li2++) {
        var lcls = String(lists[li2].className || "");
        if (lcls.indexOf("lx-coll-list") < 0) lists[li2].className = lcls + " lx-coll-list";
      }
      var toggles = section.querySelectorAll ? section.querySelectorAll(".collection-toggle") : [];
      var st = lxCollAutoState();
      for (var ti = 0; ti < toggles.length; ti++) {
        var tg = toggles[ti];
        try { tg.style.pointerEvents = "auto"; } catch (e) {}
        var card = lxCollCardOf(tg);
        if (!card) continue;
        var name = lxCollToggleName(tg);
        var auto = lxCollIsAuto(tg);
        var trueId = card.getAttribute ? Number(card.getAttribute("data-collection-id")) || null : null;
        try { if (trueId) card.setAttribute("data-lx-coll-id", String(trueId)); } catch (e) {}
        var key = lxCollKey(auto ? "filmografia" : "colecao", name);
        /* Materializada mas sem coleção guardada (o Daniel apagou a
           coleção de verdade): o cartão automático volta — senão a
           sugestão sumia para sempre. */
        if (auto && st.materialized[key] && !lxCollStoredByName(name)) { delete st.materialized[key]; lxCollAutoSave(st); }
        if (auto && (st.disapproved[key] || st.materialized[key])) { card.style.display = "none"; continue; }
        card.style.display = "";
        if (String(card.className || "").indexOf("lx-coll-card") < 0) card.className = String(card.className || "") + " lx-coll-card";
        var expanded = tg.getAttribute ? tg.getAttribute("aria-expanded") === "true" : false;
        var ccls = String(card.className || "");
        if (expanded && ccls.indexOf("lx-coll-open-card") < 0) card.className = ccls + " lx-coll-open-card";
        if (!expanded) card.className = String(card.className || "").replace("lx-coll-open-card", "").replace(/\s+/g, " ").trim();
        var header = tg.parentElement;
        /* O controle ficava dentro do próprio botão da coleção
           (botão dentro de botão não clica no Android) — sai para
           o cabeçalho do cartão, fora do botão. */
        if (header && header.tagName === "BUTTON") header = header.parentElement;
        if (auto && header && !card.querySelector(".lx-autocoll-ctrl")) {
          /* Os três botões fecham sobre key/name/auto — e essas são
             var do laço (2026-12-09, 4ª rodada): sem o IIFE, todos
             os botões da lista agiam sobre a ÚLTIMA coleção, e o
             toque na coleção certa parecia não fazer nada ("não estão
             clicáveis novamente"). Cada cartão ganha as suas. */
          (function (key, name, auto, header, card) {
            var ctrl = lxEl("div", "lx-autocoll-ctrl");
            var okB = lxEl("button", "lx-ok", "✓");
            okB.type = "button"; okB.setAttribute("aria-label", "Manter a coleção " + name);
            okB.addEventListener("click", function (ev) {
              ev.stopPropagation();
              /* 14ª rodada Dev: o ✓ era só a flag "approved" sem
                 efeito — parecia não clicável, e o verdadeiro OK era
                 o ✎ (que não existe mais). Agora o ✓ é o aceitar de
                 verdade (lxCollAccept): materializa, esconde o
                 pendente na hora e invalida o estado. */
              lxCollAccept("filmografia", name, "filmography", lxCollAutoItemIds(name),
                { button: okB, hide: function () { try { card.style.display = "none"; } catch (e) {} } });
            });
            var noB = lxEl("button", null, "✕");
            noB.type = "button"; noB.setAttribute("aria-label", "Dispensar a coleção " + name);
            noB.addEventListener("click", function (ev) {
              ev.stopPropagation();
              var s2 = lxCollAutoState();
              s2.disapproved[key] = { type: "filmografia", name: name, kind: "filmography", itemIds: lxCollAutoItemIds(name), at: Date.now() };
              lxCollAutoSave(s2);
              try { card.style.display = "none"; } catch (e) {}
            });
            /* 14ª rodada Dev: o ✎ "editar" da camada foi removido —
               ele era o verdadeiro OK disfarçado, e confundia com o
               lápis original do cartão guardado. Pendente = só OK +
               X; editar volta a ser só o lápis original do cartão
               guardado (renomear). */
            ctrl.appendChild(okB); ctrl.appendChild(noB);
            ctrl.style.position = "relative"; ctrl.style.zIndex = "5";
            /* Se o cabeçalho estiver dentro de algum botão (o React
               remontou o cartão de outro jeito), o controle vai para
               o cartão, absoluto no canto — nunca dentro de botão. */
            var slot = card.querySelector ? card.querySelector(".lx-autocoll-slot") : null;
            var insideBtn = false;
            try { insideBtn = !!(header.closest && header.closest("button")); } catch (e) { insideBtn = false; }
            if (slot) {
              ctrl.style.position = "relative"; ctrl.style.zIndex = "5";
              slot.appendChild(ctrl);
            } else if (insideBtn && card) {
              ctrl.style.position = "absolute"; ctrl.style.top = "8px"; ctrl.style.right = "8px";
              try { if (card.style) card.style.position = "relative"; } catch (e) {}
              card.appendChild(ctrl);
            } else {
              header.appendChild(ctrl);
            }
          })(key, name, auto, header, card);
        }
        if (expanded) {
          var expDiv = null;
          var kids = card.children || [];
          for (var ki = 0; ki < kids.length; ki++) {
            if (String(kids[ki].className || "").indexOf("view-enter") >= 0) { expDiv = kids[ki]; break; }
          }
          if (expDiv) {
            if (String(expDiv.className || "").indexOf("lx-coll-open") < 0) expDiv.className = String(expDiv.className || "") + " lx-coll-open";
            var grid = expDiv.querySelector ? expDiv.querySelector("div.grid") : null;
            if (grid) {
              var gcls = String(grid.className || "").replace(/lx-coll-grid--\w+/g, "").replace(/lx-coll-size-\w+/g, "").trim();
              grid.className = gcls + " lx-coll-size-" + view.size;
              var cells = grid.querySelectorAll ? grid.querySelectorAll("button") : [];
              var collRef = auto ? null : (trueId ? lxCollStoredById(trueId) : lxCollStoredByName(name));
              var ids = auto ? lxCollAutoItemIds(name) : (collRef ? collRef.itemIds : []);
              for (var ci2 = 0; ci2 < cells.length; ci2++) {
                var cell = cells[ci2];
                if (cell.querySelector && cell.querySelector(".lx-rm")) continue;
                var rm = lxEl("span", "lx-rm", "×");
                rm.setAttribute("role", "button");
                rm.setAttribute("aria-label", "Tirar este título da coleção");
                (function (cellEl) {
                  rm.addEventListener("click", function (ev) {
                    ev.stopPropagation(); ev.preventDefault();
                    var title = String(cellEl.textContent || "").replace(/×/g, "").trim();
                    var it = lxFindItemByTitle(title);
                    if (!it) return;
                    if (auto) {
                      var rest = ids.filter(function (x) { return x !== it.id; });
                      lxCollMaterialize("filmografia", name, "filmography", rest);
                    } else if (collRef) {
                      var rest2 = collRef.itemIds.filter(function (x) { return x !== it.id; });
                      ACTIONS.setCollectionItems({ collectionId: collRef.coll.id, itemIds: rest2 });
                    }
                    lxRefreshApp();
                    setTimeout(function () { lxCollScan(); }, 800);
                  });
                })(cell);
                try {
                  var cs = String(cell.className || "");
                  if (cs.indexOf("relative") < 0) cell.className = cs + " relative";
                  cell.appendChild(rm);
                } catch (e) {}
              }
            }
          }
        }
        /* O fundo do Carrossel e a pastinha só existem na exibição
           deles (2026-12-09, 4ª rodada — zoom gigante ao voltar para
           Lista): a limpeza antiga morava DENTRO do "se pasta ou
           carrossel", então na Lista ela nunca rodava — o fundo
           ficava no cartão e, sem o pai posicionado, cobria a tela
           com o primeiro pôster. Agora cada exibição tira o que não
           é dela. */
        if (card.getAttribute && card.getAttribute("data-coll-layout")) {
          /* dev68: capa/fundo ja nascem na fonte; nada a injetar. */
        } else if (view.layout === "lista") {
          var f0 = card.querySelector ? card.querySelector(".lx-folder") : null;
          if (f0 && f0.parentElement) f0.parentElement.removeChild(f0);
          var b0 = card.querySelector ? card.querySelector(".lx-car-bg") : null;
          if (b0 && b0.parentElement) b0.parentElement.removeChild(b0);
        } else {
          var ids2 = auto ? lxCollAutoItemIds(name) : (function () { var r = trueId ? lxCollStoredById(trueId) : lxCollStoredByName(name); return r ? r.itemIds : []; })();
          var headRow = tg.parentElement;
          if (view.layout === "pasta") {
            var b2p = card.querySelector ? card.querySelector(".lx-car-bg") : null;
            if (b2p && b2p.parentElement) b2p.parentElement.removeChild(b2p);
            var folderSig = ids2.slice(0, 4).map(function (id) { return id + ":" + (lxCollPosterOf(id) || ""); }).join("|");
            var folderEl = card.querySelector(".lx-folder");
            if (folderEl && folderEl.getAttribute("data-sig") !== folderSig) {
              folderEl.innerHTML = lxCollFolderHtml(ids2);
              folderEl.setAttribute("data-sig", folderSig);
            }
            if (headRow && !folderEl) {
              var folder = lxEl("div", "lx-folder");
              folder.setAttribute("data-sig", folderSig);
              folder.innerHTML = lxCollFolderHtml(ids2);
              folder.addEventListener("click", function () {
                try {
                  var host = this && this.parentElement ? this.parentElement : null;
                  var t = host && host.querySelector ? host.querySelector(".collection-toggle") : null;
                  if (t) t.click();
                } catch (e) {}
              });
              card.insertBefore(folder, card.firstChild);
            }
          } else if (view.layout === "carrossel") {
            var f2c = card.querySelector ? card.querySelector(".lx-folder") : null;
            if (f2c && f2c.parentElement) f2c.parentElement.removeChild(f2c);
            var bgUrl2 = ids2.length ? lxCollPosterOf(ids2[0]) : null;
            var bgEl = card.querySelector(".lx-car-bg");
            if (bgEl && bgEl.getAttribute("data-sig") !== (bgUrl2 || "")) {
              bgEl.setAttribute("data-sig", bgUrl2 || "");
              if (bgUrl2) { bgEl.style.background = ""; bgEl.style.backgroundImage = "url(\"" + String(bgUrl2).replace(/"/g, "") + "\")"; }
              else { bgEl.style.backgroundImage = ""; bgEl.style.background = "linear-gradient(135deg,#1a1a1e,#0E0E11)"; }
            }
            if (!bgEl) {
              var bg = lxEl("div", "lx-car-bg");
              bg.setAttribute("data-sig", bgUrl2 || "");
              if (bgUrl2) bg.style.backgroundImage = "url(\"" + String(bgUrl2).replace(/"/g, "") + "\")";
              else bg.style.background = "linear-gradient(135deg,#1a1a1e,#0E0E11)";
              card.insertBefore(bg, card.firstChild);
            }
          }
        }
      }
      var sugg = LX_COLL_SUGGESTIONS;
      LX_COLL_TYPES.forEach(function (t) {
        if (t.id === "filmografia") return; /* filmografia é a lista automática da original; sagas agora têm seção própria */
        var list = sugg.filter(function (s) { return s.type === t.id; });
        var sec = section.querySelector ? section.querySelector('.lx-coll-type[data-type="' + t.id + '"]') : null;
        if (!types.visible[t.id] || !list.length) { if (sec) sec.style.display = "none"; return; }
        if (!sec) {
          sec = lxEl("div", "lx-coll-type lx-coll-layout-anim");
          sec.setAttribute("data-type", t.id);
          section.appendChild(sec);
        }
        sec.style.display = "";
        var sig = view.layout + "/" + view.size + "|" + list.map(function (s) { return s.name + ":" + s.itemIds.length + ":" + (s.itemIds[0] ? (lxCollPosterOf(s.itemIds[0]) || "") : ""); }).join("|");
        if (sec.getAttribute("data-sig") === sig) return;
        sec.setAttribute("data-sig", sig);
        while (sec.firstChild) sec.removeChild(sec.firstChild);
        sec.appendChild(lxEl("h2", "font-display mb-2 text-lg text-[var(--text)]", t.label));
        var suggList = lxEl("div", "lx-coll-list lx-sugg-list");
        sec.appendChild(suggList);
        list.forEach(function (s) {
          var card2 = lxEl("div", "lx-sugg-card lx-coll-card" + (view.layout === "pasta" ? " lx-sugg-pasta" : view.layout === "carrossel" ? " lx-sugg-car" : ""));
          var head2 = lxEl("div", "lx-sugg-head");
          var nm = lxEl("button", "lx-sugg-name");
          nm.type = "button";
          nm.innerHTML = "<b></b><span></span>";
          var bEl = nm.querySelector ? nm.querySelector("b") : null;
          var sEl = nm.querySelector ? nm.querySelector("span") : null;
          if (bEl) bEl.textContent = s.name;
          if (sEl) sEl.textContent = s.itemIds.length + " títulos · sugerido automaticamente";
          nm.addEventListener("click", function () {
            var tl = card2.querySelector ? card2.querySelector(".lx-sugg-titles") : null;
            if (tl) {
              var opening = tl.style.display === "none";
              tl.style.display = opening ? "" : "none";
              /* Painel de titulos em largura total, nunca espremido. */
              try { card2.classList.toggle("lx-sugg-titles-open", opening); card2.classList.toggle("lx-coll-open-card", opening); } catch (e) {}
            }
          });
          head2.appendChild(nm);
          var ok2 = lxEl("button", "lx-coll-chip lx-ok-chip", "✓ Manter");
          ok2.type = "button";
          ok2.addEventListener("click", function () {
            /* 14ª rodada Dev: antes materializava mas sem invalidar
               o estado — a guardada só aparecia no próximo refetch.
               Agora é o mesmo aceitar de verdade da filmografia
               (lxCollAccept): materializa, esconde o cartão na hora
               e invalida. */
            lxCollAccept(s.type, s.name, s.kind || "saga", s.itemIds,
              { button: ok2, hide: function () { try { if (card2.parentElement) card2.parentElement.removeChild(card2); } catch (e) {} } });
          });
          var no2 = lxEl("button", "lx-coll-chip", "✕");
          no2.type = "button";
          no2.addEventListener("click", function () {
            var st2 = lxCollAutoState();
            st2.disapproved[lxCollKey(s.type, s.name)] = { type: s.type, name: s.name, kind: s.kind || "saga", itemIds: s.itemIds, at: Date.now() };
            lxCollAutoSave(st2);
            try { if (card2.parentElement) card2.parentElement.removeChild(card2); } catch (e) {}
          });
          var actions2 = lxEl("div", "lx-sugg-actions");
          actions2.appendChild(ok2); actions2.appendChild(no2);
          card2.appendChild(head2);
          card2.appendChild(actions2);
          var titles = lxEl("div", "lx-sugg-titles");
          titles.style.display = "none";
          /* dev67: pendente/sugestao usa o mesmo renderizador visual:
             pastinha na Pasta, fundo sem toque no Carrossel. */
          try {
            var layNow = lxCollViewState().layout;
            if (layNow === "pasta") {
              var fS = lxEl("div", "lx-folder");
              fS.innerHTML = lxCollFolderHtml(s.itemIds);
              fS.addEventListener("click", function () { nm.click(); });
              card2.insertBefore(fS, card2.firstChild);
            } else if (layNow === "carrossel") {
              card2.style.position = "relative";
              var bgS = lxEl("div", "lx-car-bg");
              var uS = s.itemIds.length ? lxCollPosterOf(s.itemIds[0]) : null;
              if (uS) bgS.style.backgroundImage = "url(\"" + String(uS).replace(/"/g, "") + "\")";
              else bgS.style.background = "linear-gradient(135deg,#1a1a1e,#0E0E11)";
              card2.insertBefore(bgS, card2.firstChild);
              head2.style.position = "relative"; head2.style.zIndex = "2";
            }
          } catch (e) {}
          s.itemIds.forEach(function (id) {
            var it = null;
            try { it = findItem(id); } catch (e) {}
            if (!it) return;
            titles.appendChild(lxEl("div", null, it.title + (it.year ? " (" + it.year + ")" : "")));
          });
          card2.appendChild(titles);
          suggList.appendChild(card2);
        });
      });
      var rlist = lxCollRestoreList();
      /* O botão "Guardadas" agora vive dentro do cabeçalho da aba
         Coleções (não mais fixo no canto da tela, onde tampava os
         Ajustes). Só aparece quando há algo guardado. */
      var rb2 = head ? head.querySelector(".lx-restore-btn") : null;
      if (rb2) rb2.style.display = rlist.length ? "" : "none";
      var collSig = "";
      try { var dbItems = loadDb().items || []; collSig = dbItems.length + ":" + dbItems.reduce(function (m, it) { return Math.max(m, it.id || 0); }, 0); } catch (e) {}
      if (collSig !== LX_COLL_SIG) { LX_COLL_SIG = collSig; lxCollBuildNetSuggestions(); }
      lxCollScheduleTick(1200);
    } catch (e) { /* a aba Coleções segue como a original */ }
  }
  function lxCollRestorePanel() {
    try {
      var old = document.querySelector ? document.querySelector(".lx-restore-panel") : null;
      if (old) { if (old.parentElement) old.parentElement.removeChild(old); return; }
      var list = lxCollRestoreList();
      var overlay = lxEl("div", "lx-restore-panel");
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-label", "Coleções dispensadas e apagadas");
      overlay.innerHTML = "<div style=\"position:fixed;inset:0;z-index:9999;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.55);padding:16px\">"
        + "<div style=\"width:100%;max-width:420px;border-radius:20px;border:1px solid var(--border);background:var(--surface);padding:18px;box-shadow:0 12px 40px rgba(0,0,0,.4)\">"
        + "<p style=\"margin:0 0 4px;font-family:var(--font-display,inherit);font-size:18px;color:var(--text)\">Coleções guardadas</p>"
        + "<p style=\"margin:0 0 12px;font-size:13px;color:var(--dim)\">As que foram dispensadas, apagadas ou recusadas — marque as que quiser e toque em Restaurar para trazer de volta, ou em Apagar para apagar de vez.</p>"
        + "<div class=\"lx-restore-list\"></div>"
        + "<button type=\"button\" data-act=\"close\" style=\"width:100%;margin-top:14px;border-radius:999px;background:var(--surface2);padding:11px;font-size:14px;color:var(--text)\">Fechar</button>"
        + "</div></div>";
      var listEl = overlay.querySelector ? overlay.querySelector(".lx-restore-list") : null;
      if (!list.length && listEl) {
        listEl.appendChild(lxEl("p", null, "Nada por aqui — nenhuma coleção dispensada ou apagada."));
      }
      var checked = {};
      list.forEach(function (r, ri) { checked[ri] = true; });
      function lxRestoreOne(r) {
        try {
          var st2 = lxCollAutoState();
          if (r.kind === "disapproved") { delete st2.disapproved[r.key]; lxCollAutoSave(st2); }
          else if (r.kind === "deleted") {
            st2.deleted = st2.deleted.filter(function (x) { return x !== st2.deleted[Number(r.key.split(":")[1])]; });
            lxCollAutoSave(st2);
            ACTIONS.createCollection({ name: r.name, kind: r.collKind || "saga", itemIds: r.itemIds || [] });
          } else if (r.kind === "prompt") {
            var d = loadDb();
            d.dismissed = (d.dismissed || []).filter(function (k) { return k !== r.dismissKey; });
            saveDb();
          }
        } catch (e) {}
      }
      function lxDeleteStoredOne(r) {
        /* Apagar de vez: some do histórico e não volta sozinho. Para
           uma dispensada, apagar é o mesmo que tirar da lista de
           guardadas — a sugestão pode reaparecer depois, como nova. */
        try {
          var st2 = lxCollAutoState();
          if (r.kind === "disapproved") { delete st2.disapproved[r.key]; lxCollAutoSave(st2); }
          else if (r.kind === "deleted") {
            st2.deleted = st2.deleted.filter(function (x) { return x !== st2.deleted[Number(r.key.split(":")[1])]; });
            lxCollAutoSave(st2);
          } else if (r.kind === "prompt") {
            var d = loadDb();
            d.dismissed = (d.dismissed || []).filter(function (k) { return k !== r.dismissKey; });
            saveDb();
          }
        } catch (e) {}
      }
      list.forEach(function (r, ri) {
        var row = lxEl("div", "lx-balloon-row");
        var cb = document.createElement("input");
        cb.type = "checkbox"; cb.checked = true;
        cb.setAttribute("aria-label", "Selecionar " + r.name);
        cb.addEventListener("change", function () { checked[ri] = cb.checked; });
        row.appendChild(cb);
        row.appendChild(lxEl("span", null, r.name + " · " + (r.type === "filmografia" ? "Filmografia" : r.type === "colecao" ? "Coleção" : r.type === "prompt" ? "Filmografia (2 títulos)" : r.type)));
        var b = lxEl("button", "lx-gold-btn", "Restaurar");
        b.type = "button";
        b.addEventListener("click", function () {
          b.disabled = true; b.textContent = "Restaurando…";
          lxRestoreOne(r);
          lxRefreshApp();
          setTimeout(function () { if (overlay.parentElement) overlay.parentElement.removeChild(overlay); lxCollScan(); }, 500);
        });
        row.appendChild(b);
        var del = lxEl("button", "lx-ghost-btn", "Apagar");
        del.type = "button";
        del.setAttribute("aria-label", "Apagar de vez " + r.name);
        del.addEventListener("click", function () {
          lxDeleteStoredOne(r);
          if (row.parentElement) row.parentElement.removeChild(row);
          lxCollScan();
        });
        row.appendChild(del);
        if (listEl) listEl.appendChild(row);
      });
      if (list.length && listEl) {
        var bulk = lxEl("div", "lx-balloon-actions");
        var rbAll = lxEl("button", "lx-gold-btn", "Restaurar selecionadas");
        rbAll.type = "button";
        rbAll.addEventListener("click", function () {
          list.forEach(function (r, ri) { if (checked[ri]) lxRestoreOne(r); });
          lxRefreshApp();
          setTimeout(function () { if (overlay.parentElement) overlay.parentElement.removeChild(overlay); lxCollScan(); }, 500);
        });
        var dbAll = lxEl("button", "lx-ghost-btn", "Apagar selecionadas");
        dbAll.type = "button";
        dbAll.addEventListener("click", function () {
          list.forEach(function (r, ri) { if (checked[ri]) lxDeleteStoredOne(r); });
          if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
          lxCollScan();
        });
        var clearAll = lxEl("button", "lx-ghost-btn", "Limpar tudo");
        clearAll.type = "button";
        clearAll.addEventListener("click", function () {
          try {
            var st2 = lxCollAutoState();
            st2.disapproved = {}; st2.deleted = []; lxCollAutoSave(st2);
          } catch (e) {}
          if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
          lxCollScan();
        });
        bulk.appendChild(rbAll); bulk.appendChild(dbAll); bulk.appendChild(clearAll);
        listEl.appendChild(bulk);
      }
      overlay.addEventListener("click", function (ev) {
        var t = ev.target;
        if (t && t.getAttribute && t.getAttribute("data-act") === "close") {
          if (overlay.parentElement) overlay.parentElement.removeChild(overlay);
        }
      });
      document.body.appendChild(overlay);
    } catch (e) {}
  }
  try {
    var lxOrigDeleteCollection = ACTIONS.deleteCollection;
    if (typeof lxOrigDeleteCollection === "function" && !ACTIONS.deleteCollection.__lxArchive) {
      var lxWrappedDeleteCollection = function (args) {
        try {
          var d = loadDb();
          var c = (d.collections || []).filter(function (x) { return x.id === args.id; })[0];
          if (c) {
            var ids = (d.links || []).filter(function (l) { return l.collectionId === c.id; }).map(function (l) { return l.itemId; });
            var st = lxCollAutoState();
            st.deleted.push({ name: c.name, kind: c.kind, itemIds: ids, at: Date.now() });
            lxCollAutoSave(st);
          }
        } catch (e) {}
        return lxOrigDeleteCollection(args);
      };
      lxWrappedDeleteCollection.__lxArchive = true;
      ACTIONS.deleteCollection = lxWrappedDeleteCollection;
    }
  } catch (e) {}
  try { window.addEventListener("lx-coll-view", function () { lxSoon("coll", lxCollScan, 60); }); } catch (e) {}
  window.__lxColl = { types: lxCollTypesState, view: lxCollViewState, suggestions: function () { return LX_COLL_SUGGESTIONS; },
    localSuggestions: lxCollSuggestionsLocal, switchLayout: lxCollSwitchLayout, switchSize: lxCollSwitchSize,
    scan: lxCollScan, compute: lxCollBuildNetSuggestions, restoreList: lxCollRestoreList,
    autoState: lxCollAutoState, netTick: lxCollNetTick, materialize: lxCollMaterialize, accept: lxCollAccept };
  var LX_COLL_SCAN_PENDING = false;
  function lxCollScanSoon() {
    if (LX_COLL_SCAN_PENDING) return;
    LX_COLL_SCAN_PENDING = true;
    setTimeout(function () { LX_COLL_SCAN_PENDING = false; lxCollScan(); }, 500);
  }
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxCollObs = new MutationObserver(function () { lxCollScanSoon(); });
      lxCollObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { lxCollScanSoon(); }, 1000); } catch (e) {}
  try { lxCollScan(); lxCollBuildNetSuggestions(); } catch (e) {}

})();
