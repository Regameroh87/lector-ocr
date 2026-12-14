---
version: 1
slug: "app-planes-page-tsx"
primary_target: "app/planes/page.tsx"
related_targets: ["app/planes/Planes.tsx"]
---

# Planes (web)

Mode: Operate. Quien usa: la misma cuenta del teléfono, desde la compu; llega cuando se le acabaron las lecturas de regalo (402) o desde "Plan" en la tapa. Tarea: ver su plan y pasarse a Pro (Mercado Pago) o administrar/cancelar lo que tiene. Restricción: Pro de la tienda se administra en la tienda; en la web no se vende a quien ya es Pro.

## Direction contract

THESIS: la misma escena que la hoja de Pro del teléfono: arriba la hoja de regalo con sus renglones numerados (leídas tachadas, libres en azul) cortada con borde arrancado sobre la tapa; abajo la hoja nueva, sin fin. Rechaza la tabla de precios en tres tarjetas.
OWN-WORLD: tapa azul #1f3a93 como fondo entre hojas, hoja #f6f8fb con renglones celestes de 64 px y margen rojo a 64 px; rótulos en Roboto Condensed mayúscula azul; planes como renglones con marca de radio; botón principal azul lleno; nada de sombras ni pastillas.
STORY: entiende cuántas lecturas de regalo le quedan, que Pro es una hoja sin fin por $8.150/mes o $65.100/año, y paga en Mercado Pago; si ya es Pro, ve hasta cuándo y cómo cancelar.
FIRST VIEWPORT: tapa; franja de la hoja de regalo (rótulo "Lecturas de regalo · te quedan N", renglones visibles con salto) que termina en borde arrancado; sobre la tapa asoma la hoja nueva con título "SEGUÍ CON UNA HOJA SIN FIN", los dos renglones de plan (Anual arriba con "ahorrás 33 %"), el email de Mercado Pago y el renglón del botón "Pagar … con Mercado Pago" dentro del primer viewport en desktop; abajo la letra chica y renglones vacíos.
FORM: estructura fijada por la pantalla de planes del móvil (apps/mobile/src/app/planes.tsx). seed: none (pinned) — "en web tendriamos que hacer la misma suscripción que en mobile", más la regla del usuario de que todas las pantallas usan el mismo diseño. Mensual elegido por defecto, como en el teléfono; la hoja sigue sin fin con el pago en su renglón.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
