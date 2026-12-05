import "server-only";

import { z } from "zod";
import { rutaApartado, rutaIntegrante } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";

// Respuesta de apartado_pendiente (0028_limites_abuso.sql): cero o una fila.
const esquemaFila = z
  .array(
    z.object({
      tipo: z.enum(["individual", "capitan", "integrante"]),
      reservacion: z.uuid(),
      integrante: z.uuid(),
      token: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
    }),
  )
  .max(1);

// Un celular solo puede tener un apartado esperando pago por oferta. Cuando
// intenta otro, se le manda al que ya tiene en lugar de crear uno nuevo.
// La base solo lo regresa si el alias también coincide: con solo conocer un
// celular no se abre el apartado de otra persona. Si no hay (o la base es
// anterior a 0028), regresa null y se muestra el mensaje de siempre.
export async function rutaApartadoPendiente(
  slug: string,
  ofertaId: string,
  celular: string,
  alias: string,
): Promise<string | null> {
  const { data, error } = await createAdminClient().rpc("apartado_pendiente", {
    p_offer_id: ofertaId,
    p_phone: celular,
    p_alias: alias,
  });
  if (error) {
    console.error("[apartado pendiente] No se pudo buscar", error.code, error.message);
    return null;
  }
  const filas = esquemaFila.safeParse(data);
  const fila = filas.success ? filas.data[0] : undefined;
  if (!fila) return null;
  if (fila.tipo === "integrante") return fila.token ? rutaIntegrante(fila.token, fila.integrante) : null;
  return rutaApartado(slug, fila.reservacion, fila.tipo === "capitan" ? "grupo" : "individual");
}
