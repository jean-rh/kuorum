"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Tarjeta } from "@/components/ui/tarjeta";
import type { EquipoPublico } from "@/lib/apartados/estado";
import { usePublicarEquipo } from "../../equipo/[id]/en-vivo";
import { useConsultaEstado } from "./use-consulta-estado";

const CADA_MS = 2000;
const RADIO = 88;
const CIRCUNFERENCIA = 2 * Math.PI * RADIO;

// Tarjeta mientras el lugar está apartado: anillo que se vacía con la cuenta
// regresiva y consulta del estado cada 2 s. Solo muestra: quien decide si está
// pagado es el webhook firmado de pey; si venció, lo decide el servidor.
// Cuando el estado cambia, recarga la página para que el servidor la pinte.
export function Esperando({
  id,
  alias,
  inicio,
  venceEn,
  horaVence,
  titulo = `¡Listo, ${alias}! Tu lugar está apartado`,
  etiqueta = "Esperando tu pago",
  pagadosIniciales,
  urlEstado,
  tituloConfirmado = "¡Ya quedaste!",
  textoConfirmado = "Recibimos tu pago. Preparando tu comprobante…",
  queSeLibera = "el lugar",
  className = "",
  compacta = false,
  metodo = null,
}: {
  id: string;
  alias: string;
  inicio: string;
  venceEn: string;
  horaVence: string;
  titulo?: string;
  etiqueta?: string;
  // En equipos: si cambia cuántos ya pagaron, se recarga la página.
  pagadosIniciales?: number;
  // Ruta de la consulta de estado, si no es la del apartado por id.
  urlEstado?: string;
  tituloConfirmado?: string;
  textoConfirmado?: string;
  // "Si no pagas antes de las 18:30, liberamos tu pieza."
  queSeLibera?: string;
  className?: string;
  // Desde 1024 px, anillo chico a un lado del texto (pantalla del equipo, donde
  // el QR va debajo y tiene que verse sin bajar).
  compacta?: boolean;
  // Método del cobro vigente: cambia la instrucción bajo el título. Sin cobro
  // (o ya pagado y esperando al equipo), no se muestra.
  metodo?: "qr" | "push" | null;
}) {
  const router = useRouter();
  const [vence, setVence] = useState(venceEn);
  const [restante, setRestante] = useState<number | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  // Dentro de la pantalla del equipo: alimenta la barra del quórum.
  const publicarEquipo = usePublicarEquipo();

  // Cuenta regresiva.
  useEffect(() => {
    const limite = new Date(vence).getTime();
    const intervalo = setInterval(() => setRestante(Math.max(0, limite - Date.now())), 250);
    return () => clearInterval(intervalo);
  }, [vence]);

  // Consulta del estado cada 2 s.
  useConsultaEstado({
    id,
    url: urlEstado,
    estadoInicial: "apartado",
    cadaMs: CADA_MS,
    alRecibir: (datos) => {
      if (typeof datos.vencimiento === "string") setVence(datos.vencimiento);
      const equipo = (datos as { equipo?: EquipoPublico }).equipo;
      if (equipo && publicarEquipo) publicarEquipo(equipo);
      if (datos.estado === "confirmado") setConfirmado(true);
      else if (pagadosIniciales !== undefined && typeof datos.pagados === "number" && datos.pagados !== pagadosIniciales) {
        router.refresh();
      }
    },
  });

  // Al llegar a cero: el servidor decide si de verdad venció.
  const enCero = restante === 0;
  useEffect(() => {
    if (enCero) router.refresh();
  }, [enCero, router]);

  // Siempre montada en el mismo lugar: al llegar el pago cambia su texto y el
  // lector de pantalla lo anuncia.
  const anuncio = (
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {confirmado ? `${tituloConfirmado} ${textoConfirmado}` : ""}
    </p>
  );

  if (confirmado) {
    return (
      <>
        {anuncio}
        <Tarjeta tono="verde" relleno="grande" className={`mt-4 ${className}`}>
          <h1 className="font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight sm:text-[2rem]">
            {tituloConfirmado}
          </h1>
          <p className="mt-2 text-sm opacity-90">{textoConfirmado}</p>
        </Tarjeta>
      </>
    );
  }

  const total = Math.max(1, new Date(vence).getTime() - new Date(inicio).getTime());
  const fraccion = restante === null ? 1 : Math.min(1, restante / total);
  const urgente = restante !== null && restante <= 60_000;
  const mmss =
    restante === null
      ? "··:··"
      : `${Math.floor(restante / 60_000)}:${String(Math.floor((restante % 60_000) / 1000)).padStart(2, "0")}`;

  return (
    <>
    {anuncio}
    <Tarjeta
      tono="destacada"
      relleno="grande"
      className={`mt-4 ${compacta ? "lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-6" : ""} ${className}`}
    >
      <div className={compacta ? "lg:col-start-1 lg:row-start-1" : ""}>
      <p className="inline-flex items-center gap-2 rounded-full bg-ambar/15 py-1 pr-3 pl-2.5 text-xs font-semibold text-ambar">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full rounded-full bg-ambar opacity-75 motion-safe:animate-ping" />
          <span className="relative inline-flex size-2 rounded-full bg-ambar" />
        </span>
        {etiqueta}
      </p>
      <h1 className="mt-3 font-titulo text-2xl font-bold leading-tight tracking-tight">{titulo}</h1>
      {metodo ? (
        <p className="mt-2 flex items-center gap-2 text-base font-semibold text-hueso">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            {metodo === "push" ? (
              <path
                d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : (
              <path
                d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2m4 0v2m-6 4h2m4-2v2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>
          {metodo === "push" ? "Abre la notificación de tu banco" : "Escanea el QR con la app de tu banco"}
        </p>
      ) : null}
      </div>

      <div
        className={`relative mx-auto mt-5 size-44 sm:size-48 ${compacta ? "lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:size-36" : ""}`}
      >
        <svg viewBox="0 0 200 200" className="size-full -rotate-90" aria-hidden>
          <circle cx="100" cy="100" r={RADIO} fill="none" strokeWidth="12" className="stroke-hueso/10" />
          <circle
            cx="100"
            cy="100"
            r={RADIO}
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={CIRCUNFERENCIA}
            strokeDashoffset={CIRCUNFERENCIA * (1 - fraccion)}
            className={`${urgente ? "stroke-coral" : "stroke-violeta"} transition-[stroke-dashoffset,stroke] duration-300 ease-linear motion-reduce:transition-none`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <p
            className={`font-titulo text-5xl font-bold tracking-tight tabular-nums ${urgente ? "text-coral" : ""} ${compacta ? "lg:text-4xl" : ""}`}
            role="timer"
            aria-label={restante === null ? "Calculando tiempo" : `Quedan ${mmss} minutos para pagar`}
          >
            {mmss}
          </p>
          <p className="mt-1 text-xs text-hueso/60">para pagar</p>
        </div>
      </div>

      <p
        className={`mt-4 text-center text-sm text-hueso/70 ${compacta ? "lg:col-start-1 lg:row-start-2 lg:mt-3 lg:text-left" : ""}`}
      >
        Si no pagas antes de las {horaVence}, liberamos {queSeLibera}.
      </p>
    </Tarjeta>
    </>
  );
}
