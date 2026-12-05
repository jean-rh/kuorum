"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { userAgent } from "next/server";
import { z } from "zod";
import { esquemaQuien } from "@/lib/apartados/esquema";
import { generarCobro, mensajeCobroFallido, metodoPorDispositivo, rutaApartado, rutaIntegrante } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoCubrir = { error?: string };

// Mensajes para los códigos que lanza cubrir_plaza (0013_cubrir.sql).
const MENSAJES: Record<string, string> = {
  equipo_no_encontrado: "No encontramos tu equipo.",
  pago_todo_yo: "En este equipo el capitán paga todo.",
  equipo_confirmado: "Tu equipo ya pagó completo.",
  equipo_vencido: "Se acabó el tiempo de tu equipo.",
  no_puedes_cubrir: "Primero paga tu parte; después puedes cubrir a alguien más.",
  plaza_invalida: "No encontramos ese lugar. Actualiza la página.",
  plaza_ocupada: "Alguien se acaba de unir a ese lugar. Revisa la barra e inténtalo de nuevo.",
  plaza_cubierta: "Alguien más ya está cubriendo ese lugar.",
  plaza_pagada: "Ese lugar ya está pagado.",
};

const esquema = z.object({
  quien: esquemaQuien,
  plaza: z.number().int().min(1).max(100),
  libre: z.boolean(),
  metodo: z.enum(["qr", "push"]).nullable(),
});

// "Yo te cubro": quien ya pagó cubre una plaza pendiente. cubrir_plaza la
// aparta con la reservación bloqueada (si dos lo intentan a la vez, solo uno
// gana) y aquí se genera el cobro por la parte de esa plaza al celular de
// quien cubre. El monto lo calcula la base; aquí no se recibe ninguno.
// También sirve para volver a generar ese cobro o cambiarle el método.
export async function cubrirPlaza(
  quien: unknown,
  plaza: unknown,
  libre: unknown,
  metodo: unknown,
): Promise<EstadoCubrir> {
  const entrada = esquema.safeParse({ quien, plaza, libre, metodo });
  if (!entrada.success) return { error: MENSAJES.plaza_invalida };
  const q = entrada.data.quien;
  if (!(await dentroDelLimite("cobro"))) return { error: MENSAJE_LIMITE };

  // Quién cubre, buscado en la base con lo que trae en su URL.
  const admin = createAdminClient();
  const consulta = admin
    .from("reservations")
    .select("id, offer:offers(slug), members(id, is_captain)")
    .eq("kind", "grupo");
  const { data: r, error } = await (q.tipo === "capitan"
    ? consulta.eq("id", q.id)
    : consulta.eq("invite_token", q.token)
  ).maybeSingle<{ id: string; offer: { slug: string } | null; members: { id: string; is_captain: boolean }[] }>();
  if (error) console.error("[cubrir] No se pudo leer el equipo", error.code, error.message);

  const pagador =
    q.tipo === "capitan"
      ? r?.offer?.slug === q.slug
        ? r.members.find((m) => m.is_captain)
        : undefined
      : r?.members.find((m) => m.id === q.id);
  if (!r || !pagador) return { error: MENSAJES.equipo_no_encontrado };

  const { data: cubierto, error: e } = await admin.rpc("cubrir_plaza", {
    p_reservacion_id: r.id,
    p_pagador_id: pagador.id,
    p_plaza: entrada.data.plaza,
    p_libre: entrada.data.libre,
  });
  if (e || typeof cubierto !== "string") {
    const mensaje = e ? MENSAJES[e.message] : undefined;
    if (!mensaje) console.error("[cubrir] cubrir_plaza falló", e?.code, e?.message);
    return { error: mensaje ?? "No pudimos apartar ese lugar. Inténtalo de nuevo." };
  }

  const metodoCobro = entrada.data.metodo ?? metodoPorDispositivo(userAgent({ headers: await headers() }).device.type);
  const cobro = await generarCobro(r.id, metodoCobro, { integranteId: cubierto, pagadorId: pagador.id });
  // El lugar ya quedó a tu nombre: si el cobro falló, la pantalla deja
  // generarlo otra vez.
  if (!cobro.ok) {
    console.error("[cubrir] No se generó el cobro de la cobertura", { motivo: cobro.motivo });
    if (entrada.data.metodo || cobro.motivo === "pagos_no_disponibles") return { error: mensajeCobroFallido(cobro.motivo) };
  }

  redirect(q.tipo === "capitan" ? rutaApartado(q.slug, q.id, "grupo") : rutaIntegrante(q.token, q.id));
}
