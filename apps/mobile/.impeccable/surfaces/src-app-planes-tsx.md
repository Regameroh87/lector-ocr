---
version: 1
slug: "src-app-planes-tsx"
primary_target: "src/app/planes.tsx"
related_targets: ["src/app/index.tsx","src/lib/cobros.ts"]
---

# Pantalla de planes (src/app/planes.tsx)

Modo: Persuade, dentro del mundo establecido "La libreta del almacén". Se abre desde un renglón del inicio ("Te quedan N lecturas de regalo") y sola cuando el servidor contesta 402 (sin cupo).

Quién actúa: alguien de un comercio que ya usó Papelito para leer comprobantes y se quedó (o se está quedando) sin las 10 lecturas de regalo. Tiene que entender en un segundo que el regalo se terminó o se termina, qué sigue con Pro y cuánto sale, y poder pagar sin salir de la pantalla.

Decisiones del usuario (2026-12-10): entrada desde un renglón del inicio; promesa "leé todos los comprobantes que quieras" con el tope de 100 por día a la vista; anual destacado con el ahorro contra el mensual. Escanear, PDF y compartir siguen gratis siempre (decirlo). Precios: siempre los de la tienda (RevenueCat), nunca escritos a mano.

## Direction contract

THESIS: Las lecturas de regalo son los últimos renglones de una hoja de la libreta, y la hoja se corta en la décima; Pro es la hoja nueva que sigue debajo. Rechaza el paywall de categoría (tarjetas de precios lado a lado, tilde por beneficio, degradé).

OWN-WORLD: Tapa azul #1f3a93 arriba y en el pie; hoja #f6f8fb rayada cada 64 dp con margen rojo a 64 dp; la hoja de regalo termina en un borde arrancado; renglones leídos tachados en tinta, libres en azul tapa; títulos Roboto Condensed en mayúsculas; importes tabulares alineados a la derecha; el plan elegido es un renglón #e8eefa con la marca de elección en el margen; ahorro en verde ok.

STORY: Ve cuántas lecturas de regalo le quedan (o que se terminaron / están en pausa), entiende que con Pro lee todo lo que quiera (hasta 100 por día) y que lo demás sigue gratis, elige anual o mensual y paga con Google Play; puede restaurar una compra. Si ya es Pro, ve hasta cuándo y cómo administrar la suscripción.

FIRST VIEWPORT: Encabezado de tapa (cerrar + "PAPELITO PRO"). Hoja de regalo: rótulo con lo que queda y los últimos cuatro renglones (7 a 10), leídos tachados, libres en azul, y el borde arrancado. Debajo, la hoja nueva: título "SEGUÍ CON UNA HOJA SIN FIN" a 26 dp, bajada, renglón Anual (elegido, por mes y ahorro, importe a la derecha), renglón Mensual, letra chica con el tope y lo gratis. Pie de tapa fijo: botón blanco "PASARME A PRO" y debajo "Restaurar compra" y "Se renueva solo · Google Play". Signature: al abrir, el renglón del regalo que queda se marca y la hoja nueva sube por debajo del corte (una vez, con Reduce Motion se omite).

FORM: La hoja que se termina, candidato 5 de 7 (la tirada lo puso adelante). seed:b8653ca659a6e160

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
