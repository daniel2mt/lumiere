# Lumière Web — v24 (navegador, sem servidor)

Versão de navegador do catálogo pessoal Lumière, para iPhone e qualquer
navegador, sem instalar nada: é só abrir o `index.html` (ou servir esta
pasta) e usar. A v24 é o **porte do dev69** (aprovado por Daniel,
versão do app **1.0.3**, sobre a v23 = Coleções dev67+dev68 / 1.0.2)
para a
Web, sempre **serverless**: nenhum servidor, nenhum proxy — só arquivos
estáticos e chamadas diretas do navegador às fontes públicas.

> **Lumière** é "luz" em francês — e o sobrenome dos irmãos Lumière,
> inventores do cinema.

Frase de abertura: *"Sua coleção começa aqui, organizada do seu jeito."*

## Como ela é montada

- `assets/lumiere-app-v24.js` / `lumiere-app-v24.css` — o bundle
  dev69 testado, igual salvo as **3 ocorrências do rótulo de versão
  1.0.2 → 1.0.3** no JS (mesmo tamanho); CSS cópia do dev69 (o da
  v23 mais a regra `hover:underline` do botão "Analisar banco de
  dados").
- `assets/lumiere-local-v24.js` — a camada local: responde no
  navegador às mesmas chamadas que antes iam para o servidor
  (catálogo, coleções, ajustes, buscas, banco de dados). Gerada por
  `scripts/build-web-layer.js` a partir das fontes oficiais do pacote
  dev69 (`scripts/lumiere-local-v19.js` + `apk-layer-extra.js`), com
  os cortes só-APK documentados no gerador. Os 6 sons V6 vão
  **embutidos em data URI** dentro dela.
- `assets/db/lumiere-db-v1-*.json` — os pacotes do banco de dados
  (104.070 títulos + 20.077 biografias), **os mesmos bytes do APK**
  (hashes em `lumiere-db-v1-manifest.json`). São arquivos estáticos
  deste site, baixados só depois da ativação; as bios (cerca de
  10 MB) viajam em 3 partes (`...bios.json.part1..3`, fatias exatas)
  remontadas no navegador, porque o push tem limite de tamanho.
- `assets/lumiere-local-web-v24.js` — só-da-Web: classificação BR pelo
  Wikidata (P3216, só Web) como terceiro canal, notinha do TMDB,
  diagnóstico com repetição, voltar pelo histórico do navegador
  (popstate) e a remoção da seção "Atualizações". Só roda com
  `window.__LUMIERE_WEB__ = true` (posto pelo `index.html` antes das
  camadas) e nunca no APK.

Quem já usava a Web **não perde nada**: o catálogo continua na mesma
chave de sempre (`lumiere-web-db-v1` no localStorage).

## O que tem nesta versão (dev69, Coleções dev67+dev68 e tudo que roda no navegador)

- **dev69**: **"Exibição" único em Coleções** — a guarda da camada
  remove qualquer menu/botão Exibição duplicado da camada quando o
  controle da fonte está presente (nunca dois); e **diagnóstico do
  banco atrás do botão "Analisar banco de dados"** — pacotes e
  diagnóstico ficam escondidos no cartão até clicar, em vez de
  mostrar "0 de 4" sem nada estar errado.

- Abas Filmes, Séries, Animes e categorias opcionais (novelas e
  doramas, curtas, animação, documentários, reality, stand-up,
  infantil), onboarding **com etapa própria do banco de dados**
  (dev61; na Web ela diz o peso certo: ★ cerca de 20 MB baixados
  para este navegador), temas e modos claro/escuro/sistema.
- **Ativação do banco que não se perde** (dev61): a escolha fica numa
  chave pequena própria, conferida ao gravar; se não couber, o erro
  aparece no balão/cartão em vez de silêncio. **Manual livre** (dev63):
  título manual é edição livre — nunca recebe capa, sinopse, fundo ou
  classificação chutados, nem do banco nem do P3216. **Completamento
  online** (dev63): o que nasceu do banco offline se completa sozinho
  quando a rede volta. **Buscar offline** (dev64): com o banco
  ativado, o botão Buscar funciona offline sobre o banco. **Voltar do
  navegador** (dev64): o voltar fecha o detalhe/diálogo aberto
  (histórico/popstate). **Diagnóstico** (dev62/dev65): o cartão do
  banco mostra build da camada, rede detectada, pacotes e última
  busca.
- **Banco de dados opcional** (o mesmo do APK): balão no início e
  cartão em Ajustes → Banco de dados (★ cerca de 20 MB baixados para
  este navegador; sem ativar, nenhum pacote é buscado e a busca
  inteligente continua exatamente como antes, encontrando também o
  que não está no banco). Ativado, a busca ganha a fase rápida
  catálogo+banco e as bios offline; offline com a página aberta, a
  busca normal roda sobre o banco em todas as abas, com o cadastro
  manual para o que não estiver nele.
- Busca em português por similaridade e busca estática/quiet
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
- **Coleções dev67+dev68**: exibição em lista, pasta ou carrossel,
  com tamanho ajustável e escolha guardada (`collView`), além de
  tipos, ✓/✕ de aprovação, sagas e filmografias.
  toque longo no pôster, remover instantâneo, roleta, favoritos,
  estatísticas por abas, notificações com posição/duração/clique
  configuráveis, sons V6 + intro + musiquinha ao resetar, cartão de
  Sons/Feedback tátil/Duração em Ajustes, microfone do navegador
  (busca por voz e ditado) e tutorial de "Adicionar à tela inicial"
  (Android/iOS). A seção "Atualizações" / botão "Buscar atualização"
  **não existe na Web** — só no app/APK; quem quer o APK usa o botão
  de instalar.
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
- **Sem os plugins nativos do APK** (rede, microfone, haptics,
  callback de voltar do Android — dev62/dev66): na Web quem detecta
  rede é o navegador (`navigator.onLine` + eventos online/offline),
  com a defesa do candidato do banco contra falha de rede; e o
  voltar é o do histórico do navegador. Nada disso é fingido.
- **Sem sincronização** entre aparelhos: os dados vivem só neste
  navegador (localStorage).
- **Sem abertura offline da página fechada**: sem service worker
  (ideia para depois), a página precisa de internet para abrir; com
  ela aberta, a busca offline sobre o banco funciona (pacotes na
  memória/cache do navegador). O banco baixado pode ser limpo pelo
  navegador junto com o cache — ativar de novo baixa outra vez.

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

Para regenerar a camada a partir das fontes oficiais (neste
repositório, `apk/` ao lado de `web/`; na árvore de desenvolvimento,
`lumiere-dev-mode/`):

```sh
node web/scripts/build-web-layer.js
```

## Estrutura

```
web/
  index.html                      # entrada: __LUMIERE_WEB__ + camadas + app
  assets/
    lumiere-app-v24.js            # app dev69 (rótulo 1.0.3)
    lumiere-app-v24.css           # estilos dev69
    lumiere-local-v24.js          # camada local (gerada; sons embutidos)
    lumiere-local-web-v24.js      # só-da-Web: P3216 + notinha + diag/retry
                                  #   + popstate + sem "Atualizações"
    db/lumiere-db-v1-*.json       # pacotes do banco (mesmos bytes do APK)
    db/lumiere-db-v1-bios.json.part1..3  # bios em 3 partes (remontadas)
    lumiere-icon-cut-*.png        # ícone do app (tela de boas-vindas)
    lumiere-icon-*.jpg            # ícone / favicon
  scripts/
    build-web-layer.js            # gera lumiere-local-v24.js das fontes dev69
  README.md                       # este arquivo
  .gitignore
```

Os arquivos das versões anteriores (v23, v22, v21, v20, v18, `index-nh4wyfw5.js`,
`index-xj5yvjpt.css`, `local-backend.js`) não são mais carregados pelo
`index.html` — nomes novos a cada versão, para o cache do navegador
nunca servir a camada velha. Os pacotes do banco mantêm o nome
`lumiere-db-v1-*` (versão do banco, a mesma do APK).
