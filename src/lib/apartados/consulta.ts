import "server-only";

import { resumirEquipo } from "@/lib/apartados/equipo";
import type { EstadoPublico, RespuestaEquipo, RespuestaEstado } from "@/lib/apartados/estado";
import { createAdminClient } from "@/lib/supabase/admin";

// Estado público de un apartado, buscado por su id (pantalla del capitán o del
// apartado individual) o por el token de invitación (pantalla de un integrante,
// que nunca recibe el id de la reservación). Nada personal: ni alias, ni
// celulares, ni montos. Solo muestra: quien marca algo como pagado es el
// webhook firmado de pey.

type Fila = {
  id: string;
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  offer: { name: string; deadline: string } | null;
  members: { payment_status: string; charges: { status: string }[] }[];
};

export type ResultadoConsulta = { ok: true; cuerpo: RespuestaEstado } | { ok: false; error: "no_encontrado" | "no_disponible" };

export async function consultarEstado(filtro: { id: string } | { token: string }): Promise<ResultadoConsulta> {
  const admin = createAdminClient();
  const consulta = admin
    .from("reservations")
    .select("id, status, expires_at, offer:offers(name, deadline), members(payment_status, charges!charges_member_id_fkey(status))");
  const { data, error } = await ("id" in filtro
    ? consulta.eq("id", filtro.id)
    : consulta.eq("invite_token", filtro.token).eq("kind", "grupo")
  ).maybeSingle<Fila>();

  if (error) {
    console.error("[estado apartado] No se pudo leer la reservación", error.code, error.message);
    return { ok: false, error: "no_disponible" };
  }
  if (!data?.offer) return { ok: false, error: "no_encontrado" };

  const estado = estadoPublico(data);

  // Ya venció pero sigue 'apartado' en la base: se marca 'vencido' ahí, con
  // now() de la base (0012_confirmar_equipos.sql; si es un equipo, quienes ya
  // pagaron quedan en reembolso_pendiente). El lugar ya estaba libre de todos modos:
  // los conteos solo usan apartados con expires_at > now().
  if (estado === "vencido" && data.status === "apartado") {
    const { error: e } = await admin.rpc("vencer_apartados", { p_reservacion_id: data.id });
    if (e) console.error("[estado apartado] No se pudo marcar como vencido", e.code, e.message);
  }

  return {
    ok: true,
    cuerpo: {
      estado,
      vencimiento: data.expires_at,
      oferta: data.offer.name,
      pagados: data.members.filter((m) => m.payment_status === "pagado").length,
    },
  };
}

// Misma prioridad que la página del apartado.
function estadoPublico(r: Fila): EstadoPublico {
  if (r.members.some((m) => m.payment_status === "reembolso_pendiente")) return "revision";
  if (r.status === "confirmado") return "confirmado";
  if (r.members.some((m) => m.charges.some((c) => c.status === "revisar"))) return "revision";
  if (r.status === "vencido" || r.status === "cancelado") return "vencido";
  // Todo o nada: sigue apuntado mientras no pase la fecha límite (si pasa sin
  // mínimo, la página lo muestra como cancelado).
  if (r.status === "comprometido") {
    return r.offer && new Date(r.offer.deadline).getTime() > Date.now() ? "comprometido" : "vencido";
  }
  if (!r.expires_at || new Date(r.expires_at).getTime() <= Date.now()) return "vencido";
  return "apartado";
}

export const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

type FilaEquipo = {
  id: string;
  status: Fila["status"];
  expires_at: string | null;
  payment_mode: "todo" | "dividido" | null;
  expected_members: number | null;
  members: {
    id: string;
    alias: string;
    phone: string | null;
    payment_status: string;
    is_captain: boolean;
    created_at: string;
    payer_member_id: string | null;
    charges: { status: string; payer_member_id: string | null }[];
  }[];
};

export type ResultadoEquipo =
  | { ok: true; cuerpo: RespuestaEquipo }
  | { ok: false; error: "no_encontrado" | "no_disponible" };

// Estado del equipo para la barra del quórum, por el token de invitación (lo
// usan el capitán y los integrantes). Solo iniciales, estados, conteos y el
// alias de quien cubre una plaza: los celulares nunca salen de aquí.
export async function consultarEquipo(token: string): Promise<ResultadoEquipo> {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("reservations")
    .select("id, status, expires_at, payment_mode, expected_members, members(id, alias, phone, payment_status, is_captain, created_at, payer_member_id, charges!charges_member_id_fkey(status, payer_member_id))")
    .eq("invite_token", token)
    .eq("kind", "grupo")
    .maybeSingle<FilaEquipo>();

  if (error) {
    console.error("[estado equipo] No se pudo leer el equipo", error.code, error.message);
    return { ok: false, error: "no_disponible" };
  }
  if (!data || !data.payment_mode || !data.expected_members) return { ok: false, error: "no_encontrado" };

  const expirado =
    data.status === "apartado" && (!data.expires_at || new Date(data.expires_at).getTime() <= Date.now());

  // Se marca 'vencido' con now() de la base; quienes ya pagaron quedan en
  // reembolso_pendiente (0012_confirmar_equipos.sql).
  if (expirado) {
    const { error: e } = await admin.rpc("vencer_apartados", { p_reservacion_id: data.id });
    if (e) console.error("[estado equipo] No se pudo marcar como vencido", e.code, e.message);
  }

  const estado: EstadoPublico =
    data.status === "confirmado"
      ? "confirmado"
      : data.status !== "apartado" || expirado || data.members.some((m) => m.payment_status === "reembolso_pendiente")
        ? "vencido"
        : "apartado";

  return {
    ok: true,
    cuerpo: {
      estado,
      vencimiento: data.expires_at,
      pagados: data.members.filter((m) => m.payment_status === "pagado").length,
      equipo: resumirEquipo({
        payment_mode: data.payment_mode,
        expected_members: data.expected_members,
        members: data.members,
      }),
    },
  };
}

export function responder(resultado: ResultadoConsulta | ResultadoEquipo): Response {
  if (resultado.ok) return Response.json(resultado.cuerpo, { headers: SIN_CACHE });
  return Response.json(
    { error: resultado.error },
    { status: resultado.error === "no_encontrado" ? 404 : 503, headers: SIN_CACHE },
  );
}
