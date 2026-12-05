import "server-only";

import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";

// Lista de espera de ofertas individuales (0032_lista_espera.sql). La persona
// formada ve su pantalla con un token aleatorio; aquí solo se lee lo que esa
// pantalla muestra: su lugar en la fila, si ya le tocó lugar y hasta cuándo.
// Nunca celulares ni datos de otras personas.

export const MINUTOS_LISTA_ESPERA = 10;

export function rutaEspera(slug: string, token: string): string {
  return `/o/${slug}/espera/${token}`;
}

const esquemaFila = z
  .array(
    z.object({
      estado: z.enum(["esperando", "con_lugar", "cobro", "vencido", "cerrada", "fuera"]),
      oferta: z.uuid(),
      slug: z.string(),
      nombre: z.string(),
      alias: z.string(),
      lugar: z.number().int().nullable(),
      en_fila: z.number().int(),
      vence: z.string().nullable(),
      reservacion: z.uuid().nullable(),
    }),
  )
  .max(1);

export type EstadoEspera = {
  estado: z.output<typeof esquemaFila>[number]["estado"];
  slug: string;
  nombre: string;
  alias: string;
  lugar: number | null;
  enFila: number;
  vence: string | null;
  // Solo con estado "cobro": ya tocó "Pagar"; su pantalla es la del apartado.
  rutaApartado: string | null;
};

export type ResultadoEspera = { ok: true; espera: EstadoEspera } | { ok: false; error: "no_encontrado" | "no_disponible" };

// estado_lista_espera también mueve la fila antes de responder: si se liberó un
// lugar, quien tiene la pantalla abierta lo ve en la siguiente consulta.
export async function consultarEspera(token: string): Promise<ResultadoEspera> {
  const { data, error } = await createAdminClient().rpc("estado_lista_espera", { p_token: token });
  if (error) {
    console.error("[lista de espera] No se pudo leer el estado", error.code, error.message);
    return { ok: false, error: "no_disponible" };
  }
  const filas = esquemaFila.safeParse(data);
  if (!filas.success) {
    console.error("[lista de espera] Respuesta inesperada de estado_lista_espera");
    return { ok: false, error: "no_disponible" };
  }
  const f = filas.data[0];
  if (!f) return { ok: false, error: "no_encontrado" };
  return {
    ok: true,
    espera: {
      estado: f.estado,
      slug: f.slug,
      nombre: f.nombre,
      alias: f.alias,
      lugar: f.lugar,
      enFila: f.en_fila,
      vence: f.vence,
      rutaApartado: f.reservacion ? `/o/${f.slug}/apartado/${f.reservacion}` : null,
    },
  };
}

// Mueve la fila de una oferta: si hay lugares libres y gente esperando, los da
// en orden (sin cobro). Regresa cuántos lugares dio. Si falla (o la base es
// anterior a 0032), regresa 0 y la página sigue como siempre.
export async function promoverFila(ofertaId: string): Promise<number> {
  const { data, error } = await createAdminClient().rpc("promover_lista_espera", { p_offer_id: ofertaId });
  if (error) {
    if (error.code !== "PGRST202") console.error("[lista de espera] No se pudo mover la fila", error.code, error.message);
    return 0;
  }
  return typeof data === "number" ? data : 0;
}
