# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Dos públicos por igual, siempre desde la computadora:

- **El comercio** (ferretería, local, depósito): el dueño o quien hace la administración carga los PDF que le llegan por mail, arma plantillas para sus remitos o recibos y exporta lo leído.
- **El contador o estudio**: sube lotes de comprobantes de sus clientes, revisa los datos y los exporta a Excel o CSV para el sistema contable (más adelante, el Libro IVA Digital de compras).

Es la misma cuenta (Clerk) que la app del teléfono.

## Product Purpose

Papelito convierte el papel y los PDF de los proveedores en datos listos para cargar. En la web el trabajo es por lote: subir varios comprobantes, ver cómo se leen uno por uno, corregir lo dudoso y exportar. Éxito: el lote queda leído y verificado y la planilla sale sin que nadie tipee nada.

## Positioning

Entiende el comprobante argentino: lee los datos fiscales ya separados (CUIT, importes, IVA por alícuota, CAE), usa el QR fiscal de ARCA, verifica la factura en ARCA (constatación) y arma el Excel o el CSV para el contador o el sistema contable. Además consulta cheques (estado del librador en la Central de Deudores del BCRA).

## Operating Context

- Comprobantes argentinos: facturas A/B/C/M/E, notas de crédito y débito, tickets, remitos, recibos; con QR fiscal cuando lo tienen.
- Flujo principal (`/`): subir PDF o imágenes → separar PDF con varios comprobantes → leer cada uno con IA → revisar en el panel de datos con el documento al lado → exportar Excel o CSV con las columnas elegidas.
- Otras pantallas: consultar CUIT, configuración (con las plantillas: campos extra y columnas para remitos, recibos, etc.), panel de administración (solo admins), páginas legales, ingreso y registro.
- Los archivos no se guardan: se procesan en el navegador y en la request.

## Capabilities and Constraints

- Requiere cuenta. Planes: gratis (10 lecturas con IA de regalo, una sola vez), Pro (suscripción por las tiendas) y admin.
- Leer datos usa un modelo de visión: tarda unos segundos por comprobante y cuesta plata.
- Exporta a Excel (.xlsx) y CSV (`;` y coma decimal).
- Next.js 16 en Vercel; Clerk para el login (componentes en español).
- Identificadores internos (`lector-ocr`, dominio de Vercel) no cambian.

## Brand Commitments

- Nombre: Papelito. Toda la interfaz en español rioplatense (vos, "subí", "elegí").
- La web tiene que verse como la misma marca que la app del teléfono (ver `apps/mobile/DESIGN.md`).

## Product Principles

1. Lote primero: muchos comprobantes a la vez, cada uno con su estado a la vista.
2. Revisar es comparar: el dato leído siempre al lado del papel del que salió.
3. Hablar como el mostrador y como el estudio: palabras de comercio y de contador, no de sistemas.
4. El plan gratis nunca le cuesta plata al dueño: lo que usa IA se ve como tal.
