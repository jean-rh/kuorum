import "server-only";

import { z } from "zod";
import { escalonesDe, precioVigente } from "@/lib/ofertas/escalones";
import { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";
import type {
  AlertasOferta,
  ApartadoPanel,
  DetalleOferta,
  EnVivo,
  MetricasOferta,
  PagoPorAtender,
  PersonaEnVivo,
} from "./tipos";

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
    .select("id, slug, type, name, deadline, units, group_size, min_units, unit_price_cents, quorum_reached_at, published")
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
  const [metricas, apartados, pagos, comprobantes, alertas, entradas, listaEspera, avance] = await Promise.all([
    supabase.rpc("mis_metricas_oferta", { p_offer_id: ofertaId }).maybeSingle<MetricasOferta>(),
    supabase.rpc("mis_apartados", { p_offer_id: ofertaId }),
    supabase.rpc("mis_pagos_por_atender", { p_offer_id: ofertaId }),
    supabase.rpc("mis_comprobantes", { p_offer_id: ofertaId }),
    cargarAlertas(supabase, ofertaId),
    cargarEntradas(supabase, ofertaId),
    cargarListaEspera(supabase, ofertaId),
    cargarAvance(supabase, ofertaId),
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
      cobrosFallidos: alertas?.[0]?.cobros_fallidos ?? 0,
      pagosNoDisponibles: alertas?.[0]?.pagos_no_disponibles ?? 0,
      entradas,
      listaEspera,
      avance,
    },
  };
}

// Para "Compartir avance": lo mismo que muestra la página pública (unidades
// disponibles y, en Todo o nada, cuántos se apuntaron). null si falla.
async function cargarAvance(supabase: ClienteSupabase, ofertaId: string): Promise<DetalleOferta["avance"]> {
  const [disponibles, juntados] = await Promise.all([
    supabase.rpc("available_units", { p_offer_id: ofertaId }),
    supabase.rpc("committed_units", { p_offer_id: ofertaId }),
  ]);
  if (disponibles.error) console.error("[panel] available_units", disponibles.error.code, disponibles.error.message);
  return {
    disponibles: typeof disponibles.data === "number" ? disponibles.data : null,
    juntados: typeof juntados.data === "number" ? juntados.data : null,
  };
}

// "Tu WhatsApp para dudas" (0033_whatsapp_organizador.sql), solo del dueño.
// disponible = false si a la base le falta la migración (no se muestra el campo).
export async function cargarWhatsappPropio(
  ofertaId: string,
  duenoId: string,
): Promise<{ disponible: boolean; numero: string | null }> {
  const { data, error } = await createAdminClient()
    .from("offers")
    .select("contacto_whatsapp")
    .eq("id", ofertaId)
    .eq("owner_id", duenoId)
    .maybeSingle<{ contacto_whatsapp: string | null }>();
  if (error) {
    if (error.code !== "42703") console.error("[panel] No se pudo leer el WhatsApp", error.code, error.message);
    return { disponible: false, numero: null };
  }
  return { disponible: true, numero: data?.contacto_whatsapp ?? null };
}

// Alertas por oferta (cobros fallidos y pagos en revisión o por devolver) de
// mis_alertas, que filtra por auth.uid(). null si no se pudieron leer: el panel
// sigue sin el aviso de cobros fallidos (o con la base anterior a 0029).
export async function cargarAlertas(supabase: ClienteSupabase, ofertaId?: string): Promise<AlertasOferta[] | null> {
  const { data, error } = await supabase.rpc("mis_alertas", ofertaId ? { p_offer_id: ofertaId } : {});
  if (error) {
    if (error.code !== "PGRST202") console.error("[panel] No se pudieron leer las alertas", error.code, error.message);
    return null;
  }
  return ((data as AlertasOferta[] | null) ?? []).map((a) => ({
    oferta: a.oferta,
    cobros_fallidos: Number(a.cobros_fallidos),
    en_revision: Number(a.en_revision),
    por_devolver: Number(a.por_devolver),
    // Sin 0030 la función no trae esta columna.
    pagos_no_disponibles: Number(a.pagos_no_disponibles ?? 0),
  }));
}

