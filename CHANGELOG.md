# Lumière — Patch Notes

Notas de cada versão da Lumière, no próprio GitHub, para ficar organizado.
Regra combinada com o Daniel (2026-12-09): **a partir do momento em que
os bancos de dados locais forem colocados** (índice de 100 mil títulos e
bios), **toda atualização** da Lumière — original, Web ou APK — ganha uma
entrada aqui, mostrando **a versão, o que mudou, o que foi alterado e
qual bug foi corrigido**. Antes disso, a versão fica em 1.0 e as
correções entram nas entradas abaixo sem contar versão nova.

Formato de cada entrada:

```markdown
## [versão] — data
### Novidades
- ...
### Alterações
- ...
### Bugs corrigidos
- ...
```

As releases do APK no GitHub usam este arquivo como corpo da release
(`body_path: CHANGELOG.md` no workflow `build-apk.yml`).

---

## Lumière original 1.0.3 — 2026-12-11

Ajuste fino aprovado nos testes (dev69) e aplicado ao Lumière
original — a versão em que o servidor lê os pacotes do banco e
nada baixa no aparelho.

### Novidades

- O diagnóstico do banco de dados agora fica escondido atrás de
  um botão discreto, "Analisar banco de dados", no fim do cartão
  "Banco de dados" em Ajustes. Ele só abre se você clicar; antes
  ficava sempre aberto, ocupando espaço no cartão.

### Alterações

- Nas Coleções, a exibição (Lista, Pasta ou Carrossel, e o
  tamanho P, M ou G) continua num botão único, "Exibição", sem
  controle duplicado — conferido nesta versão, do mesmo jeito
  que foi aprovado no teste.
- O diagnóstico, quando aberto, diz a verdade do original: a
  versão, se o banco está ativado, que o banco fica no servidor
  e nada baixa neste aparelho, a rede detectada e o que a busca
  offline consegue fazer aqui. Nada de prometer pacote baixado
  no aparelho, porque no original não baixa.
- Versão 1.0.3 onde ela aparece: no "Sobre", em Ajustes →
  Atualizações, nas informações do backup e no diagnóstico. O
  "Banco 1.0" continua sendo a versão do banco de dados, que não
  mudou (104.070 títulos e 20.077 bios, lidos pelo servidor).

### Bugs corrigidos

- Nenhum bug novo nesta versão: é só o ajuste de organização
  acima, sem mexer no resto.

## Lumière APK 1.0.3 — 2026-12-11

Correção pequena, aprovada nos testes (dev69) e aplicada ao APK
oficial.

### Novidades

- No cartão "Banco de dados" em Ajustes, os detalhes técnicos
  (pacotes carregados e diagnóstico) agora ficam escondidos atrás
  de um botão discreto, "Analisar banco de dados". Só aparecem se
  você tocar nele.

### Alterações

- Versão 1.0.3 no app, na tag da release, no `version.json` e no
  versionCode, todos subindo juntos — é assim que o botão "Buscar
  atualização" em Ajustes detecta a 1.0.3 para quem está na 1.0.2
  e oferece baixar o APK novo.
- O banco de dados continua o mesmo: 104.070 títulos e 20.077
  bios, sem baixar nada de novo.

### Bugs corrigidos

- Em Coleções, o controle "Exibição" aparecia duplicado: dois
  controles iguais, um em cima do outro. Agora é um só, com
  Lista, Pasta e Carrossel nos tamanhos P, M e G.
- O cartão "Banco de dados" mostrava "0 de 4 pacotes" logo ao
  abrir o app, parecendo erro — não era: os pacotes só carregam
  ao ativar ou buscar. Agora esse detalhe fica escondido atrás
  do "Analisar banco de dados" e não assusta mais.

## Lumière original 1.0.2 — 2026-12-11

Correção das Coleções, aprovada nos testes (dev68) e aplicada ao
Lumière original — a versão em que o servidor lê os pacotes do
banco e nada baixa no aparelho.

### Novidades

- Editar uma coleção agora é tudo pelo lápis: ao tocar nele, dá
  para renomear e aparece um "+" ao lado para adicionar títulos,
  com sugestões da sua própria coleção e uma barra de busca para
  procurar pelo nome. O painel separado de "Montar a coleção"
  saiu, porque fazia a mesma coisa duas vezes.
- Na exibição Pasta, a capa da coleção mostra até quatro pôsteres
  em 2x2, com o nome da coleção legível por cima.
- Na exibição Carrossel, o cartão ganhou um degradê que deixa o
  nome legível sobre a imagem, e tocar no cartão abre a coleção.
- Ao renomear uma coleção na Pasta ou no Carrossel, dá para
  excluir a coleção ali mesmo, sem precisar voltar para a Lista.

### Alterações

- Versão 1.0.2 onde ela aparece: no "Sobre", em Ajustes →
  Atualizações e nas informações do backup. O "Banco 1.0" continua
  sendo a versão do banco de dados, que não mudou.
- A exibição Lista ficou como estava — ela já funcionava bem e
  não foi mexida nesta correção.

### Bugs corrigidos

- Na Pasta, só aparecia um pedaço dos pôsteres, com as letras do
  nome em contorno por baixo, tudo bagunçado. Agora a capa 2x2 e
  o nome aparecem limpos.
- No Carrossel, o cartão aparecia grande demais e tocar nele não
  fazia nada. Agora o tamanho é o certo e o toque abre a coleção.
- O OK e o X das coleções sugeridas às vezes não aceitavam o
  toque, ou aceitavam mas o aviso de sucesso demorava a sumir.
  Agora respondem na hora, sem travar.

## Lumière APK 1.0.2 — 2026-12-11

A mesma correção das Coleções (dev68) no APK oficial, 1:1 com o
Lumière original 1.0.2.

### Novidades

- Editar uma coleção é tudo pelo lápis: renomear e, pelo "+" ao
  lado, adicionar títulos com sugestões da sua coleção e busca
  pelo nome. O painel separado de "Montar a coleção" saiu.
- Pasta com capa em 2x2 e nome legível; Carrossel com degradê e
  toque que abre a coleção; excluir a coleção ao renomear, na
  Pasta e no Carrossel.

### Alterações

- Versão 1.0.2 no app, na tag da release, no `version.json` e no
  versionCode, todos subindo juntos — é assim que o botão "Buscar
  atualização" em Ajustes detecta a 1.0.2 para quem está na 1.0.1
  e oferece baixar o APK novo.
- A exibição Lista ficou como estava.

### Bugs corrigidos

- Pasta bagunçada (pedaço de pôster e letras em contorno) e
  Carrossel grande demais e sem responder ao toque: corrigidos.
- OK e X das coleções sugeridas sem travar e sem aviso demorado.

## Lumière Web 1.0.2 — 2026-12-11 (v23, serverless)

A mesma correção das Coleções (dev68) na Lumière Web, na versão
v23 da página. Continua serverless: sem servidor, do mesmo jeito
de antes — só a correção das Coleções entrou.

### Novidades

- Editar uma coleção é tudo pelo lápis: renomear e, pelo "+" ao
  lado, adicionar títulos com sugestões da sua coleção e busca
  pelo nome. O painel separado de "Montar a coleção" saiu.
- Pasta com capa em 2x2 e nome legível; Carrossel com degradê e
  toque que abre a coleção; excluir a coleção ao renomear, na
  Pasta e no Carrossel.

### Alterações

- Versão 1.0.2 na página (v23), mantendo tudo o que a Web já
  tinha, sem servidor e sem nada novo além das Coleções.
- A exibição Lista ficou como estava.

### Bugs corrigidos

- Pasta bagunçada (pedaço de pôster e letras em contorno) e
  Carrossel grande demais e sem responder ao toque: corrigidos.
- OK e X das coleções sugeridas sem travar e sem aviso demorado.

## Lumière original 1.0.1 — 2026-12-11

Primeira correção depois da chegada do banco de dados, com o que foi
aprovado nos testes (dev61 a dev66) aplicado ao Lumière original —
a versão em que o servidor lê os pacotes do banco e nada baixa no
aparelho.

### Novidades

- A pergunta do banco de dados virou uma etapa própria da primeira
  abertura, logo depois de "Começar": uma página limpa, no idioma
  escolhido, explicando que aqui o banco é lido no servidor e nada
  baixa no aparelho. Ativar, não ativar ou decidir depois — toda
  resposta segue para as categorias, e a escolha fica guardada.
  Para quem já usa, o balãozinho na tela principal continua, e o
  cartão "Banco de dados" em Ajustes ativa ou desativa quando
  quiser. Se a escolha não conseguir salvar, o app avisa na hora
  em vez de fingir que guardou.
- Diagnóstico do banco em Ajustes, honesto para esta versão:
  mostra a versão do app, se o banco está ativado, que ele fica no
  servidor (nada baixa neste aparelho), a rede detectada e o que a
  busca offline consegue fazer aqui.
- Cadastro manual livre de verdade: qualquer nome e qualquer ano,
  do seu jeito, sempre entra — mesmo se já existir um título com o
  mesmo nome. Nada é preenchido sozinho depois: sem classificação
  chutada, sem capa ou fundo automáticos, sem sinopse trocada. A
  marca de manual agora fica guardada no servidor, então ela não
  se perde ao fechar e abrir o app, e vai junto no backup.

### Alterações

- Versão 1.0.1 onde ela aparece: no "Sobre", em Ajustes →
  Atualizações e nas informações do backup. O "Banco 1.0" continua
  sendo a versão do banco de dados, que não mudou.
- Offline sem promessa falsa: sem internet de verdade, o servidor
  não é alcançável, então a busca do banco volta quando a conexão
  voltar e o cadastro manual continua aberto na tela — se não
  conseguir salvar, o app avisa e mantém o que você escreveu para
  tentar de novo. No offline forçado com o banco ativado, a aba
  Buscar continua aberta e busca no servidor.
- O botão voltar do sistema (dev65/dev66) é do APK; aqui no
  original ele continua sendo o voltar do próprio navegador, sem
  fingir um comportamento que esta versão não tem.

### Bugs corrigidos

- Título cadastrado no manual podia perder a marca de manual ao
  recarregar e entrar no completamento automático (classificação,
  países, títulos de anime e sinopse). Agora o completamento pula
  o manual sempre, e o manual nunca é apagado como duplicata nem
  fundido com outro título.
