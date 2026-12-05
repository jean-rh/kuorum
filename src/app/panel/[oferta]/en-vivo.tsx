"use client";

import { useCallback, useEffect, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Entrada } from "@/components/ui/campo";
import { Etiqueta } from "@/components/ui/etiqueta";
import { EstadoVacio } from "@/components/ui/estados";
import { Tarjeta } from "@/components/ui/tarjeta";
import { claseBoton } from "@/components/ui/boton";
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
      {/* A 375 px dos montos no caben lado a lado: el dinero y el tiempo van a lo ancho. */}
      <dl className="mt-6 grid grid-cols-2 gap-3">
        <Numero titulo="Confirmados" valor={metricas.confirmados.toLocaleString("es-MX")} clase="text-verde-texto" />
        <Numero titulo="Esperando pago" valor={metricas.esperando.toLocaleString("es-MX")} clase="text-ambar-texto" />
        <Numero
          titulo="Total cobrado"
          valor={formatearPesos(metricas.cobrado_cents)}
          clase="text-texto"
          className="col-span-2"
        />
        <Numero
          titulo="Confirmación promedio"
          valor={formatearSegundos(metricas.promedio_segundos)}
          clase="text-violeta-texto"
          className="col-span-2"
          nota={
            metricas.pagos_medidos
              ? `Del cobro al pago confirmado · ${metricas.pagos_medidos} ${metricas.pagos_medidos === 1 ? "pago" : "pagos"}`
              : "Todavía sin pagos"
          }
        />
      </dl>

      <section className="mt-10">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-titulo text-xl font-bold text-texto">Apartados</h2>
          <p className="flex items-center gap-1.5 text-xs text-texto/60" aria-live="polite">
            <span
              aria-hidden
              className={`size-2 rounded-full ${sinConexion ? "bg-coral" : "bg-verde motion-safe:animate-pulse"}`}
            />
            {sinConexion ? "Sin conexión, reintentando" : "En vivo"}
          </p>
        </div>
        {sinConexion ? (
          <Aviso tipo="advertencia" className="mt-3" role="status">
            No pudimos actualizar. Lo que ves puede no estar al día; seguimos intentando.
          </Aviso>
        ) : null}
        {apartados.length === 0 ? (
          <EstadoVacio
            className="mt-4"
            titulo="Todavía nadie aparta"
            texto="Comparte el link de tu oferta. Aquí ves cada apartado en cuanto llega."
          />
        ) : (
          <>
            <div className="relative mt-4">
              <label htmlFor="buscar-folio" className="sr-only">
                Buscar por folio
              </label>
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-texto/40"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" strokeLinecap="round" />
              </svg>
              <Entrada
                id="buscar-folio"
                type="search"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                placeholder="Buscar por folio (K-0001234)"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                className="pl-10"
              />
            </div>
            {buscando ? (
              <p className="mt-2 px-1 text-xs text-texto/60" aria-live="polite">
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

function Numero({
  titulo,
  valor,
  clase,
  nota,
  className = "",
}: {
  titulo: string;
  valor: string;
  clase: string;
  nota?: string;
  className?: string;
}) {
  return (
    <Tarjeta as="div" relleno="ninguno" className={`p-4 ${className}`}>
      <dt className="text-xs font-medium text-texto/60">{titulo}</dt>
      <dd className={`mt-1 font-titulo text-3xl leading-none font-bold tabular-nums ${clase}`}>{valor}</dd>
      {nota ? <dd className="mt-1.5 text-xs leading-tight text-texto/60">{nota}</dd> : null}
    </Tarjeta>
  );
}

function Fila({ a, busqueda }: { a: ApartadoPanel; busqueda: string | null }) {
  const estado = estadoApartado(a.estado);
  const esEquipo = a.integrantes !== null;
  // Folio que coincidió con la búsqueda, si no es el que ya muestra la fila
  // (en equipos, el de algún integrante).
  const encontrado = busqueda ? a.folios.find((f) => f !== a.num_ref && coincideFolio(f, busqueda)) : undefined;
  return (
    <Tarjeta as="li" relleno="ninguno" className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="line-clamp-2 font-titulo text-base leading-snug font-semibold">
            {esEquipo && a.equipo ? a.equipo : a.alias}
          </p>
          <p className="truncate text-xs text-texto/60">
            {[
              esEquipo ? `Capitán: ${a.alias}` : null,
              !esEquipo && a.cantidad > 1 ? `× ${a.cantidad.toLocaleString("es-MX")}` : null,
              a.celular4 ? `•• •••• ${a.celular4}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
      </div>
      {esEquipo ? (
        <p className="mt-2 text-sm font-medium">
          {a.pagaron ?? 0} de {a.integrantes} pagaron
        </p>
      ) : null}
      <div className="mt-2 flex items-center justify-between gap-3 text-xs text-texto/60">
        <span className="shrink-0 font-semibold text-texto tabular-nums">{formatearPesos(a.monto_cents)}</span>
        <span className="min-w-0 truncate tabular-nums">
          {a.num_ref ? `${folio(a.num_ref)} · ` : ""}
          {formatearHora(a.creado)}
        </span>
      </div>
      {encontrado ? <p className="mt-1 text-right text-xs font-semibold text-violeta-texto">Folio {folio(encontrado)}</p> : null}
      {a.estado === "confirmado" && a.comprobantes.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-dashed border-borde pt-3">
          {a.comprobantes.map((c) => (
            <a
              key={c.codigo}
              href={`/c/${c.codigo}`}
              target="_blank"
              rel="noopener noreferrer"
              className={claseBoton({ variante: "secundario", tamano: "chico", className: "max-w-full" })}
            >
              <span className="truncate">
                Ver comprobante
                {a.comprobantes.length > 1 ? <span className="font-normal text-texto/60"> · {c.alias}</span> : null}
              </span>
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="M7 17L17 7M9 7h8v8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          ))}
        </div>
      ) : null}
    </Tarjeta>
  );
}

function formatearSegundos(segundos: number | null): string {
  if (segundos === null) return "—";
  if (segundos < 60) return `${segundos.toLocaleString("es-MX", { maximumFractionDigits: 1 })} s`;
  const min = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return s ? `${min} min ${s} s` : `${min} min`;
}
