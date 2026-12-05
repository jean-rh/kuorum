import "server-only";

import type { EventoCalendario } from "@/lib/calendario";
import { enlaceGoogleCalendar } from "@/lib/calendario";
import { textoUbicacion } from "@/lib/ofertas/evento";
import { absoluta, urlDelSitio } from "@/lib/sitio";
import { createAdminClient } from "@/lib/supabase/admin";
import { codigoComprobante } from "./index";

// "Agregar a mi calendario": solo comprobantes válidos (mismas reglas que /c/)
// de eventos con fecha (0021_fecha_lugar.sql). Preventas, productos y eventos
// sin fecha regresan null y no muestran el botón.

type Fila = {
  num_ref: string;
  status: string;
  paid_at: string | null;
  member: {
    payment_status: string;
    reservation: {
      status: string;
      offer: {
        name: string;
        type: string;
        description: string | null;
        event_starts_at: string | null;
        event_ends_at: string | null;
        location_type: "presencial" | "en_linea" | null;
        venue_name: string | null;
        venue_address: string | null;
        online_platform: string | null;
      } | null;
    } | null;
  } | null;
};

export async function eventoDelComprobante(codigo: string): Promise<EventoCalendario | null> {
  const { data, error } = await createAdminClient()
    .from("charges")
    .select(
      "num_ref, status, paid_at, member:members!charges_member_id_fkey(payment_status, reservation:reservations(status, offer:offers(name, type, description, event_starts_at, event_ends_at, location_type, venue_name, venue_address, online_platform)))",
    )
    .eq("comprobante_code", codigo)
    .maybeSingle<Fila>();
  if (error) {
    // Base anterior a 0021 (sin fecha del evento): el comprobante sale sin el botón.
    console.error("[calendario] No se pudo leer el evento", error.code, error.message);
    return null;
  }
  const oferta = data?.member?.reservation?.offer;
  if (
    !data ||
    data.status !== "pagado" ||
    !data.paid_at ||
    data.member?.payment_status !== "pagado" ||
    data.member.reservation?.status !== "confirmado" ||
    !oferta ||
    oferta.type !== "evento" ||
    !oferta.event_starts_at
  ) {
    return null;
  }

  const lugar = textoUbicacion(oferta);
  const ubicacion =
    oferta.location_type === "presencial" && oferta.venue_address ? [lugar, oferta.venue_address].filter(Boolean).join(", ") : lugar;
  const folio = `K-${data.num_ref.padStart(7, "0")}`;
  return {
    uid: `${folio}@${urlDelSitio().hostname}`,
    titulo: oferta.name,
    inicio: oferta.event_starts_at,
    fin: oferta.event_ends_at,
    descripcion: oferta.description,
    ubicacion,
    folio,
    urlComprobante: absoluta(`/c/${codigo}`),
    creado: data.paid_at,
  };
}

export type EnlacesCalendario = { ics: string; google: string };

export async function calendarioPorCodigo(codigo: string): Promise<EnlacesCalendario | null> {
  const evento = await eventoDelComprobante(codigo);
  return evento ? { ics: `/c/${codigo}/calendario`, google: enlaceGoogleCalendar(evento) } : null;
}

// Para la pantalla "¡Ya quedaste!", que conoce el numRef del cobro pagado.
export async function calendarioDelCobro(numRef: string | null | undefined): Promise<EnlacesCalendario | null> {
  if (!numRef) return null;
  const codigo = await codigoComprobante(numRef);
  return codigo ? calendarioPorCodigo(codigo) : null;
}
