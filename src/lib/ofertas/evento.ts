// Fecha y ubicación de un evento (0021_fecha_lugar.sql), en texto para la
// página, la metadata, la imagen OG y el JSON-LD. Compartido por cliente y servidor.

const ZONA = "America/Mexico_City";

type DatosEvento = {
  event_starts_at: string | null;
  event_ends_at: string | null;
  location_type: "presencial" | "en_linea" | null;
  venue_name: string | null;
  venue_address: string | null;
  online_platform: string | null;
};

const dia = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: ZONA }).format(
    new Date(iso),
  );
const hora = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: ZONA }).format(new Date(iso));

// "sábado 12 de diciembre, 10:00 a.m. a 2:00 p.m." o, si termina otro día,
// "sábado 12 de diciembre, 10:00 a.m. al domingo 13 de diciembre, 6:00 p.m.".
export function textoFechaEvento(o: DatosEvento): string | null {
  if (!o.event_starts_at) return null;
  const inicio = `${dia(o.event_starts_at)}, ${hora(o.event_starts_at)}`;
  if (!o.event_ends_at) return inicio;
  return dia(o.event_ends_at) === dia(o.event_starts_at)
    ? `${inicio} a ${hora(o.event_ends_at)}`
    : `${inicio} al ${dia(o.event_ends_at)}, ${hora(o.event_ends_at)}`;
}

// "sáb 12 dic · 10:00 a.m.": versión corta para la imagen OG.
export function textoFechaCorta(o: DatosEvento): string | null {
  if (!o.event_starts_at) return null;
  const d = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: ZONA })
    .format(new Date(o.event_starts_at))
    .replace(/\./g, "")
    .replace(",", "");
  return `${d} · ${hora(o.event_starts_at)}`;
}

// "Deportivo Coyoacán", "En línea · Zoom", "En línea" o null (no aplica).
export function textoUbicacion(o: DatosEvento): string | null {
  if (o.location_type === "presencial") return o.venue_name;
  if (o.location_type === "en_linea") return o.online_platform ? `En línea · ${o.online_platform}` : "En línea";
  return null;
}

// Link de búsqueda en Google Maps con el lugar y la dirección.
export function linkMapa(o: DatosEvento): string | null {
  if (o.location_type !== "presencial" || !o.venue_name) return null;
  const consulta = [o.venue_name, o.venue_address].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`;
}
