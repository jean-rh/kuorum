"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { claseBoton } from "@/components/ui/boton";
import type { QrSvg } from "@/lib/qr";

// QR que se amplía a pantalla completa al tocarlo (pago, comprobante e
// invitación del equipo): fondo blanco, el QR lo más grande que quepa, el
// folio o el monto debajo y un botón "Cerrar" grande. Se cierra también con Esc
// o tocando fuera del QR. Usa <dialog> con showModal(): el foco queda dentro
// del diálogo y regresa al QR al cerrar. Mientras está abierto pide a la
// pantalla que no se apague (Wake Lock), si el navegador lo permite.
//
// `children` es el QR (una <Image> o <SvgQr>) que llena su contenedor: se
// dibuja chico en la página y grande en el diálogo. Solo es interfaz.

type Bloqueo = { release: () => Promise<void> };
type ConWakeLock = Navigator & { wakeLock?: { request: (tipo: "screen") => Promise<Bloqueo> } };

export function QrAmpliable({
  children,
  etiqueta,
  pie,
  detalle,
  className = "",
}: {
  children: ReactNode;
  // Nombre del botón para lectores de pantalla: "Ampliar el código QR para pagar".
  etiqueta: string;
  // Debajo del QR ampliado: el folio o el monto.
  pie: string;
  detalle?: string;
  // Clases del recuadro blanco del QR chico (tamaño, margen).
  className?: string;
}) {
  const [abierto, setAbierto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const cerrar = useRef<HTMLButtonElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const d = dialogo.current;
    if (!abierto || !d) return;
    if (!d.open) d.showModal();
    cerrar.current?.focus();

    // Pantalla encendida mientras el QR está abierto. El navegador suelta el
    // bloqueo al cambiar de pestaña: se vuelve a pedir al regresar.
    let bloqueo: Bloqueo | null = null;
    let activo = true;
    async function pedir() {
      try {
        const wl = (navigator as ConWakeLock).wakeLock;
        if (!wl || document.visibilityState !== "visible") return;
        const nuevo = await wl.request("screen");
        if (activo) bloqueo = nuevo;
        else void nuevo.release().catch(() => {});
      } catch {
        // Sin permiso, batería baja o navegador sin Wake Lock: no pasa nada.
      }
    }
    const alVolver = () => {
      if (document.visibilityState === "visible") void pedir();
    };
    void pedir();
    document.addEventListener("visibilitychange", alVolver);

    return () => {
      activo = false;
      document.removeEventListener("visibilitychange", alVolver);
      void bloqueo?.release().catch(() => {});
      if (d.open) d.close();
    };
  }, [abierto]);

  // Esc (evento "cancel") y el botón cierran el diálogo; aquí se regresa el foco.
  function alCerrar() {
    setAbierto(false);
    disparador.current?.focus();
  }

  return (
    <>
      <button
        ref={disparador}
        type="button"
        onClick={() => setAbierto(true)}
        aria-label={etiqueta}
        aria-haspopup="dialog"
        className={`block cursor-zoom-in rounded-campo bg-white ring-1 ring-borde transition hover:ring-violeta motion-reduce:transition-none ${className}`}
      >
        {children}
      </button>
      <p className="mt-2 text-center text-xs font-medium text-texto/60">Toca para ampliar</p>

      <dialog
        ref={dialogo}
        aria-labelledby={idTitulo}
        onClose={alCerrar}
        // Tocar fuera del QR (el fondo blanco) también cierra.
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.fuera !== undefined) {
            dialogo.current?.close();
          }
        }}
        className="m-0 h-dvh max-h-none w-dvw max-w-none bg-white p-0 text-tinta backdrop:bg-white"
      >
        {abierto ? (
          <div
            data-fuera
            className="flex h-full flex-col items-center justify-center gap-5 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            {/* El QR más grande que quepa: lo ancho de la pantalla o lo alto
                menos el pie y el botón. Negro sobre blanco siempre. */}
            <div className="aspect-square w-[min(94vw,calc(100dvh-13rem))] max-w-[40rem]">{children}</div>
            <div data-fuera className="text-center">
              <p id={idTitulo} className="font-titulo text-2xl font-bold tracking-wide tabular-nums">
                {pie}
              </p>
              {detalle ? <p className="mt-1 text-sm text-tinta/70">{detalle}</p> : null}
            </div>
            <button
              ref={cerrar}
              type="button"
              onClick={() => dialogo.current?.close()}
              className={claseBoton({ tamano: "grande", ancho: true, className: "max-w-xs" })}
            >
              Cerrar
            </button>
          </div>
        ) : null}
      </dialog>
    </>
  );
}

// QR de src/lib/qr.ts que llena su contenedor.
export function SvgQr({ qr, etiqueta }: { qr: QrSvg; etiqueta: string }) {
  return (
    <svg
      viewBox={`0 0 ${qr.tamano} ${qr.tamano}`}
      className="block size-full"
      shapeRendering="crispEdges"
      role="img"
      aria-label={etiqueta}
    >
      <rect width={qr.tamano} height={qr.tamano} fill="#ffffff" />
      <path d={qr.trazo} fill="#0e0e1a" />
    </svg>
  );
}
