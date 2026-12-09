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

## Lumière APK 1.0 — 2026-12-09

Primeira versão do APK (Capacitor), publicada como GitHub Release com o
arquivo `.apk` anexado. Não é Play Store.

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
- A base do APK passou a ser o dist da Lumière original (1:1): as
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

### Bugs corrigidos
- O APK instalado mostrava o ícone da tela de boas-vindas (o recorte)
  em vez do primeiro ícone original do Daniel: o build 8 usava o
  recorte como foreground em tamanho cheio, e o foreground vendado
  depois era o quadrado preto inteiro, que o launcher corta errado
  fora da área segura de 66dp. Agora o foreground é sempre o símbolo
  recortado, composto no centro dentro da área segura (264px a 432px),
  sobre o fundo preto #0E0E11; o ícone legado/redondo continua sendo
  o original 512. Verificado com as máscaras de círculo e squircle.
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
