// Datos que comparten las páginas legales (/legal/privacidad y /legal/eliminar-cuenta).

export const RESPONSABLE = "Rodrigo Gamero";
export const CONTACTO_EMAIL = "papelito@rodrigogamero.com";
export const ACTUALIZADA = "11 de diciembre de 2026";

const ASUNTO_BORRADO = "Eliminar mi cuenta de Papelito";
const CUERPO_BORRADO =
  "Hola, quiero eliminar mi cuenta de Papelito y los datos asociados.\n\nEmail con el que ingreso a Papelito:\n";

export const MAILTO_BORRADO = `mailto:${CONTACTO_EMAIL}?subject=${encodeURIComponent(ASUNTO_BORRADO)}&body=${encodeURIComponent(CUERPO_BORRADO)}`;
