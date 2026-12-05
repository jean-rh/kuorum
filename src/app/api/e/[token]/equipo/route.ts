import { esquemaToken } from "@/lib/apartados/esquema";
import { SIN_CACHE, consultarEquipo, responder } from "@/lib/apartados/consulta";

// Estado del equipo para su pantalla (capitán e integrantes), que lo consulta
// cada 2 s. Solo regresa estado, vencimiento, conteos y, por plaza, iniciales y
// si falta unirse, ya se unió o ya pagó. Nunca alias completos ni celulares.
// El token (64 hex aleatorios) es el mismo del link de invitación.
export async function GET(_request: Request, ctx: RouteContext<"/api/e/[token]/equipo">) {
  const token = esquemaToken.safeParse((await ctx.params).token);
  if (!token.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });
  return responder(await consultarEquipo(token.data));
}
