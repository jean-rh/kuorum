"use client";

import { useConsultaEstado } from "./use-consulta-estado";

const CADA_MS = 4000;

// Apuntado a un Todo o nada: consulta el estado y, cuando se junta el mínimo
// (pasa a "apartado") o se cancela, recarga para que el servidor pinte el cobro.
// Con precio escalonado, el cambio llega al cierre (o cuando el organizador cierra).
export function EsperandoMinimo({ id, escalonada = false }: { id: string; escalonada?: boolean }) {
  const { activo } = useConsultaEstado({ id, estadoInicial: "comprometido", cadaMs: CADA_MS });
  return activo ? (
    <p className="mt-3 text-center text-xs text-texto/60" aria-live="polite">
      {escalonada
        ? "Esta pantalla se actualiza sola al cierre, cuando llegue tu cobro."
        : "Esta pantalla se actualiza sola cuando se junte el mínimo."}
    </p>
  ) : null;
}
