import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rutaInternaSegura } from "@/lib/redireccion";
import { createClient } from "@/lib/supabase/server";

// Aquí llega el enlace mágico. Soporta los dos formatos de Supabase:
// - ?code=...                      (PKCE, plantilla de correo por defecto)
// - ?token_hash=...&type=email     (plantilla personalizada con {{ .TokenHash }})
const parametros = z.object({
  code: z.string().min(1).max(500).optional(),
  token_hash: z.string().min(1).max(500).optional(),
  type: z.enum(["email", "magiclink", "signup"]).optional(),
  siguiente: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const consulta = parametros.safeParse(Object.fromEntries(url.searchParams));

  const fallo = new URL("/entrar", url.origin);
  fallo.searchParams.set("error", "enlace");

  if (!consulta.success) return NextResponse.redirect(fallo);

  const { code, token_hash, type, siguiente } = consulta.data;
  const supabase = await createClient();

  let error: unknown = null;
  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (token_hash && type) {
    ({ error } = await supabase.auth.verifyOtp({ token_hash, type: type as EmailOtpType }));
  } else {
    return NextResponse.redirect(fallo);
  }

  if (error) {
    console.warn("[auth callback] No se pudo completar el inicio de sesión", error);
    return NextResponse.redirect(fallo);
  }

  return NextResponse.redirect(new URL(rutaInternaSegura(siguiente), url.origin));
}
