"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useState } from "react";
import type { ModoPago } from "@/lib/apartados/esquema";
import {
  apartarEquipo,
  apartarLugar,
  apuntarse,
  type EstadoApartar,
  type EstadoApartarEquipo,
  type EstadoApuntarse,
} from "./acciones";

type Estado = "abierta" | "cerrada" | "agotada" | "cancelada";

const BLOQUEADO: Record<Exclude<Estado, "abierta">, string> = {
  cerrada: "Esta oferta ya cerró",
  cancelada: "No se juntó el mínimo",
  agotada: "Agotado",
};

const inicial: EstadoApartar = {};
const inicialEquipo: EstadoApartarEquipo = {};
const inicialApuntarse: EstadoApuntarse = {};

// Datos de una oferta por equipos, ya formateados en el servidor (solo se muestran).
export type DatosEquipo = { integrantes: number; total: string };

// Todo o nada todavía sin alcanzar el mínimo (ya formateado en el servidor).
export type DatosTodoONada = { nombre: string; minimo: string; fecha: string; plural: string };

type Apuntado = NonNullable<EstadoApuntarse["apuntado"]>;

const claseInput =
  "h-12 w-full rounded-xl border bg-white px-4 text-base text-tinta outline-none placeholder:text-tinta/40 focus:border-violeta focus:ring-2 focus:ring-violeta/30";

