import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

// Contenedor único de pantalla: columna de celular (máx. 28 rem), márgenes de
// 16 px a los lados y el logo arriba.
export function Pagina({
  children,
  className = "",
  encabezado,
}: {
  children: ReactNode;
  className?: string;
  // Reemplaza el logo solo (p. ej. logo + "Cerrar sesión" en el panel).
  encabezado?: ReactNode;
}) {
  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10 ${className}`}>
      {encabezado ?? <Logo className="mx-1 h-5 w-auto self-start" />}
      {children}
    </main>
  );
}

export function Titulo({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <h1 className={`font-titulo text-[1.75rem] leading-tight font-bold tracking-tight text-balance text-texto ${className}`}>
      {children}
    </h1>
  );
}

// Barra de progreso única (disponibilidad, mínimo de Todo o nada, ocupación).
export function Barra({
  porcentaje,
  color = "bg-violeta",
  etiqueta,
  className = "mt-4 h-2.5",
}: {
  porcentaje: number;
  color?: string;
  etiqueta?: string;
  className?: string;
}) {
  const valor = Math.max(0, Math.min(100, Math.round(porcentaje)));
  return (
    <div
      className={`w-full overflow-hidden rounded-full bg-texto/10 ${className}`}
      role={etiqueta ? "progressbar" : undefined}
      aria-hidden={etiqueta ? undefined : true}
      aria-valuenow={etiqueta ? valor : undefined}
      aria-valuemin={etiqueta ? 0 : undefined}
      aria-valuemax={etiqueta ? 100 : undefined}
      aria-label={etiqueta}
    >
      <div className={`h-full rounded-full ${color}`} style={{ width: `${valor}%` }} />
    </div>
  );
}
