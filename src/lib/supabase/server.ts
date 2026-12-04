import "server-only";

import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { supabaseAnonKey, supabaseUrl } from "./env";

// Cliente para server components, server actions y route handlers.
// Actúa como el usuario de la sesión (llave anon + cookies), así que respeta RLS.
export async function createClient() {
  const almacen = await cookies();
  // Supabase lee la hora (Date.now) para revisar si el token venció. Con Partial
  // Prefetching, cookies() se resuelve durante el prerender: io() saca todo lo
  // que sigue del prerender. En peticiones, actions y route handlers no espera nada.
  await io();

  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return almacen.getAll();
      },
      setAll(porGuardar) {
        try {
          for (const { name, value, options } of porGuardar) {
            almacen.set(name, value, options);
          }
        } catch {
          // Los server components no pueden escribir cookies. No pasa nada:
          // el proxy (src/proxy.ts) ya renueva la sesión en cada petición.
        }
      },
    },
  });
}
