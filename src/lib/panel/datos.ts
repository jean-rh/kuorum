import "server-only";

import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";
import type { ApartadoPanel, DetalleOferta, MetricasOferta, PagoPorAtender } from "./tipos";

// Lecturas del panel. Siempre con el cliente de la sesión (llave anon +
// cookies): las funciones de 0016_panel.sql filtran por auth.uid(), así que un
// organizador solo recibe lo de sus propias ofertas.

type ClienteSupabase = Awaited<ReturnType<typeof createClient>>;

export const esquemaIdOferta = z.uuid();

const SIN_METRICAS: MetricasOferta = {
  confirmados: 0,
  esperando: 0,
  cobrado_cents: 0,
  promedio_segundos: null,
  pagos_medidos: 0,
};

// La oferta, solo si es del usuario. RLS también deja leer las publicadas de
// otros: por eso se filtra por dueño.
export async function cargarOfertaPropia(supabase: ClienteSupabase, ofertaId: string, duenoId: string) {
  const { data, error } = await supabase
    .from("offers")
    .select("id, slug, type, name, deadline, units, group_size, min_units, unit_price_cents")
    .eq("id", ofertaId)
    .eq("owner_id", duenoId)
    .maybeSingle();
  if (error) console.error("[panel] No se pudo leer la oferta", error.code, error.message);
  return data;
}

export async function cargarDetalle(
  supabase: ClienteSupabase,
  ofertaId: string,
): Promise<{ ok: true; detalle: DetalleOferta } | { ok: false }> {
  const [metricas, apartados, pagos] = await Promise.all([
    supabase.rpc("mis_metricas_oferta", { p_offer_id: ofertaId }).maybeSingle<MetricasOferta>(),
    supabase.rpc("mis_apartados", { p_offer_id: ofertaId }),
    supabase.rpc("mis_pagos_por_atender", { p_offer_id: ofertaId }),
  ]);

  for (const [que, r] of [
    ["métricas", metricas],
    ["apartados", apartados],
    ["pagos por atender", pagos],
  ] as const) {
    if (r.error) console.error(`[panel] No se pudieron leer ${que}`, r.error.code, r.error.message);
  }
  if (metricas.error || apartados.error || pagos.error) return { ok: false };

  const m = metricas.data ?? SIN_METRICAS;
  return {
    ok: true,
    detalle: {
      metricas: {
        confirmados: Number(m.confirmados),
        esperando: Number(m.esperando),
        cobrado_cents: Number(m.cobrado_cents),
        promedio_segundos: m.promedio_segundos === null ? null : Number(m.promedio_segundos),
        pagos_medidos: Number(m.pagos_medidos),
      },
      apartados: ((apartados.data as ApartadoPanel[] | null) ?? []).map((a) => ({
        ...a,
        monto_cents: Number(a.monto_cents),
      })),
      pagos: (pagos.data as PagoPorAtender[] | null) ?? [],
    },
  };
}
