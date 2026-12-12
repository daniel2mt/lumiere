# Lumière APK

Lumière — catálogo pessoal de filmes, séries e animes — como aplicativo
Android instalável (APK), gerado com [Capacitor](https://capacitorjs.com/).

**Não é Play Store.** O APK é publicado como **GitHub Release** no
repositório `daniel2mt/lumiere`, com o arquivo `.apk` anexado. O usuário
baixa e instala direto da página da release:

> **https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.2**
> (versão atual; para a mais recente: https://github.com/daniel2mt/lumiere/releases/latest)

## Arquitetura — 1:1 com a Lumière original

```
Lumière original (client/dist) ── cópia ──> apk/www/
  + camada local do APK (transporte + recursos nativos)
  + bibliotecas locais (PDF / CBZ / CBR)
        └─> npx cap sync android ──> android/app/src/main/assets/public/
              └─> Gradle build ──> app-release-signed.apk
```

O app original da Lumière é fullstack: React + servidor Bun + SQLite
(Drizzle). **Um servidor Bun não roda dentro de um APK** — o Android não
executa Node/Bun embutido, e o app precisa funcionar offline, sem depender
de um servidor ligado.

Por isso o APK usa o **build da Lumière original, 1:1** (`client/dist`,
nunca a Web): o mesmo app, com as sugestões fora da lista clicáveis, a
prévia com diretor/ator/atriz clicáveis e bios, o "Buscar atualização" e
todo o resto. A única diferença é o transporte: uma camada local
(`www/assets/lumiere-local-apk.js`, gerada por
`scripts/build-apk-layer.js` a partir da camada de transporte da Web +
`scripts/apk-layer-extra.js`) responde no próprio WebView às mesmas
chamadas que antes iam para o servidor (catálogo, coleções, ajustes e
buscas) e guarda os dados no aparelho. **Nada do app foi reescrito.**

- `capacitor.config.ts` — appId `app.lumiere.daniel`, nome `Lumière`,
  `webDir: www`, scheme Android `https`, plugin Camera.
- `version.json` — versão atual: **1.0.2** (versionCode 3), tag
  `lumiere-apk-v1.0.2`. Para uma nova versão, edite este arquivo; o
  workflow lê a tag daqui.
- `assets/db/` — pacotes do banco de dados local opcional
  (`lumiere-db-v1-*.json`: filmes, séries+novelas+dramas, anime e
  bios, com manifesto de contagens e hashes), gerados por
  `scripts/build-lumiere-db.js` a partir dos JSONL canônicos de
  `data/` na raiz do repositório. No CI, `scripts/build-apk-layer.js`
  confere o manifesto e copia os pacotes para `www/assets/db/`
  (gerado, fora do Git) antes do `cap sync`. Dataset atual:
  `lumiere-db-v1-101884+108`, 104.070 títulos e 20.077 bios.
  O pacote de bios (~10 MB) vive no repositório em três partes
  (`lumiere-db-v1-bios.json.part1` a `.part3`, limite de tamanho do
  push) e o build o remonta byte a byte, conferindo o hash do
  manifesto antes de copiar para `www/assets/db/`.
- `www/` — o dist original vai **versionado** (ele não pode ser refeito
  no GitHub Actions). Só a camada local e os vendors são gerados no CI
  (`node scripts/build-apk-layer.js` + `node scripts/build-vendor.js`).
- `android/` — projeto Android nativo gerado por `npx cap add android`
  (Capacitor 8.6.3, Android Gradle Plugin 8.13.0, Gradle 8.14.3 via
  wrapper, JDK 17, compile/targetSdk 36, minSdk 24 — Android 7.0+).
  O manifesto recebe as permissões de câmera, de microfone
  (`RECORD_AUDIO`, para o reconhecimento de voz nativo) e de estado
  da rede (`ACCESS_NETWORK_STATE`, plugin `@capacitor/network` da
  detecção offline) e o retorno do OAuth do Drive via
  `scripts/apply-android-manifest.sh` (o `android/` não é
  versionado e nasce sem eles). O `MainActivity` oficial, com o
  callback próprio do botão voltar (1.0.1), é versionado em
  `scripts/MainActivity.java` e instalado no projeto gerado por
  `scripts/apply-main-activity.sh` — no CI, depois do `cap sync` e
  antes do build Gradle.

### Buracos do servidor, preenchidos com recursos nativos

A Lumière original precisava do servidor para três coisas. No APK elas
existem de novo, sem servidor, com recursos do próprio aparelho:

| Função na original | No APK (nativo) |
|---|---|
| Identificação de filme por foto/vídeo (IA do servidor) | Chamada direta do aparelho à API do Google Gemini, com a **chave gratuita do próprio usuário** (Google AI Studio), guardada só no aparelho em Ajustes → "Identificação por foto e vídeo (APK)". Sem ela, o app avisa — não finge que identificou. A câmera tira a foto/vídeo no aparelho e as imagens são apagadas depois da busca, como na original. |
| Leitura de PDF / CBR / CBZ / EPUB para extrair títulos | Bibliotecas locais dentro do APK: pdf.js (PDF), JSZip (CBZ/EPUB) e unrar-js enrolado (CBR). O texto é classificado em filme/série/anime e as páginas em imagem passam por OCR — com a mesma chave do Gemini; sem ela, vale a leitura das linhas "Nome (ano)". O arquivo nunca é guardado: só os títulos entram. |
| Backup automático no Google Drive | **Desativado temporariamente** (2026-12-09): o login do Google continua devolvendo erro 400 no aparelho, mesmo com o redirect reverso do client ID e o login no navegador do sistema. A opção some dos Ajustes e o destino volta para o backup offline; o código e o ID de cliente OAuth embutido ficam guardados para ligar de novo quando o erro 400 estiver resolvido. |

O que **funciona** no APK: todo o catálogo, listas, coleções, buscas,
filtros, notas, avaliações, backup local em TXT e JSON, câmera com
identificação, leitura de arquivos, microfone de busca e de notas
(reconhecimento de voz nativo do Android, sem chave), trailer com
checagem dupla e abas Imagens/Vídeo no detalhe (com a chave do TMDB;
sem ela, trailer oficial pelo Wikidata e imagens da Wikipédia) e as
sugestões fora da lista da original. O backup no Google Drive está
desativado temporariamente (erro 400 no login do Google) — ver a
tabela acima.

### Para ativar os recursos nativos (só o usuário, no aparelho)

1. **Chave do Google Gemini** (gratuita, Google AI Studio) → colar em
   Ajustes → "Identificação por foto e vídeo (APK)". Ativa a
   identificação por foto/vídeo e a classificação/OCR dos arquivos.
   Nada disso vai para o GitHub ou para o chat — igual ao modelo da
   chave do TMDB, cada chave fica só no aparelho de quem usa.
2. **Google Drive** → desativado temporariamente (erro 400 no login
   do Google): a opção não aparece em Ajustes → Backup. O código e o
   ID de cliente OAuth embutido ficam guardados para ligar de novo
   quando o erro estiver resolvido.
3. **Backup offline** → não pede pasta: o WebView do Android não abre o
   seletor de pasta, então os arquivos vão direto para
   Documentos/Lumiere Backup (`catalogo.txt`, `backup-completo.json`,
   `info.txt`). Ao terminar, o app mostra um aviso fixo com o caminho
   completo e um botão para compartilhar o backup, e os Ajustes passam
   a mostrar a linha do último backup offline.

Sem a chave do Gemini, o app funciona normalmente — só a identificação
por foto/vídeo e a classificação/OCR dos arquivos pedem a configuração.

## Gerar o APK (na nuvem, via GitHub Actions)

Nada é compilado nesta máquina: o build roda no GitHub Actions.

1. O código vai para o repositório `daniel2mt/lumiere`, com esta pasta
   como `apk/`, a Lumière Web como `web/` e o workflow em
   `.github/workflows/build-apk.yml` (raiz do repositório).
2. Um push na `main` que toque em `apk/**` ou `web/**` — ou um disparo
   manual em Actions > "Build APK Lumière" > Run workflow — inicia o build.
3. O workflow: instala Node 20, roda `npm ci` em `apk/`, gera a camada
   local e os vendors (`node scripts/build-apk-layer.js` +
   `node scripts/build-vendor.js`) e roda os testes da camada
   (`node scripts/test-apk-layer.js`), roda `npx cap add android` +
   `npx cap sync android`, aplica o manifesto
   (`scripts/apply-android-manifest.sh`) e os ícones
   (`scripts/apply-icons.sh`), compila o APK release com Gradle
   (setup-gradle 8.14.3, sem wrapper no repo), assina
   com `zipalign` + `apksigner` e cria a **GitHub Release com a tag de
   `version.json`** (ex.: `lumiere-apk-v1.0.0`) **com o APK anexado**.
4. O APK também fica disponível como artifact do workflow (Actions > run).

### Segredos do GitHub (obrigatórios)

Em `daniel2mt/lumiere` > Settings > Secrets and variables > Actions >
New repository secret:

| Segredo | Valor |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Conteúdo de `keystore/lumiere-release.keystore.b64` |
| `KEYSTORE_PASSWORD` | Senha do keystore (ver `keystore/PASSWORDS.txt`) |
| `KEY_ALIAS` | `lumiere` |
| `KEY_PASSWORD` | Senha da chave (igual à do keystore; ver `keystore/PASSWORDS.txt`) |

O keystore (`keystore/lumiere-release.keystore`) e as senhas
(`keystore/PASSWORDS.txt`) **nunca entram no repositório** — estão no
`.gitignore` (`*.keystore`, `keystore/`). Guarde cópia deles fora do
GitHub: sem o mesmo keystore, não dá para atualizar o app instalado —
seria preciso desinstalar e instalar de novo, perdendo os dados locais.

> Nota: o keystore foi gerado com `openssl` (não havia Java/keytool
> nesta VM). O PKCS12 do openssl usa **uma só senha** para o arquivo e
> para a chave, por isso `KEYSTORE_PASSWORD` e `KEY_PASSWORD` são iguais
> aqui. Alias: `lumiere`, RSA 2048, certificado autoassinado válido por
> 25 anos, DN `/CN=Lumiere/O=Daniel/C=BR`.

## Patch notes

Toda atualização da Lumière ganha patch notes no próprio GitHub, no
arquivo `CHANGELOG.md` da raiz do repositório — regra combinada a
partir do momento em que os bancos de dados locais forem colocados.
Cada entrada mostra a versão, o que mudou, o que foi alterado e qual
bug foi corrigido. As releases do APK usam esse arquivo como corpo da
release. Ao lançar uma versão nova: edite `apk/version.json`, adicione
a entrada no `CHANGELOG.md` e faça o push — o workflow cria a release
com as patch notes e o APK anexado.

**Contagem de versões (a partir da 1.0 com o banco, 2026-12-11):**
esta entrada do banco continua **1.0** (tag `lumiere-apk-v1.0.0`,
versionCode 1). Da próxima atualização em diante, a versão sobe a
cada lançamento — correção pequena vira **1.0.1**, **1.0.2**…;
mudança maior vira **1.1**, **1.2**… — e os três lugares mudam
**juntos**, sempre:

1. `apk/version.json`: `tag` (`lumiere-apk-v1.0.1`), `version`
   (`1.0.1`) e `versionCode` (sobe de 1 em 1: 2, 3, 4…) — o workflow
   usa a tag para a release e o versionCode/versionName para o APK;
2. `APP_VERSION` em `apk/scripts/lumiere-local-v19.js` (hoje
   `"1.0"`), para o mesmo número da nova versão — é com ele que o
   "Buscar atualização" compara a tag da release mais nova;
3. a entrada nova no `CHANGELOG.md`, com a versão no título.

Reutilizar a mesma tag/versão (como foi feito nas builds
intermediárias da 1.0) **não** é detectado pelo "Buscar
atualização" — por isso, daqui em diante, cada atualização ganha
número novo.

## Como instalar o APK no celular

1. Abra no celular a página da release:
   **https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.2**
   (ou `/releases/latest` para a versão mais recente).
2. Toque em `app-release-signed.apk` para baixar.
3. Abra o arquivo baixado e toque em **Instalar**. O Android vai pedir
   para permitir a instalação de fontes desconhecidas (é o navegador ou
   o gerenciador de arquivos pedindo) — permita só para essa instalação.
4. Para **atualizar**: baixe o APK da release nova e instale por cima —
   não desinstale o antigo, senão os dados do catálogo se perdem.
   Atualizações só funcionam por cima quando assinadas com o mesmo
   keystore (por isso ele é guardado com tanto cuidado).

## "Buscar atualização" (dentro do app)

O app verifica novas versões consultando as releases do repositório no
GitHub: procura a release mais recente cuja tag seja
`lumiere-apk-vX.Y.Z` (ex.: `lumiere-apk-v1.0.1`) e compara esse
número, parte a parte, com o `APP_VERSION` embutido no app (hoje
`1.0.1`, igual à tag `v1.0.1` atual). Se a tag for maior, há
atualização; o link de download é o arquivo `.apk` da release.
É por isso que a contagem acima precisa subir a cada lançamento:
sem número novo na tag, o botão não tem o que detectar. Se houver versão maior, o app mostra o aviso e abre a página
da release no navegador para baixar o APK — a instalação continua sendo
manual, pelo arquivo baixado. (O endereço consultado é a API pública de
releases do GitHub, `api.github.com/repos/daniel2mt/lumiere/releases`.)
A verificação automática ao abrir o app (no máximo 1x por dia, só com
internet, silenciosa sem novidade) é a da própria Lumière original.

## Desenvolvimento local

```bash
cd apk
npm install            # instala as dependências (gera package-lock.json)
bash scripts/sync-www.sh   # copia o dist original -> www/ e gera camada + vendors
node scripts/test-apk-layer.js  # testes da camada (sem navegador)
npx cap sync android       # copia www/ para o projeto Android
bash scripts/apply-android-manifest.sh  # câmera + retorno OAuth no manifesto
```

Pré-requisitos locais: Node 20+. O build Gradle completo exige JDK 17
e Android SDK — por isso ele roda no GitHub Actions, não nesta VM.
