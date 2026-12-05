"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Cuenta regresiva del equipo. Solo muestra: al llegar a cero, el servidor
// decide si de verdad venció.
export function TiempoRestante({ venceEn }: { venceEn: string }) {
  const router = useRouter();
  const [restante, setRestante] = useState<number | null>(null);

  useEffect(() => {
    const limite = new Date(venceEn).getTime();
    const tic = () => setRestante(Math.max(0, limite - Date.now()));
    tic();
    const intervalo = setInterval(tic, 250);
    return () => clearInterval(intervalo);
  }, [venceEn]);

  const enCero = restante === 0;
  useEffect(() => {
    if (enCero) router.refresh();
  }, [enCero, router]);

  const urgente = restante !== null && restante <= 60_000;
  let texto = "··:··";
  if (restante !== null) {
    const s = Math.floor(restante / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
    const ss = String(s % 60).padStart(2, "0");
    texto = h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  return (
    <span
      role="timer"
      aria-label={restante === null ? "Calculando tiempo" : `Quedan ${texto} para pagar`}
      className={`font-titulo text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${urgente ? "text-coral" : ""}`}
    >
      {texto}
    </span>
  );
}
