"use client";

import { useEffect } from "react";
import { llaveCelebrar } from "@/lib/apartados/estado";
import { lanzarConfeti, prefiereMenosMovimiento } from "./confeti";

// "¡Ya quedaste!" con comprobante. Los datos vienen del servidor; si esta
// pantalla vio llegar el pago (Esperando dejó la marca), celebra una sola vez:
// confeti breve y vibración en Android. Con "reducir movimiento" no hay
// confeti, ni vibración, ni animaciones.
export function Confirmado({
  id,
  folio,
  oferta,
  fecha,
  alias,
  monto,
  mensaje = "Tu pago llegó y tu lugar está confirmado. Nos vemos ahí.",
  titulo = "¡Ya quedaste!",
}: {
  id: string;
  folio: string;
  oferta: string;
  fecha: string;
  alias: string;
  monto: string;
  mensaje?: string;
  titulo?: string;
}) {
  useEffect(() => {
    let celebrar = false;
    try {
      celebrar = sessionStorage.getItem(llaveCelebrar(id)) === "1";
      sessionStorage.removeItem(llaveCelebrar(id));
    } catch {
      // Sin sessionStorage: sin celebración.
    }
    if (!celebrar || prefiereMenosMovimiento()) return;
    lanzarConfeti();
    if ("vibrate" in navigator) navigator.vibrate([70, 50, 140]);
  }, [id]);

  return (
    <>
      <section className="mt-4 rounded-3xl bg-verde p-6 text-white shadow-xl shadow-verde/20 motion-safe:animate-entra">
        <div className="flex size-12 items-center justify-center rounded-full bg-white/20">
          <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              strokeDasharray={1}
              className="motion-safe:animate-palomita"
            />
          </svg>
        </div>
        <h1 className="mt-4 font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight" role="status">
          {titulo}
        </h1>
        <p className="mt-2 text-sm leading-relaxed opacity-90">{mensaje}</p>
      </section>

      <section
        aria-labelledby="titulo-comprobante"
        className="relative mt-3 rounded-3xl bg-white p-5 motion-safe:animate-entra motion-safe:[animation-delay:120ms]"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="titulo-comprobante" className="font-titulo text-base font-semibold text-tinta">
            Comprobante
          </h2>
          <span className="rounded-full bg-verde/15 px-2.5 py-0.5 text-xs font-semibold text-green-700">Pagado</span>
        </div>

        <div className="mt-4 border-t border-dashed border-tinta/15 pt-4">
          <p className="text-xs uppercase tracking-wide text-tinta/50">Folio</p>
          <p className="mt-0.5 font-titulo text-2xl font-bold tabular-nums tracking-wider text-tinta select-all">
            {folio}
          </p>
        </div>

        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-tinta/60">Oferta</dt>
          <dd className="text-right font-medium text-tinta">{oferta}</dd>
          <dt className="text-tinta/60">A nombre de</dt>
          <dd className="text-right font-medium text-tinta">{alias}</dd>
          <dt className="text-tinta/60">Fecha</dt>
          <dd className="text-right font-medium text-tinta">{fecha}</dd>
          <dt className="text-tinta/60">Total pagado</dt>
          <dd className="text-right font-titulo text-lg font-bold text-tinta">{monto}</dd>
        </dl>

        <p className="mt-4 text-xs leading-relaxed text-tinta/50">
          Guarda este folio o toma captura de pantalla: con él el organizador encuentra tu pago.
        </p>
      </section>
    </>
  );
}
