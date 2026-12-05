import { timingSafeEqual } from "node:crypto";
import { cerrarEscalonadasVencidas } from "@/lib/quorum";
import { createAdminClient } from "@/lib/supabase/admin";

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

// Cron diario de Vercel (vercel.json): Supabase gratis pausa el proyecto tras
// 7 días sin actividad, así que una vez al día hacemos una consulta ligera.
// Vercel manda `Authorization: Bearer <CRON_SECRET>`; sin ese secreto (o sin
// CRON_SECRET configurado) responde 401 y no toca la base.
function autorizado(request: Request): boolean {
  const secreto = process.env.CRON_SECRET;
  const recibido = request.headers.get("authorization");
  if (!secreto || !recibido) return false;
  const esperado = Buffer.from(`Bearer ${secreto}`);
  const dado = Buffer.from(recibido);
  return esperado.length === dado.length && timingSafeEqual(esperado, dado);
}

export async function GET(request: Request) {
  if (!autorizado(request)) {
    return Response.json({ error: "no_autorizado" }, { status: 401, headers: SIN_CACHE });
  }

  const { error } = await createAdminClient().from("offers").select("id").limit(1);
  if (error) {
    console.error("[cron mantener-activo] la consulta falló:", error.code, error.message);
    return Response.json({ ok: false }, { status: 503, headers: SIN_CACHE });
  }
  // Respaldo del precio escalonado: si nadie abrió una pantalla de la oferta
  // después de su fecha límite, aquí se cierra y se mandan los cobros.
  const cerradas = await cerrarEscalonadasVencidas();
  return Response.json({ ok: true, cerradas }, { headers: SIN_CACHE });
}
