// Tipos de documento para elegir antes de leer: los fijos (Factura, Remito) más las plantillas del usuario,
// que son las mismas de la web. Se piden al servidor una vez por sesión.
import { useAuth } from "@clerk/expo";
import { useEffect, useState } from "react";
import { listarPlantillas } from "./api";
import { TIPOS_FIJOS, tipoDePlantilla } from "./tipos-documento";
import type { TipoElegido } from "./tipos";

let enMemoria: TipoElegido[] | null = null;

export function useTipos(): TipoElegido[] {
  const { getToken, isSignedIn } = useAuth();
  const [tipos, setTipos] = useState<TipoElegido[]>(enMemoria ?? TIPOS_FIJOS);

  useEffect(() => {
    if (enMemoria || !isSignedIn) return;
    listarPlantillas(() => getToken())
      .then((ps) => {
        enMemoria = [...TIPOS_FIJOS, ...ps.map(tipoDePlantilla)];
        setTipos(enMemoria);
      })
      .catch((err) => console.warn("[plantillas]", err));
  }, [getToken, isSignedIn]);

  return tipos;
}
