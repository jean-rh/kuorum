import type { ReactNode } from "react";

// Aviso único: mensaje con borde y fondo suave del color de su tipo.
// - exito (verde), advertencia (ámbar), error (coral), info (violeta), neutro.
// Los errores se anuncian solos (role="alert").

export type TipoAviso = "exito" | "advertencia" | "error" | "info" | "neutro";

const TIPOS: Record<TipoAviso, { caja: string; marca: string }> = {
  exito: { caja: "border-verde/40 bg-verde/10", marca: "text-verde-texto" },
  advertencia: { caja: "border-ambar/40 bg-ambar/10", marca: "text-ambar-texto" },
  error: { caja: "border-coral/40 bg-coral/10", marca: "text-coral-texto" },
  info: { caja: "border-violeta/25 bg-violeta/10", marca: "text-violeta-texto" },
  neutro: { caja: "border-borde bg-superficie", marca: "text-texto/60" },
};

export function Aviso({
  tipo,
  titulo,
  antetitulo,
  children,
  className = "",
  grande = false,
  role,
}: {
  tipo: TipoAviso;
  titulo?: ReactNode;
  // Rótulo chico en mayúsculas arriba del título (p. ej. "Todo o nada").
  antetitulo?: ReactNode;
  children?: ReactNode;
  className?: string;
  // Tarjeta grande (mismo radio que Tarjeta) en lugar de un mensaje compacto.
  grande?: boolean;
  role?: "alert" | "status";
}) {
  const t = TIPOS[tipo];
  return (
    <div
      role={role ?? (tipo === "error" ? "alert" : undefined)}
      className={`border text-texto ${t.caja} ${grande ? "rounded-tarjeta p-5" : "rounded-campo p-3.5"} ${className}`}
    >
      {antetitulo ? (
        <p className={`text-xs font-semibold tracking-wide uppercase ${t.marca}`}>{antetitulo}</p>
      ) : null}
      {titulo ? (
        <p
          className={`font-titulo font-semibold leading-snug ${grande ? "text-lg" : "text-base"} ${antetitulo ? "mt-1.5" : ""}`}
        >
          {titulo}
        </p>
      ) : null}
      {children ? (
        <div className={`text-sm leading-relaxed ${titulo ? "mt-1 text-texto/75" : "text-texto"}`}>{children}</div>
      ) : null}
    </div>
  );
}
