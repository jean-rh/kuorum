"use client";

import { useActionState, useState } from "react";
import { AceptarAlContinuar } from "@/components/legal";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { useEnfocarError } from "@/components/ui/enfocar-error";
import { Tarjeta } from "@/components/ui/tarjeta";
import { unirseEquipo, type EstadoUnirse } from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

const inicial: EstadoUnirse = {};

// Cada integrante captura SU celular: el cobro CoDi le llega solo a él.
export function FormularioUnirse({ token, parte }: { token: string; parte: string }) {
  const [estado, accion, enviando] = useActionState(unirseEquipo.bind(null, token), inicial);
  // Controlados: un error no borra lo escrito.
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const e = estado.errores;
  const formulario = useEnfocarError<HTMLFormElement>(e);

  return (
    <Tarjeta className="mt-3">
      <form ref={formulario} action={accion} noValidate className="flex flex-col gap-4">
        <CampoTrampa />
        <h2 className="font-titulo text-lg font-semibold">Únete y paga tu parte</h2>

        <Campo id="alias" etiqueta="¿Cómo te llamamos?" error={e?.alias}>
          <Entrada
            id="alias"
            name="alias"
            value={alias}
            onChange={(ev) => setAlias(ev.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Memo"
            error={e?.alias}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Tu celular"
          ayuda="A 10 dígitos y el tuyo: ahí te llega el cobro CoDi. Nadie más lo ve."
          error={e?.celular}
        >
          <Entrada
            id="celular"
            name="celular"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={celular}
            onChange={(ev) => setCelular(ev.target.value)}
            maxLength={16}
            placeholder="55 1234 5678"
            error={e?.celular}
          />
        </Campo>

        {estado.errorGeneral ? <Aviso tipo="error">{estado.errorGeneral}</Aviso> : null}

        <Boton type="submit" disabled={enviando} tamano="grande" ancho>
          {enviando ? "Uniéndote…" : `Unirme y pagar ${parte}`}
        </Boton>
        <AceptarAlContinuar className="-mt-2" />
      </form>
    </Tarjeta>
  );
}
