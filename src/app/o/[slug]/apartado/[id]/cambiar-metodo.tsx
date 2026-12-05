"use client";

import { useActionState } from "react";
import { cambiarMetodoIntegrante } from "@/app/e/[token]/acciones";
import { cubrirPlaza } from "@/app/o/[slug]/equipo/[id]/acciones";
import { Boton } from "@/components/ui/boton";
import { MensajeError } from "@/components/ui/campo";
import type { Quien } from "@/lib/apartados/esquema";
import { cambiarMetodo, type EstadoCambio } from "./acciones";

const inicial: EstadoCambio = {};

const TEXTOS = {
  // enlace: para cambiar del método actual al otro; boton: cuando aún no hay cobro.
  qr: { enlace: "¿Prefieres escanear un QR?", boton: "Pagar con QR", enviando: "Generando QR…" },
  push: { enlace: "Mejor mándamelo a mi celular", boton: "Mandármelo a mi celular", enviando: "Enviando a tu celular…" },
} as const;

export function CambiarMetodo({
  slug,
  id,
  metodo,
  variante = "enlace",
  integrante,
  cobertura,
}: {
  slug: string;
  id: string;
  metodo: "qr" | "push";
  variante?: "enlace" | "boton";
  // Integrante que se unió por invitación: su cobro se busca por el token.
  integrante?: { token: string; id: string };
  // "Yo te cubro": el cobro es el de la plaza que cubre quien ve la pantalla.
  cobertura?: { quien: Quien; plaza: number };
}) {
  const [estado, accion, enviando] = useActionState(
    cobertura
      ? cubrirPlaza.bind(null, cobertura.quien, cobertura.plaza, false, metodo)
      : integrante
        ? cambiarMetodoIntegrante.bind(null, integrante.token, integrante.id, metodo)
        : cambiarMetodo.bind(null, slug, id, metodo),
    inicial,
  );
  const t = TEXTOS[metodo];

  return (
    <form action={accion} className="flex flex-col items-center gap-2">
      <Boton
        type="submit"
        disabled={enviando}
        variante={variante === "boton" ? "principal" : "texto"}
        ancho={variante === "boton"}
        className={variante === "boton" ? "" : "text-violeta-texto underline decoration-violeta/30 underline-offset-4"}
      >
        {enviando ? t.enviando : variante === "boton" ? t.boton : t.enlace}
      </Boton>
      {estado.error ? <MensajeError>{estado.error}</MensajeError> : null}
    </form>
  );
}
