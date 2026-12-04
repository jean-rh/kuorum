import { esquemaToken } from "@/lib/apartados/esquema";
import { SIN_CACHE, consultarEstado, responder } from "@/lib/apartados/consulta";

// Estado del equipo para la pantalla de pago de un integrante, por el token de
// invitación (el integrante no conoce el id de la reservación). Mismo cuerpo
// que /api/apartados/[id]/estado: nada personal.
export async function GET(_request: Request, ctx: RouteContext<"/api/e/[token]/estado">) {
  const token = esquemaToken.safeParse((await ctx.params).token);
  if (!token.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });
  return responder(await consultarEstado({ token: token.data }));
}
