"use server";

import { z } from "zod";
import { esquemaCodigoComprobante } from "@/lib/comprobante";
import { esquemaIdOferta } from "@/lib/panel/datos";
import { createClient } from "@/lib/supabase/server";
import type { ResultadoEntrada } from "./tipos";

const esquemaEntrada = z.object({
  ofertaId: esquemaIdOferta,
  lectura: z.discriminatedUnion("por", [
    z.object({ por: z.literal("codigo"), codigo: esquemaCodigoComprobante }),
    // Folio como lo escriba la persona: "K-0001234", "0001234" o "1234".
    z.object({
      por: z.literal("folio"),
      folio: z
        .string()
        .max(20)
        .transform((v) => v.trim().replace(/^k\s*-?\s*/i, "").replace(/^0+(?=\d)/, ""))
        .pipe(z.string().regex(/^[0-9]{1,7}$/)),
    }),
  ]),
});

type Fila = {
  resultado: string;
  alias: string | null;
  equipo: string | null;
  personas: number | null;
  num_ref: string | null;
  entro_en: string | null;
};

const RESULTADOS = new Set(["entro", "ya_entro", "otra_oferta", "no_pagado", "devuelto", "no_existe"]);

// Registra la entrada de un comprobante (QR o folio). Todo lo decide
// registrar_entrada (0031_entrada.sql) con el cobro bloqueado: que sea de esta
// oferta y del dueño de la sesión, que esté pagado y confirmado y que no haya
// entrado antes. Aquí solo se valida la entrada y se traduce la respuesta.
export async function registrarEntrada(datos: unknown): Promise<ResultadoEntrada> {
  const entrada = esquemaEntrada.safeParse(datos);
  if (!entrada.success) {
    const porFolio = (datos as { lectura?: { por?: unknown } } | null)?.lectura?.por === "folio";
    return { tipo: porFolio ? "folio_invalido" : "no_existe" };
  }

  const supabase = await createClient();
  const { data: sesion } = await supabase.auth.getClaims();
  if (!sesion?.claims?.sub) return { tipo: "sin_sesion" };

  const { ofertaId, lectura } = entrada.data;
  const { data, error } = await supabase
    .rpc("registrar_entrada", {
      p_offer_id: ofertaId,
      p_codigo: lectura.por === "codigo" ? lectura.codigo : null,
      p_num_ref: lectura.por === "folio" ? lectura.folio : null,
    })
    .maybeSingle<Fila>();

  if (error) {
    if (error.message.includes("oferta_no_encontrada")) return { tipo: "sin_sesion" };
    console.error("[entrada] No se pudo registrar", error.code, error.message);
    return { tipo: "error" };
  }
  if (!data || !RESULTADOS.has(data.resultado)) return { tipo: "error" };

  if (data.resultado === "entro" || data.resultado === "ya_entro") {
    return {
      tipo: data.resultado,
      alias: data.alias ?? "",
      equipo: data.equipo,
      personas: Number(data.personas ?? 1),
      numRef: data.num_ref ?? "",
      hora: data.entro_en ?? "",
    };
  }
  if (data.resultado === "no_pagado" || data.resultado === "devuelto") {
    return { tipo: data.resultado, alias: data.alias, numRef: data.num_ref };
  }
  return { tipo: data.resultado as "otra_oferta" | "no_existe" };
}
