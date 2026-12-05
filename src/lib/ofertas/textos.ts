// Textos que dependen del tipo de oferta. Compartido por cliente y servidor.

export const TIPOS_OFERTA = ["evento", "producto", "preventa"] as const;
export type TipoOferta = (typeof TIPOS_OFERTA)[number];

export const TEXTOS_TIPO: Record<
  TipoOferta,
  { nombre: string; unidad: string; unidades: string; ejemploNombre: string }
> = {
  evento: {
    nombre: "Evento",
    unidad: "lugar",
    unidades: "lugares",
    ejemploNombre: "Torneo de pádel en Coyoacán",
  },
  producto: {
    nombre: "Producto",
    unidad: "pieza",
    unidades: "piezas",
    ejemploNombre: "Playera edición limitada",
  },
  preventa: {
    nombre: "Preventa",
    unidad: "pedido",
    unidades: "pedidos",
    ejemploNombre: "Preventa de pan de muerto",
  },
};

// Dónde es un evento. "no_aplica" se guarda como null (0021_fecha_lugar.sql).
export const UBICACIONES = ["presencial", "en_linea", "no_aplica"] as const;
export type Ubicacion = (typeof UBICACIONES)[number];

export const PERSONAS_POR_EQUIPO = { min: 1, max: 100 } as const;
export const UNIDADES = { min: 1, max: 10_000 } as const;

// Qué se vende en cada oferta. En eventos con 2 o más personas por equipo,
// cada unidad es un equipo; el precio siempre es por persona o por unidad.
// `femenino`: "pieza" es la única unidad femenina; los adjetivos y artículos
// que la acompañan se ajustan con `concordar`.
export type TextosUnidad = { singular: string; plural: string; precioPor: string; femenino: boolean };

export function textosUnidad(tipo: TipoOferta, personasPorEquipo: number): TextosUnidad {
  if (tipo === "evento") {
    return personasPorEquipo >= 2
      ? { singular: "equipo", plural: "equipos", precioPor: "persona", femenino: false }
      : { singular: "lugar", plural: "lugares", precioPor: "persona", femenino: false };
  }
  const { unidad, unidades } = TEXTOS_TIPO[tipo];
  return { singular: unidad, plural: unidades, precioPor: unidad, femenino: tipo === "producto" };
}

// Palabras que no siguen la regla -o/-a.
const FEMENINOS: Record<string, string> = {
  el: "la",
  los: "las",
  un: "una",
  uno: "una",
  ningún: "ninguna",
  algún: "alguna",
  cuántos: "cuántas",
  "¿cuántos?": "¿cuántas?",
};

// Pone en femenino una palabra escrita en masculino si la unidad es femenina:
// concordar(u, "ocupados") -> "ocupadas" con piezas; "ocupados" con lugares,
// equipos o pedidos. Respeta la mayúscula inicial.
export function concordar(u: Pick<TextosUnidad, "femenino">, masculino: string): string {
  if (!u.femenino) return masculino;
  const minuscula = masculino.toLowerCase();
  const cambio = FEMENINOS[minuscula] ?? minuscula.replace(/o(s?)$/, "a$1");
  return masculino !== minuscula ? cambio.replace(/\p{L}/u, (letra) => letra.toUpperCase()) : cambio;
}

export function ayudaPersonasPorEquipo(personasPorEquipo: number): string {
  return personasPorEquipo >= 2
    ? "Cada integrante paga su parte con su propio cobro CoDi"
    : "Individual: cada quien paga su lugar";
}

export function formatearPesos(centavos: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(
    centavos / 100,
  );
}
