---
name: Papelito (web)
description: La libreta del almacén abierta como libro de compras del contador.
colors:
  tapa: "#1f3a93"
  tapa-hondo: "#172d78"
  tapa-borde: "rgba(255, 255, 255, 0.55)"
  tapa-clara: "#dbe4ff"
  hoja: "#f6f8fb"
  papel: "#ffffff"
  renglon: "#c9d8ee"
  elegido: "#e8eefa"
  margen: "#d6453b"
  tinta: "#1c2333"
  lapiz: "#5f6779"
  ok: "#1f7a4a"
  aviso: "#8a5f00"
  error: "#b91c1c"
typography:
  display:
    fontFamily: "Roboto Condensed, Roboto, sans-serif"
    fontSize: "24px"
    fontWeight: 700
    lineHeight: 1
  headline:
    fontFamily: "Roboto Condensed, Roboto, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "0.02em"
  title:
    fontFamily: "Roboto Condensed, Roboto, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    letterSpacing: "0.04em"
  rotulo:
    fontFamily: "Roboto Condensed, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 700
    letterSpacing: "0.05em"
  rotulo-columna:
    fontFamily: "Roboto Condensed, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 700
    letterSpacing: "0.05em"
  body:
    fontFamily: "Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    fontFeature: "tnum"
  body-md:
    fontFamily: "Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  body-sm:
    fontFamily: "Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
  importe:
    fontFamily: "Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 500
    fontFeature: "tnum"
  label:
    fontFamily: "Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 500
  boton:
    fontFamily: "Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 600
rounded:
  campo: "8px"
  boton: "12px"
  etiqueta: "16px"
  chip: "9999px"
spacing:
  renglon: "64px"
  margen-x: "64px"
  contenido-x: "80px"
  tapa: "64px"
  renglon-dato: "44px"
  renglon-dato-destacado: "56px"
  encabezado-columnas: "36px"
  borde-pantalla: "16px"
  borde-pantalla-sm: "24px"
  cajon-lg: "460px"
  cajon-xl: "560px"
components:
  tapa:
    backgroundColor: "{colors.tapa}"
    textColor: "{colors.papel}"
    typography: "{typography.display}"
    height: "{spacing.tapa}"
  seccion-tapa:
    textColor: "{colors.tapa-clara}"
    typography: "{typography.body-md}"
    rounded: "{rounded.campo}"
    padding: "8px 12px"
  seccion-tapa-activa:
    textColor: "{colors.papel}"
  boton-tapa-principal:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tapa}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    padding: "0 16px"
    height: "40px"
  boton-tapa-principal-hover:
    backgroundColor: "{colors.tapa-clara}"
  boton-tapa-secundario:
    textColor: "{colors.papel}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    padding: "0 16px"
    height: "40px"
  boton-principal:
    backgroundColor: "{colors.tapa}"
    textColor: "{colors.papel}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    padding: "0 16px"
    height: "40px"
  boton-principal-hover:
    backgroundColor: "{colors.tapa-hondo}"
  boton-secundario:
    textColor: "{colors.tapa}"
    typography: "{typography.boton}"
    rounded: "{rounded.boton}"
    padding: "0 16px"
    height: "40px"
  boton-secundario-hover:
    backgroundColor: "{colors.elegido}"
  boton-grande:
    backgroundColor: "{colors.tapa}"
    textColor: "{colors.papel}"
    rounded: "{rounded.etiqueta}"
    padding: "0 24px"
    height: "56px"
  campo:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    typography: "{typography.body-md}"
    rounded: "{rounded.campo}"
    padding: "0 12px"
    height: "40px"
  chip-filtro:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.lapiz}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.chip}"
    padding: "0 12px"
    height: "32px"
  chip-filtro-activo:
    textColor: "{colors.tapa}"
  encabezado-columnas:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tapa}"
    typography: "{typography.rotulo-columna}"
    height: "{spacing.encabezado-columnas}"
  renglon-comprobante:
    backgroundColor: "{colors.hoja}"
    textColor: "{colors.tinta}"
    typography: "{typography.body}"
    height: "{spacing.renglon}"
  renglon-comprobante-elegido:
    backgroundColor: "{colors.elegido}"
  rotulo:
    textColor: "{colors.tapa}"
    typography: "{typography.rotulo}"
  renglon-dato:
    textColor: "{colors.tinta}"
    typography: "{typography.body-sm}"
    height: "{spacing.renglon-dato}"
  cajon:
    backgroundColor: "{colors.hoja}"
    width: "{spacing.cajon-xl}"
  etiqueta-contorno:
    backgroundColor: "{colors.papel}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.etiqueta}"
    padding: "24px"
