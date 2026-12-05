import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { esquemaSlug } from "@/lib/ofertas/publica";
import type { TipoOferta } from "@/lib/ofertas/textos";
import { cargarEnVivo, cargarOfertaPropiaPorSlug } from "@/lib/panel/datos";
import { qrSvg } from "@/lib/qr";
import { absoluta } from "@/lib/sitio";
import { createClient } from "@/lib/supabase/server";
import { PantallaGrande } from "./pantalla";

export const metadata: Metadata = {
  title: "Pantalla grande · Kuorum",
  robots: { index: false, follow: false },
};

// Pantalla grande para proyectar el quórum. Solo el dueño de la oferta: muestra
// alias de quienes confirmaron, así que no es pública como /o/[slug].
export default function EnVivoPage({ params }: PageProps<"/o/[slug]/en-vivo">) {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-tinta" />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: Pick<PageProps<"/o/[slug]/en-vivo">, "params">) {
  const slug = esquemaSlug.safeParse((await params).slug);
  if (!slug.success) notFound();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) redirect(`/entrar?siguiente=/o/${slug.data}/en-vivo`);

  const oferta = await cargarOfertaPropiaPorSlug(slug.data, duenoId);
  if (!oferta) notFound();

  const inicial = await cargarEnVivo(supabase, oferta);
  const url = absoluta(`/o/${oferta.slug}`);

  return (
    <PantallaGrande
      ofertaId={oferta.id}
      nombre={oferta.name}
      tipo={oferta.type as TipoOferta}
      personasPorEquipo={oferta.group_size}
      unidades={oferta.units}
      minimo={oferta.min_units}
      url={url}
      qr={qrSvg(url)}
      inicial={inicial}
    />
  );
}
