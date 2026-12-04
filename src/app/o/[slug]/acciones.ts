"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { userAgent } from "next/server";
import { CAMPOS_APARTAR, esquemaSlug, validarApartado, type CampoApartar } from "@/lib/apartados/esquema";
import { generarCobro, liberarApartado } from "@/lib/cobros";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoApartar = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias se regresa al formulario; el celular nunca viaja de vuelta.
  alias?: string;
};

// Mensajes para los códigos que lanza apartar_lugar (0005_apartar.sql).
const MENSAJES: Record<string, string> = {
  sin_lugares: "Ya no quedan lugares. Alguien apartó el último justo antes que tú.",
  celular_con_apartado: "Este celular ya tiene un lugar apartado en esta oferta. Termina ese pago primero.",
  oferta_cerrada: "Esta oferta ya cerró.",
  oferta_no_encontrada: "No encontramos esta oferta.",
  solo_individual: "Esta oferta es por equipos: muy pronto vas a poder apartar desde aquí.",
  todo_o_nada_no_disponible: "Esta oferta es Todo o nada: muy pronto vas a poder apartar desde aquí.",
  alias_invalido: "Revisa tu alias.",
  celular_invalido: "Revisa tu celular: deben ser 10 dígitos.",
};

export async function apartarLugar(
  slugCrudo: string,
  _anterior: EstadoApartar,
  formulario: FormData,
): Promise<EstadoApartar> {
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const validacion = validarApartado(valores);
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias };

  // Solo ofertas publicadas; la función vuelve a revisar todo dentro de la transacción.
  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const { data: idReservacion, error } = await createAdminClient().rpc("apartar_lugar", {
    p_offer_id: oferta.id,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
  });

  if (error || typeof idReservacion !== "string") {
    const mensaje = error ? MENSAJES[error.message] : undefined;
    if (!mensaje) console.error("[apartar] apartar_lugar falló", error?.code, error?.message);
    return {
      errorGeneral: mensaje ?? "No pudimos apartar tu lugar. Inténtalo de nuevo.",
      alias: validacion.datos.alias,
    };
  }

  // En celular no se puede escanear la propia pantalla: el cobro llega como push.
  const { device } = userAgent({ headers: await headers() });
  const metodo = device.type === "mobile" || device.type === "tablet" ? "push" : "qr";

  const cobro = await generarCobro(idReservacion, metodo);
  if (!cobro.ok) {
    await liberarApartado(idReservacion);
    return { errorGeneral: "No pudimos generar el cobro. Intenta de nuevo.", alias: validacion.datos.alias };
  }

  redirect(`/o/${slug.data}/apartado/${idReservacion}`);
}
