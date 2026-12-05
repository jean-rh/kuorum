"use client";

import { useActionState, useEffect, useRef, useState, type ClipboardEvent } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { enviarEnlace, verificarCodigo, type EstadoCodigo, type EstadoEnlace } from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

const inicial: EstadoEnlace = { estado: "inicial" };

const MENSAJE_LIMITE_CORREOS = "Enviamos muchos correos seguidos. Espera unos minutos o usa el código del último correo.";

// Segundos antes de poder pedir otro código. Solo es interfaz: el servidor
// limita los correos con dentroDelLimite("entrar") y Supabase.
const ESPERA_REENVIO = 60;

export function FormularioEntrar({ siguiente }: { siguiente?: string }) {
  // Cambiar de correo vuelve a montar el formulario desde cero.
  const [intento, setIntento] = useState(0);
  return <FormularioCorreo key={intento} siguiente={siguiente} onOtroCorreo={() => setIntento((n) => n + 1)} />;
}

function FormularioCorreo({ siguiente, onOtroCorreo }: { siguiente?: string; onOtroCorreo: () => void }) {
  const [estado, accion, enviando] = useActionState(enviarEnlace, inicial);

  // Ya con el correo en camino, o sin poder mandar otro por el límite de
  // correos: en los dos casos se escribe el código (del último correo).
  const [usarCodigo, setUsarCodigo] = useState(false);

  if (estado.estado === "enviado") {
    return <PantallaCodigo correo={estado.correo} siguiente={siguiente} onOtroCorreo={onOtroCorreo} />;
  }
  if (estado.estado === "limite" && usarCodigo) {
    return <PantallaCodigo correo={estado.correo} siguiente={siguiente} onOtroCorreo={onOtroCorreo} ultimoCorreo />;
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

      {estado.estado === "limite" ? (
        <Aviso tipo="advertencia" role="status">
          {MENSAJE_LIMITE_CORREOS}
        </Aviso>
      ) : null}

      <Boton type="submit" disabled={enviando} ancho>
        {enviando ? "Enviando…" : "Mándame el enlace"}
      </Boton>

      {estado.estado === "limite" ? (
        <Boton type="button" variante="secundario" onClick={() => setUsarCodigo(true)} ancho>
          Escribir el código del último correo
        </Boton>
      ) : null}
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
  ultimoCorreo = false,
}: {
  correo: string;
  siguiente?: string;
  onOtroCorreo: () => void;
  // Sin correo nuevo (límite de correos): sirve el código del último.
  ultimoCorreo?: boolean;
}) {
  const [estado, accion, verificando] = useActionState(verificarCodigo, inicialCodigo);
  const error = estado.estado === "error" ? estado.mensaje : undefined;
  const titulo = useRef<HTMLDivElement>(null);
  const formulario = useRef<HTMLFormElement>(null);
  const [codigo, setCodigo] = useState("");

  // "Reenviar código": deshabilitado ESPERA_REENVIO segundos desde el último envío.
  const [restantes, setRestantes] = useState(ESPERA_REENVIO);
  useEffect(() => {
    if (restantes <= 0) return;
    const t = setTimeout(() => setRestantes((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [restantes]);
  const [reenvio, reenviar, reenviando] = useActionState(async (anterior: EstadoEnlace, datos: FormData) => {
    const r = await enviarEnlace(anterior, datos);
    // Con correo nuevo (o con el límite de correos) se vuelve a esperar.
    if (r.estado === "enviado" || r.estado === "limite") setRestantes(ESPERA_REENVIO);
    return r;
  }, inicial);
  const avisoReenvio =
    reenvio.estado === "enviado"
      ? "Listo, te enviamos un código nuevo. Usa el del correo más reciente."
      : reenvio.estado === "limite"
        ? MENSAJE_LIMITE_CORREOS
        : reenvio.estado === "error"
          ? reenvio.mensaje
          : "";

  // Solo números y máximo 6. Si llegan los 6 de golpe (pegado o el teclado
  // del celular que lo lee del correo), se manda solo.
  function cambiarCodigo(texto: string) {
    const limpio = texto.replace(/\D/g, "").slice(0, 6);
    const deGolpe = limpio.length === 6 && codigo.length < 5;
    setCodigo(limpio);
    if (deGolpe && !verificando) {
      // Después de que React pinte el valor nuevo en el campo.
      requestAnimationFrame(() => formulario.current?.requestSubmit());
    }
  }

  // Al pegar "123 456" o "Tu código: 123456" se quedan solo los dígitos
  // (con maxLength el navegador cortaría el texto antes de limpiarlo).
  function pegar(evento: ClipboardEvent<HTMLInputElement>) {
    const texto = evento.clipboardData.getData("text");
    const digitos = texto.replace(/\D/g, "");
    if (digitos.length >= 6) {
      evento.preventDefault();
      cambiarCodigo(digitos);
    }
  }

  // Mueve el foco al aviso para que el cambio se anuncie y no se pierda.
  useEffect(() => {
    titulo.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <div ref={titulo} tabIndex={-1} className="outline-none">
        {ultimoCorreo ? (
          <Aviso tipo="info" titulo="Usa el código del último correo" grande role="status">
            Busca el último correo de Kuorum que llegó a <strong className="break-all text-texto">{correo}</strong> y
            escribe aquí su código. Si ya venció, espera unos minutos y pide otro.
          </Aviso>
        ) : (
          <Aviso tipo="exito" titulo="Revisa tu correo" grande role="status">
            Te enviamos un código a <strong className="break-all text-texto">{correo}</strong>. Si no lo ves en 1
            minuto, revisa tu carpeta de spam o promociones.
            <span className="mt-2 block text-sm text-texto/70">
              El mismo correo trae un enlace: también puedes abrirlo en este mismo celular o computadora.
            </span>
          </Aviso>
        )}
      </div>

      <form ref={formulario} action={accion} className="flex flex-col gap-4">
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
            value={codigo}
            onChange={(e) => cambiarCodigo(e.target.value)}
            onPaste={pegar}
            placeholder="123456"
            className="text-center font-titulo text-2xl tracking-[0.4em]"
            error={error}
          />
        </Campo>

        <Boton type="submit" disabled={verificando} ancho>
          {verificando ? "Revisando…" : "Entrar con el código"}
        </Boton>
      </form>

      <form action={reenviar} className="flex flex-col gap-2">
        <CampoTrampa />
        <input type="hidden" name="correo" value={correo} />
        {siguiente ? <input type="hidden" name="siguiente" value={siguiente} /> : null}
        <Boton type="submit" variante="secundario" disabled={restantes > 0 || reenviando} ancho>
          {reenviando
            ? "Reenviando…"
            : restantes > 0
              ? `Reenviar código (0:${String(restantes).padStart(2, "0")})`
              : "Reenviar código"}
        </Boton>
        {/* Región que ya existe antes del cambio: anuncia el resultado, no cada segundo. */}
        <p role="status" className={`text-center text-sm ${reenvio.estado === "enviado" ? "text-verde-texto" : "text-texto/70"}`}>
          {avisoReenvio}
        </p>
      </form>

      <Boton type="button" variante="texto" onClick={onOtroCorreo} ancho>
        Usar otro correo
      </Boton>
    </div>
  );
}
