import type { Metadata } from "next";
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
    <Pagina className="justify-center">
      <Titulo className="mt-8">Entra a tu panel</Titulo>
      <p className="mt-2 text-base text-texto/70">
        Escribe tu correo y te mandamos un enlace para entrar. Sin contraseñas.
      </p>

      <div className="mt-8">
        <Suspense fallback={<FormularioEntrar />}>
          <ConParametros searchParams={searchParams} />
        </Suspense>
      </div>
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
    </>
  );
}