---

# Design System: Papelito (web)

<!-- Fuente de verdad: el código entregado. Tokens en app/globals.css (@theme), fuentes y apariencia de Clerk en app/layout.tsx, piezas en app/ui/libreta.tsx. Este sistema extiende el mundo de la app: ../mobile/DESIGN.md es el origen compartido (North Star, reglas y paleta). Acá se anota solo lo que la web entrega. -->

## Overview

**Creative North Star: "La libreta del almacén"**

Es la misma libreta de la app (ver `apps/mobile/DESIGN.md`), abierta en la compu como libro de compras del contador. La tapa azul del cuaderno va arriba, de punta a punta, con la marca, las secciones y las acciones del lote. Abajo está la hoja fría con su margen rojo a 64 px: una planilla rayada con un renglón por comprobante y todas sus columnas (N°, comprobante y proveedor, fecha, neto, IVA, total, estado). Al elegir un renglón se abre a la derecha un cajón con borde azul de 3 px: arriba el papel escaneado, abajo los datos leídos como renglones de libreta, con rótulos condensados y el dato editable a la derecha.

La densidad es de planilla de trabajo: renglones de 64 px, cifras tabulares, nada de tarjetas ni sombras sobre la hoja. El estado se marca como en la libreta: "Sin leer" subrayado, "Leyendo" con la esquina doblada, doble raya ámbar bajo el importe dudoso (en la planilla y en el dato del cajón), verde lo listo, rojo lo que no se pudo leer. Las pantallas secundarias (Consultar CUIT, Configuración con sus plantillas, Usuarios) llevan la misma tapa y, sobre la hoja, el título como rótulo de cuaderno de 28 px. Ingreso, registro y "sin acceso" son la tapa azul de punta a punta, como el arranque de la app.

Diferencias con la app que son verdad del producto: la tapa tiene dos filas en la pantalla principal (secciones arriba; "Subir archivos", "Leer los pendientes", la plantilla, el modelo, Excel y CSV abajo) porque la web lleva más controles; la columna del margen lleva el N° de orden del lote en vez de la hora, porque la web no guarda cuándo se subió cada archivo. La web no carga Caveat: la letra a lápiz no existe acá.

**Key Characteristics:**
- Tapa azul arriba (64 px, una o dos filas); hoja rayada abajo.
- Planilla de renglones de 64 px con margen rojo a 64 px y contenido a 80 px del borde.
- Cajón de detalle a la derecha (460 px en lg, 560 px desde xl) con borde azul de 3 px, sin sombra.
- Mayúsculas condensadas para títulos, rótulos y encabezados de columna; Roboto con cifras tabulares para los datos.
- Estado por forma (subrayado, doble raya) y color de la palabra, nunca por pastillas.
- Plano: sin sombras en ninguna parte, tampoco en Clerk.

## Colors

La paleta es la de la app, sin agregados salvo un azul más hondo para el hover del botón lleno: tapa azul saturada contra una hoja fría casi blanca, una sola línea roja de margen, y tinta y lápiz como los dos grises de escribir.

Los nombres de los tokens son los de `@theme` en `globals.css`. Tres se llaman distinto que en la app: `elegido` es `renglon-elegido`, `papel` es `papel-blanco` y `tapa-clara` es `tapa-tinta-clara`. Son el mismo valor.

### Primary
- **Azul tapa de cuaderno** (tapa): fondo de la tapa, de ingreso y registro; botón principal sobre la hoja; texto de títulos, rótulos, encabezados de columna, chip activo y links de acción; borde del cajón y de las etiquetas con contorno; anillo de foco sobre la hoja; color de la selección de texto y del cursor de los campos.
- **Azul hondo** (tapa-hondo): solo el hover del botón principal sobre la hoja.

### Secondary
- **Rojo margen** (margen): exclusivamente la línea vertical de 2 px al 75 % de opacidad, a 64 px del borde, en la planilla y en la hoja vacía (`con-margen`). También en el dibujo del barquito.

