"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { userAgent } from "next/server";
import { esquemaSlug, esquemaToken } from "@/lib/apartados/esquema";
import { generarCobro, mensajeCobroFallido, metodoPorDispositivo, rutaApartado } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoPagarEspera = { error?: string };

type Entrada = {
  estado: string;
  reservation_id: string | null;
  offer: { slug: string } | null;
};

// "Pagar" en la pantalla de la lista de espera: el ÚNICO lugar donde se crea el
// cobro de un lugar que llegó por la fila. Nunca se cobra sin que la persona lo
// pida tocando el botón. El monto lo pone promover_lista_espera
// (0032_lista_espera.sql): el precio de la oferta por 1 lugar.
export async function pagarDesdeLaFila(
  slugCrudo: string,
  tokenCrudo: string,
): Promise<EstadoPagarEspera> {
  const slug = esquemaSlug.safeParse(slugCrudo);
  const token = esquemaToken.safeParse(tokenCrudo);
  if (!slug.success || !token.success) return { error: "No encontramos tu lugar en la fila." };
  if (!(await dentroDelLimite("cobro"))) return { error: MENSAJE_LIMITE };

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("waitlist")
    .select("estado, reservation_id, offer:offers(slug)")
    .eq("token", token.data)
    .maybeSingle<Entrada>();
  if (error) {
    console.error("[lista de espera] No se pudo leer la entrada", error.code, error.message);
    return { error: "No pudimos generar el cobro. Inténtalo de nuevo." };
  }
  if (!data || data.offer?.slug !== slug.data) return { error: "No encontramos tu lugar en la fila." };
  if (data.estado !== "con_lugar" || !data.reservation_id) return { error: "Todavía no te toca un lugar." };

  const ruta = rutaApartado(slug.data, data.reservation_id, "individual");

  // Ya tocó "Pagar" antes (otra pestaña o doble toque): su cobro ya existe y
  // su pantalla del apartado se encarga del resto (cambiar de método, etc.).
  const { data: integrantes, error: e } = await admin
    .from("members")
    .select("id, charges!charges_member_id_fkey(id)")
    .eq("reservation_id", data.reservation_id)
    .returns<{ id: string; charges: { id: string }[] }[]>();
  if (e) {
    console.error("[lista de espera] No se pudieron leer los cobros", e.code, e.message);
    return { error: "No pudimos generar el cobro. Inténtalo de nuevo." };
  }
  if (!integrantes?.some((m) => m.charges.length > 0)) {
    const { device } = userAgent({ headers: await headers() });
    const cobro = await generarCobro(data.reservation_id, metodoPorDispositivo(device.type), { slugEsperado: slug.data });
    if (!cobro.ok) {
      if (cobro.motivo === "no_vigente") return { error: "Se acabó tu tiempo y el lugar pasó a la siguiente persona." };
      return { error: mensajeCobroFallido(cobro.motivo) };
    }
  }

  redirect(ruta);
}