export function BotonApartar({
  estado,
  slug,
  disponible,
  precio,
  minutosPago,
  equipo,
  todoONada,
}: {
  estado: Estado;
  slug: string;
  // false = Todo o nada: todavía no se puede apartar desde aquí.
  disponible: boolean;
  precio: string;
  minutosPago: number;
  // Solo en ofertas con 2 o más personas por equipo.
  equipo?: DatosEquipo;
  // Solo en ofertas Todo o nada que no han llegado al mínimo: "Me apunto".
  todoONada?: DatosTodoONada;
}) {
  const [abierto, setAbierto] = useState(false);
  const [pronto, setPronto] = useState(false);
  // Fuera de la hoja: así sobrevive a que la página se vuelva a pintar.
  // Con los datos de la oferta de ese momento: si este compromiso juntó el
  // mínimo, la página se vuelve a pintar sin `todoONada` y la pantalla sigue.
  const [apuntado, setApuntado] = useState<{ a: Apuntado; datos: DatosTodoONada } | null>(null);
  const [verApuntado, setVerApuntado] = useState(false);
  const bloqueado = estado !== "abierta";

  if (apuntado && verApuntado) {
    return (
      <PantallaApuntado
        slug={slug}
        datos={apuntado.datos}
        apuntado={apuntado.a}
        onCerrar={() => setVerApuntado(false)}
      />
    );
  }

  if (todoONada) {
    const explicacion = `No pagas nada hasta que se junten ${todoONada.minimo}. Si no se juntan antes del ${todoONada.fecha}, no se cobra a nadie.`;
    return (
      <>
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-tinta/10 bg-hueso/90 backdrop-blur-md">
          <div className="mx-auto w-full max-w-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              disabled={bloqueado && !apuntado}
              onClick={() => (apuntado ? setVerApuntado(true) : setAbierto(true))}
              className="h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98] disabled:bg-tinta/15 disabled:text-tinta/50 disabled:shadow-none"
            >
              {apuntado ? "Compartir el link" : bloqueado ? BLOQUEADO[estado] : "Me apunto"}
            </button>
            <p className="mt-2 text-center text-xs leading-snug text-tinta/60">
              {apuntado ? "Ya estás apuntado. Entre más compartan, más rápido se junta." : bloqueado ? null : explicacion}
            </p>
          </div>
        </div>

        {abierto && !bloqueado && !apuntado ? (
          <HojaApuntarse
            slug={slug}
            explicacion={explicacion}
            onApuntado={(a) => {
              setApuntado({ a, datos: todoONada });
              setVerApuntado(true);
              setAbierto(false);
            }}
            onCerrar={() => setAbierto(false)}
          />
        ) : null}
      </>
    );
  }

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
            {bloqueado ? BLOQUEADO[estado] : pronto ? "Muy pronto" : equipo ? "Apartar para mi equipo" : "Apartar"}
          </button>
          <p className="mt-2 min-h-4 text-center text-xs text-tinta/60" aria-live="polite">
            {pronto && !bloqueado ? "Muy pronto vas a poder apartar y pagar con CoDi desde aquí." : null}
          </p>
        </div>
      </div>

      {abierto && !bloqueado && equipo ? (
        <HojaEquipo
          slug={slug}
          precio={precio}
          minutosPago={minutosPago}
          equipo={equipo}
          onCerrar={() => setAbierto(false)}
        />
      ) : abierto && !bloqueado ? (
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

  return (
    <Hoja
      titulo="Aparta tu lugar"
      texto={`Lo guardamos ${minutosPago} minutos para que pagues ${precio} con CoDi.`}
      enviando={enviando}
      onCerrar={onCerrar}
    >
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
    </Hoja>
  );
}

function HojaApuntarse({
  slug,
  explicacion,
  onApuntado,
  onCerrar,
}: {
  slug: string;
  explicacion: string;
  onApuntado: (a: Apuntado) => void;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(apuntarse.bind(null, slug), inicialApuntarse);
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");

  useEffect(() => {
    if (estado.apuntado) onApuntado(estado.apuntado);
  }, [estado.apuntado, onApuntado]);

  return (
    <Hoja titulo="Apúntate" texto={explicacion} enviando={enviando} onCerrar={onCerrar}>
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
          ayuda="A 10 dígitos. Ahí te llega el cobro CoDi solo si se junta el mínimo; nadie más lo ve."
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
          {enviando ? "Apuntándote…" : "Me apunto"}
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
    </Hoja>
  );
}

function PantallaApuntado({
  slug,
  datos,
  apuntado,
  onCerrar,
}: {
  slug: string;
  datos: DatosTodoONada;
  apuntado: Apuntado;
  onCerrar: () => void;
}) {
  const [copiado, setCopiado] = useState(false);
  const idTitulo = useId();
  const faltan = Math.max(0, apuntado.minimo - apuntado.compromisos);
  const porcentaje = Math.min(100, Math.round((apuntado.compromisos / apuntado.minimo) * 100));
  const n = (x: number) => x.toLocaleString("es-MX");

  async function compartir() {
    const url = `${window.location.origin}/o/${slug}`;
    const texto =
      faltan > 0
        ? `Me apunté a ${datos.nombre}. Si nos juntamos ${datos.minimo}, va; si no, no se cobra a nadie. Apúntate: ${url}`
        : `Me apunté a ${datos.nombre} y ya se juntó el mínimo. Apúntate: ${url}`;
    if (typeof navigator.share === "function") {
      try {
        // El link va dentro del texto: así llega igual en cualquier app.
        await navigator.share({ title: datos.nombre, text: texto });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // canceló
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt("Copia el link de la oferta:", url);
    }
  }

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-hueso"
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
    >
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pt-12 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex size-20 items-center justify-center rounded-full bg-verde/15" aria-hidden>
          <svg viewBox="0 0 24 24" className="size-10 text-verde" fill="none" stroke="currentColor" strokeWidth={3}>
            <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 id={idTitulo} className="mt-6 text-center font-titulo text-3xl font-bold tracking-tight text-tinta">
          ¡Ya estás apuntado!
        </h2>
        <p className="mt-2 text-center text-[0.95rem] leading-relaxed text-tinta/70">
          {apuntado.alcanzoMinimo
            ? "¡Contigo se juntó el mínimo! Revisa la app de tu banco: te va a llegar tu cobro CoDi."
            : `No pagas nada todavía. Si no se juntan ${datos.minimo} antes del ${datos.fecha}, no se cobra a nadie.`}
        </p>

        <div className="mt-8 rounded-3xl bg-white p-5">
          <p className="flex flex-wrap items-baseline gap-x-2 text-tinta">
            <span className="font-titulo text-5xl font-bold tracking-tight">
              {n(apuntado.compromisos)} de {n(apuntado.minimo)}
            </span>
            <span className={`font-titulo text-xl font-semibold ${faltan > 0 ? "text-amber-700" : "text-verde"}`}>
              · {faltan > 0 ? `faltan ${n(faltan)}` : "¡se juntaron!"}
            </span>
          </p>
          <div
            className="mt-4 h-3 w-full overflow-hidden rounded-full bg-tinta/10"
            role="progressbar"
            aria-valuenow={porcentaje}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${n(apuntado.compromisos)} de ${n(apuntado.minimo)} ${datos.plural} para el mínimo`}
          >
            <div
              className={`h-full rounded-full ${faltan > 0 ? "bg-ambar" : "bg-verde"}`}
              style={{ width: `${porcentaje}%` }}
            />
          </div>
        </div>

        <p className="mt-4 text-center text-sm leading-relaxed text-tinta/70">
          {apuntado.alcanzoMinimo
            ? "En tu lugar ves tu cobro y cuánto tiempo te queda para pagar."
            : "Guarda el link de tu lugar: ahí pagas cuando se junte el mínimo."}
        </p>

        <div className="mt-auto flex flex-col gap-3 pt-8">
          <Link
            href={apuntado.ruta}
            className={
              apuntado.alcanzoMinimo
                ? "flex h-14 w-full items-center justify-center rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98]"
                : "flex h-12 w-full items-center justify-center rounded-2xl border border-tinta/15 font-titulo text-base font-semibold text-tinta transition active:scale-[0.98]"
            }
          >
            {apuntado.alcanzoMinimo ? "Ir a pagar" : "Ver mi lugar"}
          </Link>
          <button
            type="button"
            onClick={compartir}
            className="h-14 w-full rounded-2xl bg-violeta font-titulo text-lg font-bold text-white shadow-lg shadow-violeta/30 transition active:scale-[0.98]"
            aria-live="polite"
          >
            {copiado ? "¡Link copiado!" : "Compartir el link"}
          </button>
          <button type="button" onClick={onCerrar} className="h-10 text-sm font-medium text-tinta/60">
            Volver a la oferta
          </button>
        </div>
      </div>
    </div>
  );
}

function HojaEquipo({
  slug,
  precio,
  minutosPago,
  equipo,
  onCerrar,
}: {
  slug: string;
  precio: string;
  minutosPago: number;
  equipo: DatosEquipo;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(apartarEquipo.bind(null, slug), inicialEquipo);
  // Controlados, igual que en HojaApartar: un error no borra lo escrito.
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const [nombreEquipo, setNombreEquipo] = useState(estado.equipo ?? "");
  const [modo, setModo] = useState<ModoPago | null>(estado.modo ?? null);
  const e = estado.errores;

  const opciones: { valor: ModoPago; titulo: string; texto: string }[] = [
    {
      valor: "todo",
      titulo: "Pago todo yo",
      texto: `Un solo cobro de ${equipo.total} por los ${equipo.integrantes} integrantes.`,
    },
    {
      valor: "dividido",
      titulo: "Cada quien paga lo suyo",
      texto: `Tu cobro es solo tu parte: ${precio}. Cada integrante paga la suya con su propio cobro CoDi.`,
    },
  ];

  return (
    <Hoja
      titulo="Aparta para tu equipo"
      texto={`Guardamos el lugar de tu equipo ${minutosPago} minutos para pagar con CoDi.`}
      enviando={enviando}
      onCerrar={onCerrar}
    >
      <form action={accion} noValidate className="mt-5 flex flex-col gap-4">
        <Campo id="equipo" etiqueta="Nombre del equipo" error={e?.equipo}>
          <input
            id="equipo"
            name="equipo"
            value={nombreEquipo}
            onChange={(ev) => setNombreEquipo(ev.target.value)}
            maxLength={40}
            autoComplete="off"
            placeholder="Ej. Los Pumas"
            className={claseInput + bordeError(e?.equipo)}
            aria-invalid={Boolean(e?.equipo)}
          />
        </Campo>

        <Campo id="alias" etiqueta="¿Cómo te llamamos?" ayuda="Tú eres el capitán del equipo." error={e?.alias}>
          <input
            id="alias"
            name="alias"
            value={alias}
            onChange={(ev) => setAlias(ev.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Sofi"
            className={claseInput + bordeError(e?.alias)}
            aria-invalid={Boolean(e?.alias)}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Celular"
          ayuda="A 10 dígitos. Solo lo usamos para tu cobro CoDi; nadie más lo ve."
          error={e?.celular}
        >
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
        </Campo>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-tinta">¿Cómo van a pagar?</legend>
          {opciones.map((o) => (
            <label
              key={o.valor}
              className="flex cursor-pointer items-start gap-3 rounded-xl border border-tinta/15 bg-white p-4 has-[:checked]:border-violeta has-[:checked]:ring-2 has-[:checked]:ring-violeta/30"
            >
              <input
                type="radio"
                name="modo"
                value={o.valor}
                checked={modo === o.valor}
                onChange={() => setModo(o.valor)}
                className="mt-0.5 size-5 shrink-0 accent-violeta"
              />
              <span>
                <span className="block font-titulo text-base font-semibold text-tinta">{o.titulo}</span>
                <span className="mt-0.5 block text-sm leading-relaxed text-tinta/70">{o.texto}</span>
              </span>
            </label>
          ))}
          {e?.modo ? (
            <p className="text-sm text-coral" role="alert">
              {e.modo}
            </p>
          ) : null}
        </fieldset>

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
          {enviando
            ? "Apartando…"
            : modo === "todo"
              ? `Apartar y pagar ${equipo.total}`
              : modo === "dividido"
                ? `Apartar y pagar ${precio}`
                : "Apartar para mi equipo"}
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
    </Hoja>
  );
}

// Hoja inferior (bottom sheet) con fondo que cierra, Escape y scroll bloqueado.
function Hoja({
  titulo,
  texto,
  enviando,
  onCerrar,
  children,
}: {
  titulo: string;
  texto: string;
  enviando: boolean;
  onCerrar: () => void;
  children: React.ReactNode;
}) {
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
      <div className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-hueso px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
        <div className="mx-auto h-1.5 w-10 rounded-full bg-tinta/15" aria-hidden />
        <h2 id={idTitulo} className="mt-4 font-titulo text-2xl font-bold tracking-tight text-tinta">
          {titulo}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-tinta/70">{texto}</p>
        {children}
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
