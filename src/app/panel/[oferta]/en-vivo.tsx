"use client";

import { useCallback, useEffect, useState } from "react";
import { formatearPesos } from "@/lib/ofertas/textos";
import {
  type ApartadoPanel,
  type DetalleOferta,
  coincideFolio,
  estadoApartado,
  folio,
  formatearHora,
} from "@/lib/panel/tipos";
import { PagosPorAtender } from "../pagos-por-atender";

const CADA_MS = 5000;

// Detalle de la oferta en vivo: lo pinta el servidor y se vuelve a pedir cada
// 5 s a /api/panel/[oferta] (solo el dueño recibe respuesta). Solo muestra lo
// que dice la base; aquí no se decide nada.
export function DetalleEnVivo({ ofertaId, inicial }: { ofertaId: string; inicial: DetalleOferta }) {
  const [detalle, setDetalle] = useState(inicial);
  const [sinConexion, setSinConexion] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  // Si el servidor vuelve a pintar la página (refresh tras una acción), manda lo suyo.
  const [previo, setPrevio] = useState(inicial);
  if (inicial !== previo) {
    setPrevio(inicial);
    setDetalle(inicial);
  }

  const consultar = useCallback(async () => {
    try {
      const r = await fetch(`/api/panel/${ofertaId}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      setDetalle((await r.json()) as DetalleOferta);
      setSinConexion(false);
    } catch {
      setSinConexion(true);
    }
  }, [ofertaId]);

  useEffect(() => {
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") void consultar();
    }, CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void consultar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [consultar]);

  const { metricas, apartados, pagos } = detalle;
  const buscando = busqueda.trim().length > 0;
  const visibles = buscando ? apartados.filter((a) => a.folios.some((f) => coincideFolio(f, busqueda))) : apartados;

  return (
    <>
      <dl className="mt-6 grid grid-cols-2 gap-3">
        <Numero titulo="Confirmados" valor={String(metricas.confirmados)} clase="text-green-700" />
        <Numero titulo="Esperando pago" valor={String(metricas.esperando)} clase="text-amber-700" />
        <Numero titulo="Total cobrado" valor={formatearPesos(metricas.cobrado_cents)} clase="text-tinta" />
        <Numero
          titulo="Confirmación promedio"
          valor={formatearSegundos(metricas.promedio_segundos)}
          clase="text-violeta"
          nota={
            metricas.pagos_medidos
              ? `del cobro al webhook · ${metricas.pagos_medidos} ${metricas.pagos_medidos === 1 ? "pago" : "pagos"}`
              : "aún sin pagos"
          }
        />
      </dl>

      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-titulo text-xl font-bold text-tinta">Apartados</h2>
          <p className="flex items-center gap-1.5 text-xs text-tinta/50" aria-live="polite">
            <span
              aria-hidden
              className={`size-2 rounded-full ${sinConexion ? "bg-coral" : "bg-verde motion-safe:animate-pulse"}`}
            />
            {sinConexion ? "Sin conexión, reintentando" : "En vivo"}
          </p>
        </div>
        {apartados.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-tinta/10 bg-white p-4 text-sm text-tinta/60">
            Todavía nadie aparta. Comparte el link de tu oferta.
          </p>
        ) : (
          <>
            <div className="relative mt-4">
              <label htmlFor="buscar-folio" className="sr-only">
                Buscar por folio
              </label>
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-tinta/40"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <input
                id="buscar-folio"
                type="search"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Buscar por folio (K-0001234)"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="h-12 w-full rounded-2xl border border-tinta/15 bg-white pr-4 pl-10 text-base text-tinta placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/20 focus:outline-none"
              />
            </div>
            {buscando ? (
              <p className="mt-2 px-1 text-xs text-tinta/50" aria-live="polite">
                {visibles.length === 0
                  ? "Ningún apartado tiene ese folio."
                  : `${visibles.length} ${visibles.length === 1 ? "apartado" : "apartados"} con ese folio`}
              </p>
            ) : null}
            <ul className="mt-3 flex flex-col gap-2">
              {visibles.map((a) => (
                <Fila key={a.id} a={a} busqueda={buscando ? busqueda : null} />
              ))}
            </ul>
          </>
        )}
      </section>

      <PagosPorAtender pagos={pagos} conOferta={false} onResuelto={consultar} />
    </>
  );
}

function Numero({ titulo, valor, clase, nota }: { titulo: string; valor: string; clase: string; nota?: string }) {
  return (
    <div className="rounded-2xl border border-tinta/10 bg-white p-4">
      <dt className="text-xs font-medium text-tinta/60">{titulo}</dt>
      <dd className={`mt-1 font-titulo text-3xl font-bold leading-none tabular-nums ${clase}`}>{valor}</dd>
      {nota ? <dd className="mt-1.5 text-[0.7rem] leading-tight text-tinta/50">{nota}</dd> : null}
    </div>
  );
}

function Fila({ a, busqueda }: { a: ApartadoPanel; busqueda: string | null }) {
  const estado = estadoApartado(a.estado);
  const esEquipo = a.integrantes !== null;
  // Folio que coincidió con la búsqueda, si no es el que ya muestra la fila
  // (en equipos, el de algún integrante).
  const encontrado = busqueda ? a.folios.find((f) => f !== a.num_ref && coincideFolio(f, busqueda)) : undefined;
  return (
    <li className="rounded-2xl border border-tinta/10 bg-white p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-titulo text-base font-semibold text-tinta">
            {esEquipo && a.equipo ? a.equipo : a.alias}
          </p>
          <p className="truncate text-xs text-tinta/60">
            {[
              esEquipo ? `Capitán: ${a.alias}` : null,
              a.celular4 ? `•• •••• ${a.celular4}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${estado.clase}`}>
          {estado.texto}
        </span>
      </div>
      {esEquipo ? (
        <p className="mt-2 text-sm font-medium text-tinta">
          {a.pagaron ?? 0} de {a.integrantes} pagaron
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-tinta/60">
        <span className="font-semibold text-tinta">{formatearPesos(a.monto_cents)}</span>
        <span className="truncate">
          {a.num_ref ? `${folio(a.num_ref)} · ` : ""}
          {formatearHora(a.creado)}
        </span>
      </div>
      {encontrado ? <p className="mt-1 text-right text-xs font-semibold text-violeta">Folio {folio(encontrado)}</p> : null}
      {a.estado === "confirmado" && a.comprobantes.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-dashed border-tinta/10 pt-3">
          {a.comprobantes.map((c) => (
            <a
              key={c.codigo}
              href={`/c/${c.codigo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-violeta/10 px-3 text-xs font-semibold text-violeta transition hover:bg-violeta/15 active:scale-[0.98] motion-reduce:transition-none"
            >
              Ver comprobante
              {a.comprobantes.length > 1 ? <span className="font-normal text-violeta/70">· {c.alias}</span> : null}
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="M7 17L17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function formatearSegundos(segundos: number | null): string {
  if (segundos === null) return "—";
  if (segundos < 60) return `${segundos.toLocaleString("es-MX", { maximumFractionDigits: 1 })} s`;
  const min = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return s ? `${min} min ${s} s` : `${min} min`;
}
