#!/usr/bin/env bash
# apply-icons.sh — aplica os ícones do Daniel ao projeto Android gerado
# por `npx cap add android`, usando os arquivos de ícone que JÁ estão no
# repositório (client/src/assets/ e web/assets/), sem precisar versionar
# PNGs dentro de apk/android/.
#
# Uso: bash scripts/apply-icons.sh   (a partir de apk/, após `cap add android`)
# Requer ImageMagick (`convert`), presente nos runners ubuntu do GitHub Actions.
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$APK_DIR/.." && pwd)"
RES="$APK_DIR/android/app/src/main/res"

# Origem dos ícones (primeiro lugar onde existir, nesta ordem).
find_icon() {
  for p in "$REPO_DIR/client/src/assets/$1" "$REPO_DIR/web/assets/$1" "$HOME/workspace/ts-spaces/lumiere/client/src/assets/$1"; do
    [ -f "$p" ] && { echo "$p"; return 0; }
  done
  return 1
}

ICON512="$(find_icon lumiere-icon-512.png || true)"
FG="$(find_icon lumiere-icon-adaptive-foreground-432.png || true)"
BG="$(find_icon lumiere-icon-adaptive-background-432.png || true)"
# Fallback: o recorte usado na web também serve como foreground.
[ -n "$FG" ] || FG="$(find_icon lumiere-icon-cut.png || true)"

if [ -z "$ICON512" ] || [ -z "$FG" ] || [ -z "$BG" ]; then
  echo "AVISO: ícones do Daniel não encontrados; mantendo os ícones padrão do Capacitor." >&2
  exit 0
fi

command -v convert >/dev/null 2>&1 || { echo "AVISO: ImageMagick (convert) ausente; ícones padrão mantidos." >&2; exit 0; }

# Densidades: tamanho do ícone / tamanho do adaptive (foreground/background).
for spec in "mdpi 48 108" "hdpi 72 162" "xhdpi 96 216" "xxhdpi 144 324" "xxxhdpi 192 432"; do
  set -- $spec
  d="$1"; icon="$2"; adapt="$3"
  convert "$ICON512" -resize "${icon}x${icon}" "$RES/mipmap-$d/ic_launcher.png"
  convert "$ICON512" -resize "${icon}x${icon}" "$RES/mipmap-$d/ic_launcher_round.png"
  convert "$FG" -resize "${adapt}x${adapt}" "$RES/mipmap-$d/ic_launcher_foreground.png"
  convert "$BG" -resize "${adapt}x${adapt}" "$RES/mipmap-$d/ic_launcher_background.png"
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

echo "Ícones do Daniel aplicados em $RES."
