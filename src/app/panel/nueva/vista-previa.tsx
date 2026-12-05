"use client";

import { Barra } from "@/components/ui/pagina";
import { TEXTOS_TIPO, formatearPesos, textosUnidad, type TipoOferta, type Ubicacion } from "@/lib/ofertas/textos";

// Vista previa en vivo de la oferta (solo desde 1024 px, junto al formulario).
// Solo muestra lo que se está escribiendo: el servidor valida todo al crear.

export type Vista = {
  nombre: string;
  fechaEvento: string;
  lugar: string;
  plataforma: string;
  fechaLimite: string;
  unidades: string;
  maximoPorPersona: string;
  escalon1Unidades: string;
  escalon1Precio: string;
  escalon2Unidades: string;
  escalon2Precio: string;
};

export function vistaInicial(v: Record<string, string>): Vista {
  return {
    nombre: v.nombre ?? "",
    fechaEvento: v.fechaEvento ?? "",
    lugar: v.lugar ?? "",
    plataforma: v.plataforma ?? "",
    fechaLimite: v.fechaLimite ?? "",
    unidades: v.unidades ?? "",
    maximoPorPersona: v.maximoPorPersona ?? "",
    escalon1Unidades: v.escalon1Unidades ?? "",
    escalon1Precio: v.escalon1Precio ?? "",
    escalon2Unidades: v.escalon2Unidades ?? "",
    escalon2Precio: v.escalon2Precio ?? "",
  };
}

export function leerVista(formulario: HTMLFormElement): Vista {
  const datos = new FormData(formulario);
  const texto = (campo: string) => {
    const valor = datos.get(campo);
    return typeof valor === "string" ? valor.trim() : "";
  };
  return {
    nombre: texto("nombre"),
    fechaEvento: texto("fechaEvento"),
    lugar: texto("lugar"),
    plataforma: texto("plataforma"),
    fechaLimite: texto("fechaLimite"),
    unidades: texto("unidades"),
    maximoPorPersona: texto("maximoPorPersona"),
    escalon1Unidades: texto("escalon1Unidades"),
    escalon1Precio: texto("escalon1Precio"),
    escalon2Unidades: texto("escalon2Unidades"),
    escalon2Precio: texto("escalon2Precio"),
  };
}

// "2026-12-10T18:00" (hora del centro de México) -> "jueves, 10 de diciembre, 6:00 p.m.".
// Se arma con la hora tal cual se escribió, sin convertir de zona.
function fechaLegible(valor: string): string | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(valor);
  if (!partes) return null;
  const [, a, m, d, h, min] = partes.map(Number);
  const fecha = new Date(Date.UTC(a, m - 1, d, h, min));
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(fecha);
}

function centavos(precio: string): number | null {
  const limpio = precio.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null;
  const [pesos, cent = ""] = limpio.split(".");
  return Number(pesos) * 100 + Number(cent.padEnd(2, "0"));
}

