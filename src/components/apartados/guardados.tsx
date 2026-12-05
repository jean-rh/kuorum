"use client";

import Link from "next/link";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { Tarjeta } from "@/components/ui/tarjeta";
import { esEspera, guardarApartado, interpretar, leerCrudo } from "@/lib/apartados/guardados";

// Se monta en la pantalla de un apartado (individual, capitán o integrante):
// la guarda en este dispositivo con su ruta actual y su folio.
export function RecordarApartado({ slug, folio }: { slug: string; folio: string | null }) {
  useEffect(() => {
    guardarApartado(slug, window.location.pathname, folio);
  }, [slug, folio]);
  return null;
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  return () => window.removeEventListener("storage", avisar);
}

// En la página de la oferta: "Ya tienes un apartado aquí" si este dispositivo
// guardó alguno. En el servidor no hay nada (null): solo aparece en el navegador.
export function ApartadosGuardados({ slug }: { slug: string }) {
  const crudo = useSyncExternalStore(
    suscribir,
    () => leerCrudo(slug),
    () => null,
  );
  const lista = useMemo(() => interpretar(crudo), [crudo]);
  if (lista.length === 0) return null;

  if (lista.length === 1) {
    return (
      <Tarjeta as="div" relleno="ninguno" className="mt-3">
        <Link
          href={lista[0].ruta}
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-tarjeta p-4 text-sm transition hover:bg-hundido motion-reduce:transition-none"
        >
          <span className="font-medium text-texto">
            {esEspera(lista[0].ruta) ? "Estás en la lista de espera" : "Ya tienes un apartado aquí"}
          </span>
          <span className="font-semibold text-violeta-texto">
            {esEspera(lista[0].ruta) ? "Ver mi lugar en la fila →" : "Ver mi comprobante →"}
          </span>
        </Link>
      </Tarjeta>
    );
  }

  return (
    <Tarjeta as="section" className="mt-3" aria-labelledby="mis-apartados">
      <h2 id="mis-apartados" className="font-titulo text-base font-semibold">
        Ya tienes {lista.length} apartados aquí
      </h2>
      <ul className="mt-2 divide-y divide-borde">
        {lista.map((a, i) => (
          <li key={a.ruta}>
            <Link
              href={a.ruta}
              className="flex items-center justify-between gap-3 py-3 text-sm"
            >
              <span className="tabular-nums text-texto/80">
                {esEspera(a.ruta) ? "Lista de espera" : a.folio ? `Folio ${a.folio}` : `Apartado ${i + 1}`}
              </span>
              <span className="shrink-0 font-semibold text-violeta-texto">
                {esEspera(a.ruta) ? "Ver mi lugar →" : "Ver mi comprobante →"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}