- Adicionar pela busca um título com o mesmo nome de um manual
  devolvia o manual em vez de criar o título do catálogo. Agora os
  dois convivem, cada um do seu jeito.
- Salvar no manual sem conexão falhava em silêncio. Agora o erro
  aparece e o texto digitado fica na tela.

## Lumière original 1.0 — 2026-12-11 (banco de dados no servidor)

O banco de dados chegou também ao Lumière original (a versão do
Muse / código normal do repositório), do jeito escolhido pelo
Daniel: **o servidor lê os pacotes** — nada baixa no aparelho.
A versão continua **1.0** nesta entrada.

### Novidades

- Banco de dados opcional: 104.070 títulos (48.904 filmes,
  47.912 séries, 6.508 animes, 552 novelas e 194 dramas/doramas)
  e 20.077 biografias — os mesmos pacotes aprovados no APK e na
  Web, lidos pelo servidor e conferidos por tamanho, contagem e
  hash antes de entrar na busca. Na abertura (a partir da segunda
  tela do onboarding, ou na tela principal para quem já usa), um
  balãozinho pergunta se quer ativar; em Ajustes, o cartão
  "Banco de dados" permite ativar ou desativar quando quiser.
  Sem ativar, nada muda.
- Busca com o banco como mais uma fonte, nas duas fases: a
  rápida responde do catálogo + banco junto da fonte mais veloz;
  a completa roda a busca inteligente inteira do mesmo jeito,
  inclusive encontrando o que não está no banco, em português ou
  inglês, com tolerância a erro de digitação. Acerto limpo pelo
  nome em português consulta as fontes que só indexam inglês
  pelo nome original; anime conhecido só pelo Kitsu entra por
  essas fontes. Novela/dorama do banco nasce na aba dele.
- Biografias do banco preenchem texto e ocupação da mini-bio
  quando as fontes ao vivo não têm; foto e destaques continuam
  ao vivo.

### Alterações

- Nova preferência `databaseEnabled` (migração 0023): nunca
  perguntado / ativado / recusado. Redefinir o app volta a
  perguntar no onboarding.
- Cache da busca renovado (`search3`, com o estado do banco na
  chave); acerto só do banco não congela a busca online.
- Offline no original: sem internet de verdade o cliente não
  alcança o servidor, então a busca do banco não promete o que
  não pode — o manual continua. No modo offline forçado com o
  banco ativado, a aba Buscar fica aberta e busca no servidor.

## Lumière APK 1.0 — 2026-12-11 (banco de dados local)

Entrada do banco de dados local no APK oficial, aprovada pelo Daniel
nos dois Dev Modes (dev59 + dev60). A versão continua **1.0** nesta
entrada; a contagem de versões começa nas próximas atualizações
(correção pequena: 1.0.1, 1.0.2…; mudança maior: 1.1, 1.2…), sempre
com tag, `version.json`, versionCode e o número interno do app
subindo juntos — é assim que o botão "Buscar atualização" detecta a
versão nova.

### Novidades

- Banco de dados local opcional, guardado no aparelho: 104.070
  títulos (48.904 filmes, 47.912 séries, 6.508 animes, 552 novelas
  e 194 dramas/doramas) e 20.077 biografias. Na primeira abertura, um
  balãozinho pergunta se quer ativar (estrela dourada, cerca de
  38 MB); em Ajustes, o cartão "Banco de dados" permite ativar ou
  desativar quando quiser. Sem ativar, nada muda: o app fica mais
  leve e a busca inteligente continua exatamente como antes.
- Busca bem mais rápida com o banco ativado: a fase rápida responde
  do catálogo + banco, sem a rajada de rede; a fase completa roda a
  busca inteligente inteira do mesmo jeito, com o banco somando como
  mais uma fonte — inclusive encontrando o que não está no banco.
  Acerto limpo pelo nome em português também consulta as fontes que
  só indexam inglês pelo nome original.
- Busca offline de verdade (com o banco ativado): sem internet, a
  aba Buscar reabre e busca no banco do aparelho, com prévia e
  adicionar funcionando em todas as abas, sem rede. O que não está
  no banco continua podendo ser adicionado no manual. Sem o banco
  ativado, o comportamento offline é o de antes.
- Biografias do banco: ao tocar numa pessoa, a bio guardada no
  aparelho preenche o texto quando a Wikipédia não tem artigo ou
  falha (foto e destaques continuam ao vivo). A bio também funciona
  offline.

### Alterações

- Cache da busca renovado (`search7`, com o estado do banco na
  chave): ligar ou desligar o banco não serve resultado da outra
  configuração, e acerto só do banco não congela a busca online.
- As fases rápida e completa da busca não compartilham mais a mesma
  promessa (a rápida virou rápida de verdade); o dedupe continua
  valendo para chamadas idênticas da mesma fase.
- O banco-fonte completo (lotes 1–108, incluindo a expansão top-30
  do lote 108) fica versionado em `data/` neste repositório; os
  pacotes que o app lê ficam em `apk/assets/db/`, com manifesto de
  contagens e hashes conferido no build.

### Bugs corrigidos

- Sem internet e com o banco ativado, a busca não fica mais
  indisponível: ela responde do aparelho em vez de esperar a rede.
- A classificação brasileira ao adicionar espera a internet voltar
  quando o aparelho está offline, sem tentativa de rede à toa.
- Identidades locais do banco (offline) não vazam para a busca
  online nem disparam verificação de tipo sem rede.

---

## Lumière APK 1.0 — 2026-12-09

Primeira versão do APK (Capacitor), publicada como GitHub Release com o
arquivo `.apk` anexado. Não é Play Store.

### Correções do teste do Daniel no run 44 (2026-12-09, 3ª rodada)

- Adicionar na busca não abre mais a ficha: a telinha do item
  adicionado abre depois do clique (a adição é assíncrona), e a
  correção anterior desarmava a supressão antes de a telinha existir —
  por isso ela ficava aberta. Agora a supressão só desarma depois de
  já ter visto a telinha e ela ter sumido de verdade. Clicar no nome
  ou na capa continua abrindo a ficha normalmente.
- Toque longo no pôster (novo): segurar o dedo num filme, série ou
  anime do menu abre um balãozinho com apagar da lista, marcar como
  assistido, marcar para assistir em breve, favoritar, adicionar a uma
  coleção, ver detalhes e compartilhar. O toque longo não abre a ficha
  junto.
- Aba Coleções: a trava de 350 ms na troca de exibição foi removida —
  era ela que às vezes descartava o clique e deixava a troca presa, com
  uma capa em zoom gigante ocupando a tela. O carrossel agora só
  aplica o tamanho grande nos cartões das coleções (antes aplicava em
  qualquer filho da lista), as capas têm altura máxima, e se alguma
  capa mesmo assim ficar maior que a tela o app volta sozinho para
  Lista em vez de travar.
- Tamanho P/M/G nas Coleções: os botões Pôster/Grade/Lista não
  aplicavam nada (a classe aplicada não batia com a do CSS). Agora são
  P/M/G e mudam de verdade o tamanho: P deixa as capas menores (4 por
  linha), M é o padrão (3 por linha) e G deixa maiores (2 por linha),
  na Pasta, no Carrossel e dentro da coleção aberta.
- Notificação duplicada na filmografia: quando o balão da coleção
  abre, o aviso de cima some junto — fica só uma notificação.
- ✓, ✕ e ✎ das coleções: estavam dentro do próprio botão da coleção
  (botão dentro de botão não clica no Android) e o ✓ era pequeno e
  mal colocado. Saíram para o cabeçalho do cartão, fora do botão,
  com 44 px de área de toque, o ✓ em círculo dourado no padrão
  Lumière, e o cartão da coleção continua clicável.
- Tag da busca mostra o tipo de verdade: na aba Filmes, One Piece
  aparecia com a tag de filme. Agora a sugestão é verificada na fonte
  e a tag mostra Filme, Série ou Anime conforme a obra é.
- Sugestões em ordem de popularidade: "filmografia Tarantino" mostrava
  vários Tarantinos sem o mais famoso. Os candidatos agora são
  ordenados pelo número de links no Wikidata, e o mais famoso vem
  primeiro.
- Filmografia que adiciona de verdade: clicar em "Adicionar
  filmografia" só carregava e não adicionava nada. Causa: as obras do
  TVMaze vêm como "série" mesmo quando são filmes (Pulp Fiction é um
  "show" lá), e em modo massa o tipo diferente vira dúvida e a adição
  é rejeitada. Agora o tipo é verificado antes e a adição já pede o
  tipo certo. Se o primeiro nome achado não tem obras, os outros
  candidatos com o mesmo sobrenome são tentados em ordem de fama.
- Sombreado da descrição: continua legível, agora com bordas
  arredondadas, um pouco maior (com espaço para as letras) e halo mais
  forte, no conceito Lumière.
- Remover do catálogo na ficha: ao abrir um filme, série ou anime
  agora há um botão "Remover do catálogo" (com confirmação em dois
  toques) logo abaixo de "Adicionar a uma coleção".
- Notificação dura 1 segundo (antes 2 s), com uma listrinha dourada
  na cor do tema diminuindo de fora para dentro, como um contador — a
  listrinha some junto com a notificação. Entrada e saída mais fluidas
  e bonitas, ainda rápidas.
- Transições mais encorpadas: a introdução (boas-vindas) estava muito
  rápida e parecia barata — agora entra com mais presença (0,65 s,
  com os elementos em cascata), sem ficar lenta. O mesmo vale para
  abrir a ficha de um filme, série ou pôster.
- Botão "Não detectados": não aparecia mesmo quando a importação não
  achava algo, porque ele só nascia das linhas "Não encontrado" da
  tela. Agora, com a detecção parada, as linhas da caixa que não
  viraram título detectado também contam como não detectadas — o botão
  aparece sempre que houver pendência. A importação continua sem
  travar.

### Correções do teste do Daniel no run 45 (2026-12-09, 4ª rodada)

