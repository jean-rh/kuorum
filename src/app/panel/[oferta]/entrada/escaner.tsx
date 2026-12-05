"use client";

import { type FormEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { folio } from "@/lib/panel/tipos";
import { registrarEntrada } from "./acciones";
import { type ResultadoEntrada, codigoDelQr } from "./tipos";

// Lector del QR del comprobante. Usa BarcodeDetector cuando el navegador lo
// tiene (Chrome en Android) y jsQR como respaldo (Safari, Firefox), cargado
// solo si hace falta. El navegador solo lee el código: si puede pasar lo decide
// registrar_entrada en la base.

type Detector = { detect(fuente: CanvasImageSource): Promise<{ rawValue: string }[]> };
type ClaseDetector = {
  new (opciones: { formats: string[] }): Detector;
  getSupportedFormats?: () => Promise<string[]>;
};
type LectorJsQr = typeof import("jsqr").default;

type EstadoCamara = "iniciando" | "lista" | "sin_camara";

const CADA_MS = 200;
// Tras cerrar un resultado, el mismo QR se ignora este tiempo (sigue frente a la cámara).
const IGNORAR_MISMO_MS = 3000;
const ZONA = "America/Mexico_City";
const RECARGA = "kuorum:entrada-recarga";

// Solo Chromium expone la política; Safari y Firefox no la aplican a la cámara.
function camaraBloqueada(): boolean {
  const d = document as Document & {
    permissionsPolicy?: { allowsFeature(f: string): boolean };
    featurePolicy?: { allowsFeature(f: string): boolean };
  };
  try {
    return (d.permissionsPolicy ?? d.featurePolicy)?.allowsFeature("camera") === false;
  } catch {
    return false;
  }
}

export function Escaner({ ofertaId, unidad }: { ofertaId: string; unidad: { singular: string; plural: string } }) {
  const video = useRef<HTMLVideoElement>(null);
  const lienzo = useRef<HTMLCanvasElement | null>(null);
  const flujo = useRef<MediaStream | null>(null);
  const detector = useRef<Detector | null>(null);
  const jsqr = useRef<LectorJsQr | null>(null);
  const ocupado = useRef(false);
  const ignorar = useRef<{ texto: string; hasta: number } | null>(null);
  const botonSiguiente = useRef<HTMLButtonElement>(null);
  const campoFolio = useRef<HTMLInputElement>(null);

  const [camara, setCamara] = useState<EstadoCamara>("iniciando");
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<ResultadoEntrada | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [folioEscrito, setFolioEscrito] = useState("");
  const [errorFolio, setErrorFolio] = useState<string | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const ultimoTexto = useRef<string | null>(null);
  const [porFolio, setPorFolio] = useState(false);

  const enviar = useCallback(
    async (lectura: { por: "codigo"; codigo: string } | { por: "folio"; folio: string }) => {
      ocupado.current = true;
      setEnviando(true);
      let r: ResultadoEntrada;
      try {
        r = await registrarEntrada({ ofertaId, lectura });
      } catch {
        r = { tipo: "error" };
      }
      setEnviando(false);
      if (r.tipo === "folio_invalido") {
        setErrorFolio("Escribe el folio como viene en el comprobante, por ejemplo K-0001234.");
        ocupado.current = false;
        return;
      }
      setPorFolio(lectura.por === "folio");
      setResultado(r);
      setAnuncio(textos(r, unidad, lectura.por === "folio").titulo);
      try {
        navigator.vibrate?.(r.tipo === "entro" ? 120 : [80, 60, 80]);
      } catch {
        // Sin vibración: no pasa nada.
      }
    },
    [ofertaId, unidad],
  );

  // Cámara trasera. Se vuelve a pedir con "Intentar de nuevo" (intento).
  useEffect(() => {
    let cancelado = false;
    async function abrir() {
      // Si se llegó desde una página con la cámara bloqueada por
      // Permissions-Policy (navegación del lado del cliente), el documento sigue
      // con esa política: se recarga una vez para recibir la de esta ruta.
      if (camaraBloqueada()) {
        try {
          if (!sessionStorage.getItem(RECARGA)) {
            sessionStorage.setItem(RECARGA, "1");
            window.location.reload();
            return;
          }
        } catch {
          // Sin sessionStorage: se sigue y se muestra "No pudimos abrir la cámara".
        }
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamara("sin_camara");
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (cancelado) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        flujo.current = s;
        if (video.current) {
          video.current.srcObject = s;
          await video.current.play().catch(() => undefined);
        }
        setCamara("lista");
        try {
          sessionStorage.removeItem(RECARGA);
        } catch {
          // Nada que limpiar.
        }
      } catch {
        if (!cancelado) setCamara("sin_camara");
      }
    }
    void abrir();
    return () => {
      cancelado = true;
      flujo.current?.getTracks().forEach((t) => t.stop());
      flujo.current = null;
    };
  }, [intento]);

  // Lector: BarcodeDetector si soporta QR; si no, jsQR.
  useEffect(() => {
    if (camara !== "lista") return;
    let activo = true;
    let espera: ReturnType<typeof setTimeout> | undefined;

    async function preparar() {
      const Clase = (globalThis as { BarcodeDetector?: ClaseDetector }).BarcodeDetector;
      if (Clase && !detector.current) {
        try {
          const formatos = (await Clase.getSupportedFormats?.()) ?? ["qr_code"];
          if (formatos.includes("qr_code")) detector.current = new Clase({ formats: ["qr_code"] });
        } catch {
          detector.current = null;
        }
      }
      if (!detector.current && !jsqr.current) jsqr.current = (await import("jsqr")).default;
    }

    async function leer(): Promise<string | null> {
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth) return null;
      if (detector.current) {
        const codigos = await detector.current.detect(v);
        return codigos[0]?.rawValue ?? null;
      }
      if (!jsqr.current) return null;
      // Reducido a 640 px de ancho: suficiente para un QR en pantalla y rápido.
      const escala = Math.min(1, 640 / v.videoWidth);
      const ancho = Math.round(v.videoWidth * escala);
      const alto = Math.round(v.videoHeight * escala);
      lienzo.current ??= document.createElement("canvas");
      const c = lienzo.current;
      c.width = ancho;
      c.height = alto;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(v, 0, 0, ancho, alto);
      const imagen = ctx.getImageData(0, 0, ancho, alto);
      return jsqr.current(imagen.data, ancho, alto, { inversionAttempts: "attemptBoth" })?.data ?? null;
    }

    async function ciclo() {
      if (!activo) return;
      if (!ocupado.current && document.visibilityState === "visible") {
        try {
          const texto = await leer();
          const ign = ignorar.current;
          if (texto && activo && !ocupado.current && !(ign && ign.texto === texto && Date.now() < ign.hasta)) {
            ultimoTexto.current = texto;
            const codigo = codigoDelQr(texto);
            if (codigo) {
              await enviar({ por: "codigo", codigo });
            } else {
              ocupado.current = true;
              setPorFolio(false);
              const r: ResultadoEntrada = { tipo: "no_es_kuorum" };
              setResultado(r);
              setAnuncio(textos(r, unidad, false).titulo);
            }
          }
        } catch {
          // Un cuadro que no se pudo leer: se intenta con el siguiente.
        }
      }
      if (activo) espera = setTimeout(ciclo, CADA_MS);
    }

    void preparar().then(ciclo, ciclo);
    return () => {
      activo = false;
      clearTimeout(espera);
    };
  }, [camara, enviar, unidad]);

  // Al abrir el resultado, el foco va a "Escanear otro".
  useEffect(() => {
    if (resultado) botonSiguiente.current?.focus();
  }, [resultado]);

  const cerrar = useCallback(() => {
    if (ultimoTexto.current && !porFolio) {
      ignorar.current = { texto: ultimoTexto.current, hasta: Date.now() + IGNORAR_MISMO_MS };
    }
    const volverAlFolio = porFolio;
    setResultado(null);
    setAnuncio("");
    ocupado.current = false;
    if (volverAlFolio) {
      setFolioEscrito("");
      campoFolio.current?.focus();
    }
  }, [porFolio]);

  useEffect(() => {
    if (!resultado) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [resultado, cerrar]);

  function buscarFolio(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    const limpio = folioEscrito.trim().replace(/^k\s*-?\s*/i, "");
    if (!/^[0-9]{1,7}$/.test(limpio)) {
      setErrorFolio("Escribe el folio como viene en el comprobante, por ejemplo K-0001234.");
      return;
    }
    setErrorFolio(null);
    ultimoTexto.current = null;
    void enviar({ por: "folio", folio: limpio });
  }

  return (
    <>
      {/* Región de estado que existe desde el inicio: anuncia cada resultado. */}
      <p className="sr-only" role="status" aria-live="assertive">
        {anuncio}
      </p>

      <div className="relative mt-5 aspect-square overflow-hidden rounded-tarjeta bg-tinta shadow-tarjeta">
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          aria-label="Vista de la cámara"
          className={`size-full object-cover ${camara === "lista" ? "" : "invisible"}`}
        />
        {camara === "lista" ? (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="size-3/5 rounded-[1.75rem] border-4 border-white/85 shadow-[0_0_0_100vmax_rgba(14,14,26,0.35)]" />
          </div>
        ) : null}
        {camara === "iniciando" ? (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-white/80">
            Abriendo la cámara…
          </p>
        ) : null}
        {camara === "sin_camara" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center text-white">
            <p className="font-titulo text-lg font-semibold">No pudimos abrir la cámara</p>
            <p className="text-sm text-white/80">
              Revisa que el navegador tenga permiso para usarla, o busca el apartado por folio aquí abajo.
            </p>
            <Boton
              variante="secundario"
              tamano="chico"
              onClick={() => {
                setCamara("iniciando");
                setIntento((n) => n + 1);
              }}
            >
              Intentar de nuevo
            </Boton>
          </div>
        ) : null}
        {enviando ? (
          <p className="absolute inset-x-0 bottom-0 bg-tinta/80 px-4 py-3 text-center text-sm font-medium text-white">
            Revisando…
          </p>
        ) : null}
      </div>
      <p className="mt-3 px-1 text-sm text-texto/70">
        Apunta al QR del comprobante. Cada comprobante entra una sola vez.
      </p>

      <Tarjeta as="section" className="mt-6" aria-labelledby="titulo-folio">
        <h2 id="titulo-folio" className="font-titulo text-lg font-bold text-texto">
          ¿No lee el QR?
        </h2>
        <form onSubmit={buscarFolio} className="mt-3 flex flex-col gap-3" noValidate>
          <Campo
            id="folio-entrada"
            etiqueta="Folio del comprobante"
            ayuda="Viene en el comprobante y en los movimientos del banco: K-0001234."
            error={errorFolio ?? undefined}
          >
            <Entrada
              ref={campoFolio}
              id="folio-entrada"
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="K-0001234"
              maxLength={20}
              value={folioEscrito}
              onChange={(e) => {
                setFolioEscrito(e.target.value);
                if (errorFolio) setErrorFolio(null);
              }}
              error={errorFolio ?? undefined}
            />
          </Campo>
          <Boton type="submit" ancho disabled={enviando || folioEscrito.trim().length === 0}>
            {enviando ? "Revisando…" : "Registrar entrada"}
          </Boton>
        </form>
      </Tarjeta>

      {resultado ? (
        <PantallaResultado
          resultado={resultado}
          unidad={unidad}
          porFolio={porFolio}
          onCerrar={cerrar}
          botonRef={botonSiguiente}
        />
      ) : null}
    </>
  );
}

