"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Cuenta regresiva hasta que vence el apartado. Solo muestra: quien decide si
// venció es el servidor (y la base, con now()). Al llegar a cero recarga.
export function Cuenta({ venceEn, horaVence }: { venceEn: string; horaVence: string }) {
  const router = useRouter();
  const [restante, setRestante] = useState<number | null>(null);

  useEffect(() => {
    const limite = new Date(venceEn).getTime();
    const intervalo = setInterval(() => {
      const ms = limite - Date.now();
      setRestante(Math.max(0, ms));
      if (ms <= 0) {
        clearInterval(intervalo);
        router.refresh();
      }
    }, 1000);
    return () => clearInterval(intervalo);
  }, [venceEn, router]);

  const mmss =
    restante === null
      ? null
      : `${Math.floor(restante / 60_000)}:${String(Math.floor((restante % 60_000) / 1000)).padStart(2, "0")}`;

  return (
    <div className="mt-5 border-t border-hueso/10 pt-5">
      <p className="text-sm text-hueso/60">Tienes para pagar</p>
      <p className="mt-1 font-titulo text-5xl font-bold tabular-nums tracking-tight" aria-live="off">
        {mmss ?? "··:··"}
      </p>
      <p className="mt-2 text-sm text-hueso/70">Vence a las {horaVence}. Después se libera el lugar.</p>
    </div>
  );
}