- Transição do pôster para o detalhe: ao clicar num pôster, a
  transição ficava lenta, meio travando, como se ficasse a sombra
  dos outros pôsteres de fundo e só depois transitasse para a tela
  atual. Causa: o fundo do detalhe animava de transparente até a cor
  do tema (0,38 s), e durante esse tempo a grade aparecia atrás, com
  a sombra de cada pôster. Agora só o pôster viaja: ele cresce do
  lugar dele na grade até o lugar dele no detalhe (320 ms na ida,
  260 ms na volta), o fundo do detalhe já nasce opaco (a grade nunca
  aparece atrás) e o conteúdo do detalhe entra em cascata a partir
  de 170 ms. Sem blur nem sombra animados. Com movimento reduzido,
  vira um crossfade de 150 ms.
- Transição sem flicar: ao finalizar a ida e ao apertar para voltar,
  dava uma flicada. Causas: a limpeza tirava o .lx-hero do detalhe
  420 ms depois de abrir e o detalhe voltava a animar o fade base de
  0,18 s do zero; na volta, o clone só nascia quando o escaneador
  percebia o detalhe sumido — e nesse intervalo a grade já estava lá
  com o pôster parado; e o clone aterrava 1 px fora do lugar quando
  o pôster do detalhe assentava. Agora as classes do herói ficam no
  detalhe, a volta é encenada no toque do Voltar (o clone nasce por
  cima do pôster do detalhe, invisível, e os dois pôsteres somem na
  hora — vale para o Voltar da ficha e para a setinha do Android) e
  a aterragem, na ida e na volta, encaixa o clone no retângulo medido
  na hora antes do crossfade. 320 ms na ida, 260 ms na volta, fundo
  opaco — sem mudar.
- Sem distorção no formato grade: no quadrado, o pôster esticava
  durante o voo e só "rendia normal" na aterragem, porque o voo
  escalava X e Y separados. Agora a escala é única (cover), sem
  distorcer, com o centro do clone caindo no centro do destino — e o
  corte do ponto focal no quadrado assenta deslizando em vez de
  pular. No formato pôster (2:3) nada muda.
- Busca sem travar: ao digitar, o app congelava e crachava, tendo
  que fechar e abrir. Causas: nove observadores varrendo o DOM
  inteiro a cada tecla, a troca da tag reescrevendo o botão do React
  (o que apagava os filhos da linha e fazia o React crachar ao
  redesenhar) e a busca esperando todas as verificações de tipo na
  rede antes de mostrar as sugestões. Agora as varreduras passam por
  um agendador que junta os chamados (o herói do pôster continua
  imediato, porque precisa ver o detalhe no mesmo quadro), a tag
  troca só o nó de texto do tipo, as sugestões voltam na hora com a
  verificação em segundo plano e o tipo verificado fica em cache —
  cada tecla não verifica as mesmas obras de novo.
- Adicionar na busca: confirmado — adicionar não abre mais a ficha
  e a tela de pesquisa fica lá. Tag da busca: mostra o tipo de
  verdade da obra (Filme, Série ou Anime), não o da aba — One Piece
  na aba Filmes mostra Série. A correção antiga pegava o título pelo
  texto da linha (o nome da obra pode conter "Anime") e reescrevia o
  botão; agora o título vem do aria-label e só o nó do tipo muda.
- Toque longo no pôster: só funcionava no vazio do cartão, não no
  pôster nem no texto — o WebView, ao segurar numa imagem ou num
  texto, dispara o menu nativo e cancela o toque. Agora o menu
  nativo e a seleção não aparecem no cartão, e se o toque for
  cancelado depois de segurar o suficiente, o balão abre mesmo
  assim. O balão ficou maior, no desenho do Lumière: título 18 px,
  linhas 16 px e ícones 19 px.
- Coleções: o P/M/G agora muda o tamanho também na Lista — a grade
  de dentro da coleção aberta segue o P/M/G pela classe da seção e
  a linha da coleção fica mais compacta no P e maior no G. Ao voltar
  de Carrossel ou Pasta para Lista, não aparece mais a foto do
  primeiro pôster gigantesca tampando a tela: a limpeza do fundo do
  Carrossel e da pastinha morava dentro do "se pasta ou carrossel"
  e nunca rodava na Lista — agora cada exibição tira o que não é
  dela, com uma rede de segurança no CSS e na trava anti-zoom.
- ✓, ✕ e ✎ das coleções: estavam sem clicar de novo — os três
  botões fechavam sobre as variáveis do laço e todos agiam sobre a
  última coleção da lista. Agora cada cartão guarda as suas, e se o
  cabeçalho estiver dentro de algum botão, o controle vai para o
  cartão, fora de botão. Ficaram um pouco menores (38 px, com o ✓
  dourado iluminado do mesmo jeito).
- Estatística: a barrinha de baixo ("No total: ...") e a
  Retrospectiva falavam de anime mesmo com a aba de animes
  desabilitada. Agora só aparecem os nomes das abas habilitadas —
  com a aba de animes desligada, nem a linha "No total:" nem a grade
  da Retrospectiva falam de anime; episódios só aparecem com aba
  episódica (Séries ou Anime). Sem interesses guardados, vale tudo.
- Notificação de 1 segundo: confirmado — dura 1 s, com a listrinha
  dourada diminuindo de fora para dentro, entrada de 0,35 s e saída
  de 0,35 s. Se o app reutilizar o banner para outro aviso (ou
  repetir o mesmo texto), o temporizador e a barrinha recomeçam — o
  segundo aviso não herda o fim do primeiro. A busca do banner
  também ficou barata (pelo botão de dispensar, sem varrer as divs).
- Botão "Não detectados": confirmado — aparece sempre que houver
  pendência na importação. A barra de progresso ficava no DOM em
  100% depois de a detecção terminar e o teste antigo a lia como
  "ocupado" para sempre; agora barra em 100% é detecção terminada
  e as linhas da caixa passam a contar como não detectadas.

### Correções do teste do Daniel na build #47 (2026-12-09, 5ª rodada)

- Busca sem travar, de verdade: a 4ª rodada dizia ter resolvido, mas
  o app continuava congelando nas primeiras letras e ao clicar em
  importar/pesquisar. A correção anterior estava no código, mas não
  era a causa: a causa real era uma recursão infinita no searchTitles
  — os dois envoltórios da camada fechavam sobre a MESMA variável
  (var lxOrigSearchTitles) e o primeiro passava a chamar a si mesmo
  sem parar, sem nunca devolver as sugestões, até a memória acabar.
  Agora cada envoltório guarda a sua própria cópia. Além disso: a
  busca rápida e a refinada (que o app dispara juntas por tecla)
  agora compartilham uma só busca em vez de dobrar a rede, e a
  escrita do cache não grava mais o banco inteiro no aparelho a cada
  tecla — junta as mudanças e grava de uma vez, 400 ms depois da
  última. Os testes novos chamam a busca de verdade (antes nenhum
  teste chamava) e cobrem digitação letra a letra e a pesquisa da
  importação.
- ✓ e ✎ das coleções: só o ✕ funcionava — não é que os botões não
  recebiam o toque: o ✓ só salvava, sem acender nada, e o ✎ criava
  a coleção mas o cartão automático ficava na tela, então os dois
  pareciam mortos. Agora o ✓ acende o anel dourado na hora e mostra
  "Coleção mantida.", e o ✎ cria a coleção de verdade, tira o cartão
  da lista e avisa "Coleção criada em Minhas coleções — toque nela
  para editar o nome." O tamanho não mudou (38 px) e o ✕ continua
  igual.
- Notificação: agora dura 1,5 s (antes 1 s) e sempre aparece em
  cima. A piscada (aparece, some e aparece de novo) vinha da
  varredura, que tratava o aviso já escondido como se fosse novo e
  o trazia de volta — agora o aviso escondido fica escondido até
  chegar um aviso de verdade.
- Primeira abertura do detalhe: na primeira vez dava uma mini
  travadinha; na segunda e na terceira, não. O app agora
  pré-aquece discretamente, 2,5 s depois de abrir (sem atrasar a
  abertura): decodifica os pôsteres visíveis e monta as camadas da
  transição fora da tela, para quando o Daniel abrir a primeira
  ficha já estar tudo pronto. A transição não mudou — continua a
  mesma, fantástica. Limite honesto: o JavaScript não consegue
  pré-compilar os shaders do aparelho, então o pré-aquecimento
  cobre a decodificação das imagens e as camadas; se a travadinha
  persistir na primeira abertura, a causa é mesmo a compilação de
  shader na primeira vez.

### Correções do teste do Daniel na build #48 (2026-12-10, 6ª rodada)

- Importar — popularidade: na pesquisa de "Tarantino" aparecia outro
  Tarantino antes do próprio Quentin. O corte era antes do ranking: o
  TVMaze devolve os nomes em ordem alfabética e o Quentin é o 5º, então
  o limite de 4 o deixava de fora e ele nunca podia ficar em primeiro.
  Agora os 10 primeiros vão para o ranking por fama (sitelinks do
  Wikidata) e só depois ficam os 4 primeiros — o Quentin vem primeiro.
- Importar — filmografia: clicar numa pessoa dizia que adicionou, sumia
  e nenhum filme novo aparecia. Dois problemas: os filmes mais famosos
  eram descartados porque o Wikidata devolve o código deles (Q72962,
  Q104123...) em vez do título, e a filmografia era adicionada às
  cegas. Agora os títulos são resolvidos pelo IMDb id (Cães de Aluguel,
  Pulp Fiction, Bastardos Inglórios, Kill Bill: Vol. 1 voltam a aparecer)
  e, ao clicar numa pessoa, abre uma telinha com a lista das obras para
  escolher quais quer, com "Selecionar todas" e "Adicionar
  selecionados". Se a pessoa não tiver obras, o aviso diz "Não há
  filmografia de ..." e o balão fica onde está, para ficar claro que a
  detecção foi feita de verdade.
- Coleções — renomear: ao clicar para editar, as letras ficavam
  distorcidas, saindo da caixa. A causa era a varredura da camada: o
  input é controlado e o app redesenha o cartão a cada tecla, zerando
  as classes; a varredura as recolocava em até 1 s e as regras de
  tamanho de Lista P/G ligavam e desligavam enquanto o Daniel digitava.
  Enquanto houver um formulário de renomear aberto, a camada não toca
  em nada na seção.
