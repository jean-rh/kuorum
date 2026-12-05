"use client";

import { useCallback, useEffect, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Entrada } from "@/components/ui/campo";
import { Etiqueta } from "@/components/ui/etiqueta";
import { EstadoVacio } from "@/components/ui/estados";
import { Barra } from "@/components/ui/pagina";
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
import { AvisoAtencion } from "../aviso-atencion";
import { CompartirAvance } from "@/components/compartir-avance";
import type { DatosAvance } from "@/lib/ofertas/avance";
import { PagosPorAtender } from "../pagos-por-atender";
import { PORCENTAJE_COMISION_TARJETA, comisionTarjetaEstimada } from "@/lib/comisiones";

const CADA_MS = 5000;

// Detalle de la oferta en vivo: lo pinta el servidor y se vuelve a pedir cada
// 5 s a /api/panel/[oferta] (solo el dueño recibe respuesta). Solo muestra lo
// que dice la base; aquí no se decide nada.
export function DetalleEnVivo({
  ofertaId,
  inicial,
  compartir = null,
}: {
  ofertaId: string;
  inicial: DetalleOferta;
  // Datos fijos de la oferta para "Compartir avance" (los números llegan en
  // vivo en `avance`). null si la oferta ya cerró.
  compartir?: Omit<DatosAvance, "disponibles" | "juntados"> | null;
}) {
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

  const {
    metricas,
    apartados,
    pagos,
    cobrosFallidos = 0,
    pagosNoDisponibles = 0,
    entradas = null,
    listaEspera = null,
    avance = null,
  } = detalle;
  const buscando = busqueda.trim().length > 0;
  const visibles = buscando ? apartados.filter((a) => a.folios.some((f) => coincideFolio(f, busqueda))) : apartados;

  return (
    <>
      <AvisoAtencion
        titulo="Esta oferta necesita tu atención"
        className="mt-6"
        conteo={{
          cobrosFallidos,
          pagosNoDisponibles,
          enRevision: pagos.filter((p) => p.estado === "revisar").length,
          porDevolver: pagos.filter((p) => p.estado === "reembolso_pendiente").length,
        }}
      />
      {/* A 375 px dos montos no caben lado a lado: el dinero y el tiempo van a lo
          ancho. Desde 1024 px, los cuatro en una fila. */}
      <dl className="mt-6 grid grid-cols-2 gap-3 lg:mt-8 lg:grid-cols-4 lg:gap-4">
        <Numero titulo="Confirmados" valor={metricas.confirmados.toLocaleString("es-MX")} clase="text-verde-texto" />
        <Numero titulo="Esperando pago" valor={metricas.esperando.toLocaleString("es-MX")} clase="text-ambar-texto" />
        <Numero
          titulo="Total cobrado"
          valor={formatearPesos(metricas.cobrado_cents)}
          clase="text-texto"
          className="col-span-2 lg:col-span-1"
        />
        <Numero
          titulo="Confirmación promedio"
          valor={formatearSegundos(metricas.promedio_segundos)}
          clase="text-violeta-texto"
          className="col-span-2 lg:col-span-1"
          nota={
            metricas.pagos_medidos
              ? `Del cobro al pago confirmado · ${metricas.pagos_medidos} ${metricas.pagos_medidos === 1 ? "pago" : "pagos"}`
              : "Todavía sin pagos"
          }
        />
      </dl>

      {compartir ? (
        <div className="mt-3 lg:mt-4">
          <CompartirAvance
            datos={{
              ...compartir,
              disponibles: avance?.disponibles ?? null,
              juntados: avance?.juntados ?? null,
              // Si se juntó el mínimo con la página abierta.
              quorumAlcanzado:
                compartir.quorumAlcanzado ||
                (compartir.minimo !== null && (avance?.juntados ?? 0) >= compartir.minimo),
            }}
            className="md:w-auto"
          />
        </div>
      ) : null}

      <SinComisiones cobradoCents={metricas.cobrado_cents} />

      <Entradas ofertaId={ofertaId} entradas={entradas} />
      {listaEspera && listaEspera.enEspera + listaEspera.conLugar > 0 ? <ListaEspera {...listaEspera} /> : null}

      <section className="mt-10 lg:mt-12">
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
            <div className="relative mt-4 lg:max-w-sm">
              <label htmlFor="buscar-folio" className="sr-only">
                Buscar por folio
              </label>
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-texto/60"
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
            {/* En celular, tarjetas; desde 1024 px, tabla con columnas. */}
            <ul className="mt-3 flex flex-col gap-2 lg:hidden">
              {visibles.map((a) => (
                <Fila key={a.id} a={a} busqueda={buscando ? busqueda : null} />
              ))}
            </ul>
            {visibles.length > 0 ? <Tabla apartados={visibles} busqueda={buscando ? busqueda : null} /> : null}
          </>
        )}
      </section>

      <PagosPorAtender pagos={pagos} conOferta={false} onResuelto={consultar} />
    </>
  );
}

