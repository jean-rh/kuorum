"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { rutaInternaSegura } from "@/lib/redireccion";
import { createClient } from "@/lib/supabase/server";
import { cayoEnLaTrampa } from "@/lib/trampa";

export type EstadoJurado = { estado: "inicial" } | { estado: "error"; mensaje: string };

// Acceso con contraseña SOLO para la cuenta del jurado: la crea
// `npm run jurado:crear` con app_metadata.jurado = true (solo service_role
// puede escribir app_metadata). Cualquier otra cuenta, aunque tenga
// contraseña, se rechaza y su sesión se cierra. No hay registro con contraseña.
const entrada = z.object({
  correo: z.email("Escribe un correo válido.").max(254).transform((c) => c.trim().toLowerCase()),
  contrasena: z.string().min(1, "Escribe la contraseña.").max(200),
  siguiente: z.string().max(200).optional(),
});

const MENSAJE_DATOS = "El correo o la contraseña no son correctos.";

export async function entrarJurado(_anterior: EstadoJurado, formulario: FormData): Promise<EstadoJurado> {
  const datos = entrada.safeParse({
    correo: formulario.get("correo"),
    contrasena: formulario.get("contrasena"),
    siguiente: formulario.get("siguiente") ?? undefined,
  });
  if (!datos.success) {
    return { estado: "error", mensaje: datos.error.issues[0]?.message ?? MENSAJE_DATOS };
  }
  if (cayoEnLaTrampa(formulario)) return { estado: "error", mensaje: MENSAJE_DATOS };
  // Contra adivinar la contraseña: pocos intentos por IP y por correo.
  if (!(await dentroDelLimite("jurado", datos.data.correo))) return { estado: "error", mensaje: MENSAJE_LIMITE };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: datos.data.correo,
    password: datos.data.contrasena,
  });

  if (error || !data.user) {
    console.warn("[jurado] signInWithPassword falló", { status: error?.status, code: error?.code });
    return { estado: "error", mensaje: error?.status === 429 ? MENSAJE_LIMITE : MENSAJE_DATOS };
  }

  if (data.user.app_metadata?.jurado !== true) {
    // Mismo mensaje que con datos incorrectos: no se dice que la cuenta existe.
    await supabase.auth.signOut({ scope: "local" });
    console.warn("[jurado] Acceso con contraseña de una cuenta que no es del jurado");
    return { estado: "error", mensaje: MENSAJE_DATOS };
  }

  redirect(rutaInternaSegura(datos.data.siguiente));
}
