import { concordar, textosUnidad, type TipoOferta } from "./textos";

// Mensaje de "Compartir avance" (oferta pública y panel). Compartido por
// cliente y servidor: solo arma texto con lo que dice la base (disponibles,
// apartados de Todo o nada). Nunca decide nada.

export type DatosAvance = {
  nombre: string;
  tipo: TipoOferta;
  personasPorEquipo: number;
  unidades: number;
  // null si no se pudo leer: el mensaje sale sin números.
  disponibles: number | null;
  minimo: number | null;
  juntados: number | null;
  quorumAlcanzado: boolean;
  url: string;
};

const numero = (n: number) => n.toLocaleString("es-MX");

export function mensajeAvance(d: DatosAvance): string {
  const u = textosUnidad(d.tipo, d.personasPorEquipo);
  const oferta = `“${d.nombre}”`;
  const enEquipo = d.personasPorEquipo >= 2;
  const cuantas = (n: number) => `${numero(n)} ${n === 1 ? u.singular : u.plural}`;

  // Todo o nada mientras se junta el mínimo.
  if (d.minimo && !d.quorumAlcanzado && !enEquipo) {
    if (d.juntados === null) {
      return `Para que se arme ${oferta} hacen falta ${cuantas(d.minimo)}; nadie paga hasta entonces. Apúntate aquí: ${d.url}`;
    }
    const faltan = Math.max(0, d.minimo - d.juntados);
    if (d.juntados === 0) {
      return `Arrancamos ${oferta}: hacen falta ${cuantas(d.minimo)} para que se arme; nadie paga hasta entonces. Apúntate aquí: ${d.url}`;
    }
    return `Ya somos ${numero(d.juntados)} de ${numero(d.minimo)} para ${oferta}, ${faltan === 1 ? "falta 1" : `faltan ${numero(faltan)}`} para que se arme; nadie paga hasta entonces. Apúntate aquí: ${d.url}`;
  }

  const armado = d.minimo && d.quorumAlcanzado ? `¡Se armó ${oferta}! ` : "";
  if (d.disponibles === null) {
    return `${armado || `${oferta}: `}${enEquipo ? `arma tu equipo de ${numero(d.personasPorEquipo)}` : "aparta"} aquí: ${d.url}`;
  }

  const ocupados = Math.max(0, d.unidades - d.disponibles);
  // Con "¡Se armó “X”!" al inicio, el nombre no se repite.
  const en = (preposicion: string) => (armado ? "" : ` ${preposicion} ${oferta}`);
  const quedan = d.disponibles === 1 ? `queda ${cuantas(1)}` : `quedan ${cuantas(d.disponibles)}`;

  if (d.disponibles === 0) {
    return enEquipo
      ? `${armado}Ya se llenaron los ${numero(d.unidades)} equipos${en("de")}. Míralo aquí: ${d.url}`
      : `${armado}Se ${d.unidades === 1 ? "apartó" : "apartaron"} ${concordar(u, d.unidades === 1 ? "el" : "los")} ${cuantas(d.unidades)}${en("de")}. Fórmate aquí por si se libera ${concordar(u, "uno")}: ${d.url}`;
  }

  if (enEquipo) {
    const inicio =
      ocupados === 0
        ? `Abrimos ${oferta}: ${cuantas(d.unidades)} de ${numero(d.personasPorEquipo)}.`
        : `Ya ${ocupados === 1 ? "va 1 equipo" : `van ${numero(ocupados)} equipos`} de ${numero(d.unidades)}${en("en")}, ${quedan}.`;
    return `${armado}${inicio} Arma el tuyo aquí: ${d.url}`;
  }

  if (ocupados === 0) {
    return `${armado}Abrimos ${oferta}: ${cuantas(d.unidades)}. Aparta ${concordar(u, "el")} ${concordar(u, "tuyo")} aquí: ${d.url}`;
  }
  const inicio =
    d.tipo === "evento"
      ? `Ya somos ${numero(ocupados)} de ${numero(d.unidades)}${en("en")}, ${quedan}.`
      : `Ya ${ocupados === 1 ? "se apartó" : "se apartaron"} ${numero(ocupados)} de ${cuantas(d.unidades)}${en("de")}, ${quedan}.`;
  return `${armado}${inicio} Aparta aquí: ${d.url}`;
}

// En computadora: WhatsApp Web / app de escritorio con el texto listo.
export const enlaceCompartirWhatsapp = (mensaje: string) => `https://wa.me/?text=${encodeURIComponent(mensaje)}`;
