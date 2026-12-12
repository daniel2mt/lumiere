#!/usr/bin/env bash
# apply-main-activity.sh — instala o MainActivity oficial da Lumière
# (callback próprio do botão voltar, 1.0.1) no projeto Android
# gerado por `npx cap add android`.
#
# O android/ não é versionado e nasce com o MainActivity padrão do
# Capacitor (só `extends BridgeActivity`, sem callback de voltar).
# A fonte versionada é scripts/MainActivity.java (package oficial
# app.lumiere.daniel); este script a copia, byte a byte, para o
# lugar que o Gradle compila. Idempotente: rodar de novo só recopiar
# o mesmo arquivo. Uso:
#   bash scripts/apply-main-activity.sh   (a partir de apk/)
# No CI, roda depois de `npx cap add android` + `npx cap sync android`
# e antes do build Gradle — sem este passo o APK oficial sairia sem
# o voltar nativo aprovado no dev66.
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="$APK_DIR/scripts/MainActivity.java"
DEST_DIR="$APK_DIR/android/app/src/main/java/app/lumiere/daniel"
DEST="$DEST_DIR/MainActivity.java"

if [ ! -f "$SRC" ]; then
  echo "ERRO: fonte não encontrada: $SRC" >&2
  exit 1
fi
if [ ! -d "$APK_DIR/android" ]; then
  echo "ERRO: projeto android/ não existe (rode npx cap add android antes)." >&2
  exit 1
fi
# A fonte tem que ser a oficial: package do APK publicado, nunca o
# .dev do Dev Mode (os dois coexistem no celular como apps separados).
grep -q '^package app\.lumiere\.daniel;' "$SRC" || {
  echo "ERRO: scripts/MainActivity.java não está no package oficial app.lumiere.daniel" >&2
  exit 1
}
grep -q 'OnBackPressedCallback' "$SRC" || {
  echo "ERRO: scripts/MainActivity.java sem o callback próprio de voltar" >&2
  exit 1
}
grep -q '__lxNativeBackPress' "$SRC" || {
  echo "ERRO: scripts/MainActivity.java sem a chamada __lxNativeBackPress" >&2
  exit 1
}

mkdir -p "$DEST_DIR"
cp "$SRC" "$DEST"
cmp "$SRC" "$DEST"
echo "MainActivity oficial aplicado: android/app/src/main/java/app/lumiere/daniel/MainActivity.java"
