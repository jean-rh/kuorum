"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { esquemaIdReservacion, esquemaSlug } from "@/lib/apartados/esquema";
import { generarCobro, mensajeCobroFallido, rutaApartado } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";

export type EstadoCambio = { error?: string };

const esquema = z.object({
  slug: esquemaSlug,
  id: esquemaIdReservacion,
  metodo: z.enum(["qr", "push"]),
});

// "¿Prefieres escanear un QR?" / "Mejor mándamelo a mi celular": genera un cobro nuevo con
// el otro método. Si falla, el cobro anterior sigue vigente y el lugar no se libera.
export async function cambiarMetodo(
  slug: string,
  id: string,
  metodo: string,
): Promise<EstadoCambio> {
  const entrada = esquema.safeParse({ slug, id, metodo });
  if (!entrada.success) return { error: "No encontramos este apartado." };
  if (!(await dentroDelLimite("cobro"))) return { error: MENSAJE_LIMITE };

  const resultado = await generarCobro(entrada.data.id, entrada.data.metodo, { slugEsperado: entrada.data.slug });
  if (!resultado.ok) {
    return { error: mensajeCobroFallido(resultado.motivo) };
  }

  redirect(rutaApartado(entrada.data.slug, entrada.data.id, resultado.tipo));
}
