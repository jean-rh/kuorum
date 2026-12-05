import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { FormularioJurado } from "./formulario";

export const metadata: Metadata = {
  title: "Acceso para el jurado · Kuorum",
  robots: { index: false, follow: false },
};

// Solo para la cuenta del jurado (npm run jurado:crear). Los organizadores
// entran con enlace o código en /entrar; aquí no hay registro.
export default function JuradoPage({ searchParams }: PageProps<"/entrar/jurado">) {
  return (
    <Pagina className="justify-center md:max-w-lg">
      <div className="md:my-auto md:rounded-tarjeta md:border md:border-borde md:bg-superficie md:p-10 md:shadow-destacada">
        <Titulo className="mt-8 md:mt-0">Acceso para el jurado</Titulo>
        <p className="mt-2 text-base text-texto/70">
          Entra con el correo y la contraseña que te compartimos. Verás ofertas de ejemplo con actividad simulada.
        </p>

        <div className="mt-8">
          <Suspense fallback={<FormularioJurado />}>
            <ConParametros searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
      <Link
        href="/entrar"
        className="mt-6 inline-flex min-h-11 items-center self-center text-sm font-medium text-violeta-texto underline-offset-4 hover:underline"
      >
        Entrar con enlace o código
      </Link>
    </Pagina>
  );
}

async function ConParametros({ searchParams }: Pick<PageProps<"/entrar/jurado">, "searchParams">) {
  const { siguiente } = await searchParams;
  return <FormularioJurado siguiente={typeof siguiente === "string" ? siguiente : undefined} />;
}
