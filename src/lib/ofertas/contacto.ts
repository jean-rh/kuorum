import "server-only";

import { cache } from "react";
import { createAdminClient } from "@/lib/supabase/admin";

// offers.contacto_whatsapp (0033_whatsapp_organizador.sql) no se puede leer
// con la llave pública: se lee aquí con service_role y de aquí solo sale si
// existe (para mostrar "Escríbele al organizador") o, en /o/[slug]/whatsapp,
// el número para la redirección a wa.me.

type Contacto = { name: string; contacto_whatsapp: string | null };

const leerPorSlug = cache(async (slug: string): Promise<Contacto | null> => {
  const { data, error } = await createAdminClient()
    .from("offers")
    .select("name, contacto_whatsapp")
    .eq("slug", slug)
    .eq("published", true)
    .maybeSingle<Contacto>();
  // 42703: a la base le falta 0033; sin WhatsApp.
  if (error && error.code !== "42703") console.error("[whatsapp] No se pudo leer la oferta", error.code, error.message);
  return data ?? null;
});

// true si la oferta publicada tiene WhatsApp para dudas.
export async function tieneWhatsapp(slug: string): Promise<boolean> {
  return Boolean((await leerPorSlug(slug))?.contacto_whatsapp);
}

// Solo para la redirección: nombre de la oferta y número.
export async function whatsappDeLaOferta(slug: string): Promise<{ oferta: string; numero: string } | null> {
  const o = await leerPorSlug(slug);
  return o?.contacto_whatsapp ? { oferta: o.name, numero: o.contacto_whatsapp } : null;
}