### Neutral
- **Hoja fría** (hoja): fondo de la planilla, del cajón, de las pantallas secundarias y del encabezado de columnas fijo.
- **Papel blanco** (papel): campos, chips, el papel del visor, las etiquetas con contorno, el botón principal sobre la tapa y el texto sobre ella.
- **Raya celeste** (renglon): la línea de 1 px bajo cada renglón, encabezado y bloque; el borde de campos y chips en reposo; el apagado del interruptor.
- **Renglón marcado** (elegido): fondo del renglón elegido (y al 60 % en hover), hover de los botones con contorno y de los botones de ícono, y las bandas de carga (al 40 %).
- **Tinta** (tinta): datos leídos, títulos de renglón ya leído, importes.
- **Lápiz** (lapiz): proveedor, N° de orden, "Sin leer", "Leyendo", rótulos de dato, placeholders, textos de ayuda, íconos de campo.
- **Celeste sobre tapa** (tapa-clara): secciones no activas, rótulos y textos secundarios de la tapa, hover del botón blanco.
- **Borde sobre tapa** (tapa-borde): contorno de 1,5 px de los botones secundarios sobre la tapa y la raya punteada de "Soltá para sumar al lote".

### Estado
- **Verde listo** (ok): "Lista", "Verificada", "Verificada en ARCA", CUIT válido.
- **Ámbar revisar** (aviso): la doble raya y la palabra "Revisar", "ARCA pendiente", las notas de aviso del cajón.
- **Rojo error** (error): "No se pudo leer", "Rechazada", "ARCA no respondió", el dato inválido del cajón (texto y raya de 2 px).

### Named Rules
**La Regla del Margen Único.** El rojo de margen es una línea, no un acento. Si aparece en un texto, un ícono o un fondo, está mal.

**La Regla de la Tapa.** El azul lleno vive en la tapa (arriba, o la pantalla entera en ingreso). Sobre la hoja el azul es texto, contorno, el botón principal y la barra de "Leyendo n de m" del cajón; nunca un bloque decorativo.

**La Regla de una Sola Paleta.** Los colores salen de los tokens de `@theme` (`bg-tapa`, `text-lapiz`…), nunca de un hex suelto. La única excepción es la apariencia de Clerk en `layout.tsx`, que no lee variables de CSS y repite los mismos valores.

Contraste (de la app, mismos valores): lápiz da 5,33:1 sobre la hoja y 4,87:1 sobre el renglón marcado; ámbar 5,31:1 y 4,85:1; verde 5,01:1 y 4,58:1; celeste sobre tapa 7,94:1.

## Typography

**Display Font:** Roboto Condensed 700 (next/font, variable `--font-roboto-condensed`, clase `font-cond`)
**Body Font:** Roboto 400/500/600/700 (next/font, variable `--font-roboto`, clase `font-sans`)

**Character:** La condensada en mayúsculas hace de rótulo de cuaderno escolar; Roboto lleva todo lo que se lee y se copia. No hay tercera fuente.

### Hierarchy
- **Display** (Roboto Condensed 700, 24 px): "Papelito" en la tapa, sin mayúsculas. En ingreso, 36 px.
- **Headline** (Roboto Condensed 700, 28 px, mayúsculas, 0,02em): título de cada pantalla secundaria, sobre la hoja. La hoja vacía usa 36 px con interlineado de 64 px, apoyado en las rayas.
- **Title** (Roboto Condensed 700, 18 px, mayúsculas, 0,04em): título de sección en Configuración y Plantillas, y de estados vacíos.
- **Rótulo** (Roboto Condensed 700, 14 px, mayúsculas, 0,05em, azul tapa): grupos de datos del cajón ("Comprobante", "Importes"), título del cajón (a 16 px), "Ítems".
- **Rótulo de columna** (Roboto Condensed 700, 12 px, mayúsculas, 0,05em): encabezado de la planilla.
- **Body** (Roboto 500, 15 px, cifras tabulares): título del renglón y dato del cajón; el dato destacado (total) va a 18 px.
- **Body medio** (Roboto 400, 14 px): textos de pantalla, campos, botones de sección.
- **Body chico** (Roboto 400, 13 px): proveedor y CUIT bajo el título, rótulos de dato, ayudas, avisos.
- **Importe** (Roboto 500, 16 px, cifras tabulares): total de la planilla.
- **Label** (Roboto 500, 12 px): estado del renglón y su palabra ("Lista", "Revisar").
- **Botón** (Roboto 600, 14 px): todos los botones; el botón grande va a 16 px.

El espaciado de letras de la condensada baja a medida que el tamaño sube: 0,05em a 12-14 px, 0,04em a 18, 0,03em a 20, 0,02em a 28-36.

