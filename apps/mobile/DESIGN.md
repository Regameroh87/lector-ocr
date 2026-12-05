---
name: Papelito
description: Los comprobantes del día anotados en la libreta del almacén.
colors:
  tapa: "#1f3a93"
  tapa-borde: "rgba(255,255,255,0.55)"
  tapa-tinta-clara: "#dbe4ff"
  hoja: "#f6f8fb"
  renglon: "#c9d8ee"
  renglon-elegido: "#e8eefa"
  margen: "#d6453b"
  tinta: "#1c2333"
  lapiz: "#5f6779"
  papel-blanco: "#ffffff"
  ok: "#1f7a4a"
  aviso: "#8a5f00"
  error: "#b91c1c"
typography:
  display:
    fontFamily: "RobotoCondensed_700Bold, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 700
  headline:
    fontFamily: "RobotoCondensed_700Bold, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 700
  title:
    fontFamily: "RobotoCondensed_700Bold, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    letterSpacing: "0.7px"
  lapiz:
    fontFamily: "Caveat_600SemiBold, cursive"
    fontSize: "22px"
    fontWeight: 600
  body:
    fontFamily: "Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 500
  body-sm:
    fontFamily: "Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  importe:
    fontFamily: "Roboto, sans-serif"
    fontSize: "17px"
    fontWeight: 500
    fontFeature: "tnum"
  label:
    fontFamily: "Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  boton:
    fontFamily: "Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
rounded:
  etiqueta: "8px"
  boton: "16px"
  marca: "11px"
spacing:
  renglon: "64px"
  margen-x: "64px"
  borde-pantalla: "20px"
  pie: "16px"
  sm: "8px"
  md: "12px"
components:
  barra-tapa:
    backgroundColor: "{colors.tapa}"
    textColor: "{colors.papel-blanco}"
    typography: "{typography.display}"
    height: "56px"
  etiqueta-resumen:
    backgroundColor: "{colors.papel-blanco}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.etiqueta}"
    padding: "10px 6px 10px 14px"
  encabezado-dia:
    textColor: "{colors.tapa}"
    typography: "{typography.title}"
    height: "{spacing.renglon}"
  renglon-comprobante:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    height: "{spacing.renglon}"
  renglon-comprobante-elegido:
    backgroundColor: "{colors.renglon-elegido}"
  boton-principal:
    backgroundColor: "{colors.papel-blanco}"
    textColor: "{colors.tapa}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    height: "56px"
  boton-secundario:
    backgroundColor: "{colors.tapa}"
    textColor: "{colors.papel-blanco}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    height: "56px"
  marca-eleccion:
    backgroundColor: "{colors.tapa}"
    rounded: "{rounded.marca}"
    size: "22px"
---

# Design System: Papelito

<!-- Fuente de verdad: el código entregado. Tokens en src/ui/estilos.ts (export `libreta`) y su uso en src/app/index.tsx. No hay capturas: la app no se compiló en esta pasada, así que nada de lo que sigue está verificado en pantalla. -->

## Overview

**Creative North Star: "La libreta del almacén"**

Cada comprobante es un renglón de la libreta donde el comercio anota lo que entra. La tapa azul del cuaderno enmarca la pantalla arriba y abajo; en el medio está la hoja rayada, con el margen rojo a la izquierda, la hora anotada del lado de afuera del margen y el importe a la derecha. El día es un encabezado en mayúsculas condensadas y, al costado, la suma de lo leído escrita a lápiz.

La densidad es la de un cuaderno: un renglón por comprobante, alto fijo, sin tarjetas ni sombras. El estado se lee por forma y por color, como lo marcaría alguien a mano: subrayado lo que falta leer, doble raya ámbar lo que hay que revisar, verde lo que está listo. La letra manuscrita aparece una sola vez por día y nunca para datos que se copian.

Alcance actual: solo la pantalla de inicio (`src/app/index.tsx`) lleva este mundo. Documento (`documento/[id].tsx`), Controlar (`controlar/[id].tsx`), los avisos (`ui/avisos.tsx`), `EstadoChip.tsx` y el fondo del `Stack` en `_layout.tsx` siguen con la paleta zinc anterior (`c` / `e` en `estilos.ts`: fondo `#fbfbfa`, tarjetas blancas con borde `#e4e4e7` y radio 12, botón negro). Esas pantallas están pendientes de migrar; este documento describe el destino, no lo que ya ven.

**Key Characteristics:**
- Tapa azul de cuaderno arriba y abajo; hoja rayada en el medio.
- Renglones de 64 dp con margen rojo a 64 dp del borde izquierdo.
- Mayúsculas condensadas para días y títulos; lápiz manuscrito solo para "llevamos $".
- Estado por forma (subrayado, doble raya) y color, nunca por pastillas de color.
- Plano: sin sombras, sin tarjetas sobre la hoja.

## Colors

Una tapa azul saturada contra una hoja fría casi blanca, con una sola línea roja de margen; tinta y lápiz son los dos grises de escribir.

