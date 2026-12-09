# Lumière APK

Lumière — catálogo pessoal de filmes, séries e animes — como aplicativo
Android instalável (APK), gerado com [Capacitor](https://capacitorjs.com/).

**Não é Play Store.** O APK é publicado como **GitHub Release** no
repositório `daniel2mt/lumiere`, com o arquivo `.apk` anexado. O usuário
baixa e instala direto da página da release:

> **https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.0**
> (versão atual; para a mais recente: https://github.com/daniel2mt/lumiere/releases/latest)

## Arquitetura

```
web/            build estático da Lumière Web (index.html + assets/)
  └─> apk/scripts/sync-www.sh ── copia para ──> apk/www/
        └─> npx cap sync android ──> android/app/src/main/assets/public/
              └─> Gradle build ──> app-release-signed.apk
```

O app original da Lumière é fullstack: React + servidor Bun + SQLite
(Drizzle). **Um servidor Bun não roda dentro de um APK** — o Android não
executa Node/Bun embutido, e o app precisa funcionar offline, sem depender
de um servidor ligado.

Por isso o APK usa o **build estático já provado na Lumière Web**
(`web/index.html` + `assets/`): a camada local (`lumiere-local-v18.js`)
responde no próprio navegador/WebView às mesmas chamadas que antes iam
para o servidor (catálogo, coleções, ajustes e buscas) e guarda os dados
no aparelho. Nada do app foi reescrito: é o mesmo Lumière 1.0, empacotado
para rodar offline dentro do WebView do Capacitor.

- `capacitor.config.ts` — appId `app.lumiere.daniel`, nome `Lumière`,
  `webDir: www`, scheme Android `https`, plugin Camera.
- `version.json` — versão atual: **1.0.0** (versionCode 1), tag
  `lumiere-apk-v1.0.0`. Para uma nova versão, edite este arquivo; o
  workflow lê a tag daqui.
- `android/` — projeto Android nativo gerado por `npx cap add android`
  (Capacitor 8.6.3, Android Gradle Plugin 8.13.0, Gradle 8.14.3 via
  wrapper, JDK 17, compile/targetSdk 36, minSdk 24 — Android 7.0+).

### O que o APK NÃO faz (dependia do servidor)

Honestamente, sem solução inventada — estas funções da Lumière original
não existem no APK e ficam para a versão com servidor/APK futuro:

| Função | Motivo |
|---|---|
| Identificação de filme por foto/vídeo (IA) | Chamava um serviço de IA no servidor |
| Leitura de PDF / CBR / CBZ para extrair títulos | Processamento de arquivos no servidor |
| Backup automático no Google Drive | Integração de servidor com a API do Drive |

O que **funciona** no APK: todo o catálogo, listas, coleções, buscas,
filtros, notas, avaliações, backup local em TXT e o botão de câmera —
a câmera funciona pela captura nativa do WebView/Capacitor (foto tirada
na hora, sem identificação por IA).

## Gerar o APK (na nuvem, via GitHub Actions)

Nada é compilado nesta máquina: o build roda no GitHub Actions.

1. O código vai para o repositório `daniel2mt/lumiere`, com esta pasta
   como `apk/`, a Lumière Web como `web/` e o workflow em
   `.github/workflows/build-apk.yml` (raiz do repositório).
2. Um push na `main` que toque em `apk/**` ou `web/**` — ou um disparo
   manual em Actions > "Build APK Lumière" > Run workflow — inicia o build.
3. O workflow: instala Node 20, roda `npm ci` em `apk/`, sincroniza
   `www/` com `scripts/sync-www.sh`, roda `npx cap add android` +
   `npx cap sync android`, aplica os ícones com
   `scripts/apply-icons.sh`, compila o APK release com Gradle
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

## Como instalar o APK no celular

1. Abra no celular a página da release:
   **https://github.com/daniel2mt/lumiere/releases/tag/lumiere-apk-v1.0.0**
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
GitHub: procura a release mais recente cuja tag comece por
`lumiere-apk-v` (ex.: `lumiere-apk-v1.0.0`) e compara com a versão
instalada. Se houver versão maior, o app mostra o aviso e abre a página
da release no navegador para baixar o APK — a instalação continua sendo
manual, pelo arquivo baixado. (O endereço consultado é a API pública de
releases do GitHub, `api.github.com/repos/daniel2mt/lumiere/releases`.)

## Desenvolvimento local

```bash
cd apk
npm install            # instala as dependências (gera package-lock.json)
bash scripts/sync-www.sh   # copia web/ -> www/ e marca o build como APK
npx cap sync android       # copia www/ para o projeto Android
```

Pré-requisitos locais: Node 20+. O build Gradle completo exige JDK 17
e Android SDK — por isso ele roda no GitHub Actions, não nesta VM.
