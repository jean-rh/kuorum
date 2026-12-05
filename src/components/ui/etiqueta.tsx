import type { ReactNode } from "react";

// Etiqueta de estado única (pastilla). Colores por significado:
// ámbar = pendiente (apartado, esperando pago), verde = pagado / confirmado,
// coral = vencido o error, violeta = comprometido (Todo o nada), gris = en
// revisión o inactivo, tinta = lleno.

export type TonoEtiqueta = "ambar" | "verde" | "coral" | "violeta" | "gris" | "tinta";

const TONOS: Record<TonoEtiqueta, string> = {
  ambar: "bg-ambar/15 text-ambar-texto",
  verde: "bg-verde/15 text-verde-texto",
  coral: "bg-coral/15 text-coral-texto",
  violeta: "bg-violeta/15 text-violeta-texto",
  gris: "bg-texto/10 text-texto/70",
  tinta: "bg-texto text-fondo",
};

export function Etiqueta({
  tono,
  children,
  className = "",
}: {
  tono: TonoEtiqueta;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${TONOS[tono]} ${className}`}
    >
      {children}
    </span>
  );
}