// "Entraron 12 de 20" de mis_entradas (0031_entrada.sql, filtrada por
// auth.uid()). null si no se pudo leer: el panel sigue sin ese número.
async function cargarEntradas(supabase: ClienteSupabase, ofertaId: string): Promise<DetalleOferta["entradas"]> {
  const { data, error } = await supabase
    .rpc("mis_entradas", { p_offer_id: ofertaId })
    .maybeSingle<{ entraron: number; total: number }>();
  if (error) {
    if (error.code !== "PGRST202") console.error("[panel] No se pudieron leer las entradas", error.code, error.message);
    return null;
  }
  return data ? { entraron: Number(data.entraron), total: Number(data.total) } : null;
}

// Cuántos hay en la lista de espera, de mis_lista_espera (0032_lista_espera.sql,
// filtrada por auth.uid()). null si no se pudo leer: el panel sigue sin ese número.
async function cargarListaEspera(supabase: ClienteSupabase, ofertaId: string): Promise<DetalleOferta["listaEspera"]> {
  const { data, error } = await supabase
    .rpc("mis_lista_espera", { p_offer_id: ofertaId })
    .maybeSingle<{ en_espera: number; con_lugar: number }>();
  if (error) {
    if (error.code !== "PGRST202") console.error("[panel] No se pudo leer la lista de espera", error.code, error.message);
    return null;
  }
  return data ? { enEspera: Number(data.en_espera), conLugar: Number(data.con_lugar) } : null;
}

// "Duplicar": los datos de una oferta propia como valores del formulario de
// Nueva oferta. Copia todo menos fechas, slug y actividad (apartados, cobros) y
// la deja como borrador. select("*") para no fallar con bases sin las columnas
// opcionales (0019, 0021, 0033). Mismo filtro por dueño que cargarOfertaPropia.
export async function cargarOfertaParaDuplicar(
  ofertaId: string,
  duenoId: string,
): Promise<Record<string, string> | null> {
  const { data, error } = await createAdminClient()
    .from("offers")
    .select("*")
    .eq("id", ofertaId)
    .eq("owner_id", duenoId)
    .maybeSingle();
  if (error) console.error("[panel] No se pudo leer la oferta para duplicar", error.code, error.message);
  if (!data) return null;

  const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const cents = Number(data.unit_price_cents);
  const pesosTexto = (v: unknown) => {
    const n = Number(v);
    if (v === null || v === undefined || !Number.isInteger(n)) return "";
    return n % 100 === 0 ? String(n / 100) : (n / 100).toFixed(2);
  };
  const ubicacion =
    data.location_type === "presencial" || data.location_type === "en_linea" ? data.location_type : "no_aplica";
  return {
    tipo: texto(data.type),
    nombre: texto(data.name),
    descripcion: texto(data.description),
    precio: cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2),
    unidades: texto(data.units),
    personasPorEquipo: texto(data.group_size ?? 1),
    minimo: texto(data.min_units),
    maximoPorPersona: texto(data.max_per_person),
    minutosPago: texto(data.payment_window_minutes),
    minutosQuorum: texto(data.quorum_payment_minutes),
    // Precio escalonado (0034); sin esas columnas quedan vacíos.
    escalon1Unidades: texto(data.tier1_units),
    escalon1Precio: pesosTexto(data.tier1_price_cents),
    escalon2Unidades: texto(data.tier2_units),
    escalon2Precio: pesosTexto(data.tier2_price_cents),
    ubicacion,
    lugar: texto(data.venue_name),
    direccion: texto(data.venue_address),
    plataforma: texto(data.online_platform),
    whatsapp: texto(data.contacto_whatsapp),
    // Como borrador: nadie puede abrir el link hasta que lo publique.
    publicar: "",
  };
}

// Pantalla grande: la oferta por slug, solo si es del usuario (mismo filtro por
// dueño que cargarOfertaPropia).
export async function cargarOfertaPropiaPorSlug(slug: string, duenoId: string) {
  const { data, error } = await createAdminClient()
    .from("offers")
    .select("id, slug, type, name, units, group_size, min_units, quorum_reached_at")
    .eq("slug", slug)
    .eq("owner_id", duenoId)
    .maybeSingle();
  if (error) console.error("[en-vivo] No se pudo leer la oferta", error.code, error.message);
  return data;
}

const MAXIMO_PERSONAS_EN_VIVO = 60;

