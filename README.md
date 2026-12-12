# Lumière — versão 1.0.3

Catálogo pessoal de filmes, séries e animes: listas (assistir em breve,
assistidos, assistir um dia), nota pessoal de 0 a 10, notas curtas,
coleções, roleta, estatísticas, backup e modo offline.

> **Lumière** é "luz" em francês — e o sobrenome dos irmãos Lumière,
> inventores do cinema.

Frase de abertura: *"Sua coleção começa aqui, organizada do seu jeito."*

## O que tem na 1.0.3

- Abas Filmes, Séries, Animes e categorias opcionais (novelas e doramas,
  curtas, animação, documentários, reality, stand-up, infantil).
- Banco de dados opcional de 104.070 títulos + 20.077 bios, lido pelo
  servidor (nada baixa no aparelho): etapa própria na primeira
  abertura, balão para quem já usa e cartão "Banco de dados" em
  Ajustes para ativar/desativar. O diagnóstico fica escondido atrás
  do botão "Analisar banco de dados", no fim do cartão, e só abre
  se você clicar: no original ele diz a verdade do servidor — o
  banco fica no servidor, nada baixa neste aparelho.
- Cadastro manual livre: qualquer nome e ano, sempre entra e nada é
  preenchido sozinho depois (sem classificação chutada). Sem internet
  de verdade a busca do banco espera a conexão voltar e o manual
  continua aberto na tela; no offline forçado com o banco ativado, a
  busca consulta o servidor.
- Busca com sugestões ao vivo, tolerância a erros de digitação, ano ao lado
  de cada título e identificação por câmera (foto ou vídeo curto, ao vivo
  ou envio local) — tudo numa única câmera na busca.
- Importação em massa colando uma lista ou enviando arquivo (TXT, PDF, CBR,
  CBZ), com revisão antes de adicionar.
- Detalhe com pôster e fundo (backdrop) trocáveis, trailer, notas por site
  (IMDb, Metacritic, Rotten Tomatoes, Letterboxd, TMDB, Trakt, MyAnimeList,
  AniList, Kitsu e outros conforme a aba), classificação indicativa
  brasileira, temporadas e episódios para séries.
- Coleções e filmografias automáticas (a partir de 3 títulos; com 2, o app
  pergunta antes), roleta única, favoritos e estatísticas. Editar uma
  coleção é pelo lápis (renomear e adicionar pelo "+", sem painel de
  montar separado); Pasta com capa 2x2 e nome legível, Carrossel com
  degradê clicável e Lista como antes. A exibição das coleções
  (Lista, Pasta ou Carrossel, e o tamanho P, M ou G) fica num botão
  único, "Exibição", sem controle duplicado.
- Backup na pasta `Lumiere Backup` (TXT + dados completos), com opção de
  backup em nuvem (Google Drive) e backup automático diário.
- Temas (Luz de Projetor, Cortina Vermelha, Azul Meia-Noite e outros),
  modos claro/escuro/sistema, e opção "Redefinir o app" em Ajustes.
- O app abre vazio, na tela de boas-vindas, sem nenhum filme de exemplo.

## Estrutura

```
client/            # React 19 + Tailwind — interface do app
  src/App.tsx      # telas e fluxos principais
  src/api.ts       # chamadas às ações do servidor
  src/theme.css    # temas e estilos
  src/assets/      # ícone do Lumière (jpg + recorte png)
server/            # ações do servidor (TypeScript + Bun)
  src/actions.ts   # busca, detalhe, backup, TMDB/Fanart, etc.
  src/schema.ts    # esquema do banco (Drizzle)
drizzle/           # migrações SQL do banco SQLite
```

## Como rodar

Este código nasceu como um espaço TypeScript no Muse e roda no runtime
dele: o cliente é React e o servidor usa ações do servidor com banco
SQLite (Drizzle). Requisitos declarados em `package.json`:

- Bun 1.3.10 (`packageManager: bun@1.3.10`)
- Dependências: React 19, Drizzle ORM, TanStack Query, Recharts, Zod,
  Lucide e `@hatch/space-sdk` (dependência do runtime Muse).

```bash
bun install
bun run build        # compila servidor + cliente
bun run typecheck    # checagem de tipos (cliente + servidor)
```

> Fora do runtime Muse, o app não sobe sozinho como está: ele depende do
> `@hatch/space-sdk` e do banco gerenciado pelo espaço. O repositório
> guarda o código-fonte da versão 1.0.3; a versão web "viva" é o artefato
> no Muse e a versão móvel prevista é um APK via Capacitor.

## Chaves de API — cada usuário usa a sua

- **TMDB** e **Fanart.tv** só respondem com uma chave pessoal. A chave é
  salva **somente no aparelho de cada usuário**, em Ajustes → Fontes de
  imagens, e **nunca vai para o código nem para este repositório**.
- Sem chave salva, o app continua funcionando com as fontes sem chave
  (TVMaze, AniList, OMDb) e sem os extras do TMDB/Fanart.tv.
- Não compartilhe sua chave: outras pessoas usariam a sua cota e ela
  poderia ser bloqueada.

## Privacidade

Nenhum dado pessoal está neste repositório: nem catálogo, nem notas, nem
avaliações, nem chaves. Cada instalação começa vazia e os dados ficam com
quem usa o app ("seus dados são seus" — exportação completa em backup).

## GitHub Pages

O GitHub Pages serve apenas arquivos estáticos. O Lumière 1.0.3 é um app
fullstack (servidor + SQLite), então **o Pages não executa o app vivo**:
a URL `https://daniel2mt.github.io/lumiere` (quando o Pages estiver ativo
neste repositório) serve a página do repositório, não o aplicativo. Para
usar o app no celular, o caminho previsto é o APK (Capacitor) e, no
iPhone, abrir o link da versão web e adicionar à tela inicial.

## Versionamento

- `1.0` — primeira versão estável.
- `1.0.1` — etapa do banco na abertura, manual livre guardado no
  servidor, diagnóstico honesto e offline sem promessa falsa.
- `1.0.2` — Coleções corrigidas: lápis com "+" (sem montar separado),
  Pasta 2x2, Carrossel clicável, OK/X sem travar.
- `1.0.3` — Diagnóstico do banco atrás do botão "Analisar banco de
  dados" e "Exibição" único nas Coleções (dev69).
- Correções pequenas: `1.0.1`, `1.0.2`, `1.0.3`…; mudanças maiores: `1.1`, `1.2`…
- A contagem de versões só começa depois da chegada dos bancos de dados
  locais (índice de títulos e bios), conforme combinado.
