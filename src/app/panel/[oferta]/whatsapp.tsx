"use client";

import { useActionState } from "react";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { guardarWhatsapp, type EstadoWhatsapp } from "./acciones";

// "Tu WhatsApp para dudas" en el detalle de la oferta. Solo lo ve el dueño;
// en las páginas públicas el número nunca aparece (ver src/lib/ofertas/whatsapp.ts).
export function EditarWhatsapp({ ofertaId, actual }: { ofertaId: string; actual: string | null }) {
  const [estado, accion, guardando] = useActionState<EstadoWhatsapp, FormData>(guardarWhatsapp, {
    valor: actual ?? "",
  });

  return (
    <Tarjeta className="mt-6">
      <form action={accion} className="flex flex-col gap-3">
        <input type="hidden" name="oferta" value={ofertaId} />
        <Campo
          id="whatsapp"
          etiqueta="Tu WhatsApp para dudas (opcional)"
          ayuda="10 dígitos. En la oferta, el pago y el comprobante aparece “Escríbele al organizador”, que abre un chat contigo. El número no se muestra en la página. Déjalo vacío para quitarlo."
          error={estado.error}
        >
          <div className="flex gap-2">
            <Entrada
              key={estado.valor}
              id="whatsapp"
              name="whatsapp"
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              placeholder="55 1234 5678"
              maxLength={30}
              defaultValue={estado.valor}
              error={estado.error}
            />
            <Boton type="submit" variante="secundario" disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </div>
        </Campo>
        <p role="status" className="text-sm text-verde-texto">
          {estado.ok ? (estado.valor ? "Listo, guardamos tu WhatsApp." : "Listo, quitamos tu WhatsApp.") : ""}
        </p>
      </form>
    </Tarjeta>
  );
}
