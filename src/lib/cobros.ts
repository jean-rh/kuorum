import "server-only";

import { randomInt, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { ErrorPey, VIGENCIA_MINIMA_SEGUNDOS, crearCobroPush, crearCobroQR } from "@/lib/pey";
import { folio } from "@/lib/panel/tipos";
import { mensajeDeError, registrar } from "@/lib/registro";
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
  offer_id: string;
  kind: "individual" | "grupo";
  status: string;
  expires_at: string | null;
  offer: { slug: string; name: string } | null;
  members: {
    id: string;
    phone: string | null;
    share_cents: number;
    payment_status: string;
    is_captain: boolean;
    payer_member_id: string | null;
  }[];
};

export type TipoReservacion = Reservacion["kind"];

export type ResultadoCobro =
  | { ok: true; tipo: TipoReservacion; respaldoQr?: boolean }
  | { ok: false; motivo: "no_vigente" | "fallo_cobro" | "pagos_no_disponibles" };

// pey responde 400 INVALID_STATE cuando la llave no tiene CoDi habilitado
// ("API key does not have CoDi enabled", https://docs.pey.mx/docs/api/create-qr/
// y .../create-push-notification/). Reintentar no lo arregla: nadie puede pagar
// esta oferta hasta que se resuelva en pey.
export const PEY_SIN_COBROS = "INVALID_STATE";

export const MENSAJE_PAGOS_NO_DISPONIBLES = "Los pagos de esta oferta no están disponibles por ahora. Avísale al organizador.";

// Mensaje para la persona cuando no se pudo generar su cobro.
export function mensajeCobroFallido(motivo: Exclude<ResultadoCobro, { ok: true }>["motivo"]): string {
  if (motivo === "pagos_no_disponibles") return MENSAJE_PAGOS_NO_DISPONIBLES;
  if (motivo === "no_vigente") return "Este apartado ya no está vigente.";
  return "No pudimos generar el cobro. Inténtalo de nuevo.";
}

// Ruta de la pantalla de un apartado: la de pago individual o la del equipo.
export function rutaApartado(slug: string, id: string, tipo: TipoReservacion): string {
  return tipo === "grupo" ? `/o/${slug}/equipo/${id}` : `/o/${slug}/apartado/${id}`;
}

// Pantalla de pago de un integrante que se unió con el link de invitación.
export function rutaIntegrante(token: string, integranteId: string): string {
  return `/e/${token}/pago/${integranteId}`;
}

// QR siempre por defecto. En celular el push fallaba seguido durante el piloto,
// así que también ahí sale el QR con "Guardar QR" para leerlo desde la galería (ver Pago en
// src/app/o/[slug]/apartado/[id]/pago.tsx). El push queda como opción
// secundaria: "Mejor mándamelo a mi celular".
// Recibe el tipo de dispositivo por compatibilidad con quienes lo llaman.
export function metodoPorDispositivo(tipoDispositivo?: string): MetodoCobro {
  void tipoDispositivo;
  return "qr";
}

export function esCelular(tipoDispositivo: string | undefined): boolean {
  return tipoDispositivo === "mobile" || tipoDispositivo === "tablet";
}

// Cookie con el numRef del QR que se generó porque falló el push: la pantalla
// de pago muestra "No pudimos mandarlo a tu celular, usa este QR" solo si el
// cobro vigente es ese. No es dato personal y vence sola.
export const COOKIE_RESPALDO_QR = "kuorum_respaldo_qr";

