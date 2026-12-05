import assert from "node:assert/strict";
import { test } from "node:test";
import { archivoIcs, enlaceGoogleCalendar, nombreArchivoIcs, type EventoCalendario } from "../src/lib/calendario";

const evento: EventoCalendario = {
  uid: "K-0001234@kuorum.test",
  titulo: "Torneo de fut, edición 3; ¡ven!",
  inicio: "2026-12-12T16:00:00.000Z", // 10:00 en CDMX
  fin: null,
  descripcion: "Trae tenis.\nHay agua.",
  ubicacion: "Deportivo Coyoacán, Av. Siempre Viva 123",
  folio: "K-0001234",
  urlComprobante: "https://kuorum.test/c/" + "a".repeat(64),
  creado: "2026-12-01T20:30:00.000Z",
};

test("el .ics usa hora de la Ciudad de México, escapa el texto y dobla líneas", () => {
  const ics = archivoIcs(evento);
  assert.ok(ics.includes("DTSTART;TZID=America/Mexico_City:20261212T100000\r\n"));
  assert.ok(ics.includes("DTEND;TZID=America/Mexico_City:20261212T110000\r\n"), "sin fin, una hora");
  assert.ok(ics.includes("SUMMARY:Torneo de fut\\, edición 3\\; ¡ven!"));
  assert.ok(ics.includes("DTSTAMP:20261201T203000Z"));
  const desdoblado = ics.replace(/\r\n /g, "");
  assert.ok(desdoblado.includes("Trae tenis.\\nHay agua.\\n\\nFolio: K-0001234\\nComprobante: https://kuorum.test/c/"));
  for (const linea of ics.split("\r\n")) assert.ok(new TextEncoder().encode(linea).length <= 75, linea);
});

test("el enlace de Google lleva fechas en UTC y la zona de CDMX", () => {
  const url = new URL(enlaceGoogleCalendar({ ...evento, fin: "2026-12-12T20:00:00.000Z" }));
  assert.equal(url.hostname, "calendar.google.com");
  assert.equal(url.searchParams.get("dates"), "20261212T160000Z/20261212T200000Z");
  assert.equal(url.searchParams.get("ctz"), "America/Mexico_City");
  assert.ok(url.searchParams.get("details")?.includes("Folio: K-0001234"));
});

test("nombre del archivo", () => {
  assert.equal(nombreArchivoIcs("K-0001234"), "kuorum-K-0001234.ics");
});
