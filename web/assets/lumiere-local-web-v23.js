/* =====================================================================
   Lumière Web v23 — camada SÓ-DA-WEB (nunca o APK)
   =====================================================================
   O que é isto: os acréscimos que só fazem sentido fora do APK, na
   Lumière Web do GitHub (web/). Carregado DEPOIS de
   lumiere-local-v23.js e ANTES do app, só pelo web/index.html — o
   APK nunca referencia este arquivo. Por regra do Daniel
   (2026-12-11), NADA de classificação/Wikidata P3216 vai para o APK:
   lá a classificação já funciona bem (TMDB + JustWatch, que só
   aceita a origem https://localhost do APK).

   Base: a camada só-da-página do pacote dev68 (Dev Mode), com a
   guarda __LUMIERE_WEB__ e o carimbo __lxLayerBuild = "1.0.2".
   Guarda: tudo aqui só roda quando a página marca
   window.__LUMIERE_WEB__ = true ANTES de carregar este arquivo, e
   nunca quando window.__LUMIERE_APK__ está marcado. Sem a bandeira,
   cada função vira um repasse vazio. Defesa em profundidade: mesmo
   carregado por engano num APK, nada aqui faz efeito sem a bandeira.

   Conteúdo:
   1) Wikidata P3216 como TERCEIRO canal da classificação BR, último
      recurso. Prioridade TMDB > JustWatch > P3216, e o P3216 NUNCA
      se sobrepõe ao TMDB: ele só entra quando TMDB e JustWatch
      voltam null (na Web comum o JustWatch nem é tentado — a guarda
      de origem da camada v23 devolve null sem fetch, porque o
      GraphQL dele só aceita https://localhost), e só carimba itens
      ainda sem selo (ageRatingBr null) e nunca um manual livre
      (dev63: manual não recebe selo chutado). Implementado como
      envoltório do fetch: as respostas de fetchBrRating e
      fillMissingBrRatings passam por aqui depois da camada v23; o
      resto das ações passa intacto. A busca usa wbsearchentities
      (pt, depois en) + wbgetentities com origin=* (CORS aberto), e
      a identidade é conferida antes de carimbar: rótulo igual ao
      título (pt ou en) + ano igual via P577 (ou, sem P577, tipo
      obra audiovisual P31) — sem isso, volta null e nada é
      inventado. Mapeamento P3216: L→0, 10, 12, 14, 16, 18 (o 6 não
      tem selo no app e é ignorado). Cobertura baixa (~5.418
      títulos) — é último recurso, não promessa.
   2) Falha visível e com repetição. O diagnóstico em
      window.__lxBrDiag {counts, status, lastFill, lastError,
      lastRetry, runFill} e o fillMissingBrRatings repete sozinho
      quando a rede volta (evento online), quando o foco volta
      (focus / visibilitychange) e quando chegam títulos por
      importBackup — com debounce (30 s) e só com itens sem selo.
   3) Notinha "só com TMDB na Web" dentro do TmdbLinkPanel, logo
      abaixo do cabeçalho, só quando não há chave e só na Web.
   4) Voltar pelo histórico do navegador (dev64): cada diálogo
      empilhado que abre (detalhe, mini-bio, folha — nunca o balão
      do banco) empurra uma entrada de histórico; o popstate fecha
      o topo pelo mesmo caminho do voltar (window.
      __lxHandleSystemBack). Fechar pela tela consome a entrada
      empurrada sem fechar o próximo diálogo (supressão). Sem
      diálogo aberto, nada é empurrado e o voltar segue o do
      navegador, como sempre foi. (O callback nativo de voltar do
      APK, dev66, não existe na Web — buraco honesto, sem fingir.)
   5) Sem "Buscar atualização" na Web (pedido do Daniel,
      2026-12-11): a seção "Atualizações" dos Ajustes só existe no
      app/APK — na Web, quem quer o APK usa o botão de instalar.
      A seção nativa do app é escondida aqui (display:none no
      contêiner dela, achado pelo título + botão, em pt e en; o nó
      continua do React, nada é removido por baixo dele) e a ação
      checkApkUpdate é neutralizada no envoltório do fetch: na Web
      ela responde "sem atualização" sem ir à rede. A verificação
      automática diária já era só do APK (isApkMode no app). No
      APK, nada disto existe: este arquivo não é carregado lá e a
      seção continua igual.

   Sem servidor: tudo aqui é fetch direto a APIs públicas com CORS
   aberto (Wikidata). Nada de proxy.
   Diagnóstico: window.__lxWeb {isWeb, scan, runFill, diag, wdRating,
   histScan, hist, updatesHidden}.
   ===================================================================== */
