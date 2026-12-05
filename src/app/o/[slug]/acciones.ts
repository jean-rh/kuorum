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
import { generarCobro, liberarApartado, mensajeCobroFallido, metodoPorDispositivo, rutaApartado } from "@/lib/cobros";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { textosUnidad } from "@/lib/ofertas/textos";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { rutaApartadoPendiente } from "@/lib/apartados/pendiente";
import { cayoEnLaTrampa } from "@/lib/trampa";
import { generarCobrosQuorum } from "@/lib/quorum";
import { rutaEspera } from "@/lib/espera";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoApartar = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias y la cantidad se regresan al formulario; el celular nunca viaja de vuelta.
  alias?: string;
  cantidad?: string;
};

export type EstadoApartarEquipo = {
  errores?: Partial<Record<CampoEquipo, string>>;
  errorGeneral?: string;
  // Lo que se puede regresar al formulario; el celular nunca viaja de vuelta.
  alias?: string;
  equipo?: string;
  modo?: ModoPago;
};

export type EstadoEspera = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias se regresa al formulario; el celular nunca viaja de vuelta.
  alias?: string;
};

export type EstadoApuntarse = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias y la cantidad se regresan al formulario; el celular nunca viaja de vuelta.
  alias?: string;
  cantidad?: string;
  // Lo que regresó comprometerse, para la pantalla "¡Ya estás apuntado!".
  // `ruta` es su link de compromiso: ahí paga cuando se junte el mínimo.
  apuntado?: { compromisos: number; minimo: number; alcanzoMinimo: boolean; ruta: string };
};

// Mensajes para los códigos que lanzan apartar_lugar (0005_apartar.sql) y
// apartar_equipo (0010_equipos.sql).
const MENSAJES: Record<string, string> = {
  sin_lugares: "Ya no quedan lugares. Alguien apartó el último justo antes que tú.",
  celular_con_apartado: "Este celular ya tiene un apartado sin pagar en esta oferta. Págalo primero o espera a que venza.",
  oferta_cerrada: "Esta oferta ya cerró.",
  oferta_no_encontrada: "No encontramos esta oferta.",
  solo_individual: "Esta oferta es por equipos: muy pronto vas a poder apartar desde aquí.",
  todo_o_nada_no_disponible: "Esta oferta es Todo o nada: apúntate con “Me apunto”.",
  minimo_alcanzado: "¡Ya se juntó el mínimo! Recarga la página para apartar tu lugar.",
  alias_invalido: "Revisa tu alias.",
  celular_invalido: "Revisa tu celular: deben ser 10 dígitos.",
  solo_equipos: "Esta oferta es individual: cada quien aparta su lugar.",
  nombre_equipo_invalido: "Revisa el nombre de tu equipo.",
  modo_invalido: "Elige cómo van a pagar.",
  celular_ya_apuntado: "Este celular ya está apuntado en esta oferta. Cuando se junte el mínimo y pagues, puedes pedir más.",
  cantidad_invalida: "Revisa cuántos quieres: no puede ser más de lo que hay.",
  sin_minimo: "Esta oferta no es Todo o nada: aparta tu lugar directamente.",
  hay_lugar: "¡Hay lugar! Cierra esto y aparta el tuyo antes de que se acabe.",
  celular_en_fila: "Este celular ya está en la fila con otro nombre.",
  monto_excedido: "El total del equipo pasa del máximo de $1,000,000 por cobro CoDi. Elige “Cada quien paga lo suyo”.",
};

// Apartar o apuntarse con cantidad: mensajes que dependen de la oferta.
function mensajeIndividual(codigo: string, maximo: number | null, singular: string, plural: string) {
  if (codigo === "sin_lugares") return `No quedan suficientes ${plural} para esa cantidad. Prueba con menos.`;
  if (codigo === "maximo_por_persona" && maximo) {
    return `El máximo es de ${maximo.toLocaleString("es-MX")} ${maximo === 1 ? singular : plural} por persona, contando lo que ya pagaste con este celular.`;
  }
  if (codigo === "monto_excedido") return "El total pasa del máximo de $1,000,000 por cobro CoDi. Prueba con menos.";
  return MENSAJES[codigo];
}

