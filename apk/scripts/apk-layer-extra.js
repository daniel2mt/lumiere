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

  /* Superfície do banco (dev61): a camada base marca "web"
     (~20 MB); aqui é APK (~38 MB no aparelho) e a marca é
     sobrescrita antes de o app montar, para a etapa do banco no
     onboarding dizer o peso certo. O balão da tela principal e o
     cartão dos Ajustes continuam sendo desta camada no APK. */
  try { window.__lxDbSurface = "apk"; window.__lxLayerBuild = "1.0.3"; } catch (e) { /* sem a marca, o app usa o modo APK dele */ }

  /* ---- armazenamento só do APK (chaves e tokens, fora do settings) ---- */
  var LX_APK_STORE_KEY = "lumiere-apk-v1";
  function lxApkStore() {
    try { var raw = window.localStorage.getItem(LX_APK_STORE_KEY); var o = raw ? JSON.parse(raw) : {}; return isRecord(o) ? o : {}; } catch (e) { return {}; }
  }
  function lxApkSet(k, v) { try { var o = lxApkStore(); if (v === null || v === undefined) delete o[k]; else o[k] = v; window.localStorage.setItem(LX_APK_STORE_KEY, JSON.stringify(o)); } catch (e) { /* sem guardar, o recurso pede a chave de novo */ } }
  function lxApkGet(k) { return lxApkStore()[k]; }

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
     ajuste de sons vive na chave separada lumiere-apk-v1 e sobrevive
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
    if (lxCapApp && lxCapApp.addListener) {
      var lxUrlHandle = lxCapApp.addListener("appUrlOpen", function (ev) { if (ev && ev.url) lxDriveHandleRedirect(ev.url); });
      if (lxUrlHandle && typeof lxUrlHandle.catch === "function") lxUrlHandle.catch(function () { /* sem o retorno do Drive, o resto segue */ });
    }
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
  var LX_BACK_STATUS = { registered: false, native: false, attempts: 0, lastError: null, lastPressAt: null, lastAction: null };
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
  function lxHandleSystemBackInternal(nativePress) {
    LX_BACK_STATUS.lastPressAt = Date.now();
    try {
      if (typeof document === "undefined" || !document) return false;
      // 1) Aviso fixo do backup offline da camada: "Entendi" dispensa.
      if (document.querySelector) {
        var done = document.querySelector(".lx-offline-done");
        if (done && lxBackVisible(done)) {
          var ok = done.querySelector ? done.querySelector("button") : null;
          if (ok) { ok.click(); return "handled"; }
        }
      }
      // 2) Diálogo no topo: a última [role="dialog"] visível da página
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
      // 3) Sem diálogo: último "Voltar" visível da página, senão "Fechar".
      var page = lxBackButtonsIn(document);
      var pback = null, pclose = null;
      page.forEach(function (c) { if (c.kind === "back") pback = c.el; else if (!pclose) pclose = c.el; });
      if (pback) { pback.click(); return "handled"; }
      if (pclose) { pclose.click(); return "handled"; }
      // 4) Nada para voltar: raiz. Via callback nativo (dev66),
      //    quem sai é o MainActivity ao ouvir "exit"; via plugin,
      //    App.exitApp como antes.
      if (nativePress) return "exit";
      var App = lxBackAppPlugin();
      if (App && App.exitApp) { try { App.exitApp(); } catch (e) { /* o app segue aberto */ } }
      return "handled";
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
  function lxInstallBackButton() {
    if (LX_BACK_REGISTERED) return true;
    var App = lxBackAppPlugin();
    if (!App || !App.addListener) return false;
    LX_BACK_STATUS.attempts++;
    try {
      var handle = App.addListener("backButton", function () {
        /* Reserva (dev65): a fonte é dona do voltar e carimba
           __lxBackHandledAt; espera ~60ms e só age se ela não
           tratou este toque. */
        var pressAt = Date.now();
        LX_BACK_STATUS.lastPressAt = pressAt;
        var act = function () {
          try {
            if (window.__lxBackOwner === "source" &&
                typeof window.__lxBackHandledAt === "number" &&
                window.__lxBackHandledAt >= pressAt - 5) {
              LX_BACK_STATUS.lastAction = "source";
              return;
            }
          } catch (e) { /* sem flag, a reserva age */ }
          LX_BACK_STATUS.lastAction = lxHandleSystemBack() ? "handled" : "none";
        };
        try {
          if (window.__lxBackOwner === "source") { setTimeout(act, 60); return; }
        } catch (e) { /* age já */ }
        act();
      });
      LX_BACK_REGISTERED = true;
      LX_BACK_STATUS.registered = true;
      LX_BACK_STATUS.lastError = null;
      if (handle && typeof handle.catch === "function") {
        handle.catch(function (e) {
          LX_BACK_REGISTERED = false;
          LX_BACK_STATUS.registered = false;
          LX_BACK_STATUS.lastError = String((e && e.message) || e || "addListener rejeitou");
          [400, 1500, 4000].forEach(function (ms) { setTimeout(lxInstallBackButton, ms); });
        });
      }
      return true;
    } catch (e) {
      LX_BACK_STATUS.lastError = String((e && e.message) || e || "addListener falhou");
      return false;
    }
  }
  function lxHandleSystemBack() { return lxHandleSystemBackInternal(false) === "handled"; }
  /* Entrada do callback nativo próprio (dev66): o MainActivity
     registra um OnBackPressedCallback dele e chama isto direto
     via evaluateJavascript, sem depender da entrega do listener
     do plugin @capacitor/app (hasListeners/predictive back).
     A fonte App.tsx sobrescreve com o popView dela ao montar;
     esta versão da camada é a reserva (onboarding/sem fonte).
     Devolve "exit" só na raiz. */
  window.__lxNativeBackPress = function () {
    LX_BACK_STATUS.native = true;
    var r = lxHandleSystemBackInternal(true);
    LX_BACK_STATUS.lastAction = r === "exit" ? "exit" : r === "handled" ? "handled" : "none";
    return r === "exit" ? "exit" : "handled";
  };
  window.__lxHandleSystemBack = lxHandleSystemBack;
  window.__lxInstallBackButton = lxInstallBackButton;
  window.__lxBackStatus = function () {
    return { registered: LX_BACK_STATUS.registered, native: LX_BACK_STATUS.native, attempts: LX_BACK_STATUS.attempts,
      lastError: LX_BACK_STATUS.lastError, lastPressAt: LX_BACK_STATUS.lastPressAt,
      lastAction: LX_BACK_STATUS.lastAction };
  };
  try {
    if (!lxInstallBackButton()) {
      [400, 1500, 4000].forEach(function (ms) { setTimeout(lxInstallBackButton, ms); });
    }
  } catch (e) { /* sem o plugin, o botão do sistema segue sem efeito */ }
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
        hapticsText: "Uma vibração curtinha só nos momentos importantes: adicionar, assistido, favorito, confirmar nota, resultado da roleta, ligar/desligar um ajuste, erro/aviso e microfone. Nada em abrir detalhe, trocar de aba, rolar ou digitar.",
        toastDurationTitle: "Duração da notificação",
        toastDurationText: "Quanto tempo o aviso fica na tela: de meio segundo a 4 segundos. Vale para os avisos do app e para os avisos da camada (toque longo, coleção, favorito). O padrão é 2,5 s.",
        dbTitle: "Banco de dados",
        dbStar: "★ Cerca de 38 MB",
        dbText: "Um banco guardado no aparelho, com títulos e biografias, para a busca responder bem mais rápido. Sem ele, o app fica mais leve e a busca continua funcionando do mesmo jeito, só um pouco mais devagar. Você pode mudar quando quiser.",
        dbOn: "Banco ativado — a busca fica mais rápida.",
        dbOff: "Banco desativado — o app fica mais leve.",
        dbActivate: "Ativar",
        dbDeactivate: "Não ativar",
        dbLater: "Decidir depois",
        dbBalloonTitle: "Quer a busca mais rápida?",
        dbSaveError: "Não consegui guardar essa escolha neste aparelho. Libere espaço e toque de novo.",
        dbPackages: function (loaded, total) { return "Pacotes do banco: " + loaded + " de " + total + " carregados."; },
        dbPackagesLoading: "Pacotes do banco: carregando…",
        dbPackagesError: "Pacotes do banco: um pacote não carregou. A busca continua pelas fontes de sempre; feche e abra o app para tentar de novo.",
        dbDiag: function (net, last) {
          var rede = net === "forced" ? "offline forçado" : (net === "offline" ? "offline" : "online");
          var busca = last ? (" Última busca no banco: " + last.candidates + " candidatos → " + last.suggestions + " sugestões.") : "";
          return "Rede detectada: " + rede + "." + busca;
        },
        dbNoteTitle: "Novidade desta versão",
        dbNote: "Agora a Lumière pode guardar um banco de dados no aparelho (★ cerca de 38 MB, títulos e biografias juntos) para a busca responder bem mais rápido. É opcional: sem ele, o app fica mais leve e a busca inteligente continua exatamente como antes, encontrando também o que não está no banco. Ative ou não no início ou em Ajustes, e mude quando quiser."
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
        hapticsText: "One short vibration only at the moments that matter: adding, watched, favorite, confirming a rating, roulette result, switching a setting on/off, error/warning, and microphone. Nothing when opening a detail, switching tabs, scrolling or typing.",
        toastDurationTitle: "Notification duration",
        toastDurationText: "How long a notice stays on screen: from half a second to 4 seconds. Applies to the app's notices and to the layer's notices (long press, collection, favorite). Default is 2.5 s.",
        dbTitle: "Database",
        dbStar: "★ About 38 MB",
        dbText: "A database kept on the device, with titles and biographies, so search answers much faster. Without it, the app stays lighter and search keeps working the same way, just a little slower. You can change this whenever you like.",
        dbOn: "Database on — search is faster.",
        dbOff: "Database off — the app stays lighter.",
        dbActivate: "Activate",
        dbDeactivate: "Don't activate",
        dbLater: "Decide later",
        dbBalloonTitle: "Want a faster search?",
        dbSaveError: "I couldn't save that choice on this device. Free up some space and tap again.",
        dbPackages: function (loaded, total) { return "Database packages: " + loaded + " of " + total + " loaded."; },
        dbPackagesLoading: "Database packages: loading…",
        dbPackagesError: "Database packages: one package didn't load. Search keeps working through the usual sources; close and reopen the app to try again.",
        dbDiag: function (net, last) {
          var rede = net === "forced" ? "forced offline" : (net === "offline" ? "offline" : "online");
          var busca = last ? (" Last database search: " + last.candidates + " candidates → " + last.suggestions + " suggestions.") : "";
          return "Detected network: " + rede + "." + busca;
        },
        dbNoteTitle: "New in this version",
        dbNote: "Lumière can now keep a database on the device (★ about 38 MB, titles and biographies together) so search answers much faster. It is optional: without it, the app stays lighter and the smart search keeps working exactly as before, also finding what is not in the database. Turn it on or off at the start or in Settings, and change it whenever you like."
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
    function lxToastDurationCard() {
      /* Barrinha de duração da notificação (9ª rodada, 2026-12-10):
         0,5 s a 4 s, só nos passos 0,5 / 1 / 1,5 / 2 / 2,5 / 3 / 4 s —
         o slider anda de 0,5 em 0,5, mas 3,5 não existe na lista, então
         o valor é arredondado para o passo válido mais próximo (o
         empate vai para cima: 3,5 vira 4). Guardado no store da
         camada (toastDurationMs) e lido por lxToastDurationMs() no
         temporizador, na barrinha dourada e no aviso da camada. */
      var T = LX_APK_T[lxApkLang()];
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
        var str = lxApkLang() === "en" ? String(s) : String(s).replace(".", ",");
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
        lxApkSet("toastDurationMs", ms);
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
        var T = LX_APK_T[lxApkLang()];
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
      var T = LX_APK_T[lxApkLang()];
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
      analyzeBtn.textContent = (lxApkLang() === "en" ? "Analyze database" : "Analisar banco de dados") + " ▾";
      analyzeBtn.addEventListener("click", function () {
        var open = diagWrap.style.display !== "none";
        diagWrap.style.display = open ? "none" : "";
        analyzeBtn.setAttribute("aria-expanded", open ? "false" : "true");
        analyzeBtn.textContent = (lxApkLang() === "en" ? "Analyze database" : "Analisar banco de dados") + (open ? " ▾" : " ▴");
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
        var T = LX_APK_T[lxApkLang()];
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
            if (notice) notice.textContent = "Você está offline — a busca usa o banco de dados guardado neste aparelho, e o cadastro manual continua aqui para o que não estiver nele. Foto e importação voltam quando a internet voltar.";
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
    function lxApkBuildCards() {
      var T = LX_APK_T[lxApkLang()];
      var wrap = document.createElement("div");
      wrap.className = "lx-apk-cards";
      wrap.appendChild(lxDbCard());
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
      wrap.appendChild(lxToastDurationCard());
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
        if (String(parent.children[c].className || "").indexOf("lx-apk-cards") >= 0) { lxDbCardSync(); return; }
      }
      parent.insertBefore(lxApkBuildCards(), aboutCard);
    }
    setInterval(function () { try { lxApkScanSettings(); lxApkHideDrive(); lxApkShowLastBackup(); } catch (e) { /* os Ajustes seguem sem os cartões */ } }, 700);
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
  function lxKindDecisions() { var o = lxApkGet("kindDecisions"); return isRecord(o) ? o : {}; }
  function lxKindRemember(key, kinds) { try { var o = lxKindDecisions(); o[key] = kinds; lxApkSet("kindDecisions", o); } catch (e) { /* sem lembrar, pergunta de novo */ } }
  function lxKindDoubts() { var o = lxApkGet("kindDoubts"); return Array.isArray(o) ? o : []; }
  function lxKindDoubtKey(args) { return lxKindKey(args) || ("title:" + normTitle(String((args && args.displayTitle) || ""))); }
  function lxKindRecordDoubt(args, verified, candidates) {
    try {
      var list = lxKindDoubts();
      var key = lxKindDoubtKey(args);
      if (!list.some(function (d) { return d.key === key; })) {
        list.push({ key: key, imdbId: args.imdbId || null, tvmazeId: args.tvmazeId || null,
          displayTitle: args.displayTitle || null, requestedKind: args.kind || null,
          verifiedKind: verified, candidates: candidates.slice(), addedKinds: [], at: Date.now() });
        lxApkSet("kindDoubts", list);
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
  function lxPersonRankCache() { var o = lxApkGet("personRank"); return isRecord(o) ? o : {}; }
  function lxPersonRankSave(fold, names) {
    try { var o = lxPersonRankCache(); o[fold] = { names: names.slice(), at: Date.now() }; lxApkSet("personRank", o); } catch (e) {}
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
  function lxAmbiguityStore(key) { var o = lxApkGet(key); return isRecord(o) ? o : {}; }
  function lxAmbiguityPut(key, sub, rec) { try { var o = lxAmbiguityStore(key); o[sub] = rec; lxApkSet(key, o); } catch (e) {} }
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
  function lxNdState() { var o = lxApkGet("notDetected"); return isRecord(o) && Array.isArray(o.items) ? o : { items: [], dismissed: [] }; }
  function lxNdSave(s) { try { lxApkSet("notDetected", s); } catch (e) {} }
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
  function lxDismissedImport() { var o = lxApkGet("dismissedImport"); return Array.isArray(o) ? o : []; }
  function lxDismissImportSave(list) { try { lxApkSet("dismissedImport", list); } catch (e) {} }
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
  function lxNotFoundMarked() { var o = lxApkGet("notfoundMarked"); return Array.isArray(o) ? o : []; }
  function lxNotFoundMarkedSave(list) { try { lxApkSet("notfoundMarked", list); } catch (e) {} }
  function lxNotFoundRemoved() { var o = lxApkGet("notfoundRemoved"); return Array.isArray(o) ? o : []; }
  function lxNotFoundRemovedSave(list) { try { lxApkSet("notfoundRemoved", list); } catch (e) {} }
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
  /* Seletor de pôster/fundo: SEM paliativo TMDB no APK oficial.
     O cartão dourado "Conectar TMDB" do seletor é nativo do app
     (App.tsx, desde a build #54); a camada não injeta cartão nem
     esconde o painel — duplicaria o nativo. O paliativo da camada
     (cartão injetado + CSS :has()) só existe nos Dev Modes, onde o
     bundle da página não tinha o cartão nativo. */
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
        + ".lx-nf-remove-btn{border-radius:999px;background:var(--surface2);color:var(--text);padding:6px 14px;font-size:12px;font-weight:600}";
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
            try { lxApkSet("kindDoubts", list); } catch (e) {}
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
        try { lxApkSet("kindDoubts", lxKindDoubts().filter(function (y) { return y.key !== d.key; })); } catch (e) {}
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
            var o2 = lxAmbiguityStore("personAmbiguity"); o2[k] = rec; lxApkSet("personAmbiguity", o2);
            LX_AMB_SIG = null;
          }
        } else if (!LX_AMB_RERANKED[lxFold(rec.subject)]) {
          LX_AMB_RERANKED[lxFold(rec.subject)] = true;
          lxResolvePersonSurname(rec.subject).then(function (cands) {
            if (cands && cands.length) {
              var names = cands.map(function (c) { return c.name; });
              var o3 = lxAmbiguityStore("personAmbiguity");
              if (o3[k] && o3[k].candidates.join("|") !== names.join("|")) {
                o3[k].candidates = names; lxApkSet("personAmbiguity", o3);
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
                var o = lxAmbiguityStore("personAmbiguity"); delete o[k]; try { lxApkSet("personAmbiguity", o); } catch (e) {}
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
    var asked = lxApkGet("sagaCollAsked") || {};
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
        var a2 = lxApkGet("sagaCollAsked") || {};
        if (!isRecord(a2)) a2 = {};
        a2[sig] = Date.now();
        try { lxApkSet("sagaCollAsked", a2); } catch (e) {}
        try { if (bal.parentElement) bal.parentElement.removeChild(bal); } catch (e) {}
        lxRefreshApp();
      });
      var no = lxEl("button", "lx-ghost-btn", "Agora não");
      no.type = "button";
      no.addEventListener("click", function () {
        var a2 = lxApkGet("sagaCollAsked") || {};
        if (!isRecord(a2)) a2 = {};
        a2[sig] = Date.now();
        try { lxApkSet("sagaCollAsked", a2); } catch (e) {}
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
      var visible = lxVisibleLineTitles();
      var doubts = lxKindDoubts().filter(function (d) {
        if (!visible.length) return true;
        var nt = lxNormTitleLoose(d.displayTitle || "");
        return visible.some(function (v) { return lxNormTitleLoose(v) === nt; });
      });
      if (doubts.length !== lxKindDoubts().length) { try { lxApkSet("kindDoubts", doubts); } catch (e) {} }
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
    try { n = Number(lxApkGet("toastDurationMs")); } catch (e) {}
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
    var o = lxApkGet("collectionTypes");
    var vis = {};
    LX_COLL_TYPES.forEach(function (t) { vis[t.id] = LX_COLL_DEFAULT_VISIBLE[t.id]; });
    if (isRecord(o) && isRecord(o.visible)) {
      Object.keys(o.visible).forEach(function (k) { if (k in vis) vis[k] = !!o.visible[k]; });
    }
    return { visible: vis };
  }
  function lxCollTypesSave(st) { try { lxApkSet("collectionTypes", st); } catch (e) {} }
  function lxCollViewState() {
    var o = lxApkGet("collView");
    var v = { layout: "lista", size: "medium" };
    if (isRecord(o)) {
      if (o.layout === "pasta" || o.layout === "carrossel") v.layout = o.layout;
      if (o.size === "small" || o.size === "large") v.size = o.size;
    }
    return v;
  }
  function lxCollViewSave(v) { try { lxApkSet("collView", v); } catch (e) {} }
  function lxCollAutoState() {
    /* 14ª rodada Dev (2026-12-11): "approved" foi apagado como
       estado. Era só uma flag que o ✓ da filmografia gravava sem
       nenhum efeito — a coleção só nascia de verdade no ✎, e o
       Daniel lia o ✓ como "não clicável". Agora o ✓ é o aceitar de
       verdade (lxCollAccept: materializa na hora); estados antigos
       que ainda trazem "approved" guardado são ignorados, e a
       próxima gravação já o descarta. */
    var o = lxApkGet("autoCollState");
    if (!isRecord(o)) return { disapproved: {}, deleted: [], materialized: {} };
    return { disapproved: isRecord(o.disapproved) ? o.disapproved : {},
      deleted: Array.isArray(o.deleted) ? o.deleted : [], materialized: isRecord(o.materialized) ? o.materialized : {} };
  }
  function lxCollAutoSave(s) { try { lxApkSet("autoCollState", s); } catch (e) {} }
  function lxCollKey(type, name) { return type + ":" + lxFold(name); }
  function lxCollNetCache() { var o = lxApkGet("collNetCache"); return isRecord(o) ? o : {}; }
  function lxCollNetSave(c) { try { lxApkSet("collNetCache", c); } catch (e) {} }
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
