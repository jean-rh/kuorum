"use client";

import { useEffect } from "react";
import { Boton, BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";
import { codigoDeError } from "@/lib/codigo-error";

// Error inesperado en cualquier pantalla: mensaje claro, "Intentar de nuevo" e
// "Ir al inicio". El detalle técnico nunca va a la pantalla: solo el código
// de referencia (src/lib/codigo-error.ts) para buscarlo en Vercel → Logs.

export default function ErrorDePantalla({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const codigo = codigoDeError(error);

  return (
    <Pagina>
      <PantallaAviso
        titulo="Algo salió mal"
        texto="No pudimos cargar esta pantalla. Revisa tu conexión e inténtalo de nuevo. Si ya pagaste, tu pago no se pierde: lo confirma tu banco, no esta pantalla."
        accion={
          <>
            <Boton onClick={() => retry()}>Intentar de nuevo</Boton>
            <BotonLink href="/" variante="texto">
              Ir al inicio
            </BotonLink>
          </>
        }
        nota={codigo ? <>Código de referencia: {codigo}</> : null}
      />
    </Pagina>
  );
}
