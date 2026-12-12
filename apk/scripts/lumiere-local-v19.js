/* =====================================================================
   Lumière Web — camada local (substitui SOMENTE o transporte/servidor)

   O app acima desta camada é o código original da Lumière 1.0, byte a
   byte: ele conversa com o servidor chamando ações por POST em
   "./actions" com {action, args} e lendo {data} / {error} da resposta.
   Aqui, esse mesmo contrato é atendido dentro do navegador:
   - o catálogo, as coleções, os ajustes e o progresso de episódios
     ficam salvos neste aparelho (localStorage);
   - as buscas e os dados externos vão direto do navegador às mesmas
     fontes públicas que o servidor consultava (OMDb, TVmaze, Kitsu,
     Jikan, Wikidata, TMDB com a chave do próprio usuário).
   Nada de design, texto ou comportamento do app muda por causa disto.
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
  var APP_VERSION = "1.0.1";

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
      if (!persisted.keySaved) throw new Error("Não consegui guardar a escolha do banco de dados neste aparelho. Libere espaço e tente de novo.");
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
    lxDbChoiceError = lxWriteDbChoiceKey(null) ? null : "Não consegui apagar a escolha do banco de dados neste aparelho.";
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
    else if (!keySaved || !verified) lxDbChoiceError = "Não consegui guardar a escolha do banco de dados neste aparelho. Libere espaço e tente de novo.";
    else lxDbChoiceError = "A escolha do banco de dados ficou guardada, mas o restante do app não coube no armazenamento deste aparelho. Libere espaço para não perder mudanças.";
    return { choice: choice, keySaved: keySaved && verified, dbSaved: dbSaved, saved: keySaved && dbSaved && verified };
  }
  function lxDbEnabled() { return lxDbChoice() === true; }
  /* Rede detectada com honestidade (dev62). A causa raiz da busca
     offline vazia: no WebView do Android dentro do Capacitor,
     navigator.onLine fica true em modo avião — o WebView não
     aprende conectividade sozinho. Quem sabe a verdade no APK é o
     plugin @capacitor/network, que pergunta ao Android
     (getStatus + networkStatusChange). Na Web/página, quem sabe é
     o navegador: navigator.onLine + eventos online/offline. Os
     dois alimentam o MESMO estado aqui, e a mudança vinda do
     plugin é anunciada com os eventos online/offline de sempre,
     para o estado online do App (que já ouve esses eventos)
     acompanhar sem uma segunda lógica. E mesmo se toda detecção
     mentir, o candidato do banco nunca é descartado por falha de
     rede (ver lxDbSuggestions) — a detecção honesta é a segunda
     defesa, não a única. */
  var lxNet = { connected: null, source: null, at: 0 };
  var lxNetPluginWired = false;
  function lxNetPlugin() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Network; }
    catch (e) { return null; }
  }
  function lxNetApply(connected, source) {
    if (typeof connected !== "boolean") return;
    var changed = lxNet.connected !== connected;
    lxNet.connected = connected;
    lxNet.source = source;
    lxNet.at = Date.now();
    /* Só o plugin anuncia: evento do navegador já nasceu anunciado,
       e reanunciar criaria eco. O anúncio é o que alimenta o
       estado online do App no APK, onde o navegador nunca avisa. */
    if (changed && source === "capacitor") lxNetAnnounce();
    /* Rede voltou: completa o que nasceu do banco offline (dev63). */
    if (connected && changed) lxEnrichSoon("rede", 500);
  }
  function lxNetAnnounce() {
    if (lxNet.connected === null) return;
    try { window.dispatchEvent(new Event(lxNet.connected ? "online" : "offline")); } catch (e) {}
  }
  function lxNetWirePlugin() {
    if (lxNetPluginWired) return true;
    var plugin = lxNetPlugin();
    if (!plugin || typeof plugin.getStatus !== "function") return false;
    lxNetPluginWired = true;
    try {
      var got = plugin.getStatus();
      if (got && typeof got.then === "function") {
        got.then(function (st) { lxNetApply(!!(st && st.connected), "capacitor"); })
          .catch(function () { /* sem status, vale o navegador */ });
      }
    } catch (e) { /* idem */ }
    try {
      if (typeof plugin.addListener === "function") {
        var handle = plugin.addListener("networkStatusChange", function (st) {
          lxNetApply(!!(st && st.connected), "capacitor");
        });
        if (handle && typeof handle.catch === "function") handle.catch(function () {});
      }
    } catch (e) { /* sem ouvinte, o getStatus da abertura já vale */ }
    return true;
  }
  try {
    window.addEventListener("online", function () {
      if (!lxNetPluginWired) lxNetApply(true, "navegador");
      lxEnrichSoon("rede", 500);
    });
    window.addEventListener("offline", function () { if (!lxNetPluginWired) lxNetApply(false, "navegador"); });
  } catch (e) { /* sem eventos, navigator.onLine continua valendo */ }
  /* O plugin pode nascer depois desta camada (a ponte nativa entra
     no documento antes, mas não custa conferir): tenta agora e de
     novo em seguida, sem intervalo eterno. */
  if (!lxNetWirePlugin()) {
    [400, 1500, 4000].forEach(function (ms) { setTimeout(lxNetWirePlugin, ms); });
  }
  /* O App monta depois desta camada e pode perder o primeiro
     anúncio: repetir o estado atual em seguida é idempotente
     (setOnline com o mesmo valor) e garante que o estado online
     do App nasce honesto mesmo abrindo em modo avião. */
  [900, 3000].forEach(function (ms) { setTimeout(lxNetAnnounce, ms); });
  function lxForceOffline() {
    try { return !!(loadDb().settings && loadDb().settings.forceOffline); } catch (e) { return false; }
  }
  /* Offline de verdade para a camada: modo offline forçado nos
     Ajustes, plugin dizendo sem rede, ou navegador dizendo sem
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
    st.promise = realFetch(LX_DB_FILES[kind])
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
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
     Access-Control-Allow-Origin para a origem do APK, então a leitura
     funciona direto do WebView. */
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
      /* APK: a chave acabou de chegar, então a classificação brasileira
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
  /* Classificação brasileira multi-fonte (só no APK — a original tem a
     pesquisa profunda do servidor, e a Web só tem o TMDB):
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
     4) O botão "Sugestões fora da minha lista" não existe na interface
        1.0 — o recurso nasceu depois, na versão completa. Os dados já
        viviam aqui (a ação getExternalSuggestions, das mesmas fontes
        sem servidor), então a camada local desenha o botão dentro da
        ficha aberta, logo depois das sugestões da própria lista, com
        a grade de pôsteres e uma prévia própria (detalhe + adicionar
        ao catálogo) para os títulos sugeridos. É só acréscimo de DOM:
        se qualquer parte falhar, a ficha segue exatamente como era.
     5) Atualizações do APK, portadas da Lumière original: a seção
        "Atualizações" nos Ajustes, com o botão "Buscar atualização"
        consultando as releases do GitHub (daniel2mt/lumiere, tags
        lumiere-apk-vX) direto do navegador, sem servidor; a
        verificação automática ao abrir o app, no máximo uma vez por
        dia e só com internet, silenciosa quando não há novidade (o
        resultado fica guardado e aparece na seção); e o sumiço de
        "Adicionar à tela de início", do tutorial de instalação e do
        banner de instalação quando o app roda como APK (Capacitor ou
        window.__LUMIERE_APK__). Na web comum, nada muda: a instalação
        continua oferecida e o tutorial continua lá. */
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
  /* Sugestões fora da lista dentro da ficha (item 4 acima). Tudo aqui
     é acréscimo: a seção é um nó novo entre as seções da ficha, a
     prévia é uma folha própria por cima, e qualquer erro desliga o
     recurso sem tocar no app.
     A grade usa minmax(0,1fr) nas colunas, igual às grades do app
     (grid-cols-3 / sm:grid-cols-6): com 1fr puro, o mínimo automático
     da coluna é a largura do título do cartão sem quebrar linha, e
     títulos longos esticavam cada coluna — os pôsteres abriam
     gigantes, cada um de um tamanho. Com o mínimo em 0, a grade fica
     uniforme no tamanho padrão dos pôsteres do app. */
  try {
    var lxStyle = document.createElement("style");
    lxStyle.textContent =
      ".lx-ext{margin-top:1.75rem}" +
      ".lx-ext-btn{display:inline-flex;align-items:center;gap:.45rem;border:0;cursor:pointer;border-radius:999px;padding:.6rem 1.05rem;font:inherit;font-size:13px;font-weight:600;background:var(--surface2);color:var(--gold)}" +
      ".lx-ext-btn:active{opacity:.7}" +
      ".lx-ext-btn svg{transition:transform .18s ease}" +
      ".lx-ext.open .lx-ext-btn svg{transform:rotate(180deg)}" +
      ".lx-ext-status{margin:.85rem 0 0;font-size:14px;color:var(--dim)}" +
      ".lx-ext-grid{margin-top:.85rem;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.75rem}" +
      "@media(min-width:640px){.lx-ext-grid{grid-template-columns:repeat(6,minmax(0,1fr))}}" +
      ".lx-card{display:block;width:100%;min-width:0;border:0;background:none;padding:0;cursor:pointer;font:inherit;text-align:left}" +
      ".lx-card:active{opacity:.75}" +
      ".lx-card-poster{position:relative;display:block;width:100%;aspect-ratio:2/3;border-radius:.75rem;overflow:hidden;background:var(--surface2);box-shadow:0 1px 2px rgb(0 0 0/.25)}" +
      ".lx-card-poster img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}" +
      ".lx-card-ph{position:absolute;inset:0;display:flex;align-items:flex-end;padding:.6rem;font-size:12px;font-weight:600;line-height:1.3;color:var(--text)}" +
      ".lx-card-badge{position:absolute;right:.35rem;top:.35rem;z-index:2;background:var(--gold);color:#171205;font-size:10px;font-weight:700;border-radius:999px;padding:.18rem .5rem}" +
      ".lx-card-title{display:block;margin-top:.4rem;font-size:13px;font-weight:500;line-height:1.25;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
      ".lx-card-year{display:block;margin-top:.1rem;font-size:12px;color:var(--dim)}" +
      ".lx-sheet{position:fixed;inset:0;z-index:200;background:var(--bg);color:var(--text);overflow-y:auto;font-family:inherit}" +
      ".lx-sheet-in{max-width:42rem;margin:0 auto;padding:1rem 1rem 3rem}" +
      ".lx-sheet-top{display:flex;justify-content:flex-end}" +
      ".lx-x{display:flex;align-items:center;justify-content:center;width:2.4rem;height:2.4rem;border:0;border-radius:999px;background:var(--surface2);color:var(--text);cursor:pointer;font-size:20px;line-height:1}" +
      ".lx-head{display:flex;gap:1rem;margin-top:.5rem}" +
      ".lx-poster{flex:0 0 6.5rem;width:6.5rem;aspect-ratio:2/3;border-radius:.75rem;overflow:hidden;background:var(--surface2)}" +
      ".lx-poster img{width:100%;height:100%;object-fit:cover;display:block}" +
      ".lx-meta{min-width:0;flex:1}" +
      ".lx-meta h2{margin:0;font-size:22px;line-height:1.2;font-weight:700}" +
      ".lx-orig{margin:.3rem 0 0;font-size:13px;color:var(--dim)}" +
      ".lx-line{margin:.45rem 0 0;font-size:14px;color:var(--text)}" +
      ".lx-line.dim{color:var(--dim);font-size:13px}" +
      ".lx-scores{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.6rem}" +
      ".lx-score{background:var(--surface2);border-radius:999px;padding:.28rem .65rem;font-size:12px;color:var(--dim)}" +
      ".lx-score b{color:var(--gold);font-weight:700;margin-left:.3rem}" +
      ".lx-sec{margin-top:1.4rem}" +
      ".lx-sec-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem}" +
      ".lx-sec h3{margin:0 0 .45rem;font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--dim)}" +
      ".lx-sec-head h3{margin-bottom:0}" +
      ".lx-syn{font-size:14px;line-height:1.65;color:var(--text);margin:0}" +
      ".lx-langtog{display:flex;gap:.25rem}" +
      ".lx-langtog button{border:0;cursor:pointer;border-radius:999px;padding:.25rem .6rem;font:inherit;font-size:11px;font-weight:700;background:var(--surface2);color:var(--dim)}" +
      ".lx-langtog button.on{background:var(--gold);color:#171205}" +
      ".lx-people{margin:0;font-size:14px;line-height:1.55}" +
      ".lx-people div{display:flex;gap:.6rem;margin-top:.35rem}" +
      ".lx-people dt{flex:0 0 4.6rem;color:var(--dim)}" +
      ".lx-people dd{margin:0;min-width:0}" +
      ".lx-add{margin-top:1.6rem;width:100%;border:0;cursor:pointer;border-radius:999px;padding:.85rem 1rem;font:inherit;font-size:15px;font-weight:700;background:var(--gold);color:#171205}" +
      ".lx-add:disabled{opacity:.65;cursor:default}" +
      ".lx-add.done{background:var(--surface2);color:var(--gold)}" +
      ".lx-err{margin-top:2.5rem;text-align:center;font-size:14px;color:var(--dim)}";
    (document.head || document.documentElement).appendChild(lxStyle);
  } catch (e) { /* sem o estilo, o botão nem é desenhado */ }
  try {
    var LX_T = {
      pt: { button: "Sugestões fora da minha lista", loading: "Buscando sugestões…", empty: "Nada fora da sua lista por aqui, por enquanto.",
        error: "Não deu para buscar agora. Feche e abra de novo para tentar outra vez.", close: "Fechar", synopsis: "Sinopse",
        director: "Direção", writers: "Roteiro", cast: "Elenco", add: "Adicionar ao catálogo", adding: "Adicionando…",
        added: "Adicionado à sua lista", addError: "Não deu para adicionar. Toque para tentar de novo.",
        detailError: "Não encontrei os dados desse título nas fontes." },
      en: { button: "Suggestions outside my list", loading: "Looking for suggestions…", empty: "Nothing outside your list here, for now.",
        error: "Couldn't load right now. Close and open again to retry.", close: "Close", synopsis: "Synopsis",
        director: "Director", writers: "Writers", cast: "Cast", add: "Add to catalog", adding: "Adding…",
        added: "Added to your list", addError: "Couldn't add it. Tap to try again.",
        detailError: "Couldn't find this title's data in the sources." }
    };
    var lxAddedKeys = {};
    function lxLang() { try { return loadDb().settings.language === "en" ? "en" : "pt"; } catch (e) { return "pt"; } }
    function lxCall(action, args) {
      return Promise.resolve(handleActionCall(JSON.stringify({ action: action, args: args || {} }))).then(function (r) {
        if (r && r.error) throw new Error(r.error);
        return (r && r.data) || {};
      });
    }
    function lxEsc(s) {
      return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }
    function lxStripHtml(s) {
      return String(s == null ? "" : s).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    }
    /* Qual item a ficha aberta mostra: primeiro o rastreado pelas
       leituras da ficha; se o rótulo da ficha não bate (reabertura
       servida do cache, sem nova leitura), procura pelo título. */
    function lxResolveItem(root) {
      var label = (root.getAttribute("aria-label") || "").trim();
      var items = loadDb().items;
      function matches(it) {
        if (!label) return false;
        return [it.title, it.originalTitle, it.titleEn, it.titleJp].some(function (t) { return !!t && String(t).trim() === label; });
      }
      var tracked = null, found = [];
      items.forEach(function (it) {
        if (it.id === lxDetailItemId) tracked = it;
        if (matches(it)) found.push(it);
      });
      if (tracked && (!label || found.indexOf(tracked) >= 0)) return tracked;
      if (found.length === 1) return found[0];
      if (!label && tracked) return tracked;
      return null;
    }
    function lxAnchor(root) {
      var heads = root.querySelectorAll("h3");
      var media = null;
      for (var i = 0; i < heads.length; i++) {
        var t = (heads[i].textContent || "").trim();
        if (/^Sugestões/.test(t) || /^Suggestions/.test(t)) return heads[i].parentElement;
        if (t === "Trailer e imagens" || t === "Trailer & stills") media = heads[i].parentElement;
      }
      return media;
    }
    function lxBuild(root, item) {
      var lang = lxLang();
      var anchor = lxAnchor(root);
      var parent = anchor ? anchor.parentElement : root.querySelector('[class*="max-w-2xl"]');
      if (!parent) return;
      var sec = document.createElement("div");
      sec.className = "lx-ext";
      sec.setAttribute("data-item", String(item.id));
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lx-ext-btn";
      btn.setAttribute("aria-expanded", "false");
      btn.innerHTML = "<span>" + lxEsc(LX_T[lang].button) + "</span>" +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
      var body = document.createElement("div");
      body.hidden = true;
      sec.appendChild(btn);
      sec.appendChild(body);
      if (anchor) parent.insertBefore(sec, anchor.nextSibling);
      else parent.appendChild(sec);
      btn.addEventListener("click", function () { lxToggle(sec, body, btn); });
    }
    function lxToggle(sec, body, btn) {
      var lang = lxLang();
      var itemId = Number(sec.getAttribute("data-item"));
      var willOpen = body.hidden;
      body.hidden = !willOpen;
      sec.classList.toggle("open", willOpen);
      btn.setAttribute("aria-expanded", String(willOpen));
      if (!willOpen || body.getAttribute("data-loaded") === "1" || body.getAttribute("data-loading") === "1") return;
      body.setAttribute("data-loading", "1");
      body.innerHTML = '<p class="lx-ext-status">' + lxEsc(LX_T[lang].loading) + "</p>";
      lxCall("getExternalSuggestions", { itemId: itemId, lang: lang }).then(function (data) {
        body.removeAttribute("data-loading");
        body.setAttribute("data-loaded", "1");
        var list = (data && data.suggestions) || [];
        if (!list.length) {
          body.innerHTML = '<p class="lx-ext-status">' + lxEsc(LX_T[lang].empty) + "</p>";
          return;
        }
        var grid = document.createElement("div");
        grid.className = "lx-ext-grid";
        list.forEach(function (s) { grid.appendChild(lxCard(s, lang)); });
        body.innerHTML = "";
        body.appendChild(grid);
      }).catch(function () {
        body.removeAttribute("data-loading");
        body.innerHTML = '<p class="lx-ext-status">' + lxEsc(LX_T[lang].error) + "</p>";
      });
    }
    function lxCard(s, lang) {
      var title = lang === "pt" && s.titleLocal ? s.titleLocal : s.title;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "lx-card";
      b.setAttribute("data-key", s.sourceKey);
      b.setAttribute("aria-label", title + (s.year ? ", " + s.year : ""));
      var poster = document.createElement("span");
      poster.className = "lx-card-poster";
      if (s.posterUrl) {
        var img = document.createElement("img");
        img.src = s.posterUrl;
        img.alt = "";
        img.loading = "lazy";
        poster.appendChild(img);
      } else {
        var ph = document.createElement("span");
        ph.className = "lx-card-ph";
        ph.textContent = title;
        poster.appendChild(ph);
      }
      if (lxAddedKeys[s.sourceKey]) poster.appendChild(lxBadge(lang));
      var t = document.createElement("span");
      t.className = "lx-card-title";
      t.textContent = title;
      var y = document.createElement("span");
      y.className = "lx-card-year";
      y.textContent = s.year ? String(s.year) : "";
      b.appendChild(poster);
      b.appendChild(t);
      b.appendChild(y);
      b.addEventListener("click", function () { lxOpenSheet(s, lang); });
      return b;
    }
    function lxBadge(lang) {
      var bd = document.createElement("span");
      bd.className = "lx-card-badge";
      bd.textContent = lang === "en" ? "In your list" : "Na sua lista";
      return bd;
    }
    function lxCloseSheet() {
      var old = document.getElementById("lx-sheet");
      if (old) old.remove();
    }
    function lxOpenSheet(s, lang) {
      var T = LX_T[lang];
      lxCloseSheet();
      var sheet = document.createElement("div");
      sheet.className = "lx-sheet";
      sheet.id = "lx-sheet";
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-label", (lang === "pt" && s.titleLocal ? s.titleLocal : s.title) || "");
      sheet.innerHTML =
        '<div class="lx-sheet-in"><div class="lx-sheet-top"><button type="button" class="lx-x" data-lx-close aria-label="' + lxEsc(T.close) + '">×</button></div>' +
        '<p class="lx-ext-status">' + lxEsc(T.loading) + "</p></div>";
      document.body.appendChild(sheet);
      sheet.addEventListener("click", function (e) {
        if (e.target === sheet || (e.target.closest && e.target.closest("[data-lx-close]"))) lxCloseSheet();
      });
      lxCall("getSuggestionDetail", { kind: s.kind, imdbId: s.imdbId, tvmazeId: s.tvmazeId, lang: lang }).then(function (det) {
        if (!document.body.contains(sheet)) return;
        sheet.innerHTML = "";
        sheet.appendChild(lxSheetContent(s, det, lang, sheet));
      }).catch(function () {
        if (!document.body.contains(sheet)) return;
        sheet.innerHTML =
          '<div class="lx-sheet-in"><div class="lx-sheet-top"><button type="button" class="lx-x" data-lx-close aria-label="' + lxEsc(T.close) + '">×</button></div>' +
          '<p class="lx-err">' + lxEsc(T.detailError) + "</p></div>";
      });
    }
    function lxSheetContent(s, det, lang, sheet) {
      var T = LX_T[lang];
      var wrap = document.createElement("div");
      wrap.className = "lx-sheet-in";
      var title = (lang === "pt" && det.titleLocal) || det.title || s.title;
      var orig = det.title && det.title !== title ? det.title : null;
      var meta = [];
      if (det.year) meta.push(det.endYear && det.endYear !== det.year ? det.year + "–" + det.endYear : String(det.year));
      if (det.runtimeMin) meta.push(det.runtimeMin + " min");
      var head =
        '<div class="lx-sheet-top"><button type="button" class="lx-x" data-lx-close aria-label="' + lxEsc(T.close) + '">×</button></div>' +
        '<div class="lx-head"><div class="lx-poster">' +
        (det.posterUrl || s.posterUrl ? '<img src="' + lxEsc(det.posterUrl || s.posterUrl) + '" alt="">' : "") +
        '</div><div class="lx-meta"><h2>' + lxEsc(title) + "</h2>" +
        (orig ? '<p class="lx-orig">' + lxEsc(orig) + "</p>" : "") +
        (meta.length ? '<p class="lx-line">' + lxEsc(meta.join(" • ")) + "</p>" : "") +
        (det.genres && det.genres.length ? '<p class="lx-line dim">' + lxEsc(det.genres.join(", ")) + "</p>" : "") +
        (det.scores && det.scores.length
          ? '<div class="lx-scores">' + det.scores.map(function (sc) {
              return '<span class="lx-score">' + lxEsc(sc.source) + "<b>" + lxEsc(sc.display) + "</b></span>";
            }).join("") + "</div>"
          : "") +
        "</div></div>";
      wrap.innerHTML = head;
      var synPt = lxStripHtml(det.synopsisPt || "");
      var synEn = lxStripHtml(det.synopsisEn || "");
      if (synPt || synEn) {
        var sec = document.createElement("div");
        sec.className = "lx-sec";
        var cur = lang === "pt" && synPt ? "pt" : "en";
        var headRow = document.createElement("div");
        headRow.className = "lx-sec-head";
        var h = document.createElement("h3");
        h.textContent = T.synopsis;
        headRow.appendChild(h);
        var p = document.createElement("p");
        p.className = "lx-syn";
        function paint() { p.textContent = cur === "pt" ? synPt : synEn; }
        if (synPt && synEn) {
          var tog = document.createElement("div");
          tog.className = "lx-langtog";
          ["pt", "en"].forEach(function (lg) {
            var tb = document.createElement("button");
            tb.type = "button";
            tb.textContent = lg.toUpperCase();
            if (lg === cur) tb.className = "on";
            tb.setAttribute("aria-pressed", String(lg === cur));
            tb.addEventListener("click", function () {
              cur = lg;
              paint();
              tog.querySelectorAll("button").forEach(function (x) {
                var on = x.textContent.toLowerCase() === cur;
                x.classList.toggle("on", on);
                x.setAttribute("aria-pressed", String(on));
              });
            });
            tog.appendChild(tb);
          });
          headRow.appendChild(tog);
        }
        paint();
        sec.appendChild(headRow);
        sec.appendChild(p);
        wrap.appendChild(sec);
      }
      var people = [];
      if (det.director) people.push([T.director, det.director]);
      if (det.writers && det.writers.length) people.push([T.writers, det.writers.join(", ")]);
      if (det.castNames && det.castNames.length) people.push([T.cast, det.castNames.slice(0, 8).join(", ")]);
      if (people.length) {
        var dl = document.createElement("dl");
        dl.className = "lx-people lx-sec";
        dl.innerHTML = people.map(function (pr) {
          return "<div><dt>" + lxEsc(pr[0]) + "</dt><dd>" + lxEsc(pr[1]) + "</dd></div>";
        }).join("");
        wrap.appendChild(dl);
      }
      var add = document.createElement("button");
      add.type = "button";
      add.className = "lx-add";
      if (lxAddedKeys[s.sourceKey]) {
        add.disabled = true;
        add.classList.add("done");
        add.textContent = T.added;
      } else {
        add.textContent = T.add;
        add.addEventListener("click", function () {
          add.disabled = true;
          add.textContent = T.adding;
          var displayTitle = s.kind !== "anime" && s.titleLocal && s.title && s.titleLocal.toLowerCase() !== s.title.toLowerCase() ? s.titleLocal : null;
          lxCall("addFromSearch", { kind: s.kind, imdbId: s.imdbId, tvmazeId: s.tvmazeId, displayTitle: displayTitle }).then(function () {
            lxAddedKeys[s.sourceKey] = true;
            add.classList.add("done");
            add.textContent = T.added;
            var card = document.querySelector('.lx-card[data-key="' + s.sourceKey + '"] .lx-card-poster');
            if (card && !card.querySelector(".lx-card-badge")) card.appendChild(lxBadge(lang));
          }).catch(function () {
            add.disabled = false;
            add.textContent = T.addError;
          });
        });
      }
      wrap.appendChild(add);
      return wrap;
    }
    function lxScan() {
      var root = document.querySelector(".detail-open");
      if (!root) return;
      var sec = root.querySelector(".lx-ext");
      var item = lxResolveItem(root);
      if (!item) {
        /* Ficha trocou para um título não resolvido: a seção do
           título anterior não pode ficar visível com sugestões dele. */
        if (sec && lxDetailItemId && Number(sec.getAttribute("data-item")) !== lxDetailItemId) sec.remove();
        return;
      }
      if (sec && Number(sec.getAttribute("data-item")) === item.id) {
        var a = lxAnchor(root);
        if (a && sec.previousElementSibling !== a) a.parentElement.insertBefore(sec, a.nextSibling);
        return;
      }
      if (sec) sec.remove();
      lxBuild(root, item);
    }
    setInterval(function () { try { lxScan(); } catch (e) { /* a ficha segue sem o botão */ } }, 700);
  } catch (e) { /* sem o acréscimo, a ficha segue como está */ }
  /* Atualizações do APK (item 5 acima). A seção é um nó novo entre as
     seções dos Ajustes, desenhada com as cores do app; a consulta vai
     direto do navegador à API pública do GitHub. Qualquer erro desliga
     o recurso sem tocar no app. */
  try {
    var luStyle = document.createElement("style");
    luStyle.textContent =
      ".lu-updates-h{margin:0 0 .5rem;font-size:14px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--dim)}" +
      ".lu-updates-cur{margin:0 0 .75rem;font-size:14px;line-height:1.55;color:var(--dim)}" +
      ".lu-updates-btn{border:0;cursor:pointer;border-radius:999px;padding:.55rem 1.1rem;font:inherit;font-size:14px;font-weight:700;background:var(--gold);color:#171205}" +
      ".lu-updates-btn:active{opacity:.75}" +
      ".lu-updates-btn:disabled{opacity:.6;cursor:default}" +
      ".lu-updates-msg{margin:.65rem 0 0;font-size:13px;line-height:1.5;color:var(--dim)}" +
      ".lu-updates-found{margin:.65rem 0 0;font-size:14px;font-weight:600;color:var(--text)}" +
      ".lu-updates-dl{display:inline-block;margin-top:.6rem;border-radius:999px;padding:.55rem 1.1rem;font-size:14px;font-weight:700;background:var(--gold);color:#171205;text-decoration:none}" +
      ".lu-updates-dl:active{opacity:.75}";
    (document.head || document.documentElement).appendChild(luStyle);
  } catch (e) { /* sem o estilo, a seção nem é desenhada */ }
  try {
    var LU_API = "https://api.github.com/repos/daniel2mt/lumiere/releases?per_page=100";
    var LU_DAY = 24 * 60 * 60 * 1000;
    var LU_T = {
      pt: { title: "Atualizações", current: "Versão atual: " + APP_VERSION, check: "Buscar atualização",
        checking: "Verificando…", latest: "Você está na versão mais recente",
        found: "Nova versão disponível: ", download: "Baixar o APK",
        error: "Não foi possível verificar agora. Tente de novo em instantes." },
      en: { title: "Updates", current: "Current version: " + APP_VERSION, check: "Check for updates",
        checking: "Checking…", latest: "You are on the latest version",
        found: "New version available: ", download: "Download the APK",
        error: "Couldn't check right now. Try again in a moment." }
    };
    function luLang() { try { return loadDb().settings.language === "en" ? "en" : "pt"; } catch (e) { return "pt"; } }
    function luIsApk() {
      try {
        if (window.__LUMIERE_APK__ === true) return true;
        var cap = window.Capacitor;
        return !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
      } catch (e) { return false; }
    }
    function luState() {
      var d = loadDb();
      if (!d.kv || typeof d.kv !== "object") d.kv = {};
      if (!d.kv.luUpdate || typeof d.kv.luUpdate !== "object") d.kv.luUpdate = { lastCheckAt: 0, found: null };
      return d.kv.luUpdate;
    }
    function luParseV(s) {
      return String(s).split(".").map(function (x) { var n = parseInt(x, 10); return isNaN(n) ? 0 : n; });
    }
    function luCmp(a, b) {
      var n = Math.max(a.length, b.length);
      for (var i = 0; i < n; i++) {
        var d = (a[i] || 0) - (b[i] || 0);
        if (d !== 0) return d < 0 ? -1 : 1;
      }
      return 0;
    }
    /* A release mais nova com tag lumiere-apk-vX acima da versão atual;
       o link é o do arquivo .apk da release (o HTML da release, se a
       release não trouxer o arquivo). Null quando não há novidade. */
    function luFetchLatest() {
      return realFetch(LU_API, { headers: { "Accept": "application/vnd.github+json" } }).then(function (r) {
        if (!r.ok) throw new Error("github " + r.status);
        return r.json();
      }).then(function (list) {
        var cur = luParseV(APP_VERSION), best = null;
        (Array.isArray(list) ? list : []).forEach(function (rel) {
          if (!rel || rel.draft) return;
          var m = /^lumiere-apk-v(\d+(?:\.\d+)*)$/.exec(String(rel.tag_name || ""));
          if (!m) return;
          var parts = luParseV(m[1]);
          if (luCmp(parts, cur) <= 0) return;
          if (best && luCmp(parts, best.parts) <= 0) return;
          var url = rel.html_url || "";
          var assets = Array.isArray(rel.assets) ? rel.assets : [];
          for (var i = 0; i < assets.length; i++) {
            if (/\.apk$/i.test(String(assets[i].name || "")) && assets[i].browser_download_url) { url = assets[i].browser_download_url; break; }
          }
          best = { version: m[1], parts: parts, url: url };
        });
        return best ? { version: best.version, url: best.url } : null;
      });
    }
    function luCheck() {
      var st = luState();
      st.lastCheckAt = Date.now();
      saveDb();
      return luFetchLatest().then(function (found) {
        var s2 = luState();
        s2.found = found;
        saveDb();
        return found;
      });
    }
    var luBusy = false;
    function luBuildSection() {
      var lang = luLang(), T = LU_T[lang];
      var sec = document.createElement("div");
      sec.className = "lu-updates";
      var h = document.createElement("h3");
      h.className = "lu-updates-h";
      h.textContent = T.title;
      sec.appendChild(h);
      var cur = document.createElement("p");
      cur.className = "lu-updates-cur";
      cur.textContent = T.current;
      sec.appendChild(cur);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lu-updates-btn";
      btn.textContent = T.check;
      sec.appendChild(btn);
      var status = document.createElement("div");
      sec.appendChild(status);
      function paintMsg(msg) {
        status.innerHTML = "";
        var p = document.createElement("p");
        p.className = "lu-updates-msg";
        p.textContent = msg;
        status.appendChild(p);
      }
      function paintFound(found) {
        status.innerHTML = "";
        var p = document.createElement("p");
        p.className = "lu-updates-found";
        p.textContent = T.found + found.version;
        status.appendChild(p);
        if (found.url) {
          var a = document.createElement("a");
          a.className = "lu-updates-dl";
          a.href = found.url;
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = T.download;
          status.appendChild(a);
        }
      }
      sec._luPaintFound = paintFound;
      var st = luState();
      if (st.found && luCmp(luParseV(st.found.version), luParseV(APP_VERSION)) > 0) paintFound(st.found);
      btn.addEventListener("click", function () {
        if (luBusy) return;
        luBusy = true;
        btn.disabled = true;
        paintMsg(T.checking);
        luCheck().then(function (found) {
          if (found) paintFound(found);
          else paintMsg(T.latest);
        }).catch(function () {
          paintMsg(T.error);
        }).then(function () {
          luBusy = false;
          btn.disabled = false;
        });
      });
      return sec;
    }
    /* Rodando como APK, "Adicionar à tela de início" não faz sentido:
       some a seção "Instalar o app" dos Ajustes, os botões de instalar
       (tela inicial e boas-vindas, com o tutorial que eles abrem) e o
       banner da tela inicial. Na web comum, nada é escondido. */
    function luHideInstall() {
      var heads = document.querySelectorAll("h3");
      for (var i = 0; i < heads.length; i++) {
        var t = (heads[i].textContent || "").trim();
        if (t === "Instalar o app" || t === "Install the app") {
          var sec = heads[i].parentElement;
          if (sec) sec.style.display = "none";
        }
      }
      var btns = document.querySelectorAll("button");
      for (var j = 0; j < btns.length; j++) {
        var bt = btns[j].textContent || "";
        if (bt.indexOf("Adicionar à tela de início") >= 0 || bt.indexOf("Add to Home Screen") >= 0) {
          var wrap = btns[j].parentElement;
          if (wrap) wrap.style.display = "none";
        }
      }
      var dis = document.querySelectorAll('button[aria-label="Dispensar o aviso de adicionar à tela de início"]');
      for (var k = 0; k < dis.length; k++) {
        var card = dis[k];
        for (var up = 0; up < 4 && card.parentElement; up++) {
          card = card.parentElement;
          if (String(card.className || "").indexOf("rounded-2xl") >= 0) break;
        }
        if (card) card.style.display = "none";
      }
      var ps = document.querySelectorAll("p");
      for (var m = 0; m < ps.length; m++) {
        var pt = ps[m].textContent || "";
        if (pt.indexOf("Sem instalar o aplicativo") >= 0 || pt.indexOf("Without installing the app") >= 0) ps[m].style.display = "none";
      }
    }
    function luScan() {
      var heads = document.querySelectorAll("h3");
      var aboutCard = null;
      for (var i = 0; i < heads.length; i++) {
        var t = (heads[i].textContent || "").trim();
        if ((t === "Sobre" || t === "About") && String(heads[i].className || "").indexOf("font-display") >= 0) {
          aboutCard = heads[i].parentElement;
          break;
        }
      }
      if (aboutCard && aboutCard.parentElement) {
        var parent = aboutCard.parentElement;
        var existing = null;
        for (var c = 0; c < parent.children.length; c++) {
          if (String(parent.children[c].className || "").indexOf("lu-updates") >= 0) { existing = parent.children[c]; break; }
        }
        if (existing) {
          var wantTitle = LU_T[luLang()].title;
          var h3 = existing.querySelector("h3");
          if (!h3 || h3.textContent !== wantTitle) {
            var fresh = luBuildSection();
            parent.replaceChild(fresh, existing);
            existing = fresh;
          } else {
            var st = luState();
            if (st.found && !existing.querySelector(".lu-updates-dl") && typeof existing._luPaintFound === "function") {
              if (luCmp(luParseV(st.found.version), luParseV(APP_VERSION)) > 0) existing._luPaintFound(st.found);
            }
          }
        } else {
          parent.insertBefore(luBuildSection(), aboutCard);
        }
      }
      if (luIsApk()) luHideInstall();
    }
    setInterval(function () { try { luScan(); } catch (e) { /* os Ajustes seguem sem a seção */ } }, 700);
    /* Verificação automática ao abrir: no máximo uma vez por dia, só
       com internet, e silenciosa — sem novidade, nada aparece; com
       novidade, o resultado fica guardado para a seção mostrar. */
    function luAutoCheck() {
      try {
        if (!navigator.onLine) return;
        var st = luState();
        if (st.lastCheckAt && Date.now() - st.lastCheckAt < LU_DAY) return;
        luCheck().catch(function () { /* silencioso */ });
      } catch (e) { /* silencioso */ }
    }
    setTimeout(luAutoCheck, 2500);
    window.addEventListener("online", luAutoCheck);
  } catch (e) { /* sem o acréscimo, o app segue como está */ }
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
})();
