"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { esquemaIdReservacion, esquemaSlug } from "@/lib/apartados/esquema";
import { generarCobro, rutaApartado } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";

export type EstadoCambio = { error?: string };

const esquema = z.object({
  slug: esquemaSlug,
  id: esquemaIdReservacion,
  metodo: z.enum(["qr", "push"]),
});

// "Prefiero QR" / "Prefiero que me llegue al celular": genera un cobro nuevo con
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
    return {
      error:
        resultado.motivo === "no_vigente"
          ? "Este apartado ya no está vigente."
          : "No pudimos generar el cobro. Intenta de nuevo.",
    };
  }

  redirect(rutaApartado(entrada.data.slug, entrada.data.id, resultado.tipo));
}