// Lo que muestra la pantalla grande, con mis_apartados (filtrada por
// auth.uid()). Solo alias o nombre de equipo: el celular enmascarado que trae
// la función se descarta aquí y nunca sale del servidor.
export async function cargarEnVivo(
  supabase: ClienteSupabase,
  oferta: { id: string; min_units: number | null; quorum_reached_at: string | null },
): Promise<EnVivo | null> {
  const [apartados, avance] = await Promise.all([
    supabase.rpc("mis_apartados", { p_offer_id: oferta.id }),
    cargarAvance(supabase, oferta.id),
  ]);
  if (apartados.error) {
    console.error("[en-vivo] No se pudieron leer los apartados", apartados.error.code, apartados.error.message);
    return null;
  }
  const filas = (apartados.data as Pick<ApartadoPanel, "id" | "equipo" | "alias" | "estado" | "integrantes" | "cantidad">[] | null) ?? [];
  const juntados = avance?.juntados ?? null;
  const quorumAlcanzado =
    Boolean(oferta.quorum_reached_at) || (oferta.min_units !== null && (juntados ?? 0) >= oferta.min_units);
  // Precio escalonado (0034): con el mínimo juntado siguen apuntados hasta el
  // cierre (solo ahí hay compromisos después del quórum). Cuentan como dentro.
  const escalonadaAbierta = quorumAlcanzado && filas.some((f) => f.estado === "comprometido");
  // Mientras se junta el mínimo, los apuntados también salen (todavía nadie paga).
  const visibles = new Set(
    (oferta.min_units !== null && !quorumAlcanzado) || escalonadaAbierta ? ["confirmado", "comprometido"] : ["confirmado"],
  );

  let confirmados = 0;
  const personas: PersonaEnVivo[] = [];
  for (const f of filas) {
    const cantidad = f.integrantes !== null ? 1 : Number(f.cantidad ?? 1);
    if (f.estado === "confirmado" || (escalonadaAbierta && f.estado === "comprometido")) confirmados += cantidad;
    if (visibles.has(f.estado) && personas.length < MAXIMO_PERSONAS_EN_VIVO) {
      personas.push({ id: f.id, nombre: (f.integrantes !== null && f.equipo) || f.alias, cantidad });
    }
  }
  return {
    confirmados,
    juntados,
    disponibles: avance?.disponibles ?? null,
    quorumAlcanzado,
    personas,
  };
}

// "Cerrar y cobrar ahora" (precio escalonado, 0034_precio_escalonado.sql): lo
// que necesita el panel para mostrar el botón y su confirmación. Mismo filtro
// por dueño que cargarOfertaPropia. null si la oferta no tiene escalones (o la
// base no tiene 0034).
export type CierrePanel = {
  // Ya se juntó el mínimo y no se ha cerrado: se puede cerrar y cobrar ahora.
  disponible: boolean;
  cerradaEn: string | null;
  precioCierreCentavos: number | null;
  // Lo que pasaría si se cierra ahora (solo para mostrar: el monto lo calcula la base).
  cobros: number;
  juntados: number;
  precioActualCentavos: number;
  conCantidad: boolean;
};

export async function cargarCierre(ofertaId: string, duenoId: string): Promise<CierrePanel | null> {
  const admin = createAdminClient();
  const { data: o, error } = await admin
    .from("offers")
    .select("id, unit_price_cents, quorum_reached_at, tier1_units, tier1_price_cents, tier2_units, tier2_price_cents, cierre_cobrado_at, precio_cierre_cents")
    .eq("id", ofertaId)
    .eq("owner_id", duenoId)
    .maybeSingle();
  if (error) {
    if (error.code !== "42703") console.error("[panel] No se pudo leer el cierre", error.code, error.message);
    return null;
  }
  const escalones = o ? escalonesDe(o) : [];
  if (!o || escalones.length === 0) return null;

  const { data: filas, error: e } = await admin
    .from("reservations")
    .select("units")
    .eq("offer_id", ofertaId)
    .eq("status", "comprometido");
  if (e) console.error("[panel] No se pudieron contar los compromisos", e.code, e.message);
  const compromisos = filas ?? [];
  const juntados = compromisos.reduce((total, r) => total + Number(r.units), 0);

  return {
    disponible: Boolean(o.quorum_reached_at) && !o.cierre_cobrado_at && !e,
    cerradaEn: o.cierre_cobrado_at,
    precioCierreCentavos: o.precio_cierre_cents,
    cobros: compromisos.length,
    juntados,
    precioActualCentavos: precioVigente(o.unit_price_cents, escalones, juntados),
    conCantidad: compromisos.some((r) => Number(r.units) > 1),
  };
}
