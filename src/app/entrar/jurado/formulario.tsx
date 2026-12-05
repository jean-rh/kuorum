"use client";

import { useActionState } from "react";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada, MensajeError } from "@/components/ui/campo";
import { CampoTrampa } from "@/components/ui/campo-trampa";
import { entrarJurado, type EstadoJurado } from "./acciones";

const inicial: EstadoJurado = { estado: "inicial" };

export function FormularioJurado({ siguiente }: { siguiente?: string }) {
  const [estado, accion, entrando] = useActionState(entrarJurado, inicial);

  return (
    <form action={accion} className="flex flex-col gap-4">
      <CampoTrampa />
      {siguiente ? <input type="hidden" name="siguiente" value={siguiente} /> : null}

      <Campo id="correo" etiqueta="Correo">
        <Entrada id="correo" type="email" name="correo" required autoComplete="username" inputMode="email" />
      </Campo>
      <Campo id="contrasena" etiqueta="Contraseña">
        <Entrada id="contrasena" type="password" name="contrasena" required autoComplete="current-password" />
      </Campo>

      {estado.estado === "error" ? <MensajeError>{estado.mensaje}</MensajeError> : null}

      <Boton type="submit" disabled={entrando} ancho>
        {entrando ? "Entrando…" : "Entrar"}
      </Boton>
    </form>
  );
}
