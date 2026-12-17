// Las herramientas PDF gratis de la web: una página pública por herramienta (/unir-pdf, /comprimir-pdf…),
// sin cuenta y sin servidor: todo se procesa en el navegador. Lo mismo que la app hace sin cuenta.

export type Tipo = "pdf" | "imagen" | "word" | "planilla" | "texto";

export interface Herramienta {
  slug: string;
  nombre: string;
  /** El ejemplo del renglón: qué entra y qué sale. */
  ejemplo: string;
  /** <title> y <h1> pensados para lo que se busca en Google. */
  titulo: string;
  descripcion: string;
  /** Qué tipos de archivo acepta; el primero es el principal. */
  acepta: Tipo[];
  /** Si necesita más de un archivo (unir) o trabaja de a uno. */
  varios: boolean;
  accion: string;
  pasos: string[];
  preguntas: { p: string; r: string }[];
}

const PRIVACIDAD = {
  p: "¿Mis archivos se suben a algún servidor?",
  r: "No. Papelito procesa todo en tu navegador: los archivos no salen de tu compu ni de tu teléfono, y nadie más los ve.",
};
const GRATIS = {
  p: "¿Es gratis? ¿Tengo que crear una cuenta?",
  r: "Es gratis y no necesitás cuenta. Solo la lectura de facturas con inteligencia artificial pide iniciar sesión.",
};

