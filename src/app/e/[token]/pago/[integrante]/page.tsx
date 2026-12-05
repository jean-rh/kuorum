import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import {
  COLUMNAS_EQUIPO,
  Esqueleto,
  PantallaEquipo,
  type IntegranteEquipo,
  type ReservacionEquipo,
} from "@/app/o/[slug]/equipo/[id]/pantalla";
import { Logo } from "@/components/logo";
import { esquemaIdIntegrante, esquemaToken } from "@/lib/apartados/esquema";
import { rutaApartado } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Tu equipo · Kuorum",
  robots: { index: false, follow: false },
};

// Pantalla del equipo para un integrante que se unió con el link de invitación.
// Se llega con el token y el id del integrante (ambos imposibles de adivinar).
// El id de la reservación nunca llega al navegador: el estado se consulta por
// token en /api/e/[token]/equipo. Lo que se ve está en PantallaEquipo, la misma
// que usa el capitán.
export default function PagoIntegrantePage({ params }: PageProps<"/e/[token]/pago/[integrante]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <Logo className="mx-1 h-5 w-auto self-start" />
      <Suspense fallback={<Esqueleto />}>
        <PagoIntegrante params={params} />
      </Suspense>
    </main>
  );
}

type Fila = Omit<ReservacionEquipo, "team_name" | "payment_mode" | "expected_members" | "total_cents"> & {
  id: string;
  team_name: string | null;
  payment_mode: "todo" | "dividido" | null;
  expected_members: number | null;
  total_cents: number | null;
  offer: { slug: string; name: string } | null;
  members: IntegranteEquipo[];
};

async function PagoIntegrante({ params }: Pick<PageProps<"/e/[token]/pago/[integrante]">, "params">) {
  const crudos = await params;
  const token = esquemaToken.safeParse(crudos.token);
  const idIntegrante = esquemaIdIntegrante.safeParse(crudos.integrante);
  if (!token.success || !idIntegrante.success) notFound();

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select(COLUMNAS_EQUIPO)
    .eq("invite_token", token.data)
    .eq("kind", "grupo")
    .maybeSingle<Fila>();

  if (error) console.error("[pago integrante] No se pudo leer el equipo", error.code, error.message);
  const yo = data?.members.find((m) => m.id === idIntegrante.data);
  // Sin celular es una plaza cubierta por alguien más: no tiene pantalla propia.
  if (!data?.offer || !yo?.phone) notFound();
  // El capitán tiene su propia pantalla.
  if (yo.is_captain) redirect(rutaApartado(data.offer.slug, data.id, "grupo"));

  const { team_name, payment_mode, expected_members, total_cents } = data;
  if (!team_name || !payment_mode || !expected_members || !total_cents) notFound();

  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();

  return (
    <PantallaEquipo
      slug={data.offer.slug}
      oferta={data.offer.name}
      reservacion={{ ...data, team_name, payment_mode, expected_members, total_cents, invite_token: token.data }}
      yo={yo}
      llave={yo.id}
      pagoId={yo.id}
      integrante={{ token: token.data, id: yo.id }}
      ahora={ahora}
    />
  );
}
