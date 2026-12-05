import { z } from "zod";
import { PERSONAS_POR_EQUIPO, TIPOS_OFERTA, UBICACIONES, UNIDADES, textosUnidad } from "./textos";
import { esquemaWhatsapp } from "./whatsapp";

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
  // Precio escalonado de Todo o nada (opcional, 0034_precio_escalonado.sql).
  "escalon1Unidades",
  "escalon1Precio",
  "escalon2Unidades",
  "escalon2Precio",
  // Solo eventos (0021_fecha_lugar.sql).
  "fechaEvento",
  "finEvento",
  "ubicacion",
  "lugar",
  "direccion",
  "plataforma",
  // "Tu WhatsApp para dudas" (opcional, 0033_whatsapp_organizador.sql).
  "whatsapp",
  // Casilla "Acepto los términos de uso" (obligatoria).
  "terminos",
] as const;
export type CampoOferta = (typeof CAMPOS_OFERTA)[number];

// México centro no tiene horario de verano desde 2022: siempre UTC-6.
const ZONA_MX = "-06:00";
const PRECIO_MAXIMO_CENTAVOS = 100_000_000; // $1,000,000.00

// "2026-12-12T10:00" (datetime-local) en hora del centro de México.
function fechaMx(mensaje: string) {
  return z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, mensaje)
    .transform((v) => new Date(`${v}:00${ZONA_MX}`))
    .refine((f) => !Number.isNaN(f.getTime()), "Elige una fecha y hora válidas.");
}

// Texto opcional: vacío = null.
function textoOpcional(max: number, mensaje: string) {
  return z
    .string()
    .max(max, mensaje)
    .transform((v) => v.replace(/\s+/g, " ").trim() || null);
}

function entero(mensaje: string, min: number, max: number) {
  return z
    .string()
    .regex(/^\d+$/, mensaje)
    .transform(Number)
    .pipe(z.number().int().min(min, mensaje).max(max, mensaje));
}

// "$1,250.50" -> 125050 centavos, sin pasar por flotantes.
function precioEnCentavos(mensajeMinimo: string) {
  return z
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
        .min(100, mensajeMinimo)
        .max(PRECIO_MAXIMO_CENTAVOS, "El precio máximo es de $1,000,000.00."),
    );
}

const esquema = z
  .object({
    tipo: z.enum(TIPOS_OFERTA, "Elige si es un evento, un producto o una preventa."),
    terminos: z.literal("on", "Para crear la oferta acepta los términos de uso."),
    nombre: z
      .string()
      .min(3, "El nombre debe tener al menos 3 caracteres.")
      .max(120, "El nombre no puede pasar de 120 caracteres."),
    descripcion: z.string().max(2000, "La descripción no puede pasar de 2,000 caracteres."),
    fechaLimite: fechaMx("Elige una fecha y hora límite.")
      .refine((f) => f.getTime() > Date.now() + 60 * 60 * 1000, "La fecha límite debe ser al menos dentro de una hora."),
    precio: precioEnCentavos("El precio mínimo es de $1.00."),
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
    // Precio escalonado: "si llegamos a 20, cuesta $80". Se revisa en superRefine.
    escalon1Unidades: entero("Escribe un número entero entre 1 y 10,000.", UNIDADES.min, UNIDADES.max).optional(),
    escalon1Precio: precioEnCentavos("El precio mínimo es de $1.00.").optional(),
    escalon2Unidades: entero("Escribe un número entero entre 1 y 10,000.", UNIDADES.min, UNIDADES.max).optional(),
    escalon2Precio: precioEnCentavos("El precio mínimo es de $1.00.").optional(),
    // Eventos: cuándo es y dónde. Se revisan en superRefine solo si es evento.
    fechaEvento: fechaMx("Elige la fecha y hora del evento.").optional(),
    finEvento: fechaMx("Elige una fecha y hora de término válidas.").optional(),
    ubicacion: z.enum(UBICACIONES, "Elige si es presencial, en línea o si no aplica."),
    lugar: textoOpcional(120, "El nombre del lugar no puede pasar de 120 caracteres."),
    direccion: textoOpcional(300, "La dirección no puede pasar de 300 caracteres."),
    plataforma: textoOpcional(80, "La plataforma no puede pasar de 80 caracteres."),
    // 10 dígitos o vacío (null). Solo se usa en el enlace "Escríbele al organizador".
    whatsapp: esquemaWhatsapp,
  })
  .superRefine((d, ctx) => {
    if (d.tipo === "evento") {
      if (!d.fechaEvento) {
        ctx.addIssue({ code: "custom", path: ["fechaEvento"], message: "Elige la fecha y hora del evento." });
      } else {
        if (d.fechaLimite.getTime() > d.fechaEvento.getTime()) {
          ctx.addIssue({
            code: "custom",
            path: ["fechaLimite"],
            message: "La fecha límite para apartar no puede ser después de que empiece el evento.",
          });
        }
        if (d.finEvento && d.finEvento.getTime() <= d.fechaEvento.getTime()) {
          ctx.addIssue({
            code: "custom",
            path: ["finEvento"],
            message: "El evento debe terminar después de que empieza.",
          });
        }
      }
      if (d.ubicacion === "presencial" && !d.lugar) {
        ctx.addIssue({
          code: "custom",
          path: ["lugar"],
          message: "Escribe el nombre del lugar, por ejemplo Deportivo Coyoacán.",
        });
      }
    }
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
      return;
    }
    revisarEscalones(d, ctx);
  });

