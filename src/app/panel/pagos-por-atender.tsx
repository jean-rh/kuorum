import { Etiqueta } from "@/components/ui/etiqueta";
import { Tarjeta } from "@/components/ui/tarjeta";
import { formatearPesos } from "@/lib/ofertas/textos";
import { type PagoPorAtender, ESTADO_APARTADO, folio } from "@/lib/panel/tipos";
import { BotonResolver } from "./boton-resolver";

// Pagos por devolver y pagos en revisión. Se usa en /panel (todas las ofertas)
// y en el detalle de una oferta (sin repetir su nombre).
export function PagosPorAtender({
  pagos,
  conOferta = true,
  onResuelto,
}: {
  pagos: PagoPorAtender[];
  conOferta?: boolean;
  onResuelto?: () => void;
}) {
  return (
    <section id="pagos-por-atender" className="mt-10 scroll-mt-6">
      <h2 className="font-titulo text-xl font-bold text-texto">Pagos por atender</h2>
      <p className="mt-1 text-sm text-texto/60">Pagos que llegaron, pero no se pudieron confirmar solos.</p>
      {pagos.length === 0 ? (
        <Tarjeta className="mt-4 text-sm text-texto/60" relleno="ninguno">
          <p className="p-4">Nada por atender. Todo en orden.</p>
        </Tarjeta>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {pagos.map((p) => {
            const devolver = p.estado === "reembolso_pendiente";
            const etiqueta = devolver ? ESTADO_APARTADO.reembolso_pendiente : ESTADO_APARTADO.revision;
            return (
              <Tarjeta as="li" key={p.num_ref} className={devolver ? "border-coral/40" : ""} relleno="ninguno">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-titulo text-base font-semibold">{p.alias}</p>
                      <p className="truncate text-xs text-texto/60">
                        {[conOferta ? p.oferta : null, p.equipo, p.celular4 ? `•• •••• ${p.celular4}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <Etiqueta tono={etiqueta.tono}>{etiqueta.texto}</Etiqueta>
                  </div>
                  <p className="mt-2 text-sm text-texto/75">
                    {devolver
                      ? p.equipo
                        ? `Pagó ${formatearPesos(p.recibido ?? p.esperado)}, pero ${p.equipo} no se completó a tiempo. Hay que devolverle su dinero.`
                        : `Pagó ${formatearPesos(p.recibido ?? p.esperado)} cuando ya no había lugar. Hay que devolverle su dinero.`
                      : `Pagó ${formatearPesos(p.recibido ?? 0)} y se esperaban ${formatearPesos(p.esperado)}.`}
                  </p>
                  <p className="mt-1 text-xs text-texto/60 tabular-nums">Folio {folio(p.num_ref)}</p>
                  <BotonResolver numRef={p.num_ref} onResuelto={onResuelto} />
                </div>
              </Tarjeta>
            );
          })}
        </ul>
      )}
    </section>
  );
}
