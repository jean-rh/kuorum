import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { cerrarSesion } from "./acciones";

export const metadata: Metadata = {
  title: "Panel · Kuorum",
};

export default function PanelPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 py-8">
      <header className="flex items-center justify-between">
        <p className="font-titulo text-xl font-bold text-violeta">Kuorum</p>
        <form action={cerrarSesion}>
          <button
            type="submit"
            className="h-10 rounded-xl border border-tinta/15 px-4 text-sm font-medium text-tinta transition active:scale-[0.98]"
          >
            Cerrar sesión
          </button>
        </form>
      </header>

      <Suspense fallback={<div className="mt-10 h-24 animate-pulse rounded-2xl bg-tinta/5" />}>
        <Saludo />
      </Suspense>
    </main>
  );
}

// Lee la sesión (cookies): va dentro de Suspense. El proxy ya filtró, pero se
// vuelve a verificar aquí porque el proxy es solo un filtro rápido.
async function Saludo() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/entrar?siguiente=/panel");

  const correo = typeof data.claims.email === "string" ? data.claims.email : "";

  return (
    <section className="mt-10">
      <h1 className="font-titulo text-3xl font-bold leading-tight text-tinta">¡Hola! 👋</h1>
      {correo ? (
        <p className="mt-2 break-all text-base text-tinta/70">Entraste como {correo}</p>
      ) : null}
      <div className="mt-8 rounded-2xl border border-tinta/10 bg-white p-5">
        <p className="font-titulo text-lg font-semibold text-tinta">Aún no tienes ofertas</p>
        <p className="mt-1 text-sm text-tinta/70">
          Pronto podrás crear tu primer evento, producto o preventa desde aquí.
        </p>
      </div>
    </section>
  );
}
