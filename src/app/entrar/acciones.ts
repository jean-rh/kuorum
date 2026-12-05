"use server";

import { z } from "zod";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { cayoEnLaTrampa } from "@/lib/trampa";
import { origenDelSitio } from "@/lib/origen";
import { rutaInternaSegura } from "@/lib/redireccion";
import { createClient } from "@/lib/supabase/server";

export type EstadoEnlace =
  | { estado: "inicial" }
  | { estado: "enviado"; correo: string }
  | { estado: "error"; mensaje: string };

const entrada = z.object({
  correo: z.email("Escribe un correo válido.").max(254).transform((c) => c.trim().toLowerCase()),
  siguiente: z.string().max(200).optional(),
});

export async function enviarEnlace(
  _anterior: EstadoEnlace,
  formulario: FormData,
): Promise<EstadoEnlace> {
  const datos = entrada.safeParse({
    correo: formulario.get("correo"),
    siguiente: formulario.get("siguiente") ?? undefined,
  });
  if (!datos.success) {
    return { estado: "error", mensaje: datos.error.issues[0]?.message ?? "Revisa tu correo." };
  }

  // Trampa: se responde como si se hubiera mandado, sin mandar nada.
  if (cayoEnLaTrampa(formulario)) return { estado: "enviado", correo: datos.data.correo };
  if (!(await dentroDelLimite("entrar", datos.data.correo))) return { estado: "error", mensaje: MENSAJE_LIMITE };

  const origen = await origenDelSitio();
  const retorno = new URL("/auth/callback", origen);
  retorno.searchParams.set("siguiente", rutaInternaSegura(datos.data.siguiente));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: datos.data.correo,
    options: { emailRedirectTo: retorno.toString() },
  });

  if (error) {
    console.warn("[entrar] signInWithOtp falló", {
      name: error.name,
      message: error.message,
      status: error.status,
      code: error.code,
      cause: (error as { cause?: unknown }).cause,
      configuracion: {
        url: describirVariable(process.env.NEXT_PUBLIC_SUPABASE_URL),
        anonKey: describirVariable(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
      },
    });
    const mensaje =
      error.status === 429
        ? MENSAJE_LIMITE
        : "No pudimos enviar el enlace. Inténtalo de nuevo.";
    return { estado: "error", mensaje };
  }

  return { estado: "enviado", correo: datos.data.correo };
}

// Para diagnóstico: nunca imprime el valor, solo si existe y cuánto mide.
function describirVariable(valor: string | undefined) {
  return valor ? { existe: true, longitud: valor.length } : { existe: false };
}
