import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { registrar } from "@/lib/registro";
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

// Límites contra abuso (0025_limite_intentos.sql y 0028_limites_abuso.sql).
// Cada acción tiene un máximo por IP y, si aplica, otro por celular o correo
// ("clave"), en la misma ventana. Se cuentan en la base, no en memoria: en
// Vercel cada petición puede correr en un servidor distinto.
//
// El de IP es más generoso a propósito: en México muchos celulares salen a
// internet con la misma IP (CGNAT) y en un evento la red puede ser compartida.
// El de celular sí es estricto. Ajusta aquí si hace falta.
const DIEZ_MINUTOS = 10 * 60;
export const LIMITES = {
  // Apartar (individual) y "Apartar para mi equipo".
  apartar: { ip: 30, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // Unirse a un equipo con el link de invitación.
  unirse: { ip: 30, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // "Me apunto" en Todo o nada.
  apuntarse: { ip: 30, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // "Avísame si se libera un lugar" (lista de espera).
  espera: { ip: 30, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // Cambiar de método (nuevo cobro o push), "Yo te cubro" y "Pagar" desde la lista de espera.
  cobro: { ip: 30, clave: null, ventanaSegundos: DIEZ_MINUTOS },
  // Pedir el enlace para entrar al panel (clave = correo).
  entrar: { ip: 10, clave: 3, ventanaSegundos: DIEZ_MINUTOS },
  // Acceso con contraseña de la cuenta del jurado (clave = correo).
  jurado: { ip: 10, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // Escribir el código de 6 dígitos del correo (clave = correo): pocos intentos
  // para que no se pueda adivinar.
  codigo: { ip: 30, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // "¿Perdiste tu comprobante?" (además del límite propio de 0020_recuperar.sql).
  recuperar: { ip: 5, clave: 5, ventanaSegundos: DIEZ_MINUTOS },
  // Abrir /c/[codigo] para verificar un comprobante.
  comprobante: { ip: 60, clave: null, ventanaSegundos: DIEZ_MINUTOS },
  // "Escríbele al organizador" (/o/[slug]/whatsapp): que no se puedan juntar
  // los WhatsApp de todas las ofertas.
  whatsapp: { ip: 30, clave: null, ventanaSegundos: DIEZ_MINUTOS },
} as const satisfies Record<string, { ip: number; clave: number | null; ventanaSegundos: number }>;

export type AccionLimitada = keyof typeof LIMITES;

export const MENSAJE_LIMITE = "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.";

function hash(texto: string) {
  return createHash("sha256").update(texto).digest("hex");
}

// true = puede seguir. `clave` es el celular (10 dígitos) o el correo ya
// validados; a la base solo llega su hash, igual que el de la IP.
// Si la base falla, deja pasar y lo registra: el límite es una protección
// extra, no debe tumbar las ventas.
export async function dentroDelLimite(accion: AccionLimitada, clave?: string): Promise<boolean> {
  const limite = LIMITES[accion];
  const ipHash = hash(`kuorum-limite:${await ipDelCliente()}`);
  const claveHash = limite.clave !== null && clave ? hash(`kuorum-clave:${clave.trim().toLowerCase()}`) : null;

  const admin = createAdminClient();
  let { data, error } = await admin.rpc("limitar_accion", {
    p_accion: accion,
    p_ip: ipHash,
    p_maximo_ip: limite.ip,
    p_clave: claveHash,
    p_maximo_clave: claveHash ? limite.clave : null,
    p_ventana_segundos: limite.ventanaSegundos,
  });

  // Base sin 0028: al menos el límite por IP de 0025.
  if (error?.code === "PGRST202") {
    ({ data, error } = await admin.rpc("limitar_intento", {
      p_ip: ipHash,
      p_accion: accion,
      p_maximo: limite.ip,
      p_ventana_segundos: limite.ventanaSegundos,
    }));
  }

  if (error) {
    console.error("[límite] No se pudo revisar el límite de intentos", accion, error.code, error.message);
    return true;
  }
  // Sin IP ni celular: solo la acción y si llevaba clave.
  if (data === false) {
    registrar("limite_alcanzado", "warn", {
      accion,
      mensaje: claveHash ? "Límite por IP o por celular/correo" : "Límite por IP",
    });
  }
  return data !== false;
}
