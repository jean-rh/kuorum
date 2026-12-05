import { Webhook, WebhookVerificationError } from "standardwebhooks";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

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
      console.warn(`[webhook pey] Firma rechazada: ${error.message}`);
      return new Response(null, { status: 401 });
    }
    console.error("[webhook pey] Error al verificar la firma", error);
    return new Response(null, { status: 500 });
  }

  const webhookId = encabezadoId.safeParse(encabezados["webhook-id"]);
  const tipo = z.object({ type: z.string() }).safeParse(payload);
  if (!webhookId.success || !tipo.success) {
    console.warn("[webhook pey] Firma válida pero sin webhook-id o sin type");
    return new Response(null, { status: 200 });
  }

  // Otros eventos (p. ej. de cuentas bancarias) no confirman pagos.
  if (!(TIPOS_PAGO as readonly string[]).includes(tipo.data.type)) {
    console.info(`[webhook pey] Evento ignorado: tipo=${tipo.data.type} webhookId=${webhookId.data}`);
    return new Response(null, { status: 200 });
  }

  const evento = eventoPago.safeParse(payload);
  if (!evento.success) {
    // 200: reintentar no lo va a arreglar. Solo nombres de campo, sin valores.
    console.warn(
      `[webhook pey] Pago con forma inesperada: webhookId=${webhookId.data} campos=${evento.error.issues.map((i) => i.path.join(".")).join(",")}`,
    );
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
    console.error(
      `[webhook pey] confirmar_pago falló: webhookId=${webhookId.data} numRef=${e.numRef} codigo=${error.code} mensaje=${error.message}`,
    );
    return new Response(null, { status: 500 });
  }

  // Sin datos personales: solo ids técnicos, numRef y montos. Todo en el texto
  // del mensaje para que se lea igual en la terminal, en el archivo de log y en Vercel.
  const registro = `resultado=${String(resultado)} tipo=${e.type} numRef=${e.numRef} montoCentavos=${Math.round(e.amount * 100)} webhookId=${webhookId.data}`;
  if (resultado === "duplicado") {
    console.info(`[webhook pey] Evento repetido, ignorado: ${registro}`);
  } else if (typeof resultado === "string" && RESULTADOS_AVISO.has(resultado)) {
    console.warn(`[webhook pey] Pago que requiere atención: ${registro}`);
  } else {
    console.info(`[webhook pey] Pago procesado: ${registro}`);
  }

  return new Response(null, { status: 200 });
}
