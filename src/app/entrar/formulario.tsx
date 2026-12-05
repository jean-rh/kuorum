"use client";

import { useActionState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { enviarEnlace, type EstadoEnlace } from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

const inicial: EstadoEnlace = { estado: "inicial" };

export function FormularioEntrar({ siguiente }: { siguiente?: string }) {
  const [estado, accion, enviando] = useActionState(enviarEnlace, inicial);

  if (estado.estado === "enviado") {
    return (
      <Aviso tipo="exito" titulo="Revisa tu correo" grande role="status">
        Te mandamos un enlace a <strong className="break-all text-texto">{estado.correo}</strong>. Ábrelo en este
        mismo celular o computadora para entrar.
      </Aviso>
    );
  }

  return (
    <form action={accion} className="flex flex-col gap-4">
      <CampoTrampa />
      {siguiente ? <input type="hidden" name="siguiente" value={siguiente} /> : null}

      <Campo id="correo" etiqueta="Tu correo" error={estado.estado === "error" ? estado.mensaje : undefined}>
        <Entrada
          id="correo"
          type="email"
          name="correo"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="tucorreo@ejemplo.com"
          error={estado.estado === "error" ? estado.mensaje : undefined}
        />
      </Campo>

      <Boton type="submit" disabled={enviando} ancho>
        {enviando ? "Enviando…" : "Mándame el enlace"}
      </Boton>
    </form>
  );
}
