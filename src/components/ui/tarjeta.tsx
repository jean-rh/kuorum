import type { HTMLAttributes, ReactNode } from "react";

// Tarjeta única de Kuorum.
// - normal: superficie con borde (claro u oscuro según el sistema).
// - destacada: Tinta con texto Hueso (encabezado de la oferta, cuenta regresiva).
// - verde / coral / ambar: rellenas de color de estado, con texto Tinta para que
//   se lean bien (blanco sobre verde o coral no da el contraste).
// - violeta: rellena de la marca, con texto blanco.

export type TonoTarjeta = "normal" | "destacada" | "verde" | "coral" | "ambar" | "violeta";

const TONOS: Record<TonoTarjeta, string> = {
  normal: "border border-borde bg-superficie text-texto shadow-tarjeta",
  destacada: "bg-tinta text-hueso shadow-destacada dark:bg-superficie dark:ring-1 dark:ring-borde",
  verde: "bg-verde text-tinta shadow-destacada",
  coral: "bg-coral text-tinta shadow-destacada",
  ambar: "bg-ambar text-tinta shadow-destacada",
  violeta: "bg-violeta text-white shadow-destacada",
};

const RELLENOS = { ninguno: "", normal: "p-5", grande: "p-6" } as const;

export function Tarjeta({
  as: Elemento = "section",
  tono = "normal",
  relleno = "normal",
  className = "",
  children,
  ...props
}: {
  as?: "section" | "article" | "div" | "li";
  tono?: TonoTarjeta;
  relleno?: keyof typeof RELLENOS;
} & HTMLAttributes<HTMLElement>) {
  return (
    <Elemento className={["rounded-tarjeta", TONOS[tono], RELLENOS[relleno], className].filter(Boolean).join(" ")} {...props}>
      {children}
    </Elemento>
  );
}

// Encabezado grande de una tarjeta de estado ("¡Ya quedaste!", "Se acabó el tiempo…").
export function TarjetaEstado({
  tono,
  titulo,
  children,
  icono,
  animar = false,
  idTitulo,
  className = "",
}: {
  tono: Exclude<TonoTarjeta, "normal">;
  // Con id, el título se puede enfocar desde código (p. ej. al llegar el pago).
  idTitulo?: string;
  titulo: ReactNode;
  children?: ReactNode;
  icono?: ReactNode;
  animar?: boolean;
  className?: string;
}) {
  return (
    <Tarjeta tono={tono} relleno="grande" className={`mt-4 ${animar ? "motion-safe:animate-entra" : ""} ${className}`}>
      {icono}
      <div role="status">
        <h1
          id={idTitulo}
          tabIndex={idTitulo ? -1 : undefined}
          className={`${icono ? "mt-4" : ""} font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance focus:outline-none sm:text-[2rem]`}
        >
          {titulo}
        </h1>
        {children ? <div className="mt-2 text-sm leading-relaxed opacity-90">{children}</div> : null}
      </div>
    </Tarjeta>
  );
}
