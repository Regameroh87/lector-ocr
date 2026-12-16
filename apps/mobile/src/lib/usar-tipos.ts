// Tipos de documento para elegir antes de leer: los fijos (Factura, Remito) más las plantillas del usuario,
// que son las mismas de la web (personales: cada cuenta ve las suyas). Se piden al servidor al abrir la
// pantalla y cada vez que la app vuelve al frente, así aparece enseguida una plantilla recién armada en la web.
import { useAuth } from "@clerk/expo";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { listarPlantillas } from "./api";
import { TIPOS_FIJOS, tipoDePlantilla } from "./tipos-documento";
import type { TipoElegido } from "./tipos";

/** Lo último que llegó, con la cuenta a la que pertenece: si entra otra cuenta, no se muestran las de la anterior. */
let enMemoria: { userId: string; tipos: TipoElegido[] } | null = null;

export function useTipos(): TipoElegido[] {
  const { getToken, isSignedIn, userId } = useAuth();
  const [ultimo, setUltimo] = useState(enMemoria);
  // getToken por ref: si cambiara en cada render, el efecto volvería a pedir las plantillas sin parar.
  const token = useRef(getToken);
  useEffect(() => {
    token.current = getToken;
  });

  useEffect(() => {
    if (!isSignedIn || !userId) return;
    let vivo = true;
    const traer = () =>
      listarPlantillas(() => token.current())
        .then((ps) => {
          enMemoria = { userId, tipos: [...TIPOS_FIJOS, ...ps.map(tipoDePlantilla)] };
          if (vivo) setUltimo(enMemoria);
        })
        .catch((err) => console.warn("[plantillas]", err));
    traer();
    const sub = AppState.addEventListener("change", (estado) => {
      if (estado === "active") traer();
    });
    return () => {
      vivo = false;
      sub.remove();
    };
  }, [isSignedIn, userId]);

  return ultimo && ultimo.userId === userId ? ultimo.tipos : TIPOS_FIJOS;
}