// "Entraron 12 de 20" (personas confirmadas) y el acceso al check-in. El
// enlace recarga la página a propósito (<a>, no Link): la cámara depende del
// encabezado Permissions-Policy del documento.
function Entradas({ ofertaId, entradas }: { ofertaId: string; entradas: DetalleOferta["entradas"] }) {
  const porcentaje = entradas && entradas.total > 0 ? (entradas.entraron / entradas.total) * 100 : 0;
  return (
    <Tarjeta
      as="section"
      relleno="ninguno"
      aria-labelledby="titulo-entradas"
      className="mt-3 flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between lg:mt-4 lg:p-6"
    >
      <div className="min-w-0 flex-1">
        <h2 id="titulo-entradas" className="text-xs font-medium text-texto/60 lg:text-sm">
          En la entrada
        </h2>
        {entradas ? (
          <>
            <p className="mt-1 font-titulo text-2xl leading-tight font-bold text-texto tabular-nums lg:text-3xl">
              Entraron {entradas.entraron.toLocaleString("es-MX")} de {entradas.total.toLocaleString("es-MX")}
            </p>
            <Barra
              porcentaje={porcentaje}
              color="bg-verde"
              className="mt-2 h-2 md:max-w-md"
            />
          </>
        ) : (
          <p className="mt-1 text-sm text-texto/70">Registra quién llega leyendo el QR de su comprobante.</p>
        )}
      </div>
      <a href={`/panel/${ofertaId}/entrada`} className={claseBoton({ variante: "principal", tamano: "normal" })}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8" strokeLinecap="round" />
        </svg>
        Registrar entradas
      </a>
    </Tarjeta>
  );
}

// Lista de espera (0032_lista_espera.sql): quienes esperan que se libere un
// lugar y a cuántos ya se les dio uno que todavía no pagan.
function ListaEspera({ enEspera, conLugar }: { enEspera: number; conLugar: number }) {
  return (
    <Tarjeta
      as="section"
      relleno="ninguno"
      aria-labelledby="titulo-lista-espera"
      className="mt-3 flex flex-col gap-1 p-4 lg:mt-4 lg:p-6"
    >
      <h2 id="titulo-lista-espera" className="text-xs font-medium text-texto/60 lg:text-sm">
        Lista de espera
      </h2>
      <p className="font-titulo text-2xl leading-tight font-bold text-texto tabular-nums lg:text-3xl">
        {enEspera.toLocaleString("es-MX")} {enEspera === 1 ? "persona espera" : "personas esperan"} un lugar
      </p>
      <p className="text-sm text-texto/70">
        {conLugar > 0
          ? `${conLugar.toLocaleString("es-MX")} ${conLugar === 1 ? "ya recibió un lugar y tiene" : "ya recibieron un lugar y tienen"} 10 minutos para pagar. `
          : ""}
        Cuando un apartado vence, el lugar pasa a la primera persona de la fila.
      </p>
    </Tarjeta>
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
    <Tarjeta as="div" relleno="ninguno" className={`p-4 lg:p-6 ${className}`}>
      <dt className="text-xs font-medium text-texto/60 lg:text-sm">{titulo}</dt>
      <dd className={`mt-1 font-titulo text-3xl leading-none font-bold tabular-nums lg:mt-2 lg:text-4xl ${clase}`}>{valor}</dd>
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
          <Comprobantes a={a} />
        </div>
      ) : null}
    </Tarjeta>
  );
}

// "Ver comprobante" (uno por integrante pagado en equipos), en otra pestaña.
function Comprobantes({ a }: { a: ApartadoPanel }) {
  return (
    <>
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
    </>
  );
}

