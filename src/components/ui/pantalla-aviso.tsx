import type { ReactNode } from "react";
import { Tarjeta } from "./tarjeta";

// Pantalla completa de error o "no encontrado": tarjeta centrada con un título
// claro, qué pasó y qué hacer, y la acción para seguir.
export function PantallaAviso({
  codigo,
  titulo,
  texto,
  accion,
  nota,
}: {
  codigo?: string;
  titulo: string;
  texto: ReactNode;
  accion?: ReactNode;
  // Línea chica al final (p. ej. el código de referencia de un error).
  nota?: ReactNode;
}) {
  return (
    <Tarjeta className="mt-16 text-center" relleno="grande">
      {codigo ? <p className="font-titulo text-5xl font-bold text-violeta-texto">{codigo}</p> : null}
      <h1 className="mt-3 font-titulo text-2xl font-bold text-balance text-texto">{titulo}</h1>
      <div className="mt-2 text-sm leading-relaxed text-texto/70">{texto}</div>
      {accion ? <div className="mt-6 flex flex-col gap-2">{accion}</div> : null}
      {nota ? <p className="mt-4 text-xs text-texto/60">{nota}</p> : null}
    </Tarjeta>
  );
}
