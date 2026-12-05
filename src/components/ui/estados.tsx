import type { ReactNode } from "react";

// Estados de una pantalla: cargando (esqueletos) y vacío (mensaje con acción).

// Bloque gris que late mientras carga. Con "reducir movimiento" no late.
export function Esqueleto({ className = "" }: { className?: string }) {
  return <div className={`rounded-tarjeta bg-texto/10 motion-safe:animate-pulse ${className}`} aria-hidden />;
}

// Agrupa esqueletos y avisa a los lectores de pantalla que se está cargando.
export function Cargando({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" className={`flex flex-col gap-3 ${className}`}>
      <span className="sr-only">Cargando…</span>
      {children}
    </div>
  );
}

export function EstadoVacio({
  titulo,
  texto,
  accion,
  className = "",
}: {
  titulo: string;
  texto?: ReactNode;
  accion?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center rounded-tarjeta border-2 border-dashed border-borde px-5 py-8 text-center ${className}`}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-violeta/10" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-6 text-violeta-texto" fill="none" stroke="currentColor" strokeWidth="2.2">
          <circle cx="12" cy="12" r="8" strokeDasharray="38 13" strokeLinecap="round" transform="rotate(-90 12 12)" />
        </svg>
      </span>
      <p className="mt-3 font-titulo text-lg font-semibold text-texto">{titulo}</p>
      {texto ? <p className="mt-1 max-w-xs text-sm leading-relaxed text-texto/70">{texto}</p> : null}
      {accion ? <div className="mt-5 w-full max-w-xs">{accion}</div> : null}
    </div>
  );
}
