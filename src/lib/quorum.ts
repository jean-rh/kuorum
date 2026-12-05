import "server-only";

import { generarCobro, liberarApartado } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";

// Todo o nada: al juntarse el mínimo, comprometerse (0015_quorum.sql) pasa a
// todos los compromisos a 'apartado' con cobro_por_generar = true. Aquí se crea
// el cobro CoDi push de cada uno, al celular que esa persona capturó, con
// generarCobro (respeta el modo simulación y le da al cobro la vigencia que le
// queda al apartado, que es el tiempo para pagar de la oferta).
//
// Cada apartado se reclama antes de cobrar (cobro_por_generar true -> false con
// un solo UPDATE), así que dos procesos nunca mandan el mismo cobro. Si pey
// falla, el error se registra en el servidor y la marca vuelve a true para
// reintentar (al abrir la persona su link o en la siguiente pasada); los demás
// siguen. Si pey responde INVALID_STATE (la llave no acepta cobros CoDi),
// reintentar no sirve: el apartado se libera para no dejar el lugar ocupado
// hasta que venza, y su pantalla dice que los pagos no están disponibles.

const EN_PARALELO = 5;

export async function generarCobrosQuorum(ofertaId: string): Promise<void> {
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select("id")
    .eq("offer_id", ofertaId)
    .eq("status", "apartado")
    .eq("cobro_por_generar", true);
  if (error) {
    console.error("[quórum] No se pudieron leer los apartados por cobrar", { ofertaId, error: error.message });
    return;
  }

  const pendientes = data.map((r) => r.id);
  for (let i = 0; i < pendientes.length; i += EN_PARALELO) {
    await Promise.all(pendientes.slice(i, i + EN_PARALELO).map((id) => cobrarApartado(id)));
  }
}

// Crea el cobro push de un apartado marcado por el quórum. Regresa true si se
// generó; false si no le tocaba (ya reclamado o ya sin marca) o si falló.
export async function cobrarApartado(reservacionId: string): Promise<boolean> {
  const admin = createAdminClient();

  const { data: reclamado, error } = await admin
    .from("reservations")
    .update({ cobro_por_generar: false })
    .eq("id", reservacionId)
    .eq("status", "apartado")
    .eq("cobro_por_generar", true)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[quórum] No se pudo reclamar el apartado", { reservacionId, error: error.message });
    return false;
  }
  if (!reclamado) return false;

  let resultado: Awaited<ReturnType<typeof generarCobro>>;
  try {
    resultado = await generarCobro(reservacionId, "push");
  } catch (e) {
    console.error("[quórum] Error inesperado al cobrar", { reservacionId, error: e });
    resultado = { ok: false, motivo: "fallo_cobro" };
  }
  if (resultado.ok) return true;

  // Ya venció o se pagó: no hay nada que reintentar.
  if (resultado.motivo === "no_vigente") return false;

  if (resultado.motivo === "pagos_no_disponibles") {
    await liberarApartado(reservacionId);
    return false;
  }

  console.error("[quórum] Falló el cobro; queda para reintentar", { reservacionId });
  const { error: e } = await admin
    .from("reservations")
    .update({ cobro_por_generar: true })
    .eq("id", reservacionId)
    .eq("status", "apartado");
  if (e) console.error("[quórum] No se pudo marcar para reintentar", { reservacionId, error: e.message });
  return false;
}

// La fecha límite pasó sin el mínimo: los compromisos quedan 'cancelado' en la
// base (solo para tenerla al día; nadie recibió cobro).
export async function cerrarSinMinimo(ofertaId: string): Promise<void> {
  const { error } = await createAdminClient().rpc("cerrar_sin_minimo", { p_offer_id: ofertaId });
  if (error) console.error("[quórum] cerrar_sin_minimo falló", { ofertaId, error: error.message });
}
