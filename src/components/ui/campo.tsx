import type { ComponentProps, ReactNode } from "react";

// Campo de formulario único: etiqueta, control, y abajo el error (si hay) o la
// ayuda. El servidor siempre vuelve a validar con zod; esto solo muestra.

export function Campo({
  id,
  etiqueta,
  ayuda,
  error,
  children,
  className = "",
}: {
  id: string;
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-texto">
        {etiqueta}
      </label>
      {children}
      {error ? (
        <MensajeError id={`${id}-nota`}>{error}</MensajeError>
      ) : ayuda ? (
        <p id={`${id}-nota`} className="text-xs leading-relaxed text-texto/60">
          {ayuda}
        </p>
      ) : null}
    </div>
  );
}

export function MensajeError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="text-sm text-coral-texto" role="alert">
      {children}
    </p>
  );
}

export function claseEntrada(error?: string, className = "") {
  return (
    "h-12 w-full min-w-0 rounded-campo border bg-superficie px-4 text-base text-texto outline-none transition-colors " +
    "placeholder:text-texto/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30 " +
    (error ? "border-coral " : "border-borde ") +
    className
  );
}

// <input> con el estilo de Kuorum. Con `error`, marca el borde y aria-invalid.
export function Entrada({ error, className, id, ...props }: ComponentProps<"input"> & { error?: string }) {
  return (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={id ? `${id}-nota` : undefined}
      className={claseEntrada(error, className)}
      {...props}
    />
  );
}

export function AreaTexto({ error, className = "", id, ...props }: ComponentProps<"textarea"> & { error?: string }) {
  return (
    <textarea
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={id ? `${id}-nota` : undefined}
      className={claseEntrada(error, `h-auto py-3 ${className}`)}
      {...props}
    />
  );
}