// Tabla de apartados (desde 1024 px): alias, celular enmascarado, estado,
// monto, folio y hora, más los comprobantes.
function Tabla({ apartados, busqueda }: { apartados: ApartadoPanel[]; busqueda: string | null }) {
  const th = "px-4 py-3 text-left text-xs font-semibold tracking-wide text-texto/60 uppercase";
  return (
    <Tarjeta as="div" relleno="ninguno" className="mt-3 hidden overflow-x-auto lg:block">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Apartados de la oferta</caption>
        <thead className="border-b border-borde bg-hundido/60">
          <tr>
            <th scope="col" className={th}>
              Alias
            </th>
            <th scope="col" className={th}>
              Celular
            </th>
            <th scope="col" className={th}>
              Estado
            </th>
            <th scope="col" className={`${th} text-right`}>
              Monto
            </th>
            <th scope="col" className={th}>
              Folio
            </th>
            <th scope="col" className={th}>
              Hora
            </th>
            <th scope="col" className={th}>
              <span className="sr-only">Comprobante</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borde">
          {apartados.map((a) => {
            const estado = estadoApartado(a.estado);
            const esEquipo = a.integrantes !== null;
            const encontrado = busqueda
              ? a.folios.find((f) => f !== a.num_ref && coincideFolio(f, busqueda))
              : undefined;
            return (
              <tr key={a.id} className="align-middle transition-colors hover:bg-hundido/50">
                <th scope="row" className="max-w-64 px-4 py-3 text-left font-normal">
                  <span className="block truncate font-titulo text-base font-semibold">
                    {esEquipo && a.equipo ? a.equipo : a.alias}
                  </span>
                  {esEquipo ? (
                    <span className="block truncate text-xs text-texto/60">
                      Capitán: {a.alias} · {a.pagaron ?? 0} de {a.integrantes} pagaron
                    </span>
                  ) : a.cantidad > 1 ? (
                    <span className="block text-xs text-texto/60">× {a.cantidad.toLocaleString("es-MX")}</span>
                  ) : null}
                </th>
                <td className="px-4 py-3 whitespace-nowrap text-texto/70 tabular-nums">
                  {a.celular4 ? `•• •••• ${a.celular4}` : "—"}
                </td>
                <td className="px-4 py-3">
                  <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
                </td>
                <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatearPesos(a.monto_cents)}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-texto/70 tabular-nums">
                  {a.num_ref ? folio(a.num_ref) : "—"}
                  {encontrado ? (
                    <span className="block text-xs font-semibold text-violeta-texto">{folio(encontrado)}</span>
                  ) : null}
                </td>
                <td className="px-4 py-3 whitespace-nowrap text-texto/70 tabular-nums">{formatearHora(a.creado)}</td>
                <td className="px-4 py-3 text-right">
                  {a.estado === "confirmado" && a.comprobantes.length > 0 ? (
                    <div className="flex flex-col items-end gap-1.5">
                      <Comprobantes a={a} />
                    </div>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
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

// "Sin comisiones": lo cobrado con CoDi y, como referencia, la comisión que
// habría costado con tarjeta (COMISION_TARJETA_ESTIMADA en src/lib/comisiones.ts).
// Siempre dice "aprox." y que es una estimación.
function SinComisiones({ cobradoCents }: { cobradoCents: number }) {
  const comision = comisionTarjetaEstimada(cobradoCents);
  return (
    <section aria-labelledby="titulo-sin-comisiones" className="mt-3 rounded-tarjeta border border-verde/40 bg-verde/10 p-5 lg:mt-4 lg:p-6">
      <h2 id="titulo-sin-comisiones" className="font-titulo text-base font-semibold text-texto">
        Sin comisiones
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-texto/75">
        Cobraste <span className="font-semibold text-texto tabular-nums">{formatearPesos(cobradoCents)}</span> con CoDi.
        {cobradoCents > 0 ? (
          <>
            {" "}Con tarjeta habrías pagado aprox.{" "}
            <span className="font-titulo text-lg font-bold text-verde-texto tabular-nums">{formatearPesos(comision)}</span>{" "}
            de comisión.
          </>
        ) : null}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-texto/60">
        Es una estimación con una comisión típica de tarjeta de {PORCENTAJE_COMISION_TARJETA} por cobro. La real
        depende de cada procesador de pagos.
      </p>
    </section>
  );
}
