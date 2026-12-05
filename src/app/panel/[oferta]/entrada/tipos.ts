// Respuesta de registrarEntrada. Compartido por la acción y la pantalla.

export type ResultadoEntrada =
  | { tipo: "entro" | "ya_entro"; alias: string; equipo: string | null; personas: number; numRef: string; hora: string }
  | { tipo: "no_pagado" | "devuelto"; alias: string | null; numRef: string | null }
  | { tipo: "otra_oferta" | "no_existe" | "no_es_kuorum" | "folio_invalido" | "sin_sesion" | "error" };

// Saca el código del comprobante del texto del QR: la URL /c/[codigo] de
// Kuorum (de cualquier dominio: el servidor revisa el código, no la URL) o el
// código solo. null si no es un comprobante de Kuorum.
export function codigoDelQr(texto: string): string | null {
  const limpio = texto.trim();
  const enUrl = /\/c\/([0-9a-f]{64})(?:[/?#]|$)/i.exec(limpio);
  if (enUrl) return enUrl[1].toLowerCase();
  return /^[0-9a-f]{64}$/i.test(limpio) ? limpio.toLowerCase() : null;
}
