import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { esquemaToken } from "@/lib/apartados/esquema";
import { createAdminClient } from "@/lib/supabase/admin";
import { claseBoton } from "@/components/ui/boton";
import { Etiqueta } from "@/components/ui/etiqueta";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Barra, Pagina } from "@/components/ui/pagina";
import { Tarjeta, TarjetaEstado } from "@/components/ui/tarjeta";
import { formatearPesos as pesos } from "@/lib/ofertas/textos";
import { FormularioUnirse } from "./formulario";
import { TiempoRestante } from "./tiempo-restante";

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
    <Pagina ancho="medio">
      <Suspense fallback={<EsqueletoInvitacion />}>
        <Invitacion params={params} />
      </Suspense>
    </Pagina>
  );
}

function EsqueletoInvitacion() {
  return (
    <Cargando className="mt-4 lg:mx-auto lg:w-full lg:max-w-md">
      <Esqueleto className="h-64" />
      <Esqueleto className="h-36" />
      <Esqueleto className="h-80" />
    </Cargando>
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

  // Desde 1024 px: el equipo a la izquierda y el formulario para unirse a la derecha.
  return (
    <div className="flex flex-col lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
      <div className="flex flex-col">
      <Tarjeta as="article" tono="destacada" relleno="grande" className="mt-4 lg:mt-0 lg:p-8">
        <span className="rounded-full bg-violeta px-3 py-1 text-xs font-semibold tracking-wide text-white uppercase">
          Te invitaron
        </span>
        <h1 className="mt-4 font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance sm:text-[2rem] lg:text-[2.5rem]">
          {equipo}
        </h1>
        <p className="mt-1 text-sm text-hueso/70">{oferta.name}</p>

        <div className="mt-6 grid grid-cols-2 gap-3 border-t border-hueso/10 pt-5">
          <div>
            <p className="text-xs text-hueso/70">A cada quien le toca</p>
            <p className="mt-0.5 font-titulo text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{parte}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-hueso/70">Tiempo para pagar</p>
            <p className="mt-0.5">
              <TiempoRestante venceEn={data.expires_at} />
            </p>
          </div>
        </div>
      </Tarjeta>

      <Tarjeta className="mt-3">
        <div className="flex items-end justify-between gap-3">
          <p className="min-w-0">
            <span className="font-titulo text-3xl font-bold tracking-tight tabular-nums">
              {pagados} de {integrantes}
            </span>
            <span className="text-base text-texto/60"> ya pagaron</span>
          </p>
          <Etiqueta tono="ambar">{libres === 1 ? "Queda 1 lugar" : `Quedan ${libres} lugares`}</Etiqueta>
        </div>
        <Barra
          porcentaje={porcentaje}
          color="bg-verde"
          etiqueta={`${pagados} de ${integrantes} integrantes ya pagaron`}
        />
        <p className="mt-3 text-sm leading-relaxed text-texto/70">
          Cada quien paga su parte desde su celular. El equipo entra cuando paguen los {integrantes}.
        </p>
      </Tarjeta>

      </div>

      <div className="lg:sticky lg:top-8 lg:[&>*:first-child]:mt-0">
        <FormularioUnirse token={token.data} parte={parte} />
      </div>
    </div>
  );
}

const TEXTOS: Record<Motivo, (d: { equipo?: string; integrantes?: number }) => { titulo: string; texto: string }> = {
  no_existe: () => ({
    titulo: "Este link de invitación no existe",
    texto: "Revisa que lo hayas copiado completo o pídele a quien te invitó que te lo vuelva a mandar.",
  }),
  vencido: ({ equipo }) => ({
    titulo: "Este equipo ya no está apartado",
    texto: `Se acabó el tiempo para pagar y el lugar de ${equipo} quedó libre. Si todavía hay lugares, el capitán puede apartar otra vez.`,
  }),
  completo: ({ equipo, integrantes }) => ({
    titulo: "Este equipo ya está completo",
    texto: `Ya se unieron los ${integrantes} integrantes de ${equipo}. Si eres parte del equipo, vuelve a la pantalla de pago que se abrió al unirte.`,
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
    <div className="flex flex-col lg:mx-auto lg:w-full lg:max-w-md">
      {bueno ? (
        <TarjetaEstado tono="verde" titulo={titulo}>
          {oferta ? <p className="font-medium">{oferta}</p> : null}
          <p className={oferta ? "mt-1" : ""}>{texto}</p>
        </TarjetaEstado>
      ) : (
        <Tarjeta relleno="grande" className="mt-4">
          {oferta ? <p className="text-sm text-texto/60">{oferta}</p> : null}
          <h1 className="mt-1 font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance" role="status">
            {titulo}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-texto/70">{texto}</p>
        </Tarjeta>
      )}
      {slug ? (
        <Link href={`/o/${slug}`} className={claseBoton({ variante: "secundario", ancho: true, className: "mt-4" })}>
          Ver la oferta
        </Link>
      ) : (
        <Link href="/" className={claseBoton({ variante: "secundario", ancho: true, className: "mt-4" })}>
          Ir al inicio
        </Link>
      )}
    </div>
  );
}
