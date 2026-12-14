import type { Metadata } from "next";
import { Suspense } from "react";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { ShieldAlert } from "lucide-react";
import EncabezadoPagina from "../ui/EncabezadoPagina";
import { accesoDe } from "@/lib/auth/acceso";
import { leerAdmin, leerGuardado, resolverAcceso, type OrigenAcceso } from "@/lib/auth/permitidos";
import { leerPro, leerProRegalado, regaloVigente, type ProGuardado, type ProRegalado } from "@/lib/planes";
import { BotonAccion } from "./Controles";
import { cambiarAcceso, quitarRegalo, regalarPro } from "./acciones";

export const metadata: Metadata = { title: "Usuarios · Papelito" };

export default function Admin() {
  return (
    <div className="flex min-h-dvh flex-col bg-hoja">
      <EncabezadoPagina seccion="/admin" titulo="Usuarios" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
        <Suspense fallback={<Cargando />}>
          <Panel />
        </Suspense>
      </main>
    </div>
  );
}

const ORIGEN: Record<OrigenAcceso, { txt: string; cls: string; ayuda: string }> = {
  admin: { txt: "Admin", cls: "text-tapa", ayuda: "Marcado como admin en Clerk" },
  libre: { txt: "Con acceso", cls: "text-ok", ayuda: "Cualquiera que se registra entra" },
  bloqueado: { txt: "Bloqueado", cls: "text-error", ayuda: "Se le quitó el acceso desde este panel" },
};

const fecha = (ms: number | null) =>
  ms ? new Date(ms).toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" }) : "—";

async function Panel() {
  const { userId } = await auth();
  const yo = userId ? await accesoDe(userId) : null;
  if (!yo?.admin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border-[1.5px] border-tapa bg-papel p-6 text-sm">
        <p className="flex items-center gap-2 font-medium text-tinta">
          <ShieldAlert className="size-4 text-aviso" />
          Solo para administradores
        </p>
        <p className="mt-1.5 text-lapiz">Para administrar usuarios, tu usuario tiene que tener admin: true en su metadata pública de Clerk.</p>
      </div>
    );
  }

  const clerk = await clerkClient();
  const { data: usuarios, totalCount } = await clerk.users.getUserList({ limit: 200, orderBy: "-created_at" });

  const filas = usuarios.map((u) => {
    const emails = u.emailAddresses.filter((e) => e.verification?.status === "verified").map((e) => e.emailAddress);
    const principal = u.emailAddresses.find((e) => e.id === u.primaryEmailAddressId)?.emailAddress ?? emails[0] ?? "(sin mail)";
    const r = resolverAcceso({ admin: leerAdmin(u.publicMetadata), guardado: leerGuardado(u.publicMetadata) });
    const pago = leerPro(u.publicMetadata);
    const regalo = leerProRegalado(u.publicMetadata);
    return {
      u,
      principal,
      ...r,
      nombre: [u.firstName, u.lastName].filter(Boolean).join(" "),
      pago: pago && new Date(pago.vence) > new Date() ? pago : null,
      regalo: regaloVigente(regalo) ? regalo : null,
    };
  });
  const bloqueados = filas.filter((f) => f.origen === "bloqueado");
  const resto = filas.filter((f) => f.origen !== "bloqueado");

  return (
    <div className="space-y-6">
      <Seccion titulo={`Usuarios (${resto.length}${totalCount > usuarios.length ? ` de ${totalCount}` : ""})`}>
        {resto.length ? (
          resto.map((f) => <FilaUsuario key={f.u.id} f={f} yo={userId!} />)
        ) : (
          <li className="px-4 py-6 text-center text-sm text-lapiz">Todavía no hay usuarios.</li>
        )}
      </Seccion>

      {bloqueados.length > 0 && (
        <Seccion titulo={`Bloqueados (${bloqueados.length})`} descripcion="No pueden usar la app hasta que les devuelvas el acceso.">
          {bloqueados.map((f) => (
            <FilaUsuario key={f.u.id} f={f} yo={userId!} />
          ))}
        </Seccion>
      )}

      <p className="text-xs text-lapiz">
        Cualquiera que se registra puede usar la app. Regalar Pro le da lectura sin límite (salvo el tope diario) sin pasar por la
        tienda; si después se suscribe, vale lo que dure más. Los administradores se marcan en Clerk con{" "}
        <code className="rounded bg-elegido px-1">admin: true</code> en la metadata pública del usuario.
      </p>
    </div>
  );
}

