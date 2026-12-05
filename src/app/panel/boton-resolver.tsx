"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui/boton";
import { MensajeError } from "@/components/ui/campo";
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
      <Boton
        variante="secundario"
        tamano="chico"
        ancho
        className="mt-3"
        onClick={() => {
          setError(null);
          setConfirmando(true);
        }}
      >
        Marcar como resuelto
      </Boton>
    );
  }

  return (
    <div className="mt-3 rounded-campo border border-borde bg-hundido p-3" role="group" aria-label="Confirmar">
      <p className="text-sm text-texto">¿Ya lo atendiste? Deja de aparecer aquí, pero el pago no se borra.</p>
      {error ? (
        <div className="mt-2">
          <MensajeError>{error}</MensajeError>
        </div>
      ) : null}
      <div className="mt-3 flex gap-2">
        <Boton variante="secundario" tamano="chico" className="flex-1" onClick={() => setConfirmando(false)} disabled={pendiente}>
          Cancelar
        </Boton>
        <Boton tamano="chico" className="flex-1" onClick={resolver} disabled={pendiente}>
          {pendiente ? "Marcando…" : "Sí, ya quedó"}
        </Boton>
      </div>
    </div>
  );
}
