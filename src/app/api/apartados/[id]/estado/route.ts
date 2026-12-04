import { esquemaIdReservacion } from "@/lib/apartados/esquema";
import { SIN_CACHE, consultarEstado, responder } from "@/lib/apartados/consulta";

// Estado de un apartado para la pantalla de pago, que lo consulta cada 2 s.
// Solo regresa estado, vencimiento, nombre de la oferta y cuántos integrantes
// ya pagaron: nada personal. El id es un uuid imposible de adivinar.
export async function GET(_request: Request, ctx: RouteContext<"/api/apartados/[id]/estado">) {
  const id = esquemaIdReservacion.safeParse((await ctx.params).id);
  if (!id.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });
  return responder(await consultarEstado({ id: id.data }));
}
