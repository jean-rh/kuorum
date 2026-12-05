import type { Metadata } from "next";
import Link from "next/link";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { FormularioNuevaOferta } from "./formulario";

export const metadata: Metadata = {
  title: "Nueva oferta · Kuorum",
  robots: { index: false, follow: false },
};

// La sesión la exige el proxy y la vuelve a verificar la server action.
export default function NuevaOfertaPage() {
  return (
    <Pagina ancho="amplio" inicio="/panel">
      <Link href="/panel" className="mt-6 inline-flex min-h-11 items-center self-start text-sm font-medium text-violeta-texto">
        ← Mis ofertas
      </Link>
      <Titulo className="mt-2 lg:text-[2.25rem]">Nueva oferta</Titulo>
      <p className="mt-2 text-base text-texto/70">
        Llena los datos y comparte el link para que la gente aparte y pague con CoDi.
      </p>
      <div className="mt-8">
        <FormularioNuevaOferta />
      </div>
    </Pagina>
  );
}
