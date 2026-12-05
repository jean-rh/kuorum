import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseAnonKey, supabaseUrl } from "@/lib/supabase/env";

// Next 16 renombró "middleware" a "proxy". Aquí:
// 1. Se renueva la sesión de Supabase (los server components no pueden
//    escribir cookies, así que el refresco del token pasa aquí).
// 2. Se protege /panel: sin sesión, a /entrar.
// Es un filtro rápido; las páginas vuelven a verificar la sesión.
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(porGuardar, encabezados) {
        for (const { name, value } of porGuardar) request.cookies.set(name, value);
        respuesta = NextResponse.next({ request });
        for (const { name, value, options } of porGuardar) {
          respuesta.cookies.set(name, value, options);
        }
        // Encabezados anti-caché que pide @supabase/ssr al renovar tokens.
        for (const [clave, valor] of Object.entries(encabezados ?? {})) {
          respuesta.headers.set(clave, valor);
        }
      },
    },
  });

  // getClaims valida la firma del JWT (no basta con leer la cookie).
  const { data } = await supabase.auth.getClaims();
  const conSesion = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  if (!conSesion && (pathname === "/panel" || pathname.startsWith("/panel/"))) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/entrar";
    destino.search = "";
    destino.searchParams.set("siguiente", pathname + search);
    return redirigirConCookies(destino, respuesta);
  }

  if (conSesion && (pathname === "/entrar" || pathname === "/entrar/jurado")) {
    const destino = request.nextUrl.clone();
    destino.pathname = "/panel";
    destino.search = "";
    return redirigirConCookies(destino, respuesta);
  }

  return respuesta;
}

// Una redirección nueva perdería las cookies recién renovadas: se copian.
function redirigirConCookies(destino: URL, base: NextResponse) {
  const redireccion = NextResponse.redirect(destino);
  for (const cookie of base.cookies.getAll()) redireccion.cookies.set(cookie);
  return redireccion;
}

export const config = {
  matcher: [
    // Todo menos estáticos, imágenes, el webhook de pey, el cron y la salud (no usan sesión).
    "/((?!_next/static|_next/image|favicon.ico|api/webhooks|api/cron|api/salud|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