- Coleções — manter: a coleção mantida não ia direto para Minhas
  coleções — precisava de reload ou de fechar e abrir o app. A causa
  era o estado do app: ele é uma consulta do React Query que só
  atualiza depois de 30 s, e os sinais de foco não a refaziam. Agora a
  camada invalida essa consulta direto (achando o QueryClient pela
  árvore do React, sem tocar no código do app), e a coleção guardada
  aparece em Minhas coleções na hora de clicar em manter.
- Primeira abertura do detalhe: a mini travadinha saiu, mas ficou um
  micro flick — uma telinha preta por microsegundos. O detalhe nascia
  com uma animação de opacidade 0 e o pôster só começava a voar depois
  que o escaneador o percebia. Agora o pôster já nasce encenado no
  toque (como na volta) e o detalhe monta opaco: o primeiro quadro já
  é o detalhe com o pôster no lugar, sem quadro preto, e o voo continua
  o mesmo de antes.
- Botão "Não detectados": aparecia, mas os botões junto com ele
  (apagar, marcar como resolvido) não funcionavam. Três causas: o
  aberto/fechado do balão vivia só no desenho e se perdia quando o app
  redesenhava a tela; o balão era reconstruído a cada varredura e
  trocava o elemento debaixo do dedo no meio do toque; e o × e o
  "Apagar todos" apagavam só do estado — na varredura seguinte o
  sistema recolocava os itens, porque a linha continuava "Não
  encontrado". Agora o estado aberto é guardado e restaurado, marcar
  como achado atualiza o checkbox no lugar sem reconstruir o balão, e
  apagar dispensa de verdade (só volta ao clicar "Detectar títulos").
- Notificação: agora fica embaixo, ancorada acima da barra de navegação
  (nunca cobre a tab bar), dura 2,5 s e sai com um swipe para baixo ou
  para o lado — um aviso suave que não atrapalha o uso do app. Em cima
  ela competia com a barra de status, cobria o cabeçalho e ficava longe
  do polegar. A duração é 2,5 s porque, com esse desenho, ela não
  atrapalha nada; a entrada vem de baixo e a saída desce.

### Correções do teste do Daniel na build #49 (2026-12-10, 7ª rodada)

- Importar — popularidade: escrevendo "Tarantino", o Quentin Tarantino
  continuava sem aparecer em primeiro, mesmo com o corte corrigido na
  6ª rodada. A causa, provada ao vivo: o ranking dependia de uma única
  chamada ao SPARQL do Wikidata, sem reserva e sem memória — ela
  devolve 403 quando o fetch não manda um User-Agent de navegador, e
  no aparelho pode estourar o tempo ou ser limitada; sem contagem, o
  retorno era a ordem alfabética do TVMaze e o Quentin (5º) sumia no
  corte. E o registro guardado de uma importação antiga nunca era
  reordenado, porque o app guarda o trabalho de detecção e não chama a
  detecção de novo para linhas já detectadas. Agora a fama tem três
  camadas: sitelinks do SPARQL (com uma tentativa de novo), a busca de
  entidades do Wikidata por relevância (o Quentin é o 2º resultado para
  "Tarantino"), e a ordem guardada da última ordenação que deu certo,
  aplicada sem rede. Sem sinal nenhum de fama, não corta mais para 4 —
  mostra até 8, para o famoso ao menos aparecer. E o balão de
  ambiguidade reordena o registro velho na hora de mostrar, sem
  precisar reimportar.
- Coleções — criar coleção: quando o nome era muito grande (ex.:
  "Trilogia O Senhor dos Anéis", "Filmografia de Peter Jackson"), a
  barrinha esticava e quebrava o design do app, com rolagem para o
  lado. A causa, provada no código do app: o nome da coleção não tinha
  nenhum truncamento nem limite, e o botão do cartão é flex sem
  min-width:0 — como flex não encolhe abaixo do conteúdo, o nome
  comprido empurrava a linha para fora da tela. O mesmo valia para o
  seletor de "Montar a coleção", que mede a largura pela opção mais
  comprida. Agora o nome corta com reticências (engole um pouco as
  palavras), o seletor encolhe até a largura da tela e a aba Coleções
  nunca mais rola para o lado.
- Notificação: às vezes ficava no meio, às vezes um pouco acima dos
  botões da aba de baixo. A causa: a medida antiga pegava a maior
  altura entre todos os elementos fixos no rodapé (a navegação e a
  barra da ficha têm alturas diferentes) e ainda guardava o valor por
  10 segundos — a âncora mudava com a tela e ficava velha ao trocar
  de tela, sem limite nenhum. Agora a âncora é determinística: mede
  a barra que o usuário vê no rodapé na hora do aviso (a navegação,
  ou a barra da ficha), sem guardar valor velho, com trava entre 56
  e 100 px — o aviso sempre fica logo acima da barra, nunca no meio.

### Correções do teste do Daniel na build #50 (2026-12-10, 8ª rodada)

