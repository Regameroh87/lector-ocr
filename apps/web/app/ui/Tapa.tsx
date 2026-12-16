"use client";

// La tapa azul del cuaderno, una sola para toda la web: con y sin sesión. Siempre está Herramientas (la
// portada, "/"; ahí también se entra a leer documentos); con sesión se suman Consultar CUIT, Papelito Pro, Configuración
// (con las plantillas adentro), Usuarios para admin y la cuenta. Todo a un clic, sin menú "Más". Sin sesión, "La app" y los botones para entrar.
import { useEffect, useState } from "react";
import Link from "next/link";
import { UserButton, useAuth } from "@clerk/nextjs";
import { MarcaBarquito, claseBotonTapa } from "./libreta";
import MostrarSeccionActiva from "./MostrarSeccionActiva";
import { olvidarLotes } from "./lote";

export type Seccion = "/" | "/leer-facturas" | "/plantillas" | "/cuit" | "/configuracion" | "/planes" | "/admin";

const claseSeccion = (on: boolean) =>
  `whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white ${
    on ? "bg-white/15 font-semibold text-white" : "text-tapa-clara hover:bg-white/10 hover:text-white"
  }`;

/**
 * `sesion`: la pantalla solo existe con sesión (la app), así no parpadea "Ingresar" mientras carga Clerk.
 * `children` va a la derecha (las acciones de la pantalla); `debajo` es una segunda fila dentro de la tapa.
 */
export function Tapa({ activa, admin, sesion, children, debajo }: { activa?: Seccion; admin?: boolean; sesion?: boolean; children?: React.ReactNode; debajo?: React.ReactNode }) {
  const { isSignedIn, isLoaded } = useAuth();
  const conSesion = sesion || isSignedIn === true;
  // Mientras Clerk carga, las páginas públicas muestran "Ingresar": casi todos los que llegan no tienen sesión.
  const sinSesion = !sesion && !(isLoaded && isSignedIn);
  const enConfiguracion = activa === "/configuracion" || activa === "/plantillas";
  // Con la página bajada, la tapa (pegada arriba) se aclara: azul translúcido con la hoja borrosa por debajo.
  const bajada = useBajada();
  // Al cerrar sesión se borran del navegador los documentos que quedaron abiertos en Leer facturas.
  useEffect(() => {
    if (isLoaded && !isSignedIn) olvidarLotes();
  }, [isLoaded, isSignedIn]);

  return (
    // La tapa no se mueve al pasar de página: es el ancla (globals.css, "Transiciones"). El nombre de transición la
    // vuelve una capa propia: z-30 la deja arriba de la hoja, si no el menú "Más" queda tapado.
    <header
      style={{ viewTransitionName: "tapa" }}
      className={`sticky top-0 z-30 shrink-0 text-white transition-[background-color,backdrop-filter] duration-300 ease-out ${
        bajada ? "bg-tapa/80 backdrop-blur-md backdrop-saturate-150" : "bg-tapa"
      }`}
    >
      <div className="flex min-h-16 flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
          <MarcaBarquito />
          <span className="font-cond text-2xl leading-none font-bold">Papelito</span>
        </Link>

        {/* En el teléfono las secciones bajan a su propia fila, con scroll de costado. */}
        <div className="order-last -mx-1 flex w-full items-center gap-1 md:order-none md:w-auto">
          <nav aria-label="Secciones" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            <Link href="/" aria-current={activa === "/" ? "page" : undefined} className={claseSeccion(activa === "/")}>
              Herramientas
            </Link>
            {conSesion ? (
              <>
                <Link href="/cuit" aria-current={activa === "/cuit" ? "page" : undefined} className={claseSeccion(activa === "/cuit")}>
                  Consultar CUIT
                </Link>
                <Link href="/planes" aria-current={activa === "/planes" ? "page" : undefined} className={claseSeccion(activa === "/planes")}>
                  Papelito Pro
                </Link>
                {/* Las plantillas son parte de Configuración: en sus páginas queda marcada esta pestaña. */}
                <Link href="/configuracion" aria-current={enConfiguracion ? "page" : undefined} className={claseSeccion(enConfiguracion)}>
                  Configuración
                </Link>
                {admin && (
                  <Link href="/admin" aria-current={activa === "/admin" ? "page" : undefined} className={claseSeccion(activa === "/admin")}>
                    Usuarios
                  </Link>
                )}
              </>
            ) : (
              <Link href="/#app" className={claseSeccion(false)}>
                La app
              </Link>
            )}
            <MostrarSeccionActiva />
          </nav>
        </div>

        <div className="ml-auto flex min-h-10 items-center gap-2">
          {children}
          {conSesion && (
            <span className="ml-1 flex size-9 items-center justify-center rounded-full bg-white/10">
              <UserButton />
            </span>
          )}
          {sinSesion && (
            <>
              <Link href="/sign-up" className={claseBotonTapa("secundario", "hidden sm:inline-flex")}>
                Crear cuenta
              </Link>
              <Link href="/sign-in" className={claseBotonTapa("principal")}>
                Ingresar
              </Link>
            </>
          )}
        </div>
      </div>
      {debajo}
    </header>
  );
}

/** Si la página ya bajó un poco: la tapa pegada arriba se vuelve translúcida. */
function useBajada() {
  const [bajada, setBajada] = useState(false);
  useEffect(() => {
    const mirar = () => setBajada(window.scrollY > 8);
    mirar();
    window.addEventListener("scroll", mirar, { passive: true });
    return () => window.removeEventListener("scroll", mirar);
  }, []);
  return bajada;
}
