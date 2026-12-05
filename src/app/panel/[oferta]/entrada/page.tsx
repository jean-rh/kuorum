import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { type TipoOferta, textosUnidad } from "@/lib/ofertas/textos";
import { cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";
import { Escaner } from "./escaner";

export const metadata: Metadata = {
  title: "Entrada · Kuorum",
  robots: { index: false, follow: false },
};

// Check-in en la entrada: solo el dueño de la oferta. La cámara está permitida
// solo en esta ruta (Permissions-Policy en next.config.ts).
export default function EntradaPage({ params }: PageProps<"/panel/[oferta]/entrada">) {
  return (
    <Pagina inicio="/panel">
      <Suspense
        fallback={
          <Cargando className="mt-6">
            <Esqueleto className="h-9 w-2/3 rounded-campo" />
            <Esqueleto className="aspect-square" />
          </Cargando>
        }
      >
        <Contenido params={params} />
      </Suspense>
    </Pagina>
  );
}

async function Contenido({ params }: Pick<PageProps<"/panel/[oferta]/entrada">, "params">) {
  const { oferta: crudo } = await params;
  const id = esquemaIdOferta.safeParse(crudo);
  if (!id.success) notFound();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) redirect(`/entrar?siguiente=/panel/${id.data}/entrada`);

  const oferta = await cargarOfertaPropia(id.data, duenoId);
  if (!oferta) notFound();
  const u = textosUnidad(oferta.type as TipoOferta, oferta.group_size);

  return (
    <>
      <Link
        href={`/panel/${oferta.id}`}
        className="mt-4 inline-flex min-h-11 items-center self-start text-sm font-medium text-violeta-texto"
      >
        ← Volver a la oferta
      </Link>
      <p className="mt-1 text-xs font-medium tracking-wide text-texto/60 uppercase">Entrada</p>
      <Titulo className="mt-1">{oferta.name}</Titulo>
      <Escaner ofertaId={oferta.id} unidad={{ singular: u.singular, plural: u.plural }} />
    </>
  );
}
