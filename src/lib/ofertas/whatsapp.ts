import { z } from "zod";

// WhatsApp del organizador para dudas (offers.contacto_whatsapp,
// 0033_whatsapp_organizador.sql). El número solo se usa en el enlace a wa.me
// que arma el servidor en /o/[slug]/whatsapp: nunca llega a la página como
// texto, ni al JSON-LD, ni a una API pública.

// Acepta "55 1234 5678", "55-1234-5678", "(55) 1234 5678" o "+52 55 1234 5678";
// se guarda con 10 dígitos. Vacío = sin WhatsApp (null).
export const esquemaWhatsapp = z
  .string()
  .max(30, "Escribe tu WhatsApp con 10 dígitos, por ejemplo 55 1234 5678.")
  .transform((v) => v.replace(/[\s\-().]/g, "").replace(/^(\+52|0052)(?=\d{10}$)/, ""))
  .pipe(
    z
      .string()
      .regex(/^(\d{10})?$/, "Escribe tu WhatsApp con 10 dígitos, por ejemplo 55 1234 5678.")
      .transform((v) => v || null),
  );

// Folio del comprobante: numRef de 1 a 7 dígitos ("K-0001234", "0001234" o "1234").
export const esquemaFolioDuda = z
  .string()
  .trim()
  .regex(/^(K-)?\d{1,7}$/i)
  .transform((v) => `K-${v.replace(/^K-/i, "").padStart(7, "0")}`);

export function mensajeDuda(oferta: string, folio: string | null): string {
  return `Hola, tengo una duda sobre ${oferta}${folio ? `, mi folio es ${folio}` : ""}.`;
}

// México: código de país 52 + 10 dígitos.
export function enlaceWhatsapp(numero: string, texto: string): string {
  return `https://wa.me/52${numero}?text=${encodeURIComponent(texto)}`;
}

// Ruta interna que redirige a WhatsApp. El folio es solo para el mensaje.
export function rutaDuda(slug: string, folio?: string | null): string {
  return `/o/${slug}/whatsapp${folio ? `?folio=${encodeURIComponent(folio)}` : ""}`;
}
