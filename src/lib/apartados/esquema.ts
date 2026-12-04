import { z } from "zod";

// Validación del formulario para apartar. Se usa SOLO en el servidor.

export const CAMPOS_APARTAR = ["alias", "celular"] as const;
export type CampoApartar = (typeof CAMPOS_APARTAR)[number];

export const esquemaSlug = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const esquemaIdReservacion = z.uuid();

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

export type ApartadoValidado = z.output<typeof esquema>;

export function validarApartado(
  valores: Record<string, string>,
):
  | { ok: true; datos: ApartadoValidado }
  | { ok: false; errores: Partial<Record<CampoApartar, string>> } {
  const resultado = esquema.safeParse({ alias: valores.alias ?? "", celular: valores.celular ?? "" });
  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Partial<Record<CampoApartar, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoApartar | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  return { ok: false, errores };
}

// Lo único del celular que puede salir en una pantalla: los últimos 4 dígitos.
export function ultimos4(celular: string): string {
  return celular.slice(-4);
}
