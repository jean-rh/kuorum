import type { CampoOferta } from "./esquema";

// Plantillas de "Nueva oferta": llenan el formulario con el modo correcto y un
// ejemplo editable, y ocultan los campos que no aplican. Solo es interfaz: lo
// que se envía pasa por zod en el servidor como cualquier oferta.

export type IdPlantilla = "preventa" | "taller" | "torneo" | "marketplace";

export type Plantilla = {
  id: IdPlantilla;
  titulo: string;
  // Frase corta de la tarjeta.
  frase: string;
  modo: string;
  valores: Record<string, string>;
  // Campos que no se muestran (su valor, si tiene, va en un input oculto).
  ocultos: CampoOferta[];
  // Fecha sugerida: días desde hoy y hora (centro de México).
  dias: number;
  hora: string;
};

export const PLANTILLAS: readonly Plantilla[] = [
  {
    id: "preventa",
    titulo: "Preventa",
    frase: "“Si se juntan 15, horneo.”",
    modo: "Todo o nada",
    valores: {
      tipo: "preventa",
      nombre: "Preventa de pan de muerto",
      descripcion:
        "Caja con 4 piezas recién horneadas. Si se juntan 15 pedidos, horneo; si no se juntan antes de la fecha límite, no se le cobra a nadie. Se recoge en el local el sábado.",
      precio: "180",
      unidades: "30",
      minimo: "15",
      minutosQuorum: "60",
      minutosPago: "15",
    },
    ocultos: ["tipo"],
    dias: 7,
    hora: "20:00",
  },
  {
    id: "taller",
    titulo: "Clase o taller",
    frase: "Cupo limitado, cada quien paga su lugar.",
    modo: "Individual",
    valores: {
      tipo: "evento",
      personasPorEquipo: "1",
      nombre: "Taller de cerámica para principiantes",
      descripcion: "Clase de 2 horas con materiales incluidos. Te llevas la pieza que hagas. No necesitas experiencia.",
      ubicacion: "presencial",
      precio: "450",
      unidades: "12",
      maximoPorPersona: "2",
      minutosPago: "15",
    },
    ocultos: ["tipo", "personasPorEquipo", "minimo", "minutosQuorum"],
    dias: 7,
    hora: "18:00",
  },
  {
    id: "torneo",
    titulo: "Torneo o equipo",
    frase: "El capitán aparta y cada integrante paga su parte.",
    modo: "Equipos",
    valores: {
      tipo: "evento",
      personasPorEquipo: "5",
      nombre: "Torneo relámpago de fut 5",
      descripcion:
        "Equipos de 5. El capitán aparta el lugar y cada integrante paga su parte con su propio cobro CoDi. Incluye arbitraje y premio al campeón.",
      ubicacion: "presencial",
      precio: "120",
      unidades: "16",
      minutosPago: "30",
    },
    ocultos: ["tipo", "minimo", "minutosQuorum", "maximoPorPersona"],
    dias: 10,
    hora: "10:00",
  },
  {
    id: "marketplace",
    titulo: "Pieza de Marketplace",
    frase: "Una sola pieza, apartado corto.",
    modo: "Apartado corto",
    valores: {
      tipo: "producto",
      nombre: "Bicicleta de ruta talla M",
      descripcion:
        "Usada, en buen estado. Apártala pagando con CoDi y te la guardo; se entrega en persona. Si no pagas a tiempo, el apartado se libera solo.",
      precio: "3500",
      unidades: "1",
      minutosPago: "10",
    },
    ocultos: ["tipo", "minimo", "minutosQuorum", "maximoPorPersona"],
    dias: 3,
    hora: "20:00",
  },
];

// "2026-12-12T20:00" a `dias` de hoy en hora del centro de México (UTC-6,
// sin horario de verano). Solo se llama en el navegador al elegir plantilla.
export function fechaSugerida(ahora: number, dias: number, hora: string): string {
  const mx = new Date(ahora - 6 * 60 * 60 * 1000 + dias * 24 * 60 * 60 * 1000);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${mx.getUTCFullYear()}-${dos(mx.getUTCMonth() + 1)}-${dos(mx.getUTCDate())}T${hora}`;
}

// Valores con los que se abre el formulario para una plantilla.
export function valoresDePlantilla(p: Plantilla, ahora: number): Record<string, string> {
  const fecha = fechaSugerida(ahora, p.dias, p.hora);
  // En eventos, apartar se puede hasta la hora en que empieza.
  return p.valores.tipo === "evento"
    ? { ...p.valores, fechaEvento: fecha, fechaLimite: fecha }
    : { ...p.valores, fechaLimite: fecha };
}