function entero(texto: string): number | null {
  return /^\d+$/.test(texto) && Number(texto) > 0 ? Number(texto) : null;
}

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function VistaPrevia({
  vista,
  tipo,
  personas,
  precio,
  minimo,
  ubicacion,
  escalonada = false,
}: {
  vista: Vista;
  tipo: TipoOferta;
  personas: number;
  precio: string;
  minimo: string;
  ubicacion: Ubicacion;
  // Con mínimo: muestra los escalones que se vayan escribiendo.
  escalonada?: boolean;
}) {
  const u = textosUnidad(tipo, personas);
  const enEquipo = personas >= 2;
  const precioCentavos = centavos(precio);
  const unidades = entero(vista.unidades);
  const minimoN = entero(minimo);
  const maximo = entero(vista.maximoPorPersona);
  const escalones = escalonada
    ? [
        { unidades: entero(vista.escalon1Unidades), precio: centavos(vista.escalon1Precio) },
        { unidades: entero(vista.escalon2Unidades), precio: centavos(vista.escalon2Precio) },
      ].filter((e): e is { unidades: number; precio: number } => e.unidades !== null && e.precio !== null)
    : [];
  const evento = tipo === "evento" ? fechaLegible(vista.fechaEvento) : null;
  const cierre = fechaLegible(vista.fechaLimite);
  const donde =
    tipo !== "evento"
      ? null
      : ubicacion === "presencial"
        ? vista.lugar || null
        : ubicacion === "en_linea"
          ? vista.plataforma
            ? `En línea · ${vista.plataforma}`
            : "En línea"
          : null;
  const boton = minimoN ? "Me apunto" : enEquipo ? "Apartar para mi equipo" : "Apartar";

  return (
    <div>
      <p className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold tracking-wide text-texto/60 uppercase">
        <span className="size-2 rounded-full bg-verde motion-safe:animate-pulse" aria-hidden />
        Vista previa
      </p>
      <div className="overflow-hidden rounded-tarjeta border border-borde bg-fondo shadow-destacada">
        <div className="bg-tinta p-5 text-hueso dark:bg-superficie">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-violeta px-2.5 py-0.5 text-[0.65rem] font-semibold tracking-wide text-white uppercase">
              {TEXTOS_TIPO[tipo].nombre}
            </span>
            {minimoN ? (
              <span className="rounded-full bg-ambar/15 px-2.5 py-0.5 text-[0.65rem] font-semibold text-ambar">
                Todo o nada
              </span>
            ) : null}
          </div>
          <p
            className={`mt-3 font-titulo text-xl leading-tight font-bold tracking-tight break-words ${vista.nombre ? "" : "text-hueso/60"}`}
          >
            {vista.nombre || TEXTOS_TIPO[tipo].ejemploNombre}
          </p>
          {evento || donde ? (
            <ul className="mt-3 flex flex-col gap-1 text-sm text-hueso/80">
              {evento ? <li>{capitalizar(evento)}</li> : null}
              {donde ? <li className="truncate">{donde}</li> : null}
            </ul>
          ) : null}
          <p className="mt-3 flex items-center gap-2 text-xs text-hueso/60">
            <span className="size-1.5 shrink-0 rounded-full bg-verde" aria-hidden />
            {cierre ? `${evento ? "Aparta antes del" : "Cierra el"} ${cierre}` : "Elige la fecha límite"}
          </p>
        </div>

        <div className="p-5">
          <p className="flex flex-wrap items-baseline gap-x-1.5 text-texto">
            <span className="font-titulo text-3xl font-bold tracking-tight tabular-nums">
              {precioCentavos !== null ? formatearPesos(precioCentavos) : "$0.00"}
            </span>
            <span className="text-sm text-texto/60">por {u.precioPor}</span>
          </p>
          {enEquipo && precioCentavos !== null ? (
            <p className="mt-0.5 text-xs text-texto/60">
              Equipo de {personas} · {formatearPesos(precioCentavos * personas)} por equipo
            </p>
          ) : null}
          {maximo && !enEquipo ? (
            <p className="mt-0.5 text-xs text-texto/60">
              Máximo {maximo} {maximo === 1 ? u.singular : u.plural} por persona
            </p>
          ) : null}

          <div className="mt-4 border-t border-borde pt-4">
            {minimoN ? (
              <>
                <p className="font-titulo text-2xl font-bold tracking-tight text-texto tabular-nums">
                  0 de {minimoN}
                  <span className="ml-1.5 text-base font-semibold text-ambar-texto">· faltan {minimoN}</span>
                </p>
                <Barra porcentaje={0} color="bg-ambar" className="mt-3 h-2" />
                {escalones.length > 0 ? (
                  <ul className="mt-3 flex flex-col gap-1 text-xs text-texto/70">
                    {escalones.map((e) => (
                      <li key={e.unidades}>
                        Si llegamos a {e.unidades}: {formatearPesos(e.precio)} para todos
                      </li>
                    ))}
                    <li className="text-texto/60">Los cobros se envían al cierre, con el precio alcanzado.</li>
                  </ul>
                ) : null}
              </>
            ) : (
              <>
                <p className="text-texto">
                  <span className="font-titulo text-2xl font-bold tracking-tight tabular-nums">
                    {unidades ?? "—"}
                  </span>
                  <span className="text-sm text-texto/60">
                    {" "}
                    de {unidades ?? "—"} {u.plural} disponibles
                  </span>
                </p>
                <Barra porcentaje={0} className="mt-3 h-2" />
              </>
            )}
          </div>

          <div
            className="mt-5 flex h-12 items-center justify-center rounded-boton bg-violeta font-titulo font-semibold text-white shadow-boton"
            aria-hidden
          >
            {boton}
          </div>
        </div>
      </div>
      <p className="mt-3 px-1 text-xs leading-relaxed text-texto/60">
        Así la verá la gente al abrir tu link. Se actualiza mientras escribes.
      </p>
    </div>
  );
}
