"use client";

import { useActionState } from "react";
import { enviarEnlace, type EstadoEnlace } from "./acciones";

const inicial: EstadoEnlace = { estado: "inicial" };

export function FormularioEntrar({ siguiente }: { siguiente?: string }) {
  const [estado, accion, enviando] = useActionState(enviarEnlace, inicial);

  if (estado.estado === "enviado") {
    return (
      <div className="rounded-2xl border border-verde/30 bg-verde/10 p-5" role="status">
        <p className="font-titulo text-lg font-semibold text-tinta">Revisa tu correo</p>
        <p className="mt-2 text-sm text-tinta/80">
          Te mandamos un enlace a <strong className="break-all">{estado.correo}</strong>. Ábrelo
          desde este mismo dispositivo para entrar.
        </p>
      </div>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-4">
      {siguiente ? <input type="hidden" name="siguiente" value={siguiente} /> : null}

      <label className="flex flex-col gap-2">
        <span className="text-sm font-medium text-tinta">Tu correo</span>
        <input
          type="email"
          name="correo"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="tucorreo@ejemplo.com"
          className="h-12 rounded-xl border border-tinta/15 bg-white px-4 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30"
        />
      </label>

      {estado.estado === "error" ? (
        <p className="text-sm text-coral" role="alert">
          {estado.mensaje}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={enviando}
        className="h-12 rounded-xl bg-violeta font-titulo text-base font-semibold text-white transition active:scale-[0.98] disabled:opacity-60"
      >
        {enviando ? "Enviando…" : "Mándame el enlace"}
      </button>
    </form>
  );
}
