import { esquemaIdReservacion } from "@/lib/apartados/esquema";
import type { EstadoPublico, RespuestaEstado } from "@/lib/apartados/estado";
import { createAdminClient } from "@/lib/supabase/admin";

// Estado de un apartado para la pantalla de pago, que lo consulta cada 2 s.
// Solo regresa estado, vencimiento y nombre de la oferta: nada personal
// (ni alias, ni celular, ni montos). El id es un uuid imposible de adivinar.
// Solo muestra: quien marca algo como pagado es el webhook firmado de pey.

type Fila = {
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  offer: { name: string } | null;
  members: { payment_status: string; charges: { status: string }[] }[];
};

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(_request: Request, ctx: RouteContext<"/api/apartados/[id]/estado">) {
  const id = esquemaIdReservacion.safeParse((await ctx.params).id);
  if (!id.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });

  const { data, error } = await createAdminClient()
    .from("reservations")
    .select("status, expires_at, offer:offers(name), members(payment_status, charges(status))")
    .eq("id", id.data)
    .maybeSingle<Fila>();

  if (error) {
    console.error("[estado apartado] No se pudo leer la reservación", error.code, error.message);
    return Response.json({ error: "no_disponible" }, { status: 503, headers: SIN_CACHE });
  }
  if (!data?.offer) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });

  const cuerpo: RespuestaEstado = {
    estado: estadoPublico(data),
    vencimiento: data.expires_at,
    oferta: data.offer.name,
  };
  return Response.json(cuerpo, { headers: SIN_CACHE });
}

// Misma prioridad que la página del apartado.
function estadoPublico(r: Fila): EstadoPublico {
  const integrante = r.members[0];
  if (integrante?.payment_status === "reembolso_pendiente") return "revision";
  if (r.status === "confirmado") return "confirmado";
  if (integrante?.charges.some((c) => c.status === "revisar")) return "revision";
  if (r.status === "vencido" || r.status === "cancelado") return "vencido";
  if (!r.expires_at || new Date(r.expires_at).getTime() <= Date.now()) return "vencido";
  return "apartado";
}
