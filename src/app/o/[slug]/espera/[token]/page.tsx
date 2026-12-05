import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { RecordarApartado } from "@/components/apartados/guardados";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina } from "@/components/ui/pagina";
import { esquemaSlug, esquemaToken } from "@/lib/apartados/esquema";
import { MINUTOS_LISTA_ESPERA, consultarEspera } from "@/lib/espera";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { formatearPesos, textosUnidad } from "@/lib/ofertas/textos";
import { Fila } from "./fila";

export const metadata: Metadata = {
  title: "Lista de espera · Kuorum",
  robots: { index: false, follow: false },
};

export default function EsperaPage({ params }: PageProps<"/o/[slug]/espera/[token]">) {
  return (
    <Pagina ancho="medio">
      <Suspense
        fallback={
          <Cargando className="mt-4 lg:mx-auto lg:w-full lg:max-w-md">
            <Esqueleto className="h-72" />
            <Esqueleto className="h-24" />
          </Cargando>
        }
      >
        <Espera params={params} />
      </Suspense>
    </Pagina>
  );
}

async function Espera({ params }: Pick<PageProps<"/o/[slug]/espera/[token]">, "params">) {
  const crudos = await params;
  const slug = esquemaSlug.safeParse(crudos.slug);
  const token = esquemaToken.safeParse(crudos.token);
  if (!slug.success || !token.success) notFound();

  await io();
  const [resultado, oferta] = await Promise.all([consultarEspera(token.data), obtenerOfertaPublica(slug.data)]);
  if (!resultado.ok) {
    if (resultado.error === "no_encontrado") notFound();
    throw new Error("No se pudo leer la lista de espera");
  }
  const espera = resultado.espera;
  if (espera.slug !== slug.data) notFound();
  // Ya tocó "Pagar": su cobro y su cuenta regresiva están en la pantalla del apartado.
  if (espera.estado === "cobro" && espera.rutaApartado) redirect(espera.rutaApartado);

  const u = oferta ? textosUnidad(oferta.type, oferta.group_size) : null;

  return (
    <div className="flex w-full flex-col lg:mx-auto lg:max-w-md">
      <RecordarApartado slug={slug.data} folio={null} />
      <Fila
        slug={slug.data}
        token={token.data}
        inicial={espera}
        precio={oferta ? formatearPesos(oferta.unit_price_cents) : null}
        // "un lugar", "una pieza", "un pedido".
        unidad={u ? `${u.femenino ? "una" : "un"} ${u.singular}` : "un lugar"}
        minutos={MINUTOS_LISTA_ESPERA}
      />
    </div>
  );
}
