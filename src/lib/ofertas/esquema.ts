import { z } from "zod";
import { PERSONAS_POR_EQUIPO, TIPOS_OFERTA, UNIDADES, textosUnidad } from "./textos";

// Validación de una oferta nueva. Se usa SOLO en el servidor (server action);
// vive aparte para poder probarla sin Next.

export const CAMPOS_OFERTA = [
  "tipo",
  "nombre",
  "descripcion",
  "fechaLimite",
  "precio",
  "unidades",
  "personasPorEquipo",
  "minimo",
  "maximoPorPersona",
  "minutosPago",
  "minutosQuorum",
] as const;
export type CampoOferta = (typeof CAMPOS_OFERTA)[number];

// México centro no tiene horario de verano desde 2022: siempre UTC-6.
const ZONA_MX = "-06:00";
const PRECIO_MAXIMO_CENTAVOS = 100_000_000; // $1,000,000.00

function entero(mensaje: string, min: number, max: number) {
  return z
    .string()
    .regex(/^\d+$/, mensaje)
    .transform(Number)
    .pipe(z.number().int().min(min, mensaje).max(max, mensaje));
}

const esquema = z
  .object({
    tipo: z.enum(TIPOS_OFERTA, "Elige si es un evento, un producto o una preventa."),
    nombre: z
      .string()
      .min(3, "El nombre debe tener al menos 3 caracteres.")
      .max(120, "El nombre no puede pasar de 120 caracteres."),
    descripcion: z.string().max(2000, "La descripción no puede pasar de 2,000 caracteres."),
    fechaLimite: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Elige una fecha y hora límite.")
      .transform((v) => new Date(`${v}:00${ZONA_MX}`))
      .refine((f) => !Number.isNaN(f.getTime()), "Elige una fecha y hora válidas.")
      .refine((f) => f.getTime() > Date.now() + 60 * 60 * 1000, "La fecha límite debe ser al menos dentro de una hora."),
    // "$1,250.50" -> 125050 centavos, sin pasar por flotantes.
    precio: z
      .string()
      .transform((v) => v.replace(/[$,\s]/g, ""))
      .pipe(z.string().regex(/^\d+(\.\d{1,2})?$/, "Escribe un precio en pesos, por ejemplo 250 o 199.50."))
      .transform((v) => {
        const [pesos, centavos = ""] = v.split(".");
        return Number(pesos) * 100 + Number(centavos.padEnd(2, "0"));
      })
      .pipe(
        z
          .number()
          .int()
          .min(100, "El precio mínimo es de $1.00.")
          .max(PRECIO_MAXIMO_CENTAVOS, "El precio máximo es de $1,000,000.00."),
      ),
    unidades: entero("Escribe un número entero entre 1 y 10,000.", UNIDADES.min, UNIDADES.max),
    personasPorEquipo: entero(
      "Las personas por equipo van de 1 a 100, sin decimales.",
      PERSONAS_POR_EQUIPO.min,
      PERSONAS_POR_EQUIPO.max,
    ),
    minimo: entero("Escribe un número entero entre 1 y 10,000.", UNIDADES.min, UNIDADES.max).optional(),
    // Vacío = sin límite (0019_cantidad.sql).
    maximoPorPersona: entero("Escribe un número entero entre 1 y 10,000.", UNIDADES.min, UNIDADES.max).optional(),
    minutosPago: entero("Los minutos para pagar van de 6 a 1,440 (24 horas).", 6, 1440),
    // Todo o nada: tiempo para pagar cuando se junta el mínimo.
    minutosQuorum: entero("El tiempo para pagar va de 6 a 1,440 minutos (24 horas).", 6, 1440),
  })
  .superRefine((d, ctx) => {
    if (d.maximoPorPersona !== undefined) {
      if (d.personasPorEquipo !== 1) {
        ctx.addIssue({
          code: "custom",
          path: ["maximoPorPersona"],
          message: "El máximo por persona solo se puede usar con 1 persona por equipo.",
        });
      } else if (d.maximoPorPersona > d.unidades) {
        const { plural } = textosUnidad(d.tipo, d.personasPorEquipo);
        ctx.addIssue({
          code: "custom",
          path: ["maximoPorPersona"],
          message: `El máximo por persona no puede ser mayor que el total de ${plural} (${d.unidades}).`,
        });
      }
    }
    // Todo o nada solo en ofertas individuales (lo refuerza 0014_todo_o_nada.sql).
    if (d.minimo !== undefined && d.personasPorEquipo !== 1) {
      ctx.addIssue({
        code: "custom",
        path: ["minimo"],
        message: "El mínimo de Todo o nada solo se puede usar con 1 persona por equipo.",
      });
      return;
    }
    if (d.minimo !== undefined && d.minimo > d.unidades) {
      const { plural } = textosUnidad(d.tipo, d.personasPorEquipo);
      ctx.addIssue({
        code: "custom",
        path: ["minimo"],
        message: `El mínimo no puede ser mayor que el total de ${plural} disponibles (${d.unidades}).`,
      });
    }
  });

export type OfertaValidada = z.output<typeof esquema>;

// Recibe los textos tal cual vienen del formulario.
export function validarOferta(
  valores: Record<string, string>,
):
  | { ok: true; datos: OfertaValidada }
  | { ok: false; errores: Partial<Record<CampoOferta, string>> } {
  const resultado = esquema.safeParse({
    tipo: valores.tipo,
    nombre: valores.nombre ?? "",
    descripcion: valores.descripcion ?? "",
    fechaLimite: valores.fechaLimite ?? "",
    precio: valores.precio ?? "",
    unidades: valores.unidades ?? "",
    // Solo los eventos tienen equipos; productos y preventas son de 1.
    personasPorEquipo: valores.tipo === "evento" ? (valores.personasPorEquipo ?? "") : "1",
    minimo: valores.minimo || undefined,
    maximoPorPersona: valores.maximoPorPersona || undefined,
    minutosPago: valores.minutosPago || "15",
    minutosQuorum: valores.minutosQuorum || "60",
  });

  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Partial<Record<CampoOferta, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoOferta | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  // Con mínimo, la fecha límite es cuando se decide si se cobra o no.
  if (valores.minimo && !valores.fechaLimite) {
    errores.fechaLimite = "Con mínimo de Todo o nada la fecha límite es obligatoria: es cuando se decide si se cobra.";
  }
  return { ok: false, errores };
}
