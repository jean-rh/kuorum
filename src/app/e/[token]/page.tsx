import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { esquemaToken } from "@/lib/apartados/esquema";
import { createAdminClient } from "@/lib/supabase/admin";
import { pesos } from "@/app/o/[slug]/apartado/[id]/pago";
import { FormularioUnirse } from "./formulario";
import { TiempoRestante } from "./tiempo-restante";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Únete a tu equipo · Kuorum",
  robots: { index: false, follow: false },
};

// Link de invitación a un equipo. Dinámica: Invitacion llama a io() dentro de
// <Suspense>. Se lee con service_role, pero aquí solo salen datos del equipo:
// nombre, cuántos ya pagaron y la parte de cada quien. Ni alias, ni celulares,
// ni el id de la reservación.
export default function InvitacionPage({ params }: PageProps<"/e/[token]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <Logo className="mx-1 h-5 w-auto self-start" />
      <Suspense fallback={<Esqueleto />}>
        <Invitacion params={params} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-4 flex flex-col gap-3" aria-hidden>
      <div className="h-64 animate-pulse rounded-3xl bg-tinta/10" />
      <div className="h-72 animate-pulse rounded-3xl bg-tinta/5" />
    </div>
  );
}

type Fila = {
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  team_name: string;
  payment_mode: "todo" | "dividido";
  expected_members: number;
  total_cents: number;
  offer: { name: string; slug: string } | null;
  members: { payment_status: string }[];
};

type Motivo = "no_existe" | "vencido" | "completo" | "confirmado" | "todo_yo";