// Mismas reglas que offers_escalones_check (0034_precio_escalonado.sql): solo
// con mínimo, cada escalón completo (cantidad y precio), mínimo < escalón 1 <
// escalón 2 <= unidades y cada uno más barato que el anterior.
function revisarEscalones(
  d: {
    tipo: (typeof TIPOS_OFERTA)[number];
    personasPorEquipo: number;
    unidades: number;
    precio: number;
    minimo?: number;
    escalon1Unidades?: number;
    escalon1Precio?: number;
    escalon2Unidades?: number;
    escalon2Precio?: number;
  },
  ctx: z.RefinementCtx,
) {
  const { plural } = textosUnidad(d.tipo, d.personasPorEquipo);
  const error = (path: CampoOferta, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  const escalones = [
    { n: 1, unidades: d.escalon1Unidades, precio: d.escalon1Precio, campoU: "escalon1Unidades", campoP: "escalon1Precio" },
    { n: 2, unidades: d.escalon2Unidades, precio: d.escalon2Precio, campoU: "escalon2Unidades", campoP: "escalon2Precio" },
  ] as const;
  const hay = escalones.filter((e) => e.unidades !== undefined || e.precio !== undefined);
  if (hay.length === 0) return;

  if (d.minimo === undefined) {
    error(hay[0].campoU, "El precio escalonado solo se puede usar con un mínimo de Todo o nada.");
    return;
  }
  if (hay.some((e) => e.n === 2) && !hay.some((e) => e.n === 1)) {
    error("escalon1Unidades", "Llena primero el escalón 1.");
    return;
  }

  let anteriorUnidades = d.minimo;
  let anteriorPrecio = d.precio;
  let anteriorTexto = "el mínimo";
  for (const e of hay) {
    if (e.unidades === undefined) {
      error(e.campoU, `Escribe a cuántos ${plural} baja el precio.`);
      return;
    }
    if (e.precio === undefined) {
      error(e.campoP, "Escribe el precio de este escalón.");
      return;
    }
    if (e.unidades <= anteriorUnidades) {
      error(e.campoU, `Debe ser mayor que ${anteriorTexto} (${anteriorUnidades}).`);
      return;
    }
    if (e.unidades > d.unidades) {
      error(e.campoU, `No puede ser mayor que el total de ${plural} (${d.unidades}).`);
      return;
    }
    if (e.precio >= anteriorPrecio) {
      error(e.campoP, e.n === 1 ? "Debe ser más barato que el precio base." : "Debe ser más barato que el escalón 1.");
      return;
    }
    anteriorUnidades = e.unidades;
    anteriorPrecio = e.precio;
    anteriorTexto = "el escalón 1";
  }
}

export type OfertaValidada = z.output<typeof esquema>;

// Recibe los textos tal cual vienen del formulario.
export function validarOferta(
  valores: Record<string, string>,
):
  | { ok: true; datos: OfertaValidada }
  | { ok: false; errores: Partial<Record<CampoOferta, string>> } {
  const resultado = esquema.safeParse({
    tipo: valores.tipo,
    terminos: valores.terminos,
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
    escalon1Unidades: valores.escalon1Unidades || undefined,
    escalon1Precio: valores.escalon1Precio || undefined,
    escalon2Unidades: valores.escalon2Unidades || undefined,
    escalon2Precio: valores.escalon2Precio || undefined,
    // Productos y preventas no llevan fecha ni ubicación: se ignora lo que llegue.
    fechaEvento: (valores.tipo === "evento" && valores.fechaEvento) || undefined,
    finEvento: (valores.tipo === "evento" && valores.finEvento) || undefined,
    ubicacion: valores.tipo === "evento" ? valores.ubicacion || "no_aplica" : "no_aplica",
    lugar: valores.tipo === "evento" && valores.ubicacion === "presencial" ? (valores.lugar ?? "") : "",
    direccion: valores.tipo === "evento" && valores.ubicacion === "presencial" ? (valores.direccion ?? "") : "",
    plataforma: valores.tipo === "evento" && valores.ubicacion === "en_linea" ? (valores.plataforma ?? "") : "",
    whatsapp: valores.whatsapp ?? "",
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