### Named Rules
**La Regla de las Cifras Tabulares.** N° de orden, números de comprobante, fechas, importes, cuentas de chips y zoom van con cifras tabulares para que las columnas no bailen.

**La Regla del Rótulo.** Lo que nombra (título, sección, grupo, columna) va en condensada mayúscula azul; lo que es dato va en Roboto tinta. Nunca al revés.

## Layout

Pantalla principal: columna completa de alto de ventana (`h-dvh` desde lg). Tapa arriba; debajo, una grilla de planilla más cajón (`minmax(0,1fr) 460px` en lg, `560px` desde xl). Sin cajón, la planilla ocupa todo el ancho. En pantallas chicas el cajón baja debajo de la planilla con borde superior de 3 px, la planilla se limita al 70 % del alto y el visor al 60 %.

Todo el ritmo de la planilla sale del renglón de 64 px (puede crecer, nunca achicarse). El margen rojo está a 64 px; la columna del N° de orden ocupa esos 64 px y el contenido (buscador, chips, texto vacío) empieza a 80 px. Las columnas de la planilla se muestran por container query: con el cajón cerrado aparecen fecha, neto, IVA y estado desde `@3xl`; con el cajón abierto, neto, IVA y estado desde `@2xl` y sin fecha. Cuando no entran, el estado baja debajo del importe, como en la app.

En el cajón los datos son renglones de 44 px (56 px el destacado) con el rótulo en una columna fija de 128 px y el dato alineado a la derecha; 20 px de aire lateral. El papel ocupa el 44 % del alto del cajón.

Pantallas secundarias: contenido centrado con ancho máximo de 1024 px (`max-w-5xl`; 768 px para formularios), 16 px laterales y 24 px desde sm; el encabezado sobre la hoja mide al menos 80 px con el título apoyado abajo. Los textos largos se cortan a 60-65 caracteres.

La tapa: 64 px de alto mínimo, 16 px laterales (24 desde sm), 20 px entre marca, secciones y acciones. En el teléfono las secciones bajan a su propia fila con scroll horizontal.

## Elevation & Depth

Plano. No hay una sola sombra en la web; Clerk también va sin sombra (`boxShadow: "none"` en la tarjeta, el botón y los sociales). La profundidad la da el material: la tapa azul enmarca y la hoja queda adentro; el cajón se separa con su borde azul de 3 px, no con elevación; el papel del visor tiene un borde de raya celeste. El hover y el toque se marcan con cambio de fondo (renglón marcado), nunca levantando.

### Named Rules
**La Regla del Papel Plano.** Nada flota sobre la hoja. Si un elemento necesita separarse, lleva raya celeste, borde azul o va en la tapa.

## Shapes

Rectos por defecto: renglones, encabezados, la tapa, el cajón y los datos editables (el campo del cajón no tiene esquinas ni borde: es el renglón). Las líneas son la raya celeste horizontal, el margen rojo vertical y el borde azul del cajón.

Lo que se apoya sobre la hoja o la tapa se redondea por tamaño: campos, secciones de la tapa y botones de ícono con esquinas suaves (8 px); botones con esquinas de 12 px; las etiquetas con contorno, el botón grande y la tarjeta de Clerk con 16 px; chips e interruptores redondos.

La doble raya ámbar es una forma, no un color: `border-bottom: 4px double` bajo el importe o el dato dudoso.

## Components

Las piezas comunes están en `app/ui/libreta.tsx` (`MarcaBarquito`, `Esquina`, `Tapa`, `claseBotonTapa`, `claseBoton`, `claseCampo`, `Rotulo`), `app/ui/EncabezadoPagina.tsx`, `app/ui/Formulario.tsx` (`Seccion`, `Opcion`) y `app/ui/Ingreso.tsx`. El estado de un comprobante sale siempre de `marcaDe` y el de ARCA de `ARCA_TXT`, en `app/ui/comun.ts`. Una pantalla nueva se arma con esas piezas, no con estilos sueltos.

### Tapa
Fondo azul tapa. A la izquierda el barquito (`MarcaBarquito`, 28 px) y "Papelito" en condensada blanca de 24 px; después las secciones, todas a un clic y sin menú desplegable (Herramientas siempre; con sesión Consultar CUIT, Papelito Pro, Configuración y, para admin, Usuarios). Las plantillas son una sección de Configuración; a la derecha las acciones y la cuenta de Clerk en un círculo blanco al 10 %. `debajo` agrega una segunda fila dentro de la tapa.
- **Sección:** 14 px en celeste, esquinas de 8 px; hover con blanco al 10 %; la activa en blanco, 600, sobre blanco al 15 %, con `aria-current`.
- **Foco:** contorno blanco de 2 px.

