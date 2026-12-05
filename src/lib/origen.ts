import "server-only";

import { headers } from "next/headers";
import { z } from "zod";

// Origen del sitio (https://dominio) a partir de la petición. Para los enlaces
// de Supabase basta, porque solo acepta redirecciones a URLs de su lista
// permitida; en el QR del comprobante un encabezado manipulado solo afectaría
// a quien lo manda.
export async function origenDelSitio(): Promise<string> {
  const h = await headers();
  const origen = z.url().safeParse(h.get("origin"));
  if (origen.success) return new URL(origen.data).origin;

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocolo}://${host}`;
}
