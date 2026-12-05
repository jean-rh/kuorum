"use client";

import { useEffect, useState } from "react";
import { Barra } from "@/components/ui/pagina";

// Tarjeta de ejemplo de la portada (solo desde 1024 px): un equipo de 7 que se
// va pagando. Cada integrante pasa de gris (falta unirse) a ámbar (falta pagar)
// y a verde (pagó), como la barra del quórum de la pantalla del equipo. Es
// decorativa: no lee nada del servidor. Con "reducir movimiento" se queda en
// 4 de 7.
const INTEGRANTES = ["AM", "LR", "JP", "SG", "DV", "MC", "RT"] as const;
const TOTAL = INTEGRANTES.length;
const PASO_MS = 900;
// Cada paso se une alguien y cada quien paga dos pasos después de unirse. Con
// el equipo completo hay una pausa de 4 pasos y vuelve a empezar.
const RETRASO = 2;
const PASOS = TOTAL + RETRASO + 4;
// Paso inicial (y fijo con "reducir movimiento"): 6 unidos, 4 pagaron.
const INICIAL = 6;

export function QuorumAnimado() {
  const [paso, setPaso] = useState(INICIAL);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const intervalo = setInterval(() => setPaso((p) => (p + 1) % PASOS), PASO_MS);
    return () => clearInterval(intervalo);
  }, []);

  const unidos = Math.min(TOTAL, paso);
  const pagados = Math.min(TOTAL, Math.max(0, paso - RETRASO));
  const completo = pagados === TOTAL;

  return (
    <div
      className="rounded-tarjeta border border-borde bg-superficie p-6 text-texto shadow-destacada"
      aria-label="Ejemplo: un equipo de 7 pagando su parte"
      role="img"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium tracking-wide text-texto/60 uppercase">Torneo de pádel · Equipo</p>
          <p className="mt-0.5 font-titulo text-xl font-semibold">Los Halcones</p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors duration-500 ${
            completo ? "bg-verde text-tinta" : "bg-ambar/15 text-ambar-texto"
          }`}
        >
          {completo ? "¡Entraron!" : "Juntando pagos"}
        </span>
      </div>

      <ul className="mt-6 flex justify-between gap-2">
        {INTEGRANTES.map((iniciales, i) => {
          const pago = i < pagados;
          const unido = i < unidos;
          return (
            <li
              key={iniciales}
              className={`flex size-11 items-center justify-center rounded-full text-sm font-semibold transition-colors duration-500 motion-reduce:transition-none ${
                pago ? "bg-verde text-tinta" : unido ? "bg-ambar text-tinta" : "bg-texto/10 text-texto/70"
              }`}
            >
              {iniciales}
            </li>
          );
        })}
      </ul>

      <p className="mt-6 flex items-baseline gap-2">
        <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums">
          {pagados} de {TOTAL}
        </span>
        <span className="text-base text-texto/60">pagaron</span>
      </p>
      <Barra
        porcentaje={(pagados / TOTAL) * 100}
        color={completo ? "bg-verde" : "bg-violeta"}
        className="mt-3 h-3 [&>div]:transition-[width] [&>div]:duration-500 motion-reduce:[&>div]:transition-none"
      />
      <p className="mt-4 text-sm text-texto/60">
        Cada integrante paga $250.00 con CoDi desde su celular. Cuando todos pagan, el equipo entra.
      </p>
    </div>
  );
}