### Botones
- **Forma:** 40 px de alto, esquinas de 12 px, 16 px laterales, Roboto 600 14 px, ícono de 16 px a 8 px del texto.
- **Sobre la tapa, principal:** blanco con texto azul ("Subir archivos"); hover celeste.
- **Sobre la tapa, secundario:** sin fondo, contorno blanco al 55 % de 1,5 px, texto blanco (Excel, CSV, "Leer los pendientes", quitar todos como botón de 40 px cuadrado); hover blanco al 10 %.
- **Sobre la hoja, principal:** azul tapa lleno con texto blanco; hover azul hondo.
- **Sobre la hoja, secundario:** contorno azul de 1,5 px, texto azul; hover renglón marcado.
- **Grande:** el principal a 56 px, esquinas de 16 px, 16 px de texto; solo en la hoja vacía.
- **Foco / deshabilitado:** contorno de 2 px a 2 px de distancia (azul sobre la hoja, blanco sobre la tapa); deshabilitado al 50 %.
- **Link de acción:** texto azul 500 subrayado a 4 px ("Ver todos"); "Volver" en lápiz que pasa a azul subrayado.

### Chips de filtro
Arriba de la planilla, junto al buscador: 32 px, redondos, fondo papel, 13 px con la cuenta en cifras tabulares. En reposo, raya celeste y texto lápiz (hover azul); el activo con contorno azul de 1,5 px, texto azul 600 y `aria-pressed`. Los filtros vacíos no se muestran.

### Campos
- **Estilo:** 40 px, fondo papel, borde de raya celeste, esquinas de 8 px, 14 px tinta, placeholder lápiz. Sobre la tapa, el mismo campo sin borde.
- **Foco:** borde azul y anillo azul al 20 % de 2 px.
- **Buscador:** el mismo campo con la lupa en lápiz a 12 px del borde.
- **Interruptor** (`Opcion`): 44 por 24 px, azul encendido, raya celeste apagado, botón papel; 200 ms.

### Selector "Leer como" (`SelectorLectura`)
No es un `<select>`: es un botón con menú, porque cada opción tiene que decir qué hace. Sobre la tapa, botón de 40 px con contorno blanco de 1,5 px: "Leer como" en azul claro y el valor en blanco 600. En el cajón, botón papel de 48 px con raya celeste, ícono, nombre y detalle. El menú es papel con contorno azul de 1,5 px y esquinas de 12 px, sin sombra: cada renglón con ícono, nombre (15 px) y detalle en lápiz (13 px); la elegida en azul 600 con tilde. Debajo, rótulo "Tus plantillas" y al pie "Armar una plantilla". En el cajón abre para arriba si abajo no entra.

### Planilla (signature)
- **Encabezado de columnas:** 36 px, fijo arriba, fondo hoja, rótulo de columna en azul, raya celeste debajo.
- **Renglón:** 64 px mínimo, botón completo; N° de orden en lápiz 12 px en la columna del margen; título (tipo, letra y número) en 15 px 500 tinta y debajo proveedor · CUIT en 13 px lápiz; fecha, neto e IVA en 14 px; total en importe; estado en label con el color de `marcaDe`.
- **Sin leer:** título en lápiz y "Sin leer" subrayado continuo a 4 px.
- **Leyendo / En cola:** la esquina doblada en lápiz y la palabra en lápiz.
- **Revisar:** doble raya ámbar bajo el total y "Revisar" en ámbar.
- **Elegido / hover:** renglón marcado (hover al 60 %); el elegido se lleva a la vista y se mueve con ↑ ↓.
- **Vacío por filtro:** "Nada con ese filtro" en title azul y "Ver todos".

### Cajón del comprobante
Borde izquierdo azul de 3 px, fondo hoja. Cabecera de 56 px con el título como rótulo de 16 px, la palabra de estado y cerrar (botón de ícono de 40 px). Debajo el visor (barra de 44 px con zoom, abrir aparte y miniaturas de página con anillo azul en la elegida) y después los datos: estado de ARCA, QR fiscal y plantilla como líneas con ícono azul; grupos con rótulo y renglones de dato. Mientras lee, una franja azul fija arriba con "Leyendo…" en blanco. El dato dudoso lleva la doble raya ámbar y el mensaje en 12 px ámbar alineado a la derecha; el inválido, texto rojo con raya roja de 2 px.