// Ese celular ya tiene un apartado esperando pago en la oferta (0019 y 0028):
// si es de la misma persona (mismo alias), la manda a él. Si no, regresa y se
// muestra el mensaje de celular_con_apartado.
async function irAlApartadoPendiente(slug: string, ofertaId: string, celular: string, alias: string) {
  const ruta = await rutaApartadoPendiente(slug, ofertaId, celular, alias);
  if (ruta) redirect(ruta);
}

const MENSAJES_EQUIPO: Record<string, string> = {
  ...MENSAJES,
  sin_lugares: "Ya no quedan equipos disponibles. Alguien apartó el último justo antes que tú.",
};

export async function apartarLugar(
  slugCrudo: string,
  _anterior: EstadoApartar,
  formulario: FormData,
): Promise<EstadoApartar> {
  if (cayoEnLaTrampa(formulario)) return {};
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const validacion = validarApartado(valores);
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias, cantidad: valores.cantidad };
  const devolver = { alias: validacion.datos.alias, cantidad: String(validacion.datos.cantidad) };

  // Solo ofertas publicadas; la función vuelve a revisar todo dentro de la transacción.
  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };
  if (!(await dentroDelLimite("apartar", validacion.datos.celular))) return { errorGeneral: MENSAJE_LIMITE, ...devolver };

  // Las unidades se apartan juntas, con un solo cobro por precio × cantidad
  // (lo calcula apartar_lugar, 0019_cantidad.sql).
  const { data: idReservacion, error } = await createAdminClient().rpc("apartar_lugar", {
    p_offer_id: oferta.id,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
    // Con 1 no se manda: así también funciona con la base anterior a 0019.
    ...(validacion.datos.cantidad > 1 ? { p_cantidad: validacion.datos.cantidad } : {}),
  });

  if (error?.message === "celular_con_apartado") {
    await irAlApartadoPendiente(slug.data, oferta.id, validacion.datos.celular, validacion.datos.alias);
  }
  if (error || typeof idReservacion !== "string") {
    const u = textosUnidad(oferta.type, oferta.group_size);
    const mensaje = error ? mensajeIndividual(error.message, oferta.max_per_person, u.singular, u.plural) : undefined;
    if (!mensaje) console.error("[apartar] apartar_lugar falló", error?.code, error?.message);
    return { errorGeneral: mensaje ?? "No pudimos apartar tu lugar. Inténtalo de nuevo.", ...devolver };
  }

  const { device } = userAgent({ headers: await headers() });
  const cobro = await generarCobro(idReservacion, metodoPorDispositivo(device.type));
  if (!cobro.ok) {
    await liberarApartado(idReservacion);
    return { errorGeneral: mensajeCobroFallido(cobro.motivo), ...devolver };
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
  if (cayoEnLaTrampa(formulario)) return {};
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  const validacion = validarApartado(valores);
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias, cantidad: valores.cantidad };
  const devolver = { alias: validacion.datos.alias, cantidad: String(validacion.datos.cantidad) };

  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };
  if (!(await dentroDelLimite("apuntarse", validacion.datos.celular))) return { errorGeneral: MENSAJE_LIMITE, ...devolver };

  // La cantidad cuenta para el mínimo (0019_cantidad.sql).
  const { data, error } = await createAdminClient().rpc("comprometerse", {
    p_offer_id: oferta.id,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
    ...(validacion.datos.cantidad > 1 ? { p_cantidad: validacion.datos.cantidad } : {}),
  });

  if (error?.message === "celular_con_apartado" || error?.message === "celular_ya_apuntado") {
    await irAlApartadoPendiente(slug.data, oferta.id, validacion.datos.celular, validacion.datos.alias);
  }
  const fila = error ? null : esquemaCompromiso.safeParse(data);
  if (!fila?.success) {
    const u = textosUnidad(oferta.type, oferta.group_size);
    const mensaje = error ? mensajeIndividual(error.message, oferta.max_per_person, u.singular, u.plural) : undefined;
    if (!mensaje) console.error("[apuntarse] comprometerse falló", error?.code, error?.message);
    return { errorGeneral: mensaje ?? "No pudimos apuntarte. Inténtalo de nuevo.", ...devolver };
  }

  const { reservacion, compromisos, minimo, alcanzo_minimo } = fila.data[0];

  // Este compromiso juntó el mínimo: comprometerse ya pasó a todos a 'apartado'
  // en su transacción. Los cobros push se crean después de responder, uno por
  // persona; si alguno falla queda marcado para reintentar (src/lib/quorum.ts).
  // Con precio escalonado (0034) no hay cobros todavía: salen al cierre.
  if (alcanzo_minimo && !oferta.tier1_units) after(() => generarCobrosQuorum(oferta.id));

  // Vuelve a pintar la página con el marcador al día.
  refresh();
  return {
    ...devolver,
    apuntado: {
      compromisos,
      minimo,
      alcanzoMinimo: alcanzo_minimo,
      ruta: rutaApartado(slug.data, reservacion, "individual"),
    },
  };
}

