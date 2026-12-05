import type { Metadata } from "next";
import { Suspense } from "react";
import { FormularioEntrar } from "./formulario";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Entrar · Kuorum",
};

export default function EntrarPage({ searchParams }: PageProps<"/entrar">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
      <Logo className="h-7 w-auto self-start" />
      <h1 className="mt-6 font-titulo text-3xl font-bold leading-tight text-tinta">
        Entra a tu panel
      </h1>
      <p className="mt-2 text-base text-tinta/70">
        Escribe tu correo y te mandamos un enlace para entrar. Sin contraseñas.
      </p>

      <div className="mt-8">
        <Suspense fallback={<FormularioEntrar />}>
          <ConParametros searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

// searchParams es un dato por petición: va dentro de Suspense (cacheComponents).
async function ConParametros({ searchParams }: Pick<PageProps<"/entrar">, "searchParams">) {
  const { siguiente, error } = await searchParams;

  return (
    <>
      {error === "enlace" ? (
        <p className="mb-4 rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
          El enlace no es válido o ya venció. Pide uno nuevo.
        </p>
      ) : null}
      <FormularioEntrar siguiente={typeof siguiente === "string" ? siguiente : undefined} />
    </>
  );
}