- Notificação — posição: no teste da build #50, o aviso continuava
  no meio da tela, mesmo com a âncora determinística da 7ª rodada. A
  causa, provada com um repro fiel de layout: a medida antiga usava
  elementFromPoint num único pixel e varria o documento — o que
  estivesse por cima naquele instante (lençol, overlay, o próprio
  aviso) decidia a âncora; e a varredura media uma só vez por aviso
  e congelava o valor ao trocar de tela. Além disso, os avisos de
  trabalho em andamento (\"Procurando títulos…\", \"Adicionando ao
  catálogo…\") não têm botão de dispensar, e a varredura só achava o
  aviso por esse botão — então eles ficavam no top-0 original, no
  meio da tela. E a posição dependia de uma variável CSS: com ela
  inválida, o bottom caía para auto. Agora a âncora mede direto as
  barras fixas visíveis no rodapé e vale a mais alta (a navegação,
  ou a barra da prévia de sugestão quando ela cobre a tela), sem
  elementFromPoint e sem guardar valor velho, com trava de 56 a 100
  px; a posição vai em estilo inline e é refeita a cada varredura; e
  o aviso é achado pela própria estrutura mesmo sem botão de
  dispensar — fica sempre logo acima da barra inferior, nunca no
  meio. (Na revisão, confirmou-se no código real que não existe
  barra fixa dentro da ficha: as únicas barras do rodapé são a
  navegação e a da prévia de sugestão.)
- Notificação — toque: o aviso aparecia, mas clicar nele não abria
  o que ele avisava — só notificava. Agora todo aviso é clicável e
  leva para o que anuncia: o botão do próprio app quando ele existe;
  os avisos de busca e importação abrem a tela de adicionar; o aviso
  de backup vai para os Ajustes; os avisos da camada (favorito,
  assistido, coleção, removido, copiado) abrem a ficha do título, a
  aba Coleções ou a tela de adicionar, conforme o caso. Um swipe
  recente não vira navegação, e um aviso sem destino ao menos se
  dispensa no toque.

### Correções do teste do Daniel na build #51 (2026-12-10, 9ª rodada)

- Notificação ao abrir o app: ao abrir, já vinha uma notificação. A
  causa, provada no código da original: o app restaura o trabalho
  guardado ao abrir (a importação pausada, pela lista de trabalhos) e
  o aviso de backup devido ("Ao abrir o app" sem backup no dia) — os
  dois já nascem montados com a tela, sem nenhum evento novo — e a
  varredura da camada tratava esse aviso de abertura como aviso novo
  (animação de entrada, temporizador), então ele chegava como uma
  notificação. Agora os avisos de estado retomado (importação
  pausada, busca pronta/importação concluída de um trabalho guardado,
  backup devido) somem na hora ao abrir, sem animação e sem
  temporizador. O trabalho pausado NÃO é apagado: o aviso volta
  quando o app o remontar (por exemplo, ao fechar a tela de
  adicionar), e o toque nele retoma a importação como antes. Um
  aviso de trabalho em andamento ou um aviso novo qualquer continua
  aparecendo normalmente — ele só nasce de algo feito na sessão. O
  aviso da camada (toque longo etc.) não era a causa: ele só dispara
  por um toque do usuário, nunca na abertura.
- Importar — negar pendência: na tela de importar, o que o app achou
  e estava pendente só tinha o botão "Adicionar" — não havia como
  negar. Causa, provada no código da original: cada linha detectada
  tem só o checkbox "Incluir" e o botão dourado Adicionar, sem
  nenhum × (as linhas "não encontrado" já vão para o balão "Não
  detectados", que tem ×). Agora cada item pendente tem um × no fim
  da linha: o toque desmarca o "Incluir" no app (sem ele, o
  "Adicionar todos os marcados" levaria o item mesmo escondido),
  esconde a linha e guarda a dispensa — na varredura seguinte e
  quando o app redesenha a tela, o item volta desmarcado e escondido,
  e não é re-adicionado sozinho. Só volta ao clicar "Detectar
  títulos" de novo, como no "Não detectados".
- Duração da notificação em Ajustes (novo): uma barrinha/slider em
  Ajustes, de meio segundo a 4 segundos (0,5 s, 1 s, 1,5 s, 2 s,
  2,5 s, 3 s, 4 s), no mesmo padrão dos outros cartões do APK. O
  padrão continua 2,5 s. A duração escolhida vale de verdade: no
  temporizador do aviso, na barrinha dourada (que diminui no mesmo
  tempo) e no aviso da camada (toque longo, coleção, favorito). Sem
  valor guardado — ou com um inválido — vale 2,5 s.

### Correções do teste do Daniel na build #52 (2026-12-10, 10ª rodada)

- Importar — "Não encontrado" marcável: na tela de importar, o título
  não encontrado ficava embaixo com uma caixinha de marcar que não
  marcava. Causa, provada no código da original: o checkbox da linha
  é `checked={include && state === "found"}` e
  `disabled={state !== "found"}` — para "notfound" ele nasce
  desabilitado por desenho, e não havia botão de remover para essas
  linhas (só o × do balão "Não detectados", que não escondia a linha
  da lista). Agora a linha "não encontrado" tem uma caixinha própria,
  marcável; ao marcar, aparece "Remover" embaixo da linha. Remover
  esconde a linha e guarda a remoção — na varredura seguinte e
  quando o app redesenha a tela, o item volta escondido, e sai também
  do balão "Não detectados". O × do balão também esconde a linha da
  lista agora. Só volta ao clicar "Detectar títulos" de novo, como os
  outros dispensados. O checkbox do app não é tocado: o "Adicionar
  todos os marcados" só leva os encontrados, como antes.
- Busca some ao adicionar: ao procurar um título e tocar em Adicionar
  (mesmo só no cantinho de adicionar), a pesquisa sumia e o app
  voltava ao menu. Causa raiz, provada no código da original: o
  `onAdded` da raiz sempre fecha a folha de adicionar
  (`setAddKind(null)`) e abre a ficha do item — a restauração das
  rodadas anteriores clicava num botão "Buscar" que só existe dentro
  da folha já fechada, então o clique caía no vazio. A análise
  profunda da 10ª rodada achou mais um defeito no mesmo caminho: o
  campo de busca da folha tem placeholder "Ex.: Senhor dos Anéis,
  2002" e aria-label "Nome do título" — nunca "Buscar" — e o único
  input com "Buscar" é o filtro do catálogo atrás da folha, que a
  camada lia por engano (pesquisa vazia, e falso-positivo de que a
  busca "ainda estava lá"). Agora a camada lê o campo certo da folha,
  guarda a pesquisa e o tipo no clique em Adicionar, fecha a ficha do
  item sozinha quando ela aparece e reabre a folha pelo botão de
  adicionar da aba, redigitando a pesquisa — a busca só some ao tocar
  no × ou fora da folha. O mesmo vale para a prévia ("Adicionar ao
  catálogo") e o cadastro manual, que usam o mesmo onAdded mas não
  estavam no caminho da correção. O campo de busca também aceita a
  redigitação pelo caminho direto quando o acesso ao setter nativo
  não existe.
- Flick no pôster no primeiro clique: ao tocar pela primeira vez num
  pôster depois de abrir o app, dava um flickzinho ao abrir o detalhe;
  na segunda vez já não dava. Causa, provada no código: é o custo da
  primeira vez do compositor — o pôster do detalhe é outro
  `<img>`, maior que o da grade, e o aquecimento anterior só
  decodificava 4 pôsteres no tamanho da grade e forçava um quadro de
  2×3 px, 2,5 s depois de abrir — e, se nesse momento o app estivesse
  oculto ou um detalhe aberto, o aquecimento se perdia para a sessão
  inteira, sem nova tentativa. Agora o aquecimento roda mais cedo
  (1 s), decodifica até 8 pôsteres — primeiro os visíveis na tela,
  não os primeiros do DOM (as imagens abaixo da dobra são
  loading="lazy" e nem foram buscadas) — também no tamanho do
  detalhe, e força um quadro do clone em tamanho real, com a
  transição verdadeira do herói; se não conseguir, tenta de novo de
  2 em 2 s até 6 vezes, e roda também no primeiro toque se ainda não
  tiver rodado. Sem mudar o visual: sem rede nova, só uma vez, fora da
  tela e invisível. O JavaScript não pré-compila os shaders do
  aparelho (o blur do fundo do detalhe e os backdrop-blur dos botões
  são custo de primeira vez do compositor), então o primeiro clique
  pode continuar custando um pouco mais que os seguintes — o teste no
  telefone é quem diz se o flick sumiu.
- TMDB no seletor de pôster/fundo: o balão para colar a API do TMDB no
  seletor ("Escolher imagem") era grande demais e incomodava quem não
  ia colar a chave. Causa, provada no código da original: o seletor
  renderiza o painel do TMDB inteiro (campo + botão "Sincronizar com
  o TMDB" em largura total) sempre que não há sync. Agora, só no
  seletor, o painel fica recolhido e aparece um botãozinho discreto
  no cantinho, "Conectar TMDB"; quem quiser toca e o painel completo
  abre ali mesmo para colar a chave, quem não quiser nem percebe.
  Depois de sincronizado, o painel some sozinho e o botãozinho some
  junto — o seletor continua aberto com as novas opções do TMDB.
  Em Ajustes fica do jeito que está, tanto para linkar a API quanto
  para dessincronizar.

### Novidades
- Lumière 1.0 como APK Android instalável (`app.lumiere.daniel`),
  gerado na nuvem pelo GitHub Actions — **1:1 com a Lumière original**,
  não com a Web.
- Ícones do Daniel (512 px e adaptativos) aplicados ao APK.
- Câmera nativa no aparelho (foto e vídeo), com identificação do título
  por IA direto do aparelho, usando a chave gratuita do Google Gemini do
  próprio usuário (Ajustes → "Identificação por foto e vídeo (APK)").
- Leitura de arquivos no aparelho: TXT, PDF, CBZ, CBR e EPUB, com
  classificação em filme/série/anime e OCR das páginas em imagem (com a
  chave do Gemini; sem ela, leitura das linhas "Nome (ano)").
- Backup automático no Google Drive direto do aparelho (OAuth PKCE + API
  do Drive, com o ID de cliente OAuth do próprio usuário), para a pasta
  "Lumiere Backup", no horário escolhido.

### Alterações
- O botão voltar do sistema Android (a setinha da barra do sistema)
  agora funciona dentro do app, igual ao "← Voltar" do próprio app:
  fecha o aviso do backup, depois a tela no topo (ficha, mini bio,
  roleta, pôster em tela cheia, câmera...), e só sai do app quando
  não há mais nada para voltar. Antes ele não fazia nada, como se
  estivesse desabilitado, porque o app é uma página só sem histórico
  do navegador.
- O local do backup offline agora pode ser trocado em Ajustes, no
  cartão "Local do backup offline (APK)": o padrão continua
  Documentos/Lumiere Backup (catalogo.txt, backup-completo.json,
  info.txt), mas dá para escolher Download/Lumiere Backup,
  Armazenamento interno/Lumiere Backup ou uma pasta com o nome que o
  Daniel quiser dentro de Documentos — o próximo backup já usa a
  pasta escolhida, e o aviso de backup concluído e a linha do último
  backup mostram o local escolhido. Limite: o plugin Filesystem do
  Capacitor não tem seletor de pasta do sistema (o do WebView aborta
  sozinho), então não dá para apontar uma pasta qualquer do app
  Arquivos — só estes lugares que o plugin alcança de verdade.
- O campo da chave do Google Gemini sumiu dos Ajustes quando a chave
  já está salva: fica só uma linha "Identificação por foto e vídeo
  configurada." com "Trocar chave". A chave NÃO é embutida no APK —
  é a chave pessoal do usuário, guardada só no aparelho — então sem
  chave salva o campo continua aparecendo para poder configurar
  (novo aparelho, outro usuário). A identificação por foto/vídeo
  continua usando a chave guardada.
- O microfone agora tem som e estado: ao tocar no microfone, toca um
  som curto e orgânico (corda dedilhada + piano, no estilo de cinema
  dos outros sons) e o ícone vira um quadrado de stop com o rótulo
  "Parar de ouvir" — tocando de novo, a sessão para (e o som toca
  mais baixo). Antes o botão só ficava vermelho enquanto ouvia, sem
  dizer que dava para parar.
- Sons V6 (padrão oficial) + feedback tátil no APK: os 6 sons de
  cinema — intro do projetor (4,0 s), adicionar, assistido, favorito,
  roleta e microfone — agora tocam no momento certo (intro só na
  primeira abertura com os sons ligados; os outros, ao clicar e ao
  parar/enviar). Em Ajustes → Sons, cada som tem botão de ouvir e
  liga/desliga próprio. O microfone passou a respeitar esse ajuste
  (antes o som dele tocava sempre). Em Ajustes → Feedback tátil
  (ligado por padrão), uma vibração curtinha só nos momentos
  importantes — adicionar, assistido, favoritar, confirmar nota,
  resultado da roleta, ligar/desligar um ajuste, erro/aviso (duas
  curtinhas) e microfone — via plugin @capacitor/haptics; nada em
  abrir detalhe, trocar de aba, rolar, digitar ou cada clique.
- Sons v7 (2026-12-09): tirando a intro (intocada), os outros 5 sons
  ficaram bem mais sutis — pico 0,15 no arquivo (antes 0,38) e
  volume 0,6 na reprodução (roleta 0,7), quase uma mini vibração,
  para não sobressair. Por padrão, agora só a intro vem ligada; os
  outros 5 vêm desligados e podem ser ligados em Ajustes → Sons.
  O som da roleta foi corrigido: o botão muda para "Girando…" no
  mesmo toque (o React redesenha antes de o clique chegar ao
  ouvinte), então o som nunca era disparado — agora "Girando…"
  também vale como girar, e há uma rede de segurança que toca o som
  se vir a roleta girando na tela sem o som do giro.
- Bug da intro corrigido (2026-12-09): com "só a intro ligada", a
  musiquinha de introdução não tocava no aparelho do Daniel. Causa:
  o marcador introPlayed já estava gasto desde o APK da V6 (em que
  a intro vinha ligada junto com todos os sons), então a v7 nem
  chegava a dar play. Agora o marcador antigo é ignorado uma única
  vez (introReplayV7): na primeira abertura depois desta correção a
  intro toca de novo, mesmo para quem já abriu o app antes, sem
  apagar o catálogo — e só aí os dois marcadores são gravados. Se o
  WebView recusar o áudio sem gesto do usuário, o retry no primeiro
  toque agora se rearma a cada recusa, até tocar (antes, armava uma
  única vez). Com a intro desligada, o replay não é gasto.
- Bug da intro no menu corrigido (2026-12-09): o replay da v7 fazia
  a musiquinha tocar uma vez ao abrir um app já salvo, direto no
  menu — fora do boas-vindas. Agora a intro toca SOMENTE na
  primeira abertura do app ou depois de formatar/resetar: ela só
  toca quando o app abre no boas-vindas (onboarding ainda não
  concluído); num app já salvo, que abre direto no menu, ela não
  toca nunca. O marcador da intro passou a viver dentro do banco
  do app, que o reset apaga — então, depois de formatar, a
  primeira abertura volta a tocar a intro, mesmo que o reset tenha
  sido feito ainda no APK antigo. O replay da v7 foi removido e o
  marcador velho é apagado ao abrir no menu. Com a intro ou os sons
  desligados, continua sem tocar.
- Sombreado com degradê desligado, maior e mais escuro, em TODA a
  descrição na frente do cartaz (2026-12-09): não é só o título —
  título, ano/duração, direção, roteiro, elenco e a nota agora levam
  o mesmo sombreado amplo e esfumaçado, para a leitura não depender
  da imagem que fica atrás. Com o degradê ligado, nada muda.
- Botão "Não detectados" na importação (2026-12-09): ao importar
  listas, sagas e filmografias, o que não for detectado aparece num
  botãozinho na mesma tela, com o balão dentro dele: caixinha por
  item para marcar que achou, "Achei todos", "Apagar todos" e apagar
  por item. O botão só aparece quando há pendências; com o balão
  vazio, ele some. Detectar de novo limpa os dispensados.
- Tipo da obra reconhecido na hora de adicionar (2026-12-09): obra
  episódica não instala mais como filme. Ao adicionar, se a obra for
  série ou anime, o app oferece Séries e/ou Animes — com caixinha por
  lugar, podendo ir para dois lugares ao mesmo tempo. A decisão é
  lembrada, para não perguntar de novo. Na importação em massa, os
  títulos em dúvida sobre o tipo não entram na categoria errada: ficam
  por último, num balão, para marcar Filme, Série ou Anime.
- Detecção de coleções melhorada (2026-12-09): "filmografia
  Tarantino" agora reconhece o Tarantino só pelo sobrenome (e pergunta
  quando há mais de uma pessoa com o mesmo sobrenome). "Saga Alien"
  pergunta antes: saga do Ridley Scott, tema, ou as duas — e a coleção
  é criada com nome claro, tipo "Alien de Ridley Scott", para quem
  clicar entender de qual Alien se trata. Vale para qualquer saga,
  trilogia, coletânea ou filmografia.
- Nomes de famosos corrigidos (2026-12-09): a fonte devolvia entidades
  HTML nos nomes (ex.: "Shin&apos;ichiro Watanabe", do Cowboy Bebop) e
  o app mostrava o código cru na tela. Agora as entidades são
  decodificadas ao ler e ao gravar, e os itens já salvos são limpos na
  abertura — sem inventar acento que a fonte não traz.
- Pesquisa: título e capa abrem a prévia (2026-12-09): clicar no título
  ou na capa abre a telinha da obra; clicar em "Adicionar" só adiciona
  e mostra o ok ("No catálogo"), sem abrir a ficha — dá para adicionar
  várias de uma vez, sem voltar uma por uma.
- Notificações mais curtas e com transição (2026-12-09): os avisos de
  cima duram 3,75 s em vez de 6 s, entram deslizando e saem deslizando
  — inclusive ao clicar no xzinho. Avisos de trabalho em andamento e o
  do backup pronto continuam até terminar ou até o toque.
- Coleções: tipos, filtro, exibição e aprovação (2026-12-09): a lista
  agora tem tipos — Filmografias, Sagas, Universos, Por tema, Por
  década, Por estúdio, Por país, Por prêmio, Por adaptação e Por
  formato — com um filtro para marcar quais ficam visíveis (padrão:
  Filmografias, Sagas, Universos, Por tema e Por década; o resto fica
  escondido mas continua se atualizando, e aparece quando marcado;
  "Todas" mostra tudo, "Padrão" volta aos 5). Sagas, trilogias e
  coletâneas são detectadas do catálogo e sugeridas com o nome certo,
  junto com os outros tipos. Exibição em Lista (padrão), Pasta
  (quadradinho com pôsteres pequenininhos) ou Carrossel (cartões largos
  com imagem de fundo, deslizando para o lado) — as três com P/M/G
  (Pôster, Quadrado, Texto) e transiçãozinha de abrir. As coleções
  automáticas vêm com aprovação (✓ fica, ✕ dispensa); o que for
  dispensado ou apagado volta por um botãozinho no canto; e dá para
  apagar e editar as automáticas (tirar ou colocar títulos), porque o
  algoritmo pode falhar. Tudo no desenho do Lumière: preto cinema e
  dourado, simples e minimalista.
- Transições do onboarding no APK: as páginas da introdução
  (bem-vindo → categorias → extras) agora entram com deslize
  direcional — para a frente, da direita; voltando, da esquerda —
  e os elementos sobem em cascata (título, texto, cartões e botão,
  um depois do outro), rápido e sutil, no estilo do app. Antes era
  só o fade simples de 0,22 s em todas as páginas. Respeita o
  "reduzir movimento" do sistema e Ajustes → Transições desligadas.
  sugestões fora da lista são as da original — prévia clicável,
  diretor/ator/atriz clicáveis e bios — e não a versão injetada da Web,
  que foi removida.
- "Buscar atualização" em Ajustes e a verificação automática ao abrir o
  app (no máximo 1x por dia) são as da própria original e consultam as
  releases do GitHub.
- O ID de cliente OAuth do Google Drive passou a vir **embutido no
  APK** (projeto do app no Google Cloud, tipo Android, pacote
  `app.lumiere.daniel`): o usuário só toca no botão do Drive, entra
  com a própria conta Google e o backup vai sozinho para a pasta
  "Lumiere Backup". O campo de colar o ID em Ajustes foi removido —
  ninguém precisa criar projeto, API ou ID para usar o backup.
- A opção "Adicionar à tela de início" foi removida do APK, pois ele
  já está instalado.
- O dist original vai versionado em `apk/www/` (não pode ser refeito no
  GitHub Actions); a camada local e as bibliotecas são geradas no CI.
- Rebase 1:1 na Lumière original atualizada: o `apk/www/` agora é o dist
  novo (`index-hsyp3hfm.js`), com a barrinha "Busca pronta" sumindo
  sozinha em 6 segundos e a classificação brasileira vindo primeiro do
  TMDB (release_dates/content_ratings, linha BR), sem mudar a versão
  (continua 1.0). A camada local do APK (Drive embutido, login no
  navegador do sistema) e os ícones corrigidos foram mantidos.
- O backup pelo Google Drive foi **desativado temporariamente**: o
  login do Google continua devolvendo erro 400 no aparelho do Daniel,
  mesmo com o redirect reverso do client ID e o login no navegador do
  sistema. A opção do Drive some dos Ajustes (e o destino Drive volta
  para o backup offline); o código do Drive e o Client ID embutido
  ficam guardados, sem apagar nada, para ligar de novo quando o erro
  400 estiver resolvido.

- Correções do teste do Daniel no run 43 (2026-12-09, 2ª rodada):
  - Adicionar na busca não fecha mais a busca: ao clicar em
    Adicionar, a telinha do item adicionado é fechada sozinha e a
    pesquisa continua lá, para ir descendo e adicionando mais coisa
    uma atrás da outra. Antes, fechar a telinha clicava o Voltar
    errado e a busca sumia, mostrando o menu com aquele título.
  - Sombreado com degradê desligado ainda mais forte: além da sombra
    das letras mais forte, o bloco inteiro da descrição na frente do
    cartaz ganhou um halo escuro suave, que some nas bordas (sem
    virar painel com borda dura), para ler mesmo com fundo cheio de
    informação.
  - Aba Coleções organizada: a parte de cima tinha 18 botões na tela
    e virou uma bagunça. Agora só dois botãozinhos ficam visíveis —
    "Exibição" e "Tipos de coleção" — e as opções abrem num painel ao
    clicar. A troca de exibição tem trava: clicar em Carrossel e logo
    em outro não troca mais no meio da troca, e a parte de cima não
    some.
  - Histórico das coleções ("Guardadas") saiu do canto fixo da tela,
    onde tampava os Ajustes, e foi para dentro do cabeçalho da aba
    Coleções. O painel ganhou caixinha por item, "Restaurar
    selecionadas", "Apagar selecionadas" (apaga de vez) e "Limpar
    tudo", além de Restaurar e Apagar por item.
  - Onde adicionar só mostra as abas ativadas: se Animes não está
    ativado como padrão, "Anime" não aparece nas opções — um anime
    episódico vai para Séries. Sem abas escolhidas (onboarding não
    concluído), vale tudo.
  - Notificações de cima agora duram 2 segundos (antes 3,75 s), com
    uma transição de entrada e saída mais bonita e um pouco mais
    alongada, no conceito Lumière.
  - Importação não trava mais: as varreduras da camada durante a
    detecção foram desaceleradas (debounce, sem varrer a tela a cada
    mudança do DOM) e a aba Coleções não varre nada enquanto a
    importação está aberta. Se a detecção ficar parada no mesmo ponto
    por 45 s, aparece um aviso com "Recarregar o app" — o catálogo
    está salvo e a detecção volta como pausada para continuar.
  - Sagas e trilogias agora são sugeridas de verdade: 3 filmes do
    Senhor dos Anéis viram "Trilogia O Senhor dos Anéis" (antes só
    apareciam década, atores e diretores). As sugestões de saga
    ganharam seção própria na aba Coleções — antes existiam nos dados
    mas nunca apareciam na tela — e grupos de filmes da mesma série
    (Wikidata) viram saga/trilogia, não universo. O mesmo filme duas
    vezes no catálogo não infla a saga.
  - Nomes de famosos continuam corrigidos (Watanabe): entidades HTML
    decodificadas ao ler e ao gravar, sem inventar acento.

### Bugs corrigidos
- Arte sem chave do TMDB: no APK, quem não sincroniza a chave do TMDB
  ficava sem pôster, fundo, backdrops nem screenshots nos filmes (a
  coleta original só tem TMDB com chave, TVMaze para séries e
  AniList/Jikan para animes). Agora a arte tem três fontes, em ordem de
  prioridade: 1) TMDB (chave do usuário, coleta original, intocada);
  2) OMDb (sem chave do usuário — chave pública compartilhada, o
  pôster real da obra, com a identidade conferida por título ou ano);
  3) Wikipédia (sem chave — o artigo pt/en: o arquivo "poster" como
  pôster e os arquivos com o título da obra como stills/backdrops;
  fotos de atores, logos e SVGs são descartados). Nada é inventado:
  sem pôster verificado, não há pôster; sem still, o fundo usa o
  próprio pôster, que é o último recurso que o app já usa. Vale para
  o seletor de pôster/fundo, para o fundo do detalhe e para a aba
  Imagens; resultado em cache por 7 dias. Fontes testadas e
  descartadas ao vivo: iTunes Search API (devolve 0 resultados) e
  Fanart.tv (exige chave); o JustWatch GraphQL não expõe
  pôster/backdrop. A miniatura da página da Wikipédia não serve para
  o pôster (o pôster é non-free e o pageimages o exclui — testado com
  Clube da Luta), por isso o pôster vem dos arquivos do artigo.
