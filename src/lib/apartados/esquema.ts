import { z } from "zod";

// Validación del formulario para apartar. Se usa SOLO en el servidor.

export const CAMPOS_APARTAR = ["alias", "celular", "cantidad"] as const;
export type CampoApartar = (typeof CAMPOS_APARTAR)[number];

export const esquemaSlug = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const esquemaIdReservacion = z.uuid();
export const esquemaIdIntegrante = z.uuid();

// Token del link de invitación de un equipo (0010_equipos.sql): 64 hex.
export const esquemaToken = z.string().regex(/^[0-9a-f]{64}$/);

const esquema = z.object({
  alias: z
    .string()
    .trim()
    .min(1, "Escribe cómo quieres aparecer.")
    .max(40, "El alias no puede pasar de 40 caracteres."),
  // Acepta "55 1234 5678", "55-1234-5678" o "+52 55 1234 5678" y guarda 10 dígitos.
  celular: z
    .string()
    .transform((v) => v.replace(/[\s\-().]/g, "").replace(/^\+?52(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^\d{10}$/, "Escribe tu celular a 10 dígitos, por ejemplo 55 1234 5678.")),
});

// Cuántas unidades se apartan de una vez (productos, preventas y eventos
// individuales). El tope real (disponibles y máximo por persona) lo revisa la
// base con la oferta bloqueada (0019_cantidad.sql).
export const CANTIDAD = { min: 1, max: 10_000 } as const;

const esquemaApartado = esquema.extend({
  cantidad: z
    .string()
    .trim()
    .regex(/^\d+$/, "Escribe cuántos quieres, sin decimales.")
    .transform(Number)
    .pipe(z.number().int().min(CANTIDAD.min, "Mínimo 1.").max(CANTIDAD.max, "Son demasiados.")),
});

export type ApartadoValidado = z.output<typeof esquemaApartado>;

export function validarApartado(
  valores: Record<string, string>,
):
  | { ok: true; datos: ApartadoValidado }
  | { ok: false; errores: Partial<Record<CampoApartar, string>> } {
  const resultado = esquemaApartado.safeParse({
    alias: valores.alias ?? "",
    celular: valores.celular ?? "",
    cantidad: valores.cantidad || "1",
  });
  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Partial<Record<CampoApartar, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoApartar | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  return { ok: false, errores };
}

// Apartar para un equipo: los datos del capitán, el nombre del equipo y cómo
// van a pagar. Los montos nunca vienen de aquí: los calcula apartar_equipo.
export const MODOS_PAGO = ["todo", "dividido"] as const;
export type ModoPago = (typeof MODOS_PAGO)[number];

export const CAMPOS_EQUIPO = ["alias", "celular", "equipo", "modo"] as const;
export type CampoEquipo = (typeof CAMPOS_EQUIPO)[number];

const esquemaEquipo = esquema.extend({
  equipo: z
    .string()
    .trim()
    .min(1, "Escribe el nombre de tu equipo.")
    .max(40, "El nombre del equipo no puede pasar de 40 caracteres."),
  modo: z.enum(MODOS_PAGO, "Elige cómo van a pagar."),
});

export type EquipoValidado = z.output<typeof esquemaEquipo>;

export function validarApartadoEquipo(
  valores: Record<string, string>,
):
  | { ok: true; datos: EquipoValidado }
  | { ok: false; errores: Partial<Record<CampoEquipo, string>> } {
  const resultado = esquemaEquipo.safeParse({
    alias: valores.alias ?? "",
    celular: valores.celular ?? "",
    equipo: valores.equipo ?? "",
    modo: valores.modo ?? "",
  });
  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Partial<Record<CampoEquipo, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoEquipo | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  return { ok: false, errores };
}

// Lo único del celular que puede salir en una pantalla: los últimos 4 dígitos.
export function ultimos4(celular: string): string {
  return celular.slice(-4);
}

// Quién ve la pantalla del equipo: el capitán (por el id de la reservación, que
// solo él tiene) o un integrante (por el token y su propio id). Lo mismo que ya
// trae en la URL; el servidor lo vuelve a buscar en la base.
export const esquemaQuien = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("capitan"), slug: esquemaSlug, id: esquemaIdReservacion }),
  z.object({ tipo: z.literal("integrante"), token: esquemaToken, id: esquemaIdIntegrante }),
]);

export type Quien = z.input<typeof esquemaQuien>;

// "¿Perdiste tu comprobante?": folio y celular. Acepta "K-0001234", "k 0001234",
// "0001234" o "1234" y lo deja como numRef (sin ceros a la izquierda, como se
// guarda en charges.num_ref).
export const CAMPOS_RECUPERAR = ["folio", "celular"] as const;
export type CampoRecuperar = (typeof CAMPOS_RECUPERAR)[number];

const esquemaRecuperar = z.object({
  folio: z
    .string()
    .transform((v) => v.trim().toUpperCase().replace(/^K[\s-]*/, "").replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{1,7}$/, "Escribe tu folio: empieza con K- y tiene 7 números."))
    .transform((v) => v.replace(/^0+/, ""))
    .pipe(z.string().min(1, "Escribe tu folio: empieza con K- y tiene 7 números.")),
  celular: esquema.shape.celular,
});

export function validarRecuperar(
  valores: Record<string, string>,
):
  | { ok: true; datos: z.output<typeof esquemaRecuperar> }
  | { ok: false; errores: Partial<Record<CampoRecuperar, string>> } {
  const resultado = esquemaRecuperar.safeParse({ folio: valores.folio ?? "", celular: valores.celular ?? "" });
  if (resultado.success) return { ok: true, datos: resultado.data };
  const errores: Partial<Record<CampoRecuperar, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoRecuperar | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  return { ok: false, errores };
}
