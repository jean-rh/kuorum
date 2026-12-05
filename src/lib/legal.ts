// Correo para dudas y derechos ARCO. Vive en una variable de entorno (solo
// servidor) para no dejarlo en el repositorio. Si falta, las páginas lo dicen.
export function correoContacto(): string | null {
  const correo = process.env.CONTACTO_CORREO?.trim();
  return correo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? correo : null;
}

// Fecha de la versión vigente de los dos documentos.
export const ACTUALIZADO = "4 de diciembre de 2026";
