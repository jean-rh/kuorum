import type { ReactNode } from "react";
import { LogoEnlace } from "@/components/logo";

// Contenedor único de pantalla: columna de celular (máx. 28 rem), márgenes de
// 16 px a los lados y el logo arriba (enlace al inicio). En celular todas se ven igual; `ancho`
// solo abre la columna en pantallas medianas y grandes:
// - angosto: siempre columna de celular (formularios, avisos, comprobantes).
// - medio: hasta 64 rem desde 1024 px (oferta pública, pantalla de pago).
// - amplio: 48 rem desde 768 px y 75 rem (unos 1200 px) desde 1024 px (portada, panel).
// - lectura: 42.5 rem (unos 680 px) desde 768 px, para texto corrido (términos, privacidad).
const ANCHOS = {
  angosto: "",
  lectura: "md:max-w-[42.5rem] md:px-6 lg:pt-8",
  medio: "lg:max-w-5xl lg:px-8 lg:pt-8",
  amplio: "md:max-w-3xl md:px-6 lg:max-w-[75rem] lg:px-8 lg:pt-8",
} as const;

export function Pagina({
  children,
  className = "",
  encabezado,
  ancho = "angosto",
  inicio = "/",
}: {
  children: ReactNode;
  className?: string;
  // Reemplaza el logo solo (p. ej. logo + "Cerrar sesión" en el panel).
  encabezado?: ReactNode;
  ancho?: keyof typeof ANCHOS;
  // A dónde lleva el logo: "/" (inicio) o "/panel" (Mis ofertas) dentro del panel.
  inicio?: "/" | "/panel";
}) {
  return (
    <main className={`mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10 ${ANCHOS[ancho]} ${className}`}>
      {encabezado ?? <LogoEnlace href={inicio} />}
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
