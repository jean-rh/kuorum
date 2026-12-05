"use client";

import { useState, useTransition } from "react";
import { marcarResuelto } from "./acciones";

// "Marcar como resuelto" con confirmación en dos pasos (sirve igual en el
// celular que en la computadora, sin ventanas del navegador).
export function BotonResolver({ numRef, onResuelto }: { numRef: string; onResuelto?: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();

  function resolver() {
    iniciar(async () => {
      const r = await marcarResuelto(numRef);
      if (r.ok) {
        setConfirmando(false);
        onResuelto?.();
      } else {
        setError(r.error);
      }
    });
  }

  if (!confirmando) {
    return (
      <button
        type="button"
        onClick={() => {
          setError(null);
          setConfirmando(true);
        }}
        className="mt-3 h-10 w-full rounded-xl border border-tinta/15 bg-white text-sm font-medium text-tinta transition active:scale-[0.98]"
      >
        Marcar como resuelto
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-tinta/10 bg-white p-3" role="group" aria-label="Confirmar">
      <p className="text-sm text-tinta">
        ¿Ya lo atendiste? Dejará de aparecer aquí. El registro del pago no se borra.
      </p>
      {error ? (
        <p className="mt-2 text-sm text-coral" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setConfirmando(false)}
          disabled={pendiente}
          className="h-10 flex-1 rounded-xl border border-tinta/15 text-sm font-medium text-tinta transition active:scale-[0.98] disabled:opacity-50"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={resolver}
          disabled={pendiente}
          className="h-10 flex-1 rounded-xl bg-violeta text-sm font-semibold text-white transition active:scale-[0.98] disabled:opacity-50"
        >
          {pendiente ? "Marcando…" : "Sí, está resuelto"}
        </button>
      </div>
    </div>
  );
}