### Primary
- **Azul tapa de cuaderno** (tapa): barra superior, pie con los botones, texto de los encabezados de día y del estado vacío, relleno de la marca de elección y texto del botón principal. Es el color de la marca en esta pantalla.

### Secondary
- **Rojo margen** (margen): exclusivamente la línea vertical del margen, de 2 dp y al 75 % de opacidad, a lo largo de cada renglón y encabezado. No se usa para texto ni para estados.

### Neutral
- **Hoja fría** (hoja): fondo de la lista.
- **Raya celeste** (renglon): la línea inferior de 1 dp de cada renglón y encabezado de día.
- **Renglón marcado** (renglon-elegido): fondo del renglón al tocarlo o cuando está elegido para exportar.
- **Tinta** (tinta): número de comprobante ya leído, importe, título de la etiqueta de resumen.
- **Lápiz** (lapiz): hora, proveedor, "Sin leer", "Leyendo", el "llevamos $", el número de versión, el título de un comprobante todavía sin leer.
- **Papel blanco** (papel-blanco): etiqueta de resumen sobre la tapa, botón principal, texto sobre la tapa.
- **Celeste sobre tapa** (tapa-tinta-clara): texto secundario sobre la tapa ("Salir", la cuenta de elegidos).
- **Borde sobre tapa** (tapa-borde): contorno de los botones secundarios del pie.

### Estado
- **Verde listo** (ok): "Lista" / "Verificada" debajo del importe.
- **Ámbar revisar** (aviso): la doble raya bajo el importe y la palabra "Revisar".
- **Rojo error** (error): "No se pudo leer" y un control de remito con diferencias.

### Named Rules
**La Regla del Margen Único.** El rojo de margen es una línea, no un acento. Si aparece en un texto, un ícono o un fondo, está mal.

**La Regla de la Tapa.** El azul ocupa solo los bordes de la pantalla (barra y pie) y el texto de los encabezados. La hoja no lleva bloques azules; la única excepción es la marca de elección llena.

Contraste: lápiz (`#5f6779`) da 5,33:1 sobre la hoja y 4,87:1 sobre el renglón marcado; ámbar (`#8a5f00`) da 5,31:1 y 4,85:1; verde 5,01:1 y 4,58:1. Todo el texto de 12-13 dp pasa 4,5:1. El texto sobre la tapa (`sobreTapa` blanco y `sobreTapaSuave` `#dbe4ff`, 7,94:1) y el renglón marcado (`seleccionado`) son tokens de `libreta`, no valores sueltos.

## Typography

**Display Font:** Roboto Condensed Bold (con la fuente del sistema mientras carga)
**Body Font:** Roboto del sistema
**Lápiz:** Caveat SemiBold

**Character:** La condensada en mayúsculas hace de rótulo de cuaderno escolar; Roboto lleva todo lo que se lee y se copia; Caveat es la cuenta hecha a mano al margen.

### Hierarchy
- **Display** (Roboto Condensed 700, 24 dp): "Papelito" en la tapa. Único.
- **Headline** (Roboto Condensed 700, 18 dp, mayúsculas): título del estado vacío.
- **Title** (Roboto Condensed 700, 14 dp, mayúsculas, espaciado 0,7): encabezado de día ("HOY · VIERNES 5"). La etiqueta "COMPROBANTES" usa 15 dp con espaciado 0,6.
- **Lápiz** (Caveat 600, 22 dp): "llevamos $…" al final del encabezado de día.
- **Body** (Roboto 500, 16 dp, cifras tabulares): título del renglón (número de comprobante o proveedor).
- **Body chico** (Roboto 400, 13 dp): proveedor bajo el título, estados "Sin leer" / "Leyendo", textos secundarios. El texto del estado vacío usa 15 dp con interlineado 22.
- **Importe** (Roboto 500, 17 dp, cifras tabulares): total a la derecha.
- **Label** (Roboto 500, 12 dp): "Lista", "Verificada", "Revisar"; la hora usa 12 dp tabular sin peso.
- **Botón** (Roboto 600, 16 dp): botones del pie.

### Named Rules
**La Regla del Lápiz.** Caveat se usa solo para el subtotal del día. Nunca para importes de un comprobante, números de comprobante, CUIT ni nada que alguien vaya a copiar.

**La Regla de las Cifras Tabulares.** Horas, números de comprobante e importes van con cifras tabulares para que las columnas no bailen.

## Layout

La pantalla es una libreta vertical: tapa arriba (respeta el área segura, fila de 56 dp, 20 dp de margen izquierdo), lista en el medio y pie fijo abajo, absoluto, que respeta el área segura inferior; la lista deja 120 dp más el área segura de colchón para que el último renglón no quede tapado.

