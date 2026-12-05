import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TEXTOS_TIPO, formatearPesos, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import { ESTADO_OFERTA, type EstadoOferta, type PagoPorAtender } from "@/lib/panel/tipos";
import { createClient } from "@/lib/supabase/server";
import { cerrarSesion } from "./acciones";
import { CopiarLink } from "./copiar-link";
import { PagosPorAtender } from "./pagos-por-atender";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Panel · Kuorum",
};

export default function PanelPage({ searchParams }: PageProps<"/panel">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <header className="flex items-center justify-between">
        <Logo className="h-6 w-auto" />
        <form action={cerrarSesion}>
          <button
            type="submit"
            className="h-10 rounded-xl border border-tinta/15 px-4 text-sm font-medium text-tinta transition active:scale-[0.98]"
          >
            Cerrar sesión
          </button>
        </form>
      </header>

      <Suspense fallback={<Esqueleto />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-10 flex flex-col gap-3">
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-tinta/5" />
      <div className="h-24 animate-pulse rounded-2xl bg-tinta/5" />
      <div className="h-24 animate-pulse rounded-2xl bg-tinta/5" />
    </div>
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

  const [{ ofertas, error }, pagos] = await Promise.all([
    cargarOfertas(supabase),
    cargarPagosPorAtender(supabase),
  ]);

  return (
    <section className="mt-10">
      <h1 className="font-titulo text-3xl font-bold leading-tight text-tinta">Mis ofertas</h1>
      {correo ? <p className="mt-1 break-all text-sm text-tinta/60">{correo}</p> : null}

      {typeof creada === "string" ? (
        <p className="mt-6 rounded-xl border border-verde/30 bg-verde/10 p-3 text-sm text-tinta" role="status">
          ¡Listo! Tu oferta quedó creada. Copia su link para compartirla.
        </p>
      ) : null}

      <Link
        href="/panel/nueva"
        className="mt-6 flex h-12 items-center justify-center rounded-xl bg-violeta font-titulo text-base font-semibold text-white transition active:scale-[0.98]"
      >
        + Nueva oferta
      </Link>

      {error ? (
        <p className="mt-6 rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
          No pudimos cargar tus ofertas. Recarga la página.
        </p>
      ) : !ofertas?.length ? (
        <div className="mt-6 rounded-2xl border border-tinta/10 bg-white p-5">
          <p className="font-titulo text-lg font-semibold text-tinta">Aún no tienes ofertas</p>
          <p className="mt-1 text-sm text-tinta/70">
            Crea tu primer evento, producto o preventa y comparte el link.
          </p>
        </div>
      ) : (
        <ul className="mt-6 flex flex-col gap-3">
          {ofertas.map((o) => {
            const textos = TEXTOS_TIPO[o.tipo] ?? TEXTOS_TIPO.evento;
            const u = textosUnidad(o.tipo, o.group_size);
            const estado = ESTADO_OFERTA[o.estado] ?? ESTADO_OFERTA.activa;
            const porcentaje = Math.min(100, Math.round((o.ocupadas / o.units) * 100));

            return (
              <li key={o.id} className="rounded-2xl border border-tinta/10 bg-white p-4">
                <Link href={`/panel/${o.id}`} className="block rounded-xl transition active:scale-[0.99]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium uppercase tracking-wide text-tinta/50">
                        {textos.nombre}
                        {o.group_size >= 2 ? ` · equipos de ${o.group_size}` : ""}
                        {o.min_units ? ` · Todo o nada` : ""}
                      </p>
                      <p className="mt-0.5 truncate font-titulo text-lg font-semibold text-tinta">{o.nombre}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${estado.clase}`}>
                      {estado.texto}
                    </span>
                  </div>

                  <div className="mt-3 flex items-end justify-between gap-3">
                    <p className="text-sm text-tinta/70">
                      <span className="font-titulo text-base font-semibold text-tinta">
                        {o.ocupadas} de {o.units}
                      </span>{" "}
                      {u.plural} ocupados
                      {o.min_units ? ` · mín. ${o.min_units}` : ""}
                    </p>
                    <p className="text-right">
                      <span className="block text-xs text-tinta/50">Cobrado</span>
                      <span className="font-titulo text-base font-semibold text-green-700">
                        {formatearPesos(Number(o.cobrado_cents))}
                      </span>
                    </p>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-tinta/10" aria-hidden>
                    <div className="h-full rounded-full bg-violeta" style={{ width: `${porcentaje}%` }} />
                  </div>

                  <p className="mt-2 text-xs text-tinta/50">
                    {formatearPesos(o.unit_price_cents)} por {u.precioPor} · Cierra el{" "}
                    {new Intl.DateTimeFormat("es-MX", {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "America/Mexico_City",
                    }).format(new Date(o.deadline))}
                  </p>
                </Link>

                <div className="mt-3 flex items-center justify-between gap-3 border-t border-tinta/5 pt-3">
                  <code className="min-w-0 truncate text-xs text-tinta/60">/o/{o.slug}</code>
                  <CopiarLink slug={o.slug} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {pagos.length ? <PagosPorAtender pagos={pagos} /> : null}
    </section>
  );
}
