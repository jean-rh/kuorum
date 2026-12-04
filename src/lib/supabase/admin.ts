import "server-only";

import { createClient } from "@supabase/supabase-js";
import { supabaseUrl } from "./env";

// Cliente con la llave service_role: se salta RLS. Úsalo solo en código de
// servidor que ya validó la entrada (webhook de pey, creación de cobros, etc.).
// "server-only" hace fallar el build si algún componente de cliente lo importa.
export function createAdminClient() {
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!llave) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el entorno.");

  return createClient(supabaseUrl(), llave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
