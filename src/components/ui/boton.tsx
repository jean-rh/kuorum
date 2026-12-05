import Link from "next/link";
import type { ComponentProps } from "react";

// Botón único de Kuorum. Sirve en componentes de servidor y de cliente.
// - principal: la acción de la pantalla (violeta).
// - secundario: acciones de apoyo (borde, fondo de superficie).
// - peligro: acciones que no se pueden deshacer (coral).
// - texto: "Cancelar" y enlaces discretos, sin fondo.
// Todos miden al menos 44 px de alto (h-11), también "chico" y "texto".

export type VarianteBoton = "principal" | "secundario" | "peligro" | "texto";
export type TamanoBoton = "chico" | "normal" | "grande";

type Opciones = { variante?: VarianteBoton; tamano?: TamanoBoton; ancho?: boolean; className?: string };

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-boton font-titulo text-center transition " +
  "active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violeta " +
  "disabled:cursor-not-allowed disabled:active:scale-100";

const VARIANTES: Record<VarianteBoton, string> = {
  principal: "bg-violeta font-semibold text-white shadow-boton hover:bg-violeta/90 disabled:opacity-60",
  secundario:
    "border border-borde bg-superficie font-semibold text-texto hover:bg-hundido disabled:text-texto/50 disabled:hover:bg-superficie",
  peligro: "bg-coral font-semibold text-tinta hover:bg-coral/90 disabled:opacity-60",
  texto: "font-sans font-medium text-texto/70 hover:text-texto disabled:opacity-50",
};

const TAMANOS: Record<TamanoBoton, string> = {
  chico: "h-11 px-3.5 text-sm",
  normal: "h-12 px-5 text-base",
  grande: "h-14 px-6 text-lg font-bold",
};

export function claseBoton({ variante = "principal", tamano = "normal", ancho = false, className = "" }: Opciones = {}) {
  const tam = variante === "texto" && tamano !== "grande" ? "h-11 px-3 text-sm" : TAMANOS[tamano];
  return [BASE, VARIANTES[variante], tam, ancho ? "w-full" : "", className].filter(Boolean).join(" ");
}

export function Boton({
  variante,
  tamano,
  ancho,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & Opciones) {
  return <button type={type} className={claseBoton({ variante, tamano, ancho, className })} {...props} />;
}

export function BotonLink({ variante, tamano, ancho, className, ...props }: ComponentProps<typeof Link> & Opciones) {
  return <Link className={claseBoton({ variante, tamano, ancho, className })} {...props} />;
}
