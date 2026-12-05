import { formatearPesos } from "@/lib/ofertas/textos";
import { type PagoPorAtender, folio } from "@/lib/panel/tipos";
import { BotonResolver } from "./boton-resolver";

// Reembolsos pendientes y pagos en revisión. Se usa en /panel (todas las
// ofertas) y en el detalle de una oferta (sin repetir su nombre).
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
    <section className="mt-10">
      <h2 className="font-titulo text-xl font-bold text-tinta">Pagos por atender</h2>
      <p className="mt-1 text-sm text-tinta/60">Pagos que llegaron pero no se pudieron confirmar solos.</p>
      {pagos.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-tinta/10 bg-white p-4 text-sm text-tinta/60">
          Nada por atender. 🎉
        </p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {pagos.map((p) => (
            <li key={p.num_ref} className="rounded-2xl border border-ambar/40 bg-ambar/10 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-titulo text-base font-semibold text-tinta">{p.alias}</p>
                  <p className="truncate text-xs text-tinta/60">
                    {[conOferta ? p.oferta : null, p.equipo, p.celular4 ? `•• •••• ${p.celular4}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    p.estado === "reembolso_pendiente" ? "bg-coral text-white" : "bg-ambar text-tinta"
                  }`}
                >
                  {p.estado === "reembolso_pendiente" ? "Reembolso pendiente" : "Revisión"}
                </span>
              </div>
              <p className="mt-2 text-sm text-tinta/70">
                {p.estado === "reembolso_pendiente"
                  ? p.equipo
                    ? `Pagó ${formatearPesos(p.recibido ?? p.esperado)}, pero ${p.equipo} no se completó a tiempo y se liberó su lugar. Hay que devolverle su dinero.`
                    : `Pagó ${formatearPesos(p.recibido ?? p.esperado)} cuando ya no había lugar. Hay que devolverle su dinero.`
                  : `Pagó ${formatearPesos(p.recibido ?? 0)} y se esperaban ${formatearPesos(p.esperado)}.`}
              </p>
              <p className="mt-1 text-xs text-tinta/50">
                Folio {folio(p.num_ref)} · Referencia CoDi {p.num_ref}
              </p>
              <BotonResolver numRef={p.num_ref} onResuelto={onResuelto} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
