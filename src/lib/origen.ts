import "server-only";

import { headers } from "next/headers";
import { z } from "zod";

// Origen del sitio (https://dominio) a partir de la petición. Solo para el
// enlace mágico de /entrar: ahí basta, porque Supabase solo acepta
// redirecciones a URLs de su lista permitida, y así el enlace regresa al mismo
// dominio desde donde se pidió (producción, preview o localhost). Para todo lo
// demás (QR del comprobante, SEO) usa absoluta() de src/lib/sitio.ts, que no
// depende de encabezados que manda el cliente.
export async function origenDelSitio(): Promise<string> {
  const h = await headers();
  const origen = z.url().safeParse(h.get("origin"));
  if (origen.success) return new URL(origen.data).origin;

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocolo}://${host}`;
}