### Hoja vacía
La hoja rayada de verdad: rayas celestes cada 64 px (`repeating-linear-gradient`) y el margen rojo; "Subí los comprobantes" en condensada de 36 px apoyado en una raya, el texto a interlineado de 32 px y el botón grande. Al arrastrar archivos, toda la ventana se cubre de tapa al 92 % con una raya punteada blanca y "Soltá para sumar al lote".

### Etiqueta con contorno
Fondo papel, contorno azul de 1,5 px, esquinas de 16 px, sin sombra (como los avisos de la app). Solo para un mensaje o un veredicto aislado: el veredicto y el cheque en Consultar cheque, "sin permiso" en Usuarios. En "sin acceso" va sobre la tapa sin contorno. Nunca para listar cosas.

### Listas de pantallas secundarias
Renglones de 64 px entre rayas celestes (`divide-y` con raya arriba y abajo), título 15 px 500 tinta, detalle 13 px lápiz, flecha azul a la derecha; hover renglón marcado. Cargando: bandas de renglón marcado al 40 % que laten.

### Esquina doblada
El "cargando" de Papelito (`Esquina`): una hoja de 14 px con la punta que se dobla y se despliega cada 1,4 s (`cubic-bezier(0.16, 1, 0.3, 1)`). Lápiz sobre la hoja, blanca sobre la tapa. Con Reducir movimiento queda quieta a medio doblar.

### Tapa pegada
La tapa queda pegada arriba al bajar la página. Con la página bajada se aclara: azul tapa al 80 % con la hoja desenfocada por debajo (12 px, saturación 150 %), en 300 ms. Arriba de todo vuelve a ser azul lleno. Es la única transparencia de la libreta. En Leer facturas en la compu la página no baja (la planilla tiene su propio scroll), así que la tapa queda llena.

### Transiciones
Con las transiciones de vista de React (`<ViewTransition>`), estilos en `app/globals.css`. La fila de la marca de la tapa es el ancla y nunca se mueve. Al pasar de página, solo cambia la hoja: la vieja se va en 90 ms y la nueva aparece en 180 ms. Al abrir un documento en Leer facturas, el papel se apoya (fundido con una escala mínima) y el cajón de datos sale 48 px desde la derecha en 300 ms (`cubic-bezier(0.16, 1, 0.3, 1)`). Al cerrarlo vuelve a entrar en 160 ms. Pasar de un documento a otro con el cajón abierto no anima. Con Reducir movimiento quedan solo los fundidos.

### Ingreso y registro
Tapa de punta a punta: barquito de 56 px, "Papelito" en condensada de 36 px y una línea en celeste; encima la tarjeta de Clerk en blanco, esquinas de 16 px, sin sombra, título en condensada azul mayúscula de 20 px, botón azul con esquinas de 12 px, textos en voseo (`lib/clerk-es.ts`).

## Do's and Don'ts

### Do:
- **Do** sacar los colores de los tokens de `@theme` en `app/globals.css` y armar pantallas con las piezas de `app/ui/libreta.tsx`.
- **Do** alinear la hoja al renglón de 64 px y al margen de 64 px, con el contenido a 80 px.
- **Do** marcar el estado con `marcaDe`: subrayado, esquina doblada, doble raya ámbar y el color de la palabra.
- **Do** usar cifras tabulares en números, fechas e importes.
- **Do** poner el contorno de foco de 2 px en azul sobre la hoja y en blanco sobre la tapa.
- **Do** separar con raya celeste o con el borde azul de 3 px, nunca con sombra.

### Don't:
- **Don't** usar el rojo de margen para texto, íconos o estados; el error tiene su propio rojo.
- **Don't** poner sombras, ni en piezas propias ni en Clerk.
- **Don't** listar comprobantes, plantillas o usuarios en tarjetas; son renglones.
- **Don't** marcar estados con pastillas de color de fondo.
- **Don't** pintar bloques azules dentro de la hoja fuera del botón principal y la franja de "Leyendo".
- **Don't** escribir hex sueltos en las clases; fuera de la apariencia de Clerk, todo color es un token.
- **Don't** volver al tablero gris de tres columnas con tarjetas y botones zinc.
