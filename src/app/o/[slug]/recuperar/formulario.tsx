"use client";

import { useActionState, useState } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Boton } from "@/components/ui/boton";
import { Campo, Entrada } from "@/components/ui/campo";
import { useEnfocarError } from "@/components/ui/enfocar-error";
import { recuperarApartado, type EstadoRecuperar } from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

const inicial: EstadoRecuperar = {};

export function FormularioRecuperar({ slug }: { slug: string }) {
  const [estado, accion, enviando] = useActionState(recuperarApartado.bind(null, slug), inicial);
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
  // Controlados: un error no borra lo escrito.
  const [folio, setFolio] = useState(estado.folio ?? "");
  const [celular, setCelular] = useState("");

  return (
    <form ref={formulario} action={accion} noValidate className="mt-5 flex flex-col gap-4">
      <CampoTrampa />
      <Campo id="folio" etiqueta="Folio" error={estado.errores?.folio}>
        <Entrada
          id="folio"
          name="folio"
          value={folio}
          onChange={(e) => setFolio(e.target.value)}
          maxLength={12}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="K-0012345"
          className="tracking-wider tabular-nums"
          error={estado.errores?.folio}
        />
      </Campo>

      <Campo
        id="celular"
        etiqueta="Celular"
        ayuda="El mismo con el que apartaste, a 10 dígitos."
        error={estado.errores?.celular}
      >
        <Entrada
          id="celular"
          name="celular"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={celular}
          onChange={(e) => setCelular(e.target.value)}
          maxLength={16}
          placeholder="55 1234 5678"
          error={estado.errores?.celular}
        />
      </Campo>

      {estado.errorGeneral ? <Aviso tipo="error">{estado.errorGeneral}</Aviso> : null}

      <Boton type="submit" disabled={enviando} tamano="grande" ancho className="mt-1">
        {enviando ? "Buscando…" : "Buscar mi apartado"}
      </Boton>
    </form>
  );
}