type Textos = { titulo: string; detalle: string | null; nota: string | null; tono: "verde" | "ambar" | "coral" };

function horaLocal(iso: string): string {
  const d = new Date(iso);
  const hora = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: ZONA }).format(d);
  const dia = (x: Date) => new Intl.DateTimeFormat("es-MX", { dateStyle: "short", timeZone: ZONA }).format(x);
  if (dia(d) === dia(new Date())) return `a las ${hora}`;
  const fecha = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: ZONA }).format(d);
  return `el ${fecha} a las ${hora}`;
}

function quienes(r: { equipo: string | null; personas: number }, unidad: { singular: string; plural: string }) {
  const personas = `${r.personas.toLocaleString("es-MX")} ${r.personas === 1 ? "persona" : "personas"}`;
  if (r.equipo) return `Equipo ${r.equipo} · ${personas}`;
  return `${r.personas.toLocaleString("es-MX")} ${r.personas === 1 ? unidad.singular : unidad.plural}`;
}

function textos(r: ResultadoEntrada, unidad: { singular: string; plural: string }, porFolio: boolean): Textos {
  switch (r.tipo) {
    case "entro":
      return { titulo: "Puede pasar", detalle: quienes(r, unidad), nota: null, tono: "verde" };
    case "ya_entro":
      return {
        titulo: `Ya entró ${horaLocal(r.hora)}`,
        detalle: quienes(r, unidad),
        nota: "Este comprobante ya se usó. Revisa con la persona antes de dejarla pasar.",
        tono: "ambar",
      };
    case "otra_oferta":
      return {
        titulo: "Es de otra oferta",
        detalle: null,
        nota: "Este comprobante es válido para otra oferta, no para esta.",
        tono: "coral",
      };
    case "no_pagado":
      return {
        titulo: "No está pagado",
        detalle: null,
        nota: "Este apartado no está pagado o ya no está confirmado.",
        tono: "coral",
      };
    case "devuelto":
      return {
        titulo: "Pago devuelto",
        detalle: null,
        nota: "El pago de este apartado se devolvió o está por devolverse.",
        tono: "coral",
      };
    case "no_existe":
      return {
        titulo: porFolio ? "No encontramos ese folio" : "Este comprobante no existe",
        detalle: null,
        nota: porFolio ? "Revisa el número y vuelve a intentarlo." : "No corresponde a ningún pago de Kuorum.",
        tono: "coral",
      };
    case "no_es_kuorum":
      return {
        titulo: "No es un comprobante de Kuorum",
        detalle: null,
        nota: "Pide el QR que aparece en “¡Ya quedaste!”.",
        tono: "coral",
      };
    case "sin_sesion":
      return {
        titulo: "Tu sesión terminó",
        detalle: null,
        nota: "Vuelve a entrar al panel para seguir registrando entradas.",
        tono: "coral",
      };
    case "folio_invalido":
    case "error":
      return {
        titulo: "No pudimos revisarlo",
        detalle: null,
        nota: "Revisa tu conexión e inténtalo de nuevo.",
        tono: "coral",
      };
  }
}

