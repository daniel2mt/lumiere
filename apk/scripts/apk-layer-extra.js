  /* =====================================================================
     APK — acréscimos nativos (só existem no APK, nunca na Web)
     ---------------------------------------------------------------------
     Fonte: a Lumière original (server/src/actions.ts + client/dist).
     - checkApkUpdate e fillMissingSynopses: portadas do servidor, com
       a mesma lógica e os mesmos formatos de resposta.
     - identifyFromPhoto / identifyFromFrames: a identificação por IA
       do servidor (ctx.inference) vira uma chamada direta do aparelho
       à API do Google Gemini, com a chave do próprio usuário — o
       mesmo modelo da chave do TMDB. A chave NÃO é embutida no APK
       (é a chave pessoal do usuário, criada no Google AI Studio, e
       fica só no aparelho, guardada em localStorage): sem ela o app
       avisa em vez de fingir que identificou. Em Ajustes, o campo
       da chave some quando ela já está salva (2026-12-09, pedido do
       Daniel) e fica só uma linha "configurada" com "Trocar chave";
       sem chave salva, o campo aparece para poder configurar.
     - extractTitlesFromFile: TXT, PDF (pdf.js), CBZ/EPUB (JSZip) e
       CBR (unrar-js) lidos no próprio aparelho, sem servidor; a
       classificação das obras e o OCR das páginas em imagem usam a
       mesma chave do Gemini; sem ela, vale a leitura de linhas.
     - Microfone nativo: o WebView do Android expõe
       window.webkitSpeechRecognition, mas ele é quebrado na prática
       (o pedido de microfone é negado pelo host), e o envoltório da
       Web o capturava antes do polyfill existir — por isso o plugin
       nativo nunca era usado e o botão só piscava. No APK o
       envoltório é removido no build e o polyfill é instalado sempre,
       por cima do reconhecimento de voz nativo do Android (plugin
       @capacitor-community/speech-recognition), sem chave e sem
       servidor — busca por voz e ditado das notas. E o botão ganha
       som e estado: ao tocar no microfone, toca o som microfone.mp3
       (corda dedilhada + piano, orgânico) e o ícone vira um quadrado
       de stop com o rótulo "Parar de ouvir"; tocando de novo, a
       sessão para (e o som toca mais baixo).
     - Botão voltar do sistema Android: o app é uma página só sem
       histórico do navegador, então a setinha do Android não fazia
       nada; o APK registra o "backButton" do plugin @capacitor/app
       e reproduz o "← Voltar" do app (ou o "Fechar" do overlay no
       topo), e só sai do app quando não há mais nada para voltar.
     - Sons V6 + feedback tátil (2026-12-09, padrão oficial; v7 em
       2026-12-09: os 5 sons fora a intro ficaram bem mais sutis,
       pico 0,15 no arquivo e volume 0,6 na reprodução): os 6 sons
       de cinema (intro, adicionar, assistido, favorito, roleta,
       microfone) tocam no momento certo, com Ajustes → Sons (só a
       intro ligada por padrão, ouvir + liga/desliga por som) e
       Ajustes → Feedback tátil (ligado por padrão, háptico curto só
       nos momentos importantes, via @capacitor/haptics). O som da
       roleta toca ao girar — inclusive quando o botão já mostra
       "Girando…" no mesmo toque, que era o bug que o calava.
     - Transições do onboarding (2026-12-09, pedido do Daniel): a
       introdução já tinha o fade simples do app (0,22 s) em todas as
       páginas; a camada enriquece a entrada de cada página
       (bem-vindo → categorias → extras) com deslize direcional
       (para a frente, da direita; para trás, da esquerda) e os
       elementos subindo em cascata — título, texto, cartões e botão,
       um depois do outro, rápido e sutil, no estilo do app. Respeita
       Ajustes → Transições desligadas e o "reduzir movimento" do
       sistema.
     - Mídia do detalhe sem chave: quando a coleta original volta
       sem trailer (sem chave do TMDB, filmes não têm backdrops nem
       vídeos e as abas Imagens/Vídeo nem aparecem; e mesmo com
       chave, quando o TMDB não tem vídeo da obra), o APK tenta o
       trailer oficial pelo título no Wikidata (P1651) com a mesma
       verificação tripla da original (oEmbed + título casa com a
       obra e não é o filme inteiro + miniatura viva) e imagens
       da Wikipédia — nada inventado, nada sem verificação. A arte
       (pôster, fundo, backdrops, screenshots) tem três fontes em
       ordem: TMDB (chave do usuário), OMDb (chave pública
       compartilhada) e Wikipédia (artigo pt/en: arquivo "poster" e
       stills com o título da obra) — ver o bloco "Arte sem chave".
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

  /* ---- Microfone nativo (SpeechRecognition) ----
     CAUSA REAL do "só pisca" no aparelho (2026-12-09): o WebView do
     Android EXPÕE window.webkitSpeechRecognition — uma função — mas
     ela é quebrada na prática: o pedido de microfone vai para o host
     do WebView (o app) e é negado, então start() morre na hora com
     "not-allowed". A camada da Web embrulhava essa API quebrada
     (o envoltório resistente da Web) antes do polyfill do APK existir, e o polyfill só
     instalava quando NENHUMA das duas existia — ou seja, no aparelho
     de verdade o plugin nativo NUNCA era usado. Os testes em Node
     passavam porque lá não existe webkitSpeechRecognition nenhum.
     Correção: o envoltório da Web é removido no build (passo 9 de
     build-apk-layer.js) e este polyfill é instalado SEMPRE no APK,
     por cima das duas propriedades, usando o reconhecimento de voz
     nativo do Android (plugin @capacitor-community/speech-recognition,
     SpeechRecognizer do Google, sem chave e sem servidor). A sessão é
     uma só por vez e fala a língua do app: onresult com
     results[0][0].transcript. O app (lb()) já tem a sua própria lógica
     resistente por cima: sessão única + retentativas de no-speech e
     network. Sem o plugin, o microfone devolve erro "not-allowed" em
     vez de piscar sem fazer nada.
     Diagnóstico: window.__lxMicState ("idle"/"listening") e
     window.__lxMicLastError ({error, detail, at}) guardam o último
     estado/erro, para conferir no aparelho o que aconteceu. */
  function lxSpeechPlugin() { try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SpeechRecognition; } catch (e) { return null; } }
  function lxMicSetState(s) { try { window.__lxMicState = s; } catch (e) { /* só o diagnóstico */ } }
  /* O plugin nativo rejeita com a MENSAGEM do Android ("No match",
     "Insufficient permissions", "Network error"...), não com um
     código — o erro do Capacitor chega como Error com message. Sem
     este mapa, tudo virava "network" e o app retentava 4 vezes até
     um erro de permissão, em vez de desligar na hora. */
  function lxMicErrorCode(err) {
    var msg = "";
    if (typeof err === "string") msg = err;
    else if (err && typeof err.message === "string") msg = err.message;
    else if (err && typeof err.code === "string") msg = err.code;
    if (/insufficient permissions|permission|not[- ]allowed|denied/i.test(msg)) return "not-allowed";
    if (/no match|no speech|didn.t understand/i.test(msg)) return "no-speech";
    if (/not available|unavailable/i.test(msg)) return "not-allowed";
    if (/network|timeout|server/i.test(msg)) return "network";
    return "network";
  }
  try {
    var LX_SPEECH_ACTIVE = null;
    function LxSpeechRecognition() {
      var self = this;
      self.lang = ""; self.interimResults = false; self.continuous = false; self.maxAlternatives = 1;
      self.onresult = null; self.onend = null; self.onerror = null; self.onstart = null;
      var listeners = {};
      var running = false, ended = false, wantStop = false, aborted = false, stopTimer = null;
      function emit(name, ev) {
        var fn = self["on" + name];
        if (typeof fn === "function") { try { fn(ev); } catch (e) { /* handler do app */ } }
        (listeners[name] || []).slice().forEach(function (f) { try { f(ev); } catch (e) { /* handler do app */ } });
      }
      function finish(ev, isError) {
        if (ended) return;
        ended = true; running = false;
        lxMicSetState("idle");
        if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
        if (LX_SPEECH_ACTIVE === self) LX_SPEECH_ACTIVE = null;
        if (isError) emit("error", ev);
        emit("end", ev);
      }
      function resultEvent(transcript) {
        var alt = { transcript: transcript, confidence: 1 };
        var res = [alt]; res.isFinal = true;
        var results = [res]; results.resultIndex = 0;
        return { results: results, resultIndex: 0 };
      }
      self.addEventListener = function (n, f) { (listeners[n] = listeners[n] || []).push(f); };
      self.removeEventListener = function (n, f) { var l = listeners[n] || []; var i = l.indexOf(f); if (i >= 0) l.splice(i, 1); };
      self.start = function () {
        /* Segundo toque, em qualquer área: desliga a sessão que está
           ouvindo em vez de abrir outra por cima dela (o plugin
           nativo tem um SpeechRecognizer só; uma segunda sessão
           mataria a primeira sem resolver a promessa dela). O app
           (lb()) já faz isto com o Go dele; aqui é a rede de
           segurança para qualquer outro chamador. */
        if (LX_SPEECH_ACTIVE && LX_SPEECH_ACTIVE !== self) {
          try { LX_SPEECH_ACTIVE.stop(); } catch (e) { /* já acabou */ }
          return;
        }
        if (running) return;
        var plugin = lxSpeechPlugin();
        if (!plugin || typeof plugin.start !== "function") {
          setTimeout(function () { finish({ error: "not-allowed" }, true); }, 0);
          return;
        }
        running = true; ended = false; wantStop = false; aborted = false;
        LX_SPEECH_ACTIVE = self;
        lxMicSetState("listening");
        emit("start", null);
        Promise.resolve().then(function () { return plugin.available(); }).then(function (r) {
          if (!r || r.available === false) { var e = new Error("speech unavailable"); e.code = "not-allowed"; throw e; }
          return plugin.requestPermissions();
        }).then(function (p) {
          if (p && p.speechRecognition === "denied") { var e2 = new Error("speech denied"); e2.code = "not-allowed"; throw e2; }
          return plugin.start({ language: self.lang || "pt-BR", maxResults: self.maxAlternatives || 1, partialResults: false, popup: false });
        }).then(function (res) {
          var matches = (res && res.matches) || [];
          if (aborted) { finish(null, false); return; }
          if (matches.length && matches[0]) emit("result", resultEvent(matches[0]));
          else if (!wantStop) emit("error", { error: "no-speech" });
          finish(null, false);
        }).catch(function (err) {
          var code = lxMicErrorCode(err);
          try { window.__lxMicLastError = { error: code, detail: (err && err.message) || String(err), at: Date.now() }; } catch (e) { /* só o diagnóstico */ }
          if (wantStop || aborted) { finish(null, false); return; }
          finish({ error: code }, true);
        });
      };
      function lxStopSession(abort) {
        if (abort) aborted = true;
        wantStop = true;
        var plugin = lxSpeechPlugin();
        if (plugin && running && typeof plugin.stop === "function") {
          /* O stop() nativo nunca resolve a promessa dele (o Java não
             chama resolve), então não se espera por ele: o fim vem
             pela promessa do start() (onResults/onError) ou pelo
             temporizador abaixo. A rejeição, se houver, é engolida
             para não virar "unhandled rejection". */
          try { var sr = plugin.stop(); if (sr && typeof sr.catch === "function") sr.catch(function () {}); } catch (e) { /* o fim vem pela promessa do start */ }
          /* Segurança: se o nativo nunca responder, a luz não pode
             ficar acesa para sempre. */
          if (!stopTimer) stopTimer = setTimeout(function () { finish(null, false); }, 3000);
        } else if (!running) finish(null, false);
      }
      self.stop = function () { lxStopSession(false); };
      self.abort = function () { lxStopSession(true); };
    }
    /* SEMPRE no APK: por cima do webkitSpeechRecognition quebrado do
       WebView e de qualquer SpeechRecognition que ele exponha. Sem
       isto, o envoltório da Web (removido no build) ou a API quebrada
       voltariam a ganhar do plugin nativo. */
    window.SpeechRecognition = LxSpeechRecognition;
    window.webkitSpeechRecognition = LxSpeechRecognition;
    /* Gancho para os testes da camada (harness Node). */
    try { window.__lxSpeechRecognition = LxSpeechRecognition; } catch (e) { /* só o gancho */ }
    lxMicSetState("idle");
  } catch (e) { /* sem o polyfill, o microfone segue como antes */ }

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
     O som é um arquivo do APK (assets/sounds/microfone.mp3, copiado
     para www/assets/sounds/ pelo build-apk-layer.js); se ele faltar,
     o microfone segue funcionando sem som. Diagnóstico:
     window.__lxMicUi {scan, play} e window.__lxMicState. */
  var LX_MIC_SOUND_URL = "./assets/sounds/microfone.mp3";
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
      var lxMicObs = new MutationObserver(function () { lxMicScan(); });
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
      st.textContent = "@keyframes lx-ob-in-fwd{0%{opacity:0;transform:translateX(22px)}to{opacity:1;transform:translateX(0)}}"
        + "@keyframes lx-ob-in-back{0%{opacity:0;transform:translateX(-22px)}to{opacity:1;transform:translateX(0)}}"
        + "@keyframes lx-ob-child{0%{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}"
        + ".lx-ob-fwd.view-enter{animation:.38s cubic-bezier(.22,.8,.3,1) both lx-ob-in-fwd}"
        + ".lx-ob-back.view-enter{animation:.38s cubic-bezier(.22,.8,.3,1) both lx-ob-in-back}"
        + ".lx-ob-fwd>*,.lx-ob-back>*{animation:lx-ob-child .45s cubic-bezier(.22,.8,.3,1) both}"
        + ".lx-ob-fwd>:nth-child(1),.lx-ob-back>:nth-child(1){animation-delay:.02s}"
        + ".lx-ob-fwd>:nth-child(2),.lx-ob-back>:nth-child(2){animation-delay:.05s}"
        + ".lx-ob-fwd>:nth-child(3),.lx-ob-back>:nth-child(3){animation-delay:.08s}"
        + ".lx-ob-fwd>:nth-child(4),.lx-ob-back>:nth-child(4){animation-delay:.11s}"
        + ".lx-ob-fwd>:nth-child(5),.lx-ob-back>:nth-child(5){animation-delay:.14s}"
        + ".lx-ob-fwd>:nth-child(6),.lx-ob-back>:nth-child(6){animation-delay:.17s}"
        + "@media (prefers-reduced-motion:reduce){.lx-ob-fwd.view-enter,.lx-ob-back.view-enter,.lx-ob-fwd>*,.lx-ob-back>*{animation:none!important}}"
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
      if (txt.indexOf("O que você gosta de assistir?") >= 0) return 2;
      if (txt.indexOf("E os extras?") >= 0) return 3;
    } catch (e) { /* sem o passo, a página fica como antes */ }
    return 0;
  }
  function lxObScan() {
    try {
      if (typeof document === "undefined" || !document.querySelectorAll) return;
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
      if (txt === "Começar" || txt === "Continuar") lxObDir = "fwd";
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
      var lxObObs = new MutationObserver(function () { lxObScan(); });
      lxObObs.observe(document.body, { childList: true, subtree: true });
    }
  } catch (e) { /* sem o observador, vale o intervalo abaixo */ }
  try { setInterval(function () { lxObScan(); }, 400); } catch (e) { /* sem o intervalo, vale o observador */ }
  try { lxObScan(); } catch (e) { /* a primeira página aparece sem a transição extra */ }

  /* ---- Sons V6 + feedback tátil (2026-12-09, padrão oficial) ----
     Daniel aprovou a V6 como o som oficial do Lumière: uma só família
     de timbre (piano/corda de madeira quente, Lá 440 Hz) com o chiado
     suave do projetor a 24 fps onde faz sentido — luz/cinema, nada
     eletrônico. Os 6 MP3 vivem em assets/sounds/ e são copiados para
     www/assets/sounds/ pelo build-apk-layer.js; sem eles o build
     falha (não se finge som que não existe).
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
       (kv "lx:introPlayed"), não na chave separada do APK: o reset
       do app ("Redefinir o app") zera o banco e, com ele, o
       marcador — então, depois de formatar, a primeira abertura
       volta a tocar a intro, mesmo que o reset tenha sido feito
       ainda no APK antigo. O marcador velho da chave do APK é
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
  function lxSoundsEnabled() { return lxApkGet("soundsEnabled") !== false; }
  function lxHapticsEnabled() { return lxApkGet("hapticsEnabled") !== false; }
  /* Interruptor por som, sem olhar o mestre: o guardado vale; sem
     nada guardado, vale o padrão (só a intro ligada). */
  function lxSoundSetting(id) {
    var map = lxApkGet("soundOn");
    if (isRecord(map) && typeof map[id] === "boolean") return map[id];
    /* Legado: antes da V6 o microfone tinha o seu próprio
       interruptor (micSound=false); quem o desligou segue sem ele. */
    if (id === "microfone" && lxApkGet("micSound") === false) return false;
    return !!LX_SOUND_DEFAULT_ON[id];
  }
  function lxSoundOn(id) {
    if (!lxSoundsEnabled()) return false;
    return lxSoundSetting(id);
  }
  function lxPlaySoundFile(id, vol) {
    var def = LX_SOUND_DEFS[id];
    if (!def || typeof Audio === "undefined") return null;
    try {
      var a = new Audio("./assets/sounds/" + def.file);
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
  function lxHapticsPlugin() { try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; } catch (e) { return null; } }
  function lxVibrateOnce(ms) {
    var Hp = lxHapticsPlugin();
    if (Hp && typeof Hp.vibrate === "function") {
      try { var r = Hp.vibrate({ duration: ms }); if (r && typeof r.catch === "function") r.catch(function () { /* sem háptico, a ação segue */ }); return; } catch (e) { /* cai no vibrate do navegador */ }
    }
    try { if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms); } catch (e) { /* sem háptico, a ação segue */ }
  }
  /* kind: "tap" = uma curtinha (12 ms); "double" = duas curtinhas,
     para erro/aviso. Sem o plugin, navigator.vibrate com o mesmo
     padrão ([12, 90, 12]). */
  function lxHaptic(kind) {
    if (!lxHapticsEnabled()) return;
    if (kind === "double") {
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function" && !lxHapticsPlugin()) { navigator.vibrate([12, 90, 12]); return; }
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
     banco do app (lumiere-apk-db-v1, o mesmo sinal que o app usa
     para mostrar o boas-vindas em vez do menu). Num app já salvo,
     que abre direto no menu (interests preenchido), a intro NÃO
     toca, mesmo que algum marcador antigo exista. O marcador só é
     gravado quando o play é aceito: se o WebView recusar o áudio
     sem gesto do usuário, tenta de novo no primeiro toque na tela
     (e rearma a cada recusa, até tocar).
     O marcador vive DENTRO do banco do app (kv "lx:introPlayed"),
     e não na chave separada do APK: o reset do app ("Redefinir o
     app") zera o banco — e com ele o marcador — então, depois de
     formatar, a primeira abertura volta a tocar a intro, mesmo que
     o reset tenha sido feito ainda no APK antigo. O replay único da
     v7 (introReplayV7) e o marcador velho da chave do APK
     (introPlayed em lumiere-apk-v1) são ignorados: abrir no menu
     apaga os dois, para não ficar lixo no aparelho de quem já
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
    lxApkSet("introPlayed", null);
    lxApkSet("introReplayV7", null);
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
        var lxFeedbackObs = new MutationObserver(lxFeedbackMutations);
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
     a pasta de backup escolhida em Ajustes (padrão: Documentos/
     Lumiere Backup) — sem pedir pasta nenhuma. A interface é a
     mesma que o app já usa (getDirectoryHandle / getFileHandle /
     createWritable / write / close), então o app não muda. Se o plugin
     Filesystem não existir, rejeita com erro comum (nunca AbortError):
     o app cai no caminho do ZIP em vez de dizer que o usuário
     cancelou. */
  function lxFsPlugin() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Filesystem; } catch (e) { return null; }
  }
  /* ---- Local do backup offline (escolha do usuário) ----
     O padrão continua Documentos/Lumiere Backup, que o Daniel gostou
     (catalogo.txt, backup-completo.json, info.txt). Mas agora ele pode
     trocar o lugar em Ajustes, no cartão "Local do backup offline
     (APK)": a escolha é guardada em "offlineBackupFolder" e o backup
     passa a usar a pasta escolhida — sem escolher nada, fica o padrão.
     Limite honesto: o plugin Filesystem do Capacitor não tem seletor
     de pasta do sistema (o showDirectoryPicker do WebView aborta
     sozinho), então a escolha é entre os lugares que o plugin alcança
     de verdade — Documentos, Download e a raiz do armazenamento
     interno — mais um nome de subpasta dentro de Documentos. Não há
     como escolher uma pasta qualquer do app Arquivos; por isso as
     opções são estas, e o aviso de backup concluído sempre mostra o
     local exato escolhido. */
  function lxOfflineFolder() {
    try {
      var f = lxApkGet("offlineBackupFolder");
      if (f && isRecord(f) && (f.directory === "DOCUMENTS" || f.directory === "EXTERNAL_STORAGE")
        && typeof f.parent === "string" && f.parent.indexOf("/") < 0 && f.parent !== "." && f.parent !== "..") {
        return { directory: f.directory, parent: f.parent };
      }
    } catch (e) { /* sem a escolha guardada, vale o padrão */ }
    return { directory: "DOCUMENTS", parent: "" };
  }
  function lxOfflineFolderLabel(f) {
    f = f || lxOfflineFolder();
    if (f.directory === "EXTERNAL_STORAGE") {
      if (f.parent === "Download") return "Download/Lumiere Backup";
      if (f.parent) return "Armazenamento interno/" + f.parent + "/Lumiere Backup";
      return "Armazenamento interno/Lumiere Backup";
    }
    if (f.parent) return "Documentos/" + f.parent + "/Lumiere Backup";
    return "Documentos/Lumiere Backup";
  }
  function lxOfflineFolderWhere(f) {
    f = f || lxOfflineFolder();
    if (f.directory === "EXTERNAL_STORAGE") {
      if (f.parent === "Download") return "Para achar no celular: abra o app Arquivos → Armazenamento interno → Download → Lumiere Backup.";
      if (f.parent) return "Para achar no celular: abra o app Arquivos → Armazenamento interno → " + f.parent + " → Lumiere Backup.";
      return "Para achar no celular: abra o app Arquivos → Armazenamento interno → Lumiere Backup.";
    }
    if (f.parent) return "Para achar no celular: abra o app Arquivos → Armazenamento interno → Documentos → " + f.parent + " → Lumiere Backup.";
    return "Para achar no celular: abra o app Arquivos → Armazenamento interno → Documentos → Lumiere Backup.";
  }
  function lxOfflineFolderPath(file) {
    var f = lxOfflineFolder();
    return (f.parent ? f.parent + "/" : "") + "Lumiere Backup/" + file;
  }
  window.__lxOfflineFolder = lxOfflineFolder;
  window.__lxOfflineFolderLabel = lxOfflineFolderLabel;
  window.__lxSetOfflineFolder = function (f) { lxApkSet("offlineBackupFolder", f); };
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
            var folder = lxOfflineFolder();
            return Fs.writeFile({ path: lxOfflineFolderPath(path.split("/").pop()), data: chunks, directory: folder.directory, recursive: true, encoding: "utf8" }).then(function () { lxOfflineFileDone(path.split("/").pop()); });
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
     O backup offline grava os 3 arquivos na pasta escolhida em
     Ajustes (padrão: Documentos/Lumiere Backup) sem pedir pasta
     nenhuma (o seletor não abre no WebView), então o usuário não vê
     para onde foi: o botão só pisca e a mensagem de sucesso do app é
     um <p> pequeno nos Ajustes, fácil de passar batido. Por isso,
     quando os 3 arquivos terminam de gravar, a camada mostra um aviso
     fixo na tela — ele fica até o usuário tocar em "Entendi" — com o
     local escolhido, os nomes dos arquivos, a data e um botão para
     compartilhar o backup (plugin Share, que já é dependência do APK). O aviso só aparece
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
    var folder = lxOfflineFolder();
    return Fs.getUri({ path: lxOfflineFolderPath("backup-completo.json"), directory: folder.directory }).then(function (u) {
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
      p1.textContent = "Salvo em " + lxOfflineFolderLabel() + (count ? " — " + count + " títulos" : "") + (when ? " — " + when : "") + ".";
      card.appendChild(p1);
      var p2 = document.createElement("p");
      p2.style.cssText = "margin:0 0 8px;font-size:13px;line-height:1.5;color:#C9C4B8;";
      p2.textContent = lxOfflineFolderWhere();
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

  /* ---- Botão voltar do sistema Android (2026-12-09) ----
     O botão "← Voltar" do próprio app (lá em cima, na ficha) funciona,
     mas a setinha do Android (barra do sistema, junto do quadradinho
     e da bolinha) não fazia nada dentro do app, como se estivesse
     desabilitada. Causa: o app é uma página só (SPA) sem histórico
     do navegador — sem listener, o WebView não tem para onde voltar
     e o toque morre. Correção: registrar o "backButton" do plugin
     @capacitor/app (já dependência do APK) e reproduzir o voltar do
     app: fecha primeiro o aviso fixo da camada, depois a tela no topo
     (a última [role="dialog"] visível — ficha, mini bio, roleta,
     pôster em tela cheia, câmera...), clicando no botão "← Voltar"
     dela, ou no "Fechar" quando ela só tem esse; sem diálogo aberto,
     vale o último "Voltar"/"Fechar" visível da página. Só sai do app
     (App.exitApp) quando não há mais nada para voltar — nunca no
     primeiro toque com tela aberta. O clique é no MESMO botão do app,
     então o comportamento é idêntico ao do voltar nativo dele.
     Diagnóstico: window.__lxHandleSystemBack() e
     window.__lxInstallBackButton() ficam expostos para conferir no
     aparelho. */
  var LX_BACK_REGISTERED = false;
  function lxBackAppPlugin() { try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App; } catch (e) { return null; } }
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
  function lxHandleSystemBack() {
    try {
      if (typeof document === "undefined" || !document) return false;
      // 1) Aviso fixo do backup offline da camada: "Entendi" dispensa.
      if (document.querySelector) {
        var done = document.querySelector(".lx-offline-done");
        if (done && lxBackVisible(done)) {
          var ok = done.querySelector ? done.querySelector("button") : null;
          if (ok) { ok.click(); return true; }
        }
      }
      // 2) Diálogo no topo: a última [role="dialog"] visível da página
      //    (a ordem do DOM é a ordem de empilhamento do app).
      var dialogs = [];
      if (document.querySelectorAll) {
        var all = document.querySelectorAll('[role="dialog"]');
        for (var i = 0; i < all.length; i++) if (lxBackVisible(all[i])) dialogs.push(all[i]);
      }
      if (dialogs.length) {
        var cands = lxBackButtonsIn(dialogs[dialogs.length - 1]);
        var back = null, close = null;
        cands.forEach(function (c) { if (c.kind === "back") back = c.el; else if (!close) close = c.el; });
        if (back) { back.click(); return true; }
        if (close) { close.click(); return true; }
        return true; // diálogo aberto sem voltar/fechar: não sai do app
      }
      // 3) Sem diálogo: último "Voltar" visível da página, senão "Fechar".
      var page = lxBackButtonsIn(document);
      var pback = null, pclose = null;
      page.forEach(function (c) { if (c.kind === "back") pback = c.el; else if (!pclose) pclose = c.el; });
      if (pback) { pback.click(); return true; }
      if (pclose) { pclose.click(); return true; }
      // 4) Nada para voltar: sai do app.
      var App = lxBackAppPlugin();
      if (App && App.exitApp) { try { App.exitApp(); } catch (e) { /* o app segue aberto */ } }
      return true;
    } catch (e) { return false; }
  }
  function lxInstallBackButton() {
    if (LX_BACK_REGISTERED) return true;
    var App = lxBackAppPlugin();
    if (!App || !App.addListener) return false;
    try {
      App.addListener("backButton", function () { lxHandleSystemBack(); });
      LX_BACK_REGISTERED = true;
      return true;
    } catch (e) { return false; }
  }
  window.__lxHandleSystemBack = lxHandleSystemBack;
  window.__lxInstallBackButton = lxInstallBackButton;
  try { lxInstallBackButton(); } catch (e) { /* sem o plugin, o botão do sistema segue sem efeito */ }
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
      var text = "Último backup offline: " + lxOfflineFolderLabel() + (rec.count ? " — " + rec.count + " títulos" : "") + (when ? " — " + when : "") + ".";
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

  /* ---- Mídia do detalhe sem chave (abas Imagens e Vídeo) ----
     O bundle da original já tem as abas Imagens e Vídeo e o trailer
     com verificação tripla — elas só aparecem quando getTitleMedia
     devolve alguma coisa. Sem chave do TMDB sincronizada no APK, a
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

  /* ---- Cartão só do APK nos Ajustes (chave do Gemini) ----
     O campo da chave some quando ela já está salva (só uma linha de
     status + "Trocar chave", 2026-12-09): a chave é pessoal, NUNCA
     embutida no APK — sem chave salva, o campo aparece para configurar.
     O Drive não tem cartão aqui (e está desativado temporariamente,
     ver LX_DRIVE_DISABLED): o ID de cliente OAuth já vem embutido
     na camada e o código do Drive fica guardado, sem apagar nada. */
  try {
    var LX_APK_T = {
      pt: {
        geminiTitle: "Identificação por foto e vídeo (APK)",
        geminiText: "A identificação de uma cena por foto ou vídeo usa a sua chave gratuita do Google Gemini (Google AI Studio), direto do aparelho — igual à chave do TMDB. Sem ela, a câmera tira a foto, mas não identifica o título.",
        geminiPh: "Chave do Google Gemini",
        geminiConfigured: "Identificação por foto e vídeo configurada.",
        geminiChange: "Trocar chave",
        save: "Salvar", saved: "Salvo.",
        folderTitle: "Local do backup offline (APK)",
        folderText: "O backup offline salva em Documentos/Lumiere Backup. Escolha outro lugar se quiser deixar mais organizado — o próximo backup já usa a pasta escolhida.",
        folderCurrent: "Local atual: ",
        folderDocs: "Documentos (padrão)",
        folderDownload: "Download",
        folderInternal: "Armazenamento interno",
        folderCustomPh: "Nome de uma pasta em Documentos",
        folderCustomSave: "Usar esta pasta",
        folderReset: "Voltar ao padrão",
        folderSaved: "Local do backup alterado.",
        folderBadName: "Escolha um nome simples, sem / ou caracteres especiais.",
        soundsTitle: "Sons",
        soundsText: "Sons curtos de cinema (V6, piano e corda de madeira com o chiado do projetor), agora bem mais sutis (v7). Por padrão, só a intro do projetor vem ligada; os outros vêm desligados e podem ser ligados aqui. A intro do projetor toca só na primeira abertura com os sons ligados.",
        soundsOn: "Ligado",
        soundsOff: "Desligado",
        soundsListen: "Ouvir",
        soundsMasterOn: "Sons ligados",
        soundsMasterOff: "Sons desligados",
        hapticsTitle: "Feedback tátil",
        hapticsText: "Uma vibração curtinha só nos momentos importantes: adicionar, assistido, favorito, confirmar nota, resultado da roleta, ligar/desligar um ajuste, erro/aviso e microfone. Nada em abrir detalhe, trocar de aba, rolar ou digitar."
      },
      en: {
        geminiTitle: "Photo & video identification (APK)",
        geminiText: "Identifying a scene from a photo or video uses your free Google Gemini key (Google AI Studio), straight from the device — like the TMDB key. Without it, the camera takes the photo but cannot identify the title.",
        geminiPh: "Google Gemini key",
        geminiConfigured: "Photo & video identification is set up.",
        geminiChange: "Change key",
        save: "Save", saved: "Saved.",
        folderTitle: "Offline backup location (APK)",
        folderText: "Offline backup saves to Documents/Lumiere Backup. Pick another place if you want it more organized — the next backup already uses the chosen folder.",
        folderCurrent: "Current location: ",
        folderDocs: "Documents (default)",
        folderDownload: "Downloads",
        folderInternal: "Internal storage",
        folderCustomPh: "Name of a folder in Documents",
        folderCustomSave: "Use this folder",
        folderReset: "Back to default",
        folderSaved: "Backup location changed.",
        folderBadName: "Pick a simple name, without / or special characters.",
        soundsTitle: "Sounds",
        soundsText: "Short cinema sounds (V6, piano and warm wood strings with soft projector hiss), now much softer (v7). By default, only the projector intro is on; the others start off and can be switched on here. The projector intro only plays on the first opening with sounds on.",
        soundsOn: "On",
        soundsOff: "Off",
        soundsListen: "Listen",
        soundsMasterOn: "Sounds on",
        soundsMasterOff: "Sounds off",
        hapticsTitle: "Haptic feedback",
        hapticsText: "One short vibration only at the moments that matter: adding, watched, favorite, confirming a rating, roulette result, switching a setting on/off, error/warning, and microphone. Nothing when opening a detail, switching tabs, scrolling or typing."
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
    function lxApkFolderCard() {
      var T = LX_APK_T[lxApkLang()];
      var sec = document.createElement("div");
      var h = document.createElement("h3");
      h.className = "mb-2 text-sm font-semibold uppercase tracking-wide text-[var(--dim)]";
      h.textContent = T.folderTitle;
      sec.appendChild(h);
      var p = document.createElement("p");
      p.className = "mb-2 text-sm leading-relaxed text-[var(--dim)]";
      p.textContent = T.folderText;
      sec.appendChild(p);
      var cur = document.createElement("p");
      cur.className = "lx-offline-folder-current mb-2 text-sm leading-relaxed text-[var(--text)]";
      cur.textContent = T.folderCurrent + lxOfflineFolderLabel();
      sec.appendChild(cur);
      var msg = document.createElement("p");
      msg.className = "mt-2 text-xs leading-relaxed text-[var(--dim)]";
      sec.appendChild(msg);
      function pick(folder, label) {
        lxApkSet("offlineBackupFolder", folder);
        cur.textContent = T.folderCurrent + label;
        msg.textContent = T.folderSaved;
      }
      var presets = [
        { label: T.folderDocs, folder: { directory: "DOCUMENTS", parent: "" } },
        { label: T.folderDownload, folder: { directory: "EXTERNAL_STORAGE", parent: "Download" } },
        { label: T.folderInternal, folder: { directory: "EXTERNAL_STORAGE", parent: "" } }
      ];
      var row = document.createElement("div");
      row.className = "mb-2 flex flex-wrap gap-2";
      presets.forEach(function (pr) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--text)]";
        b.textContent = pr.label;
        b.addEventListener("click", function () { pick(pr.folder, lxOfflineFolderLabel(pr.folder)); });
        row.appendChild(b);
      });
      sec.appendChild(row);
      var row2 = document.createElement("div");
      row2.className = "flex gap-2";
      var inp = document.createElement("input");
      inp.type = "text";
      inp.placeholder = T.folderCustomPh;
      inp.className = "min-w-0 flex-1 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm text-[var(--text)] outline-none";
      row2.appendChild(inp);
      var saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = "rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-bold text-[#171205]";
      saveBtn.textContent = T.folderCustomSave;
      saveBtn.addEventListener("click", function () {
        var name = (inp.value || "").trim().replace(/[\\/:*?"<>|]/g, "").replace(/\s+/g, " ").slice(0, 40);
        if (!name || name === "." || name === "..") { msg.textContent = T.folderBadName; return; }
        pick({ directory: "DOCUMENTS", parent: name }, lxOfflineFolderLabel({ directory: "DOCUMENTS", parent: name }));
      });
      row2.appendChild(saveBtn);
      sec.appendChild(row2);
      var resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "mt-2 rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--text)]";
      resetBtn.textContent = T.folderReset;
      resetBtn.addEventListener("click", function () { pick({ directory: "DOCUMENTS", parent: "" }, lxOfflineFolderLabel({ directory: "DOCUMENTS", parent: "" })); });
      sec.appendChild(resetBtn);
      return sec;
    }
    /* ---- Cartões só do APK nos Ajustes: Sons V6 + Feedback tátil ----
       O mestre de sons começa DESLIGADO; o tátil começa LIGADO. Os
       cartões vivem no mesmo lx-apk-cards do Gemini/backup, então o
       scanner os recoloca se o app redesenhar os Ajustes. */
    function lxApkToggleBtn(on, onText, offText) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (on ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
      b.textContent = on ? onText : offText;
      return b;
    }
    function lxSoundsCard() {
      var T = LX_APK_T[lxApkLang()];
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
      var masterBtn = lxApkToggleBtn(lxSoundsEnabled(), T.soundsOn, T.soundsOff);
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
        name.textContent = lxApkLang() === "en" ? def.en : def.pt;
        row.appendChild(name);
        var hearBtn = document.createElement("button");
        hearBtn.type = "button";
        hearBtn.className = "shrink-0 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)]";
        hearBtn.textContent = T.soundsListen;
        hearBtn.addEventListener("click", function () { lxPlaySound(id, undefined, true); });
        row.appendChild(hearBtn);
        var map = lxApkGet("soundOn");
        /* Estado do interruptor: o guardado vale; sem nada guardado,
           só a intro vem ligada (padrão da v7). Não usa lxSoundOn
           aqui porque o mestre desligado não apaga o por-som. */
        var savedOn = lxSoundSetting(id);
        var tog = lxApkToggleBtn(savedOn, T.soundsOn, T.soundsOff);
        tog.addEventListener("click", function () {
          var m = lxApkGet("soundOn");
          if (!isRecord(m)) m = {};
          /* now = estado ANTES do toque (o interruptor do som). */
          var now = lxSoundSetting(id);
          m[id] = !now;
          lxApkSet("soundOn", m);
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
        lxApkSet("soundsEnabled", !lxSoundsEnabled());
        syncMaster();
      });
      syncMaster();
      return sec;
    }
    function lxHapticsCard() {
      var T = LX_APK_T[lxApkLang()];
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
      var tog = lxApkToggleBtn(lxHapticsEnabled(), T.soundsOn, T.soundsOff);
      tog.addEventListener("click", function () {
        var now = lxHapticsEnabled();
        lxApkSet("hapticsEnabled", !now);
        var isOn = !now;
        tog.setAttribute("aria-pressed", isOn ? "true" : "false");
        tog.textContent = isOn ? T.soundsOn : T.soundsOff;
        tog.className = "shrink-0 rounded-full px-3.5 py-1.5 text-[13px] font-bold " + (isOn ? "bg-[var(--gold)] text-[#171205]" : "bg-[var(--surface)] text-[var(--text)]");
      });
      row.appendChild(tog);
      sec.appendChild(row);
      return sec;
    }
    function lxApkBuildCards() {
      var T = LX_APK_T[lxApkLang()];
      var wrap = document.createElement("div");
      wrap.className = "lx-apk-cards";
      var geminiCard = lxApkFieldCard(T.geminiTitle, T.geminiText, T.geminiPh, function () { return lxApkGet("geminiApiKey") || ""; }, function (v) { lxApkSet("geminiApiKey", v || null); });
      if (lxGeminiKey()) {
        // Chave já salva: o campo da API some dos Ajustes (pedido do
        // Daniel, 2026-12-09) e fica só uma linha de status — a chave
        // continua guardada no aparelho e a identificação segue
        // funcionando. "Trocar chave" mostra o campo de novo. A chave
        // NÃO é embutida no APK: sem chave salva, o campo aparece
        // para poder configurar (novo aparelho, outro usuário).
        geminiCard.style.display = "none";
        var st = document.createElement("div");
        st.className = "lx-gemini-status";
        var hp = document.createElement("p");
        hp.className = "mb-2 text-sm leading-relaxed text-[var(--text)]";
        hp.textContent = T.geminiConfigured;
        st.appendChild(hp);
        var chBtn = document.createElement("button");
        chBtn.type = "button";
        chBtn.className = "rounded-full bg-[var(--surface)] px-4 py-2 text-sm font-bold text-[var(--text)]";
        chBtn.textContent = T.geminiChange;
        chBtn.addEventListener("click", function () { geminiCard.style.display = ""; });
        st.appendChild(chBtn);
        wrap.appendChild(st);
      }
      wrap.appendChild(geminiCard);
      wrap.appendChild(lxApkFolderCard());
      wrap.appendChild(lxSoundsCard());
      wrap.appendChild(lxHapticsCard());
      return wrap;
    }
    window.__lxApkBuildCards = lxApkBuildCards;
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
