import { Webhook, WebhookVerificationError } from "standardwebhooks";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { mensajeDeError, registrar } from "@/lib/registro";

// Webhooks de pey: firmados con Standard Webhooks (https://docs.pey.mx/docs/webhooks/introduction/).
// standardwebhooks rechaza timestamps con más de 5 minutos de diferencia.
// Es la ÚNICA vía para marcar algo como pagado (regla 2 de CLAUDE.md).
//
// Eventos de pago (https://docs.pey.mx/docs/webhooks/codi/qr/ y .../codi/pn/):
// codi.qr.payment_received y codi.pn.payment_received. amount en pesos.

const TIPOS_PAGO = ["codi.qr.payment_received", "codi.pn.payment_received"] as const;

const eventoPago = z.object({
  type: z.enum(TIPOS_PAGO),
  numRef: z.string().regex(/^[0-9]{1,7}$/),
  amount: z.number().positive(),
  transactionId: z.string().min(1).max(100),
  datePaid: z.number().int().positive(), // Unix, segundos
});

const encabezadoId = z.string().min(1).max(200);

// Resultados que regresa confirmar_pago (versión actual en 0013_cubrir.sql).
const RESULTADOS_AVISO = new Set([
  "cobro_no_encontrado",
  "monto_distinto",
  "pago_repetido",
  "doble_pago",
  "reembolso_pendiente",
  "equipo_vencido",
]);

// Pagos que llegaron después de vencer el apartado.
const MENSAJE_TARDIO: Record<string, string> = {
  confirmado_tardio: "Pagó después de vencer y todavía había lugar: quedó confirmado.",
  reembolso_pendiente: "Pagó después de vencer y ya no había lugar: queda por devolver.",
  equipo_vencido: "Pagó después de vencer y el equipo no se completó: queda por devolver.",
};
const RESULTADOS_TARDIOS = new Set(Object.keys(MENSAJE_TARDIO));

export async function POST(request: Request) {
  const secreto = process.env.PEY_WEBHOOK_SECRET;
  if (!secreto) {
    console.error("[webhook pey] Falta PEY_WEBHOOK_SECRET en el entorno");
    return new Response(null, { status: 500 });
  }

  // La firma se calcula sobre el cuerpo crudo: no parsear antes de verificar.
  const cuerpo = await request.text();
  const encabezados = {
    "webhook-id": request.headers.get("webhook-id") ?? "",
    "webhook-timestamp": request.headers.get("webhook-timestamp") ?? "",
    "webhook-signature": request.headers.get("webhook-signature") ?? "",
  };

  let payload: unknown;
  try {
    payload = new Webhook(secreto).verify(cuerpo, encabezados);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      // Falta la firma, no coincide o el timestamp está fuera de tolerancia.
      registrar("webhook_firma_invalida", "warn", {
        webhookId: encabezados["webhook-id"] || null,
        mensaje: error.message,
      });
      return new Response(null, { status: 401 });
    }
    registrar("webhook_firma_invalida", "error", {
      webhookId: encabezados["webhook-id"] || null,
      mensaje: `Error al verificar la firma: ${mensajeDeError(error)}`,
    });
    return new Response(null, { status: 500 });
  }

  const webhookId = encabezadoId.safeParse(encabezados["webhook-id"]);
  const tipo = z.object({ type: z.string() }).safeParse(payload);
  if (!webhookId.success || !tipo.success) {
    registrar("webhook_recibido", "warn", {
      webhookId: webhookId.success ? webhookId.data : null,
      resultado: "sin_id_o_tipo",
      mensaje: "Firma válida pero sin webhook-id o sin type",
    });
    return new Response(null, { status: 200 });
  }

  // Otros eventos (p. ej. de cuentas bancarias) no confirman pagos.
  if (!(TIPOS_PAGO as readonly string[]).includes(tipo.data.type)) {
    registrar("webhook_recibido", "info", { webhookId: webhookId.data, tipo: tipo.data.type, resultado: "ignorado" });
    return new Response(null, { status: 200 });
  }

  const evento = eventoPago.safeParse(payload);
  if (!evento.success) {
    // 200: reintentar no lo va a arreglar. Solo nombres de campo, sin valores.
    registrar("webhook_recibido", "warn", {
      webhookId: webhookId.data,
      tipo: tipo.data.type,
      resultado: "forma_inesperada",
      mensaje: `Campos con problema: ${evento.error.issues.map((i) => i.path.join(".")).join(",")}`,
    });
    return new Response(null, { status: 200 });
  }

  const e = evento.data;
  const { data: resultado, error } = await createAdminClient().rpc("confirmar_pago", {
    p_webhook_id: webhookId.data,
    p_num_ref: e.numRef,
    p_amount_cents: Math.round(e.amount * 100),
    p_transaction_id: e.transactionId,
    p_paid_at: new Date(e.datePaid * 1000).toISOString(),
  });

  if (error) {
    // 500: la transacción se deshizo (incluido el webhook-id) y pey reintenta.
    registrar("webhook_recibido", "error", {
      webhookId: webhookId.data,
      numRef: e.numRef,
      tipo: e.type,
      resultado: "error_base",
      montoCentavos: Math.round(e.amount * 100),
      mensaje: `confirmar_pago falló: ${mensajeDeError(error)}`,
    });
    return new Response(null, { status: 500 });
  }

  // Sin datos personales: ids técnicos, numRef y montos (ver src/lib/registro.ts).
  const r = String(resultado);
  const montoCentavos = Math.round(e.amount * 100);
  const ids = await idsDelCobro(e.numRef);
  registrar("webhook_recibido", RESULTADOS_AVISO.has(r) ? "warn" : "info", {
    ...ids,
    webhookId: webhookId.data,
    numRef: e.numRef,
    tipo: e.type,
    resultado: r,
    montoCentavos,
  });
  if (RESULTADOS_TARDIOS.has(r)) {
    registrar("pago_tardio", r === "confirmado_tardio" ? "info" : "warn", {
      ...ids,
      webhookId: webhookId.data,
      numRef: e.numRef,
      resultado: r,
      montoCentavos,
      mensaje: MENSAJE_TARDIO[r],
    });
  }

  return new Response(null, { status: 200 });
}

// Oferta y apartado de un cobro, solo para el registro. Si falla, el registro
// sale sin ellos: nunca cambia la respuesta a pey.
async function idsDelCobro(numRef: string): Promise<{ ofertaId?: string; apartadoId?: string; cobroId?: string }> {
  try {
    const { data } = await createAdminClient()
      .from("charges")
      .select("id, member:members(reservation:reservations(id, offer_id))")
      .eq("num_ref", numRef)
      .maybeSingle<{ id: string; member: { reservation: { id: string; offer_id: string } | null } | null }>();
    const reservacion = data?.member?.reservation;
    return { cobroId: data?.id, apartadoId: reservacion?.id, ofertaId: reservacion?.offer_id };
  } catch {
    return {};
  }
}
