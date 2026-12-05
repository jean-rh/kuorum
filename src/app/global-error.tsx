"use client";

import "./globals.css";

// Último recurso si falla el layout raíz: trae su propio <html> y estilos.
export default function ErrorGlobal({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es-MX">
      <body className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <title>Algo salió mal · Kuorum</title>
        <h1 className="font-titulo text-2xl font-bold">Algo salió mal</h1>
        <p className="mt-2 max-w-xs text-sm text-texto/70">
          No pudimos cargar Kuorum. Revisa tu conexión e inténtalo de nuevo.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 h-12 rounded-boton bg-violeta px-5 font-semibold text-white shadow-boton"
        >
          Intentar de nuevo
        </button>
      </body>
    </html>
  );
}
