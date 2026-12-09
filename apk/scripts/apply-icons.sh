#!/usr/bin/env bash
# apply-icons.sh — aplica os ícones do Daniel ao projeto Android gerado
# por `npx cap add android`.
#
# Regra do ícone (Android adaptativo): o foreground NÃO pode ser o
# quadrado preto inteiro da imagem original. O launcher corta o
# foreground para a máscara (círculo, squircle) e só garante visível o
# centro de 66dp dos 108dp — o conteúdo fora dessa área segura é
# cortado. Por isso o foreground é sempre o símbolo RECORTADO
# (lumiere-icon-cut.png, com fundo transparente) composto no centro,
# com a caixa do símbolo cabendo nos 66dp da área segura (264px a
# 432px), sobre o fundo preto #0E0E11. O ícone legado/redondo usa o
# original 512 (quadrado preto com o símbolo dentro). O bug que fez o
# APK instalado mostrar o ícone da tela de boas-vindas (o recorte) em
# vez do original: o build 8 usava o recorte como foreground em
# tamanho cheio, e o foreground vendado depois era o quadrado preto
# inteiro, que o launcher cortava errado.
#
# Fontes, nesta ordem:
#   1. apk/assets/icons/lumiere-icon-512.png — original, para o ícone
#      legado/redondo; apk/assets/icons/lumiere-icon-adaptive-
#      background-432.png — fundo adaptativo (#0E0E11).
#   2. client/src/assets/lumiere-icon-cut.png (ou o recorte da web,
#      web/assets/lumiere-icon-cut-h7658ggg.png) — o recorte do Daniel,
#      de onde o foreground é composto na área segura. O arquivo
#      apk/assets/icons/lumiere-icon-adaptive-foreground-432.png é o
#      foreground já composto (referência); o script não depende dele,
#      compõe do recorte a cada build.
#
# Se nenhuma fonte existir, o script FALHA (exit 1). Nunca embarcar
# ícone genérico sem erro visível.
#
# Uso: bash scripts/apply-icons.sh   (a partir de apk/, após `cap add android`)
# Usa ImageMagick (`convert`) quando disponível; sem ele, instala o
# Pillow via pip na hora e usa Python+PIL como alternativa. Nunca
# assume que Pillow já está instalado no runner.
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$APK_DIR/.." && pwd)"
RES="$APK_DIR/android/app/src/main/res"
BLACK='#0E0E11'

have_convert() { command -v convert >/dev/null 2>&1; }

# ensure_pil — garante Pillow quando não há ImageMagick. Os runners
# ubuntu do GitHub Actions NÃO trazem `convert` nem Pillow pré-instalados
# (foi o que quebrou os builds 10 e 11 com "No module named 'PIL'"):
# sem isto, o fallback Python falhava na primeira importação. Instala
# o Pillow na hora, via pip; no Ubuntu 24.04 o pip é "externally
# managed", por isso a segunda tentativa usa --break-system-packages.
# Se a instalação falhar (sem rede, sem pip), aborta com erro claro
# em vez de falhar depois, no meio da geração dos ícones.
ensure_pil() {
  python3 -c 'import PIL' 2>/dev/null && return 0
  echo "Pillow não encontrado; instalando (pip install pillow)..." >&2
  if python3 -m pip install --quiet pillow 2>/dev/null \
    || python3 -m pip install --quiet --break-system-packages pillow 2>/dev/null \
    || pip3 install --quiet pillow 2>/dev/null \
    || pip3 install --quiet --break-system-packages pillow 2>/dev/null; then
    python3 -c 'import PIL' 2>/dev/null && return 0
  fi
  echo "ERRO: não foi possível instalar o Pillow (python3 -m pip install pillow) e o ImageMagick (convert) não está disponível. Instale um dos dois no runner." >&2
  exit 1
}

if ! have_convert; then
  ensure_pil
fi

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