- A classificação indicativa brasileira no APK continuava errada: o
  APK só consultava o TMDB (e só com a chave sincronizada no próprio
  APK), e selos carimbados por passes antigos nunca eram re-checados
  — um número errado ficava errado para sempre. Agora a classificação
  é multi-fonte: TMDB (edição brasileira mais recente, fonte mais
  confiável) + JustWatch `ageCertification` (sem chave, testado ao
  vivo: Clube da Luta 16, Laranja Mecânica 16, Toy Story L, Cidade de
  Deus 16, Dark 16). Concordam: vale o valor; discordam: o TMDB vence
  (ex.: O Senhor dos Anéis: TMDB 14 no relançamento de 2026,
  JustWatch 12 da edição de 2002). Só o JustWatch responde: vale ele.
  Nenhuma responde: sem selo, sem carimbar N/C falso. O passe de
  preenchimento (até 30 títulos por abertura, e ao sincronizar o TMDB)
  agora re-checa também os selos legados sem marcador de fonte — um
  selo antigo errado (ex.: O Senhor dos Anéis 12) é corrigido
  sozinho; sem resposta das fontes, o selo antigo fica como está. A
  fonte de cada selo fica registrada (marcador `brsrc:<id>`), e o
  botão manual "Buscar classificação BR" devolve a fonte junto.
  Fontes testadas e descartadas: Wikipédia em português (o infobox do
  filme não traz a classificação), AdoroCinema (bloqueia a leitura
  fora do navegador), Filmow (desafio do Cloudflare) e OMDb (só traz
  a classificação dos EUA — mapear uma na outra seria inventar).
