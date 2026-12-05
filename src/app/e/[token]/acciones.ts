"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { userAgent } from "next/server";
import { z } from "zod";
import type { EstadoCambio } from "@/app/o/[slug]/apartado/[id]/acciones";
import {
  CAMPOS_APARTAR,
  esquemaIdIntegrante,
  esquemaToken,
  validarApartado,
  type CampoApartar,
} from "@/lib/apartados/esquema";
import { MENSAJE_PAGOS_NO_DISPONIBLES, generarCobro, mensajeCobroFallido, metodoPorDispositivo, rutaIntegrante } from "@/lib/cobros";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { rutaApartadoPendiente } from "@/lib/apartados/pendiente";
import { cayoEnLaTrampa } from "@/lib/trampa";
import { createAdminClient } from "@/lib/supabase/admin";

export type EstadoUnirse = {
  errores?: Partial<Record<CampoApartar, string>>;
  errorGeneral?: string;
  // Solo el alias se regresa al formulario; el celular nunca viaja de vuelta.
  alias?: string;
};

// Mensajes para los códigos que lanza unirse_equipo (0011_unirse.sql).
const MENSAJES: Record<string, string> = {
  equipo_no_encontrado: "Este link de invitación ya no es válido.",
  pago_todo_yo: "En este equipo el capitán paga todo: no necesitas pagar.",
  equipo_confirmado: "Este equipo ya pagó completo y está confirmado.",
  equipo_vencido: "Se acabó el tiempo de este equipo y el lugar se liberó.",
  equipo_completo: "El equipo ya está completo. Alguien ocupó el último lugar justo antes que tú.",
  celular_en_equipo: "Ese celular ya está en el equipo. Cada integrante se une con su propio celular.",
  celular_con_apartado:
    "Este celular ya tiene un apartado sin pagar en esta oferta. Págalo primero o espera a que venza.",
  alias_invalido: "Revisa tu alias.",
  celular_invalido: "Revisa tu celular: deben ser 10 dígitos.",
};

// Unirse con el link de invitación: cada integrante captura SU celular y el
// cobro CoDi (push o QR) es solo por su parte, con la vigencia que le queda al
// equipo. Los montos los calcula unirse_equipo; aquí no se recibe ninguno.
export async function unirseEquipo(
  tokenCrudo: string,
  _anterior: EstadoUnirse,
  formulario: FormData,
): Promise<EstadoUnirse> {
  if (cayoEnLaTrampa(formulario)) return {};
  const valores: Record<string, string> = {};
  for (const campo of CAMPOS_APARTAR) {
    const v = formulario.get(campo);
    valores[campo] = typeof v === "string" ? v : "";
  }

  const token = esquemaToken.safeParse(tokenCrudo);
  if (!token.success) return { errorGeneral: MENSAJES.equipo_no_encontrado };

  const validacion = validarApartado(valores);
  if (!validacion.ok) return { errores: validacion.errores, alias: valores.alias };
  if (!(await dentroDelLimite("unirse", validacion.datos.celular))) {
    return { errorGeneral: MENSAJE_LIMITE, alias: validacion.datos.alias };
  }

  const { data, error } = await createAdminClient()
    .rpc("unirse_equipo", {
      p_token: token.data,
      p_alias: validacion.datos.alias,
      p_phone: validacion.datos.celular,
    })
    .single<{ reservacion_id: string; integrante_id: string }>();

  // Ese celular ya espera pago en este equipo o en otro apartado de la oferta:
  // si es la misma persona (mismo alias), va a ese apartado.
  if (error?.message === "celular_con_apartado" || error?.message === "celular_en_equipo") {
    const ruta = await rutaPendienteDelEquipo(token.data, validacion.datos.celular, validacion.datos.alias);
    if (ruta) redirect(ruta);
  }

  if (error || !data) {
    const mensaje = error ? MENSAJES[error.message] : undefined;
    if (!mensaje) console.error("[unirse] unirse_equipo falló", error?.code, error?.message);
    return {
      errorGeneral: mensaje ?? "No pudimos unirte al equipo. Inténtalo de nuevo.",
      alias: validacion.datos.alias,
    };
  }

  const { device } = userAgent({ headers: await headers() });
  const cobro = await generarCobro(data.reservacion_id, metodoPorDispositivo(device.type), {
    integranteId: data.integrante_id,
  });
  // Ya es parte del equipo: si el cobro falló, su pantalla de pago lo dice y le
  // deja generarlo otra vez. Si pey no acepta cobros (INVALID_STATE), se queda
  // en el formulario con el aviso: volver a intentar no lo arreglaría. Su plaza
  // no ocupa un lugar de la oferta (ese es del equipo) y el equipo vence solo.
  if (!cobro.ok) {
    console.error("[unirse] No se generó el cobro del integrante", { motivo: cobro.motivo });
    if (cobro.motivo === "pagos_no_disponibles") {
      return { errorGeneral: MENSAJE_PAGOS_NO_DISPONIBLES, alias: validacion.datos.alias };
    }
  }

  redirect(rutaIntegrante(token.data, data.integrante_id));
}

async function rutaPendienteDelEquipo(token: string, celular: string, alias: string): Promise<string | null> {
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select("offer_id, offer:offers(slug)")
    .eq("invite_token", token)
    .eq("kind", "grupo")
    .maybeSingle<{ offer_id: string; offer: { slug: string } | null }>();
  if (error) console.error("[unirse] No se pudo leer el equipo", error.code, error.message);
  if (!data?.offer) return null;
  return rutaApartadoPendiente(data.offer.slug, data.offer_id, celular, alias);
}

const esquemaCambio = z.object({
  token: esquemaToken,
  integrante: esquemaIdIntegrante,
  metodo: z.enum(["qr", "push"]),
});

// "¿Prefieres escanear un QR?" / "Mejor mándamelo a mi celular" para un integrante.
// generarCobro revisa que el integrante sea de ese equipo.
export async function cambiarMetodoIntegrante(
  token: string,
  integrante: string,
  metodo: string,
): Promise<EstadoCambio> {
  const entrada = esquemaCambio.safeParse({ token, integrante, metodo });
  if (!entrada.success) return { error: "No encontramos tu lugar en el equipo." };
  if (!(await dentroDelLimite("cobro"))) return { error: MENSAJE_LIMITE };

  const { data: r, error } = await createAdminClient()
    .from("reservations")
    .select("id")
    .eq("invite_token", entrada.data.token)
    .eq("kind", "grupo")
    .maybeSingle();
  if (error) console.error("[unirse] No se pudo leer el equipo", error.code, error.message);
  if (!r) return { error: "No encontramos tu lugar en el equipo." };

  const resultado = await generarCobro(r.id, entrada.data.metodo, { integranteId: entrada.data.integrante });
  if (!resultado.ok) {
    return {
      error: resultado.motivo === "no_vigente" ? "Este cobro ya no está vigente." : mensajeCobroFallido(resultado.motivo),
    };
  }

  redirect(rutaIntegrante(entrada.data.token, entrada.data.integrante));
}
