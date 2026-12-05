"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { after, userAgent } from "next/server";
import {
  CAMPOS_APARTAR,
  CAMPOS_EQUIPO,
  esquemaSlug,
  validarApartado,
  validarApartadoEquipo,
  type CampoApartar,
  type CampoEquipo,
  type ModoPago,
} from "@/lib/apartados/esquema";
import { generarCobro, liberarApartado, metodoPorDispositivo, rutaApartado } from "@/lib/cobros";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { generarCobrosQuorum } from "@/lib/quorum";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoApartar = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias se regresa al formulario; el celular nunca viaja de vuelta.
  alias?: string;
};

export type EstadoApartarEquipo = {
  errores?: Partial<Record<CampoEquipo, string>>;
  errorGeneral?: string;
  // Lo que se puede regresar al formulario; el celular nunca viaja de vuelta.
  alias?: string;
  equipo?: string;
  modo?: ModoPago;
};

export type EstadoApuntarse = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias se regresa al formulario; el celular nunca viaja de vuelta.
  alias?: string;
  // Lo que regresó comprometerse, para la pantalla "¡Ya estás apuntado!".
  // `ruta` es su link de compromiso: ahí paga cuando se junte el mínimo.
  apuntado?: { compromisos: number; minimo: number; alcanzoMinimo: boolean; ruta: string };
};

// Mensajes para los códigos que lanzan apartar_lugar (0005_apartar.sql) y
// apartar_equipo (0010_equipos.sql).
const MENSAJES: Record<string, string> = {
  sin_lugares: "Ya no quedan lugares. Alguien apartó el último justo antes que tú.",
  celular_con_apartado: "Este celular ya tiene un lugar apartado en esta oferta. Termina ese pago primero.",
  oferta_cerrada: "Esta oferta ya cerró.",
  oferta_no_encontrada: "No encontramos esta oferta.",
  solo_individual: "Esta oferta es por equipos: muy pronto vas a poder apartar desde aquí.",
  todo_o_nada_no_disponible: "Esta oferta es Todo o nada: apúntate mientras se junta el mínimo.",
  minimo_alcanzado: "¡Ya se juntó el mínimo! Recarga la página para apartar tu lugar.",
  alias_invalido: "Revisa tu alias.",
  celular_invalido: "Revisa tu celular: deben ser 10 dígitos.",
  solo_equipos: "Esta oferta es individual: cada quien aparta su lugar.",
  nombre_equipo_invalido: "Revisa el nombre de tu equipo.",
  modo_invalido: "Elige cómo van a pagar.",
  celular_ya_apuntado: "Este celular ya está apuntado en esta oferta.",
  sin_minimo: "Esta oferta no es Todo o nada: aparta tu lugar directamente.",
  monto_excedido: "El total del equipo pasa del máximo de $1,000,000 por cobro CoDi. Elige “Cada quien paga lo suyo”.",
};

const MENSAJES_EQUIPO: Record<string, string> = {
  ...MENSAJES,
  sin_lugares: "Ya no quedan equipos disponibles. Alguien apartó el último justo antes que tú.",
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

  const { device } = userAgent({ headers: await headers() });
  const cobro = await generarCobro(idReservacion, metodoPorDispositivo(device.type));
  if (!cobro.ok) {
    await liberarApartado(idReservacion);
    return { errorGeneral: "No pudimos generar el cobro. Inténtalo de nuevo.", alias: validacion.datos.alias };
  }

  redirect(rutaApartado(slug.data, idReservacion, "individual"));
}

// Respuesta de comprometerse (0014_todo_o_nada.sql): una fila.
const esquemaCompromiso = z
  .array(
    z.object({
      reservacion: z.uuid(),
      compromisos: z.number().int(),
      minimo: z.number().int(),
      alcanzo_minimo: z.boolean(),
    }),
  )
  .length(1);

// Todo o nada: la persona se apunta sin cobro. Se le cobra hasta que se junte
// el mínimo; si no se junta antes de la fecha límite, no se cobra a nadie.
export async function apuntarse(
  slugCrudo: string,
  _anterior: EstadoApuntarse,
  formulario: FormData,
): Promise<EstadoApuntarse> {
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const validacion = validarApartado(valores);
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias };

  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const { data, error } = await createAdminClient().rpc("comprometerse", {
    p_offer_id: oferta.id,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
  });

  const fila = error ? null : esquemaCompromiso.safeParse(data);
  if (!fila?.success) {
    const mensaje = error ? MENSAJES[error.message] : undefined;
    if (!mensaje) console.error("[apuntarse] comprometerse falló", error?.code, error?.message);
    return {
      errorGeneral: mensaje ?? "No pudimos apuntarte. Inténtalo de nuevo.",
      alias: validacion.datos.alias,
    };
  }

  const { reservacion, compromisos, minimo, alcanzo_minimo } = fila.data[0];

  // Este compromiso juntó el mínimo: comprometerse ya pasó a todos a 'apartado'
  // en su transacción. Los cobros push se crean después de responder, uno por
  // persona; si alguno falla queda marcado para reintentar (src/lib/quorum.ts).
  if (alcanzo_minimo) after(() => generarCobrosQuorum(oferta.id));

  // Vuelve a pintar la página con el marcador al día.
  refresh();
  return {
    alias: validacion.datos.alias,
    apuntado: {
      compromisos,
      minimo,
      alcanzoMinimo: alcanzo_minimo,
      ruta: rutaApartado(slug.data, reservacion, "individual"),
    },
  };
}

// "Apartar para mi equipo": el capitán aparta 1 equipo y se le genera su cobro
// (el total con "Pago todo yo" o solo su parte con "Cada quien paga lo suyo").
export async function apartarEquipo(
  slugCrudo: string,
  _anterior: EstadoApartarEquipo,
  formulario: FormData,
): Promise<EstadoApartarEquipo> {
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_EQUIPO) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }
  const devolver = {
    alias: valores.alias,
    equipo: valores.equipo,
    modo: valores.modo === "todo" || valores.modo === "dividido" ? (valores.modo as ModoPago) : undefined,
  };

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const validacion = validarApartadoEquipo(valores);
  if (!validacion.ok) return { errores: validacion.errores, ...devolver };

  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const { data: idReservacion, error } = await createAdminClient().rpc("apartar_equipo", {
    p_offer_id: oferta.id,
    p_team_name: validacion.datos.equipo,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
    p_payment_mode: validacion.datos.modo,
  });

  if (error || typeof idReservacion !== "string") {
    const mensaje = error ? MENSAJES_EQUIPO[error.message] : undefined;
    if (!mensaje) console.error("[apartar equipo] apartar_equipo falló", error?.code, error?.message);
    return { errorGeneral: mensaje ?? "No pudimos apartar el lugar de tu equipo. Inténtalo de nuevo.", ...devolver };
  }

  const { device } = userAgent({ headers: await headers() });
  const cobro = await generarCobro(idReservacion, metodoPorDispositivo(device.type));
  if (!cobro.ok) {
    await liberarApartado(idReservacion);
    return { errorGeneral: "No pudimos generar el cobro. Inténtalo de nuevo.", ...devolver };
  }

  redirect(rutaApartado(slug.data, idReservacion, "grupo"));
}
