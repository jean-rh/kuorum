import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { FormularioEntrar } from "./formulario";

export const metadata: Metadata = {
  title: "Entrar · Kuorum",
  robots: { index: false, follow: false },
};

export default function EntrarPage({ searchParams }: PageProps<"/entrar">) {
  return (
    // Desde 768 px, el formulario va en una tarjeta centrada.
    <Pagina className="justify-center md:max-w-lg">
      <div className="md:my-auto md:rounded-tarjeta md:border md:border-borde md:bg-superficie md:p-10 md:shadow-destacada">
        <Titulo className="mt-8 md:mt-0">Entra a tu panel</Titulo>
        <p className="mt-2 text-base text-texto/70">
          Escribe tu correo y te mandamos un enlace y un código para entrar. Sin contraseñas.
        </p>

        <div className="mt-8">
          <Suspense fallback={<FormularioEntrar />}>
            <ConParametros searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center self-center text-sm font-medium text-violeta-texto underline-offset-4 hover:underline"
      >
        Volver al inicio
      </Link>

    </Pagina>
  );
}

// searchParams es un dato por petición: va dentro de Suspense (cacheComponents).
async function ConParametros({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { siguiente, error } = await searchParams;

  return (
    <>
      {error === "enlace" ? (
        <Aviso tipo="error" className="mb-4">
          El enlace no sirve o ya venció. Pide uno nuevo.
        </Aviso>
      ) : null}
      <FormularioEntrar siguiente={typeof siguiente === "string" ? siguiente : undefined} />
      {/* Discreto a propósito: solo para la cuenta del jurado, no es un registro.
          El siguiente= pasa tal cual; la acción lo vuelve a revisar con rutaInternaSegura. */}
      <Link
        href={typeof siguiente === "string" ? { pathname: "/entrar/jurado", query: { siguiente } } : "/entrar/jurado"}
        className="mt-4 flex min-h-11 items-center justify-center text-xs text-texto/60 underline-offset-4 hover:underline"
      >
        Acceso para el jurado
      </Link>
    </>
  );
}
