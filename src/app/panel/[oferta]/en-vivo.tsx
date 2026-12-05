"use client";

import { useCallback, useEffect, useState } from "react";
import { formatearPesos } from "@/lib/ofertas/textos";
import {
  type ApartadoPanel,
  type DetalleOferta,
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
          <ul className="mt-4 flex flex-col gap-2">
            {apartados.map((a) => (
              <Fila key={a.id} a={a} />
            ))}
          </ul>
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

function Fila({ a }: { a: ApartadoPanel }) {
  const estado = estadoApartado(a.estado);
  const esEquipo = a.integrantes !== null;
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
