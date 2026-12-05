"use server";

import { refresh } from "next/cache";
import { esquemaIdOferta } from "@/lib/panel/datos";
import { esquemaWhatsapp } from "@/lib/ofertas/whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type EstadoWhatsapp = { ok?: boolean; error?: string; valor?: string };

// "Tu WhatsApp para dudas" de una oferta ya creada. El organizador no escribe
// en offers con su sesión (0024_ofertas_servidor.sql): se valida con zod y se
// actualiza con service_role solo si la oferta es del usuario de la sesión
// (owner_id de getClaims, que verifica la firma del token).
export async function guardarWhatsapp(_anterior: EstadoWhatsapp, formulario: FormData): Promise<EstadoWhatsapp> {
  const crudo = formulario.get("whatsapp");
  const valor = typeof crudo === "string" ? crudo : "";
  const id = esquemaIdOferta.safeParse(formulario.get("oferta"));
  const numero = esquemaWhatsapp.safeParse(valor);
  if (!id.success) return { error: "No encontramos esa oferta.", valor };
  if (!numero.success) return { error: numero.error.issues[0]?.message ?? "Revisa el número.", valor };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) return { error: "Tu sesión terminó. Vuelve a entrar.", valor };

  const { data: fila, error } = await createAdminClient()
    .from("offers")
    .update({ contacto_whatsapp: numero.data })
    .eq("id", id.data)
    .eq("owner_id", duenoId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[panel] No se pudo guardar el WhatsApp", error.code, error.message);
    return { error: "No pudimos guardarlo. Inténtalo de nuevo.", valor };
  }
  if (!fila) return { error: "No encontramos esa oferta.", valor };

  refresh();
  return { ok: true, valor: numero.data ?? "" };
}