async function Invitacion({ params }: Pick<PageProps<"/e/[token]">, "params">) {
  const token = esquemaToken.safeParse((await params).token);
  if (!token.success) return <LinkNoValido motivo="no_existe" />;

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select(
      "status, expires_at, team_name, payment_mode, expected_members, total_cents, offer:offers(name, slug), members(payment_status)",
    )
    .eq("invite_token", token.data)
    .eq("kind", "grupo")
    .maybeSingle<Fila>();

  if (error) console.error("[invitación] No se pudo leer el equipo", error.code, error.message);
  if (!data?.offer) return <LinkNoValido motivo="no_existe" />;

  const oferta = data.offer;
  const equipo = data.team_name;
  const integrantes = data.expected_members;
  const otra = { equipo, oferta: oferta.name, slug: oferta.slug, integrantes };

  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();
  if (data.payment_mode === "todo") return <LinkNoValido motivo="todo_yo" {...otra} />;
  if (data.status === "confirmado") return <LinkNoValido motivo="confirmado" {...otra} />;
  if (data.status !== "apartado" || !data.expires_at || new Date(data.expires_at).getTime() <= ahora) {
    return <LinkNoValido motivo="vencido" {...otra} />;
  }
  if (data.members.length >= integrantes) return <LinkNoValido motivo="completo" {...otra} />;

  const pagados = data.members.filter((m) => m.payment_status === "pagado").length;
  const libres = integrantes - data.members.length;
  const parte = pesos(Math.floor(data.total_cents / integrantes));
  const porcentaje = Math.round((pagados / integrantes) * 100);

  return (
    <>
      <article className="mt-4 rounded-3xl bg-tinta p-6 text-hueso shadow-xl shadow-violeta/10">
        <span className="rounded-full bg-violeta px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
          Te invitaron
        </span>
        <h1 className="mt-4 font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight text-balance">{equipo}</h1>
        <p className="mt-1 text-sm text-hueso/70">{oferta.name}</p>

        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-hueso/10 pt-5">
          <div>
            <p className="text-xs text-hueso/60">A cada quien le toca</p>
            <p className="mt-0.5 font-titulo text-3xl font-bold tracking-tight">{parte}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-hueso/60">Tiempo para pagar</p>
            <p className="mt-0.5">
              <TiempoRestante venceEn={data.expires_at} />
            </p>
          </div>
        </div>
      </article>

      <section className="mt-3 rounded-3xl bg-white p-5">
        <div className="flex items-end justify-between gap-3">
          <p className="text-tinta">
            <span className="font-titulo text-3xl font-bold tracking-tight">
              {pagados} de {integrantes}
            </span>
            <span className="text-base text-tinta/60"> ya pagaron</span>
          </p>
          <span className="shrink-0 rounded-full bg-ambar/15 px-3 py-1 text-xs font-semibold text-amber-700">
            {libres === 1 ? "Queda 1 lugar" : `Quedan ${libres} lugares`}
          </span>
        </div>
        <div
          className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-tinta/10"
          role="progressbar"
          aria-valuenow={porcentaje}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${pagados} de ${integrantes} integrantes ya pagaron`}
        >
          <div className="h-full rounded-full bg-verde" style={{ width: `${porcentaje}%` }} />
        </div>
        <p className="mt-3 text-sm leading-relaxed text-tinta/70">
          Cada integrante paga su parte con su propio cobro CoDi. El lugar del equipo se confirma cuando paguen los{" "}
          {integrantes}.
        </p>
      </section>

      <FormularioUnirse token={token.data} parte={parte} />
    </>
  );
}

const TEXTOS: Record<Motivo, (d: { equipo?: string; integrantes?: number }) => { titulo: string; texto: string }> = {
  no_existe: () => ({
    titulo: "Este link de invitación no existe",
    texto: "Revisa que lo hayas copiado completo o pídele a quien te invitó que te lo vuelva a mandar.",
  }),
  vencido: ({ equipo }) => ({
    titulo: "Este equipo ya no está apartado",
    texto: `Se acabó el tiempo para pagar y el lugar de ${equipo} se liberó. Si todavía hay lugares, el capitán puede apartar otra vez.`,
  }),
  completo: ({ equipo, integrantes }) => ({
    titulo: "Este equipo ya está completo",
    texto: `Ya se unieron los ${integrantes} integrantes de ${equipo}. Si tú eres uno de ellos, vuelve a la pantalla de pago que se abrió cuando te uniste.`,
  }),
  confirmado: ({ equipo }) => ({
    titulo: "¡Este equipo ya está confirmado!",
    texto: `${equipo} ya pagó completo. No hace falta que hagas nada más.`,
  }),
  todo_yo: ({ equipo }) => ({
    titulo: "No necesitas pagar",
    texto: `En ${equipo}, el capitán paga el lugar de todo el equipo.`,
  }),
};

function LinkNoValido({
  motivo,
  equipo,
  oferta,
  slug,
  integrantes,
}: {
  motivo: Motivo;
  equipo?: string;
  oferta?: string;
  slug?: string;
  integrantes?: number;
}) {
  const { titulo, texto } = TEXTOS[motivo]({ equipo, integrantes });
  const bueno = motivo === "confirmado" || motivo === "todo_yo";
  return (
    <>
      <section
        className={`mt-4 rounded-3xl p-6 shadow-xl ${bueno ? "bg-verde text-white shadow-verde/20" : "bg-white text-tinta shadow-tinta/5"}`}
      >
        {oferta ? <p className={`text-sm ${bueno ? "opacity-90" : "text-tinta/60"}`}>{oferta}</p> : null}
        <h1 className="mt-1 font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight" role="status">
          {titulo}
        </h1>
        <p className={`mt-2 text-sm leading-relaxed ${bueno ? "opacity-90" : "text-tinta/70"}`}>{texto}</p>
      </section>
      {slug ? (
        <Link
          href={`/o/${slug}`}
          className="mt-4 flex h-12 items-center justify-center rounded-2xl border border-tinta/15 font-titulo text-base font-semibold text-tinta transition active:scale-[0.98] motion-reduce:transition-none"
        >
          Ver la oferta
        </Link>
      ) : null}
    </>
  );
}
