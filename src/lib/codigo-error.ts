// Código de referencia de un error para error.tsx y global-error.tsx. Los
// errores del servidor llegan al navegador sin su mensaje, solo con `digest`:
// el mismo que Next escribe junto al error en Vercel → Logs. Mostrarlo no
// revela nada y permite encontrar el error buscándolo ahí.
export function codigoDeError(error: unknown): string | null {
  if (error && typeof error === "object" && "digest" in error) {
    const digest = (error as { digest?: unknown }).digest;
    if (typeof digest === "string" && /^[\w-]{1,64}$/.test(digest)) return digest;
  }
  return null;
}
