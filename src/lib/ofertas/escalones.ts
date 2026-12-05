// Precio escalonado de Todo o nada (0034_precio_escalonado.sql): hasta dos
// escalones ("si llegamos a 20, cuesta $80"). El precio base aplica al llegar
// al mínimo.
//
// Estas funciones solo calculan lo que se MUESTRA. El monto que se cobra lo
// calcula la base en cerrar_escalonada (precio_escalonado), con la oferta
// bloqueada, y lo guarda en members.share_cents.

export type Escalon = { unidades: number; precioCentavos: number };

export const MAXIMO_ESCALONES = 2;

type ColumnasEscalones = {
  tier1_units?: number | null;
  tier1_price_cents?: number | null;
  tier2_units?: number | null;
  tier2_price_cents?: number | null;
};

// Los escalones de una fila de offers, de menor a mayor. [] sin escalones
// (o con la base anterior a 0034, que no trae las columnas).
export function escalonesDe(o: ColumnasEscalones): Escalon[] {
  const escalones: Escalon[] = [];
  if (o.tier1_units && o.tier1_price_cents) {
    escalones.push({ unidades: o.tier1_units, precioCentavos: o.tier1_price_cents });
    if (o.tier2_units && o.tier2_price_cents) {
      escalones.push({ unidades: o.tier2_units, precioCentavos: o.tier2_price_cents });
    }
  }
  return escalones;
}

// Precio por unidad con lo que se ha juntado. Igual que precio_escalonado en la base.
export function precioVigente(base: number, escalones: readonly Escalon[], juntados: number): number {
  let precio = base;
  for (const e of escalones) if (juntados >= e.unidades) precio = e.precioCentavos;
  return precio;
}

// El siguiente escalón que falta y cuántas unidades le faltan; null si ya se alcanzaron todos.
export function siguienteEscalon(
  escalones: readonly Escalon[],
  juntados: number,
): { escalon: Escalon; faltan: number } | null {
  const escalon = escalones.find((e) => juntados < e.unidades);
  return escalon ? { escalon, faltan: escalon.unidades - juntados } : null;
}
