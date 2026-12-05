import type { Metadata } from "next";
import Link from "next/link";
import { Contacto, DocumentoLegal, Seccion } from "@/components/legal";
import { ACTUALIZADO, correoContacto } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Aviso de privacidad · Kuorum",
  description: "Qué datos pide Kuorum, para qué los usa, con quién los comparte y cómo pedir que los corrijamos o borremos.",
  alternates: { canonical: "/privacidad" },
};

export default function Privacidad() {
  const correo = correoContacto();
  return (
    <DocumentoLegal
      otro={{ href: "/terminos", texto: "Términos de uso" }}
      titulo="Aviso de privacidad"
      actualizado={ACTUALIZADO}
      resumen={
        <p>
          Pedimos lo mínimo para cobrarte con CoDi y apartar tu lugar: un alias y tu celular. No vendemos tus datos
          ni los usamos para publicidad.
        </p>
      }
    >
      <Seccion titulo="Quién es el responsable">
        <p>
          Kuorum es un proyecto de Jean para el Hackatón México 2026 de pey. Jean es responsable del uso y la
          protección de tus datos personales, conforme a la Ley Federal de Protección de Datos Personales en Posesión
          de los Particulares. Contacto: <Contacto correo={correo} />.
        </p>
      </Seccion>

      <Seccion titulo="Qué datos pedimos">
        <ul>
          <li>
            <strong className="text-texto">Si apartas o pagas:</strong> un alias (cómo te llamamos) y tu número de
            celular.
          </li>
          <li>
            <strong className="text-texto">Si organizas una oferta:</strong> tu correo electrónico, para entrar a tu
            panel. Si quieres, también tu WhatsApp para dudas.
          </li>
          <li>
            <strong className="text-texto">Datos técnicos:</strong> el folio y el estado de cada cobro. Si buscas un
            comprobante perdido, guardamos una huella cifrada de tu IP (no la IP) por un día, para limitar intentos.
          </li>
        </ul>
        <p>No pedimos datos sensibles, ni datos bancarios: el pago se hace desde la app de tu banco.</p>
      </Seccion>

      <Seccion titulo="Para qué los usamos">
        <ul>
          <li>Generar el cobro CoDi y enviarlo a tu celular.</li>
          <li>Confirmar tu lugar y darte tu comprobante.</li>
          <li>
            Si te formas en una lista de espera, darte un lugar cuando se libere. Ahí no te cobramos nada hasta que
            tú toques “Pagar”.
          </li>
          <li>Que el organizador de la oferta pueda contactarte o devolverte tu dinero si hace falta.</li>
          <li>
            Si el organizador nos da su WhatsApp para dudas, abrir un chat con él cuando tocas “Escríbele al
            organizador”. Su número no se muestra en la página ni se publica de otra forma: solo lo usamos en ese
            enlace, y lo ves en WhatsApp cuando decides escribirle. Lo que le escribas lo manejan él y WhatsApp,
            no Kuorum. El organizador puede quitarlo en cualquier momento desde su panel.
          </li>
        </ul>
        <p>No los usamos para nada más.</p>
      </Seccion>

      <Seccion titulo="Con quién los compartimos">
        <ul>
          <li>
            <strong className="text-texto">pey</strong>, que procesa el cobro CoDi: recibe tu celular, el monto y el
            concepto.
          </li>
          <li>
            <strong className="text-texto">El organizador de la oferta</strong> en la que apartas: ve tu alias, tu
            celular y el estado de tu pago.
          </li>
        </ul>
        <p>
          Estas transferencias son necesarias para darte el servicio, así que no requieren tu consentimiento aparte.
          También usamos proveedores que guardan la información por nosotros (base de datos y hospedaje), sin
          usarla para fines propios. Solo daríamos datos a una autoridad si la ley nos obliga.
        </p>
      </Seccion>

      <Seccion titulo="Cuánto tiempo los guardamos">
        <p>
          Mientras la oferta esté activa y hasta 12 meses después de su fecha límite, para aclaraciones y reembolsos.
          Pasado ese plazo, una tarea diaria borra tu alias y tu celular. El organizador conserva solo montos y folios,
          sin datos tuyos. Si te formaste en una lista de espera y no te tocó lugar, tu alias y tu celular de la
          fila se borran un día después de la fecha límite.
        </p>
        <p>
          Si hay un reembolso pendiente, los guardamos hasta que se resuelva. Si nos pides borrarlos antes, lo hacemos
          en cuanto no haga falta para un cobro o reembolso pendiente.
        </p>
      </Seccion>

      <Seccion titulo="Tus derechos (ARCO)">
        <p>
          Puedes pedir acceso a tus datos, corregirlos, cancelarlos (borrarlos) u oponerte a su uso, y retirar tu
          consentimiento. Escríbenos a <Contacto correo={correo} /> con tu nombre o alias, tu celular, el folio de tu
          apartado (K-1234567) si lo tienes y qué quieres que hagamos.
        </p>
        <p>
          Te respondemos en un máximo de 20 días hábiles y, si procede, lo hacemos dentro de los 15 días hábiles
          siguientes. Es gratis.
        </p>
      </Seccion>

      <Seccion titulo="Cambios a este aviso">
        <p>
          Si cambia, lo publicamos en esta misma página con la nueva fecha. Lee también los{" "}
          <Link href="/terminos" className="font-medium text-violeta-texto underline underline-offset-2">
            términos de uso
          </Link>
          .
        </p>
      </Seccion>
    </DocumentoLegal>
  );
}
