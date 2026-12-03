import { Webhook, WebhookVerificationError } from "standardwebhooks";
import { z } from "zod";

// Webhooks de pey: firmados con Standard Webhooks (https://docs.pey.mx/docs/webhooks/introduction/).
// standardwebhooks rechaza timestamps con más de 5 minutos de diferencia.

// Solo los campos que registramos. El resto del payload se ignora a propósito.
const eventoPey = z.object({
  type: z.string(),
  numRef: z.string().optional(),
  amount: z.number().optional(),
});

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

  const evento = eventoPey.safeParse(payload);
  if (evento.success) {
    console.info("[webhook pey] Evento recibido", {
      tipo: evento.data.type,
      webhookId: encabezados["webhook-id"],
      referencia: evento.data.numRef,
      monto: evento.data.amount,
    });
  } else {
    console.warn("[webhook pey] Firma válida pero payload con forma inesperada", {
      webhookId: encabezados["webhook-id"],
    });
  }

  return new Response(null, { status: 200 });
}
