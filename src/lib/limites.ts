import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

// IP de quien hace la petición. En Vercel, x-forwarded-for la pone Vercel (el
// primer valor es el cliente) y no se puede falsificar; detrás de otro proxy
// habría que confiar solo en el encabezado que ese proxy escribe.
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