type Fila = {
  u: { id: string; imageUrl: string; createdAt: number; lastSignInAt: number | null };
  principal: string;
  nombre: string;
  permitido: boolean;
  origen: OrigenAcceso;
  /** Suscripción pagada vigente. */
  pago: ProGuardado | null;
  /** Pro regalado vigente. */
  regalo: ProRegalado | null;
};

function FilaUsuario({ f, yo }: { f: Fila; yo: string }) {
  const badge = ORIGEN[f.origen];
  const esYo = f.u.id === yo;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={f.u.imageUrl} alt="" className="size-8 shrink-0 rounded-full bg-elegido" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-tinta">
          {f.nombre || f.principal} {esYo && <span className="font-normal text-lapiz">(vos)</span>}
        </p>
        <p className="truncate text-xs text-lapiz">
          {f.nombre ? `${f.principal} · ` : ""}alta {fecha(f.u.createdAt)} · último ingreso {fecha(f.u.lastSignInAt)}
        </p>
      </div>
      {f.origen === "libre" && <ControlPro f={f} />}
      <span title={badge.ayuda} className={`inline-flex items-center text-xs font-medium ${badge.cls}`}>
        {badge.txt}
      </span>
      <div className="flex w-28 justify-end">
        {f.origen === "admin" || esYo ? null : f.permitido ? (
          <form action={cambiarAcceso}>
            <input type="hidden" name="userId" value={f.u.id} />
            <input type="hidden" name="acceso" value="bloqueado" />
            <BotonAccion peligro>Quitar acceso</BotonAccion>
          </form>
        ) : (
          <form action={cambiarAcceso}>
            <input type="hidden" name="userId" value={f.u.id} />
            <input type="hidden" name="acceso" value="" />
            <BotonAccion>Devolver acceso</BotonAccion>
          </form>
        )}
      </div>
    </li>
  );
}

const DURACIONES = [
  { valor: "1", txt: "1 mes" },
  { valor: "3", txt: "3 meses" },
  { valor: "6", txt: "6 meses" },
  { valor: "12", txt: "1 año" },
  { valor: "siempre", txt: "Sin vencimiento" },
];

const PRO = "text-tapa";

/** Pro de la persona: la suscripción pagada, el regalo (con botón para quitarlo) o el formulario para regalarlo. */
function ControlPro({ f }: { f: Fila }) {
  if (f.pago) {
    return (
      <span title="Paga la suscripción en la tienda" className={`inline-flex items-center text-xs font-medium ${PRO}`}>
        Pro pagado · hasta {fecha(Date.parse(f.pago.vence))}
      </span>
    );
  }
  if (f.regalo) {
    return (
      <div className="flex items-center gap-1">
        <span title={`Regalado el ${fecha(Date.parse(f.regalo.desde))}`} className={`inline-flex items-center text-xs font-medium ${PRO}`}>
          Pro regalado · {f.regalo.vence ? `hasta ${fecha(Date.parse(f.regalo.vence))}` : "sin vencimiento"}
        </span>
        <form action={quitarRegalo}>
          <input type="hidden" name="userId" value={f.u.id} />
          <BotonAccion peligro>Quitar Pro</BotonAccion>
        </form>
      </div>
    );
  }
  return (
    <form action={regalarPro} className="flex items-center gap-1">
      <input type="hidden" name="userId" value={f.u.id} />
      <label className="sr-only" htmlFor={`duracion-${f.u.id}`}>
        Duración del regalo
      </label>
      <select
        id={`duracion-${f.u.id}`}
        name="duracion"
        defaultValue="1"
        className="h-7 rounded-lg border border-renglon bg-papel px-1.5 text-xs text-tinta focus-visible:outline-2 focus-visible:outline-tapa"
      >
        {DURACIONES.map((d) => (
          <option key={d.valor} value={d.valor}>
            {d.txt}
          </option>
        ))}
      </select>
      <BotonAccion>Regalar Pro</BotonAccion>
    </form>
  );
}

function Seccion({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-cond text-base font-bold uppercase tracking-[0.04em] text-tapa">{titulo}</h2>
      {descripcion && <p className="mt-0.5 text-sm text-lapiz">{descripcion}</p>}
      <ul className="mt-2 divide-y divide-renglon border-y border-renglon">{children}</ul>
    </section>
  );
}

function Cargando() {
  return (
    <div className="space-y-3" aria-label="Cargando usuarios">
      <div className="h-28 animate-pulse border-y border-renglon bg-elegido/40" />
      <div className="h-64 animate-pulse border-y border-renglon bg-elegido/40" />
    </div>
  );
}
