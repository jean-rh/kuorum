// "Agregar a mi calendario" del comprobante: archivo .ics (RFC 5545) y enlace
// de Google Calendar, siempre en hora de la Ciudad de México. Funciones puras
// (sin hora actual ni red): el servidor las llama con datos que ya leyó.

export const ZONA_CALENDARIO = "America/Mexico_City";

// Sin hora de término se aparta una hora en el calendario.
const DURACION_SIN_FIN_MS = 60 * 60 * 1000;
// La descripción de la oferta se recorta para que el enlace de Google no crezca de más.
const MAXIMO_DESCRIPCION = 800;

export type EventoCalendario = {
  // Identificador estable (el folio sirve): volver a importar actualiza el mismo evento.
  uid: string;
  titulo: string;
  inicio: string; // ISO
  fin: string | null; // ISO
  descripcion: string | null;
  ubicacion: string | null;
  folio: string;
  urlComprobante: string;
  // Marca de tiempo del .ics (DTSTAMP): la fecha de pago, para no depender de la hora actual.
  creado: string; // ISO
};

const finDe = (e: EventoCalendario) =>
  e.fin && new Date(e.fin).getTime() > new Date(e.inicio).getTime()
    ? new Date(e.fin)
    : new Date(new Date(e.inicio).getTime() + DURACION_SIN_FIN_MS);

const dos = (n: number) => String(n).padStart(2, "0");

// 20261212T180000Z
function utc(fecha: Date): string {
  return (
    `${fecha.getUTCFullYear()}${dos(fecha.getUTCMonth() + 1)}${dos(fecha.getUTCDate())}` +
    `T${dos(fecha.getUTCHours())}${dos(fecha.getUTCMinutes())}${dos(fecha.getUTCSeconds())}Z`
  );
}

// 20261212T120000 en hora de la Ciudad de México.
function local(fecha: Date): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONA_CALENDARIO,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(fecha)
      .map((p) => [p.type, p.value]),
  );
  return `${partes.year}${partes.month}${partes.day}T${partes.hour}${partes.minute}${partes.second}`;
}

function recortar(texto: string, maximo: number): string {
  const limpio = texto.trim();
  return limpio.length <= maximo ? limpio : `${limpio.slice(0, maximo - 1).trimEnd()}…`;
}

// Descripción, folio y link al comprobante.
export function textoDescripcion(e: EventoCalendario): string {
  const lineas = [`Folio: ${e.folio}`, `Comprobante: ${e.urlComprobante}`];
  return e.descripcion?.trim() ? `${recortar(e.descripcion, MAXIMO_DESCRIPCION)}\n\n${lineas.join("\n")}` : lineas.join("\n");
}

// Texto de una propiedad: escapa \ ; , y saltos de línea (RFC 5545 3.3.11).
function escapar(texto: string): string {
  return texto
    .replace(/\r\n?/g, "\n")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}

// Líneas de máximo 75 octetos; las siguientes empiezan con un espacio. No corta
// un carácter UTF-8 a la mitad.
function doblar(linea: string): string {
  const codificador = new TextEncoder();
  const trozos: string[] = [];
  let actual = "";
  let octetos = 0;
  for (const caracter of linea) {
    const tam = codificador.encode(caracter).length;
    const limite = trozos.length === 0 ? 75 : 74;
    if (octetos + tam > limite) {
      trozos.push(actual);
      actual = "";
      octetos = 0;
    }
    actual += caracter;
    octetos += tam;
  }
  trozos.push(actual);
  return trozos.join("\r\n ");
}

// México no tiene horario de verano desde 2022: UTC-6 todo el año.
const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  `TZID:${ZONA_CALENDARIO}`,
  "BEGIN:STANDARD",
  "DTSTART:19700101T000000",
  "TZOFFSETFROM:-0600",
  "TZOFFSETTO:-0600",
  "TZNAME:CST",
  "END:STANDARD",
  "END:VTIMEZONE",
];

export function archivoIcs(e: EventoCalendario): string {
  const lineas = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kuorum//Comprobante//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    ...VTIMEZONE,
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${utc(new Date(e.creado))}`,
    `DTSTART;TZID=${ZONA_CALENDARIO}:${local(new Date(e.inicio))}`,
    `DTEND;TZID=${ZONA_CALENDARIO}:${local(finDe(e))}`,
    `SUMMARY:${escapar(e.titulo)}`,
    `DESCRIPTION:${escapar(textoDescripcion(e))}`,
    ...(e.ubicacion ? [`LOCATION:${escapar(e.ubicacion)}`] : []),
    `URL:${e.urlComprobante}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lineas.map(doblar).join("\r\n")}\r\n`;
}

// Enlace "Agregar a Google Calendar" (horas en UTC; ctz muestra la de CDMX).
export function enlaceGoogleCalendar(e: EventoCalendario): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: e.titulo,
    dates: `${utc(new Date(e.inicio))}/${utc(finDe(e))}`,
    details: textoDescripcion(e),
    ctz: ZONA_CALENDARIO,
  });
  if (e.ubicacion) params.set("location", e.ubicacion);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// Nombre del archivo: "kuorum-K-0001234.ics".
export const nombreArchivoIcs = (folio: string) => `kuorum-${folio.replace(/[^A-Za-z0-9-]/g, "")}.ics`;
