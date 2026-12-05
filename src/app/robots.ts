import type { MetadataRoute } from "next";
import { absoluta } from "@/lib/sitio";

// Las páginas personales (/e/, /c/, apartados y equipos) no se bloquean aquí:
// llevan noindex, y el buscador necesita poder leerlas para verlo. Además, así
// WhatsApp y Discord siguen armando la vista previa de los links de invitación.
// /o/[slug]/whatsapp sí: solo redirige al chat del organizador.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/panel", "/entrar", "/api/", "/auth/", "/o/*/whatsapp"] },
    sitemap: absoluta("/sitemap.xml"),
  };
}
