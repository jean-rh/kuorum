import { esquemaToken } from "@/lib/apartados/esquema";
import { SIN_CACHE } from "@/lib/apartados/consulta";
import { consultarEspera } from "@/lib/espera";

// Estado de la pantalla de lista de espera, que lo consulta cada 3 s: lugar en
// la fila, si ya le tocó lugar y hasta cuándo. Consultar también mueve la fila
// (0032_lista_espera.sql). Nunca crea cobros: eso solo pasa al tocar "Pagar".
export async function GET(_request: Request, ctx: RouteContext<"/api/espera/[token]">) {
  const token = esquemaToken.safeParse((await ctx.params).token);
  if (!token.success) return Response.json({ error: "no_encontrado" }, { status: 404, headers: SIN_CACHE });
  const resultado = await consultarEspera(token.data);
  if (resultado.ok) return Response.json(resultado.espera, { headers: SIN_CACHE });
  return Response.json(
    { error: resultado.error },
    { status: resultado.error === "no_encontrado" ? 404 : 503, headers: SIN_CACHE },
  );
}
