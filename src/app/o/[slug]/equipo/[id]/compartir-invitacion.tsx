"use client";

import { useState } from "react";

// Link de invitación del equipo: en celular abre el menú de compartir; si no
// hay, lo copia. Sin permiso de portapapeles, lo muestra para copiarlo a mano.
export function CompartirInvitacion({ ruta, equipo }: { ruta: string; equipo: string }) {
  const [estado, setEstado] = useState<"listo" | "copiado">("listo");

  async function compartir() {
    const url = `${window.location.origin}${ruta}`;
    const texto = `Únete a ${equipo} en Kuorum y paga tu parte con CoDi`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: equipo, text: texto, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // canceló
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setEstado("copiado");
      setTimeout(() => setEstado("listo"), 2000);
    } catch {
      window.prompt("Copia el link de invitación:", url);
    }
  }

  return (
    <div className="mt-3 rounded-2xl bg-violeta/5 p-4">
      <p className="text-sm font-medium text-tinta">Invita a tu equipo</p>
      <p className="mt-0.5 text-xs leading-relaxed text-tinta/60">
        Cada quien entra con este link, pone su propio celular y paga su parte.
      </p>
      <button
        type="button"
        onClick={compartir}
        className="mt-3 h-12 w-full rounded-xl bg-violeta font-titulo text-base font-semibold text-white transition active:scale-[0.98]"
        aria-live="polite"
      >
        {estado === "copiado" ? "¡Link copiado!" : "Compartir link de invitación"}
      </button>
    </div>
  );
}
