import "server-only";

import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { TipoOferta } from "./textos";

const esquemaSlug = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

// Solo columnas públicas de la oferta: nada de dueño ni de reservaciones.
export type OfertaPublica = {
  id: string;
  type: TipoOferta;
  name: string;
  description: string | null;
  deadline: string;
  unit_price_cents: number;
  units: number;
  group_size: number;
  min_units: number | null;
  payment_window_minutes: number;
  // Todo o nada: tiempo para pagar al juntarse el mínimo y cuándo se juntó (null = todavía no).
  quorum_payment_minutes: number;
  quorum_reached_at: string | null;
  disponibles: number | null;
  juntados: number | null;
};

// cache(): generateMetadata y la página comparten una sola consulta por petición.
export const obtenerOfertaPublica = cache(async (slugCrudo: string): Promise<OfertaPublica | null> => {
  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return null;

  const supabase = await createClient();
  const { data: o, error } = await supabase
    .from("offers")
    .select("id, type, name, description, deadline, unit_price_cents, units, group_size, min_units, payment_window_minutes, quorum_payment_minutes, quorum_reached_at")
    .eq("slug", slug.data)
    .eq("published", true)
    .maybeSingle();

  if (error) registrar("No se pudo leer la oferta", error.message);
  if (!o) return null;

  const [disponibles, juntados] = await Promise.all([
    supabase.rpc("available_units", { p_offer_id: o.id }),
    o.min_units ? supabase.rpc("committed_units", { p_offer_id: o.id }) : null,
  ]);
  if (disponibles.error) registrar("available_units", disponibles.error.message);
  if (juntados?.error) registrar("committed_units", juntados.error.message);

  return {
    ...o,
    type: o.type as TipoOferta,
    disponibles: typeof disponibles.data === "number" ? disponibles.data : null,
    juntados: typeof juntados?.data === "number" ? juntados.data : null,
  };
});

// Next aborta los fetch al terminar un prerender; eso no es un error real.
function registrar(que: string, mensaje: string) {
  if (!mensaje.includes("During prerendering")) console.error(`[oferta pública] ${que}:`, mensaje);
}
