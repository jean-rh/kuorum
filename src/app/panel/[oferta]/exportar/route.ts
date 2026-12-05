import { cargarOfertaPropia, esquemaIdOferta } from "@/lib/panel/datos";
import { ESTADO_APARTADO, type EstadoApartado, folio } from "@/lib/panel/tipos";
import { createClient } from "@/lib/supabase/server";

type FilaExportar = {
  equipo: string | null;
  alias: string;
  celular: string | null;
  estado: string;
  monto_cents: number;
  num_ref: string | null;
  fecha: string;
  cantidad?: number;
  // Hora de entrada (0031_entrada.sql); sin esa migración no viene.
  entrada?: string | null;
};

const SIN_CACHE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

// Exporta los apartados de una oferta en CSV, con el celular completo (es
// información del propio organizador). Solo el dueño: exportar_apartados
// (0016_panel.sql) filtra por auth.uid() y aquí además se revisa la oferta.
export async function GET(_request: Request, ctx: RouteContext<"/panel/[oferta]/exportar">) {
  const id = esquemaIdOferta.safeParse((await ctx.params).oferta);
  if (!id.success) return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getClaims();
  const duenoId = sesion?.claims?.sub;
  if (!duenoId) return new Response("Inicia sesión", { status: 401, headers: SIN_CACHE });

  const oferta = await cargarOfertaPropia(id.data, duenoId);
  if (!oferta) return new Response("No encontrado", { status: 404, headers: SIN_CACHE });

  const { data, error } = await supabase.rpc("exportar_apartados", { p_offer_id: id.data });
  if (error) {
    console.error("[panel] No se pudo exportar", error.code, error.message);
    return new Response("No se pudo exportar. Intenta de nuevo.", { status: 503, headers: SIN_CACHE });
  }

  const filas = (data as FilaExportar[] | null) ?? [];
  const lineas = [
    ["Equipo", "Alias", "Celular", "Estado", "Cantidad", "Monto (MXN)", "Folio", "Fecha", "Entrada"],
    ...filas.map((f) => [
      f.equipo ?? "",
      f.alias,
      f.celular ?? "",
      ESTADO_APARTADO[f.estado as EstadoApartado]?.texto ?? f.estado,
      String(f.cantidad ?? 1),
      (Number(f.monto_cents) / 100).toFixed(2),
      f.num_ref ? folio(f.num_ref) : "",
      fechaLocal(f.fecha),
      f.entrada ? fechaLocal(f.entrada) : "",
    ]),
  ].map((celdas) => celdas.map(celda).join(","));

  // BOM: Excel abre el archivo como UTF-8 (acentos y ñ).
  const csv = "﻿" + lineas.join("\r\n") + "\r\n";
  return new Response(csv, {
    headers: {
      ...SIN_CACHE,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kuorum-${oferta.slug}.csv"`,
    },
  });
}

// Comillas para comas, comillas y saltos de línea. Un texto que empieza con
// = + - @ se antepone con ' para que la hoja de cálculo no lo ejecute como
// fórmula (los alias los escribe cualquiera).
function celda(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[",\r\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

function fechaLocal(iso: string): string {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(partes.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
