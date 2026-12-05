import { Aviso } from "@/components/ui/aviso";

// Aviso arriba del panel cuando algo necesita al organizador: pagos no
// disponibles (pey rechazó los cobros con INVALID_STATE), cobros que pey no
// pudo crear (últimas 24 h), pagos en revisión (monto distinto) y pagos por
// devolver. Se usa en /panel (todas las ofertas) y en /panel/[oferta]. Solo
// muestra lo que dice la base.

export type ConteoAtencion = {
  cobrosFallidos: number;
  pagosNoDisponibles: number;
  enRevision: number;
  porDevolver: number;
};

function plural(n: number, uno: string, varios: string) {
  return `${n.toLocaleString("es-MX")} ${n === 1 ? uno : varios}`;
}

// Texto corto para la tarjeta de una oferta: "2 cobros fallidos · 1 pago en revisión".
export function resumenAtencion({ cobrosFallidos, pagosNoDisponibles, enRevision, porDevolver }: ConteoAtencion): string | null {
  const partes = [
    pagosNoDisponibles ? "Pagos no disponibles" : null,
    cobrosFallidos ? plural(cobrosFallidos, "cobro fallido", "cobros fallidos") : null,
    enRevision ? plural(enRevision, "pago en revisión", "pagos en revisión") : null,
    porDevolver ? plural(porDevolver, "pago por devolver", "pagos por devolver") : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

export function AvisoAtencion({
  conteo,
  titulo,
  className = "",
}: {
  conteo: ConteoAtencion;
  titulo: string;
  className?: string;
}) {
  const { cobrosFallidos, pagosNoDisponibles, enRevision, porDevolver } = conteo;
  if (!cobrosFallidos && !pagosNoDisponibles && !enRevision && !porDevolver) return null;
  const porAtender = enRevision + porDevolver;

  return (
    <Aviso tipo={porAtender || pagosNoDisponibles ? "error" : "advertencia"} titulo={titulo} className={className} role="status">
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {pagosNoDisponibles ? (
          <li>
            <strong className="font-semibold text-texto">Los pagos no están disponibles.</strong> pey rechazó{" "}
            {plural(pagosNoDisponibles, "cobro", "cobros")} porque la cuenta de cobro no tiene CoDi habilitado
            (INVALID_STATE). Nadie puede pagar hasta que se active en pey: quienes intentan apartar ven un aviso y sus
            lugares se liberan. El aviso se quita solo cuando un cobro vuelve a salir.
          </li>
        ) : null}
        {cobrosFallidos ? (
          <li>
            {plural(cobrosFallidos, "cobro no se pudo crear", "cobros no se pudieron crear")} en pey en las últimas 24
            horas.{" "}
            {cobrosFallidos === 1
              ? "Esa persona vio un error y puede volver a intentarlo"
              : "Esas personas vieron un error y pueden volver a intentarlo"}
            ; si sigue pasando, revisa tu cuenta de pey.
          </li>
        ) : null}
        {enRevision ? (
          <li>
            {plural(enRevision, "pago llegó", "pagos llegaron")} con un monto distinto al esperado y{" "}
            {enRevision === 1 ? "está" : "están"} en revisión.
          </li>
        ) : null}
        {porDevolver ? (
          <li>
            {plural(porDevolver, "pago llegó tarde", "pagos llegaron tarde")} o de más y{" "}
            {porDevolver === 1 ? "hay que devolverlo" : "hay que devolverlos"}.
          </li>
        ) : null}
      </ul>
      {porAtender ? (
        <a
          href="#pagos-por-atender"
          className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-texto underline underline-offset-2"
        >
          Ver pagos por atender
        </a>
      ) : null}
    </Aviso>
  );
}
