import { createClient } from "@supabase/supabase-js";
import { io } from "next/cache";
import { mensajeDeError, registrar } from "@/lib/registro";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const ESPERA_MAXIMA_MS = 5000;

// Salud de Kuorum para un monitor externo gratuito (UptimeRobot, Better Stack,
// etc.): 200 si la app responde y la base contesta, 503 si la base no.
// Solo dice "ok" o "error": nunca datos, versiones ni el detalle del error
// (ese va a los logs). Usa la llave pública, sin sesión, y una consulta que no
// trae filas, así que no necesita secreto.
export async function GET() {
  // Siempre en cada petición: nunca se prerenderiza ni se guarda en caché.
  await io();

  let base: "ok" | "error" = "ok";
  try {
    const supabase = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { error } = await supabase
      .from("offers")
      .select("id", { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(ESPERA_MAXIMA_MS));
    if (error) throw error;
  } catch (error) {
    base = "error";
    registrar("salud_fallida", "error", { mensaje: mensajeDeError(error) });
  }

  return Response.json(
    { estado: base === "ok" ? "ok" : "error", app: "ok", base },
    { status: base === "ok" ? 200 : 503, headers: SIN_CACHE },
  );
}
