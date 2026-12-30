---
version: 1
slug: "src-app-caja-tsx"
primary_target: "src/app/caja.tsx"
related_targets: ["src/app/grabar.tsx","src/app/movimiento/[id].tsx"]
---

# Caja (apps/mobile/src/app/caja.tsx, grabar.tsx, movimiento/[id].tsx)

Modo: Operate. Alguien con las manos ocupadas cuenta un gasto o un ingreso en voz alta y quiere confirmar en un segundo que quedó bien anotado.

## Direction contract

THESIS: La libreta guarda lo que dijiste con tus palabras y, debajo, lo que anotó. Rechaza el tablero de tarjetas con gráficos de las apps de gastos.

OWN-WORLD: La libreta del almacén sin cambios: tapa azul, hoja rayada con margen rojo, tinta y lápiz. Lo dicho va entre comillas sobre el renglón marcado (#e8eefa); lo que entró, en verde con "+". Al grabar, la voz se escribe en tinta sobre los renglones.

STORY: Toca el micrófono, habla, toca Listo. Ve su frase y los movimientos debajo; si algo está mal, toca el renglón y lo corrige.

FIRST VIEWPORT: Tapa con "Caja", buscar y menú; el mes con flechas; entró, salió y quedan; Por día / Por categoría. Hoja por día, lo último arriba: frase con su hora y sus movimientos con importe a la derecha. Pie con Escribir y Grabar (principal, blanco).

FORM: Como lo dijiste, candidato 5 de 7, elegido por el dueño el 29/12/2026. seed:72a1236f4fd6ac5b

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
