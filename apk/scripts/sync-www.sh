#!/usr/bin/env bash
# sync-www.sh — copia o build estático da Lumière Web para apk/www/
# e marca o index.html copiado como build de APK.
#
# Uso:
#   bash scripts/sync-www.sh            # usa ../web/ se existir, senão o caminho local
#   LUMIERE_WEB_DIR=/caminho/da/web bash scripts/sync-www.sh
#
# Origem (nesta máquina): ~/workspace/ts-spaces/lumiere-web/
# Origem (no repositório): ../web/  (irmão de apk/ na raiz do repo)
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="${LUMIERE_WEB_DIR:-}"

if [ -z "$WEB_DIR" ]; then
  if [ -d "$APK_DIR/../web" ]; then
    WEB_DIR="$APK_DIR/../web"
  elif [ -d "$HOME/workspace/ts-spaces/lumiere-web" ]; then
    WEB_DIR="$HOME/workspace/ts-spaces/lumiere-web"
  else
    echo "ERRO: diretório da Lumière Web não encontrado." >&2
    echo "Defina LUMIERE_WEB_DIR ou coloque a web em ../web/." >&2
    exit 1
  fi
fi

WWW_DIR="$APK_DIR/www"

echo "Origem: $WEB_DIR"
echo "Destino: $WWW_DIR"

rm -rf "$WWW_DIR"
mkdir -p "$WWW_DIR"

cp "$WEB_DIR/index.html" "$WWW_DIR/index.html"
cp -r "$WEB_DIR/assets" "$WWW_DIR/assets"

# Marca o build como APK, para o app saber que roda dentro do Capacitor
# (ex.: esconder o que só faz sentido na web, usar plugins nativos).
if ! grep -q '__LUMIERE_APK__' "$WWW_DIR/index.html"; then
  # Insere antes de </head> se existir, senão no início do arquivo.
  if grep -q '</head>' "$WWW_DIR/index.html"; then
    sed -i 's|</head>|<script>window.__LUMIERE_APK__=true;</script>\n</head>|' "$WWW_DIR/index.html"
  else
    sed -i '1i <script>window.__LUMIERE_APK__=true;</script>' "$WWW_DIR/index.html"
  fi
fi

# Verificações — o build não segue se faltar algo.
for f in index.html assets/lumiere-app-v18.js assets/lumiere-local-v18.js assets/lumiere-app-v18.css; do
  if [ ! -f "$WWW_DIR/$f" ]; then
    echo "ERRO: arquivo esperado não existe após a cópia: $WWW_DIR/$f" >&2
    exit 1
  fi
done

echo "www/ sincronizado OK ($(du -sh "$WWW_DIR" | cut -f1))."
