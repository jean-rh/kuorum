import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Aviso } from "@/components/ui/aviso";
import { BotonLink } from "@/components/ui/boton";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { FormularioRecuperar } from "./formulario";

export const metadata: Metadata = {
  title: "¿Perdiste tu comprobante? · Kuorum",
  robots: { index: false, follow: false },
};

export default function RecuperarPage({ params }: PageProps<"/o/[slug]/recuperar">) {
  return (
    <Pagina>
      <Suspense
        fallback={
          <Cargando className="mt-6">
            <Esqueleto className="h-10 w-3/4" />
            <Esqueleto className="h-40" />
            <Esqueleto className="h-48" />
          </Cargando>
        }
      >
        <Recuperar params={params} />
      </Suspense>
    </Pagina>
  );
}

async function Recuperar({ params }: Pick<PageProps<"/o/[slug]/recuperar">, "params">) {
  const { slug } = await params;
  const oferta = await obtenerOfertaPublica(slug);
  if (!oferta) notFound();

  return (
    <>
      <Titulo className="mt-6">¿Perdiste tu comprobante?</Titulo>
      <p className="mt-1 text-sm text-texto/70">{oferta.name}</p>

      <Aviso tipo="info" className="mt-5">
        <p>Tu folio empieza con K- y tiene 7 números. Lo encuentras en:</p>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5">
          <li>Tu app del banco: en tus movimientos, busca el pago a Kuorum; el folio viene en el concepto.</li>
          <li>La pantalla de &apos;¡Ya quedaste!&apos; si le tomaste captura.</li>
          <li>O pídeselo al organizador: él lo ve en su panel.</li>
        </ul>
      </Aviso>

      <FormularioRecuperar slug={slug} />

      <BotonLink href={`/o/${slug}`} variante="texto" ancho className="mt-3">
        Volver a la oferta
      </BotonLink>
    </>
  );
}
