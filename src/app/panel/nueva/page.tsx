import type { Metadata } from "next";
import Link from "next/link";
import { FormularioNuevaOferta } from "./formulario";

export const metadata: Metadata = {
  title: "Nueva oferta · Kuorum",
};

// La sesión la exige el proxy y la vuelve a verificar la server action.
export default function NuevaOfertaPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <Link href="/panel" className="text-sm font-medium text-violeta">
        ← Mis ofertas
      </Link>
      <h1 className="mt-4 font-titulo text-3xl font-bold leading-tight text-tinta">Nueva oferta</h1>
      <p className="mt-2 text-base text-tinta/70">
        Llena los datos y comparte el link para que la gente aparte y pague con CoDi.
      </p>
      <div className="mt-8">
        <FormularioNuevaOferta />
      </div>
    </main>
  );
}