- A parte redonda do ícone do launcher ficou BRANCA no celular do
  Daniel: o arredondamento anterior deixava os cantos do ícone
  transparentes, e o launcher preenche transparência com branco; além
  disso, o template do Capacitor traz `values/ic_launcher_background.xml`
  com `#FFFFFF` e o `ic_launcher.xml` apontando para
  `@color/ic_launcher_background`, e o teste do script
  (`grep -q 'ic_launcher_background'`) casava com `@color` e com
  `@mipmap`, então a correção do XML nunca rodava no CI e o fundo
  adaptativo continuava branco. Agora NENHUM ícone tem transparência:
  todos nascem num canvas preto opaco #0E0E11 (o arredondamento é feito
  pela máscara do próprio launcher sobre o quadrado preto), o foreground
  adaptativo é um canvas opaco preto de 432x432 com o símbolo no meio, o
  XML é corrigido procurando especificamente por `@color/...` (e o script
  falha se não apontar para `@mipmap/...`) e a cor de fundo é forçada
  para #0E0E11. Verificado: 0 pixels transparentes em todos os ícones
  gerados, cantos pretos (14,14,17), e simulações com máscara de círculo
  e de squircle sobre fundo branco e escuro mostram um círculo PRETO,
  sem anel branco. Os poucos pixels quase-brancos restantes são só a
  porta/luz branca do próprio desenho, no centro do símbolo.
- O ícone do launcher ficava com as arestas esbranquiçadas no contorno
  no celular do Daniel, onde o launcher mostra o ícone redondo: a linha
  fina e clara que contorna o quadrado original era cortada pela máscara
  redonda e virava um halo branco. Agora o ícone é gerado arredondado:
  corta-se 3% da borda do arquivo exato (removendo a linha clara) e o
  símbolo do meio foi encolhido um pouquinho para ter respiro dentro do
  ícone redondo (legado 92% do tamanho; foreground 240px em vez de 264px
  em 432px) — não fica grande demais nem cortado. (Atenção: a primeira
  versão desta correção deixava os cantos transparentes fora da máscara
  squircle, e isso virou o fundo branco corrigido no item acima — agora
  não há transparência nenhuma.) Verificado com as máscaras de
  círculo e de squircle, sobre fundo claro para expor qualquer halo.
- O APK instalado mostrava o ícone branco da tela de boas-vindas (o
  recorte) em vez do primeiro ícone do Daniel: o foreground era composto
  do símbolo recortado, e o Daniel pediu o quadrado preto inteiro, só
  redimensionado. Agora a fonte única é o arquivo exato que ele mandou
  (768787_0_r6cc.png, vendado como `apk/assets/icons/lumiere-icon-1024.png`):
  o ícone legado/redondo é redimensionamento direto dele, e o foreground
  adaptativo é o arquivo exato reduzido para caber na área segura de 66dp
  (264px a 432px), sobre o fundo preto #0E0E11 — o quadrado preto inteiro
  aparece dentro da máscara do launcher, sem corte e sem recomposição.
  O recorte da tela de boas-vindas não é mais usado para o launcher.
  Verificado com as máscaras de círculo e squircle.
- O login do Google Drive continuava bloqueado mesmo depois de abrir no
  navegador do sistema (build 18): o redirect usado era
  `app.lumiere.daniel:/oauth2redirect`, e o Google não aceita um esquema
  qualquer para um cliente OAuth do tipo Android — devolve 400
  redirect_uri_mismatch ("Access blocked: This app's request is invalid")
  antes mesmo da tela de login. Agora o redirect é o esquema reverso do
  client ID (`com.googleusercontent.apps.<id>:/oauth2redirect`), o único
  liberado automaticamente para clientes Android, com o intent-filter
  correspondente no manifesto. Atenção: a tela de consentimento continua
  em "Testando", então o login só funciona com a conta de teste
  daniel2hokage@gmail.com, o Google mostra o aviso de app não verificado
  (Avançado → Continuar) e o token expira em 7 dias até o app ser
  publicado/verificado.
- O backup offline dizia "Você cancelou a escolha da pasta" sem o usuário
  ter cancelado: o WebView do Android expõe `window.showDirectoryPicker`,
  mas não consegue abrir o seletor — ele aborta na hora (uma piscadinha
  na tela) e o app entende o AbortError como cancelamento. No APK o
  seletor agora é nativo, com o plugin Filesystem: os arquivos vão direto
  para Documentos/Lumiere Backup (catalogo.txt, backup-completo.json,
  info.txt), a mesma pasta que o app promete, sem pedir pasta nenhuma.
  Sem o plugin, o erro nunca é AbortError, então o app cai no caminho
  do ZIP em vez de dizer que o usuário cancelou.
- O backup offline dizia que salvou, mas o Daniel não sabia para onde
  foi: o seletor nativo não mostra pasta nenhuma (é direto para
  Documentos/Lumiere Backup) e a mensagem de sucesso do app é um
  texto pequeno nos Ajustes, fácil de passar batido — só dava para ver
  uma piscadinha. Agora, quando os 3 arquivos terminam de gravar, o
  APK mostra um aviso fixo na tela (fica até tocar em "Entendi") com
  o caminho completo (Documentos/Lumiere Backup), os nomes dos
  arquivos, a data e um botão para compartilhar o backup; e os
  Ajustes passam a mostrar sempre a linha do último backup offline.
  O aviso só aparece quando os 3 arquivos gravaram de verdade — se
  algum falhar, nenhum sucesso é fingido. A restauração do backup não
  foi tocada e continua funcionando.
- O login do Google Drive aparecia como bloqueado ("Access blocked"):
  o botão "Vincular conta do Google Drive" é um link que podia abrir
  dentro do WebView do app, e o Google bloqueia OAuth em WebView
  embutida (erro 403 disallowed_useragent). Agora o link de login abre
  no navegador do sistema (Chrome Custom Tab, via @capacitor/browser)
  e a aba fecha sozinha quando o login volta para o app.
- O APK instalado mostrava o ícone genérico do Capacitor, e não o ícone
  do Daniel: o script `apk/scripts/apply-icons.sh` procurava
  `lumiere-icon-512.png` e os adaptativos 432 em `client/src/assets/` e
  `web/assets/`, onde esses arquivos não existem no repositório, e saía
  em silêncio mantendo os ícones padrão. Os cortes exatos do Daniel
  agora vão vendados em `apk/assets/icons/` (512 e adaptativos 432) e o
  script usa esses arquivos primeiro — com o recorte
  `lumiere-icon-cut.png` como reserva — e falha o build se não achar
  nenhum ícone, em vez de embarcar o genérico em silêncio.
- Builds 10 e 11 falhavam no passo "Aplicar ícones do Daniel" com
  `ModuleNotFoundError: No module named 'PIL'`: os runners Ubuntu do
  GitHub Actions não trazem ImageMagick (`convert`) nem Pillow
  pré-instalados, e o script assumia um dos dois. Agora o script
  instala o Pillow via pip na hora quando não há `convert`, e aborta
  com erro claro se a instalação falhar.
- Builds 16 e 17 falhavam no passo "Copiar ícones de boas-vindas para
  www/assets" em menos de 1 s, sem faltar ícone nenhum: o rebase tinha
  deixado o bundle antigo `index-nmazj602.js` parado em `apk/www/assets/`
  (o push de snapshot não apaga arquivos), e com dois `index-*.js` o
  `grep -o` prefixava `www/assets/index-XXX.js:` a cada nome, então o
  teste procurava um arquivo inexistente. O bundle antigo foi removido
  do repositório (o `index.html` só usa `index-hsyp3hfm.js`) e o passo
  do workflow passou a usar `grep -h`, para um bundle parado nunca
  mais quebrar o build.
- Primeiro build no GitHub Actions falhava no passo "Gerar camada local
  do APK + vendors" (`ENOENT` em `lumiere-local-v19.js`): o script
  procurava a camada em `~/workspace/ts-spaces/lumiere-web/assets`,
  caminho que só existe na máquina de desenvolvimento e nunca no
  runner. A camada v19 agora vai vendada em `apk/scripts/` e o script
  só procura dentro do repositório.
