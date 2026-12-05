"use client";

import { useState, useTransition } from "react";
import { Boton } from "@/components/ui/boton";
import { MensajeError } from "@/components/ui/campo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { formatearPesos } from "@/lib/ofertas/textos";
import { cerrarYCobrarAhora } from "./acciones";

// "Cerrar y cobrar ahora" del precio escalonado. Solo aparece cuando ya se
// juntó el mínimo y la oferta no se ha cerrado. Confirmación en dos pasos (como
// "Marcar como resuelto"). Los números son solo para la confirmación: el monto
// lo calcula la base al cerrar, con la oferta bloqueada y una sola vez.
export function CerrarYCobrar({
  ofertaId,
  cobros,
  precioCentavos,
  conCantidad,
  unidad,
}: {
  ofertaId: string;
  cobros: number;
  precioCentavos: number;
  conCantidad: boolean;
  unidad: string;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  const n = cobros.toLocaleString("es-MX");
  const precio = formatearPesos(precioCentavos);
  const resumen = `Se enviarán ${n} ${cobros === 1 ? "cobro" : "cobros"} de ${precio}${conCantidad ? ` por ${unidad}` : ""}`;

  function cerrar() {
    iniciar(async () => {
      const r = await cerrarYCobrarAhora(ofertaId);
      if (r.ok) {
        setConfirmando(false);
        setHecho(
          `Listo: cerramos la oferta y se están enviando ${r.cobros.toLocaleString("es-MX")} ${r.cobros === 1 ? "cobro" : "cobros"} de ${formatearPesos(r.precio)}${conCantidad ? ` por ${unidad}` : ""}.`,
        );
      } else {
        setError(r.error);
      }
    });
  }

  return (
    <Tarjeta className="mt-6">
      <h2 className="font-titulo text-lg font-semibold">Cerrar y cobrar ahora</h2>
      <p className="mt-1 text-sm text-texto/70">
        Ya se juntó el mínimo. Si cierras ahora, nadie más se puede apuntar y a cada persona le llega su cobro CoDi
        con el precio alcanzado ({precio} por {unidad}). Si no, se cierra solo en la fecha límite.
      </p>
      <p role="status" className="mt-2 text-sm font-medium text-verde-texto">
        {hecho ?? ""}
      </p>
      {hecho ? null : !confirmando ? (
        <Boton
          className="mt-3"
          onClick={() => {
            setError(null);
            setConfirmando(true);
          }}
          disabled={cobros === 0}
        >
          Cerrar y cobrar ahora
        </Boton>
      ) : (
        <div className="mt-3 rounded-campo border border-borde bg-hundido p-3" role="group" aria-label="Confirmar cierre">
          <p className="text-sm font-medium text-texto">{resumen}.</p>
          <p className="mt-1 text-sm text-texto/70">Ya no se puede deshacer ni se podrá apuntar nadie más.</p>
          {error ? (
            <div className="mt-2">
              <MensajeError>{error}</MensajeError>
            </div>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Boton variante="secundario" className="flex-1" onClick={() => setConfirmando(false)} disabled={pendiente}>
              Cancelar
            </Boton>
            <Boton className="flex-1" onClick={cerrar} disabled={pendiente}>
              {pendiente ? "Cerrando…" : "Sí, cerrar y cobrar"}
            </Boton>
          </div>
        </div>
      )}
    </Tarjeta>
  );
}
