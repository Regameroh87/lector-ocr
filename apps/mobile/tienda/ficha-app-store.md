# Ficha de Papelito en la App Store

Textos para copiar en App Store Connect. Cada valor va solo, sin nada al lado, para copiarlo entero.

## Información de la app (App Information)

Nombre (máx. 30):

```
Papelito
```

Subtítulo (máx. 30):

```
Escáner de facturas y tickets
```

Categoría principal: **Negocios**. Secundaria: **Productividad**.

Clasificación por edad: responder **No** / **Ninguno** a todo → queda **4+**.

## Versión 1.0 (página de la versión)

Texto promocional (máx. 170, se puede cambiar sin nueva versión):

```
Escaneá facturas y tickets, leé sus datos con IA y verificalos en ARCA. Armá el Excel para tu contador en segundos.
```

Descripción (máx. 4000):

```
Papelito escanea cualquier papel y te ordena los comprobantes: facturas, tickets, remitos y recibos argentinos.

ESCANEÁ CUALQUIER PAPEL
Sacale una foto a la factura o importá un PDF, una foto, un Word o un Excel. Papelito recorta la hoja, la endereza y la deja como fotocopia. Escanear, armar el PDF, compartirlo e imprimirlo es gratis y no pide cuenta.

LEÉ LOS DATOS SIN TIPEAR
Papelito lee el comprobante con inteligencia artificial y te devuelve los datos ordenados: proveedor, CUIT, tipo y número, fecha, neto, IVA, percepciones, total y los ítems. Si la factura tiene el código QR de ARCA, lo usa para confirmar los datos.

VERIFICÁ EN ARCA
Controlá que la factura exista en ARCA antes de pagarla o de cargarla.

EXCEL PARA TU CONTADOR
Elegí los comprobantes del mes y armá un Excel o un CSV con todos los datos, listo para mandar o para importar en tu sistema contable.

ORDENADO A TU MANERA
Carpetas, buscador por proveedor, CUIT o número, y filtros por tipo de papel. Tus documentos quedan guardados en tu teléfono, no en una nube.

PAPELITO PRO
Con tu cuenta tenés 10 lecturas con IA de regalo. Para leer todos los comprobantes que quieras, pasate a Papelito Pro.
• Papelito Pro mensual: se renueva cada mes.
• Papelito Pro anual: se renueva cada año.
El precio de cada plan aparece en la app antes de pagar. El pago se cobra en tu cuenta de Apple al confirmar la compra. La suscripción se renueva sola salvo que la canceles al menos 24 horas antes del fin del período, y la podés administrar o cancelar en Ajustes > tu nombre > Suscripciones.

Términos de uso: https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Privacidad: https://papelito.rodrigogamero.com/legal/privacidad
```

Palabras clave (máx. 100, separadas por coma, sin espacios; no repiten las del nombre y el subtítulo):

```
remito,arca,afip,cuit,iva,comprobante,gastos,excel,pdf,contador,qr,ocr,monotributo,recibo,boleta
```

URL de soporte:

```
https://papelito.rodrigogamero.com/legal/privacidad
```

URL de la política de privacidad:

```
https://papelito.rodrigogamero.com/legal/privacidad
```

Copyright:

```
2026 Rodrigo Gamero Hubka
```

Capturas de iPhone con Dynamic Island, pantalla mediana (1206×2622, la obligatoria): `apps/mobile/tienda/salida/app-store-mediano-1.png` a `app-store-mediano-5.png`. Encabezado y resultado de búsqueda: `app-store-encabezado.png` y `app-store-busqueda.png`.

Compras dentro de la app: en la sección **Compras dentro de la app y suscripciones** de la versión, agregar `papelito_pro_mensual` y `papelito_pro_anual`.

## Información para la revisión (App Review Information)

Iniciar sesión obligatorio: **sí**. Usuario y contraseña de la cuenta de revisión (`revision@rodrigogamero.com`; la contraseña está en `~/Documents/papelito-claves/cuenta-revision-google.txt`).

Notas:

```
Papelito scans Argentine invoices, receipts and delivery notes, and extracts their data with AI.

How to review:
1. Scanning, PDF export, sharing and printing work without an account. Tap "Escanear" or "Importar".
2. Reading data with AI ("Leer datos"), Excel export and automatic splitting need an account. Sign in with the demo account below (email and password). This account already has Papelito Pro, so it can read without limits.
3. Subscriptions: open the PRO button on the home screen to see the monthly and yearly plans, "Restaurar compra", and the links to Terms of Use and Privacy.
4. Account deletion: tap the profile picture (top right) > Security > Delete account.

On iPhone the scanner uses Apple's VisionKit document camera.
The app and the subscription are available only in Argentina, and the interface is in Spanish.
```

## Privacidad de la app (App Privacy)

¿Recopilás datos? **Sí**. Seguimiento (tracking): **No** en todos.

| Tipo de dato | Uso | Vinculado al usuario |
|---|---|---|
| Información de contacto → Email | Funcionalidad de la app | Sí |
| Información de contacto → Nombre | Funcionalidad de la app | Sí |
| Identificadores → ID de usuario | Funcionalidad de la app | Sí |
| Compras → Historial de compras | Funcionalidad de la app | Sí |
| Uso → Interacción con el producto | Funcionalidad de la app | Sí |
| Contenido del usuario → Otro contenido (los comprobantes que se leen) | Funcionalidad de la app | Sí |

El último es conservador: el servidor no guarda la imagen, pero la manda a los modelos de IA (vía OpenRouter) para leerla.
