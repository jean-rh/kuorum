import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { TEXTOS_TIPO, formatearPesos, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Kuorum",
};

const esquemaSlug = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export default function OfertaPublicaPage({ params }: PageProps<"/o/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <p className="font-titulo text-xl font-bold text-violeta">Kuorum</p>
      <Suspense fallback={<Esqueleto />}>
        <Oferta params={params} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-10 flex flex-col gap-3">
      <div className="h-4 w-1/4 animate-pulse rounded-lg bg-tinta/5" />
      <div className="h-10 w-3/4 animate-pulse rounded-xl bg-tinta/5" />
      <div className="h-32 animate-pulse rounded-2xl bg-tinta/5" />
    </div>
  );
}

// RLS decide qué se ve: el público solo lee ofertas publicadas.
async function Oferta({ params }: Pick<PageProps<"/o/[slug]">, "params">) {
  const slug = esquemaSlug.safeParse((await params).slug);
  if (!slug.success) notFound();

  const supabase = await createClient();
  const { data: o, error } = await supabase
    .from("offers")
    .select("id, type, name, description, deadline, unit_price_cents, units, group_size, min_units")
    .eq("slug", slug.data)
    .maybeSingle();

  if (error) console.error("[oferta pública] No se pudo leer la oferta", error.code, error.message);
  if (!o) notFound();

  const { data: disponibles } = await supabase.rpc("available_units", { p_offer_id: o.id });

  await io();
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const cerrada = new Date(o.deadline).getTime() <= Date.now();

  const tipo = o.type as TipoOferta;
  const textos = TEXTOS_TIPO[tipo] ?? TEXTOS_TIPO.evento;
  const u = textosUnidad(tipo, o.group_size);
  const enEquipo = o.group_size >= 2;

  return (
    <section className="mt-10">
      <p className="text-xs font-medium uppercase tracking-wide text-tinta/50">{textos.nombre}</p>
      <h1 className="mt-1 font-titulo text-3xl font-bold leading-tight text-tinta">{o.name}</h1>
      {o.description ? (
        <p className="mt-3 whitespace-pre-line text-base text-tinta/70">{o.description}</p>
      ) : null}

      <div className="mt-6 rounded-2xl border border-tinta/10 bg-white p-5">
        <p className="font-titulo text-2xl font-bold text-tinta">
          {formatearPesos(o.unit_price_cents)}
          <span className="text-base font-medium text-tinta/60"> por {u.precioPor}</span>
        </p>
        {enEquipo ? (
          <p className="mt-1 text-sm text-tinta/70">
            Equipos de {o.group_size} personas · Total por equipo:{" "}
            {formatearPesos(o.unit_price_cents * o.group_size)}
          </p>
        ) : null}

        {typeof disponibles === "number" ? (
          <p className="mt-4 text-base font-semibold text-tinta">
            {disponibles} de {o.units} {u.plural} disponibles
          </p>
        ) : null}

        {o.min_units ? (
          <p className="mt-2 rounded-xl bg-ambar/10 p-3 text-sm text-tinta">
            Todo o nada: solo se cobra si se juntan al menos {o.min_units} {u.plural}.
          </p>
        ) : null}

        <p className="mt-4 text-xs text-tinta/50">
          {cerrada ? "Cerró" : "Cierra"} el{" "}
          {new Intl.DateTimeFormat("es-MX", {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "America/Mexico_City",
          }).format(new Date(o.deadline))}
        </p>
      </div>
    </section>
  );
}
