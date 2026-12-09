  /* =====================================================================
     APK — acréscimos nativos (só existem no APK, nunca na Web)
     ---------------------------------------------------------------------
     Fonte: a Lumière original (server/src/actions.ts + client/dist).
     - checkApkUpdate e fillMissingSynopses: portadas do servidor, com
       a mesma lógica e os mesmos formatos de resposta.
     - identifyFromPhoto / identifyFromFrames: a identificação por IA
       do servidor (ctx.inference) vira uma chamada direta do aparelho
       à API do Google Gemini, com a chave do próprio usuário — o
       mesmo modelo da chave do TMDB: a chave fica só no aparelho, em
       Ajustes → "Identificação por foto e vídeo (APK)", e sem ela o
       app avisa em vez de fingir que identificou.
     - extractTitlesFromFile: TXT, PDF (pdf.js), CBZ/EPUB (JSZip) e
       CBR (unrar-js) lidos no próprio aparelho, sem servidor; a
       classificação das obras e o OCR das páginas em imagem usam a
       mesma chave do Gemini; sem ela, vale a leitura de linhas.
     - Google Drive: OAuth PKCE + API REST do Drive direto do
       aparelho, com o ID do cliente OAuth do próprio app, embutido
       na camada (Google Cloud, projeto lumiere-517209, tipo Android,
       pacote app.lumiere.daniel). Não é segredo: é só o identificador
       público do app — cada usuário entra com a própria conta Google
       e usa o próprio Drive. O usuário só toca no botão do Drive,
       faz login e o backup vai sozinho para a pasta "Lumiere Backup";
       não há campo em Ajustes para colar ID nenhum. Backup
       automático no horário escolhido.
       DESATIVADO TEMPORARIAMENTE (2026-12-09): o login do Google
       continua devolvendo erro 400 no aparelho do Daniel, mesmo com
       o redirect reverso do client ID e o login no navegador do
       sistema. Enquanto não se resolve, a opção do Drive é escondida
       nos Ajustes (LX_DRIVE_DISABLED) e o destino volta para o
       backup offline — o código do Drive e o Client ID embutido
       ficam guardados, sem apagar nada.
     Nada disto toca no código do app: são só actions e um cartão a
     mais nos Ajustes, desenhados por esta camada.
     ===================================================================== */

  /* ---- armazenamento só do APK (chaves e tokens, fora do settings) ---- */
  var LX_APK_STORE_KEY = "lumiere-apk-v1";
  function lxApkStore() {
    try { var raw = window.localStorage.getItem(LX_APK_STORE_KEY); var o = raw ? JSON.parse(raw) : {}; return isRecord(o) ? o : {}; } catch (e) { return {}; }
  }
  function lxApkSet(k, v) { try { var o = lxApkStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; window.localStorage.setItem(LX_APK_STORE_KEY, JSON.stringify(o)); } catch (e) { /* sem guardar, o recurso pede a chave de novo */ } }
  function lxApkGet(k) { return lxApkStore()[k]; }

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

  /* ---- Gemini: a IA de identificação, direto do aparelho ---- */
  function lxGeminiKey() { var k = lxApkGet("geminiApiKey"); return typeof k === "string" && k.trim() ? k.trim() : null; }
  function lxGeminiGenerate(parts, schemaObj) {
    var key = lxGeminiKey();
    if (!key) throw new Error("Para identificar por foto ou vídeo, adicione sua chave gratuita do Google Gemini em Ajustes → Identificação por foto e vídeo (APK).");
    var body = { contents: [{ parts: parts }], generationConfig: { responseMimeType: "application/json", responseSchema: schemaObj, temperature: 0.2 } };
    return realFetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=" + encodeURIComponent(key), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error("O Gemini respondeu com erro (" + r.status + "). Confira a chave em Ajustes → Identificação por foto e vídeo (APK).");
      return r.json();
    }).then(function (j) {
      try {
        var txt = j.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("");
        return JSON.parse(txt);
      } catch (e) { throw new Error("O Gemini não devolveu palpites legíveis. Tente outra foto."); }
    });
  }
  var LX_GUESS_SCHEMA = { type: "OBJECT", properties: { guesses: { type: "ARRAY", items: { type: "OBJECT", properties: { title: { type: "STRING" }, year: { type: "INTEGER" } }, required: ["title"] } } }, required: ["guesses"] };
  function lxResolveGuesses(guesses, kind, lang) {
    var jobs = (guesses || []).slice(0, 3).map(function (g) { return collectSuggestions(g.title, kind, lang).catch(function () { return []; }); });
    return Promise.all(jobs).then(function (lists) {
      var out = [], seen = {};
      lists.forEach(function (list) {
        (list || []).forEach(function (s) {
          if (out.length >= 6) return;
          if (seen[s.sourceKey]) return;
          seen[s.sourceKey] = true; out.push(s);
        });
      });
      return out;
    });
  }
  ACTIONS.identifyFromPhoto = function (args) {
    if (args.mimeType !== "image/jpeg" && args.mimeType !== "image/png") throw new Error("Envie a foto como JPEG ou PNG.");
    return lxGeminiGenerate([
      { text: "Observe esta imagem (cena, print ou foto de tela de um filme/série/anime). Quais títulos ela provavelmente mostra? Liste até 3 candidatos, do mais provável ao menos provável, com o ano se souber. Se não houver pista suficiente, liste mesmo assim as possibilidades mais próximas pelo visual." },
      { inlineData: { mimeType: args.mimeType, data: args.dataBase64 } }
    ], LX_GUESS_SCHEMA).then(function (found) {
      var guesses = (found && found.guesses) || [];
      return lxResolveGuesses(guesses, args.kind, args.lang).then(function (suggestions) { return { guesses: guesses, suggestions: suggestions }; });
    });
  };
  ACTIONS.identifyFromFrames = function (args) {
    var frames = args.frames || [];
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].mimeType !== "image/jpeg" && frames[i].mimeType !== "image/png") throw new Error("Os quadros do vídeo precisam ser JPEG ou PNG.");
    }
    var parts = [{ text: "Estes quadros foram amostrados de um vídeo curto de uma cena de filme/série/anime, na ordem. Considerando todos os quadros juntos, quais títulos a cena provavelmente mostra? Liste até 3 candidatos, do mais provável ao menos provável, com o ano se souber." }];
    frames.slice(0, 5).forEach(function (f) { parts.push({ inlineData: { mimeType: f.mimeType, data: f.dataBase64 } }); });
    return lxGeminiGenerate(parts, LX_GUESS_SCHEMA).then(function (found) {
      var guesses = (found && found.guesses) || [];
      return lxResolveGuesses(guesses, args.kind, args.lang).then(function (suggestions) { return { guesses: guesses, suggestions: suggestions }; });
    });
  };
  /* ---- Leitura de arquivos no aparelho (PDF / CBZ / CBR / EPUB / imagem) ---- */
  function lxB64ToBytes(b64) {
    var bin = atob(String(b64).replace(/\s/g, ""));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function lxLoadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error("load " + src)); };
      document.head.appendChild(s);
    });
  }
  var lxVendorLoaded = {};
  function lxEnsureVendor(name, src, test) {
    if (lxVendorLoaded[name]) return Promise.resolve();
    if (test()) { lxVendorLoaded[name] = true; return Promise.resolve(); }
    return lxLoadScript(src).then(function () { lxVendorLoaded[name] = true; });
  }
  function lxPdfText(bytes) {
    return lxEnsureVendor("pdfjs", "./assets/vendor/pdf.js", function () { return !!window.pdfjsLib; }).then(function () {
      var pdfjs = window.pdfjsLib;
      pdfjs.GlobalWorkerOptions.workerSrc = "./assets/vendor/pdf.worker.js";
      return pdfjs.getDocument({ data: bytes }).promise.then(function (pdf) {
        var pages = [];
        var chain = Promise.resolve();
        var n = Math.min(pdf.numPages, 40);
        for (var p = 1; p <= n; p++) {
          (function (pg) {
            chain = chain.then(function () {
              return pdf.getPage(pg).then(function (page) {
                return page.getTextContent().then(function (tc) {
                  var t = "";
                  tc.items.forEach(function (it) { t += it.str + " "; });
                  pages.push(t);
                });
              });
            });
          })(p);
        }
        return chain.then(function () { return pages.join("\n"); });
      });
    });
  }
  function lxZipEntries(bytes) {
    return lxEnsureVendor("jszip", "./assets/vendor/jszip.min.js", function () { return !!window.JSZip; }).then(function () {
      return window.JSZip.loadAsync(bytes).then(function (zip) {
        var texts = [], images = [];
        Object.keys(zip.files).forEach(function (name) {
          var e = zip.files[name];
          if (e.dir) return;
          var low = name.toLowerCase();
          if (/\.(txt|md|xhtml|html|xml|opf|ncx)$/.test(low)) texts.push(name);
          else if (/\.(jpe?g|png|webp)$/.test(low)) images.push(name);
        });
        var textChain = Promise.resolve("");
        texts.slice(0, 20).forEach(function (name) {
          textChain = textChain.then(function (acc) {
            return zip.files[name].async("string").then(function (t) { return acc + "\n" + t; }).catch(function () { return acc; });
          });
        });
        return textChain.then(function (text) {
          var imgChain = Promise.resolve([]);
          images.slice(0, 3).forEach(function (name) {
            imgChain = imgChain.then(function (arr) {
              return zip.files[name].async("base64").then(function (b64) {
                arr.push({ dataBase64: b64, mimeType: /\.png$/i.test(name) ? "image/png" : "image/jpeg" });
                return arr;
              }).catch(function () { return arr; });
            });
          });
          return imgChain.then(function (imgs) { return { text: text, images: imgs }; });
        });
      });
    });
  }
  function lxRarEntries(bytes) {
    return lxEnsureVendor("unrar", "./assets/vendor/unrar.js", function () { return !!window.LxUnrar; }).then(function () {
      var files = window.LxUnrar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) || [];
      var text = "", images = [];
      files.forEach(function (f) {
        var name = String(f.filename || "");
        var low = name.toLowerCase();
        var data = f.fileData;
        if (!data) return;
        if (/\.(txt|md|xhtml|html|xml)$/.test(low)) {
          try { text += "\n" + new TextDecoder("utf-8").decode(data); } catch (e) { /* página sem texto legível */ }
        } else if (/\.(jpe?g|png)$/.test(low) && images.length < 3) {
          var u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
          var bin = "";
          for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
          images.push({ dataBase64: btoa(bin), mimeType: /\.png$/i.test(low) ? "image/png" : "image/jpeg" });
        }
      });
      return { text: text, images: images };
    });
  }
  var LX_TITLES_SCHEMA = { type: "OBJECT", properties: { titles: { type: "ARRAY", items: { type: "OBJECT", properties: { title: { type: "STRING" }, year: { type: "INTEGER" }, kind: { type: "STRING", enum: ["film", "series", "anime"] } }, required: ["title", "kind"] } } }, required: ["titles"] };
  function lxGeminiTitlesFromText(text) {
    var chunks = [];
    for (var i = 0; i < text.length && chunks.length < 3; i += 14000) chunks.push(text.slice(i, i + 14000));
    var out = [];
    var chain = Promise.resolve();
    chunks.forEach(function (chunk) {
      if (chunk.trim().length < 3) return;
      chain = chain.then(function () {
        return lxGeminiGenerate([{ text: "O texto abaixo foi extraído de um arquivo (livro, lista, artigo ou quadrinhos). Liste TODAS as obras audiovisuais (filmes, séries e animes) mencionadas nele, classificando cada uma: \"film\" para filme, \"series\" para série de TV/streaming que não seja anime, \"anime\" para animação japonesa/asiática em estilo anime. Inclua o ano somente quando o texto o mencionar junto da obra. Não invente obras que não estejam no texto.\n\n" + chunk }], LX_TITLES_SCHEMA).then(function (r) {
          (r.titles || []).forEach(function (t) { out.push({ title: t.title, year: (typeof t.year === "number" ? t.year : null), kind: (t.kind === "series" || t.kind === "anime") ? t.kind : "film" }); });
        }).catch(function () { /* um trecho falho não perde os outros */ });
      });
    });
    return chain.then(function () { return out; });
  }
  function lxGeminiTitlesFromImages(images) {
    if (!images.length) return Promise.resolve([]);
    var parts = [{ text: "Estas são páginas de uma publicação (quadrinhos ou livro ilustrado) ou uma imagem com texto. Leia o texto visível nelas (capas, contracapas, balões, créditos, sumários) e liste as obras audiovisuais (filmes, séries e animes) MENCIONADAS nesse texto, classificando cada uma: \"film\", \"series\" ou \"anime\". Inclua o ano somente se ele aparecer. Não invente obras." }];
    images.forEach(function (im) { parts.push({ inlineData: { mimeType: im.mimeType, data: im.dataBase64 } }); });
    return lxGeminiGenerate(parts, LX_TITLES_SCHEMA).then(function (r) {
      return (r.titles || []).map(function (t) { return { title: t.title, year: (typeof t.year === "number" ? t.year : null), kind: (t.kind === "series" || t.kind === "anime") ? t.kind : "film" }; });
    }).catch(function () { return []; });
  }
  function lxLineTitles(text) {
    var titles = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.replace(/^[\s\-•*\d.)\]]+/, "").trim();
      if (!line || line.length > 160) return;
      var year = null;
      var m = line.match(/(.*?)[\s\-–—(]*((?:18|19|20)\d{2})\)?\s*$/);
      if (m) { year = parseInt(m[2], 10); line = m[1].trim(); }
      if (line) titles.push({ title: line, year: year, kind: "film" });
    });
    return titles;
  }
  ACTIONS.extractTitlesFromFile = function (args) {
    var name = String(args.fileName || "");
    var mime = String(args.mimeType || "");
    var low = name.toLowerCase();
    var hasKey = !!lxGeminiKey();
    function dedupe(list) {
      var seen = {}, out = [];
      list.forEach(function (t) {
        if (!t || !t.title) return;
        var k = t.kind + ":" + normTitle(t.title);
        if (seen[k] || out.length >= 40) return;
        seen[k] = true;
        out.push({ title: t.title, year: (typeof t.year === "number" ? t.year : null), kind: t.kind });
      });
      return out;
    }
    function finish(list, note) {
      if (!list.length && !note) note = "Não encontrei menções a filmes, séries ou animes nesse arquivo.";
      return { titles: dedupe(list), note: note };
    }
    if (mime === "image/jpeg" || mime === "image/png") {
      if (!hasKey) return { titles: [], note: "Para ler títulos desta imagem, adicione sua chave do Google Gemini em Ajustes → Identificação por foto e vídeo (APK)." };
      return lxGeminiTitlesFromImages([{ dataBase64: args.dataBase64, mimeType: mime }]).then(function (ts) { return finish(ts, null); });
    }
    var bytes;
    try { bytes = lxB64ToBytes(args.dataBase64); } catch (e) { return { titles: [], note: "Não consegui ler esse arquivo." }; }
    var isTxt = /text|txt/i.test(mime) || /\.txt$/i.test(name);
    if (isTxt) {
      var text = "";
      try { text = new TextDecoder("utf-8").decode(bytes); } catch (e) { return { titles: [], note: "Não consegui ler esse arquivo." }; }
      if (hasKey) return lxGeminiTitlesFromText(text).then(function (ts) { return finish(ts.length ? ts : lxLineTitles(text), null); });
      return finish(lxLineTitles(text), null);
    }
    var isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(low);
    var isZip = /\.cbz$/i.test(low) || /\.epub$/i.test(low) || /zip/i.test(mime);
    var isRar = /\.cbr$/i.test(low) || /rar/i.test(mime);
    if (!isPdf && !isZip && !isRar) return { titles: [], note: "Esse tipo de arquivo não é lido aqui. Envie TXT, PDF, CBZ, CBR, EPUB ou uma imagem." };
    var job;
    if (isPdf) job = lxPdfText(bytes).then(function (t) { return { text: t, images: [] }; });
    else if (isZip) job = lxZipEntries(bytes);
    else job = lxRarEntries(bytes);
    return job.then(function (res) {
      var text2 = res.text || "";
      if (hasKey) {
        var p1 = text2.trim().length >= 3 ? lxGeminiTitlesFromText(text2) : Promise.resolve([]);
        var p2 = res.images.length ? lxGeminiTitlesFromImages(res.images) : Promise.resolve([]);
        return Promise.all([p1, p2]).then(function (rs) { return finish(rs[0].concat(rs[1]), null); });
      }
      var note = "Sem a chave do Gemini, li só o texto do arquivo (linhas no formato “Nome (ano)”). Para classificar filmes, séries e animes e ler as páginas em imagem, adicione a chave em Ajustes → Identificação por foto e vídeo (APK).";
      return finish(lxLineTitles(text2), note);
    }).catch(function (e) { return { titles: [], note: "Não consegui ler esse arquivo: " + (e && e.message ? e.message : "erro desconhecido") }; });
  };
  /* ---- Backup offline nativo: substitui o seletor de pasta ----
     O app (original) salva o backup offline chamando
     window.showDirectoryPicker() e esperando a pasta "Lumiere Backup".
     No WebView do Android essa função existe, mas o seletor não abre:
     ele aborta na hora (uma piscadinha na tela) e o app entende o
     AbortError como "você cancelou a escolha da pasta" — sem o usuário
     ter cancelado nada. Por isso, no APK o seletor é substituído por
     uma implementação nativa com o plugin Filesystem (@capacitor/
     filesystem, já dependência do APK): os arquivos vão direto para
     Documentos/Lumiere Backup/<nome> — a mesma pasta que o app promete
     na mensagem de sucesso — sem pedir pasta nenhuma. A interface é a
     mesma que o app já usa (getDirectoryHandle / getFileHandle /
     createWritable / write / close), então o app não muda. Se o plugin
     Filesystem não existir, rejeita com erro comum (nunca AbortError):
     o app cai no caminho do ZIP em vez de dizer que o usuário
     cancelou. */
  function lxFsPlugin() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem; } catch (e) { return null; }
  }
  function lxNativeFileHandle(path) {
    return {
      kind: "file",
      name: path.split("/").pop(),
      createWritable: function () {
        var chunks = "";
        return Promise.resolve({
          write: function (data) { chunks += (typeof data === "string" ? data : String(data == null ? "" : data)); return Promise.resolve(); },
          close: function () {
            var Fs = lxFsPlugin();
            if (!Fs || !Fs.writeFile) return Promise.reject(new Error("filesystem"));
            return Fs.writeFile({ path: path, data: chunks, directory: "DOCUMENTS", recursive: true, encoding: "utf8" }).then(function () { lxOfflineFileDone(path.split("/").pop()); });
          }
        });
      }
    };
  }
  function lxNativeDirHandle(base) {
    return {
      kind: "directory",
      name: base ? base.split("/").pop() : "Lumiere Backup",
      getDirectoryHandle: function (name) {
        return Promise.resolve(lxNativeDirHandle(base ? base + "/" + name : name));
      },
      getFileHandle: function (name) {
        return Promise.resolve(lxNativeFileHandle(base ? base + "/" + name : name));
      }
    };
  }
  /* ---- Aviso persistente do backup offline ----
     O backup offline grava os 3 arquivos em Documentos/Lumiere
     Backup sem pedir pasta nenhuma (o seletor não abre no WebView),
     então o usuário não vê para onde foi: o botão só pisca e a
     mensagem de sucesso do app é um <p> pequeno nos Ajustes, fácil
     de passar batido. Por isso, quando os 3 arquivos terminam de
     gravar, a camada mostra um aviso fixo na tela — ele fica até o
     usuário tocar em "Entendi" — com o caminho completo, os nomes
     dos arquivos, a data e um botão para compartilhar o backup
     (plugin Share, que já é dependência do APK). O aviso só aparece
     quando os 3 writeFile resolveram; se algum falhar, o app cai no
     caminho do ZIP como antes e nenhum sucesso é fingido. A
     restauração do backup não é tocada: ela lê o JSON importado e
     continua funcionando como antes. */
  var LX_OFFLINE_FILES = ["catalogo.txt", "backup-completo.json", "info.txt"];
  var lxOfflineRun = { at: 0, done: [] };
  function lxOfflineFileDone(name) {
    try {
      var now = Date.now();
      if (!lxOfflineRun.at || now - lxOfflineRun.at > 120000) lxOfflineRun = { at: now, done: [] };
      if (lxOfflineRun.done.indexOf(name) < 0) lxOfflineRun.done.push(name);
      var all = true;
      LX_OFFLINE_FILES.forEach(function (f) { if (lxOfflineRun.done.indexOf(f) < 0) all = false; });
      if (all) { lxOfflineRun = { at: 0, done: [] }; lxShowOfflineBackupDone(); }
    } catch (e) { /* sem o aviso, o backup segue salvo */ }
  }
  function lxSharePlugin() { try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share; } catch (e) { return null; } }
  function lxShareBackupFile() {
    var Sh = lxSharePlugin(); var Fs = lxFsPlugin();
    if (!Sh || !Sh.share || !Fs || !Fs.getUri) return Promise.resolve(false);
    return Fs.getUri({ path: "Lumiere Backup/backup-completo.json", directory: "DOCUMENTS" }).then(function (u) {
      return Sh.share({ title: "Lumiere Backup", text: "Backup do Lumière — backup-completo.json", url: u.uri, dialogTitle: "Compartilhar backup" });
    }).then(function () { return true; }).catch(function () { return false; });
  }
  function lxShowOfflineBackupDone() {
    try {
      var count = 0;
      try { count = loadDb().items.length; } catch (e) { /* sem a contagem, o aviso segue */ }
      var at = Date.now();
      lxApkSet("offlineBackupLast", { at: at, files: LX_OFFLINE_FILES.slice(), count: count });
      if (typeof document === "undefined" || !document || !document.body || !document.createElement) return;
      if (document.querySelector && document.querySelector(".lx-offline-done")) return;
      var when = "";
      try { when = new Date(at).toLocaleString("pt-BR"); } catch (e) { when = ""; }
      var overlay = document.createElement("div");
      overlay.className = "lx-offline-done";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-label", "Backup salvo");
      overlay.style.cssText = "position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.65);";
      var card = document.createElement("div");
      card.style.cssText = "width:100%;max-width:420px;border-radius:20px;padding:20px;background:#141416;color:#F5F1E8;border:1px solid #D4A94E;";
      var h = document.createElement("p");
      h.style.cssText = "margin:0 0 8px;font-size:16px;font-weight:700;";
      h.textContent = "Backup salvo";
      card.appendChild(h);
      var p1 = document.createElement("p");
      p1.style.cssText = "margin:0 0 8px;font-size:14px;line-height:1.5;";
      p1.textContent = "Salvo em Documentos/Lumiere Backup" + (count ? " — " + count + " títulos" : "") + (when ? " — " + when : "") + ".";
      card.appendChild(p1);
      var p2 = document.createElement("p");
      p2.style.cssText = "margin:0 0 8px;font-size:13px;line-height:1.5;color:#C9C4B8;";
      p2.textContent = "Para achar no celular: abra o app Arquivos → Armazenamento interno → Documentos → Lumiere Backup.";
      card.appendChild(p2);
      var p3 = document.createElement("p");
      p3.style.cssText = "margin:0 0 14px;font-size:13px;line-height:1.6;color:#C9C4B8;";
      p3.textContent = "Arquivos: catalogo.txt, backup-completo.json e info.txt.";
      card.appendChild(p3);
      var row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;flex-wrap:wrap;";
      if (lxSharePlugin() && lxSharePlugin().share && lxFsPlugin() && lxFsPlugin().getUri) {
        var shareBtn = document.createElement("button");
        shareBtn.type = "button";
        shareBtn.style.cssText = "border-radius:999px;background:#D4A94E;color:#171205;font-weight:700;font-size:14px;padding:10px 16px;border:0;";
        shareBtn.textContent = "Compartilhar backup";
        shareBtn.addEventListener("click", function () { lxShareBackupFile(); });
        row.appendChild(shareBtn);
      }
      var okBtn = document.createElement("button");
      okBtn.type = "button";
      okBtn.style.cssText = "border-radius:999px;background:#2A2A2E;color:#F5F1E8;font-weight:700;font-size:14px;padding:10px 16px;border:0;";
      okBtn.textContent = "Entendi";
      okBtn.addEventListener("click", function () { try { if (overlay.remove) overlay.remove(); else if (overlay.parentNode) overlay.parentNode.removeChild(overlay); } catch (e) {} });
      row.appendChild(okBtn);
      card.appendChild(row);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
    } catch (e) { /* sem o aviso, o backup segue salvo */ }
  }
  window.__lxShowOfflineBackupDone = lxShowOfflineBackupDone;
  try {
    window.showDirectoryPicker = function () {
      var Fs = lxFsPlugin();
      if (Fs && Fs.writeFile) return Promise.resolve(lxNativeDirHandle(""));
      return Promise.reject(new Error("showDirectoryPicker indisponível neste aparelho"));
    };
  } catch (e) { /* sem o seletor nativo, o app cai no caminho do ZIP */ }
  window.__lxNativeDirHandle = lxNativeDirHandle;

  /* ---- Google Drive direto do aparelho (OAuth PKCE + API REST) ----
     DESATIVADO TEMPORARIAMENTE (LX_DRIVE_DISABLED, 2026-12-09): o
     login do Google continua devolvendo erro 400 no aparelho do
     Daniel, mesmo depois do redirect reverso do client ID (build 20)
     e do login no navegador do sistema. Hipóteses que restam para
     quando o Drive voltar: o cliente OAuth é do tipo Android, feito
     para o SDK de login do Google — uma URL de autorização aberta
     num navegador (Custom Tab) pode ser rejeitada com 400 porque o
     Google não consegue confirmar o pacote/SHA-1 por ali; a saída
     provável é um cliente OAuth do tipo Web (com o redirect
     registrado no Console) ou o SDK. A tela de consentimento segue
     em "Testando" (só a conta de teste entra) e o token expira em
     7 dias até o app ser publicado/verificado. Nada disso foi
     apagado: o código e o Client ID embutido ficam guardados, e só
     a opção é escondida (getDriveStatus devolve indisponível, o
     destino Drive volta para offline e os botões somem dos Ajustes). */
  var LX_DRIVE_DISABLED = true;
  /* O redirect TEM que ser o esquema reverso do client ID:
     com.googleusercontent.apps.<client-id>:/oauth2redirect. O cliente
     OAuth é do tipo Android, e o Google só aceita esse esquema para ele
     (ele é liberado automaticamente, sem cadastro no Console). O esquema
     antigo, app.lumiere.daniel:/oauth2redirect, NÃO é aceito para um
     cliente Android: o Google devolve erro 400 redirect_uri_mismatch
     ("Access blocked: This app's request is invalid") antes mesmo da
     tela de login — foi o bloqueio que restou depois da correção do
     Custom Tab (build 18). O intent-filter desse esquema está em
     scripts/apply-android-manifest.sh, junto com o antigo. */
  var LX_DRIVE_REDIRECT = "com.googleusercontent.apps.1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi:/oauth2redirect";
  var LX_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
  /* ID do cliente OAuth do app, embutido (Google Cloud, projeto
     lumiere-517209, tipo Android, pacote app.lumiere.daniel,
     SHA-1 da assinatura do APK). Não é segredo nem chave: é o
     identificador público do app. Cada usuário entra com a própria
     conta Google e usa o próprio Drive; nenhum usuário precisa criar
     projeto, API ou ID. Um ID antigo guardado no aparelho, se houver,
     é ignorado: vale sempre este, embutido. */
  var LX_DRIVE_CLIENT_ID = "1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi.apps.googleusercontent.com";
  function lxDriveClientId() { return LX_DRIVE_CLIENT_ID; }
  function lxDriveTokens() { var t = lxApkGet("driveTokens"); return isRecord(t) ? t : null; }
  function lxDriveSetTokens(t) { lxApkSet("driveTokens", t); }
  function lxRandomString(n) {
    var c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    var s = "";
    var a = new Uint8Array(n);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else for (var i = 0; i < n; i++) a[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < n; j++) s += c[a[j] % c.length];
    return s;
  }
  function lxSha256B64Url(str) {
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      return window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(str)).then(function (buf) {
        var bytes = new Uint8Array(buf);
        var bin = "";
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      });
    }
    return Promise.resolve(null);
  }
  function lxDriveAuthUrl() {
    var clientId = lxDriveClientId();
    if (!clientId) return Promise.resolve(null);
    var verifier = lxRandomString(64);
    var state = lxRandomString(24);
    lxApkSet("drivePkce", { verifier: verifier, state: state });
    return lxSha256B64Url(verifier).then(function (challenge) {
      var u = "https://accounts.google.com/o/oauth2/v2/auth?client_id=" + encodeURIComponent(clientId)
        + "&redirect_uri=" + encodeURIComponent(LX_DRIVE_REDIRECT)
        + "&response_type=code&scope=" + encodeURIComponent(LX_DRIVE_SCOPE)
        + "&access_type=offline&prompt=consent&state=" + encodeURIComponent(state)
        + (challenge ? ("&code_challenge=" + encodeURIComponent(challenge) + "&code_challenge_method=S256")
          : ("&code_challenge=" + encodeURIComponent(verifier) + "&code_challenge_method=plain"));
      return u;
    });
  }
  function lxDriveTokenExchange(params) {
    var clientId = lxDriveClientId();
    var body = new URLSearchParams();
    Object.keys(params).forEach(function (k) { body.append(k, params[k]); });
    body.append("client_id", clientId);
    body.append("redirect_uri", LX_DRIVE_REDIRECT);
    return realFetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() }).then(function (r) {
      if (!r.ok) throw new Error("token " + r.status);
      return r.json();
    }).then(function (j) {
      if (!j.access_token) throw new Error("token");
      var prev = lxDriveTokens() || {};
      var tokens = { accessToken: j.access_token, refreshToken: j.refresh_token || prev.refreshToken || null, expiresAt: Date.now() + ((j.expires_in || 3600) * 1000) };
      lxDriveSetTokens(tokens);
      return tokens;
    });
  }
  function lxDriveAccessToken() {
    var t = lxDriveTokens();
    if (!t || !t.accessToken) return Promise.reject(new Error("no-token"));
    if (t.expiresAt && Date.now() < t.expiresAt - 60000) return Promise.resolve(t.accessToken);
    if (!t.refreshToken) return Promise.resolve(t.accessToken);
    return lxDriveTokenExchange({ grant_type: "refresh_token", refresh_token: t.refreshToken }).then(function (nt) { return nt.accessToken; });
  }
  function lxDriveApi(path, opts) {
    opts = opts || {};
    return lxDriveAccessToken().then(function (token) {
      var headers = { Authorization: "Bearer " + token };
      if (opts.contentType) headers["Content-Type"] = opts.contentType;
      return realFetch("https://www.googleapis.com" + path, { method: opts.method || "GET", headers: headers, body: opts.body });
    });
  }
  function lxDriveJson(path, opts) {
    return lxDriveApi(path, opts).then(function (r) { if (!r.ok) throw new Error("drive " + r.status); return r.json(); });
  }
  function lxDriveEnsureFolder() {
    var q = "name='Lumiere Backup' and mimeType='application/vnd.google-apps.folder' and trashed=false";
    return lxDriveJson("/drive/v3/files?q=" + encodeURIComponent(q) + "&fields=files(id,name)&pageSize=5").then(function (j) {
      if (j.files && j.files.length) return j.files[0].id;
      return lxDriveJson("/drive/v3/files", { method: "POST", contentType: "application/json", body: JSON.stringify({ name: "Lumiere Backup", mimeType: "application/vnd.google-apps.folder" }) }).then(function (c) { return c.id; });
    });
  }
  function lxDriveUploadFile(folderId, name, content, mimeType) {
    var q = "name='" + name.replace(/'/g, "\\'") + "' and '" + folderId + "' in parents and trashed=false";
    return lxDriveJson("/drive/v3/files?q=" + encodeURIComponent(q) + "&fields=files(id)&pageSize=5").then(function (j) {
      var existing = j.files && j.files[0] ? j.files[0].id : null;
      if (existing) {
        return lxDriveApi("/upload/drive/v3/files/" + existing + "?uploadType=media", { method: "PATCH", contentType: mimeType, body: content }).then(function (r) { if (!r.ok) throw new Error("upload " + r.status); return r.json(); });
      }
      var boundary = "lumiere" + Date.now();
      var meta = JSON.stringify({ name: name, parents: [folderId] });
      var body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + meta + "\r\n--" + boundary + "\r\nContent-Type: " + mimeType + "\r\n\r\n" + content + "\r\n--" + boundary + "--";
      return lxDriveApi("/upload/drive/v3/files?uploadType=multipart", { method: "POST", contentType: "multipart/related; boundary=" + boundary, body: body }).then(function (r) { if (!r.ok) throw new Error("upload " + r.status); return r.json(); });
    });
  }
  function lxDriveMarkBackupDone() { var s = loadDb().settings; s.backupLastAt = Date.now(); s.backupDue = false; saveDb(); }
  function lxDriveHandleRedirect(url) {
    try {
      var u = new URL(url);
      var code = u.searchParams.get("code");
      var state = u.searchParams.get("state");
      var err = u.searchParams.get("error");
      var pkce = lxApkGet("drivePkce") || {};
      if (err) return;
      if (!code || !pkce.verifier || (pkce.state && state !== pkce.state)) return;
      lxDriveTokenExchange({ grant_type: "authorization_code", code: code, code_verifier: pkce.verifier }).then(function () { lxApkSet("drivePkce", null); lxCloseDriveBrowser(); }).catch(function () { /* o usuário tenta vincular de novo */ });
    } catch (e) { /* URL fora do fluxo do Drive */ }
  }
  window.__lxDriveHandleRedirect = lxDriveHandleRedirect;
  try {
    var lxCapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (lxCapApp && lxCapApp.addListener) lxCapApp.addListener("appUrlOpen", function (ev) { if (ev && ev.url) lxDriveHandleRedirect(ev.url); });
  } catch (e) { /* sem o plugin, o retorno do navegador não é capturado */ }
  /* Login do Drive no navegador do sistema (Custom Tab), nunca dentro
     do WebView do app: o Google bloqueia OAuth em WebView embutida
     (erro 403 disallowed_useragent — a tela "Access blocked"). O botão
     "Vincular conta do Google Drive" do app é um link <a target="_blank">
     com a URL de login; sem isto, o link pode abrir dentro do WebView e
     o Google barra antes mesmo da tela de consentimento. O retorno
     volta pelo esquema reverso do client ID
     (com.googleusercontent.apps.<id>:/oauth2redirect), registrado no
     manifesto pelo apply-android-manifest.sh. */
  function lxDriveBrowser() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Browser; } catch (e) { return null; }
  }
  function lxOpenDriveAuth(url) {
    try {
      var B = lxDriveBrowser();
      if (B && B.open) { B.open({ url: url }); return true; }
    } catch (e) { /* sem o plugin, segue o link normal */ }
    return false;
  }
  function lxCloseDriveBrowser() {
    try {
      var B = lxDriveBrowser();
      if (B && B.close) B.close();
    } catch (e) { /* a aba já foi fechada ou não há plugin */ }
  }
  window.__lxOpenDriveAuth = lxOpenDriveAuth;
  try {
    if (typeof document !== "undefined" && document && document.addEventListener) {
      document.addEventListener("click", function (ev) {
        try {
          var t = ev && ev.target;
          while (t && !(t.tagName === "A" && t.href)) t = t.parentNode || t.parentElement;
          if (!t || !t.href) return;
          var href = String(t.href);
          if (href.indexOf("accounts.google.com/o/oauth2") < 0) return;
          if (lxOpenDriveAuth(href) && ev.preventDefault) ev.preventDefault();
        } catch (e) { /* segue o link normal */ }
      }, true);
    }
  } catch (e) { /* sem document, nada a interceptar */ }
  ACTIONS.getDriveStatus = function () {
    if (LX_DRIVE_DISABLED) return { connected: false, connectUrl: null, unavailable: true };
    if (!lxDriveClientId()) return { connected: false, connectUrl: null, unavailable: false };
    if (!lxDriveTokens()) return lxDriveAuthUrl().then(function (url) { return { connected: false, connectUrl: url, unavailable: false }; });
    return lxDriveJson("/drive/v3/about?fields=user").then(function () {
      return { connected: true, connectUrl: null, unavailable: false };
    }).catch(function () {
      return lxDriveAccessToken().then(function () {
        return { connected: true, connectUrl: null, unavailable: false };
      }).catch(function () {
        return lxDriveAuthUrl().then(function (url) { return { connected: false, connectUrl: url, unavailable: false }; });
      });
    });
  };
  ACTIONS.syncDriveBackup = function () {
    if (LX_DRIVE_DISABLED) return { ok: false, count: 0, message: "O backup pelo Google Drive está desativado temporariamente. Use o backup offline por enquanto." };
    if (!lxDriveClientId()) throw new Error("O login do Google Drive não está disponível nesta versão do app.");
    var payload = buildBackupPayload();
    return lxDriveEnsureFolder().then(function (folderId) {
      return Promise.all([
        lxDriveUploadFile(folderId, "catalogo.txt", payload.txt, "text/plain"),
        lxDriveUploadFile(folderId, "backup-completo.json", payload.json, "application/json"),
        lxDriveUploadFile(folderId, "info.txt", payload.info, "text/plain")
      ]).then(function () {
        lxDriveMarkBackupDone();
        return { ok: true, count: payload.count, message: "Backup sincronizado com o Google Drive: " + payload.count + " títulos na pasta “Lumiere Backup”." };
      });
    }).catch(function (e) {
      return { ok: false, count: payload.count, message: "Não consegui sincronizar com o Google Drive agora. " + (e && e.message ? e.message : "") };
    });
  };
  ACTIONS.unlinkDrive = function () {
    var t = lxDriveTokens();
    lxApkSet("driveTokens", null);
    var done = function () {
      var s = loadDb().settings;
      s.backupLocation = ""; s.backupDue = false; saveDb();
      return { ok: true, disconnectUrl: null, message: "Conta do Google Drive desvinculada." };
    };
    if (t && t.accessToken) {
      return realFetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t.accessToken), { method: "POST" }).then(done, done);
    }
    return done();
  };
  ACTIONS.runAutoBackup = function () {
    var s = loadDb().settings;
    if (!s || s.backupSchedule !== "time" || !s.backupLocation) return { ran: false, due: false };
    var now = new Date(Date.now() - (s.tzOffsetMinutes || 0) * 60000);
    var hh = String(now.getUTCHours()).padStart(2, "0"), mm = String(now.getUTCMinutes()).padStart(2, "0");
    var last = new Date((s.backupLastAt || 0) - (s.tzOffsetMinutes || 0) * 60000);
    var sameDay = s.backupLastAt > 0 && last.getUTCFullYear() === now.getUTCFullYear() && last.getUTCMonth() === now.getUTCMonth() && last.getUTCDate() === now.getUTCDate();
    if (sameDay || (hh + ":" + mm) < (s.backupTime || "21:00")) return { ran: false, due: !!s.backupDue };
    if (s.backupLocation === "drive") {
      if (LX_DRIVE_DISABLED) { s.backupDue = true; saveDb(); return { ran: false, due: true }; }
      return ACTIONS.syncDriveBackup().then(function (r) {
        if (r.ok) return { ran: true, due: false };
        s.backupDue = true; saveDb(); return { ran: false, due: true };
      }).catch(function () { s.backupDue = true; saveDb(); return { ran: false, due: true }; });
    }
    s.backupDue = true; saveDb();
    return { ran: false, due: true };
  };

  /* ---- Drive escondido nos Ajustes (desativado temporariamente) ----
     Quem tinha o Drive como destino volta para o backup offline, para
     o "Fazer backup agora" não cair no compartilhar do Drive; o
     usuário pode mudar de novo quando o Drive voltar. Os botões do
     Drive e o painel de vincular somem da tela (o app original não
     foi tocado — a camada só esconde os elementos, e o scanner roda
     a cada 700 ms porque o app redesenha os Ajustes). O rótulo
     "Nuvem" vira o aviso de desativado; na escolha inicial de
     destino, o rótulo some junto com o botão. */
  try {
    var lxDb0 = loadDb();
    if (lxDb0 && lxDb0.settings && lxDb0.settings.backupLocation === "drive") { lxDb0.settings.backupLocation = "local"; saveDb(); }
  } catch (e) { /* sem a migração, o botão do Drive segue escondido */ }
  function lxApkHideDrive() {
    try {
      if (typeof document === "undefined" || !document || !document.querySelectorAll) return;
      var btns = document.querySelectorAll("button");
      for (var i = 0; i < btns.length; i++) {
        var t = (btns[i].textContent || "").trim();
        if (t === "Google Drive" || t.indexOf("Vincular conta do Google Drive") === 0 || t === "Sincronizar agora" || t === "Desvincular conta do Google Drive") btns[i].style.display = "none";
      }
      var ps = document.querySelectorAll("p");
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j];
        if ((p.textContent || "").trim() !== "Nuvem") continue;
        var cls = String(p.className || "");
        if (cls.indexOf("mt-4") >= 0) {
          p.textContent = "Google Drive desativado temporariamente — o login com o Google está dando erro 400. O backup offline continua funcionando.";
          var next = p.nextElementSibling;
          if (next && next.getAttribute && next.getAttribute("role") === "group") next.style.display = "none";
        } else {
          p.style.display = "none";
        }
      }
    } catch (e) { /* sem esconder, o botão do Drive segue visível */ }
  }
  /* Linha persistente do último backup offline, nos Ajustes, logo
     abaixo dos botões de backup: caminho, quantidade e data. O
     scanner a recoloca se o app redesenhar os Ajustes. */
  function lxApkShowLastBackup() {
    try {
      var rec = lxApkGet("offlineBackupLast");
      if (!rec || !rec.at) return;
      if (typeof document === "undefined" || !document || !document.querySelectorAll) return;
      var when = "";
      try { when = new Date(rec.at).toLocaleString("pt-BR"); } catch (e) { when = ""; }
      var text = "Último backup offline: Documentos/Lumiere Backup" + (rec.count ? " — " + rec.count + " títulos" : "") + (when ? " — " + when : "") + ".";
      var existing = document.querySelector ? document.querySelector(".lx-offline-last") : null;
      if (existing) { if (existing.textContent !== text) existing.textContent = text; return; }
      var btns = document.querySelectorAll("button");
      var target = null;
      for (var i = 0; i < btns.length; i++) {
        var t = (btns[i].textContent || "").trim();
        if (t === "Fazer backup agora" || t === "Gerando backup…") { target = btns[i]; break; }
      }
      if (!target || !target.parentElement || !target.parentElement.parentElement) return;
      var line = document.createElement("p");
      line.className = "lx-offline-last mt-2 rounded-xl bg-[var(--surface)] p-2.5 text-xs text-[var(--text)]";
      line.textContent = text;
      var row = target.parentElement;
      row.parentElement.insertBefore(line, row.nextSibling);
    } catch (e) { /* sem a linha, o aviso do backup segue */ }
  }

  /* ---- Cartão só do APK nos Ajustes (chave do Gemini) ----
     O Drive não tem cartão aqui (e está desativado temporariamente,
     ver LX_DRIVE_DISABLED): o ID de cliente OAuth já vem embutido
     na camada e o código do Drive fica guardado, sem apagar nada. */
  try {
    var LX_APK_T = {
      pt: {
        geminiTitle: "Identificação por foto e vídeo (APK)",
        geminiText: "A identificação de uma cena por foto ou vídeo usa a sua chave gratuita do Google Gemini (Google AI Studio), direto do aparelho — igual à chave do TMDB. Sem ela, a câmera tira a foto, mas não identifica o título.",
        geminiPh: "Chave do Google Gemini",
        save: "Salvar", saved: "Salvo."
      },
      en: {
        geminiTitle: "Photo & video identification (APK)",
        geminiText: "Identifying a scene from a photo or video uses your free Google Gemini key (Google AI Studio), straight from the device — like the TMDB key. Without it, the camera takes the photo but cannot identify the title.",
        geminiPh: "Google Gemini key",
        save: "Save", saved: "Saved."
      }
    };
    function lxApkLang() { try { return loadDb().settings.language === "en" ? "en" : "pt"; } catch (e) { return "pt"; } }
    function lxApkFieldCard(title, text, ph, getVal, onSave) {
      var T = LX_APK_T[lxApkLang()];
      var sec = document.createElement("div");
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = title;
      sec.appendChild(h);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = text;
      sec.appendChild(p);
      var row = document.createElement("div");
      row.className = "flex gap-2";
      var inp = document.createElement("input");
      inp.type = "password";
      inp.placeholder = ph;
      inp.value = getVal() || "";
      inp.className = "min-w-0 flex-1 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--text)] outline-none";
      row.appendChild(inp);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]";
      btn.textContent = T.save;
      row.appendChild(btn);
      sec.appendChild(row);
      var msg = document.createElement("p");
      msg.className = "mt-2 text-xs leading-relaxed text-[var(--dim)]";
      sec.appendChild(msg);
      btn.addEventListener("click", function () {
        onSave(inp.value.trim());
        msg.textContent = T.saved;
      });
      return sec;
    }
    function lxApkBuildCards() {
      var T = LX_APK_T[lxApkLang()];
      var wrap = document.createElement("div");
      wrap.className = "lx-apk-cards";
      wrap.appendChild(lxApkFieldCard(T.geminiTitle, T.geminiText, T.geminiPh, function () { return lxApkGet("geminiApiKey") || ""; }, function (v) { lxApkSet("geminiApiKey", v || null); }));
      return wrap;
    }
    function lxApkScanSettings() {
      var heads = document.querySelectorAll("h3");
      var aboutCard = null;
      for (var i = 0; i < heads.length; i++) {
        var t = (heads[i].textContent || "").trim();
        if ((t === "Sobre" || t === "About") && String(heads[i].className || "").indexOf("font-display") >= 0) { aboutCard = heads[i].parentElement; break; }
      }
      if (!aboutCard || !aboutCard.parentElement) return;
      var parent = aboutCard.parentElement;
      for (var c = 0; c < parent.children.length; c++) {
        if (String(parent.children[c].className || "").indexOf("lx-apk-cards") >= 0) return;
      }
      parent.insertBefore(lxApkBuildCards(), aboutCard);
    }
    setInterval(function () { try { lxApkScanSettings(); lxApkHideDrive(); lxApkShowLastBackup(); } catch (e) { /* os Ajustes seguem sem os cartões */ } }, 700);
  } catch (e) { /* sem os cartões, o app segue como está */ }
