import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { LogoEnlace } from "@/components/logo";
import { Aviso } from "@/components/ui/aviso";
import { Boton, BotonLink } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { TEXTO_EJEMPLO, esEjemploJurado } from "@/lib/ofertas/demo";
import { Cargando, Esqueleto, EstadoVacio } from "@/components/ui/estados";
import { Barra, Pagina, Titulo } from "@/components/ui/pagina";
import { Tarjeta } from "@/components/ui/tarjeta";
import { TEXTOS_TIPO, concordar, formatearPesos, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import { cargarAlertas } from "@/lib/panel/datos";
import { ESTADO_OFERTA, type AlertasOferta, type EstadoOferta, type PagoPorAtender } from "@/lib/panel/tipos";
import { createClient } from "@/lib/supabase/server";
import { cerrarSesion } from "./acciones";
import { CopiarLink } from "./copiar-link";
import { AvisoAtencion, resumenAtencion } from "./aviso-atencion";
import { PagosPorAtender } from "./pagos-por-atender";

export const metadata: Metadata = {
  title: "Panel · Kuorum",
  robots: { index: false, follow: false },
};

export default function PanelPage({ searchParams }: PageProps<"/panel">) {
  return (
    <Pagina
      ancho="amplio"
      encabezado={
        <header className="flex items-center justify-between gap-3">
          <LogoEnlace href="/panel" alinear="" />
          <form action={cerrarSesion}>
            <Boton type="submit" variante="texto">
              Cerrar sesión
            </Boton>
          </form>
        </header>
      }
    >
      <Suspense fallback={<EsqueletoPanel />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </Pagina>
  );
}

function EsqueletoPanel() {
  return (
    <Cargando className="mt-8 lg:mt-10">
      <Esqueleto className="h-9 w-2/3 rounded-campo lg:w-1/3" />
      <Esqueleto className="h-12 rounded-boton lg:w-48" />
      <div className="flex flex-col gap-3 md:grid md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        <Esqueleto className="h-40" />
        <Esqueleto className="h-40" />
      </div>
    </Cargando>
  );
}

type ClienteSupabase = Awaited<ReturnType<typeof createClient>>;

type OfertaResumen = {
  id: string;
  slug: string;
  tipo: TipoOferta;
  nombre: string;
  deadline: string;
  unit_price_cents: number;
  units: number;
  group_size: number;
  min_units: number | null;
  estado: EstadoOferta;
  ocupadas: number;
  cobrado_cents: number;
};

// Solo las ofertas del usuario de la sesión: mis_ofertas_resumen (0016_panel.sql)
// filtra con auth.uid() y calcula el estado con la hora de la base.
async function cargarOfertas(supabase: ClienteSupabase) {
  const { data, error } = await supabase.rpc("mis_ofertas_resumen");
  if (error) console.error("[panel] No se pudieron leer las ofertas", error.code, error.message);
  return { ofertas: (data as OfertaResumen[] | null) ?? [], error };
}

// Solo las ofertas del usuario de la sesión (la función filtra con auth.uid()).
async function cargarPagosPorAtender(supabase: ClienteSupabase): Promise<PagoPorAtender[]> {
  const { data, error } = await supabase.rpc("mis_pagos_por_atender");
  if (error) console.error("[panel] No se pudieron leer los pagos por atender", error.code, error.message);
  return (data as PagoPorAtender[] | null) ?? [];
}

// Lee la sesión (cookies): va dentro de Suspense. El proxy ya filtró, pero se
// vuelve a verificar aquí porque el proxy es solo un filtro rápido.
async function Contenido({ searchParams }: Pick<PageProps<"/panel">, "searchParams">) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) redirect("/entrar?siguiente=/panel");

  const correo = typeof data.claims.email === "string" ? data.claims.email : "";
  const { creada } = await searchParams;

  const [{ ofertas, error }, pagos, alertas] = await Promise.all([
    cargarOfertas(supabase),
    cargarPagosPorAtender(supabase),
    cargarAlertas(supabase),
  ]);
  const alertasPorOferta = new Map((alertas ?? []).map((a) => [a.oferta, a]));
  // Sin mis_alertas (base anterior a 0029) el aviso sale igual con los pagos
  // por atender, solo sin cobros fallidos.
  const total = alertas
    ? sumarAlertas(alertas)
    : {
        cobrosFallidos: 0,
        pagosNoDisponibles: 0,
        enRevision: pagos.filter((p) => p.estado === "revisar").length,
        porDevolver: pagos.filter((p) => p.estado === "reembolso_pendiente").length,
      };

  return (
    <section className="mt-8 lg:mt-10">
      <div className="lg:flex lg:items-end lg:justify-between lg:gap-6">
        <div className="min-w-0">
          <Titulo className="lg:text-[2.25rem]">Mis ofertas</Titulo>
          {correo ? <p className="mt-1 text-sm break-all text-texto/60">{correo}</p> : null}
        </div>
        {!error && ofertas.length ? (
          // En celular va abajo, a lo ancho. (El div: `hidden` no le gana al inline-flex del botón.)
          <div className="hidden shrink-0 lg:block">
            <BotonLink href="/panel/nueva">+ Nueva oferta</BotonLink>
          </div>
        ) : null}
      </div>

      {typeof creada === "string" ? (
        <Aviso tipo="exito" className="mt-6" role="status">
          ¡Listo! Tu oferta ya está creada. Copia su link para compartirla.
        </Aviso>
      ) : null}

      <AvisoAtencion titulo="Algunas ofertas necesitan tu atención" conteo={total} className="mt-6" />

      {error ? (
        <Aviso tipo="error" titulo="No pudimos cargar tus ofertas" className="mt-6">
          Revisa tu conexión y recarga la página.
        </Aviso>
      ) : !ofertas.length ? (
        <EstadoVacio
          className="mt-6 lg:mx-auto lg:w-full lg:max-w-md"
          titulo="Todavía no tienes ofertas"
          texto="Crea un evento, producto o preventa y comparte el link para que te paguen con CoDi."
          accion={
            <BotonLink href="/panel/nueva" ancho>
              Crear la primera
            </BotonLink>
          }
        />
      ) : (
        <>
          <BotonLink href="/panel/nueva" ancho className="mt-6 lg:hidden">
            + Nueva oferta
          </BotonLink>
          {/* 2 columnas desde 768 px y 3 en pantallas muy anchas. */}
          <ul className="mt-6 flex flex-col gap-3 md:grid md:grid-cols-2 lg:mt-8 lg:gap-4 xl:grid-cols-3">
            {ofertas.map((o) => {
              const textos = TEXTOS_TIPO[o.tipo] ?? TEXTOS_TIPO.evento;
              const u = textosUnidad(o.tipo, o.group_size);
              const estado = ESTADO_OFERTA[o.estado] ?? ESTADO_OFERTA.activa;
              const porcentaje = (o.ocupadas / o.units) * 100;
              const alerta = alertasPorOferta.get(o.id);
              const atencion = alerta
                ? resumenAtencion({
                    cobrosFallidos: alerta.cobros_fallidos,
                    pagosNoDisponibles: alerta.pagos_no_disponibles,
                    enRevision: alerta.en_revision,
                    porDevolver: alerta.por_devolver,
                  })
                : null;

              return (
                <Tarjeta as="li" key={o.id} relleno="ninguno" className="flex flex-col">
                  <Link
                    href={`/panel/${o.id}`}
                    className="block flex-1 rounded-t-tarjeta p-4 transition hover:bg-hundido active:scale-[0.99] motion-reduce:transition-none lg:p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium tracking-wide text-texto/60 uppercase">
                          {textos.nombre}
                          {o.group_size >= 2 ? ` · equipos de ${o.group_size}` : ""}
                          {o.min_units ? " · Todo o nada" : ""}
                        </p>
                        <p className="mt-0.5 line-clamp-2 font-titulo text-lg leading-snug font-semibold">{o.nombre}</p>
                        {esEjemploJurado(o.slug) ? (
                          <Etiqueta tono="gris" className="mt-1.5 whitespace-normal">
                            {TEXTO_EJEMPLO}
                          </Etiqueta>
                        ) : null}
                      </div>
                      <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
                    </div>

                    <div className="mt-3 flex items-end justify-between gap-3">
                      <p className="min-w-0 text-sm text-texto/70">
                        <span className="font-titulo text-base font-semibold text-texto">
                          {o.ocupadas.toLocaleString("es-MX")} de {o.units.toLocaleString("es-MX")}
                        </span>{" "}
                        {u.plural} {concordar(u, "ocupados")}
                        {o.min_units ? ` · mín. ${o.min_units.toLocaleString("es-MX")}` : ""}
                      </p>
                      <p className="shrink-0 text-right">
                        <span className="block text-xs text-texto/60">Cobrado</span>
                        <span className="font-titulo text-base font-semibold text-verde-texto tabular-nums">
                          {formatearPesos(Number(o.cobrado_cents))}
                        </span>
                      </p>
                    </div>
                    <Barra porcentaje={porcentaje} className="mt-2 h-1.5" />

                    {atencion ? (
                      <p className="mt-3 flex items-start gap-1.5 rounded-campo bg-coral/10 px-2.5 py-1.5 text-xs font-semibold text-coral-texto">
                        <span aria-hidden>!</span>
                        <span>
                          <span className="sr-only">Necesita atención: </span>
                          {atencion}
                        </span>
                      </p>
                    ) : null}

                    <p className="mt-2 text-xs text-texto/60">
                      {formatearPesos(o.unit_price_cents)} por {u.precioPor} · Cierra el{" "}
                      {new Intl.DateTimeFormat("es-MX", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "America/Mexico_City",
                      }).format(new Date(o.deadline))}
                    </p>
                  </Link>

                  <div className="flex items-center justify-between gap-3 border-t border-borde px-4 py-3 lg:px-5">
                    <code className="min-w-0 truncate text-xs text-texto/60">/o/{o.slug}</code>
                    <div className="flex shrink-0 items-center gap-1">
                      {/* Copia todo menos fechas, slug y actividad, como borrador. */}
                      <BotonLink
                        href={`/panel/nueva?duplicar=${o.id}`}
                        variante="texto"
                        aria-label={`Duplicar “${o.nombre}”`}
                      >
                        Duplicar
                      </BotonLink>
                      <CopiarLink slug={o.slug} />
                    </div>
                  </div>
                </Tarjeta>
              );
            })}
          </ul>
        </>
      )}

      {pagos.length ? <PagosPorAtender pagos={pagos} /> : null}
    </section>
  );
}

function sumarAlertas(alertas: AlertasOferta[]) {
  return alertas.reduce(
    (t, a) => ({
      cobrosFallidos: t.cobrosFallidos + a.cobros_fallidos,
      pagosNoDisponibles: t.pagosNoDisponibles + a.pagos_no_disponibles,
      enRevision: t.enRevision + a.en_revision,
      porDevolver: t.porDevolver + a.por_devolver,
    }),
    { cobrosFallidos: 0, pagosNoDisponibles: 0, enRevision: 0, porDevolver: 0 },
  );
}
