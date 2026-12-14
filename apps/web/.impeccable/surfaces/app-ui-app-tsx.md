---
version: 1
slug: "app-ui-app-tsx"
primary_target: "app/ui/App.tsx"
related_targets: []
---

# Superficie: pantalla principal (Comprobantes)

Alcance: `app/ui/App.tsx` y sus piezas (`ListaDocumentos`, `Visor`, `PanelDatos`, `SelectorModelo`). Modo: Operate. Público: comercio y contador por igual, en la compu, procesando lotes.

Después, con el mismo mundo: plantillas, consultar cheque, configuración, admin, legales, ingreso y registro.

## Direction contract

THESIS: La libreta del almacén de la app, abierta como libro de compras del contador: una planilla rayada con un renglón por comprobante y todas sus columnas, y el detalle en un cajón a la derecha. Rechaza el tablero gris de tres columnas con tarjetas y botones zinc.

OWN-WORLD: Mismos tokens que `apps/mobile` (`libreta`): tapa azul #1f3a93 arriba, hoja fría #f6f8fb, raya celeste #c9d8ee, margen rojo #d6453b a 64 px solo como línea, tinta #1c2333, lápiz #5f6779; estados ok/aviso/error. Roboto Condensed 700 en mayúsculas para rótulos y columnas, Roboto para datos, cifras tabulares. Plano: sin sombras ni tarjetas sobre la hoja.

STORY: Quien entra sube un lote, ve cada comprobante pasar de "Sin leer" a "Leyendo" a "Lista/Verificada/Revisar", abre el que pide revisar, compara el dato con el papel en el cajón, corrige y exporta Excel o CSV.

FIRST VIEWPORT: Tapa de 64 px: marca y "Papelito", pestañas Comprobantes/Plantillas/Consultar cheque/Configuración, a la derecha Excel, CSV (contorno blanco) y "Subir archivos" (blanco). Hoja izquierda: filtros (buscador + chips Todos, Para revisar, Sin leer, Con error) y la planilla con hora en la columna del margen, comprobante y proveedor, Neto, IVA, Total y Estado. Cajón derecho de 560 px con borde azul de 3 px: título del comprobante, el papel y los datos en renglones con rótulos condensados.

Desvíos con motivo (verdad del producto): la tapa tiene dos filas (64 px de secciones + fila de acciones) porque la web, a diferencia del boceto, lleva el selector de modelo, la plantilla global y "Leer los pendientes", que no caben en una sola fila; en el teléfono los selectores se esconden y quedan en el cajón de cada comprobante. La columna del margen lleva el N° de orden del lote en vez de la hora: la web no guarda cuándo se subió cada archivo y en un lote todos llegan juntos. Cajón de 460 px en lg y 560 px desde xl.

FORM: Planilla con cajón, segundo de mi lista ordenada. seed:d1af016b55e497c1

Signature move: el estado se marca como en la libreta: "Sin leer" subrayado, doble raya ámbar bajo el importe dudoso (en la planilla y en el dato del cajón), verde lo listo.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