Todo el ritmo vertical sale de un renglón de 64 dp: encabezados de día y renglones miden 64 (el renglón puede crecer, nunca achicarse). El margen rojo está a 64 dp del borde izquierdo; la columna de la hora ocupa exactamente esos 64 dp y el contenido empieza 14 dp después del margen (12 dp para el texto del encabezado). El borde derecho deja 20 dp. El pie usa 16 dp laterales, 12 dp arriba y abajo y 10 dp entre botones; "Escanear" ocupa el doble de ancho que "Fotos".

Los objetivos táctiles miden al menos 48 dp ("Salir", "Armar Excel") y los botones del pie 56 dp.

## Elevation & Depth

Plano. No hay sombras ni elevación en ninguna parte. La profundidad la da el material: la tapa azul enmarca y la hoja queda adentro; la etiqueta de resumen es un rectángulo blanco apoyado sobre la tapa, sin sombra. El toque se marca con un cambio de fondo del renglón o bajando la opacidad del botón a 0,85.

### Named Rules
**La Regla del Papel Plano.** Nada flota sobre la hoja. Si un elemento necesita sombra para separarse, va en la tapa o no va.

## Shapes

Rectos por defecto: renglones, encabezados y la tapa no tienen esquinas redondeadas; las únicas líneas son la raya celeste horizontal y el margen rojo vertical. Los objetos que se apoyan sobre la tapa sí se redondean: la etiqueta de resumen con esquinas suaves (8 dp) y los botones del pie más redondeados (16 dp). La marca de elección es un círculo de 22 dp.

## Components

### Botones del pie
Viven sobre la tapa azul.
- **Forma:** 56 dp de alto, esquinas de 16 dp.
- **Principal:** fondo blanco, texto azul tapa en Roboto 600 16 dp ("Escanear", "Excel").
- **Secundario:** sin fondo, contorno blanco al 55 % de 1,5 dp, texto blanco ("Fotos", "CSV", "Cancelar").
- **Presionado / cargando:** opacidad 0,85 al tocar; 0,6 y un indicador blanco mientras carga.
- **Estado en curso:** cuando se guarda o se lee, el pie reemplaza los botones por un indicador y el texto ("Leyendo 1 de 3…") en blanco, a la misma altura de 56 dp.

### Etiqueta de resumen
Rectángulo blanco con esquinas de 8 dp dentro de la tapa: "COMPROBANTES" en condensada, debajo la cuenta en lápiz ("12 en total · 3 sin leer") y a la derecha la acción "Armar Excel" en azul tapa, 500, 48 dp de alto.

### Encabezado de día
Renglón de 64 dp con el texto apoyado abajo (8 dp de aire), raya celeste debajo y el margen cruzándolo. Título en condensada azul; si hay importes leídos en pesos, "llevamos $…" a lápiz al final.

### Renglón de comprobante
- **Estructura:** hora en la columna del margen, título y proveedor en el cuerpo, importe y estado a la derecha, raya celeste debajo.
- **Sin leer:** título en lápiz y "Sin leer" en lápiz subrayado (subrayado continuo, no punteado: el código usa `textDecorationLine: "underline"`).
- **Leyendo:** indicador chico y "Leyendo" en lápiz.
- **Listo:** título en tinta, importe en tinta, "Lista" en verde; "Verificada" si ARCA la validó; en remitos con control empezado, el texto del control, en rojo si hay diferencias.
- **Revisar:** dos rayas ámbar de 1,5 dp bajo el importe y "Revisar" en ámbar.
- **Error:** "No se pudo leer" en rojo, 500.
- **Elegido / presionado:** fondo renglón marcado.

### Marca de elección
En modo exportar, la hora se reemplaza por un círculo de 22 dp: vacío con contorno lápiz de 1,5 dp, o lleno de azul tapa con un tilde blanco dibujado con bordes (no es un glifo).

### Barra de tapa
Fondo azul tapa, "Papelito" en condensada blanca a la izquierda, "Salir" en celeste a la derecha, y debajo la etiqueta de resumen cuando hay documentos. La barra de estado va en claro.

## Do's and Don'ts

### Do:
- **Do** sacar los colores de `libreta` en `src/ui/estilos.ts`; al migrar una pantalla, reemplazar `c` / `e` por esos tokens.
- **Do** alinear todo al renglón de 64 dp y al margen de 64 dp.
- **Do** marcar el estado con forma y color (subrayado, doble raya, color de la palabra), al costado del importe.
- **Do** usar cifras tabulares en horas, números e importes.
- **Do** dejar los objetivos táctiles en 48 dp o más.

### Don't:
- **Don't** usar Caveat para nada que no sea el subtotal del día.
- **Don't** usar el rojo de margen para texto, íconos o estados; el error tiene su propio rojo.
- **Don't** poner tarjetas, sombras ni renglones con esquinas redondeadas sobre la hoja.
- **Don't** pintar bloques azules dentro de la hoja; el azul es tapa, rótulo y la marca de elección.
- **Don't** volver a la lista de tarjetas blancas con borde gris de la paleta zinc anterior en pantallas nuevas.
