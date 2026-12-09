#!/usr/bin/env bash
# apply-icons.sh — aplica os ícones do Daniel ao projeto Android gerado
# por `npx cap add android`.
#
# Fontes, nesta ordem:
#   1. apk/assets/icons/ — os cortes exatos do Daniel, versionados no repo:
#      lumiere-icon-512.png (launcher), lumiere-icon-adaptive-foreground-432.png
#      e lumiere-icon-adaptive-background-432.png (adaptativo). O desenho
#      fica dentro do círculo seguro de 66dp porque os cortes já foram
#      feitos assim.
#   2. client/src/assets/lumiere-icon-cut.png (ou o recorte da web,
#      web/assets/lumiere-icon-cut-h7658ggg.png) — o recorte do Daniel,
#      composto sobre o preto #0E0E11.
#
# Se nenhuma fonte existir, o script FALHA (exit 1). O bug que fez o APK
# sair com o ícone genérico do Capacitor era este script sair com exit 0
# e só um aviso quando não achava os arquivos: os nomes procurados
# (lumiere-icon-512.png etc.) não existiam em client/src/assets/ nem em
# web/assets/ no repositório, então o CI mantinha os ícones padrão em
# silêncio. Nunca mais embarcar ícone genérico sem erro visível.
#
# Uso: bash scripts/apply-icons.sh   (a partir de apk/, após `cap add android`)
# Usa ImageMagick (`convert`) quando disponível (runners ubuntu do GitHub
# Actions) e Python+PIL como alternativa.
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$APK_DIR/.." && pwd)"
RES="$APK_DIR/android/app/src/main/res"
BLACK='#0E0E11'

have_convert() { command -v convert >/dev/null 2>&1; }

# resize_exact <origem> <tamanho> <destino> — quadrado exato (origem já é quadrada).
resize_exact() {
  if have_convert; then
    convert "$1" -resize "${2}x${2}" "$3"
  else
    python3 - "$1" "$2" "$3" <<'PYEOF'
import sys
from PIL import Image
src, size, dst = sys.argv[1], int(sys.argv[2]), sys.argv[3]
im = Image.open(src).convert('RGBA')
im = im.resize((size, size), Image.LANCZOS)
im.save(dst)
PYEOF
  fi
}

# fit_on <origem> <tamanho> <fundo: none|#hex> <destino> — encaixa sem
# distorcer, centralizado num quadrado do tamanho pedido.
fit_on() {
  if have_convert; then
    convert "$1" -resize "${2}x${2}" -background "$3" -gravity center -extent "${2}x${2}" "$4"
  else
    python3 - "$1" "$2" "$3" "$4" <<'PYEOF'
import sys
from PIL import Image
src, size, bg, dst = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
im = Image.open(src).convert('RGBA')
im.thumbnail((size, size), Image.LANCZOS)
canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0) if bg == 'none' else bg)
canvas.paste(im, ((size - im.width) // 2, (size - im.height) // 2), im)
canvas.save(dst)
PYEOF
  fi
}

# solid <tamanho> <cor> <destino> — quadrado de cor sólida.
solid() {
  if have_convert; then
    convert -size "${1}x${1}" "xc:$2" "$3"
  else
    python3 - "$1" "$2" "$3" <<'PYEOF'
import sys
from PIL import Image
size, color, dst = int(sys.argv[1]), sys.argv[2], sys.argv[3]
Image.new('RGB', (size, size), color).save(dst)
PYEOF
  fi
}

# --- escolhe a fonte ---
MODE=""
ICON512=""; FG=""; BG=""
if [ -f "$APK_DIR/assets/icons/lumiere-icon-512.png" ] \
  && [ -f "$APK_DIR/assets/icons/lumiere-icon-adaptive-foreground-432.png" ] \
  && [ -f "$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png" ]; then
  MODE="vendored"
  ICON512="$APK_DIR/assets/icons/lumiere-icon-512.png"
  FG="$APK_DIR/assets/icons/lumiere-icon-adaptive-foreground-432.png"
  BG="$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png"
else
  CUT=""
  for p in "$REPO_DIR/client/src/assets/lumiere-icon-cut.png" \
           "$REPO_DIR/web/assets/lumiere-icon-cut-h7658ggg.png"; do
    [ -f "$p" ] && { CUT="$p"; break; }
  done
  if [ -n "$CUT" ]; then
    MODE="cutout"
  else
    echo "ERRO: nenhum ícone do Daniel encontrado (nem apk/assets/icons/, nem client/src/assets/lumiere-icon-cut.png, nem web/assets/lumiere-icon-cut-h7658ggg.png). Abortando para não embarcar o ícone genérico do Capacitor." >&2
    exit 1
  fi
fi

# Densidades: tamanho do ícone / tamanho do adaptive (foreground/background).
for spec in "mdpi 48 108" "hdpi 72 162" "xhdpi 96 216" "xxhdpi 144 324" "xxxhdpi 192 432"; do
  set -- $spec
  d="$1"; icon="$2"; adapt="$3"
  if [ "$MODE" = "vendored" ]; then
    resize_exact "$ICON512" "$icon" "$RES/mipmap-$d/ic_launcher.png"
    resize_exact "$ICON512" "$icon" "$RES/mipmap-$d/ic_launcher_round.png"
    resize_exact "$FG" "$adapt" "$RES/mipmap-$d/ic_launcher_foreground.png"
    resize_exact "$BG" "$adapt" "$RES/mipmap-$d/ic_launcher_background.png"
  else
    fit_on "$CUT" "$icon" "$BLACK" "$RES/mipmap-$d/ic_launcher.png"
    fit_on "$CUT" "$icon" "$BLACK" "$RES/mipmap-$d/ic_launcher_round.png"
    fit_on "$CUT" "$adapt" "none" "$RES/mipmap-$d/ic_launcher_foreground.png"
    solid "$adapt" "$BLACK" "$RES/mipmap-$d/ic_launcher_background.png"
  fi
done

# Garante que o adaptive icon use o background do Daniel, não uma cor.
for xml in "$RES/mipmap-anydpi-v26/ic_launcher.xml" "$RES/mipmap-anydpi-v26/ic_launcher_round.xml"; do
  [ -f "$xml" ] || continue
  if grep -q 'ic_launcher_background' "$xml"; then
    : # já aponta para @mipmap/ic_launcher_background
  else
    sed -i 's|android:drawable="@color/ic_launcher_background"|android:drawable="@mipmap/ic_launcher_background"|' "$xml"
  fi
done

echo "Ícones do Daniel aplicados em $RES (fonte: $MODE)."
