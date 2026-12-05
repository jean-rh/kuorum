// Correo para dudas y derechos ARCO. Vive en una variable de entorno (solo
// servidor) para no dejarlo en el repositorio. Si falta, las páginas lo dicen.
export function correoContacto(): string | null {
  const correo = process.env.CONTACTO_CORREO?.trim();
  return correo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? correo : null;
}

// Versión vigente de los términos y del aviso: la fecha en que se publicaron.
// Se guarda en offers.terminos_version al crear una oferta (0022_terminos.sql).
// Si cambian los textos, cambia las dos.
export const TERMINOS_VERSION = "2026-12-04";
export const ACTUALIZADO = "4 de diciembre de 2026";
