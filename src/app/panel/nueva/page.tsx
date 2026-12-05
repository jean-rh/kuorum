import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { cargarOfertaParaDuplicar, esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";
import { NuevaOferta } from "./nueva-oferta";

export const metadata: Metadata = {
  title: "Nueva oferta · Kuorum",
  robots: { index: false, follow: false },
};

// La sesión la exige el proxy y la vuelve a verificar la server action.
export default function NuevaOfertaPage({ searchParams }: PageProps<"/panel/nueva">) {
  return (
    <Pagina ancho="amplio" inicio="/panel">
      <Link href="/panel" className="mt-6 inline-flex min-h-11 items-center self-start text-sm font-medium text-violeta-texto">
        ← Mis ofertas
      </Link>
      <Suspense
        fallback={
          <Cargando className="mt-2">
            <Esqueleto className="h-9 w-2/3 rounded-campo lg:w-1/3" />
            <Esqueleto className="h-40" />
          </Cargando>
        }
      >
        <ConParametros searchParams={searchParams} />
      </Suspense>
    </Pagina>
  );
}

// searchParams y la sesión son datos por petición: van dentro de Suspense.
async function ConParametros({ searchParams }: Pick<PageProps<"/panel/nueva">, "searchParams">) {
  const { duplicar } = await searchParams;
  const id = esquemaIdOferta.safeParse(duplicar);

  let duplicado: { nombre: string; valores: Record<string, string> } | undefined;
  let noEncontrada = false;
  if (duplicar !== undefined) {
    if (id.success) {
      const supabase = await createClient();
      const { data } = await supabase.auth.getClaims();
      const duenoId = data?.claims?.sub;
      if (!duenoId) redirect(`/entrar?siguiente=${encodeURIComponent(`/panel/nueva?duplicar=${id.data}`)}`);
      // Solo ofertas del usuario de la sesión (filtra por owner_id).
      const valores = await cargarOfertaParaDuplicar(id.data, duenoId);
      if (valores) duplicado = { nombre: valores.nombre, valores };
    }
    noEncontrada = !duplicado;
  }

  return (
    <>
      <Titulo className="mt-2 lg:text-[2.25rem]">{duplicado ? "Duplicar oferta" : "Nueva oferta"}</Titulo>
      <p className="mt-2 text-base text-texto/70">
        {duplicado
          ? "Copiamos todo menos las fechas. Elige las nuevas y revisa lo demás."
          : "Llena los datos y comparte el link para que la gente aparte y pague con CoDi."}
      </p>
      {noEncontrada ? (
        <Aviso tipo="error" className="mt-6">
          No encontramos esa oferta para duplicarla. Puedes crear una nueva.
        </Aviso>
      ) : null}
      <div className="mt-8">
        <NuevaOferta duplicado={duplicado} />
      </div>
    </>
  );
}
