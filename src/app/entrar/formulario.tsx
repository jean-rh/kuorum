"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { enviarEnlace, verificarCodigo, type EstadoCodigo, type EstadoEnlace } from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

const inicial: EstadoEnlace = { estado: "inicial" };

export function FormularioEntrar({ siguiente }: { siguiente?: string }) {
  // Cambiar de correo vuelve a montar el formulario desde cero.
  const [intento, setIntento] = useState(0);
  return <FormularioCorreo key={intento} siguiente={siguiente} onOtroCorreo={() => setIntento((n) => n + 1)} />;
}

function FormularioCorreo({ siguiente, onOtroCorreo }: { siguiente?: string; onOtroCorreo: () => void }) {
  const [estado, accion, enviando] = useActionState(enviarEnlace, inicial);

  if (estado.estado === "enviado") {
    return <PantallaCodigo correo={estado.correo} siguiente={siguiente} onOtroCorreo={onOtroCorreo} />;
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

const inicialCodigo: EstadoCodigo = { estado: "inicial" };

// Después de mandar el correo: el enlace sigue sirviendo y, como alternativa
// (p. ej. si el correo se abre en otro dispositivo), el código de 6 dígitos.
// Solo es interfaz: el servidor valida el código con Supabase.
function PantallaCodigo({
  correo,
  siguiente,
  onOtroCorreo,
}: {
  correo: string;
  siguiente?: string;
  onOtroCorreo: () => void;
}) {
  const [estado, accion, verificando] = useActionState(verificarCodigo, inicialCodigo);
  const error = estado.estado === "error" ? estado.mensaje : undefined;
  const titulo = useRef<HTMLDivElement>(null);

  // Mueve el foco al aviso para que el cambio se anuncie y no se pierda.
  useEffect(() => {
    titulo.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div ref={titulo} tabIndex={-1} className="outline-none">
        <Aviso tipo="exito" titulo="Revisa tu correo" grande role="status">
          Te mandamos un enlace y un código a <strong className="break-all text-texto">{correo}</strong>. Abre el
          enlace en este mismo celular o computadora, o escribe aquí el código.
        </Aviso>
      </div>

      <form action={accion} className="flex flex-col gap-4">
        <CampoTrampa />
        <input type="hidden" name="correo" value={correo} />
        {siguiente ? <input type="hidden" name="siguiente" value={siguiente} /> : null}

        <Campo id="codigo" etiqueta="Código de 6 dígitos" ayuda="Viene en el mismo correo que el enlace." error={error}>
          <Entrada
            id="codigo"
            name="codigo"
            type="text"
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            placeholder="123456"
            className="text-center font-titulo text-2xl tracking-[0.4em]"
            error={error}
          />
        </Campo>

        <Boton type="submit" disabled={verificando} ancho>
          {verificando ? "Revisando…" : "Entrar con el código"}
        </Boton>
      </form>

      <Boton type="button" variante="texto" onClick={onOtroCorreo} ancho>
        Usar otro correo o pedir un código nuevo
      </Boton>
    </div>
  );
}
