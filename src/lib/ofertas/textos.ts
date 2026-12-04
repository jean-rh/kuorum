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

export function formatearPesos(centavos: number): string {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(
    centavos / 100,
  );
}
