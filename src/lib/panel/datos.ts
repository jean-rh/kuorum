import "server-only";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import type { ApartadoPanel, DetalleOferta, MetricasOferta, PagoPorAtender } from "./tipos";

// Lecturas del panel. Con el cliente de la sesión (llave anon + cookies): las
// funciones de 0016_panel.sql filtran por auth.uid(), así que un organizador
// solo recibe lo de sus propias ofertas. La excepción es cargarOfertaPropia.

type ClienteSupabase = Awaited<ReturnType<typeof createClient>>;

export const esquemaIdOferta = z.uuid();

const SIN_METRICAS: MetricasOferta = {
  confirmados: 0,
  esperando: 0,
  cobrado_cents: 0,
  promedio_segundos: null,
  pagos_medidos: 0,
};

// La oferta, solo si es del usuario. El navegador no puede leer owner_id
// (0026_columnas_publicas.sql) y RLS también deja leer las publicadas de otros,
// así que el dueño se revisa aquí con service_role. duenoId sale de getClaims,
// que verifica la firma del token: nunca viene del navegador.
export async function cargarOfertaPropia(ofertaId: string, duenoId: string) {
  const { data, error } = await createAdminClient()
    .from("offers")
    .select("id, slug, type, name, deadline, units, group_size, min_units, unit_price_cents")
    .eq("id", ofertaId)
    .eq("owner_id", duenoId)
    .maybeSingle();
  if (error) console.error("[panel] No se pudo leer la oferta", error.code, error.message);
  return data;
}

type FilaComprobante = { reservacion: string; alias: string; num_ref: string; codigo: string | null };

export async function cargarDetalle(
  supabase: ClienteSupabase,
  ofertaId: string,
): Promise<{ ok: true; detalle: DetalleOferta } | { ok: false }> {
  const [metricas, apartados, pagos, comprobantes] = await Promise.all([
    supabase.rpc("mis_metricas_oferta", { p_offer_id: ofertaId }).maybeSingle<MetricasOferta>(),
    supabase.rpc("mis_apartados", { p_offer_id: ofertaId }),
    supabase.rpc("mis_pagos_por_atender", { p_offer_id: ofertaId }),
    supabase.rpc("mis_comprobantes", { p_offer_id: ofertaId }),
  ]);
  // Sin mis_comprobantes (0018 sin correr) el panel sigue: solo sin enlaces y
  // con el buscador limitado al folio que ya trae cada fila.
  if (comprobantes.error) {
    console.error("[panel] No se pudieron leer los comprobantes", comprobantes.error.code, comprobantes.error.message);
  }
  const porReservacion = new Map<string, Pick<ApartadoPanel, "folios" | "comprobantes">>();
  for (const c of (comprobantes.data as FilaComprobante[] | null) ?? []) {
    const r = porReservacion.get(c.reservacion) ?? { folios: [], comprobantes: [] };
    r.folios.push(c.num_ref);
    if (c.codigo) r.comprobantes.push({ alias: c.alias, num_ref: c.num_ref, codigo: c.codigo });
    porReservacion.set(c.reservacion, r);
  }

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
      apartados: ((apartados.data as Omit<ApartadoPanel, "folios" | "comprobantes">[] | null) ?? []).map((a) => {
        const extra = porReservacion.get(a.id);
        return {
          ...a,
          monto_cents: Number(a.monto_cents),
          cantidad: Number(a.cantidad ?? 1),
          folios: extra?.folios ?? (a.num_ref ? [a.num_ref] : []),
          comprobantes: extra?.comprobantes ?? [],
        };
      }),
      pagos: (pagos.data as PagoPorAtender[] | null) ?? [],
    },
  };
}
