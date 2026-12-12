#!/bin/sh
# Exporta las imágenes de tienda a tienda/salida/. Uso: sh exportar.sh (desde apps/mobile/tienda).
set -e
cd "$(dirname "$0")"
SHOT="${IMPECCABLE:-$HOME/.claude/skills/impeccable/scripts/impeccable} shot"
python3 -m http.server 8732 --bind 127.0.0.1 >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
T=$(mktemp -d)
for f in 1 2 3 4 5; do
  $SHOT "http://127.0.0.1:8732/capturas.html?p=android&f=$f" --viewport 1080x1920 --out "$T/a$f" >/dev/null
  cp "$T/a$f/1080x1920.png" "salida/play-store-$f.png"
  $SHOT "http://127.0.0.1:8732/capturas.html?p=ios&f=$f&tam=1206x2622" --viewport 1206x2622 --out "$T/m$f" >/dev/null
  cp "$T/m$f/1206x2622.png" "salida/app-store-mediano-$f.png"
done
$SHOT "http://127.0.0.1:8732/capturas.html?f=destacado" --viewport 1024x500 --out "$T/d" >/dev/null
cp "$T/d/1024x500.png" "salida/play-store-destacado.png"
# App Store: encabezado de la ficha y resultado de búsqueda ("creative assets").
$SHOT "http://127.0.0.1:8732/capturas.html?f=encabezado" --viewport 3840x1646 --out "$T/e" >/dev/null
cp "$T/e/3840x1646.png" "salida/app-store-encabezado.png"
$SHOT "http://127.0.0.1:8732/capturas.html?f=busqueda" --viewport 3840x2560 --out "$T/b" >/dev/null
cp "$T/b/3840x2560.png" "salida/app-store-busqueda.png"

# Origen de cada imagen, guardado dentro del PNG.
for f in salida/*.png; do
  "${IMPECCABLE:-$HOME/.claude/skills/impeccable/scripts/impeccable}" embed-prompt "$f" --prompt "Origen: render de apps/mobile/tienda/capturas.html (HTML propio, pantallas de Papelito recreadas con datos de ejemplo) exportado con exportar.sh. No generada por IA de imágenes." >/dev/null
done
