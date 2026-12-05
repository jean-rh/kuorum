import { archivoIcs, nombreArchivoIcs } from "@/lib/calendario";
import { esquemaCodigoComprobante } from "@/lib/comprobante";
import { eventoDelComprobante } from "@/lib/comprobante/calendario";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";

const ENCABEZADOS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
const texto = (cuerpo: string, status: number) =>
  new Response(cuerpo, { status, headers: { ...ENCABEZADOS, "Content-Type": "text/plain; charset=utf-8" } });

// "Agregar a mi calendario": descarga el .ics del evento de un comprobante
// válido (src/lib/comprobante/calendario.ts). Sin fecha de evento, 404.
export async function GET(_request: Request, ctx: RouteContext<"/c/[codigo]/calendario">) {
  const codigo = esquemaCodigoComprobante.safeParse((await ctx.params).codigo);
  if (!codigo.success) return texto("No encontrado", 404);

  // Mismo límite que abrir /c/[codigo].
  if (!(await dentroDelLimite("comprobante"))) return texto(MENSAJE_LIMITE, 429);

  const evento = await eventoDelComprobante(codigo.data);
  if (!evento) return texto("No encontrado", 404);

  return new Response(archivoIcs(evento), {
    headers: {
      ...ENCABEZADOS,
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombreArchivoIcs(evento.folio)}"`,
    },
  });
}
