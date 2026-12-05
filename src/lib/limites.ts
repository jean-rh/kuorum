import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

// IP de quien hace la petición, para los límites de intentos (este archivo y
// "¿Perdiste tu comprobante?").
//
// Por qué se confía en x-forwarded-for: Kuorum corre en Vercel, y Vercel
// reescribe x-forwarded-for y x-real-ip en su borde con la IP real del
// cliente; lo que mande el navegador en esos encabezados se descarta. Por eso
// el primer valor no se puede falsificar ahí.
//
// OJO si algún día se despliega fuera de Vercel (otro hosting, un proxy o un
// CDN propio delante): esos encabezados los podría escribir el cliente, y
// cambiándolos en cada intento se saltaría el límite. En ese caso hay que leer
// solo el encabezado que escribe ese proxy de confianza (p. ej. el último
// valor que agrega el balanceador) y nunca el primero.
export async function ipDelCliente(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "sin-ip";
}

// Límite de intentos por IP para las acciones públicas que crean apartados o
// cobros (0025_limite_intentos.sql). Generoso a propósito: en México muchos
// celulares salen a internet con la misma IP (CGNAT) y en un evento la red
// puede ser compartida. Ajusta aquí si hace falta.
const LIMITES = {
  // Apartar, apuntarse, apartar para un equipo y unirse a un equipo.
  apartar: { maximo: 30, ventanaSegundos: 10 * 60 },
  // Cambiar de método (nuevo cobro o push) y "Yo te cubro".
  cobro: { maximo: 30, ventanaSegundos: 10 * 60 },
} as const;

export type AccionLimitada = keyof typeof LIMITES;

export const MENSAJE_LIMITE = "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a probar.";

// true = puede seguir. Si la base falla (o le falta 0025), deja pasar y lo
// registra: el límite es una protección extra, no debe tumbar las ventas.
export async function dentroDelLimite(accion: AccionLimitada): Promise<boolean> {
  const ip = await ipDelCliente();
  // Solo el hash llega a la base, nunca la IP.
  const ipHash = createHash("sha256").update(`kuorum-limite:${ip}`).digest("hex");
  const { maximo, ventanaSegundos } = LIMITES[accion];

  const { data, error } = await createAdminClient().rpc("limitar_intento", {
    p_ip: ipHash,
    p_accion: accion,
    p_maximo: maximo,
    p_ventana_segundos: ventanaSegundos,
  });
  if (error) {
    console.error("[límite] No se pudo revisar el límite de intentos", accion, error.code, error.message);
    return true;
  }
  if (data === false) console.warn(`[límite] Intentos de más: accion=${accion}`);
  return data !== false;
}
