import "server-only";

import { cache } from "react";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import type { TipoOferta } from "./textos";

export const esquemaSlug = z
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
  // Máximo de unidades por persona (0019_cantidad.sql); null = sin límite.
  max_per_person: number | null;
  // Solo eventos (0021_fecha_lugar.sql); null en productos, preventas y ofertas anteriores.
  event_starts_at: string | null;
  event_ends_at: string | null;
  location_type: "presencial" | "en_linea" | null;
  venue_name: string | null;
  venue_address: string | null;
  online_platform: string | null;
  payment_window_minutes: number;
  // Todo o nada: tiempo para pagar al juntarse el mínimo y cuándo se juntó (null = todavía no).
  quorum_payment_minutes: number;
  quorum_reached_at: string | null;
  // Precio escalonado (0034_precio_escalonado.sql): null sin escalones o sin la migración.
  tier1_units: number | null;
  tier1_price_cents: number | null;
  tier2_units: number | null;
  tier2_price_cents: number | null;
  // Cuándo se cerró y cobró una oferta con escalones, y a qué precio.
  cierre_cobrado_at: string | null;
  precio_cierre_cents: number | null;
  disponibles: number | null;
  juntados: number | null;
};

const COLUMNAS_EVENTO = "event_starts_at, event_ends_at, location_type, venue_name, venue_address, online_platform";
const COLUMNAS_ESCALONES =
  "tier1_units, tier1_price_cents, tier2_units, tier2_price_cents, cierre_cobrado_at, precio_cierre_cents";
type ColumnaNueva =
  | "tier1_units"
  | "tier1_price_cents"
  | "tier2_units"
  | "tier2_price_cents"
  | "cierre_cobrado_at"
  | "precio_cierre_cents"
  | "max_per_person"
  | "event_starts_at"
  | "event_ends_at"
  | "location_type"
  | "venue_name"
  | "venue_address"
  | "online_platform";

// cache(): generateMetadata y la página comparten una sola consulta por petición.
export const obtenerOfertaPublica = cache(async (slugCrudo: string): Promise<OfertaPublica | null> => {
  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return null;

  const supabase = await createClient();
  const leer = (columnas: string) =>
    supabase
      .from("offers")
      .select(`id, type, name, description, deadline, unit_price_cents, units, group_size, min_units, payment_window_minutes, quorum_payment_minutes, quorum_reached_at${columnas}`)
      .eq("slug", slug.data)
      .eq("published", true)
      .maybeSingle<Omit<OfertaPublica, "disponibles" | "juntados" | ColumnaNueva> & Partial<Pick<OfertaPublica, ColumnaNueva>>>();

  // 42703: a la base todavía le falta 0034_precio_escalonado.sql, 0021_fecha_lugar.sql
  // o 0019_cantidad.sql; se lee sin esas columnas (sin escalones, sin fecha ni
  // lugar, sin máximo por persona).
  let { data: o, error } = await leer(`, max_per_person, ${COLUMNAS_EVENTO}, ${COLUMNAS_ESCALONES}`);
  if (error?.code === "42703") ({ data: o, error } = await leer(`, max_per_person, ${COLUMNAS_EVENTO}`));
  if (error?.code === "42703") ({ data: o, error } = await leer(", max_per_person"));
  if (error?.code === "42703") ({ data: o, error } = await leer(""));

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
    max_per_person: o.max_per_person ?? null,
    tier1_units: o.tier1_units ?? null,
    tier1_price_cents: o.tier1_price_cents ?? null,
    tier2_units: o.tier2_units ?? null,
    tier2_price_cents: o.tier2_price_cents ?? null,
    cierre_cobrado_at: o.cierre_cobrado_at ?? null,
    precio_cierre_cents: o.precio_cierre_cents ?? null,
    event_starts_at: o.event_starts_at ?? null,
    event_ends_at: o.event_ends_at ?? null,
    location_type: o.location_type ?? null,
    venue_name: o.venue_name ?? null,
    venue_address: o.venue_address ?? null,
    online_platform: o.online_platform ?? null,
    disponibles: typeof disponibles.data === "number" ? disponibles.data : null,
    juntados: typeof juntados?.data === "number" ? juntados.data : null,
  };
});

// Next aborta los fetch al terminar un prerender; eso no es un error real.
function registrar(que: string, mensaje: string) {
  if (!mensaje.includes("During prerendering")) console.error(`[oferta pública] ${que}:`, mensaje);
}
