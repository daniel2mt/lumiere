#!/usr/bin/env bash
# apply-android-manifest.sh — acerta o AndroidManifest.xml do projeto
# gerado por `npx cap add android` (que nasce sem estes dois itens):
#   1. permissão de CÂMERA: a Lumière original tira foto e vídeo com
#      getUserMedia no WebView; sem a permissão no manifesto, o
#      navegador do app nega a câmera.
#   2. intent-filter de retorno do OAuth do Google Drive: o login do
#      Drive abre o navegador e volta para o app pelo esquema reverso
#      do client ID (com.googleusercontent.apps.<id>:/oauth2redirect) —
#      o único que o Google aceita para um cliente OAuth do tipo
#      Android. O esquema antigo app.lumiere.daniel:/oauth2redirect é
#      mantido também (não atrapalha). Os dois esquemas são escutados
#      pela camada local via plugin App do Capacitor.
#
# Idempotente: rodar de novo não duplica nada. Uso:
#   bash scripts/apply-android-manifest.sh   (a partir de apk/)
# No CI, roda depois de `npx cap add android` + `npx cap sync android`.
set -euo pipefail

APK_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MANIFEST="$APK_DIR/android/app/src/main/AndroidManifest.xml"

if [ ! -f "$MANIFEST" ]; then
  echo "ERRO: AndroidManifest.xml não encontrado em $MANIFEST (rode npx cap add android antes)." >&2
  exit 1
fi

python3 - "$MANIFEST" <<'PYEOF'
import sys, xml.etree.ElementTree as ET

path = sys.argv[1]
NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", NS)
tree = ET.parse(path)
root = tree.getroot()
changed = []

# 1) Permissão de câmera.
cam = "android.permission.CAMERA"
if not any(e.get(f"{{{NS}}}name") == cam for e in root.findall("uses-permission")):
    el = ET.Element("uses-permission")
    el.set(f"{{{NS}}}name", cam)
    root.append(el)
    changed.append("CAMERA")

# 2) Intent-filters do retorno OAuth do Drive na MainActivity: o
#    esquema reverso do client ID (o que o Google aceita) e o esquema
#    antigo do app (mantido por compatibilidade).
activity = None
for a in root.iter("activity"):
    if (a.get(f"{{{NS}}}name") or "").endswith("MainActivity"):
        activity = a
        break
if activity is None:
    print("ERRO: MainActivity não encontrada no manifesto.", file=sys.stderr)
    sys.exit(1)
for scheme in ("com.googleusercontent.apps.1008715720587-f5rlqf7iabdmkftjnmjgrkerkjuaunpi",
               "app.lumiere.daniel"):
    has_scheme = False
    for f in activity.findall("intent-filter"):
        for d in f.findall("data"):
            if d.get(f"{{{NS}}}scheme") == scheme:
                has_scheme = True
    if not has_scheme:
        filt = ET.Element("intent-filter")
        action = ET.SubElement(filt, "action")
        action.set(f"{{{NS}}}name", "android.intent.action.VIEW")
        for cat in ("android.intent.category.DEFAULT", "android.intent.category.BROWSABLE"):
            c = ET.SubElement(filt, "category")
            c.set(f"{{{NS}}}name", cat)
        data = ET.SubElement(filt, "data")
        data.set(f"{{{NS}}}scheme", scheme)
        activity.append(filt)
        changed.append("oauth-intent-filter:" + scheme)

if changed:
    ET.indent(tree, space="    ")
    tree.write(path, encoding="utf-8", xml_declaration=True)
    print("AndroidManifest.xml atualizado: " + ", ".join(changed))
else:
    print("AndroidManifest.xml já estava certo (nada a fazer).")
PYEOF
