"use server";

import { redirect } from "next/navigation";
import { TERMINOS_VERSION } from "@/lib/legal";
import { CAMPOS_OFERTA, validarOferta, type CampoOferta } from "@/lib/ofertas/esquema";
import { conSufijo, slugBase } from "@/lib/ofertas/slug";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type EstadoNuevaOferta = {
  errores?: Partial<Record<CampoOferta, string>>;
  errorGeneral?: string;
  // Lo que escribió el usuario, para no borrar el formulario si hay errores.
  valores?: Record<string, string>;
};

export async function crearOferta(
  _anterior: EstadoNuevaOferta,
  formulario: FormData,
): Promise<EstadoNuevaOferta> {
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_OFERTA) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v.trim() : "";
  }
  valores.publicar = formulario.get("publicar") === "on" ? "on" : "";
  valores.terminos = formulario.get("terminos") === "on" ? "on" : "";

  const validacion = validarOferta(valores);
  if (!validacion.ok) return { errores: validacion.errores, valores };

  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getClaims();
  const duenoId = sesion?.claims?.sub;
  if (!duenoId) redirect("/entrar?siguiente=/panel/nueva");

  const d = validacion.datos;
  const fila = {
    owner_id: duenoId,
    type: d.tipo,
    name: d.nombre,
    description: d.descripcion || null,
    deadline: d.fechaLimite.toISOString(),
    unit_price_cents: d.precio,
    units: d.unidades,
    group_size: d.personasPorEquipo,
    min_units: d.minimo ?? null,
    // Solo si se pidió: así también se puede crear con la base anterior a 0019.
    ...(d.maximoPorPersona !== undefined ? { max_per_person: d.maximoPorPersona } : {}),
    // Precio escalonado solo si se pidió: así también se puede crear con la
    // base anterior a 0034 (precio_escalonado.sql).
    ...(d.escalon1Unidades !== undefined && d.escalon1Precio !== undefined
      ? {
          tier1_units: d.escalon1Unidades,
          tier1_price_cents: d.escalon1Precio,
          tier2_units: d.escalon2Unidades ?? null,
          tier2_price_cents: d.escalon2Precio ?? null,
        }
      : {}),
    payment_window_minutes: d.minutosPago,
    quorum_payment_minutes: d.minutosQuorum,
    published: valores.publicar === "on",
    // Ya validado (casilla obligatoria). La hora la pone la base con now()
    // (0022_terminos.sql); esta oferta necesita esa migración.
    terminos_version: TERMINOS_VERSION,
    // Solo si lo escribió: así se puede crear sin 0033_whatsapp_organizador.sql.
    ...(d.whatsapp ? { contacto_whatsapp: d.whatsapp } : {}),
    // Fecha y ubicación solo en eventos (0021_fecha_lugar.sql). Productos y
    // preventas no mandan estas columnas, así se pueden crear sin esa migración.
    ...(d.tipo === "evento"
      ? {
          event_starts_at: d.fechaEvento?.toISOString() ?? null,
          event_ends_at: d.finEvento?.toISOString() ?? null,
          location_type: d.ubicacion === "no_aplica" ? null : d.ubicacion,
          venue_name: d.ubicacion === "presencial" ? d.lugar : null,
          venue_address: d.ubicacion === "presencial" ? d.direccion : null,
          online_platform: d.ubicacion === "en_linea" ? d.plataforma : null,
        }
      : {}),
  };

  // El organizador no escribe en offers con su sesión (0024_ofertas_servidor.sql):
  // así nadie se salta esta validación con la API de Supabase. Se inserta con
  // service_role, ya validado y con owner_id de la sesión verificada (getClaims
  // revisa la firma del token); nada de la fila viene sin pasar por zod.
  const admin = createAdminClient();

  // Primero el slug "limpio"; si ya existe (23505), con sufijo aleatorio.
  const base = slugBase(d.nombre);
  for (let intento = 0; intento < 5; intento++) {
    const slug = intento === 0 ? base : conSufijo(base);
    const { error } = await admin.from("offers").insert({ ...fila, slug });

    if (!error) redirect(`/panel?creada=${encodeURIComponent(slug)}`);
    if (error.code === "23505" && error.message.includes("slug")) continue;

    console.error("[nueva oferta] No se pudo guardar", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return { errorGeneral: "No pudimos guardar la oferta. Inténtalo de nuevo.", valores };
  }

  return { errorGeneral: "No pudimos generar un link único. Cambia un poco el nombre.", valores };
}