# make_foreground <recorte> <destino-432> — compõe o foreground
# adaptativo: o símbolo do recorte, sem o fundo, cabendo na área
# segura de 66dp (264px a 432px), centralizado num canvas transparente
# de 432x432. Nunca usa o quadrado preto inteiro como foreground.
make_foreground() {
  local cut="$1" out="$2"
  if have_convert; then
    convert "$cut" -trim +repage -resize 264x264 -background none -gravity center -extent 432x432 "$out"
  else
    ensure_pil
    python3 - "$cut" "$out" <<'PYEOF'
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGBA')
bbox = im.getchannel('A').getbbox()
if bbox:
    im = im.crop(bbox)
im.thumbnail((264, 264), Image.LANCZOS)
canvas = Image.new('RGBA', (432, 432), (0, 0, 0, 0))
canvas.paste(im, ((432 - im.width) // 2, (432 - im.height) // 2), im)
canvas.save(dst)
PYEOF
  fi
}

# --- escolhe a fonte ---
ICON512=""; CUT=""; BG=""
if [ -f "$APK_DIR/assets/icons/lumiere-icon-512.png" ]; then
  ICON512="$APK_DIR/assets/icons/lumiere-icon-512.png"
fi
if [ -f "$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png" ]; then
  BG="$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png"
fi
for p in "$REPO_DIR/client/src/assets/lumiere-icon-cut.png" \
         "$REPO_DIR/web/assets/lumiere-icon-cut-h7658ggg.png"; do
  [ -f "$p" ] && { CUT="$p"; break; }
done
if [ -z "$ICON512" ] && [ -z "$CUT" ]; then
  echo "ERRO: nenhum ícone do Daniel encontrado (nem apk/assets/icons/lumiere-icon-512.png, nem client/src/assets/lumiere-icon-cut.png, nem web/assets/lumiere-icon-cut-h7658ggg.png). Abortando para não embarcar o ícone genérico do Capacitor." >&2
  exit 1
fi
if [ -z "$CUT" ]; then
  # Sem o recorte, o foreground não pode ser composto na área segura:
  # usa o foreground vendado, se existir; senão, falha.
  if [ -f "$APK_DIR/assets/icons/lumiere-icon-adaptive-foreground-432.png" ]; then
    FG432="$APK_DIR/assets/icons/lumiere-icon-adaptive-foreground-432.png"
  else
    echo "ERRO: sem o recorte (lumiere-icon-cut.png) não dá para compor o foreground adaptativo na área segura. Abortando." >&2
    exit 1
  fi
else
  FG432="$(mktemp /tmp/lumiere-fg-432-XXXXXX.png)"
  trap 'rm -f "$FG432"' EXIT
  make_foreground "$CUT" "$FG432"
fi

# Densidades: tamanho do ícone / tamanho do adaptive (foreground/background).
for spec in "mdpi 48 108" "hdpi 72 162" "xhdpi 96 216" "xxhdpi 144 324" "xxxhdpi 192 432"; do
  set -- $spec
  d="$1"; icon="$2"; adapt="$3"
  if [ -n "$ICON512" ]; then
    resize_exact "$ICON512" "$icon" "$RES/mipmap-$d/ic_launcher.png"
    resize_exact "$ICON512" "$icon" "$RES/mipmap-$d/ic_launcher_round.png"
  else
    fit_on "$CUT" "$icon" "$BLACK" "$RES/mipmap-$d/ic_launcher.png"
    fit_on "$CUT" "$icon" "$BLACK" "$RES/mipmap-$d/ic_launcher_round.png"
  fi
  resize_exact "$FG432" "$adapt" "$RES/mipmap-$d/ic_launcher_foreground.png"
  if [ -n "$BG" ]; then
    resize_exact "$BG" "$adapt" "$RES/mipmap-$d/ic_launcher_background.png"
  else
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

echo "Ícones do Daniel aplicados em $RES (legado: ${ICON512:-recorte}; foreground: recorte na área segura de 66dp)."
