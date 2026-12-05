import { cargarEnVivo, cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

// Pantalla grande (/o/[slug]/en-vivo), que lo consulta cada 3 s. Solo el
// dueño: con otra sesión (o sin sesión) responde 404, sin revelar si existe.
// Solo alias, nombres de equipo y conteos: nunca celulares, montos ni folios.
export async function GET(_request: Request, ctx: RouteContext<"/api/panel/[oferta]/en-vivo">) {
  const id = esquemaIdOferta.safeParse((await ctx.params).oferta);
  if (!id.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) return Response.json({ error: "sin_sesion" }, { status: 401, headers: SIN_CACHE });

  const oferta = await cargarOfertaPropia(id.data, duenoId);
  if (!oferta) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });

  const enVivo = await cargarEnVivo(supabase, oferta);
  if (!enVivo) return Response.json({ error: "no_disponible" }, { status: 503, headers: SIN_CACHE });
  return Response.json(enVivo, { headers: SIN_CACHE });
}
