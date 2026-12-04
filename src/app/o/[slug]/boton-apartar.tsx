"use client";

import { useState } from "react";

type Estado = "abierta" | "cerrada" | "agotada";

const BLOQUEADO: Record<Exclude<Estado, "abierta">, string> = {
  cerrada: "Esta oferta ya cerró",
  agotada: "Agotado",
};

// Por ahora no aparta nada: el cobro con CoDi se conecta después.
export function BotonApartar({ estado }: { estado: Estado }) {
  const [pronto, setPronto] = useState(false);
  const bloqueado = estado !== "abierta";

  return (
    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-tinta/10 bg-hueso/90 backdrop-blur-md">
      <div className="mx-auto w-full max-w-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={bloqueado}
          onClick={() => setPronto(true)}
          className="h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98] disabled:bg-tinta/15 disabled:text-tinta/50 disabled:shadow-none"
        >
          {bloqueado ? BLOQUEADO[estado] : pronto ? "Muy pronto" : "Apartar"}
        </button>
        <p className="mt-2 min-h-4 text-center text-xs text-tinta/60" aria-live="polite">
          {pronto && !bloqueado ? "Muy pronto vas a poder apartar y pagar con CoDi desde aquí." : null}
        </p>
      </div>
    </div>
  );
}