export const HERRAMIENTAS: Herramienta[] = [
  {
    slug: "unir-pdf",
    nombre: "Unir PDF",
    ejemplo: "3 archivos → 1 PDF",
    titulo: "Unir PDF gratis y sin subir archivos",
    descripcion: "Juntá varios PDF en uno solo, en el orden que quieras. Gratis, sin cuenta y sin subir tus archivos.",
    acepta: ["pdf", "imagen"],
    varios: true,
    accion: "Unir",
    pasos: ["Elegí o soltá los PDF que querés juntar.", "Ordenalos con las flechas.", "Tocá «Unir» y después descargalo o compartilo."],
    preguntas: [
      PRIVACIDAD,
      { p: "¿Puedo sumar fotos además de PDF?", r: "Sí. Las fotos JPG o PNG entran como una hoja más, en el lugar que les des." },
      GRATIS,
    ],
  },
  {
    slug: "separar-pdf",
    nombre: "Separar PDF",
    ejemplo: "1 PDF → 12 hojas",
    titulo: "Separar PDF en hojas o extraer páginas",
    descripcion: "Dividí un PDF en una hoja por archivo o sacá solo las páginas que necesitás. Gratis y sin subir nada.",
    acepta: ["pdf"],
    varios: false,
    accion: "Separar",
    pasos: ["Elegí o soltá el PDF.", "Elegí «Una por hoja» o marcá las hojas que querés sacar.", "Tocá «Separar» y después descargalo o compartilo."],
    preguntas: [
      PRIVACIDAD,
      { p: "¿Cómo descargo muchas hojas juntas?", r: "Si el resultado son varios archivos, se descargan juntos en un .zip." },
      GRATIS,
    ],
  },
  {
    slug: "comprimir-pdf",
    nombre: "Comprimir PDF",
    ejemplo: "14,2 MB → 2,1 MB",
    titulo: "Comprimir PDF para WhatsApp o mail",
    descripcion: "Achicá el peso de un PDF escaneado o con fotos para mandarlo por WhatsApp o mail. Gratis y sin subir el archivo.",
    acepta: ["pdf"],
    varios: false,
    accion: "Comprimir",
    pasos: ["Elegí o soltá el PDF.", "Elegí cuánto achicarlo.", "Mirá cuánto pesa y descargalo o compartilo."],
    preguntas: [
      PRIVACIDAD,
      {
        p: "¿Por qué después no puedo seleccionar el texto?",
        r: "Para achicarlo, cada hoja se guarda como imagen. Se lee igual, pero el texto ya no se puede copiar. Si lo necesitás, guardá también el original.",
      },
      { p: "¿Achica cualquier PDF?", r: "Achica mucho los escaneados y los que tienen fotos. Uno que es solo texto ya pesa poco; si no se puede achicar, te avisamos." },
      GRATIS,
    ],
  },
  {
    slug: "ordenar-pdf",
    nombre: "Ordenar y girar",
    ejemplo: "Mové, girá o sacá hojas",
    titulo: "Ordenar, girar y borrar páginas de un PDF",
    descripcion: "Cambiá el orden de las hojas de un PDF, girá las que están torcidas y sacá las que sobran. Gratis y sin subir nada.",
    acepta: ["pdf"],
    varios: false,
    accion: "Guardar los cambios",
    pasos: ["Elegí o soltá el PDF.", "Mové, girá o sacá las hojas; tocá una para recortarla o escribirle.", "Tocá «Guardar los cambios» y después descargalo o compartilo."],
    preguntas: [PRIVACIDAD, { p: "¿Pierde calidad al girar?", r: "No. Las hojas se giran sin volver a comprimirlas: el PDF queda igual de nítido." }, GRATIS],
  },
  {
    slug: "imagenes-a-pdf",
    nombre: "Imágenes a PDF",
    ejemplo: "8 fotos → 1 PDF",
    titulo: "Pasar fotos JPG o PNG a PDF",
    descripcion: "Convertí fotos JPG o PNG en un solo PDF, una hoja por foto. Gratis, sin cuenta y sin subir tus fotos.",
    acepta: ["imagen"],
    varios: true,
    accion: "Armar el PDF",
    pasos: ["Elegí o soltá las fotos.", "Ordenalas con las flechas.", "Tocá «Armar el PDF» y después descargalo o compartilo."],
    preguntas: [PRIVACIDAD, { p: "¿Las fotos pierden calidad?", r: "No. Cada foto entra tal cual, del tamaño de un A4 por el lado largo." }, GRATIS],
  },
  {
    slug: "word-a-pdf",
    nombre: "Word a PDF",
    ejemplo: "contrato.docx → contrato.pdf",
    titulo: "Convertir Word a PDF gratis",
    descripcion: "Pasá un documento de Word (.docx) a PDF con su texto, tablas e imágenes. Gratis y sin subir el archivo.",
    acepta: ["word", "texto"],
    varios: false,
    accion: "Convertir",
    pasos: ["Elegí o soltá el archivo .docx.", "Tocá «Convertir» y después descargalo o compartilo."],
    preguntas: [
      PRIVACIDAD,
      {
        p: "¿Respeta el diseño del documento?",
        r: "Respeta el texto, los títulos, las listas, las tablas y las imágenes. El diseño fino (columnas, cuadros de texto, encabezados de página) puede cambiar.",
      },
      { p: "¿Sirve para archivos .doc viejos?", r: "No. Abrilo en Word o en Google Docs, guardalo como .docx y convertilo acá." },
      GRATIS,
    ],
  },
  {
    slug: "excel-a-pdf",
    nombre: "Excel a PDF",
    ejemplo: "stock.xlsx · precios.csv → PDF",
    titulo: "Convertir Excel o CSV a PDF",
    descripcion: "Pasá una planilla de Excel, LibreOffice o un CSV a PDF, cada hoja como una tabla. Gratis y sin subir el archivo.",
    acepta: ["planilla"],
    varios: false,
    accion: "Convertir",
    pasos: ["Elegí o soltá la planilla (.xlsx, .xls, .ods o .csv).", "Tocá «Convertir» y después descargalo o compartilo."],
    preguntas: [
      PRIVACIDAD,
      { p: "¿Qué pasa con una planilla de varias hojas?", r: "Cada hoja de la planilla sale como una tabla, una después de la otra, en A4 apaisado." },
      GRATIS,
    ],
  },
  {
    slug: "pdf-a-jpg",
    nombre: "PDF a JPG",
    ejemplo: "1 PDF → 12 imágenes",
    titulo: "Convertir PDF a JPG",
    descripcion: "Pasá cada hoja de un PDF a una imagen JPG para compartirla o subirla donde no aceptan PDF. Gratis y sin subir nada.",
    acepta: ["pdf"],
    varios: false,
    accion: "Convertir",
    pasos: ["Elegí o soltá el PDF.", "Tocá «Convertir».", "Descargalo (si son varias hojas, bajan juntas en un .zip) o compartilo."],
    preguntas: [PRIVACIDAD, { p: "¿Qué calidad tienen las imágenes?", r: "Cada hoja sale a buena resolución (unos 2000 píxeles por el lado largo), lista para imprimir o compartir." }, GRATIS],
  },
];

