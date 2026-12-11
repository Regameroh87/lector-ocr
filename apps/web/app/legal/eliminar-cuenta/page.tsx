import type { Metadata } from "next";
import Link from "next/link";
import { ACTUALIZADA, CONTACTO_EMAIL, MAILTO_BORRADO } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Eliminar tu cuenta · Papelito",
  description: "Cómo pedir que borremos tu cuenta de Papelito y qué datos se eliminan.",
};

export default function EliminarCuenta() {
  return (
    <>
      <h1>Eliminar tu cuenta de Papelito</h1>
      <p className="text-sm text-[#5f6779]">Última actualización: {ACTUALIZADA}</p>

      <p className="mt-6!">
        Papelito es una app para leer facturas, tickets y remitos. Podés borrar tu cuenta y todos los datos que
        guardamos de ella desde la app, o pedírnoslo por email.
      </p>

      <h2>Desde la app</h2>
      <ol>
        <li>Abrí Papelito con tu cuenta y tocá tu foto, arriba a la derecha.</li>
        <li>
          Entrá en <strong>Seguridad</strong> y tocá <strong>Eliminar cuenta</strong>.
        </li>
        <li>Confirmá. La cuenta y sus datos se borran en el momento.</li>
      </ol>
      <h2>Por email</h2>
      <p>Si ya no tenés la app o no podés ingresar:</p>
      <ol>
        <li>
          Escribinos a <a href={MAILTO_BORRADO}>{CONTACTO_EMAIL}</a> desde el email con el que ingresás a Papelito,
          con el asunto «Eliminar mi cuenta de Papelito».
        </li>
        <li>Te confirmamos por email que recibimos el pedido.</li>
        <li>Borramos la cuenta dentro de los 5 días hábiles y te avisamos cuando esté hecho.</li>
      </ol>
      <p className="mt-6!">
        <a
          href={MAILTO_BORRADO}
          className="inline-flex h-12 items-center rounded-2xl bg-[#1f3a93] px-6 font-semibold text-white! no-underline! hover:bg-[#17307d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f3a93]"
        >
          Escribir el pedido ahora
        </a>
      </p>

      <h2>Qué se borra</h2>
      <ul>
        <li>Tu cuenta: email, nombre y foto de perfil.</li>
        <li>Las plantillas de lectura privadas que creaste.</li>
        <li>El registro de tus lecturas y el estado de Papelito Pro.</li>
      </ul>

      <h2>Qué no se borra</h2>
      <ul>
        <li>
          <strong>Los registros de compra</strong> de Papelito Pro los guardan Google Play, la App Store y RevenueCat,
          según sus propias obligaciones legales y contables.
        </li>
        <li>
          <strong>Los documentos de tu teléfono</strong> no pasan por nuestros servidores, así que no los podemos
          borrar nosotros: se borran desde la app o al desinstalarla.
        </li>
      </ul>

      <h2>Antes de pedirlo</h2>
      <ul>
        <li>
          <strong>Cancelá tu suscripción.</strong> Borrar la cuenta no frena los cobros de Papelito Pro. Se cancela
          en Google Play (Pagos y suscripciones) o en la App Store (Ajustes, tu nombre, Suscripciones).
        </li>
        <li>
          <strong>Exportá lo que quieras guardar.</strong> Si necesitás tus comprobantes, armá el Excel antes de
          borrar la app.
        </li>
      </ul>

      <p className="mt-10!">
        Para saber qué datos usamos y para qué, mirá la <Link href="/legal/privacidad">política de privacidad</Link>.
      </p>
    </>
  );
}