(function () {
  try { if (window.__LUMIERE_WEB__ === true) window.__lxLayerBuild = "1.0.2"; } catch (e) {}

  "use strict";
  /* Só-da-Web: a página marca __LUMIERE_WEB__ antes de carregar; o APK
     marca __LUMIERE_APK__ e nunca carrega este arquivo. */
  function lxwIsWeb() {
    try { return window.__LUMIERE_WEB__ === true && window.__LUMIERE_APK__ !== true; }
    catch (e) { return false; }
  }
  function lxwNorm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  }
  var LXW_DIAG = { fillRuns: 0, wdFilled: 0, wdTried: 0, wdMiss: 0, importTriggers: 0, noteScans: 0,
    lastFill: null, lastError: null, lastRetry: null };
  var LXW_LAST_RETRY_AT = 0;

  /* ---------------- transporte: chamar ações pela mesma rota do app ---------------- */
  function lxwCallAction(name, args) {
    return window.fetch("./actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: name, args: args || {} }),
    }).then(function (r) { return r.json(); }).then(function (payload) {
      if (payload && payload.error) throw new Error(payload.error);
      return payload ? payload.data : null;
    });
  }
  function lxwRewrap(payload) {
    return new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } });
  }

  /* ---------------- Wikidata P3216 (terceiro canal, último recurso) ---------------- */
  /* Mapeamento verificado na Property talk:P3216 (valores permitidos):
     L Q26678731 → 0 (o app guarda "L" como 0, ver mapBrCert), 10, 12,
     14, 16, 18. O 6 (Q137730621, mais recente) não tem selo no app. */
  var LXW_P3216 = { Q26678731: 0, Q26678732: 10, Q26678733: 12, Q26678734: 14, Q26678735: 16, Q26678736: 18 };
  var LXW_WD_API = "https://www.wikidata.org/w/api.php";
  /* Tipos de obra audiovisual aceitos no P31 (instance of): filme,
     filme de animação, série de TV, programa de TV, episódio de série,
     telefilme. Um livro ou jogo com o mesmo nome não vale. */
  var LXW_WD_WORK_TYPES = { Q11424: 1, Q202866: 1, Q5398426: 1, Q15416: 1, Q21191270: 1, Q506240: 1 };
  function lxwFetchJson(url, timeoutMs) {
    var prev = LXW_PREV_FETCH || window.fetch;
    var ctrl = null, timer = null;
    try {
      if (typeof AbortController !== "undefined") {
        ctrl = new AbortController();
        timer = setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, timeoutMs || 9000);
      }
    } catch (e) {}
    return prev(url, ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
      if (timer) clearTimeout(timer);
      if (!r.ok) throw new Error("wd http " + r.status);
      return r.json();
    }).catch(function (e) { if (timer) clearTimeout(timer); throw e; });
  }
  function lxwWdSearch(title, lang) {
    var url = LXW_WD_API + "?action=wbsearchentities&format=json&origin=*&type=item&limit=6&language=" + lang
      + "&uselang=" + lang + "&search=" + encodeURIComponent(title);
    return lxwFetchJson(url).then(function (d) { return (d && d.search) || []; }).catch(function () { return []; });
  }
  function lxwWdGetEntities(ids) {
    var url = LXW_WD_API + "?action=wbgetentities&format=json&origin=*&props=" + encodeURIComponent("claims|labels")
      + "&languages=" + encodeURIComponent("pt|en") + "&ids=" + ids.join("|");
    return lxwFetchJson(url).then(function (d) { return (d && d.entities) || {}; }).catch(function () { return {}; });
  }
  function lxwWdYearOf(ent) {
    try {
      var cl = (ent.claims || {}).P577 || [];
      for (var i = 0; i < cl.length; i++) {
        var v = cl[i] && cl[i].mainsnak && cl[i].mainsnak.datavalue && cl[i].mainsnak.datavalue.value;
        if (v && v.time) { var m = String(v.time).match(/^(-?\d{4})/); if (m) return parseInt(m[1], 10); }
      }
    } catch (e) {}
    return null;
  }
  function lxwWdIsWork(ent) {
    try {
      var p31 = (ent.claims || {}).P31 || [];
      for (var i = 0; i < p31.length; i++) {
        var v = p31[i] && p31[i].mainsnak && p31[i].mainsnak.datavalue && p31[i].mainsnak.datavalue.value;
        if (v && v.id && LXW_WD_WORK_TYPES[v.id]) return true;
      }
    } catch (e) {}
    return false;
  }
  /* Devolve o selo (0 = L, 10/12/14/16/18) ou null. Identidade
     conferida antes de carimbar: rótulo igual ao título (pt ou en) +
     ano igual via P577 — ou, sem P577, tipo obra audiovisual; a
     descrição da busca, quando traz um ano diferente, veta. */
  function lxwWdRating(item) {
    var titles = [];
    [item.title, item.originalTitle, item.titleLocal].forEach(function (t) { if (t && titles.indexOf(t) < 0) titles.push(t); });
    if (!titles.length) return Promise.resolve(null);
    var wantYear = (typeof item.year === "number") ? item.year : null;
    var wantNames = titles.map(lxwNorm);
    function yearInText(txt) {
      if (!txt) return null;
      var m = String(txt).match(/(19|20)\d{2}/);
      return m ? parseInt(m[0], 10) : null;
    }
    function tryTitle(ti) {
      if (ti >= titles.length) return Promise.resolve(null);
      return Promise.all([lxwWdSearch(titles[ti], "pt"), lxwWdSearch(titles[ti], "en")]).then(function (rs) {
        var ids = [], descById = {};
        rs.forEach(function (r) {
          r.forEach(function (hit) {
            if (!hit || !hit.id) return;
            if (ids.indexOf(hit.id) < 0) ids.push(hit.id);
            if (hit.description && !descById[hit.id]) descById[hit.id] = hit.description;
          });
        });
        if (!ids.length) return tryTitle(ti + 1);
        return lxwWdGetEntities(ids).then(function (ents) {
          for (var i = 0; i < ids.length; i++) {
            var ent = ents[ids[i]];
            if (!ent) continue;
            var p = (ent.claims || {}).P3216 || [];
            if (!p.length) continue;
            var val = null;
            try { val = p[0] && p[0].mainsnak && p[0].mainsnak.datavalue && p[0].mainsnak.datavalue.value; } catch (e) {}
            var qid = val && val.id;
            if (!qid || LXW_P3216[qid] === undefined) continue;
            var labels = [];
            try {
              var ls = ent.labels || {};
              Object.keys(ls).forEach(function (k) { if (ls[k] && ls[k].value) labels.push(ls[k].value); });
            } catch (e) {}
            var labelHit = labels.some(function (l) { return wantNames.indexOf(lxwNorm(l)) >= 0; });
            if (!labelHit) continue;
            var descYear = yearInText(descById[ids[i]]);
            if (wantYear !== null && descYear !== null && descYear !== wantYear) continue;
            var y = lxwWdYearOf(ent);
            if (wantYear !== null) {
              if (y !== null && y !== wantYear) continue;
              if (y === null && descYear === null && !lxwWdIsWork(ent)) continue;
            } else if (!lxwWdIsWork(ent)) continue;
            return LXW_P3216[qid];
          }
          return tryTitle(ti + 1);
        });
      });
    }
    return tryTitle(0);
  }
  /* Passe P3216 sobre os itens que continuam sem selo depois do passe
     TMDB+JustWatch da camada — até 10 por vez, em cadeia (a rede não
     leva rajada). Só toca ageRatingBr null: um selo do TMDB/JustWatch
     nunca é reescrito por aqui. */
  function lxwWdFillPass() {
    var out = { filled: 0, tried: 0 };
    return lxwCallAction("getState", {}).then(function (st) {
      var items = ((st && st.items) || []).filter(function (it) {
        /* Manual livre (dev63): P3216 também não chuta selo. */
        return !it.manual && (it.ageRatingBr === null || it.ageRatingBr === undefined);
      }).slice(0, 10);
      var chain = Promise.resolve();
      items.forEach(function (item) {
        chain = chain.then(function () {
          out.tried++;
          LXW_DIAG.wdTried++;
          return lxwWdRating(item).then(function (rating) {
            if (rating === null || rating === undefined) { LXW_DIAG.wdMiss++; return; }
            return lxwCallAction("updateItem", { id: item.id, ageRatingBr: rating, ageRatingState: "ok" }).then(function () {
              out.filled++;
              LXW_DIAG.wdFilled++;
              try { if (window.__lxInvalidate) window.__lxInvalidate.run(); } catch (e) {}
            }).catch(function () { /* sem carimbo, fica para o próximo passe */ });
          }).catch(function (e) {
            LXW_DIAG.lastError = { at: Date.now(), where: "wikidata", itemId: item.id, error: String(e && e.message || e) };
          });
        });
      });
      return chain.then(function () { return out; });
    });
  }

  /* ---------------- envoltório do fetch: o P3216 entra depois do TMDB/JustWatch ---------------- */
  var LXW_PREV_FETCH = null;
  function lxwAfterFetchBr(r, args) {
    return r.json().then(function (payload) {
      var data = payload && payload.data;
      if (!payload || payload.error || (data && data.rating !== null && data.rating !== undefined)) return lxwRewrap(payload);
      var itemId = args && args.itemId;
      if (typeof itemId !== "number") return lxwRewrap(payload);
      return lxwCallAction("getState", {}).then(function (st) {
        var item = null;
        ((st && st.items) || []).forEach(function (it) { if (it.id === itemId) item = it; });
        if (!item || item.manual) return lxwRewrap(payload);
        return lxwWdRating(item).then(function (rating) {
          if (rating === null || rating === undefined) { LXW_DIAG.wdMiss++; return lxwRewrap(payload); }
          return lxwCallAction("updateItem", { id: itemId, ageRatingBr: rating, ageRatingState: "ok" }).then(function () {
            LXW_DIAG.wdFilled++;
            try { if (window.__lxInvalidate) window.__lxInvalidate.run(); } catch (e) {}
            return lxwRewrap({ data: { rating: rating, state: "ok", source: "wikidata" } });
          }).catch(function () { return lxwRewrap(payload); });
        }).catch(function (e) {
          LXW_DIAG.lastError = { at: Date.now(), where: "wikidata/fetchBrRating", itemId: itemId, error: String(e && e.message || e) };
          return lxwRewrap(payload);
        });
      }).catch(function () { return lxwRewrap(payload); });
    }).catch(function () { return r; });
  }
  function lxwAfterFill(r) {
    return r.json().then(function (payload) {
      var data = payload && payload.data;
      if (!payload || payload.error || !data) return lxwRewrap(payload);
      return lxwWdFillPass().then(function (wd) {
        LXW_DIAG.lastFill = { at: Date.now(), filled: data.filled || 0, tried: data.tried || 0,
          rechecked: data.rechecked || 0, wikidataFilled: wd.filled, wikidataTried: wd.tried };
        return lxwRewrap({ data: { filled: data.filled || 0, tried: data.tried || 0, rechecked: data.rechecked || 0,
          wikidataFilled: wd.filled, wikidataTried: wd.tried } });
      }).catch(function (e) {
        LXW_DIAG.lastError = { at: Date.now(), where: "wikidata/fill", error: String(e && e.message || e) };
        return lxwRewrap(payload);
      });
    }).catch(function () { return r; });
  }
  function lxwAfterImport(r) {
    return r.json().then(function (payload) {
      var data = payload && payload.data;
      if (data && typeof data.imported === "number" && data.imported > 0) {
        LXW_DIAG.importTriggers++;
        lxwFillSoon("importBackup");
      }
      return lxwRewrap(payload);
    }).catch(function () { return r; });
  }
  function lxwInstallFetch() {
    try {
      if (typeof window === "undefined" || typeof window.fetch !== "function") return;
      if (window.fetch.__lxwWeb) return; /* já instalado: não embrulha duas vezes */
      LXW_PREV_FETCH = window.fetch;
      var wrapped = function (input, init) {
        var url = "", method = "GET", bodyText = null;
        try {
          if (typeof input === "string") url = input;
          else if (input && typeof input.url === "string") { url = input.url; method = input.method || "GET"; }
          if (init && init.method) method = init.method;
          if (init && typeof init.body === "string") bodyText = init.body;
        } catch (e) {}
        var isActions = false, actionName = null, actionArgs = null;
        try {
          var u = new URL(url, window.location.href);
          isActions = method.toUpperCase() === "POST" && /\/actions$/.test(u.pathname);
        } catch (e) { isActions = false; }
        if (isActions && bodyText) {
          try { var b = JSON.parse(bodyText); actionName = b && b.action; actionArgs = (b && b.args) || {}; } catch (e) {}
        }
        if (lxwIsWeb() && isActions && actionName === "checkApkUpdate") {
          /* Web não busca atualização do APK (Daniel, 2026-12-11):
             responde sem rede e sem atualização, no mesmo formato
             da ação — a seção nem aparece (lxwHideUpdatesScan). */
          LXW_DIAG.updatesBlocked = (LXW_DIAG.updatesBlocked || 0) + 1;
          return Promise.resolve(lxwRewrap({ data: { ok: false, currentVersion: "1.0.2",
            latestVersion: null, updateAvailable: false, downloadUrl: null, releaseUrl: null } }));
        }
        if (!lxwIsWeb() || !isActions ||
            (actionName !== "fetchBrRating" && actionName !== "fillMissingBrRatings" && actionName !== "importBackup")) {
          return LXW_PREV_FETCH(input, init);
        }
        var orig = LXW_PREV_FETCH(input, init);
        if (actionName === "importBackup") return orig.then(function (r) { return lxwAfterImport(r); });
        if (actionName === "fetchBrRating") return orig.then(function (r) { return lxwAfterFetchBr(r, actionArgs); });
        return orig.then(function (r) { return lxwAfterFill(r); });
      };
      wrapped.__lxwWeb = true;
      window.fetch = wrapped;
    } catch (e) { /* sem o envoltório, a classificação segue TMDB+JustWatch */ }
  }

  /* ---------------- Opção C: repetir o passe quando a rede/foco volta ---------------- */
  function lxwRunFill(trigger) {
    if (!lxwIsWeb()) return Promise.resolve(false);
    LXW_DIAG.fillRuns++;
    return lxwCallAction("getState", {}).then(function (st) {
      var missing = ((st && st.items) || []).filter(function (it) {
        return !it.manual && (it.ageRatingBr === null || it.ageRatingBr === undefined);
      });
      if (!missing.length) {
        LXW_DIAG.lastRetry = { at: Date.now(), trigger: trigger, skipped: "sem faltantes" };
        return false;
      }
      return lxwCallAction("fillMissingBrRatings", {}).then(function (r) {
        LXW_DIAG.lastRetry = { at: Date.now(), trigger: trigger, result: r || null };
        return true;
      });
    }).catch(function (e) {
      LXW_DIAG.lastError = { at: Date.now(), where: "retry/" + trigger, error: String(e && e.message || e) };
      return false;
    });
  }
  function lxwRetry(trigger) {
    try {
      if (!lxwIsWeb()) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        LXW_DIAG.lastRetry = { at: Date.now(), trigger: trigger, skipped: "offline" };
        return;
      }
      var now = Date.now();
      if (now - LXW_LAST_RETRY_AT < 30000) {
        LXW_DIAG.lastRetry = { at: now, trigger: trigger, skipped: "debounce 30s" };
        return;
      }
      LXW_LAST_RETRY_AT = now;
      lxwRunFill(trigger);
    } catch (e) {}
  }
  var LXW_FILL_TIMER = null;
  function lxwFillSoon(trigger) {
    try {
      if (LXW_FILL_TIMER) return;
      LXW_FILL_TIMER = setTimeout(function () {
        LXW_FILL_TIMER = null;
        lxwRetry(trigger);
      }, 2000);
    } catch (e) {}
  }
  try {
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("online", function () { lxwRetry("online"); });
      window.addEventListener("focus", function () { lxwRetry("focus"); });
    }
  } catch (e) {}
  try {
    if (typeof document !== "undefined" && document.addEventListener) {
      document.addEventListener("visibilitychange", function () {
        try {
          var vis = document.visibilityState === "visible" || document.hidden === false;
          if (vis) lxwRetry("visibility");
        } catch (e) {}
      });
    }
  } catch (e) {}

  /* ---------------- Opção C: diagnóstico visível ---------------- */
  function lxwStatusText() {
    try {
      var c = null;
      try { c = (window.__lxBr && window.__lxBr.counts) ? window.__lxBr.counts() : null; } catch (e) {}
      var parts = [];
      if (c) parts.push("silenciosas: " + (c.calls || 0) + " tentativas, " + (c.filled || 0) + " selos, " + (c.fills || 0) + " passes em lote");
      parts.push("Wikidata: " + LXW_DIAG.wdFilled + " selos em " + LXW_DIAG.wdTried + " tentativas");
      if (LXW_DIAG.lastFill) {
        var lf = LXW_DIAG.lastFill;
        parts.push("último passe: " + (lf.filled || 0) + " TMDB/JustWatch + " + (lf.wikidataFilled || 0) + " Wikidata, " + Math.round((Date.now() - lf.at) / 1000) + "s atrás");
      } else parts.push("nenhum passe ainda");
      if (LXW_DIAG.lastError) parts.push("último erro: " + (LXW_DIAG.lastError.where || "?") + " — " + (LXW_DIAG.lastError.error || "?"));
      if (LXW_DIAG.lastRetry) {
        var lr = LXW_DIAG.lastRetry;
        parts.push("última repetição: " + (lr.trigger || "?") + (lr.skipped ? " (pulada: " + lr.skipped + ")" : ""));
      }
      return "Classificação BR — " + parts.join(" · ");
    } catch (e) { return "Classificação BR — diagnóstico indisponível."; }
  }
  try {
    window.__lxBrDiag = {
      counts: function () { try { return (window.__lxBr && window.__lxBr.counts) ? window.__lxBr.counts() : null; } catch (e) { return null; } },
      status: lxwStatusText,
      lastFill: function () { return LXW_DIAG.lastFill; },
      lastError: function () { return LXW_DIAG.lastError; },
      lastRetry: function () { return LXW_DIAG.lastRetry; },
      runFill: function () { return lxwRunFill("manual"); },
      diag: function () { return LXW_DIAG; }
    };
  } catch (e) {}

  /* ---------------- Notinha "só com TMDB na Web" no TmdbLinkPanel ---------------- */
  function lxwNoteCss() {
    try {
      if (!document.head || document.querySelector(".lxw-note-css")) return;
      var st = document.createElement("style");
      st.className = "lxw-note-css";
      st.textContent = ".lxw-tmdb-note{margin:10px 2px 0;font-size:12.5px;line-height:1.5;color:var(--dim)}";
      document.head.appendChild(st);
    } catch (e) {}
  }
  function lxwTmdbNoteScan() {
    if (!lxwIsWeb()) return;
    try { LXW_DIAG.noteScans++; } catch (e) {}
    try { lxwNoteCss(); } catch (e) {}
    try {
      if (!document.querySelectorAll) return;
      var inputs = document.querySelectorAll('input[aria-label="Sua chave de API do TMDB"], input[aria-label="Your TMDB API key"]');
      for (var i = 0; i < inputs.length; i++) {
        var input = inputs[i];
        var en = false;
        try { en = (input.getAttribute("aria-label") || "") === "Your TMDB API key"; } catch (e) {}
        var root = input, guard = 0, header = null;
        while (root && guard < 8) {
          guard++;
          try { header = root.querySelector ? root.querySelector("button.name-toggle") : null; } catch (e) { header = null; }
          if (header) break;
          root = root.parentElement;
        }
        if (!root || !header) continue;
        var hasKey = false;
        try {
          var ph = input.getAttribute ? (input.getAttribute("placeholder") || "") : "";
          hasKey = ph.indexOf("•") >= 0;
        } catch (e) {}
        var note = null;
        try { note = root.querySelector ? root.querySelector(".lxw-tmdb-note") : null; } catch (e) {}
        if (hasKey) {
          if (note && note.parentElement) { try { note.parentElement.removeChild(note); } catch (e) {} }
          continue;
        }
        var text = en
          ? "On the Web version, age ratings also come from TMDB — without the key, no badges appear."
          : "Na versão Web, a classificação indicativa também vem do TMDB — sem a chave, os selos não aparecem.";
        if (note) {
          if (String(note.textContent || "") !== text) { try { note.textContent = text; } catch (e) {} }
          continue;
        }
        note = document.createElement("p");
        note.className = "lxw-tmdb-note";
        try { note.setAttribute("data-lxw", "tmdb-note"); } catch (e) {}
        note.textContent = text;
        try {
          if (header.parentElement) header.parentElement.insertBefore(note, header.nextSibling);
          else if (root) root.insertBefore(note, root.firstChild);
        } catch (e) {}
      }
    } catch (e) {}
  }
  var LXW_NOTE_TIMER = null;
  function lxwTmdbNoteSoon() {
    if (LXW_NOTE_TIMER) return;
    LXW_NOTE_TIMER = setTimeout(function () {
      LXW_NOTE_TIMER = null;
      try { lxwTmdbNoteScan(); lxwHideUpdatesScan(); } catch (e) {}
    }, 200);
  }
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxwObs = new MutationObserver(function () { lxwTmdbNoteSoon(); try { lxwHideUpdatesScan(); } catch (e) {} });
      lxwObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(function () { try { lxwTmdbNoteScan(); lxwHideUpdatesScan(); } catch (e) {} }, 1000); } catch (e) {}
  try { lxwTmdbNoteScan(); } catch (e) {}

  /* ---------------- sem "Atualizações" na Web (Daniel, 2026-12-11) ----------------
     A seção nativa (UpdatesSection do app) mora nos Ajustes com o
     título "Atualizações"/"Updates" e o botão "Buscar atualização"/
     "Check for updates". Na Web ela não existe: escondemos o
     contêiner inteiro com display:none (o nó segue do React —
     remover por baixo dele quebraria a desmontagem; escondido, o
     botão sai da tela, do toque, do teclado e do leitor de tela).
     A conferência é dupla (título E botão) para nunca esconder
     outra seção. Roda na mesma passada do scan da notinha (mesmo
     observador/intervalo), e a ação checkApkUpdate já está
     neutralizada no envoltório acima. No APK este arquivo não é
     carregado e a guarda __LUMIERE_WEB__ barra o resto: a seção
     continua lá, igual. */
  function lxwHideUpdatesScan() {
    if (!lxwIsWeb()) return 0;
    var hidden = 0;
    try {
      if (!document.querySelectorAll) return 0;
      var heads = document.querySelectorAll("h3");
      for (var i = 0; i < heads.length; i++) {
        var ht = String(heads[i].textContent || "").trim();
        if (ht !== "Atualizações" && ht !== "Updates") continue;
        var box = heads[i].parentElement;
        if (!box || !box.querySelectorAll) continue;
        var btns = box.querySelectorAll("button");
        var isUpdates = false;
        for (var b = 0; b < btns.length; b++) {
          var bt = String(btns[b].textContent || "").trim();
          if (bt === "Buscar atualização" || bt === "Check for updates" || bt === "Buscando…" || bt === "Checking…") { isUpdates = true; break; }
        }
        if (!isUpdates) continue;
        if (box.style && box.style.display !== "none") {
          box.style.display = "none";
          try { box.setAttribute("data-lxw", "updates-hidden"); } catch (e) {}
          hidden++;
        }
      }
    } catch (e) { /* sem esconder, a seção aparece — nada quebra */ }
    if (hidden) LXW_DIAG.updatesHidden = (LXW_DIAG.updatesHidden || 0) + hidden;
    return hidden;
  }

  /* ---------------- voltar do navegador na página (dev64) ----------------
     Na página/Web não há plugin nativo e o app é SPA sem
     histórico: o voltar do Android navegava o histórico de fora
     (o Muse/o navegador) e nunca fechava o detalhe aberto.
     Histórico de verdade, só aqui: cada diálogo empilhado que
     abre (detalhe, mini-bio, folha — nunca o balão do banco)
     empurra uma entrada; o popstate fecha o topo pelo mesmo
     caminho do voltar do APK (window.__lxHandleSystemBack, que
     clica o "← Voltar" do app). Fechar pela tela consome a
     entrada empurrada sem fechar o próximo diálogo (supressão).
     Sem diálogo aberto, nada é empurrado e o voltar segue o do
     navegador, como sempre foi. */
  var LXW_HIST = { depth: 0, pushed: 0, suppress: 0, lastPopAt: null };
  function lxwDialogCount() {
    try {
      if (!document.querySelectorAll) return 0;
      var all = document.querySelectorAll('[role="dialog"]');
      var n = 0;
      for (var i = 0; i < all.length; i++) {
        if (String(all[i].className || "").indexOf("lx-db-balloon") >= 0) continue;
        if (all[i].style && all[i].style.display === "none") continue;
        n++;
      }
      return n;
    } catch (e) { return 0; }
  }
  function lxwHistScan() {
    try {
      if (!lxwIsWeb() || !window.history || !window.history.pushState) return;
      var n = lxwDialogCount();
      if (n > LXW_HIST.depth) {
        for (var i = LXW_HIST.depth; i < n; i++) {
          window.history.pushState({ lxDepth: i + 1 }, "");
          LXW_HIST.pushed++;
        }
      } else if (n < LXW_HIST.depth && LXW_HIST.pushed > 0) {
        /* Fechou pela tela: consome as entradas empurradas para o
           próximo voltar não fechar um diálogo que já fechou. */
        var consume = Math.min(LXW_HIST.depth - n, LXW_HIST.pushed);
        LXW_HIST.suppress += consume;
        LXW_HIST.pushed -= consume;
        for (var j = 0; j < consume; j++) window.history.back();
      }
      LXW_HIST.depth = n;
    } catch (e) { /* sem histórico, o voltar segue o do navegador */ }
  }
  try {
    window.addEventListener("popstate", function () {
      try {
        if (!lxwIsWeb()) return;
        if (LXW_HIST.suppress > 0) { LXW_HIST.suppress--; return; }
        LXW_HIST.lastPopAt = Date.now();
        if (LXW_HIST.pushed > 0) LXW_HIST.pushed--;
        if (LXW_HIST.depth > 0) {
          LXW_HIST.depth--;
          if (window.__lxHandleSystemBack) window.__lxHandleSystemBack();
        }
      } catch (e) {}
    });
  } catch (e) {}
  try {
    if (typeof MutationObserver !== "undefined" && document && document.body) {
      var lxwHistObs = new MutationObserver(function () { lxwHistScan(); });
      lxwHistObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) {}
  try { setInterval(lxwHistScan, 500); } catch (e) {}

  /* ---------------- ligar ---------------- */
  lxwInstallFetch();
  try {
    window.__lxWeb = { version: "web-v23", isWeb: lxwIsWeb, scan: lxwTmdbNoteScan,
      updatesHidden: lxwHideUpdatesScan, histScan: lxwHistScan, hist: function () { return LXW_HIST; },
      runFill: function () { return lxwRunFill("manual"); },
      diag: function () { return LXW_DIAG; }, wdRating: lxwWdRating };
  } catch (e) {}
})();
