import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { TEXTOS_TIPO, formatearPesos, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import { createClient } from "@/lib/supabase/server";
import { cerrarSesion } from "./acciones";
import { CopiarLink } from "./copiar-link";

export const metadata: Metadata = {
  title: "Panel · Kuorum",
};

export default function PanelPage({ searchParams }: PageProps<"/panel">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <header className="flex items-center justify-between">
        <p className="font-titulo text-xl font-bold text-violeta">Kuorum</p>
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

async function cargarOfertas(supabase: ClienteSupabase, duenoId: string) {
  // RLS también deja ver las ofertas publicadas de otros: hay que filtrar por dueño.
  const { data, error } = await supabase
    .from("offers")
    .select("id, slug, type, name, deadline, unit_price_cents, units, group_size, min_units, published")
    .eq("owner_id", duenoId)
    .order("created_at", { ascending: false });

  if (error) console.error("[panel] No se pudieron leer las ofertas", error.code, error.message);

  await io();
  const ahora = Date.now();
  const ofertas = (data ?? []).map((o) => ({
    ...o,
    cerrada: new Date(o.deadline).getTime() <= ahora,
  }));
  return { ofertas, error };
}

type PagoPorAtender = {
  oferta: string;
  equipo: string | null;
  alias: string;
  celular4: string;
  num_ref: string;
  estado: "revisar" | "reembolso_pendiente";
  esperado: number;
  recibido: number | null;
  pagado_en: string | null;
};

// Solo las ofertas del usuario de la sesión (la función filtra con auth.uid()).
async function cargarPagosPorAtender(supabase: ClienteSupabase): Promise<PagoPorAtender[]> {
  const { data, error } = await supabase.rpc("mis_pagos_por_atender");
  if (error) console.error("[panel] No se pudieron leer los pagos por atender", error.code, error.message);
  return (data as PagoPorAtender[] | null) ?? [];
}

function PagosPorAtender({ pagos }: { pagos: PagoPorAtender[] }) {
  return (
    <section className="mt-10">
      <h2 className="font-titulo text-xl font-bold text-tinta">Pagos por atender</h2>
      <p className="mt-1 text-sm text-tinta/60">Pagos que llegaron pero no se pudieron confirmar solos.</p>
      <ul className="mt-4 flex flex-col gap-3">
        {pagos.map((p) => (
          <li key={p.num_ref} className="rounded-2xl border border-ambar/40 bg-ambar/10 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-titulo text-base font-semibold text-tinta">{p.alias}</p>
                <p className="truncate text-xs text-tinta/60">
                  {p.oferta}
                  {p.equipo ? ` · ${p.equipo}` : ""} · •• •••• {p.celular4}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-ambar/20 px-2.5 py-1 text-xs font-semibold text-amber-800">
                {p.estado === "reembolso_pendiente" ? "Reembolso pendiente" : "Revisar monto"}
              </span>
            </div>
            <p className="mt-2 text-sm text-tinta/70">
              {p.estado === "reembolso_pendiente"
                ? p.equipo
                  ? `Pagó ${formatearPesos(p.recibido ?? p.esperado)}, pero ${p.equipo} no se completó a tiempo y se liberó su lugar. Hay que devolverle su dinero.`
                  : `Pagó ${formatearPesos(p.recibido ?? p.esperado)} cuando ya no había lugar. Hay que devolverle su dinero.`
                : `Pagó ${formatearPesos(p.recibido ?? 0)} y se esperaban ${formatearPesos(p.esperado)}.`}
            </p>
            <p className="mt-1 text-xs text-tinta/50">Folio K-{p.num_ref.padStart(7, "0")} · Referencia CoDi {p.num_ref}</p>
          </li>
        ))}
      </ul>
    </section>
  );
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
    cargarOfertas(supabase, duenoId),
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
            const tipo = o.type as TipoOferta;
            const textos = TEXTOS_TIPO[tipo] ?? TEXTOS_TIPO.evento;
            const u = textosUnidad(tipo, o.group_size);
            const { cerrada } = o;
            const estado = !o.published
              ? { texto: "Borrador", clase: "bg-tinta/10 text-tinta/70" }
              : cerrada
                ? { texto: "Cerrada", clase: "bg-coral/15 text-coral" }
                : { texto: "Publicada", clase: "bg-verde/15 text-green-700" };

            return (
              <li key={o.id} className="rounded-2xl border border-tinta/10 bg-white p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-tinta/50">
                      {textos.nombre}
                    </p>
                    <p className="mt-0.5 truncate font-titulo text-lg font-semibold text-tinta">{o.name}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${estado.clase}`}>
                    {estado.texto}
                  </span>
                </div>

                <p className="mt-2 text-sm text-tinta/70">
                  {formatearPesos(o.unit_price_cents)} por {u.precioPor} · {o.units} {u.plural}
                  {o.group_size >= 2 ? ` de ${o.group_size} personas` : ""}
                  {o.min_units ? ` · Todo o nada: mín. ${o.min_units}` : ""}
                </p>
                <p className="mt-1 text-xs text-tinta/50">
                  {cerrada ? "Cerró" : "Cierra"} el{" "}
                  {new Intl.DateTimeFormat("es-MX", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "America/Mexico_City",
                  }).format(new Date(o.deadline))}
                </p>

                <div className="mt-3 flex items-center justify-between gap-3">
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
