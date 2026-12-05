"use client";

import { useConsultaEstado } from "./use-consulta-estado";

const CADA_MS = 5000;
const VENTANA_MS = 2 * 60_000;

// Ya venció, pero un pago de último segundo puede llegar un poco después: se
// sigue consultando cada 5 s hasta 2 minutos después del vencimiento. Si en ese
// tiempo se confirma, la página pasa a "¡Ya quedaste!" como siempre. Después,
// deja de consultar.
export function PagoTardio({ id, venceEn, url }: { id: string; venceEn: string; url?: string }) {
  const { activo } = useConsultaEstado({
    id,
    url,
    estadoInicial: "vencido",
    cadaMs: CADA_MS,
    primeraMs: 0,
    hasta: new Date(venceEn).getTime() + VENTANA_MS,
  });

  if (!activo) return null;
  return (
    <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs text-texto/60" role="status">
      <span className="relative flex size-2 shrink-0">
        <span className="absolute inline-flex size-full rounded-full bg-ambar opacity-75 motion-safe:animate-ping" />
        <span className="relative inline-flex size-2 rounded-full bg-ambar" />
      </span>
      ¿Acabas de pagar? Quédate aquí: seguimos revisando un par de minutos.
    </p>
  );
}
