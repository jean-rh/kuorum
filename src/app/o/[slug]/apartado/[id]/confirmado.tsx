"use client";

import { useEffect } from "react";
import { llaveCelebrar } from "@/lib/apartados/estado";
import { QrAmpliable, SvgQr } from "@/components/qr-ampliable";
import { Etiqueta } from "@/components/ui/etiqueta";
import { Tarjeta, TarjetaEstado } from "@/components/ui/tarjeta";
import type { QrComprobante } from "@/lib/comprobante";
import type { EnlacesCalendario } from "@/lib/comprobante/calendario";
import { AgregarCalendario } from "@/components/agregar-calendario";
import { lanzarConfeti, prefiereMenosMovimiento } from "./confeti";

// "¡Ya quedaste!" con comprobante tipo boleto: arriba los datos y, tras la
// perforación, el QR que abre /c/[codigo] para verificarlo en la entrada. Los datos vienen del servidor; si esta
// pantalla vio llegar el pago (Esperando dejó la marca), celebra una sola vez:
// confeti breve y vibración en Android. Con "reducir movimiento" no hay
// confeti, ni vibración, ni animaciones.
export function Confirmado({
  id,
  folio,
  oferta,
  fecha,
  alias,
  monto,
  cantidad,
  mensaje = "Tu pago llegó y tu lugar está confirmado. Nos vemos ahí.",
  titulo = "¡Ya quedaste!",
  qr = null,
  confirmacion = null,
  calendario = null,
}: {
  id: string;
  folio: string;
  oferta: string;
  fecha: string;
  alias: string;
  monto: string;
  // "3 piezas": solo si se apartó más de una unidad.
  cantidad?: string | null;
  mensaje?: string;
  titulo?: string;
  qr?: QrComprobante | null;
  // "Pago confirmado en 3.2 segundos": solo si está medido (src/lib/confirmacion.ts).
  confirmacion?: string | null;
  // "Agregar a mi calendario": solo eventos con fecha (src/lib/comprobante/calendario.ts).
  calendario?: EnlacesCalendario | null;
}) {
  useEffect(() => {
    let celebrar = false;
    try {
      celebrar = sessionStorage.getItem(llaveCelebrar(id)) === "1";
      sessionStorage.removeItem(llaveCelebrar(id));
    } catch {
      // Sin sessionStorage: sin celebración.
    }
    // El lector de pantalla lee "¡Ya quedaste!" y el teclado sigue desde ahí.
    if (celebrar) document.getElementById("titulo-confirmado")?.focus();
    if (!celebrar || prefiereMenosMovimiento()) return;
    lanzarConfeti();
    if ("vibrate" in navigator) navigator.vibrate([70, 50, 140]);
  }, [id]);

  return (
    <>
      <TarjetaEstado
        tono="verde"
        animar
        idTitulo="titulo-confirmado"
        titulo={titulo}
        icono={
          <div className="flex size-12 items-center justify-center rounded-full bg-tinta/10">
            <svg viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
              <path
                d="M5 12.5l4.5 4.5L19 7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray={1}
                className="motion-safe:animate-palomita"
              />
            </svg>
          </div>
        }
      >
        {mensaje}
      </TarjetaEstado>

      {/* Desde 1024 px el boleto va a lo ancho: datos a la izquierda, perforación
          vertical y el QR grande a la derecha. */}
      <Tarjeta
        aria-labelledby="titulo-comprobante"
        className="relative mt-3 motion-safe:animate-entra motion-safe:[animation-delay:120ms] lg:grid lg:grid-cols-[minmax(0,1fr)_auto_auto] lg:p-8"
      >
        <div className="lg:pr-8">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="titulo-comprobante" className="font-titulo text-base font-semibold">
            Comprobante
          </h2>
          <Etiqueta tono="verde">Pagado</Etiqueta>
        </div>

        <div className="mt-4 border-t border-dashed border-borde pt-4">
          <p className="text-xs tracking-wide text-texto/60 uppercase">Folio</p>
          <p className="mt-0.5 font-titulo text-2xl font-bold tracking-wider tabular-nums select-all">
            {folio}
          </p>
          {confirmacion ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-verde/15 px-2.5 py-1 text-xs font-semibold text-verde-texto tabular-nums">
              <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
                <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
              </svg>
              {confirmacion}
            </p>
          ) : null}
        </div>

        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-texto/60">Oferta</dt>
          <dd className="text-right font-medium">{oferta}</dd>
          <dt className="text-texto/60">A nombre de</dt>
          <dd className="text-right font-medium">{alias}</dd>
          {cantidad ? (
            <>
              <dt className="text-texto/60">Cantidad</dt>
              <dd className="text-right font-medium">{cantidad}</dd>
            </>
          ) : null}
          <dt className="text-texto/60">Fecha</dt>
          <dd className="text-right font-medium">{fecha}</dd>
          <dt className="text-texto/60">Total pagado</dt>
          <dd className="text-right font-titulo text-lg font-bold tabular-nums">{monto}</dd>
        </dl>
        <AgregarCalendario enlaces={calendario} className="mt-5" />
        </div>

        <div className="relative -mx-5 mt-5 lg:hidden" aria-hidden>
          <div className="border-t-2 border-dashed border-borde" />
          <div className="absolute -top-3 -left-3 size-6 rounded-full border-r border-borde bg-fondo" />
          <div className="absolute -top-3 -right-3 size-6 rounded-full border-l border-borde bg-fondo" />
        </div>
        <div className="relative -my-8 hidden lg:block" aria-hidden>
          <div className="h-full border-l-2 border-dashed border-borde" />
          <div className="absolute -top-3 -left-[0.8rem] size-6 rounded-full border-b border-borde bg-fondo" />
          <div className="absolute -bottom-3 -left-[0.8rem] size-6 rounded-full border-t border-borde bg-fondo" />
        </div>

        {qr ? (
          <div className="flex flex-col items-center pt-5 lg:w-72 lg:justify-center lg:pt-0 lg:pl-8">
            {/* El QR siempre va en negro sobre blanco, también en modo oscuro: así lo leen las cámaras. */}
            <QrAmpliable
              etiqueta={`Ampliar el código QR del comprobante ${folio}`}
              pie={folio}
              detalle={oferta}
              className="size-48 p-2 lg:size-60"
            >
              <SvgQr qr={qr} etiqueta="Código QR para verificar el comprobante" />
            </QrAmpliable>
            <p className="mt-2 text-center text-xs leading-relaxed text-texto/60">
              Muéstralo en la entrada: al escanearlo se comprueba tu pago. También puedes tomarle captura o{" "}
              <a href={qr.url} className="font-medium text-violeta-texto underline underline-offset-2">
                verificarlo aquí
              </a>
              .
            </p>
          </div>
        ) : (
          <p className="pt-5 text-xs leading-relaxed text-texto/60 lg:w-64 lg:self-center lg:pt-0 lg:pl-8">
            Guarda este folio o toma captura de pantalla: con él el organizador encuentra tu pago.
          </p>
        )}
      </Tarjeta>
    </>
  );
}
