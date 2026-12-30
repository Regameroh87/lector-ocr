import type { Metadata } from "next";
import Link from "next/link";
import { ACTUALIZADA, CONTACTO_EMAIL, RESPONSABLE } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Política de privacidad · Papelito",
  description: "Qué datos usa Papelito, para qué, dónde se guardan y cómo ejercer tus derechos.",
};

export default function Privacidad() {
  return (
    <>
      <h1>Política de privacidad</h1>
      <p className="text-sm text-[#5f6779]">Última actualización: {ACTUALIZADA}</p>

      <p className="mt-6!">
        Papelito lee facturas, tickets, remitos y otros comprobantes argentinos a partir de una foto o un PDF, y te
        devuelve sus datos ordenados para controlarlos y exportarlos. Funciona como app para Android e iOS y como sitio
        web. El responsable de Papelito y de los datos que trata es {RESPONSABLE}. Esta política explica qué datos
        usamos, para qué, dónde quedan y cómo ejercer tus derechos.
      </p>

      <h2>Qué datos usamos</h2>
      <ul>
        <li>
          <strong>Tu cuenta.</strong> Tu email y tu nombre. Si ingresás con Google, también la foto de perfil que te da
          Google.
        </li>
        <li>
          <strong>Los comprobantes que leés.</strong> Las fotos y los PDF que escaneás o elegís se mandan a nuestro
          servidor para leerlos. El servidor no guarda la imagen: la usa para sacar los datos y la descarta. Los
          documentos, las fotos y los datos leídos quedan guardados en tu teléfono.
        </li>
        <li>
          <strong>Los gastos e ingresos que anotás en Caja.</strong> Si los dictás o los escribís, el audio o el texto
          se manda a nuestro servidor para entenderlo. El servidor no los guarda: saca los movimientos y los descarta.
          El audio se borra también de tu teléfono después de leerlo; los movimientos y lo que dijiste, por escrito,
          quedan solo ahí. El micrófono se usa únicamente mientras grabás.
        </li>
        <li>
          <strong>Archivos que pasás del teléfono a la compu.</strong> Si usás «Usar el teléfono», el teléfono cifra
          cada archivo con una clave que solo tiene tu compu (va en el código QR y nunca llega a nuestro servidor).
          El servidor guarda esos pedazos cifrados, que no puede abrir, hasta que tu compu los retira: se borran en
          ese momento o, como mucho, a los 15 minutos. Para evitar abusos anotamos un resumen irreversible (hash) de
          la dirección IP que abre cada conexión, no la dirección.
        </li>
        <li>
          <strong>Plantillas.</strong> Si creás una plantilla de lectura (qué datos sacar de un tipo de documento),
          se guarda en el servidor junto con tu cuenta.
        </li>
        <li>
          <strong>Uso.</strong> De cada lectura anotamos la fecha, el tipo de pedido, tu plan y lo que nos costó
          procesarla. Con eso llevamos la cuenta de tus lecturas de regalo y del uso de la app. No incluye el
          contenido del comprobante ni de lo que anotás en Caja.
        </li>
        <li>
          <strong>Suscripción.</strong> Si pagás Papelito Pro, el cobro lo hace Google Play o la App Store.
          Recibimos el estado de tu suscripción (plan y vencimiento), nunca los datos de tu tarjeta.
        </li>
      </ul>

      <h2>Para qué los usamos</h2>
      <ul>
        <li>Leer tus comprobantes y devolverte los datos.</li>
        <li>
          Verificar en ARCA que un comprobante exista. Para eso enviamos a ARCA el CUIT del emisor, el tipo, el punto
          de venta, el número, la fecha, el importe y el CAE del comprobante.
        </li>
        <li>Controlar las lecturas de regalo y habilitar Papelito Pro mientras tu suscripción esté vigente.</li>
        <li>Responderte si nos escribís y resolver problemas técnicos.</li>
      </ul>
      <p>
        No vendemos tus datos, no mostramos publicidad y no usamos tus comprobantes para nada que no sea leerlos para
        vos.
      </p>

      <h2>Quién los procesa</h2>
      <p>Usamos estos servicios para que Papelito funcione. Cada uno recibe solo lo necesario para su parte:</p>
      <ul>
        <li>
          <strong>Clerk</strong>: cuentas e inicio de sesión.
        </li>
        <li>
          <strong>Vercel</strong>: el servidor y el sitio web.
        </li>
        <li>
          <strong>Neon</strong>: la base de datos con las plantillas y el registro de uso, en Estados Unidos.
        </li>
        <li>
          <strong>OpenRouter</strong>: le pasa cada imagen, audio o texto al modelo de inteligencia artificial que lo lee (de
          empresas como OpenAI, Anthropic, Google, Alibaba o Mistral) y nos devuelve los datos.
        </li>
        <li>
          <strong>RevenueCat</strong>, <strong>Google Play</strong> y la <strong>App Store</strong>: los pagos y el
          estado de las suscripciones.
        </li>
        <li>
          <strong>ARCA</strong>: la verificación de comprobantes.
        </li>
      </ul>
      <p>
        Algunos de estos servicios funcionan fuera de la Argentina, principalmente en Estados Unidos. Todo viaja
        cifrado (HTTPS).
      </p>

      <h2>Lo que queda en tu teléfono</h2>
      <p>
        Los documentos escaneados, sus fotos, las carpetas, los datos leídos y los movimientos de Caja se guardan solo en tu teléfono. No los
        subimos a ninguna nube. Si los exportás o compartís (por ejemplo, un Excel), vos elegís a dónde van. Si
        desinstalás la app, se borran del teléfono.
      </p>

      <h2>Cuánto tiempo los guardamos</h2>
      <p>
        Mientras tengas la cuenta. Si la eliminás, borramos tu cuenta, tus plantillas y tu registro de uso. Los
        registros de compra los conservan Google Play, la App Store y RevenueCat según sus propias obligaciones. Cómo
        pedir el borrado está en <Link href="/legal/eliminar-cuenta">Eliminar tu cuenta</Link>.
      </p>

      <h2>Tus derechos</h2>
      <p>
        Podés pedir en cualquier momento ver, corregir o borrar tus datos, escribiendo a{" "}
        <a href={`mailto:${CONTACTO_EMAIL}`}>{CONTACTO_EMAIL}</a>. Te respondemos dentro de los 10 días corridos si
        pedís ver tus datos, y de los 5 días hábiles si pedís corregirlos o borrarlos, como fija la Ley 25.326 de Protección de Datos Personales.
      </p>
      <p>
        La Agencia de Acceso a la Información Pública, en su carácter de Órgano de Control de la Ley 25.326, tiene la
        atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por
        incumplimiento de las normas vigentes en materia de protección de datos personales.
      </p>

      <h2>Menores de edad</h2>
      <p>Papelito está pensado para mayores de 18 años. No buscamos datos de menores.</p>

      <h2>Cambios</h2>
      <p>
        Si cambiamos esta política, actualizamos la fecha de arriba. Si el cambio es importante, te avisamos en la
        app.
      </p>

      <h2>Contacto</h2>
      <p>
        {RESPONSABLE} · <a href={`mailto:${CONTACTO_EMAIL}`}>{CONTACTO_EMAIL}</a>
      </p>
    </>
  );
}
