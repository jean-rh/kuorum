"use client";

import { useActionState, useState } from "react";
import { unirseEquipo, type EstadoUnirse } from "./acciones";

const inicial: EstadoUnirse = {};

const claseInput =
  "h-12 w-full rounded-xl border bg-white px-4 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30";

// Cada integrante captura SU celular: el cobro CoDi le llega solo a él.
export function FormularioUnirse({ token, parte }: { token: string; parte: string }) {
  const [estado, accion, enviando] = useActionState(unirseEquipo.bind(null, token), inicial);
  // Controlados: un error no borra lo escrito.
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const e = estado.errores;

  return (
    <form action={accion} noValidate className="mt-3 flex flex-col gap-4 rounded-3xl bg-white p-5">
      <h2 className="font-titulo text-lg font-semibold text-tinta">Únete y paga tu parte</h2>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="alias" className="text-sm font-medium text-tinta">
          ¿Cómo te llamamos?
        </label>
        <input
          id="alias"
          name="alias"
          value={alias}
          onChange={(ev) => setAlias(ev.target.value)}
          maxLength={40}
          autoComplete="given-name"
          placeholder="Ej. Memo"
          className={claseInput + bordeError(e?.alias)}
          aria-invalid={Boolean(e?.alias)}
        />
        {e?.alias ? <Error texto={e.alias} /> : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="celular" className="text-sm font-medium text-tinta">
          Tu celular
        </label>
        <input
          id="celular"
          name="celular"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={celular}
          onChange={(ev) => setCelular(ev.target.value)}
          maxLength={16}
          placeholder="55 1234 5678"
          className={claseInput + bordeError(e?.celular)}
          aria-invalid={Boolean(e?.celular)}
        />
        {e?.celular ? (
          <Error texto={e.celular} />
        ) : (
          <p className="text-xs text-tinta/60">
            A 10 dígitos y el tuyo: el cobro CoDi llega a este número. Nadie más lo ve.
          </p>
        )}
      </div>

      {estado.errorGeneral ? (
        <p className="rounded-xl border border-coral/30 bg-coral/10 p-3 text-sm text-tinta" role="alert">
          {estado.errorGeneral}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={enviando}
        className="h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98] disabled:opacity-60"
      >
        {enviando ? "Uniéndote…" : `Unirme y pagar ${parte}`}
      </button>
    </form>
  );
}

function Error({ texto }: { texto: string }) {
  return (
    <p className="text-sm text-coral" role="alert">
      {texto}
    </p>
  );
}

const bordeError = (error?: string) => (error ? " border-coral" : " border-tinta/15");