const FONDOS = { verde: "bg-verde", ambar: "bg-ambar", coral: "bg-coral" } as const;

// Pantalla completa del color del resultado, legible a un brazo de distancia.
// Sobre verde, ámbar y coral el texto va en Tinta.
function PantallaResultado({
  resultado,
  unidad,
  porFolio,
  onCerrar,
  botonRef,
}: {
  resultado: ResultadoEntrada;
  unidad: { singular: string; plural: string };
  porFolio: boolean;
  onCerrar: () => void;
  botonRef: RefObject<HTMLButtonElement | null>;
}) {
  const t = textos(resultado, unidad, porFolio);
  const alias = "alias" in resultado ? resultado.alias : null;
  const numRef = "numRef" in resultado ? resultado.numRef : null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resultado-entrada"
      className={`fixed inset-0 z-50 flex flex-col overflow-y-auto px-6 pt-10 pb-8 text-tinta motion-safe:animate-entra ${FONDOS[t.tono]}`}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
        <span className="flex size-24 items-center justify-center rounded-full bg-tinta/10 md:size-28">
          <svg viewBox="0 0 24 24" className="size-14 md:size-16" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
            {t.tono === "verde" ? (
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            ) : t.tono === "ambar" ? (
              <path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" strokeLinecap="round" strokeLinejoin="round" />
            ) : (
              <path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />
            )}
          </svg>
        </span>
        <h2 id="resultado-entrada" className="mt-6 font-titulo text-4xl leading-tight font-bold text-balance md:text-5xl">
          {t.titulo}
        </h2>
        {alias ? <p className="mt-5 font-titulo text-3xl font-bold break-words md:text-4xl">{alias}</p> : null}
        {t.detalle ? <p className="mt-2 text-xl font-semibold">{t.detalle}</p> : null}
        {t.nota ? <p className="mt-4 text-base leading-relaxed">{t.nota}</p> : null}
        {numRef ? <p className="mt-4 text-sm font-medium tabular-nums opacity-80">Folio {folio(numRef)}</p> : null}
        {resultado.tipo === "sin_sesion" ? (
          <a href="/entrar" className="mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-2">
            Entrar de nuevo
          </a>
        ) : null}
      </div>
      <div className="mx-auto w-full max-w-md">
        <button
          ref={botonRef}
          type="button"
          onClick={onCerrar}
          className="inline-flex h-14 w-full items-center justify-center rounded-boton bg-tinta px-6 font-titulo text-lg font-bold text-white shadow-boton transition hover:bg-tinta/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
        >
          {porFolio ? "Buscar otro folio" : "Escanear otro"}
        </button>
      </div>
    </div>
  );
}
