"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export async function cerrarSesion() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/entrar");
}

export type ResultadoResolver = { ok: true } | { ok: false; error: string };

const esquemaNumRef = z.string().regex(/^[0-9]{1,7}$/);

// "Marcar como resuelto" en Pagos por atender. resolver_pago (0016_panel.sql)
// solo toca cobros de ofertas del usuario de la sesión que estén en revisar o
// reembolso pendiente. El estado del cobro no cambia: solo se marca atendido.
export async function marcarResuelto(numRef: unknown): Promise<ResultadoResolver> {
  const ref = esquemaNumRef.safeParse(numRef);
  if (!ref.success) return { ok: false, error: "No encontramos ese pago." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { ok: false, error: "Tu sesión terminó. Vuelve a entrar." };

  const { error } = await supabase.rpc("resolver_pago", { p_num_ref: ref.data });
  if (error) {
    if (error.message.includes("pago_no_encontrado")) {
      return { ok: false, error: "Ese pago ya no está pendiente. Actualiza la página." };
    }
    console.error("[panel] No se pudo resolver el pago", error.code, error.message);
    return { ok: false, error: "No pudimos marcarlo. Inténtalo de nuevo." };
  }

  refresh();
  return { ok: true };
}
