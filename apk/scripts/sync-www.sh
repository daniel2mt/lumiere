#!/usr/bin/env bash
# sync-www.sh — constrói apk/www/ a partir do dist da Lumière ORIGINAL
# (nunca da Web) + a camada local do APK.
#
# Uso:
#   bash scripts/sync-www.sh
#   LUMIERE_DIST_DIR=/caminho/do/dist bash scripts/sync-www.sh
#
# Fonte (nesta máquina): ~/workspace/ts-spaces/lumiere/client/dist/
# Fonte (no repositório): ../client/dist/  (irmão de apk/ na raiz do repo)
#
# O que ele faz:
#   1. copia o dist original inteiro para apk/www/ (index.html + assets);
#   2. gera www/assets/lumiere-local-apk.js a partir da camada local da
#      Web (só o transporte) + os acréscimos nativos do APK
#      (scripts/build-apk-layer.js);
#   3. gera www/assets/vendor/ com pdf.js, JSZip e o unrar enrolado
#      (scripts/build-vendor.js);
#   4. marca o index.html copiado como build de APK
#      (window.__LUMIERE_APK__ = true) e carrega a camada local antes
#      do bundle do app (módulo, adiado — a camada clássica roda antes).
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="${LUMIERE_DIST_DIR:-}"

if [ -z "$DIST_DIR" ]; then
  if [ -d "$APK_DIR/../client/dist" ]; then
    DIST_DIR="$APK_DIR/../client/dist"
  elif [ -d "$HOME/workspace/ts-spaces/lumiere/client/dist" ]; then
    DIST_DIR="$HOME/workspace/ts-spaces/lumiere/client/dist"
  else
    echo "ERRO: dist da Lumière original não encontrado." >&2
    echo "Defina LUMIERE_DIST_DIR ou coloque o dist em ../client/dist/." >&2
    exit 1
  fi
fi

WWW_DIR="$APK_DIR/www"

echo "Origem (original): $DIST_DIR"
echo "Destino: $WWW_DIR"

rm -rf "$WWW_DIR"
mkdir -p "$WWW_DIR"

cp "$DIST_DIR/index.html" "$WWW_DIR/index.html"
cp -r "$DIST_DIR/assets" "$WWW_DIR/assets"

# Camada local do APK (transporte + acréscimos nativos).
node "$APK_DIR/scripts/build-apk-layer.js"

# Bibliotecas locais para leitura de arquivos (PDF / CBZ / CBR).
node "$APK_DIR/scripts/build-vendor.js"

# Marca o build como APK e carrega a camada local antes do app.
if ! grep -q '__LUMIERE_APK__' "$WWW_DIR/index.html"; then
  if grep -q '</body>' "$WWW_DIR/index.html"; then
    sed -i 's|</body>|<script>window.__LUMIERE_APK__=true;</script>\n<script src="./assets/lumiere-local-apk.js"></script>\n</body>|' "$WWW_DIR/index.html"
  else
    echo "ERRO: index.html copiado não tem </body>." >&2
    exit 1
  fi
fi

# Verificações — o build não segue se faltar algo.
for f in index.html assets/lumiere-local-apk.js assets/vendor/pdf.js assets/vendor/pdf.worker.js assets/vendor/jszip.min.js assets/vendor/unrar.js; do
  if [ ! -f "$WWW_DIR/$f" ]; then
    echo "ERRO: arquivo esperado não existe após a cópia: $WWW_DIR/$f" >&2
    exit 1
  fi
done
# O bundle do app é o do dist original (nome com hash, ex. index-*.js).
if ! ls "$WWW_DIR/assets"/index-*.js >/dev/null 2>&1; then
  echo "ERRO: bundle do app original (assets/index-*.js) não encontrado em $WWW_DIR/assets/." >&2
  exit 1
fi
if grep -q 'lumiere-app-v\|lumiere-local-v' "$WWW_DIR/index.html"; then
  echo "ERRO: index.html ainda referencia arquivos da Web." >&2
  exit 1
fi

echo "www/ sincronizado OK a partir da original ($(du -sh "$WWW_DIR" | cut -f1))."
