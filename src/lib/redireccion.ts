import { z } from "zod";

// Evita redirecciones abiertas: solo rutas internas como "/panel/algo".
const rutaInterna = z
  .string()
  .max(200)
  .regex(/^\/(?![/\\])[^\\]*$/);

export function rutaInternaSegura(valor: unknown, porDefecto = "/panel"): string {
  const resultado = rutaInterna.safeParse(valor);
  return resultado.success ? resultado.data : porDefecto;
}
