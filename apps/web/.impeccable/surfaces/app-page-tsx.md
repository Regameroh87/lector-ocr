---
version: 1
slug: "app-page-tsx"
primary_target: "app/page.tsx"
related_targets: ["app/ui/ZonaPortada.tsx","app/ui/Tapa.tsx","app/ui/herramienta/PaginaHerramienta.tsx"]
---

# Portada pública y herramientas PDF gratis

Modo: Persuade (portada `/`, la misma con y sin sesión) y Operate (las 8 páginas de herramienta). La tapa es una sola para toda la web (app/ui/Tapa.tsx): Herramientas, Leer facturas, Papelito Pro y «Más».
Público: quien llega desde Google buscando "unir pdf", "comprimir pdf", "word a pdf"; en segundo plano, comercios y contadores que después leen facturas con Papelito.
Tarea: usar la herramienta ya, gratis, sin cuenta; todo se procesa en el navegador (los archivos no se suben).
Prueba: la herramienta funcionando en la primera pantalla; ejemplos reales de resultado (14,2 MB → 2,1 MB).
Restricciones: la lectura con IA (/leer-facturas) pide cuenta y es Pro, con 10 lecturas de regalo; en la portada es el renglón «Leer factura con IA» debajo de las 8 gratis; SEO (una URL por herramienta, texto indexable, preguntas frecuentes).

## Direction contract

THESIS: La portada es la hoja vacía de la libreta esperando papeles: soltás el archivo y la planilla de abajo se acomoda mostrando lo que se puede hacer con él. Rechaza el tablero de 8 tarjetas con ícono que usa toda la categoría.

OWN-WORLD: Tapa azul arriba (#1f3a93) con la marca y "Ingresar"; hoja fría rayada cada 64 px con margen rojo a 64 px; zona de soltar con raya punteada azul sobre papel; herramientas como renglones de planilla con N° en el margen, nombre en Roboto 600 y el ejemplo en lápiz con cifras tabulares; rótulos en condensada mayúscula azul. Sin tarjetas, sin sombras.

STORY: El visitante entiende en un vistazo que puede unir, separar, comprimir o convertir gratis y sin cuenta, cree que sus archivos no salen de su compu y suelta o elige archivos. Abajo descubre que Papelito además lee facturas y baja la app o crea la cuenta.

FIRST VIEWPORT: Tapa de 64 px. Debajo, la hoja rayada: zona de soltar ancha (de 112 px a 112 px de los bordes, unos 384 px de alto) con los tipos aceptados en chips, "SOLTÁ TUS ARCHIVOS ACÁ" en condensada azul de 48 px apoyado en el renglón, una línea en lápiz, el botón grande "Elegir archivos" y "Gratis y sin cuenta. Tus archivos no salen de tu compu." Debajo, el rótulo "O elegí una herramienta" y las 8 herramientas en dos columnas de renglones de 64 px. Acción principal: el botón grande dentro de la zona.

FORM: Soltá el archivo (posición 2 de 7 en mi lista; dealt 6, 7, 2). seed: bad20ec7731096c0. Interacción firma: al soltar o elegir, los archivos aparecen como renglones en la zona y la planilla de herramientas resalta las que aplican a ese tipo (las demás se apagan); elegir una lleva los archivos a esa herramienta. Movimiento: al arrastrar sobre la ventana, la tapa la cubre al 92 % con raya punteada blanca, como la hoja vacía de la app; los renglones que aplican se marcan con el fondo de renglón elegido.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
