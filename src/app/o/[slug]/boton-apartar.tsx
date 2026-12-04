"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { apartarLugar, type EstadoApartar } from "./acciones";

type Estado = "abierta" | "cerrada" | "agotada";

const BLOQUEADO: Record<Exclude<Estado, "abierta">, string> = {
  cerrada: "Esta oferta ya cerró",
  agotada: "Agotado",
};

const inicial: EstadoApartar = {};

const claseInput =
  "h-12 w-full rounded-xl border bg-white px-4 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30";

export function BotonApartar({
  estado,
  slug,
  disponible,
  precio,
  minutosPago,
}: {
  estado: Estado;
  slug: string;
  // false = equipos o Todo o nada: todavía no se puede apartar desde aquí.
  disponible: boolean;
  precio: string;
  minutosPago: number;
}) {
  const [abierto, setAbierto] = useState(false);
  const [pronto, setPronto] = useState(false);
  const bloqueado = estado !== "abierta";

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-tinta/10 bg-hueso/90 backdrop-blur-md">
        <div className="mx-auto w-full max-w-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={bloqueado}
            onClick={() => (disponible ? setAbierto(true) : setPronto(true))}
            className="h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98] disabled:bg-tinta/15 disabled:text-tinta/50 disabled:shadow-none"
          >
            {bloqueado ? BLOQUEADO[estado] : pronto ? "Muy pronto" : "Apartar"}
          </button>
          <p className="mt-2 min-h-4 text-center text-xs text-tinta/60" aria-live="polite">
            {pronto && !bloqueado ? "Muy pronto vas a poder apartar y pagar con CoDi desde aquí." : null}
          </p>
        </div>
      </div>

      {abierto && !bloqueado ? (
        <HojaApartar
          slug={slug}
          precio={precio}
          minutosPago={minutosPago}
          onCerrar={() => setAbierto(false)}
        />
      ) : null}
    </>
  );
}

function HojaApartar({
  slug,
  precio,
  minutosPago,
  onCerrar,
}: {
  slug: string;
  precio: string;
  minutosPago: number;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(apartarLugar.bind(null, slug), inicial);
  // Controlados: React reinicia los formularios tras una action y no queremos
  // que la persona tenga que reescribir todo si hubo un error.
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const idTitulo = useId();

  useEffect(() => {
    const alPresionar = (e: KeyboardEvent) => e.key === "Escape" && !enviando && onCerrar();
    window.addEventListener("keydown", alPresionar);
    const desbordeAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", alPresionar);
      document.body.style.overflow = desbordeAnterior;
    };
  }, [enviando, onCerrar]);

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
      <button
        type="button"
        aria-label="Cerrar"
        onClick={() => !enviando && onCerrar()}
        className="absolute inset-0 bg-tinta/50 backdrop-blur-[2px]"
      />
      <div className="relative w-full max-w-md rounded-t-3xl bg-hueso px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-tinta/15" aria-hidden />
        <h2 id={idTitulo} className="mt-4 font-titulo text-2xl font-bold tracking-tight text-tinta">
          Aparta tu lugar
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-tinta/70">
          Lo guardamos {minutosPago} minutos para que pagues {precio} con CoDi.
        </p>

        <form action={accion} noValidate className="mt-5 flex flex-col gap-4">
          <Campo id="alias" etiqueta="¿Cómo te llamamos?" error={estado.errores?.alias}>
            <input
              id="alias"
              name="alias"
              value={alias}
              onChange={(e) => setAlias(e.target.value)}
              maxLength={40}
              autoComplete="given-name"
              placeholder="Ej. Sofi"
              className={claseInput + bordeError(estado.errores?.alias)}
              aria-invalid={Boolean(estado.errores?.alias)}
            />
          </Campo>

          <Campo
            id="celular"
            etiqueta="Celular"
            ayuda="A 10 dígitos. Solo lo usamos para tu cobro CoDi; nadie más lo ve."
            error={estado.errores?.celular}
          >
            <input
              id="celular"
              name="celular"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              value={celular}
              onChange={(e) => setCelular(e.target.value)}
              maxLength={16}
              placeholder="55 1234 5678"
              className={claseInput + bordeError(estado.errores?.celular)}
              aria-invalid={Boolean(estado.errores?.celular)}
            />
          </Campo>

          {estado.errorGeneral ? (
            <p className="rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
              {estado.errorGeneral}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={enviando}
            className="mt-1 h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98] disabled:opacity-60"
          >
            {enviando ? "Apartando…" : `Apartar por ${precio}`}
          </button>
          <button
            type="button"
            onClick={onCerrar}
            disabled={enviando}
            className="h-10 text-sm font-medium text-tinta/60"
          >
            Cancelar
          </button>
        </form>
      </div>
    </div>
  );
}

function Campo({
  id,
  etiqueta,
  ayuda,
  error,
  children,
}: {
  id: string;
  etiqueta: string;
  ayuda?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-tinta">
        {etiqueta}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-coral" role="alert">
          {error}
        </p>
      ) : ayuda ? (
        <p className="text-xs text-tinta/60">{ayuda}</p>
      ) : null}
    </div>
  );
}

const bordeError = (error?: string) => (error ? " border-coral" : " border-tinta/15");
