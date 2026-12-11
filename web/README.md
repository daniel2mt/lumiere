# Lumière Web — v20 (navegador, sem servidor)

Versão de navegador do catálogo pessoal Lumière, para iPhone e qualquer
navegador, sem instalar nada: é só abrir o `index.html` (ou servir esta
pasta) e usar. A v20 é o **porte completo da build #54 do APK** para a
Web, sempre **serverless**: nenhum servidor, nenhum banco, nenhum
proxy — só arquivos estáticos e chamadas diretas do navegador às
fontes públicas.

> **Lumière** é "luz" em francês — e o sobrenome dos irmãos Lumière,
> inventores do cinema.

Frase de abertura: *"Sua coleção começa aqui, organizada do seu jeito."*

## Como ela é montada

- `assets/lumiere-app-v20.js` / `lumiere-app-v20.css` — o bundle da
  build #54, **byte a byte**, sem nenhuma alteração.
- `assets/lumiere-local-v20.js` — a camada local: responde no
  navegador às mesmas chamadas que antes iam para o servidor
  (catálogo, coleções, ajustes, buscas). Gerada por
  `scripts/build-web-layer.js` a partir das fontes do APK
  (`apk/scripts/lumiere-local-v19.js` + `apk-layer-extra.js` da #54),
  com os cortes só-APK documentados no gerador. Os 6 sons V6 vão
  **embutidos em data URI** dentro dela.
- `assets/lumiere-local-web-v20.js` — só-da-Web: classificação BR pelo
  Wikidata como terceiro canal, notinha do TMDB e diagnóstico com
  repetição. Só roda com `window.__LUMIERE_WEB__ = true` (posto pelo
  `index.html` antes das camadas) e nunca no APK.

Quem já usava a Web **não perde nada**: o catálogo continua na mesma
chave de sempre (`lumiere-web-db-v1` no localStorage).

## O que tem nesta versão (tudo da #54 que roda no navegador)

- Abas Filmes, Séries, Animes e categorias opcionais (novelas e
  doramas, curtas, animação, documentários, reality, stand-up,
  infantil), onboarding, temas e modos claro/escuro/sistema.
- Busca em português por similaridade e busca estática/quiet da #54
  (adicionar sem sair da lista, título/capa abrem a prévia), tipo da
  obra reconhecido, importação em massa com não detectados e dúvidas
  de tipo, importação de arquivo **TXT**.
- Detalhe com herói pôster→detalhe, pôster/fundo trocáveis (seletor
  TMDB), trailer e imagens verificados, arte e mídia mesmo sem chave,
  notas por site, temporadas/episódios, sinopses oficiais em
  português (nunca traduzidas por IA) e preenchimento das que faltam.
- **Classificação indicativa brasileira** em três canais, nesta
  ordem: **TMDB** (com a chave do usuário) → **JustWatch** (só na
  origem `https://localhost`, a do APK — numa página Web comum ele
  nem é tentado, para não morrer no CORS) → **Wikidata P3216** (só na
  Web, último recurso, cobertura baixa). O selo é buscado ao adicionar
  e nos passes de preenchimento; sem resposta, nada é inventado.
- Coleções da #54 (tipos, ✓/✕ de aprovação, sagas, filmografias),
  toque longo no pôster, remover instantâneo, roleta, favoritos,
  estatísticas por abas, notificações com posição/duração/clique
  configuráveis, sons V6 + intro + musiquinha ao resetar, cartão de
  Sons/Feedback tátil/Duração em Ajustes, microfone do navegador
  (busca por voz e ditado), "Atualizações" nativa (consulta as
  releases do GitHub direto do navegador) e tutorial de "Adicionar à
  tela inicial" (Android/iOS).
- O app abre vazio, na tela de boas-vindas, sem nenhum filme de
  exemplo. "Redefinir o app" em Ajustes apaga tudo deste navegador e
  volta para Filmes.

## Buracos honestos da Web (sem servidor, sem fingir)

- **Sem identificação por foto/vídeo**: é recurso do APK (Gemini com a
  chave do usuário, no aparelho). O botão da câmera fica escondido.
- **Sem leitura de PDF, CBR, CBZ ou EPUB**: só TXT é lido na Web.
- **Sem backup automático** em pasta ou Google Drive: o backup é
  **baixar/importar arquivo** (`.json` completo + lista `.txt`) em
  Ajustes → Backup; o envio para a nuvem é manual (ex.: pasta
  "Lumiere Backup" no Drive). Nenhum client ID do Drive existe neste
  código.
- **Sem o canal JustWatch** fora de `https://localhost`: "onde
  assistir" e a classificação sem chave dependem do TMDB (e, para o
  selo, do Wikidata). Sem chave do TMDB, os selos podem não aparecer —
  o app avisa isso no cartão do TMDB.
- **Feedback tátil** só onde o navegador tem `navigator.vibrate`
  (no iOS, não acontece; nada quebra). Microfone só onde o navegador
  tem reconhecimento de voz.
- **Sem sincronização** entre aparelhos: os dados vivem só neste
  navegador (localStorage).

## Chaves pessoais (de cada usuário)

Para mais pôsteres, fundos e classificação, cada usuário usa a **sua
própria chave gratuita do TMDB** e a sua própria chave do Fanart.tv,
coladas dentro do app em Ajustes. Nenhuma chave pessoal vai neste
código — nunca cole uma chave num arquivo do repositório. (A única
chave literal no código é a chave pública de demonstração do OMDb,
`thewdb`, que já era usada na versão original.)

## Como usar

Abra `index.html` direto no navegador ou sirva esta pasta com qualquer
servidor estático, por exemplo:

```sh
python3 -m http.server 8000
```

Depois, acesse `http://localhost:8000`.

Para regenerar a camada a partir das fontes do APK (neste
repositório, `apk/` ao lado de `web/`):

```sh
node web/scripts/build-web-layer.js
```

## Estrutura

```
web/
  index.html                      # entrada: __LUMIERE_WEB__ + camadas + app
  assets/
    lumiere-app-v20.js            # app da build #54 (byte a byte)
    lumiere-app-v20.css           # estilos da build #54
    lumiere-local-v20.js          # camada local (gerada; sons embutidos)
    lumiere-local-web-v20.js      # só-da-Web: P3216 + notinha + diag/retry
    lumiere-icon-cut-*.png        # ícone do app (tela de boas-vindas)
    lumiere-icon-*.jpg            # ícone / favicon
  scripts/
    build-web-layer.js            # gera lumiere-local-v20.js das fontes do APK
  README.md                       # este arquivo
  .gitignore
```

Os arquivos da v18 (`lumiere-app-v18.*`, `lumiere-local-v18.js`,
`index-nh4wyfw5.js`, `index-xj5yvjpt.css`, `local-backend.js`) não são
mais carregados pelo `index.html` — nomes novos a cada versão, para o
cache do navegador nunca servir a camada velha.
