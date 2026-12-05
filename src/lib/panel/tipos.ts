// Tipos y textos del panel del organizador. Compartido por cliente y servidor:
// aquí no hay datos, solo formas y etiquetas.

export type EstadoOferta = "borrador" | "cancelada" | "juntando" | "llena" | "cerrada" | "quorum" | "activa";

export const ESTADO_OFERTA: Record<EstadoOferta, { texto: string; clase: string }> = {
  borrador: { texto: "Borrador", clase: "bg-tinta/10 text-tinta/70" },
  juntando: { texto: "Juntando", clase: "bg-ambar/20 text-amber-800" },
  quorum: { texto: "Quórum alcanzado", clase: "bg-violeta/15 text-violeta" },
  activa: { texto: "Activa", clase: "bg-verde/15 text-green-700" },
  llena: { texto: "Llena", clase: "bg-tinta text-white" },
  cerrada: { texto: "Cerrada", clase: "bg-tinta/10 text-tinta/70" },
  cancelada: { texto: "Cancelada", clase: "bg-coral/15 text-coral" },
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

export const ESTADO_APARTADO: Record<EstadoApartado, { texto: string; clase: string }> = {
  comprometido: { texto: "Comprometido", clase: "bg-violeta/15 text-violeta" },
  apartado: { texto: "Apartado", clase: "bg-ambar/20 text-amber-800" },
  confirmado: { texto: "Confirmado", clase: "bg-verde/15 text-green-700" },
  pagado: { texto: "Pagado", clase: "bg-verde/15 text-green-700" },
  vencido: { texto: "Vencido", clase: "bg-coral/15 text-coral" },
  cancelado: { texto: "Cancelado", clase: "bg-tinta/10 text-tinta/60" },
  reembolso_pendiente: { texto: "Reembolso pendiente", clase: "bg-coral text-white" },
  revision: { texto: "Revisión", clase: "bg-ambar text-tinta" },
};

export function estadoApartado(valor: string): { texto: string; clase: string } {
  return ESTADO_APARTADO[valor as EstadoApartado] ?? { texto: valor, clase: "bg-tinta/10 text-tinta/60" };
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
