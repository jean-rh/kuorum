import type { Metadata } from "next";
import Link from "next/link";
import { Contacto, DocumentoLegal, Seccion } from "@/components/legal";
import { ACTUALIZADO, correoContacto } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Términos de uso · Kuorum",
  description: "Reglas para usar Kuorum: a dónde va el dinero, quién hace los reembolsos y qué no se permite.",
  alternates: { canonical: "/terminos" },
};

export default function Terminos() {
  const correo = correoContacto();
  return (
    <DocumentoLegal
      otro={{ href: "/privacidad", texto: "Aviso de privacidad" }}
      titulo="Términos de uso"
      actualizado={ACTUALIZADO}
      resumen={
        <p>
          Kuorum solo genera los cobros CoDi. El dinero va directo al organizador, y él responde por su oferta y por
          los reembolsos.
        </p>
      }
    >
      <Seccion titulo="Qué es Kuorum">
        <p>
          Kuorum es un proyecto de Jean para el Hackatón México 2026 de pey. Sirve para apartar y cobrar con CoDi
          lugares de un evento, piezas de un producto o pedidos de una preventa, solo o en grupo.
        </p>
        <p>
          <strong className="text-texto">
            No es un producto oficial de pey ni de Banco de México
          </strong>
          , y ninguno de los dos lo respalda. CoDi es una marca de Banco de México.
        </p>
      </Seccion>

      <Seccion titulo="A dónde va el dinero">
        <p>
          Cuando pagas, el dinero va directo a la cuenta del organizador de la oferta, a través de pey. Kuorum no
          recibe, guarda ni administra tu dinero.
        </p>
        <p>
          Tu lugar queda confirmado solo cuando pey nos avisa que el pago llegó. Si el tiempo para pagar se acaba, el
          lugar se libera.
        </p>
      </Seccion>

      <Seccion titulo="Reembolsos y la oferta">
        <p>
          Los reembolsos son responsabilidad del organizador. También lo es lo que ofrece: que el evento, el producto
          o la preventa exista y se entregue como lo describe. Si algo sale mal, contacta primero al organizador;
          Kuorum le muestra en su panel los pagos que necesitan reembolso.
        </p>
        <p>
          En modo Todo o nada, si no se junta el mínimo antes de la fecha límite, no se cobra a nadie.
        </p>
      </Seccion>

      <Seccion titulo="Qué no se permite">
        <p>Está prohibido usar Kuorum para:</p>
        <ul>
          <li>Apuestas, rifas o sorteos.</li>
          <li>Torneos con entrada pagada en juegos que no lo permiten.</li>
          <li>Cualquier actividad que las reglas de pey prohíban o que sea ilegal.</li>
          <li>Engañar a quien paga o cobrar algo que no vas a entregar.</li>
        </ul>
        <p>Podemos quitar una oferta que rompa estas reglas sin previo aviso.</p>
      </Seccion>

      <Seccion titulo="Si organizas una oferta">
        <p>
          Al crearla aceptas estos términos. Te comprometes a describirla con la verdad, a cumplir lo que ofreces, a
          usar los datos de quienes pagan solo para esa oferta y a hacer los reembolsos que correspondan.
        </p>
      </Seccion>

      <Seccion titulo="Sin garantías">
        <p>
          Es un proyecto de hackatón: hacemos lo posible para que funcione bien, pero puede tener fallas o dejar de
          estar disponible. Kuorum no responde por lo que acuerden el organizador y quien paga.
        </p>
      </Seccion>

      <Seccion titulo="Tus datos y contacto">
        <p>
          Lee el{" "}
          <Link href="/privacidad" className="font-medium text-violeta-texto underline underline-offset-2">
            aviso de privacidad
          </Link>
          . Dudas: <Contacto correo={correo} />.
        </p>
      </Seccion>
    </DocumentoLegal>
  );
}
