import { z } from "zod";
import { TEXTOS_TIPO, TIPOS_OFERTA } from "./textos";

// Validación de una oferta nueva. Se usa SOLO en el servidor (server action);
// vive aparte para poder probarla sin Next.

export const CAMPOS_OFERTA = [
  "tipo",
  "nombre",
  "descripcion",
  "fechaLimite",
  "precio",
  "unidades",
  "tamanoGrupo",
  "minimo",
  "minutosPago",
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
    unidades: entero("Escribe un número entero entre 1 y 100,000.", 1, 100_000),
    tamanoGrupo: entero("El grupo debe ser de 1 a 5 personas.", 1, 5).optional(),
    minimo: entero("Escribe un número entero mayor a 0.", 1, 100_000).optional(),
    minutosPago: entero("Los minutos para pagar van de 6 a 1,440 (24 horas).", 6, 1440),
  })
  .superRefine((d, ctx) => {
    const { unidades } = TEXTOS_TIPO[d.tipo];
    if (d.minimo !== undefined && d.minimo > d.unidades) {
      ctx.addIssue({
        code: "custom",
        path: ["minimo"],
        message: `El mínimo no puede ser mayor que el total de ${unidades} disponibles (${d.unidades}).`,
      });
    }
    if (d.tipo === "evento" && d.tamanoGrupo !== undefined && d.tamanoGrupo > d.unidades) {
      ctx.addIssue({
        code: "custom",
        path: ["tamanoGrupo"],
        message: `El grupo no puede ser más grande que el total de ${unidades} disponibles (${d.unidades}).`,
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
    // El tamaño de grupo solo aplica a eventos; vacío = opcional.
    tamanoGrupo: valores.tipo === "evento" && valores.tamanoGrupo ? valores.tamanoGrupo : undefined,
    minimo: valores.minimo || undefined,
    minutosPago: valores.minutosPago || "15",
  });

  if (resultado.success) return { ok: true, datos: resultado.data };

  const errores: Partial<Record<CampoOferta, string>> = {};
  for (const issue of resultado.error.issues) {
    const campo = issue.path[0] as CampoOferta | undefined;
    if (campo && !errores[campo]) errores[campo] = issue.message;
  }
  return { ok: false, errores };
}
