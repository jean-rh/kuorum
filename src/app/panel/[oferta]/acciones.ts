"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { cerrarEscalonada, generarCobrosQuorum } from "@/lib/quorum";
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

export type ResultadoCierre = { ok: true; cobros: number; precio: number } | { ok: false; error: string };

// "Cerrar y cobrar ahora" (precio escalonado, 0034_precio_escalonado.sql). Solo
// el dueño (sesión verificada con getClaims y filtro por owner_id). El monto
// nunca viene del navegador: cerrar_escalonada lo calcula con la oferta
// bloqueada y escribe cierre_cobrado_at una sola vez, así que un segundo clic
// (o dos pestañas) no cobra dos veces. Los cobros salen después de responder.
export async function cerrarYCobrarAhora(ofertaCruda: unknown): Promise<ResultadoCierre> {
  const id = esquemaIdOferta.safeParse(ofertaCruda);
  if (!id.success) return { ok: false, error: "No encontramos esa oferta." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };
  if (!(await cargarOfertaPropia(id.data, duenoId))) return { ok: false, error: "No encontramos esa oferta." };

  const cierre = await cerrarEscalonada(id.data, { anticipado: true });
  if (!cierre) {
    return { ok: false, error: "Esta oferta ya se cerró o todavía no junta el mínimo. Actualiza la página." };
  }

  const ofertaId = id.data;
  after(() => generarCobrosQuorum(ofertaId));
  refresh();
  return { ok: true, cobros: cierre.cobros, precio: cierre.precioCentavos };
}
