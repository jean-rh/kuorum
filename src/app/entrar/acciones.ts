"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { cayoEnLaTrampa } from "@/lib/trampa";
import { origenDelSitio } from "@/lib/origen";
import { rutaInternaSegura } from "@/lib/redireccion";
import { createClient } from "@/lib/supabase/server";

export type EstadoEnlace =
  | { estado: "inicial" }
  | { estado: "enviado"; correo: string }
  // Límite de correos (de Supabase o el nuestro): el código del último correo sigue sirviendo.
  | { estado: "limite"; correo: string }
  | { estado: "error"; mensaje: string };

export type EstadoCodigo = { estado: "inicial" } | { estado: "error"; mensaje: string };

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
  if (!(await dentroDelLimite("entrar", datos.data.correo))) return { estado: "limite", correo: datos.data.correo };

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
    // Supabase limita los correos por hora y por destinatario
    // (over_email_send_rate_limit, 429).
    if (error.status === 429 || error.code === "over_email_send_rate_limit") {
      return { estado: "limite", correo: datos.data.correo };
    }
    return { estado: "error", mensaje: "No pudimos enviar el enlace. Inténtalo de nuevo." };
  }

  return { estado: "enviado", correo: datos.data.correo };
}

const entradaCodigo = z.object({
  correo: z.email().max(254).transform((c) => c.trim().toLowerCase()),
  // Se aceptan espacios o guiones al pegar ("123 456", "123-456").
  codigo: z
    .string()
    .max(20)
    .transform((c) => c.replace(/[\s-]/g, ""))
    .pipe(z.string().regex(/^\d{6}$/, "El código son 6 números.")),
  siguiente: z.string().max(200).optional(),
});

const MENSAJE_CODIGO = "Ese código no es correcto o ya venció. Revísalo o pide otro.";

// Alternativa al enlace: el mismo correo trae un código de 6 dígitos
// ({{ .Token }} en la plantilla de Supabase, ver supabase/templates/).
export async function verificarCodigo(
  _anterior: EstadoCodigo,
  formulario: FormData,
): Promise<EstadoCodigo> {
  const datos = entradaCodigo.safeParse({
    correo: formulario.get("correo"),
    codigo: formulario.get("codigo"),
    siguiente: formulario.get("siguiente") ?? undefined,
  });
  if (!datos.success) {
    const problema = datos.error.issues.find((i) => i.path[0] === "codigo");
    return { estado: "error", mensaje: problema?.message ?? "Vuelve a pedir el código." };
  }
  if (cayoEnLaTrampa(formulario)) return { estado: "error", mensaje: MENSAJE_CODIGO };
  // Contra adivinar el código: pocos intentos por correo.
  if (!(await dentroDelLimite("codigo", datos.data.correo))) return { estado: "error", mensaje: MENSAJE_LIMITE };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: datos.data.correo,
    token: datos.data.codigo,
    type: "email",
  });

  if (error) {
    console.warn("[entrar] verifyOtp falló", { status: error.status, code: error.code });
    return { estado: "error", mensaje: error.status === 429 ? MENSAJE_LIMITE : MENSAJE_CODIGO };
  }

  // La misma redirección segura que el enlace (/auth/callback).
  redirect(rutaInternaSegura(datos.data.siguiente));
}

// Para diagnóstico: nunca imprime el valor, solo si existe y cuánto mide.
function describirVariable(valor: string | undefined) {
  return valor ? { existe: true, longitud: valor.length } : { existe: false };
}
