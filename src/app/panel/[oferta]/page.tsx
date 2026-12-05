import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { TEXTOS_TIPO, type TipoOferta, textosUnidad } from "@/lib/ofertas/textos";
import { cargarDetalle, cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";
import { DetalleEnVivo } from "./en-vivo";

export const metadata: Metadata = {
  title: "Detalle de oferta · Kuorum",
  robots: { index: false },
};

export default function DetallePage({ params }: PageProps<"/panel/[oferta]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <header>
        <Link href="/panel" className="text-sm font-medium text-violeta">
          ← Mis ofertas
        </Link>
      </header>
      <Suspense fallback={<Esqueleto />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-6 flex flex-col gap-3">
      <div className="h-10 w-2/3 animate-pulse rounded-xl bg-tinta/5" />
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-tinta/5" />
        ))}
      </div>
      <div className="h-20 animate-pulse rounded-2xl bg-tinta/5" />
      <div className="h-20 animate-pulse rounded-2xl bg-tinta/5" />
    </div>
  );
}

// Lee la sesión (cookies): va dentro de Suspense. Solo el dueño ve la oferta;
// a cualquier otra persona le responde "no encontrada".
async function Contenido({ params }: Pick<PageProps<"/panel/[oferta]">, "params">) {
  const { oferta: crudo } = await params;
  const id = esquemaIdOferta.safeParse(crudo);
  if (!id.success) notFound();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) redirect(`/entrar?siguiente=/panel/${id.data}`);

  const oferta = await cargarOfertaPropia(supabase, id.data, duenoId);
  if (!oferta) notFound();

  const resultado = await cargarDetalle(supabase, id.data);
  const tipo = oferta.type as TipoOferta;
  const u = textosUnidad(tipo, oferta.group_size);

  return (
    <section className="mt-6">
      <p className="text-xs font-medium uppercase tracking-wide text-tinta/50">
        {(TEXTOS_TIPO[tipo] ?? TEXTOS_TIPO.evento).nombre} · {oferta.units} {u.plural}
        {oferta.min_units ? ` · mín. ${oferta.min_units}` : ""}
      </p>
      <h1 className="mt-1 font-titulo text-3xl font-bold leading-tight text-tinta">{oferta.name}</h1>
      <div className="mt-2 flex items-center justify-between gap-3">
        <Link href={`/o/${oferta.slug}`} className="min-w-0 truncate text-sm text-violeta underline-offset-2 hover:underline">
          /o/{oferta.slug}
        </Link>
        <a
          href={`/panel/${oferta.id}/exportar`}
          download
          className="flex h-10 shrink-0 items-center rounded-xl border border-tinta/15 bg-white px-3 text-sm font-medium text-tinta transition active:scale-[0.98]"
        >
          Exportar CSV
        </a>
      </div>

      {resultado.ok ? (
        <DetalleEnVivo ofertaId={oferta.id} inicial={resultado.detalle} />
      ) : (
        <p className="mt-6 rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
          No pudimos cargar los apartados. Recarga la página.
        </p>
      )}
    </section>
  );
}
