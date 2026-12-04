"use client";

import { useState } from "react";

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
    <button
      type="button"
      onClick={copiar}
      className="h-10 shrink-0 rounded-xl bg-violeta/10 px-3 text-sm font-medium text-violeta transition active:scale-[0.98]"
      aria-live="polite"
    >
      {estado === "copiado" ? "¡Copiado!" : "Copiar link"}
    </button>
  );
}