export const porSlug = (slug: string) => HERRAMIENTAS.find((h) => h.slug === slug);

const EXTENSIONES: Record<string, Tipo> = {
  pdf: "pdf",
  jpg: "imagen",
  jpeg: "imagen",
  png: "imagen",
  webp: "imagen",
  docx: "word",
  xlsx: "planilla",
  xlsm: "planilla",
  xls: "planilla",
  ods: "planilla",
  csv: "planilla",
  tsv: "planilla",
  txt: "texto",
};

/** El tipo de un archivo por su extensión (los navegadores no siempre traen el MIME). null: no se puede usar. */
export function tipoDe(archivo: File): Tipo | null {
  const ext = archivo.name.split(".").pop()?.toLowerCase() ?? "";
  if (EXTENSIONES[ext]) return EXTENSIONES[ext];
  if (archivo.type === "application/pdf") return "pdf";
  if (archivo.type.startsWith("image/")) return "imagen";
  return null;
}

/** Lo que va en el `accept` del selector de archivos para una herramienta. */
export function acceptDe(tipos: Tipo[]): string {
  const por: Record<Tipo, string> = {
    pdf: "application/pdf,.pdf",
    imagen: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
    word: ".docx",
    planilla: ".xlsx,.xlsm,.xls,.ods,.csv,.tsv",
    texto: ".txt",
  };
  return tipos.map((t) => por[t]).join(",");
}

/** Las herramientas que sirven para lo que soltaron (unir necesita por lo menos dos), en el orden del catálogo. */
export function herramientasPara(tipos: Tipo[]): Set<string> {
  return new Set(
    HERRAMIENTAS.filter((h) => {
      const cuantos = tipos.filter((t) => h.acepta.includes(t)).length;
      return h.slug === "unir-pdf" ? cuantos >= 2 : cuantos > 0;
    }).map((h) => h.slug),
  );
}

/** Qué sale de usar una herramienta con estos archivos, para el renglón de la portada ("contrato.docx → contrato.pdf"). */
export function resultadoCon(h: Herramienta, archivos: { nombre: string; tipo: Tipo }[]): string {
  const sirven = archivos.filter((a) => h.acepta.includes(a.tipo));
  const n = sirven.length;
  const uno = sirven[0]?.nombre ?? "";
  const base = uno.replace(/\.[^.]+$/, "");
  switch (h.slug) {
    case "unir-pdf":
      return `${n} archivos → 1 PDF`;
    case "imagenes-a-pdf":
      return n === 1 ? `${uno} → ${base}.pdf` : `${n} fotos → 1 PDF`;
    case "separar-pdf":
      return `${uno} → una hoja por PDF`;
    case "ordenar-pdf":
      return `${uno} → mové, girá o sacá hojas`;
    case "comprimir-pdf":
      return n === 1 ? `${uno} → más liviano` : `${n} PDF → más livianos`;
    case "pdf-a-jpg":
      return n === 1 ? `${uno} → un JPG por hoja` : `${n} PDF → JPG por hoja`;
    default:
      return n === 1 ? `${uno} → ${base}.pdf` : `${n} archivos → ${n} PDF`;
  }
}
