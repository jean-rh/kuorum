"use server";

import { headers } from "next/headers";
import { z } from "zod";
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

  const origen = await origenDelSitio();
  const retorno = new URL("/auth/callback", origen);
  retorno.searchParams.set("siguiente", rutaInternaSegura(datos.data.siguiente));

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: datos.data.correo,
    options: { emailRedirectTo: retorno.toString() },
  });

  if (error) {
    console.warn("[entrar] signInWithOtp falló", error.status, error.code);
    const mensaje =
      error.status === 429
        ? "Pediste muchos enlaces seguidos. Espera un minuto e inténtalo de nuevo."
        : "No pudimos enviar el enlace. Inténtalo de nuevo.";
    return { estado: "error", mensaje };
  }

  return { estado: "enviado", correo: datos.data.correo };
}

// Supabase solo acepta redirecciones a URLs de su lista permitida, así que
// un encabezado manipulado no puede mandar el enlace a otro dominio.
async function origenDelSitio(): Promise<string> {
  const h = await headers();
  const origen = z.url().safeParse(h.get("origin"));
  if (origen.success) return new URL(origen.data).origin;

  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const protocolo = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocolo}://${host}`;
}