- O APK mostrava **tudo N/C** na classificação brasileira, enquanto a
  versão original mostrava os selos normais: a camada local vendada no
  APK estava desatualizada e o preenchimento automático carimbava
  `notfound` em todo título que o TMDB não resolvia — inclusive sem
  nenhuma chave TMDB sincronizada no APK (o APK usa um banco próprio,
  separado do da original, então a chave sincronizada na original não
  vai junto) — e o selo N/C aparecia em tudo, sem que nenhuma fonte
  tivesse dito que a obra não tem classificação no Brasil. Agora a
  camada do APK foi atualizada com o porte atual da Web v19: o
  preenchimento só marca quando o TMDB responde de verdade (até 30
  títulos por abertura, incluindo os já carimbados `notfound` /
  `unreleased`, que são re-checados), sem a chave não carimba nada
  falso (o título fica sem selo, como manda a regra do N/C merecido) e
  vale a edição brasileira mais recente do TMDB (ex.: O Senhor dos
  Anéis: 12 em 2002, 14 no relançamento de 2026). Além disso, ao
  sincronizar a chave do TMDB em Ajustes, o APK já preenche as
  classificações na mesma hora, sem precisar fechar e reabrir o app.
  Atenção: no APK a chave do TMDB precisa estar sincronizada no
  próprio APK (Ajustes → TMDB) — a chave da versão original não é
  compartilhada com ele; depois de instalar este build, confira em
  Ajustes se o TMDB aparece como sincronizado e, se não, cole a chave
  lá e toque em sincronizar.
- O microfone do APK continuava só piscando e não funcionava, mesmo
  depois da correção com o plugin nativo: a causa real era outra. O
  WebView do Android EXPÕE `webkitSpeechRecognition` (uma função),
  mas ela é quebrada na prática — o pedido de microfone vai para o
  host do WebView e é negado, então o start() morre com
  "not-allowed". A camada da Web embrulhava essa API quebrada antes
  do polyfill do APK existir, e o polyfill só instalava quando
  NENHUMA das duas existia — ou seja, no aparelho de verdade o
  plugin nativo nunca era usado. Os testes passavam porque em Node
  não existe `webkitSpeechRecognition` nenhum. Agora o envoltório da
  Web é removido no build e o polyfill é instalado SEMPRE no APK, por
  cima das duas propriedades, usando o reconhecimento de voz nativo
  do Android (plugin `@capacitor-community/speech-recognition` 8.0.0,
  sem chave e sem servidor), com a permissão de microfone
  (`RECORD_AUDIO`) no manifesto. O erro nativo também passou a ser
  mapeado pela mensagem ("Insufficient permissions" vira
  "not-allowed", "No match" vira "no-speech") em vez de tudo virar
  "network", e o segundo toque desliga a sessão ativa em vez de
  abrir outra por cima. Sem o plugin, o microfone devolve erro em vez
  de piscar sem fazer nada. Na primeira vez, o Android pede a
  permissão de microfone — é preciso permitir para ouvir.
- O detalhe no APK não mostrava trailer nem as abas Imagens e
  Vídeo: o bundle da original já tem as duas abas e o trailer com
  checagem dupla, mas elas só aparecem quando `getTitleMedia`
  devolve alguma coisa — e sem chave do TMDB sincronizada no APK a
  coleta original volta vazia para filmes (backdrops e vídeos do
  TMDB pedem chave; Fanart também; TVMaze só cobre séries). Agora,
  só quando a coleta original volta vazia, o APK tenta o trailer
  oficial pelo título no Wikidata (P1651) com a MESMA checagem
  dupla da original (oEmbed do YouTube + o título do vídeo casa com
  a obra + prova de dublado/legendado) e até 2 imagens da Wikipédia
  do título — nada é inventado e nada sem verificação aparece. Com
  a chave do TMDB sincronizada no APK, a coleta original já devolve
  tudo e este caminho nem roda.
- O detalhe no APK não mostrava onde assistir (streaming, aluguel,
  compra): a camada local só consultava o TMDB — sem chave do TMDB
  sincronizada no APK, ou sem imdbId no título, voltava vazio e a
  seção ficava em "Não encontrei disponibilidade...". Na original, a
  pesquisa é feita no servidor (página do JustWatch + busca na web +
  IA), e esse caminho não existe no APK. Agora há dois canais no
  aparelho, sem servidor: 1) TMDB com chave (o id agora resolve por
  título+ano quando não há imdbId) e 2) JustWatch pela API GraphQL
  pública que o próprio justwatch.com usa — sem chave, sem login —
  que aceita chamadas da origem do APK (a página HTML do JustWatch
  não serve: sem cabeçalho CORS, o WebView bloquearia a leitura).
  A identidade é conferida por imdbId ou por ano + título parecido,
  antes de mostrar qualquer oferta; sem título identificado, volta
  vazio e não grava cache. Variantes "with Ads" do mesmo serviço não
  poluem a lista. Verificado ao vivo: Clube da Luta volta Netflix,
  Amazon Prime Video e aluguel na Apple TV Store; O Senhor dos Anéis
  volta assinatura, aluguel e compra. O resultado fica em cache por
  7 dias, como na original.
- O trailer do YouTube não aparecia no APK mesmo com as imagens do
  TMDB chegando: duas causas. 1) O envoltório do APK só tentava o
  trailer sem chave quando imagens E trailer vinham vazios juntos —
  com as imagens do TMDB presentes, o trailer vazio voltava direto,
  sem segunda chance. Agora o caminho sem chave roda sempre que não
  há trailer, mesmo com imagens. 2) O único candidato sem chave, o
  P1651 do Wikidata, é muitas vezes o filme inteiro no YouTube
  Movies (ex.: Clube da Luta, O Senhor dos Anéis), e o título dele
  nem tem a palavra "trailer" — a verificação antiga descartava o
  candidato e não sobrava nada. Agora o trailer passa por verificação
  TRIPLA antes de aparecer: oEmbed (o vídeo existe, é público e
  incorporável), título desta obra (palavra trailer/teaser/prévia/PV
  ou fonte atestada — vídeo do TMDB com type Trailer/Teaser, trailer
  do Jikan/AniList) e nunca o filme inteiro (YouTube Movies), e
  miniatura viva no CDN do YouTube; o escolhido é reverificado a
  cada abertura e trocado quando morre. Também só entram no pool os
  vídeos do TMDB com type Trailer/Teaser — Clip, Featurette e Behind
  the Scenes nunca viram trailer. Sem trailer verificado, não há
  trailer — nada inventado. (Proxies de busca do YouTube — Invidious,
  Piped, yt.lemnoslife — foram testados ao vivo e estão fora do ar
  ou instáveis, por isso não são usados como fonte.)
### Correções do teste do Daniel nos Dev Modes 54–58 (2026-12-11, build #54 — pacote completo)

Esta build porta para o APK oficial, inteiro e de uma vez, tudo o que
foi testado e aprovado nos Dev Modes desde a build #53 — nada pela
metade, não só a última correção. A versão continua 1.0; o banco de
dados (100 mil títulos + bios) NÃO entra nesta build — ele vem sozinho
na próxima, testado à parte, como combinado.

- Busca estática de verdade ao adicionar: procurar um título e tocar
  em Adicionar não fecha mais a folha, não abre a ficha e não perde a
  pesquisa, o scroll nem os resultados. A linha vira "✓ No catálogo"
  na hora; tocar nela abre a prévia. Correção feita no próprio app
  (não desmonta mais a folha ao adicionar pela lista). A prévia e o
  cadastro manual continuam abrindo a ficha, como antes.
- Cartão dourado do TMDB no seletor de pôster/fundo: o painel grande
  para colar a chave não nasce mais no "Escolher imagem". No lugar
  dele, um cartão dourado em destaque, "Conectar TMDB" com a anotação
  "Conecte-se para ter mais pôsteres e fundos"; quem quiser toca e o
  painel completo abre ali mesmo. Depois de sincronizado, o cartão
  some sozinho. Em Ajustes, o painel continua inteiro, como antes.
- Classificação indicativa aparecendo sozinha após adicionar: ao
  adicionar um filme, série ou anime, o selo brasileiro (TMDB +
  JustWatch) é buscado em segundo plano e aparece no detalhe já
  aberto, segundos depois. Em lote, um só passe no fim. Sem rede,
  nada é carimbado — nunca vira "N/C" por falta de rede.
- Toque longo instantâneo: apagar, favoritar, marcar assistido e as
  demais linhas do balão de toque longo, e o "Remover do catálogo" da
  ficha, aplicam na hora, sem esperar o próximo refetch.
- Coleções pendentes só com ✓ e ✕: o ✓ aceita de verdade na hora —
  a coleção (filmografia ou saga) já nasce guardada em Filmografias
  ou em Minhas coleções, com o aviso certo, e não duplica no toque
  duplo. O ✎ saiu: renomear continua só pelo lápis pequeno do cartão
  guardado. A sugestão ✓ também salva em Minhas coleções na hora.
- Reset de verdade: ao apagar todos os dados, o app volta para o
  boas-vindas com a musiquinha tocando na hora, e depois do onboarding
  o menu já nasce em Filmes — sem passar por Ajustes e sem o pulo do
  indicador dourado deslizando pela barra. Correção feita no próprio
  app (a aba volta para Filmes no instante do reset).
- A animação em segredo na busca e o fim do flick do painel TMDB, que
  existiam só nos Dev Modes, agora vivem nas correções nativas acima
  (folha estática e cartão dourado do app) e não são mais remendos.

## [1.0] — 2026-12-08 / 2026-12-09

Versão estável da Lumière original e da Lumière Web.

### Novidades
- Catálogo pessoal de filmes, séries, animes e categorias opcionais.
- Lumière Web: cópia 1:1 da 1.0 para navegador, sem servidor.
- Busca em português por similaridade, sem depender do OMDb.
- Sinopses oficiais em português (TMDB/Wikipédia) e em inglês, sem
  tradução por IA.
- Sugestões fora da lista, clicáveis, com prévia e botão de adicionar.
- Bios de diretores, atores e atrizes clicáveis, mesmo fora do catálogo.

### Alterações
- Cache padrão de 100 MB (barrinha de 20 a 300 MB em Ajustes).
- Classificação etária com opção "Não mostrar" / "Desativado" em Ajustes.

### Bugs corrigidos
- Busca em português inconsistente e dependente do limite da chave
  compartilhada do OMDb.
- Ficha do filme travando nas anotações e sem Trailer/Imagens na Web.
- Microfone de busca e de notas com sessões competindo e piscando.
- Pôsteres das sugestões fora da lista gigantes na Web.
