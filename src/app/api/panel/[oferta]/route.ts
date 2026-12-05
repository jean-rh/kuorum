import { cargarDetalle, cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

// Detalle de una oferta para el panel, que lo consulta cada 5 s. Solo para el
// dueño: con otra sesión (o sin sesión) responde 404, sin revelar si existe.
// Los celulares van enmascarados (últimos 4 dígitos).
export async function GET(_request: Request, ctx: RouteContext<"/api/panel/[oferta]">) {
  const id = esquemaIdOferta.safeParse((await ctx.params).oferta);
  if (!id.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) return Response.json({ error: "sin_sesion" }, { status: 401, headers: SIN_CACHE });

  if (!(await cargarOfertaPropia(supabase, id.data, duenoId))) {
    return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });
  }

  const resultado = await cargarDetalle(supabase, id.data);
  if (!resultado.ok) return Response.json({ error: "no_disponible" }, { status: 503, headers: SIN_CACHE });
  return Response.json(resultado.detalle, { headers: SIN_CACHE });
}