// "Avísame si se libera un lugar": la persona se forma en la fila de una oferta
// individual agotada (0032_lista_espera.sql). No se crea ningún cobro: cuando le
// toca lugar, lo ve en su pantalla y solo se le cobra si toca "Pagar".
export async function unirseAListaEspera(
  slugCrudo: string,
  _anterior: EstadoEspera,
  formulario: FormData,
): Promise<EstadoEspera> {
  if (cayoEnLaTrampa(formulario)) return {};
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: MENSAJES.oferta_no_encontrada };

  // Siempre un lugar: la cantidad no se pregunta aquí.
  const validacion = validarApartado({ alias: valores.alias, celular: valores.celular, cantidad: "1" });
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias };
  const devolver = { alias: validacion.datos.alias };

  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: MENSAJES.oferta_no_encontrada };
  if (!(await dentroDelLimite("espera", validacion.datos.celular))) return { errorGeneral: MENSAJE_LIMITE, ...devolver };

  const { data: token, error } = await createAdminClient().rpc("unirse_lista_espera", {
    p_offer_id: oferta.id,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
  });

  if (error?.message === "celular_con_apartado") {
    await irAlApartadoPendiente(slug.data, oferta.id, validacion.datos.celular, validacion.datos.alias);
  }
  if (error?.message === "hay_lugar") refresh();
  if (error || typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) {
    const u = textosUnidad(oferta.type, oferta.group_size);
    const mensaje = error ? mensajeIndividual(error.message, oferta.max_per_person, u.singular, u.plural) : undefined;
    if (!mensaje) console.error("[lista de espera] unirse_lista_espera falló", error?.code, error?.message);
    return { errorGeneral: mensaje ?? "No pudimos formarte en la fila. Inténtalo de nuevo.", ...devolver };
  }

  redirect(rutaEspera(slug.data, token));
}

// "Apartar para mi equipo": el capitán aparta 1 equipo y se le genera su cobro
// (el total con "Pago todo yo" o solo su parte con "Cada quien paga lo suyo").
export async function apartarEquipo(
  slugCrudo: string,
  _anterior: EstadoApartarEquipo,
  formulario: FormData,
): Promise<EstadoApartarEquipo> {
  if (cayoEnLaTrampa(formulario)) return {};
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
  if (!(await dentroDelLimite("apartar", validacion.datos.celular))) return { errorGeneral: MENSAJE_LIMITE, ...devolver };

  const { data: idReservacion, error } = await createAdminClient().rpc("apartar_equipo", {
    p_offer_id: oferta.id,
    p_team_name: validacion.datos.equipo,
    p_alias: validacion.datos.alias,
    p_phone: validacion.datos.celular,
    p_payment_mode: validacion.datos.modo,
  });

  if (error?.message === "celular_con_apartado") {
    await irAlApartadoPendiente(slug.data, oferta.id, validacion.datos.celular, validacion.datos.alias);
  }
  if (error || typeof idReservacion !== "string") {
    const mensaje = error ? MENSAJES_EQUIPO[error.message] : undefined;
    if (!mensaje) console.error("[apartar equipo] apartar_equipo falló", error?.code, error?.message);
    return { errorGeneral: mensaje ?? "No pudimos apartar el lugar de tu equipo. Inténtalo de nuevo.", ...devolver };
  }

  const { device } = userAgent({ headers: await headers() });
  const cobro = await generarCobro(idReservacion, metodoPorDispositivo(device.type));
  if (!cobro.ok) {
    await liberarApartado(idReservacion);
    return { errorGeneral: mensajeCobroFallido(cobro.motivo), ...devolver };
  }

  redirect(rutaApartado(slug.data, idReservacion, "grupo"));
}
