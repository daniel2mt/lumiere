#!/usr/bin/env bash
# apply-icons.sh — aplica os ícones do Daniel ao projeto Android gerado
# por `npx cap add android`.
#
# FONTE ÚNICA: o arquivo exato que o Daniel mandou
# (workspace/user/files/768787_0_r6cc.png, 1024x1024, o quadrado preto
# com o rolo de filme dourado e a porta/luz branca), vendado aqui como
# apk/assets/icons/lumiere-icon-1024.png. A regra do Daniel é só
# redimensionar para ícone de app, mantendo o quadradinho dessa maneira:
# NADA de recorte da tela de boas-vindas (lumiere-icon-cut.png), NADA de
# símbolo branco sozinho, NADA de recompor. Todos os ícones abaixo são
# redimensionamento direto desse arquivo exato.
#
# ARREDONDAMENTO (2026-12-09, pedido do Daniel): no celular dele o
# launcher mostra o ícone redondo, e o quadrado preto ficava com as
# arestas esbranquiçadas no contorno. Por isso o script, ao gerar os
# ícones, faz três coisas: (1) corta 3% da borda do original, removendo
# a linha fina e clara que contorna o quadrado — era ela que, cortada
# pela máscara redonda, virava o halo esbranquiçado; (2) aplica máscara
# squircle bem arredondada (raio 30%), com antialiasing supersampled,
# e fora da máscara fica transparente, sem halo branco; (3) encolhe um
# pouquinho o símbolo do meio (legado 92% do tamanho; foreground 240px
# em vez de 264px em 432px) para ter respiro dentro do ícone redondo —
# o símbolo não fica grande demais nem cortado.
#
# Regra do Android adaptativo: o launcher corta o foreground para a
# máscara (círculo, squircle) e só garante visível o centro de 66dp dos
# 108dp. Por isso o foreground é o arquivo exato reduzido para caber na
# área segura (240px a 432px), centralizado num canvas transparente,
# sobre o fundo preto #0E0E11: o quadrado preto inteiro aparece, sem
# corte, dentro da máscara. O ícone legado/redondo é o arquivo exato
# redimensionado direto (48/72/96/144/192), arredondado como acima.
#
# Fontes, nesta ordem:
#   1. apk/assets/icons/lumiere-icon-1024.png — o arquivo exato (fonte).
#   2. apk/assets/icons/lumiere-icon-512.png — redimensionamento direto
#      do mesmo arquivo (reserva, caso o 1024 ainda não esteja no repo).
# O arquivo apk/assets/icons/lumiere-icon-adaptive-foreground-432.png é
# o foreground já composto (referência); o script não depende dele,
# compõe do arquivo exato a cada build.
#
# Se nenhuma fonte existir, o script FALHA (exit 1). Nunca embarcar
# ícone genérico sem erro visível.
#
# Uso: bash scripts/apply-icons.sh   (a partir de apk/, após `cap add android`)
# Usa ImageMagick (`convert`) quando disponível; sem ele, instala o
# Pillow via pip na hora e usa Python+PIL como alternativa. Nunca
# assume que Pillow já está instalado no runner. O arredondamento usa
# sempre Python+PIL (ensure_pil garante a instalação).
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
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
# O arredondamento usa sempre Python+PIL.
ensure_pil

# round_icon <origem> <tamanho-canvas> <tamanho-símbolo> <destino> —
# gera o ícone arredondado: corta 3% da borda do original (remove a
# linha fina e clara do contorno), reduz o símbolo, centraliza num
# canvas transparente e aplica máscara squircle (raio 30% do símbolo)
# com antialiasing supersampled. Fora da máscara: transparente, sem
# halo branco. Espelha /tmp/make-rounded.py (gerador dos PNGs vendados).
round_icon() {
  python3 - "$1" "$2" "$3" "$4" <<'PYEOF'
import sys
from PIL import Image, ImageDraw
src, out_size, symbol_px, dst = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
SS = 4
im = Image.open(src).convert('RGBA')
w, h = im.size
crop = int(w * 0.03)
im = im.crop((crop, crop, w - crop, h - crop))
im = im.resize((symbol_px, symbol_px), Image.LANCZOS)
canvas = Image.new('RGBA', (out_size, out_size), (0, 0, 0, 0))
off = (out_size - symbol_px) // 2
canvas.paste(im, (off, off), im)
m = Image.new('L', (out_size * SS, out_size * SS), 0)
d = ImageDraw.Draw(m)
r = int(0.30 * symbol_px * SS)
d.rounded_rectangle([off * SS, off * SS, (off + symbol_px) * SS - 1,
                     (off + symbol_px) * SS - 1], radius=r, fill=255)
m = m.resize((out_size, out_size), Image.LANCZOS)
rr, gg, bb, aa = canvas.split()
aa = Image.composite(aa, Image.new('L', canvas.size, 0), m)
canvas.putalpha(aa)
canvas.save(dst)
PYEOF
}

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

# make_foreground <arquivo-exato> <destino-432> — foreground adaptativo:
# o arquivo exato do Daniel, arredondado e reduzido para 240px (era
# 264px: símbolo um pouquinho menor, com respiro dentro do ícone
# redondo), centralizado num canvas transparente de 432x432. O quadrado
# preto inteiro aparece dentro da máscara do launcher, sem corte e sem
# arestas esbranquiçadas. Nunca usa o recorte da tela de boas-vindas
# nem o símbolo sozinho.
make_foreground() {
  round_icon "$1" 432 240 "$2"
}

# --- escolhe a fonte (só o arquivo exato; nunca o recorte) ---
SRC=""
if [ -f "$APK_DIR/assets/icons/lumiere-icon-1024.png" ]; then
  SRC="$APK_DIR/assets/icons/lumiere-icon-1024.png"
elif [ -f "$APK_DIR/assets/icons/lumiere-icon-512.png" ]; then
  SRC="$APK_DIR/assets/icons/lumiere-icon-512.png"
fi
if [ -z "$SRC" ]; then
  echo "ERRO: ícone exato do Daniel não encontrado (apk/assets/icons/lumiere-icon-1024.png, nem lumiere-icon-512.png). Abortando para não embarcar o ícone genérico do Capacitor." >&2
  exit 1
fi

FG432="$(mktemp /tmp/lumiere-fg-432-XXXXXX.png)"
trap 'rm -f "$FG432"' EXIT
make_foreground "$SRC" "$FG432"

BG=""
if [ -f "$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png" ]; then
  BG="$APK_DIR/assets/icons/lumiere-icon-adaptive-background-432.png"
fi

# Densidades: tamanho do ícone / tamanho do adaptive (foreground/background).
# Legado/redondo: ícone arredondado, símbolo a 92% do tamanho (respiro).
for spec in "mdpi 48 108" "hdpi 72 162" "xhdpi 96 216" "xxhdpi 144 324" "xxxhdpi 192 432"; do
  set -- $spec
  d="$1"; icon="$2"; adapt="$3"
  round_icon "$SRC" "$icon" $(( icon * 92 / 100 )) "$RES/mipmap-$d/ic_launcher.png"
  round_icon "$SRC" "$icon" $(( icon * 92 / 100 )) "$RES/mipmap-$d/ic_launcher_round.png"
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

echo "Ícones do Daniel aplicados em $RES (fonte: $SRC — arquivo exato, arredondado com respiro; foreground: 240px na área segura de 66dp)."
