// Lo que se dice al borrar: igual desde la lista y desde un documento.
import { DIAS_PAPELERA, recuperarDocumentos } from "@/lib/almacen";
import { avisar } from "./avisos";

export function textoBorrar(n: number): string {
  return n === 1
    ? `Va a la papelera. Lo podés recuperar durante ${DIAS_PAPELERA} días.`
    : `Van a la papelera. Los podés recuperar durante ${DIAS_PAPELERA} días.`;
}

/** Aviso de que se borraron, con "Deshacer". */
export function avisarBorrados(ids: string[]) {
  const n = ids.length;
  avisar("ok", n === 1 ? "Documento borrado" : `${n} documentos borrados`, n === 1 ? "Está en la papelera." : "Están en la papelera.", {
    texto: "Deshacer",
    onPress: () => {
      if (!recuperarDocumentos(ids)) avisar("error", "No se pudo deshacer", "Revisá la lista y volvé a intentar.");
    },
  });
}
