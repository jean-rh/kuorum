"use client";

import { useConsultaEstado } from "./use-consulta-estado";

const CADA_MS = 4000;

// Apuntado a un Todo o nada: consulta el estado y, cuando se junta el mínimo
// (pasa a "apartado") o se cancela, recarga para que el servidor pinte el cobro.
export function EsperandoMinimo({ id }: { id: string }) {
  const { activo } = useConsultaEstado({ id, estadoInicial: "comprometido", cadaMs: CADA_MS });
  return activo ? (
    <p className="mt-3 text-center text-xs text-tinta/50" aria-live="polite">
      Esta pantalla se actualiza sola cuando se junte el mínimo.
    </p>
  ) : null;
}
