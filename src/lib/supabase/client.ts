import { createBrowserClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "./env";

// Cliente para componentes de cliente. Usa la llave anon: todo pasa por RLS.
export function createClient() {
  return createBrowserClient(supabaseUrl(), supabaseAnonKey());
}
