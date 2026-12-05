"use client";

import { Inter, Space_Grotesk } from "next/font/google";
import { useEffect } from "react";
import { Logo } from "@/components/logo";
import { codigoDeError } from "@/lib/codigo-error";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const spaceGrotesk = Space_Grotesk({ variable: "--font-space-grotesk", subsets: ["latin"] });

// Último recurso si falla el layout raíz: trae su propio <html>, fuentes y
// estilos, y no usa los componentes de página (podrían ser lo que falló).
// Mismo mensaje que error.tsx, con "Intentar de nuevo" e "Ir al inicio".
export default function ErrorGlobal({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const codigo = codigoDeError(error);

  return (
    <html lang="es-MX" className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col items-center justify-center bg-fondo px-4 py-10 text-center text-texto">
        <title>Algo salió mal · Kuorum</title>
        <main className="flex w-full max-w-md flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" aria-label="Kuorum: ir al inicio" className="inline-flex min-h-11 items-center rounded-campo">
            <Logo className="h-6 w-auto" />
          </a>
          <div className="mt-8 w-full rounded-tarjeta border border-borde bg-superficie p-6 shadow-tarjeta">
            <h1 className="font-titulo text-2xl font-bold text-balance">Algo salió mal</h1>
            <p className="mt-2 text-sm leading-relaxed text-texto/70">
              No pudimos cargar Kuorum. Revisa tu conexión e inténtalo de nuevo. Si ya pagaste, tu pago no se pierde: lo
              confirma tu banco, no esta pantalla.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => retry()}
                className="h-12 rounded-boton bg-violeta px-5 font-semibold text-white shadow-boton"
              >
                Intentar de nuevo
              </button>
              {/* <a> y no <Link>: si falló el layout, mejor una carga completa. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href="/" className="inline-flex h-11 items-center justify-center rounded-boton font-semibold text-violeta-texto">
                Ir al inicio
              </a>
            </div>
            {codigo ? (
              <p className="mt-4 text-xs text-texto/60">Código de referencia: {codigo}</p>
            ) : null}
          </div>
        </main>
      </body>
    </html>
  );
}
