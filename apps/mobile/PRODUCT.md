# Product

<!-- impeccable:product-schema 1 -->

## Platform

android

## Users

Cualquiera que necesite escanear papeles (escáner general, como CamScanner) y, sobre todo, alguien de un comercio (ferretería, local, depósito) que recibe facturas, tickets y remitos de sus proveedores. Usa el teléfono en el mostrador o en el depósito, en medio de otras tareas: escanea el papel para guardarlo, compartirlo o imprimirlo, controla la mercadería que llegó contra el remito y le pasa los datos al contador.

## Product Purpose

Papelito convierte el papel de los proveedores en algo que se puede guardar, mandar y cargar. Escanear tiene que ser inmediato; los datos se leen solo cuando hacen falta (para el Excel, el CSV o el control de un remito). Éxito: el comprobante queda escaneado en segundos y el contador recibe la planilla sin que nadie tipee nada.

## Positioning

Frente a un escáner genérico como CamScanner, Papelito entiende el comprobante argentino: lee los datos fiscales ya separados (CUIT, importes, IVA, CAE), verifica la factura en ARCA, arma el Excel o el CSV para el contador o el sistema contable y controla la mercadería de los remitos escaneando códigos.

## Operating Context

- Comprobantes argentinos: facturas A/B/C, tickets, remitos, con QR fiscal de ARCA cuando lo tienen.
- Flujo: escanear, importar fotos o PDF, o compartir a Papelito desde otra app → compartir PDF / imprimir → (facturas y remitos) leer datos cuando se necesitan → exportar a Excel o CSV.
- Se comparte por el menú del sistema: WhatsApp, mail, Bluetooth, Drive.
- El dueño prueba con APKs que se manda por WhatsApp; no conecta el teléfono a la computadora.

## Capabilities and Constraints

- Se usa sin cuenta. Login con Clerk (la misma cuenta que la web) solo para leer datos y exportar.
- Los documentos y las fotos se guardan en el teléfono; el servidor solo lee y verifica, no guarda.
- Leer datos usa un modelo de visión en el servidor: tarda unos segundos y cuesta plata, por eso es a pedido.
- Tipos: Documento (por defecto, no se lee), Factura / ticket (automático si tiene QR fiscal), Remito y plantillas que el usuario define en la web.
- Exporta a Excel (.xlsx) y CSV (`;` y coma decimal, para sistemas contables).

## Brand Commitments

- Nombre: Papelito. Los identificadores internos (`lector-ocr`, `com.lectorocr.mobile`) no cambian.
- Toda la interfaz en español rioplatense (vos, "escaneá", "elegí").

## Product Principles

1. Escanear es inmediato: nada se interpone entre abrir la app y la cámara.
2. Los datos se leen cuando hacen falta, nunca antes.
3. El papel queda en el teléfono: guardar, compartir e imprimir andan sin internet.
4. Hablar como el mostrador: palabras de comercio, no de sistemas.
