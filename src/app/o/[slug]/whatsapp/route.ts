import { esquemaSlug } from "@/lib/apartados/esquema";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { whatsappDeLaOferta } from "@/lib/ofertas/contacto";
import { enlaceWhatsapp, esquemaFolioDuda, mensajeDuda } from "@/lib/ofertas/whatsapp";

const ENCABEZADOS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };

// "Escríbele al organizador": redirige a WhatsApp con el mensaje listo. El
// número del organizador (0033_whatsapp_organizador.sql) solo sale aquí, en la
// redirección: nunca va en el HTML, el JSON-LD ni una API pública. ?folio= es
// opcional y solo se usa en el texto ("mi folio es K-…").
export async function GET(request: Request, ctx: RouteContext<"/o/[slug]/whatsapp">) {
  const slug = esquemaSlug.safeParse((await ctx.params).slug);
  if (!slug.success) return new Response("No encontrado", { status: 404, headers: ENCABEZADOS });

  // Que nadie junte los números de todas las ofertas a fuerza de peticiones.
  if (!(await dentroDelLimite("whatsapp"))) {
    return new Response(MENSAJE_LIMITE, { status: 429, headers: { ...ENCABEZADOS, "Content-Type": "text/plain; charset=utf-8" } });
  }

  const contacto = await whatsappDeLaOferta(slug.data);
  if (!contacto) return Response.redirect(new URL(`/o/${slug.data}`, request.url), 303);

  const folio = esquemaFolioDuda.safeParse(new URL(request.url).searchParams.get("folio") ?? "");
  const destino = enlaceWhatsapp(contacto.numero, mensajeDuda(contacto.oferta, folio.success ? folio.data : null));
  return new Response(null, { status: 303, headers: { ...ENCABEZADOS, Location: destino } });
}