// Crea el cobro CoDi de un apartado con el método pedido: en individual, el de
// su único integrante; en equipo, el de `integranteId` o, sin él, el del
// capitán (su parte o el total, según el modo de pago que se guardó al
// apartar). Cada integrante paga con su propio celular. La vigencia
// del cobro es lo que le queda al apartado (mínimo 6 minutos, por regla de pey:
// si queda menos, se extiende el apartado para que ambos venzan juntos).
// Si sale bien, los cobros pendientes anteriores del integrante quedan cancelados.
//
// "Yo te cubro": con `pagadorId`, el cobro es por la parte de la plaza
// `integranteId` (que cubrir_plaza ya apartó para ese pagador) y el push va al
// celular del pagador, nunca al de la persona cubierta. Solo se cancelan los
// cobros de cobertura anteriores de ese mismo pagador: el cobro propio de la
// persona cubierta sigue vigente hasta que alguno de los dos pague
// (confirmar_pago cancela el otro, 0013_cubrir.sql).
export async function generarCobro(
  reservacionId: string,
  metodo: MetodoCobro,
  {
    slugEsperado,
    integranteId,
    pagadorId,
  }: { slugEsperado?: string; integranteId?: string; pagadorId?: string } = {},
): Promise<ResultadoCobro> {
  const admin = createAdminClient();

  const { data: r, error } = await admin
    .from("reservations")
    .select("id, offer_id, kind, status, expires_at, offer:offers(slug, name), members(id, phone, share_cents, payment_status, is_captain, payer_member_id)")
    .eq("id", reservacionId)
    .maybeSingle<Reservacion>();

  if (error) {
    registrar("cobro_fallido", "error", {
      apartadoId: reservacionId,
      metodo,
      mensaje: `No se pudo leer la reservación: ${mensajeDeError(error)}`,
    });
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
  // Quien paga: el propio integrante o, si cubre la plaza, el pagador.
  const pagador = pagadorId
    ? r.kind === "grupo" && integrante.payer_member_id === pagadorId
      ? r.members.find((m) => m.id === pagadorId && m.payment_status === "pagado")
      : undefined
    : integrante;
  if (!pagador?.phone) return { ok: false, motivo: "no_vigente" };
  const celular = pagador.phone;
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
      registrar("cobro_fallido", "error", {
        ofertaId: r.offer_id,
        apartadoId: reservacionId,
        metodo,
        mensaje: `No se pudo extender el apartado: ${mensajeDeError(e)}`,
      });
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
        payer_member_id: pagadorId ?? null,
      })
      .select("id, num_ref")
      .single();
    if (!e) cobro = data;
    else if (e.code !== "23505") {
      registrar("cobro_fallido", "error", {
        ofertaId: r.offer_id,
        apartadoId: reservacionId,
        metodo,
        mensaje: `No se pudo registrar el cobro: ${mensajeDeError(e)}`,
      });
      return { ok: false, motivo: "fallo_cobro" };
    }
  }
  if (!cobro) {
    registrar("cobro_fallido", "error", {
      ofertaId: r.offer_id,
      apartadoId: reservacionId,
      metodo,
      mensaje: "No se encontró un numRef libre",
    });
    return { ok: false, motivo: "fallo_cobro" };
  }

  try {
    const entrada = {
      montoCentavos: integrante.share_cents,
      // El folio va primero: limpiarConcepto recorta a 40 caracteres (límite
      // de pey) y así siempre se ve en los movimientos del banco.
      concepto: `Kuorum ${folio(cobro.num_ref)} ${r.offer.name}`,
      numRef: cobro.num_ref,
      vigenciaSegundos: vigencia,
    };

    let idPey: string;
    let qrImagen: string | null = null;
    if (simulado) {
      idPey = `SIM-${randomUUID()}`;
    } else if (metodo === "push") {
      ({ idPey } = await crearCobroPush({ ...entrada, celular }));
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
    // Sin el cuerpo de la respuesta de pey: podría traer el celular.
    registrar("cobro_fallido", "error", {
      ofertaId: r.offer_id,
      apartadoId: reservacionId,
      cobroId: cobro.id,
      numRef: cobro.num_ref,
      metodo,
      montoCentavos: integrante.share_cents,
      status: e instanceof ErrorPey ? (e.detalle.status ?? null) : null,
      resultado: e instanceof ErrorPey ? (e.detalle.tipo ?? null) : null,
      mensaje:
        e instanceof ErrorPey
          ? `pey: ${e.message}${e.detalle.tipo ? ` (${e.detalle.tipo})` : ""}${e.detalle.requestId ? ` requestId=${e.detalle.requestId}` : ""}`
          : mensajeDeError(e),
    });
    // fallo_tipo (0030_pagos_no_disponibles.sql) alimenta el aviso del panel y
    // la pantalla del apartado. Sin esa columna, solo se cancela.
    const falloTipo = e instanceof ErrorPey && e.detalle.tipo && /^[A-Z_]{1,40}$/.test(e.detalle.tipo) ? e.detalle.tipo : null;
    const { error: eCancelar } = await admin
      .from("charges")
      .update({ status: "cancelado", fallo_tipo: falloTipo })
      .eq("id", cobro.id);
    if (eCancelar) await admin.from("charges").update({ status: "cancelado" }).eq("id", cobro.id);
    if (falloTipo === PEY_SIN_COBROS) return { ok: false, motivo: "pagos_no_disponibles" };

    // Falló el push: en vez de un error, se genera el QR (cobro nuevo, con su
    // propio numRef) y la pantalla lo explica.
    if (metodo === "push") {
      const respaldo = await generarCobro(reservacionId, "qr", { slugEsperado, integranteId, pagadorId });
      if (respaldo.ok) {
        try {
          const { data: qr } = await admin
            .from("charges")
            .select("num_ref")
            .eq("member_id", integrante.id)
            .eq("status", "pendiente")
            .eq("method", "qr")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (qr) {
            (await cookies()).set(COOKIE_RESPALDO_QR, qr.num_ref, {
              httpOnly: true,
              sameSite: "lax",
              secure: process.env.NODE_ENV === "production",
              path: "/",
              maxAge: 60 * 30,
            });
          }
        } catch {
          // Fuera de una acción (por ejemplo, desde after() del quórum) no se
          // pueden escribir cookies: el QR sale sin el aviso.
        }
        return { ...respaldo, respaldoQr: true };
      }
      return respaldo;
    }
    return { ok: false, motivo: "fallo_cobro" };
  }

  // El cobro anterior (si cambió de método) ya no se muestra. pey no permite
  // cancelarlo: si aun así lo pagan, el webhook lo encuentra por su numRef.
  // Solo los del mismo pagador: el propio y el de quien cubre conviven.
  const anteriores = admin
    .from("charges")
    .update({ status: "cancelado" })
    .eq("member_id", integrante.id)
    .eq("status", "pendiente")
    .neq("id", cobro.id);
  await (pagadorId ? anteriores.eq("payer_member_id", pagadorId) : anteriores.is("payer_member_id", null));

  registrar("cobro_creado", "info", {
    ofertaId: r.offer_id,
    apartadoId: r.id,
    cobroId: cobro.id,
    numRef: cobro.num_ref,
    metodo,
    tipo: simulado ? "simulado" : r.kind,
    montoCentavos: integrante.share_cents,
  });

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
