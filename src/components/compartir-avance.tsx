"use client";

import { useState } from "react";
import { claseBoton, type TamanoBoton, type VarianteBoton } from "@/components/ui/boton";
import { enlaceCompartirWhatsapp, mensajeAvance, type DatosAvance } from "@/lib/ofertas/avance";

// "Compartir avance": manda a WhatsApp (o a donde elija la persona) el estado
// real de la oferta con su link. En celular usa el menú de compartir del
// sistema (navigator.share); en computadora, o si no hay, abre wa.me con el
// texto listo. Sin JavaScript, el enlace a wa.me funciona igual.
export function CompartirAvance({
  datos,
  variante = "secundario",
  tamano = "normal",
  ancho = true,
  className = "",
}: {
  datos: DatosAvance;
  variante?: VarianteBoton;
  tamano?: TamanoBoton;
  ancho?: boolean;
  className?: string;
}) {
  const mensaje = mensajeAvance(datos);
  const [aviso, setAviso] = useState("");

  async function compartir(e: React.MouseEvent<HTMLAnchorElement>) {
    const celular = typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches;
    if (!celular) return; // computadora: sigue el enlace a wa.me
    e.preventDefault();
    try {
      await navigator.share({ text: mensaje });
      setAviso("Listo, se abrió el menú para compartir.");
    } catch (error) {
      // Cerró el menú sin compartir: no pasa nada.
      if (error instanceof DOMException && error.name === "AbortError") return;
      window.open(enlaceCompartirWhatsapp(mensaje), "_blank", "noopener");
    }
  }

  return (
    <>
      <a
        href={enlaceCompartirWhatsapp(mensaje)}
        target="_blank"
        rel="noopener"
        onClick={compartir}
        className={claseBoton({ variante, tamano, ancho, className })}
      >
        <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path d="M12 4v11M7.5 8.5 12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Compartir avance
      </a>
      <span role="status" className="sr-only">
        {aviso}
      </span>
    </>
  );
}
