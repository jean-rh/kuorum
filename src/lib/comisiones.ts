// Comisión estimada que cobraría un cobro con tarjeta (porcentaje sobre el
// monto, IVA incluido). Es una estimación genérica para el panel ("Sin
// comisiones"), no la tarifa de ninguna empresa: cámbiala solo aquí.
export const COMISION_TARJETA_ESTIMADA = 0.04;

export function comisionTarjetaEstimada(centavos: number): number {
  return Math.round(centavos * COMISION_TARJETA_ESTIMADA);
}

// "4 %" para el texto de la tarjeta.
export const PORCENTAJE_COMISION_TARJETA = `${(COMISION_TARJETA_ESTIMADA * 100).toLocaleString("es-MX", {
  maximumFractionDigits: 1,
})} %`;
