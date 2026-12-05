"use client";

import { useState } from "react";
import { Boton } from "@/components/ui/boton";

export function CopiarLink({ slug }: { slug: string }) {
  const [estado, setEstado] = useState<"listo" | "copiado" | "error">("listo");

  async function copiar() {
    const url = `${window.location.origin}/o/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setEstado("copiado");
    } catch {
      // Sin permiso de portapapeles (p. ej. http en el celular): se muestra el link.
      window.prompt("Copia el link de tu oferta:", url);
      setEstado("error");
    }
    setTimeout(() => setEstado("listo"), 2000);
  }

  return (
    <Boton variante="secundario" tamano="chico" onClick={copiar} aria-live="polite">
      {estado === "copiado" ? "¡Copiado!" : "Copiar link"}
    </Boton>
  );
}
