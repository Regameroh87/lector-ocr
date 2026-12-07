---
version: 1
slug: "src-app-escanear-tsx"
primary_target: "src/app/escanear.tsx"
related_targets: ["src/ui/usar-entrada.ts"]
---

# Escanear (cámara con disparo manual)

Scope: pantalla `src/app/escanear.tsx`. Modo: Operate. Reemplaza al escáner del sistema (ML Kit / VisionKit), que arrancaba en automático y no deja elegir manual.

Audiencia y tarea: alguien en el mostrador o el depósito saca una o varias hojas seguidas, con una mano, a veces con poca luz. Éxito: cada foto sale solo cuando toca el botón, y en dos toques está en Revisar. Lo que no puede cambiar: Revisar (recorte, enderezado, filtro) y el destino (documento nuevo, carpeta, chip Factura/Remito, o "+ Hoja").

## Direction contract

THESIS: la cámara es una ventana recortada en la tapa del cuaderno, no un visor negro a pantalla completa; se niega al visor de cámara genérico con controles flotando sobre la imagen.
OWN-WORLD: tapa azul #1f3a93 arriba y abajo y alrededor del visor; visor con esquinas de 16 dp como en Controlar; guía de hoja con cuatro esquinas blancas; botones de la tapa (BotonTapa, contorno tapaBorde), íconos Material Symbols, título en RobotoCondensed.
STORY: entiende que dispara él; ve cuántas hojas lleva; toca Listo y sigue en Revisar.
FIRST VIEWPORT: barra de tapa 56 dp (cerrar a la izquierda, ESCANEAR en condensada, linterna a la derecha); visor de cámara ocupando todo el alto restante con 16 dp de tapa a los lados; guía de hoja en proporción A4 centrada; pie de tapa con la pila de hojas sacadas a la izquierda, el disparador redondo blanco de 76 dp al centro y Listo a la derecha.
FORM: extensión de una pantalla dentro del mundo establecido, dibujo pedido y aprobado por el usuario. seed: none (pinned) — "dale, hacela con impeccable y probemos" sobre el boceto con tapa arriba, visor, miniatura, disparador y Listo.
Interacción firma: al disparar, el visor destella blanco y la foto cae como hojita sobre la pila del pie, que suma uno.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
