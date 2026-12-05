// Tipos y textos del panel del organizador. Compartido por cliente y servidor:
// aquí no hay datos, solo formas y etiquetas.

import type { TonoEtiqueta } from "@/components/ui/etiqueta";

export type EstadoOferta = "borrador" | "cancelada" | "juntando" | "llena" | "cerrada" | "quorum" | "activa";

// Colores de la etiqueta (ver src/components/ui/etiqueta.tsx).
export const ESTADO_OFERTA: Record<EstadoOferta, { texto: string; tono: TonoEtiqueta }> = {
  borrador: { texto: "Borrador", tono: "gris" },
  juntando: { texto: "Juntando", tono: "violeta" },
  quorum: { texto: "Quórum alcanzado", tono: "ambar" },
  activa: { texto: "Activa", tono: "verde" },
  llena: { texto: "Llena", tono: "tinta" },
  cerrada: { texto: "Cerrada", tono: "gris" },
  cancelada: { texto: "Cancelada", tono: "coral" },
};

export type EstadoApartado =
  | "comprometido"
  | "apartado"
  | "confirmado"
  | "vencido"
  | "cancelado"
  | "reembolso_pendiente"
  | "revision"
  | "pagado";

// Apartado ámbar, confirmado verde, vencido coral, comprometido violeta y
// revisión gris.
export const ESTADO_APARTADO: Record<EstadoApartado, { texto: string; tono: TonoEtiqueta }> = {
  comprometido: { texto: "Comprometido", tono: "violeta" },
  apartado: { texto: "Apartado", tono: "ambar" },
  confirmado: { texto: "Confirmado", tono: "verde" },
  pagado: { texto: "Pagado", tono: "verde" },
  vencido: { texto: "Vencido", tono: "coral" },
  cancelado: { texto: "Cancelado", tono: "gris" },
  reembolso_pendiente: { texto: "Por devolver", tono: "coral" },
  revision: { texto: "En revisión", tono: "gris" },
};

export function estadoApartado(valor: string): { texto: string; tono: TonoEtiqueta } {
  return ESTADO_APARTADO[valor as EstadoApartado] ?? { texto: valor, tono: "gris" };
}

export type ApartadoPanel = {
  id: string;
  equipo: string | null;
  alias: string;
  celular4: string | null;
  estado: string;
  monto_cents: number;
  num_ref: string | null;
  creado: string;
  integrantes: number | null;
  pagaron: number | null;
  // Unidades de la reservación (más de 1 si se compró por cantidad).
  cantidad: number;
  // Todos los numRef de la reservación (de cada integrante), para el buscador.
  folios: string[];
  // Comprobantes válidos (pagado y confirmado): enlace a /c/[codigo].
  comprobantes: { alias: string; num_ref: string; codigo: string }[];
};

export type MetricasOferta = {
  confirmados: number;
  esperando: number;
  cobrado_cents: number;
  promedio_segundos: number | null;
  pagos_medidos: number;
};

export type PagoPorAtender = {
  oferta: string;
  equipo: string | null;
  alias: string;
  celular4: string | null;
  num_ref: string;
  estado: "revisar" | "reembolso_pendiente";
  esperado: number;
  recibido: number | null;
  pagado_en: string | null;
};

export type DetalleOferta = {
  metricas: MetricasOferta;
  apartados: ApartadoPanel[];
  pagos: PagoPorAtender[];
  // Cobros que pey no pudo crear en las últimas 24 h (0029_alertas_panel.sql).
  cobrosFallidos: number;
  // Cobros que pey rechazó con INVALID_STATE en las últimas 24 h, sin un cobro
  // exitoso después (0030_pagos_no_disponibles.sql): nadie puede pagar.
  pagosNoDisponibles: number;
  // "Entraron 12 de 20" (personas), de mis_entradas (0031_entrada.sql). null
  // si no se pudo leer (o la base es anterior a 0031).
  entradas: { entraron: number; total: number } | null;
  // Lista de espera, de mis_lista_espera (0032_lista_espera.sql): personas
  // formadas y a cuántas ya se les dio lugar sin que hayan pagado. null si no
  // se pudo leer (o la base es anterior a 0032).
  listaEspera?: { enEspera: number; conLugar: number } | null;
  // Para "Compartir avance": unidades disponibles y apuntados en Todo o nada
  // (available_units y committed_units). null si no se pudo leer.
  avance?: { disponibles: number | null; juntados: number | null } | null;
};

// Una fila de mis_alertas (0029_alertas_panel.sql): solo ofertas con algo.
export type AlertasOferta = {
  oferta: string;
  cobros_fallidos: number;
  en_revision: number;
  por_devolver: number;
  pagos_no_disponibles: number;
};

export function folio(numRef: string): string {
  return `K-${numRef.padStart(7, "0")}`;
}

// Buscador del panel: acepta "K-0001234", "k0001234", "0001234" o "1234" y
// compara contra el folio completo de 7 dígitos (también coincide un pedazo).
export function coincideFolio(numRef: string, busqueda: string): boolean {
  const digitos = busqueda.replace(/^\s*k\s*-?/i, "").replace(/\D/g, "");
  return digitos.length > 0 && numRef.padStart(7, "0").includes(digitos);
}

export function formatearHora(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Mexico_City",
  }).format(new Date(iso));
}

// Pantalla grande (/o/[slug]/en-vivo): solo nombres para mostrar (alias o
// nombre del equipo) y conteos. Nunca celulares, montos ni folios.
export type PersonaEnVivo = { id: string; nombre: string; cantidad: number };

export type EnVivo = {
  // Unidades confirmadas (pagadas): suma de cantidades; cada equipo cuenta 1.
  confirmados: number;
  // Apuntados en Todo o nada (committed_units). null si no se pudo leer.
  juntados: number | null;
  // Unidades disponibles (available_units). null si no se pudo leer.
  disponibles: number | null;
  quorumAlcanzado: boolean;
  // Confirmados (y, mientras se junta el mínimo, apuntados), lo más nuevo primero.
  personas: PersonaEnVivo[];
};
