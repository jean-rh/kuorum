import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { ErrorPey, VIGENCIA_MINIMA_SEGUNDOS, crearCobroPush, crearCobroQR } from "@/lib/pey";
import { createAdminClient } from "@/lib/supabase/admin";

export type MetodoCobro = "qr" | "push";

// Modo simulación: solo en desarrollo y solo si se pide en .env.local.
// En producción (next build / next start / Vercel) NODE_ENV es "production"
// y esto siempre es false, aunque la variable exista.
export function simulandoCobros(): boolean {
  return process.env.NODE_ENV !== "production" && process.env.PEY_SIMULAR_COBROS === "true";
}

type Reservacion = {
  id: string;
  kind: "individual" | "grupo";
  status: string;
  expires_at: string | null;
  offer: { slug: string; name: string } | null;
  members: { id: string; phone: string; share_cents: number; payment_status: string; is_captain: boolean }[];
};

export type TipoReservacion = Reservacion["kind"];

export type ResultadoCobro =
  | { ok: true; tipo: TipoReservacion }
  | { ok: false; motivo: "no_vigente" | "fallo_cobro" };

// Ruta de la pantalla de un apartado: la de pago individual o la del equipo.
export function rutaApartado(slug: string, id: string, tipo: TipoReservacion): string {
  return tipo === "grupo" ? `/o/${slug}/equipo/${id}` : `/o/${slug}/apartado/${id}`;
}

// Pantalla de pago de un integrante que se unió con el link de invitación.
export function rutaIntegrante(token: string, integranteId: string): string {
  return `/e/${token}/pago/${integranteId}`;
}

// En celular no se puede escanear la propia pantalla: el cobro llega como push.
export function metodoPorDispositivo(tipoDispositivo: string | undefined): MetodoCobro {
  return tipoDispositivo === "mobile" || tipoDispositivo === "tablet" ? "push" : "qr";
}

// Crea el cobro CoDi de un apartado con el método pedido: en individual, el de
// su único integrante; en equipo, el de `integranteId` o, sin él, el del
// capitán (su parte o el total, según el modo de pago que se guardó al
// apartar). Cada integrante paga con su propio celular. La vigencia
// del cobro es lo que le queda al apartado (mínimo 6 minutos, por regla de pey:
// si queda menos, se extiende el apartado para que ambos venzan juntos).
// Si sale bien, los cobros pendientes anteriores del integrante quedan cancelados.
export async function generarCobro(
  reservacionId: string,
  metodo: MetodoCobro,
  { slugEsperado, integranteId }: { slugEsperado?: string; integranteId?: string } = {},
): Promise<ResultadoCobro> {
  const admin = createAdminClient();

  const { data: r, error } = await admin
    .from("reservations")
    .select("id, kind, status, expires_at, offer:offers(slug, name), members(id, phone, share_cents, payment_status, is_captain)")
    .eq("id", reservacionId)
    .maybeSingle<Reservacion>();

  if (error) {
    console.error("[cobro] No se pudo leer la reservación", { reservacionId, error });
    return { ok: false, motivo: "fallo_cobro" };
  }
  const integrante =
    r?.kind === "grupo"
      ? r.members.find((m) => (integranteId ? m.id === integranteId : m.is_captain))
      : r?.members.length === 1 && !integranteId
        ? r.members[0]
        : undefined;
  if (!r || !r.offer || !integrante || integrante.payment_status !== "pendiente" || r.status !== "apartado" || !r.expires_at) {
    return { ok: false, motivo: "no_vigente" };
  }
  if (slugEsperado && r.offer.slug !== slugEsperado) return { ok: false, motivo: "no_vigente" };

  const restante = Math.floor((new Date(r.expires_at).getTime() - Date.now()) / 1000);
  if (restante <= 0) return { ok: false, motivo: "no_vigente" };

  const vigencia = Math.max(VIGENCIA_MINIMA_SEGUNDOS, restante);
  const venceEn = new Date(Date.now() + vigencia * 1000).toISOString();
  if (vigencia > restante) {
    const { error: e } = await admin
      .from("reservations")
      .update({ expires_at: venceEn })
      .eq("id", r.id)
      .eq("status", "apartado");
    if (e) {
      console.error("[cobro] No se pudo extender el apartado", { reservacionId, error: e });
      return { ok: false, motivo: "fallo_cobro" };
    }
  }

  const simulado = simulandoCobros();

  // El numRef se aparta insertando la fila: num_ref es unique en la base.
  let cobro: { id: string; num_ref: string } | null = null;
  for (let intento = 0; intento < 8 && !cobro; intento++) {
    const { data, error: e } = await admin
      .from("charges")
      .insert({
        member_id: integrante.id,
        num_ref: String(randomInt(1, 10_000_000)),
        amount_cents: integrante.share_cents,
        status: "pendiente",
        method: metodo,
        expires_at: venceEn,
        simulated: simulado,
      })
      .select("id, num_ref")
      .single();
    if (!e) cobro = data;
    else if (e.code !== "23505") {
      console.error("[cobro] No se pudo registrar el cobro", { reservacionId, error: e });
      return { ok: false, motivo: "fallo_cobro" };
    }
  }
  if (!cobro) {
    console.error("[cobro] No se encontró un numRef libre", { reservacionId });
    return { ok: false, motivo: "fallo_cobro" };
  }

  try {
    const entrada = {
      montoCentavos: integrante.share_cents,
      concepto: `Kuorum ${r.offer.name}`,
      numRef: cobro.num_ref,
      vigenciaSegundos: vigencia,
    };

    let idPey: string;
    let qrImagen: string | null = null;
    if (simulado) {
      idPey = `SIM-${randomUUID()}`;
    } else if (metodo === "push") {
      ({ idPey } = await crearCobroPush({ ...entrada, celular: integrante.phone }));
    } else {
      ({ idPey, qrImagen } = await crearCobroQR(entrada));
    }

    const { error: e } = await admin
      .from("charges")
      .update({ pey_charge_id: idPey, qr_image: qrImagen })
      .eq("id", cobro.id);
    if (e) throw e;
  } catch (e) {
    // Error completo solo en el servidor (pey no regresa la llave en sus errores).
    console.error("[cobro] Falló la creación del cobro", {
      reservacionId,
      cobroId: cobro.id,
      numRef: cobro.num_ref,
      metodo,
      error: e instanceof ErrorPey ? { mensaje: e.message, ...e.detalle } : e,
    });
    await admin.from("charges").update({ status: "cancelado" }).eq("id", cobro.id);
    return { ok: false, motivo: "fallo_cobro" };
  }

  // El cobro anterior (si cambió de método) ya no se muestra. pey no permite
  // cancelarlo: si aun así lo pagan, el webhook lo encuentra por su numRef.
  await admin
    .from("charges")
    .update({ status: "cancelado" })
    .eq("member_id", integrante.id)
    .eq("status", "pendiente")
    .neq("id", cobro.id);

  return { ok: true, tipo: r.kind };
}

// Si no se pudo generar el cobro al apartar, el lugar se libera de inmediato.
export async function liberarApartado(reservacionId: string): Promise<void> {
  const { error } = await createAdminClient()
    .from("reservations")
    .update({ status: "cancelado" })
    .eq("id", reservacionId)
    .eq("status", "apartado");
  if (error) console.error("[cobro] No se pudo liberar el apartado", { reservacionId, error });
}
