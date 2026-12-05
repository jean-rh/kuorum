"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { CAMPOS_RECUPERAR, esquemaSlug, validarRecuperar, type CampoRecuperar } from "@/lib/apartados/esquema";
import { rutaApartado, rutaIntegrante } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite, ipDelCliente } from "@/lib/limites";
import { registrar } from "@/lib/registro";
import { cayoEnLaTrampa } from "@/lib/trampa";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoRecuperar = {
  errores?: Partial<Record<CampoRecuperar, string>>;
  errorGeneral?: string;
  // Solo el folio se regresa al formulario; el celular nunca viaja de vuelta.
  folio?: string;
};

// Mismo mensaje si el folio no existe, si es de otra oferta o si el celular no
// coincide: nunca decimos cuál de los dos datos está mal.
const NO_ENCONTRADO = "No encontramos un apartado con esos datos";

// Respuesta de recuperar_apartado (0020_recuperar.sql): cero o una fila.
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

export async function recuperarApartado(
  slugCrudo: string,
  _anterior: EstadoRecuperar,
  formulario: FormData,
): Promise<EstadoRecuperar> {
  if (cayoEnLaTrampa(formulario)) return {};
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_RECUPERAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v.slice(0, 40) : "";
  }

  const slug = esquemaSlug.safeParse(slugCrudo);
  if (!slug.success) return { errorGeneral: NO_ENCONTRADO };

  const validacion = validarRecuperar(valores);
  if (!validacion.ok) return { errores: validacion.errores, folio: valores.folio };

  const oferta = await obtenerOfertaPublica(slug.data);
  if (!oferta) return { errorGeneral: NO_ENCONTRADO, folio: valores.folio };

  // El límite de intentos es por IP. ipDelCliente confía en x-forwarded-for
  // porque en Vercel lo reescribe el borde y el cliente no lo puede falsificar
  // (fuera de Vercel no sería así: ver src/lib/limites.ts). A la base solo
  // llega su hash, nunca la IP.
  if (!(await dentroDelLimite("recuperar", validacion.datos.celular))) {
    return { errorGeneral: MENSAJE_LIMITE, folio: valores.folio };
  }

  const ip = await ipDelCliente();
  const ipHash = createHash("sha256").update(`kuorum-recuperar:${ip}`).digest("hex");

  const { data, error } = await createAdminClient().rpc("recuperar_apartado", {
    p_ip: ipHash,
    p_offer_id: oferta.id,
    p_num_ref: validacion.datos.folio,
    p_phone: validacion.datos.celular,
  });

  if (error) {
    if (error.message === "demasiados_intentos") {
      registrar("limite_alcanzado", "warn", { accion: "recuperar", mensaje: "Límite propio de recuperar_apartado (0020)" });
      return { errorGeneral: MENSAJE_LIMITE, folio: valores.folio };
    }
    console.error("[recuperar] recuperar_apartado falló", error.code, error.message);
    return { errorGeneral: "No pudimos buscar tu apartado. Inténtalo de nuevo.", folio: valores.folio };
  }

  const filas = esquemaFila.safeParse(data);
  const fila = filas.success ? filas.data[0] : undefined;
  if (!fila) return { errorGeneral: NO_ENCONTRADO, folio: valores.folio };

  if (fila.tipo === "integrante") {
    if (!fila.token) return { errorGeneral: NO_ENCONTRADO, folio: valores.folio };
    redirect(rutaIntegrante(fila.token, fila.integrante));
  }
  redirect(rutaApartado(slug.data, fila.reservacion, fila.tipo === "capitan" ? "grupo" : "individual"));
}
