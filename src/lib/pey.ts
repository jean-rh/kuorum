import "server-only";

import { z } from "zod";

// Cliente de la API CoDi de pey. Solo servidor: usa PEY_API_KEY.
// Documentación (versión 2026-10-20):
//   QR:   https://docs.pey.mx/docs/api/create-qr/
//   Push: https://docs.pey.mx/docs/api/create-push-notification/

const URL_PEY = "https://api.pey.mx";
const TIEMPO_MAXIMO_MS = 15_000;

// Límites de pey.
export const VIGENCIA_MINIMA_SEGUNDOS = 360; // QR y push: mínimo 6 minutos
const CONCEPTO_MAXIMO = 40; // QR: máximo 40 caracteres (push no documenta límite; usamos el mismo)
const MONTO_MAXIMO_CENTAVOS = 100_000_000; // push: hasta $1,000,000

const entradaComun = z.object({
  montoCentavos: z.number().int().positive().max(MONTO_MAXIMO_CENTAVOS),
  concepto: z.string().min(1),
  numRef: z.string().regex(/^[0-9]{1,7}$/, "numRef debe tener de 1 a 7 dígitos"),
  vigenciaSegundos: z.number().int().min(VIGENCIA_MINIMA_SEGUNDOS),
});

export type EntradaCobro = z.input<typeof entradaComun>;

const respuestaQr = z.object({
  id: z.string().min(1), // IDC de Banxico
  qrString: z.string().min(1),
  qrImage: z.string().nullish(),
});

const respuestaPush = z.object({
  transactionId: z.string().min(1),
  codiId: z.string().min(1),
});

const respuestaError = z.object({
  error: z.object({ message: z.string(), type: z.string().optional(), requestId: z.string().optional() }),
});

export class ErrorPey extends Error {
  constructor(
    message: string,
    readonly detalle: { status?: number; tipo?: string; requestId?: string; cuerpo?: unknown },
  ) {
    super(message);
    this.name = "ErrorPey";
  }
}

// pey recibe el monto en pesos (number): 20000 centavos -> 200, 12345 -> 123.45.
export function centavosAPesos(centavos: number): number {
  return Math.round(centavos) / 100;
}

// Banxico muestra el concepto en la app del banco: sin acentos ni símbolos raros
// y máximo 40 caracteres.
export function limpiarConcepto(texto: string): string {
  const limpio = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .,#\-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CONCEPTO_MAXIMO)
    .trim();
  return limpio || "Kuorum";
}

export async function crearCobroQR(entrada: EntradaCobro) {
  const e = entradaComun.parse(entrada);
  const cuerpo = await llamar("/codi/qr", {
    amount: centavosAPesos(e.montoCentavos),
    concept: limpiarConcepto(e.concepto),
    numRef: e.numRef,
    expiration: e.vigenciaSegundos,
    generateImage: true,
  });
  const qr = respuestaQr.safeParse(cuerpo);
  if (!qr.success) throw new ErrorPey("pey respondió el QR con una forma inesperada", { cuerpo });
  return { idPey: qr.data.id, qrString: qr.data.qrString, qrImagen: qr.data.qrImage ?? null };
}

export async function crearCobroPush(entrada: EntradaCobro & { celular: string }) {
  const e = entradaComun.extend({ celular: z.string().regex(/^[0-9]{10}$/) }).parse(entrada);
  const cuerpo = await llamar("/codi/pn", {
    amount: centavosAPesos(e.montoCentavos),
    phoneNumber: e.celular,
    concept: limpiarConcepto(e.concepto),
    numRef: e.numRef,
    expiration: e.vigenciaSegundos,
  });
  const push = respuestaPush.safeParse(cuerpo);
  if (!push.success) throw new ErrorPey("pey respondió el push con una forma inesperada", { cuerpo });
  return { idPey: push.data.transactionId, codiId: push.data.codiId };
}

async function llamar(ruta: string, cuerpo: Record<string, unknown>): Promise<unknown> {
  const llave = process.env.PEY_API_KEY;
  if (!llave) throw new ErrorPey("Falta PEY_API_KEY en el entorno", {});

  let respuesta: Response;
  try {
    respuesta = await fetch(URL_PEY + ruta, {
      method: "POST",
      headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
      cache: "no-store",
    });
  } catch (error) {
    throw new ErrorPey(`No se pudo conectar con pey (${ruta})`, {
      cuerpo: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
  }

  const json: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    // pey responde { error: { message, type, requestId } }; no incluye la llave.
    const error = respuestaError.safeParse(json);
    throw new ErrorPey(error.success ? error.data.error.message : `pey respondió ${respuesta.status}`, {
      status: respuesta.status,
      tipo: error.success ? error.data.error.type : undefined,
      requestId: error.success ? error.data.error.requestId : undefined,
      cuerpo: json,
    });
  }
  return json;
}
