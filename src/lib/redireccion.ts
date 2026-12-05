import { z } from "zod";

// Evita redirecciones abiertas: solo rutas internas como "/panel/algo".
// Sin "//" ni "/\" al inicio, sin barras invertidas y sin caracteres de control:
// el parser de URL borra tabuladores y saltos de línea, así que "/<tab>/sitio.com"
// terminaría siendo "//sitio.com", otro dominio.
const rutaInterna = z
  .string()
  .max(200)
  .regex(/^\/(?![/\\])[^\\\x00-\x1f\x7f]*$/);

const BASE = "https://interno.invalid";

export function rutaInternaSegura(valor: unknown, porDefecto = "/panel"): string {
  const resultado = rutaInterna.safeParse(valor);
  if (!resultado.success) return porDefecto;
  // Segunda revisión: ya resuelta, la ruta tiene que seguir en el mismo origen.
  try {
    if (new URL(resultado.data, BASE).origin !== BASE) return porDefecto;
  } catch {
    return porDefecto;
  }
  return resultado.data;
}
