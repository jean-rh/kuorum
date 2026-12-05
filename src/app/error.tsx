"use client";

import { useEffect } from "react";
import { Boton, BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import { PantallaAviso } from "@/components/ui/pantalla-aviso";

// Error inesperado en cualquier pantalla: mensaje claro y "Intentar de nuevo".
// El detalle técnico solo va a la consola, nunca a la pantalla.
export default function ErrorDePantalla({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Pagina>
      <PantallaAviso
        titulo="Algo salió mal"
        texto="No pudimos cargar esta pantalla. Revisa tu conexión e inténtalo de nuevo. Si ya pagaste, tu pago no se pierde."
        accion={
          <>
            <Boton onClick={() => retry()}>Intentar de nuevo</Boton>
            <BotonLink href="/" variante="texto">
              Ir al inicio
            </BotonLink>
          </>
        }
      />
    </Pagina>
  );
}
