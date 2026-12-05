"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/components/ui/boton";
import type { CampoOferta } from "@/lib/ofertas/esquema";
import { PLANTILLAS, valoresDePlantilla, type IdPlantilla } from "@/lib/ofertas/plantillas";
import { FormularioNuevaOferta } from "./formulario";

type Eleccion = {
  id: IdPlantilla | "cero" | "duplicado";
  titulo: string;
  valores: Record<string, string>;
  ocultos: readonly CampoOferta[];
};

// Primero las plantillas (o "Empezar desde cero"); al elegir, el formulario ya
// lleno. Con `duplicado` se salta directo al formulario con la copia.
export function NuevaOferta({ duplicado }: { duplicado?: { nombre: string; valores: Record<string, string> } }) {
  const [eleccion, setEleccion] = useState<Eleccion | null>(() =>
    duplicado ? { id: "duplicado", titulo: `Copia de “${duplicado.nombre}”`, valores: duplicado.valores, ocultos: [] } : null,
  );
  // Cada elección remonta el formulario con sus valores.
  const [vuelta, setVuelta] = useState(0);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const primeraTarjeta = useRef<HTMLButtonElement>(null);
  const yaInteractuo = useRef(false);

  // Al cambiar de paso, el foco va al encabezado del paso nuevo.
  useEffect(() => {
    if (!yaInteractuo.current) return;
    if (eleccion) encabezado.current?.focus();
    else primeraTarjeta.current?.focus();
  }, [eleccion, vuelta]);

  function elegir(e: Eleccion) {
    yaInteractuo.current = true;
    setEleccion(e);
    setVuelta((n) => n + 1);
  }

  if (!eleccion) {
    return (
      <section aria-labelledby="plantillas-titulo">
        <h2 id="plantillas-titulo" className="font-titulo text-lg font-semibold text-texto">
          ¿Qué quieres vender?
        </h2>
        <p className="mt-1 text-sm text-texto/70">Elige una plantilla: llenamos el formulario y tú solo cambias lo que haga falta.</p>
        <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {PLANTILLAS.map((p, i) => (
            <li key={p.id}>
              <button
                ref={i === 0 ? primeraTarjeta : undefined}
                type="button"
                onClick={() =>
                  elegir({ id: p.id, titulo: p.titulo, valores: valoresDePlantilla(p, Date.now()), ocultos: p.ocultos })
                }
                className="flex h-full min-h-32 w-full flex-col items-start rounded-tarjeta border border-borde bg-superficie p-4 text-left shadow-tarjeta transition hover:border-violeta hover:bg-hundido active:scale-[0.99] motion-reduce:transition-none"
              >
                <span className="rounded-full bg-violeta/10 px-2.5 py-0.5 text-xs font-semibold text-violeta-texto">
                  {p.modo}
                </span>
                <span className="mt-3 font-titulo text-lg leading-snug font-semibold text-texto">{p.titulo}</span>
                <span className="mt-1 text-sm text-texto/70">{p.frase}</span>
              </button>
            </li>
          ))}
        </ul>
        <Boton
          variante="secundario"
          ancho
          className="mt-4 md:w-auto"
          onClick={() => elegir({ id: "cero", titulo: "Desde cero", valores: {}, ocultos: [] })}
        >
          Empezar desde cero
        </Boton>
      </section>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-campo border border-borde bg-superficie px-4 py-2">
        <h2 ref={encabezado} tabIndex={-1} className="min-w-0 text-sm text-texto/70 outline-none">
          {eleccion.id === "duplicado" ? "" : "Plantilla: "}
          <span className="font-semibold text-texto">{eleccion.titulo}</span>
          {eleccion.id === "duplicado" ? " · se guarda como borrador" : ""}
        </h2>
        {eleccion.id === "duplicado" ? null : (
          <Boton
            variante="texto"
            className="-mr-3"
            onClick={() => {
              yaInteractuo.current = true;
              setEleccion(null);
            }}
          >
            Cambiar plantilla
          </Boton>
        )}
      </div>
      <FormularioNuevaOferta key={vuelta} iniciales={eleccion.valores} ocultos={eleccion.ocultos} />
    </div>
  );
}
