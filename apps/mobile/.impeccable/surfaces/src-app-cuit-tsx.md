---
version: 1
slug: "src-app-cuit-tsx"
primary_target: "src/app/cuit.tsx"
related_targets: []
---

# Consultar CUIT

Antes "Consultar cheque": desde el 2026-12-14 sirve para consultar a cualquier persona o empresa; el cheque es una de las dos entradas.

Modo: operate. Pantalla nueva dentro del mundo "La libreta del almacén" (DESIGN.md). También va en la web con el mismo orden.

Usuario: comercio que recibe un cheque en el mostrador y quiere saber si el librador es confiable antes de aceptarlo. Tarea: tipear el CUIT (gratis) o escanear el cheque (1 lectura) y leer un veredicto claro. No se guarda nada.

Contenido: Central de Deudores del BCRA (deudas, históricas 24 meses, cheques rechazados), Cheques denunciados e inscripción en el padrón de ARCA (monotributo, autónomos, empleador; no cambia el semáforo). Semáforo bajo / medio / alto por reglas fijas, nunca porcentajes. Fuente y fecha del dato siempre visibles.

## Direction contract

THESIS: el cheque es un papel apoyado en la tapa y el veredicto se escribe en la hoja; nada de tablero de scoring con pastillas ni porcentajes.
OWN-WORLD: tapa azul con etiqueta blanca (banco, número, librador, monto, pago, denunciado); hoja rayada con margen rojo; semáforo dibujado de tres luces en la columna del margen; palabras de estado ("Bien", "Ojo", "Mal") en el margen con ok / aviso / error.
STORY: primero qué cheque es, después el veredicto en una línea, después un renglón por motivo, al final el detalle desplegable (inscripción en ARCA, deuda por banco, cheques rechazados, 24 meses).
FORM: seed:dddd7b36c953c4fb, carta "El cheque arriba". Entrada: CUIT en un campo blanco dentro de la tapa, pie con "Consultar" y "Escanear cheque".
MEMORABLE: el semáforo dibujado en el margen junto a "RIESGO MEDIO" en condensada del color del estado.
AVOID: tarjetas sobre la hoja, rojo de margen en estados, Caveat, números de riesgo; con CUIT tipeado la etiqueta muestra solo librador y CUIT, sin campos vacíos.
