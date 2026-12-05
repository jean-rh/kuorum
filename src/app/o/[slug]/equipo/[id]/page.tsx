import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { esquemaIdReservacion, esquemaSlug } from "@/lib/apartados/esquema";
import { rutaApartado } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";
import { COLUMNAS_EQUIPO, Esqueleto, PantallaEquipo, type IntegranteEquipo, type ReservacionEquipo } from "./pantalla";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Tu equipo · Kuorum",
  robots: { index: false, follow: false },
};

// Pantalla del capitán después de apartar para su equipo. Dinámica: Equipo
// llama a io() dentro de <Suspense>. Lo que se ve está en PantallaEquipo, la
// misma que usan los integrantes.
export default function EquipoPage({ params }: PageProps<"/o/[slug]/equipo/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <Logo className="mx-1 h-5 w-auto self-start" />
      <Suspense fallback={<Esqueleto />}>
        <Equipo params={params} />
      </Suspense>
    </main>
  );
}

type Fila = Omit<ReservacionEquipo, "team_name" | "payment_mode" | "expected_members" | "total_cents" | "invite_token"> & {
  id: string;
  kind: "individual" | "grupo";
  team_name: string | null;
  payment_mode: "todo" | "dividido" | null;
  expected_members: number | null;
  total_cents: number | null;
  invite_token: string | null;
  offer: { slug: string; name: string } | null;
  members: IntegranteEquipo[];
};

async function Equipo({ params }: Pick<PageProps<"/o/[slug]/equipo/[id]">, "params">) {
  const crudos = await params;
  const slug = esquemaSlug.safeParse(crudos.slug);
  const id = esquemaIdReservacion.safeParse(crudos.id);
  if (!slug.success || !id.success) notFound();

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select(COLUMNAS_EQUIPO)
    .eq("id", id.data)
    .maybeSingle<Fila>();

  if (error) console.error("[equipo] No se pudo leer la reservación", error.code, error.message);
  if (!data || data.offer?.slug !== slug.data) notFound();
  if (data.kind !== "grupo") redirect(rutaApartado(slug.data, data.id, "individual"));

  const capitan = data.members.find((m) => m.is_captain);
  const { team_name, payment_mode, expected_members, total_cents, invite_token } = data;
  if (!capitan || !team_name || !payment_mode || !expected_members || !total_cents || !invite_token) notFound();

  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();

  return (
    <PantallaEquipo
      slug={slug.data}
      oferta={data.offer.name}
      reservacion={{ ...data, team_name, payment_mode, expected_members, total_cents, invite_token }}
      yo={capitan}
      llave={data.id}
      pagoId={data.id}
      ahora={ahora}
    />
  );
}
