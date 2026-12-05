// Tiempo de confirmación de un pago: de la creación del cobro (charges.created_at)
// a la llegada del webhook de pey (charges.webhook_at, lo pone un trigger de
// 0016_panel.sql). Solo se muestra si está medido: sin webhook_at no hay dato.
// Ningún texto fijo de Kuorum promete un tiempo; este es el único que se
// muestra y siempre es el medido.

export function segundosConfirmacion(creado: string | null | undefined, webhook: string | null | undefined): number | null {
  if (!creado || !webhook) return null;
  const segundos = (new Date(webhook).getTime() - new Date(creado).getTime()) / 1000;
  return Number.isFinite(segundos) && segundos > 0 ? segundos : null;
}

// "3.2 segundos", "1 segundo", "2 min 5 s".
export function duracion(segundos: number): string {
  if (segundos < 60) {
    const redondeado = Math.max(0.1, Math.round(segundos * 10) / 10);
    const texto = redondeado.toLocaleString("es-MX", { maximumFractionDigits: 1 });
    return `${texto} ${redondeado === 1 ? "segundo" : "segundos"}`;
  }
  const min = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return s ? `${min} min ${s} s` : `${min} min`;
}

export function textoConfirmacion(segundos: number | null): string | null {
  return segundos === null ? null : `Pago confirmado en ${duracion(segundos)}`;
}
