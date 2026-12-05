"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { AceptarAlContinuar } from "@/components/legal";
import { Aviso } from "@/components/ui/aviso";
import { Boton, claseBoton } from "@/components/ui/boton";
import { Campo, Entrada, MensajeError } from "@/components/ui/campo";
import { useEnfocarError } from "@/components/ui/enfocar-error";
import { Barra } from "@/components/ui/pagina";
import { Tarjeta } from "@/components/ui/tarjeta";
import type { ModoPago } from "@/lib/apartados/esquema";
import { concordar, formatearPesos } from "@/lib/ofertas/textos";
import {
  apartarEquipo,
  apartarLugar,
  apuntarse,
  unirseAListaEspera,
  type EstadoApartar,
  type EstadoEspera,
  type EstadoApartarEquipo,
  type EstadoApuntarse,
} from "./acciones";
import { CampoTrampa } from "@/components/ui/campo-trampa";

type Estado = "abierta" | "cerrada" | "agotada" | "cancelada";

const BLOQUEADO: Record<Exclude<Estado, "abierta">, string> = {
  cerrada: "Esta oferta ya cerró",
  cancelada: "No se juntó el mínimo",
  agotada: "Agotado",
};

// En celular, barra fija abajo; desde 1024 px va dentro de la tarjeta fija de
// la columna derecha de la oferta.
const BARRA =
  "fixed inset-x-0 bottom-0 z-10 border-t border-borde bg-fondo/90 backdrop-blur-md lg:static lg:z-auto lg:mt-6 lg:border-0 lg:bg-transparent lg:backdrop-blur-none";
const BARRA_INTERIOR =
  "mx-auto w-full max-w-md px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:max-w-none lg:p-0";

const inicial: EstadoApartar = {};
const inicialEquipo: EstadoApartarEquipo = {};
const inicialApuntarse: EstadoApuntarse = {};
const inicialEspera: EstadoEspera = {};

// Datos de una oferta por equipos, ya formateados en el servidor (solo se muestran).
export type DatosEquipo = { integrantes: number; total: string };

// Todo o nada todavía sin alcanzar el mínimo (ya formateado en el servidor).
// `escalonada`: con precio escalonado el cobro no sale al juntarse el mínimo
// sino al cierre, con el precio alcanzado (0034_precio_escalonado.sql).
export type DatosTodoONada = { nombre: string; minimo: string; fecha: string; plural: string; escalonada?: boolean };

// Cantidad por compra (no en equipos). `maximo` sale del servidor: lo que queda,
// el máximo por persona y el tope de $1,000,000 por cobro. Solo es para la
// interfaz: apartar_lugar y comprometerse lo vuelven a revisar.
export type DatosCantidad = { maximo: number; precioCentavos: number; singular: string; plural: string; femenino: boolean };

type Apuntado = NonNullable<EstadoApuntarse["apuntado"]>;

export function BotonApartar({
  estado,
  slug,
  disponible,
  precio,
  minutosPago,
  equipo,
  todoONada,
  cantidad,
  listaEspera = false,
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
  cantidad?: DatosCantidad;
  // Ofertas individuales: si está agotada, "Avísame si se libera un lugar".
  listaEspera?: boolean;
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
    const explicacion = todoONada.escalonada
      ? `No pagas nada hasta el cierre. Los cobros se envían al cierre, con el precio alcanzado; si no se juntan ${todoONada.minimo} antes del ${todoONada.fecha}, no se cobra a nadie.`
      : `No pagas nada hasta que se junten ${todoONada.minimo}. Si no se juntan antes del ${todoONada.fecha}, no se cobra a nadie.`;
    return (
      <>
        <div className={BARRA}>
          <div className={BARRA_INTERIOR}>
            <Boton
              disabled={bloqueado && !apuntado}
              variante={bloqueado && !apuntado ? "secundario" : "principal"}
              tamano="grande"
              ancho
              onClick={() => (apuntado ? setVerApuntado(true) : setAbierto(true))}
            >
              {apuntado ? "Compartir el link" : bloqueado ? BLOQUEADO[estado] : "Me apunto"}
            </Boton>
            <p className="mt-2 text-center text-xs leading-snug text-texto/60">
              {apuntado ? "Ya estás apuntado. Entre más compartan, más rápido se junta." : bloqueado ? null : explicacion}
            </p>
          </div>
        </div>

        {abierto && !bloqueado && !apuntado ? (
          <HojaApuntarse
            slug={slug}
            explicacion={explicacion}
            cantidad={cantidad}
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

  if (estado === "agotada" && listaEspera && disponible) {
    const unLugar = cantidad ? `${cantidad.femenino ? "una" : "un"} ${cantidad.singular}` : "un lugar";
    return (
      <>
        <div className={BARRA}>
          <div className={BARRA_INTERIOR}>
            <Boton tamano="grande" ancho onClick={() => setAbierto(true)}>
              Avísame si se libera {unLugar}
            </Boton>
            <p className="mt-2 text-center text-xs leading-snug text-texto/60">
              Está agotado. Fórmate y, si alguien no paga, te toca a ti.
            </p>
          </div>
        </div>

        {abierto ? <HojaEspera slug={slug} precio={precio} unLugar={unLugar} onCerrar={() => setAbierto(false)} /> : null}
      </>
    );
  }

  return (
    <>
      <div className={BARRA}>
        <div className={BARRA_INTERIOR}>
          <Boton
            disabled={bloqueado}
            variante={bloqueado ? "secundario" : "principal"}
            tamano="grande"
            ancho
            onClick={() => (disponible ? setAbierto(true) : setPronto(true))}
          >
            {bloqueado ? BLOQUEADO[estado] : pronto ? "Muy pronto" : equipo ? "Apartar para mi equipo" : "Apartar"}
          </Boton>
          <p className="mt-2 min-h-4 text-center text-xs text-texto/60 lg:min-h-0" aria-live="polite">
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
          cantidad={cantidad}
          onCerrar={() => setAbierto(false)}
        />
      ) : null}
    </>
  );
}

// "¿Cuántos?": flechas − / + o el teclado. Entero de 1 al máximo.
function SelectorCantidad({
  datos,
  valor,
  onCambiar,
  error,
}: {
  datos: DatosCantidad;
  valor: string;
  onCambiar: (v: string) => void;
  error?: string;
}) {
  const n = leerCantidad(valor);
  const cambiar = (delta: number) => onCambiar(String(Math.min(datos.maximo, Math.max(1, (n ?? 1) + delta))));
  const total = n && n <= datos.maximo ? formatearPesos(datos.precioCentavos * n) : null;
  const boton =
    "flex size-12 shrink-0 items-center justify-center rounded-campo border border-borde bg-superficie text-2xl font-semibold text-texto transition active:scale-95 disabled:opacity-40 motion-reduce:transition-none";

  return (
    <Campo
      id="cantidad"
      etiqueta={concordar(datos, "¿Cuántos?")}
      ayuda={
        total
          ? `${n} ${n === 1 ? datos.singular : datos.plural} · Total ${total}. Máximo ${datos.maximo.toLocaleString("es-MX")}.`
          : `De 1 a ${datos.maximo.toLocaleString("es-MX")}.`
      }
      error={error}
    >
      <div className="flex items-center gap-2">
        <button type="button" className={boton} onClick={() => cambiar(-1)} disabled={!n || n <= 1} aria-label={`${concordar(datos, "Uno")} menos`}>
          −
        </button>
        <Entrada
          id="cantidad"
          name="cantidad"
          type="number"
          inputMode="numeric"
          step={1}
          min={1}
          max={datos.maximo}
          value={valor}
          onChange={(e) => onCambiar(e.target.value)}
          onKeyDown={(e) => {
            // Flechas: siempre dentro del rango, aunque el campo esté vacío.
            if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              cambiar(e.key === "ArrowUp" ? 1 : -1);
            }
          }}
          className="text-center text-lg font-semibold tabular-nums"
          error={error}
        />
        <button
          type="button"
          className={boton}
          onClick={() => cambiar(1)}
          disabled={n !== null && n >= datos.maximo}
          aria-label={`${concordar(datos, "Uno")} más`}
        >
          +
        </button>
      </div>
    </Campo>
  );
}

function leerCantidad(texto: string): number | null {
  const n = Number(texto);
  return /^\d+$/.test(texto.trim()) && Number.isInteger(n) && n >= 1 ? n : null;
}

// Total para el botón de enviar: solo se muestra; el monto lo calcula la base.
function totalCantidad(datos: DatosCantidad | undefined, valor: string): string | null {
  const n = leerCantidad(valor);
  return datos && n && n > 1 && n <= datos.maximo ? formatearPesos(datos.precioCentavos * n) : null;
}

function HojaApartar({
  slug,
  precio,
  minutosPago,
  cantidad,
  onCerrar,
}: {
  slug: string;
  precio: string;
  minutosPago: number;
  cantidad?: DatosCantidad;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(apartarLugar.bind(null, slug), inicial);
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
  // Controlados: React reinicia los formularios tras una action y no queremos
  // que la persona tenga que reescribir todo si hubo un error.
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const [cuantos, setCuantos] = useState(estado.cantidad ?? "1");
  const total = totalCantidad(cantidad, cuantos) ?? precio;
  const varios = cantidad !== undefined && cantidad.maximo > 1;

  return (
    <Hoja
      titulo={varios ? `Aparta tus ${cantidad.plural}` : `Aparta tu ${cantidad?.singular ?? "lugar"}`}
      texto={
        varios
          ? `Te ${concordar(cantidad, "los")} guardamos ${minutosPago} minutos para que pagues con CoDi. Un solo cobro por todo.`
          : `${cantidad ? concordar(cantidad, "Lo") : "Lo"} guardamos ${minutosPago} minutos para que pagues ${precio} con CoDi.`
      }
      enviando={enviando}
      onCerrar={onCerrar}
    >
      <form ref={formulario} action={accion} noValidate className="mt-5 flex flex-col gap-4">
        <CampoTrampa />
        <Campo id="alias" etiqueta="¿Cómo te llamamos?" error={estado.errores?.alias}>
          <Entrada
            id="alias"
            name="alias"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Sofi"
            error={estado.errores?.alias}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Celular"
          ayuda="A 10 dígitos. Solo lo usamos para tu cobro CoDi; nadie más lo ve."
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

        {cantidad && cantidad.maximo > 1 ? (
          <SelectorCantidad datos={cantidad} valor={cuantos} onCambiar={setCuantos} error={estado.errores?.cantidad} />
        ) : (
          <input type="hidden" name="cantidad" value="1" />
        )}

        {estado.errorGeneral ? (
          <Aviso tipo="error">{estado.errorGeneral}</Aviso>
        ) : null}

        <Boton type="submit" disabled={enviando} tamano="grande" ancho className="mt-1">
          {enviando ? "Apartando…" : `Apartar por ${total}`}
        </Boton>
        <AceptarAlContinuar />
        <Boton variante="texto" onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Boton>
      </form>
    </Hoja>
  );
}

// Lista de espera: alias y celular. No se cobra nada al formarse; al tocarle
// lugar, la persona lo ve en su pantalla y solo paga si toca "Pagar".
function HojaEspera({
  slug,
  precio,
  unLugar,
  onCerrar,
}: {
  slug: string;
  precio: string;
  unLugar: string;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(unirseAListaEspera.bind(null, slug), inicialEspera);
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");

  return (
    <Hoja
      titulo="Avísame si se libera"
      texto={`Te formamos en la fila sin cobrarte nada. Si se libera ${unLugar}, te toca en orden de llegada: lo ves en tu pantalla de la fila y tienes 10 minutos para tocar “Pagar” (${precio}) con CoDi.`}
      enviando={enviando}
      onCerrar={onCerrar}
    >
      <form ref={formulario} action={accion} noValidate className="mt-5 flex flex-col gap-4">
        <CampoTrampa />
        <Campo id="alias" etiqueta="¿Cómo te llamamos?" error={estado.errores?.alias}>
          <Entrada
            id="alias"
            name="alias"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Sofi"
            error={estado.errores?.alias}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Celular"
          ayuda="A 10 dígitos. Solo lo usamos para tu cobro CoDi si te toca lugar; nadie más lo ve."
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
          {enviando ? "Formándote…" : "Formarme en la fila"}
        </Boton>
        <AceptarAlContinuar />
        <Boton variante="texto" onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Boton>
      </form>
    </Hoja>
  );
}

function HojaApuntarse({
  slug,
  explicacion,
  cantidad,
  onApuntado,
  onCerrar,
}: {
  slug: string;
  explicacion: string;
  cantidad?: DatosCantidad;
  onApuntado: (a: Apuntado) => void;
  onCerrar: () => void;
}) {
  const [estado, accion, enviando] = useActionState(apuntarse.bind(null, slug), inicialApuntarse);
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
  const [alias, setAlias] = useState(estado.alias ?? "");
  const [celular, setCelular] = useState("");
  const [cuantos, setCuantos] = useState(estado.cantidad ?? "1");

  useEffect(() => {
    if (estado.apuntado) onApuntado(estado.apuntado);
  }, [estado.apuntado, onApuntado]);

  return (
    <Hoja titulo="Apúntate" texto={explicacion} enviando={enviando} onCerrar={onCerrar}>
      <form ref={formulario} action={accion} noValidate className="mt-5 flex flex-col gap-4">
        <CampoTrampa />
        <Campo id="alias" etiqueta="¿Cómo te llamamos?" error={estado.errores?.alias}>
          <Entrada
            id="alias"
            name="alias"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Sofi"
            error={estado.errores?.alias}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Celular"
          ayuda="A 10 dígitos. Ahí te llega el cobro CoDi solo si se junta el mínimo; nadie más lo ve."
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

        {cantidad && cantidad.maximo > 1 ? (
          <SelectorCantidad datos={cantidad} valor={cuantos} onCambiar={setCuantos} error={estado.errores?.cantidad} />
        ) : (
          <input type="hidden" name="cantidad" value="1" />
        )}

        {estado.errorGeneral ? (
          <Aviso tipo="error">{estado.errorGeneral}</Aviso>
        ) : null}

        <Boton type="submit" disabled={enviando} tamano="grande" ancho className="mt-1">
          {enviando ? "Apuntándote…" : "Me apunto"}
        </Boton>
        <AceptarAlContinuar />
        <Boton variante="texto" onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Boton>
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
  const pantalla = useFocoAlAbrir<HTMLDivElement>();
  const faltan = Math.max(0, apuntado.minimo - apuntado.compromisos);
  // Con escalones nadie recibe cobro al juntarse el mínimo: llega al cierre.
  const cobroYa = apuntado.alcanzoMinimo && !datos.escalonada;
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
      ref={pantalla}
      tabIndex={-1}
      className="fixed inset-0 z-30 flex flex-col overflow-y-auto bg-fondo focus:outline-none"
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
        <h2 id={idTitulo} className="mt-6 text-center font-titulo text-3xl font-bold tracking-tight text-texto">
          ¡Ya estás apuntado!
        </h2>
        <p className="mt-2 text-center text-[0.95rem] leading-relaxed text-texto/70">
          {cobroYa
            ? "¡Contigo se juntó el mínimo! Revisa la app de tu banco: te va a llegar tu cobro CoDi."
            : datos.escalonada
              ? "No pagas nada todavía. Los cobros se envían al cierre, con el precio alcanzado: entre más se junten, más baja."
              : `No pagas nada todavía. Si no se juntan ${datos.minimo} antes del ${datos.fecha}, no se cobra a nadie.`}
        </p>

        <Tarjeta as="div" className="mt-8">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
              {n(apuntado.compromisos)} de {n(apuntado.minimo)}
            </span>
            <span className={`font-titulo text-xl font-semibold ${faltan > 0 ? "text-ambar-texto" : "text-verde-texto"}`}>
              · {faltan > 0 ? `faltan ${n(faltan)}` : "¡se juntaron!"}
            </span>
          </p>
          <Barra
            porcentaje={porcentaje}
            color={faltan > 0 ? "bg-ambar" : "bg-verde"}
            className="mt-4 h-3"
            etiqueta={`${n(apuntado.compromisos)} de ${n(apuntado.minimo)} ${datos.plural} para el mínimo`}
          />
        </Tarjeta>

        <p className="mt-4 text-center text-sm leading-relaxed text-texto/70">
          {cobroYa
            ? "En tu lugar ves tu cobro y cuánto tiempo te queda para pagar."
            : datos.escalonada
              ? "Guarda el link de tu lugar: ahí pagas cuando cierre."
              : "Guarda el link de tu lugar: ahí pagas cuando se junte el mínimo."}
        </p>

        <div className="mt-auto flex flex-col gap-3 pt-8">
          <Link
            href={apuntado.ruta}
            className={claseBoton(
              cobroYa ? { tamano: "grande", ancho: true } : { variante: "secundario", ancho: true },
            )}
          >
            {cobroYa ? "Ir a pagar" : "Ver mi lugar"}
          </Link>
          <Boton
            onClick={compartir}
            variante={cobroYa ? "secundario" : "principal"}
            tamano={cobroYa ? "normal" : "grande"}
            ancho
            aria-live="polite"
          >
            {copiado ? "¡Link copiado!" : "Compartir el link"}
          </Boton>
          <Boton variante="texto" onClick={onCerrar}>
            Volver a la oferta
          </Boton>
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
  const formulario = useEnfocarError<HTMLFormElement>(estado.errores);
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
      <form ref={formulario} action={accion} noValidate className="mt-5 flex flex-col gap-4">
        <CampoTrampa />
        <Campo id="equipo" etiqueta="Nombre del equipo" error={e?.equipo}>
          <Entrada
            id="equipo"
            name="equipo"
            value={nombreEquipo}
            onChange={(ev) => setNombreEquipo(ev.target.value)}
            maxLength={40}
            autoComplete="off"
            placeholder="Ej. Los Pumas"
            error={e?.equipo}
          />
        </Campo>

        <Campo id="alias" etiqueta="¿Cómo te llamamos?" ayuda="Tú eres el capitán del equipo." error={e?.alias}>
          <Entrada
            id="alias"
            name="alias"
            value={alias}
            onChange={(ev) => setAlias(ev.target.value)}
            maxLength={40}
            autoComplete="given-name"
            placeholder="Ej. Sofi"
            error={e?.alias}
          />
        </Campo>

        <Campo
          id="celular"
          etiqueta="Celular"
          ayuda="A 10 dígitos. Solo lo usamos para tu cobro CoDi; nadie más lo ve."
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

        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={e?.modo ? "modo-nota" : undefined}
        >
          <legend className="mb-1.5 text-sm font-medium text-texto">¿Cómo van a pagar?</legend>
          {opciones.map((o) => (
            <label
              key={o.valor}
              className="flex cursor-pointer items-start gap-3 rounded-campo border border-borde bg-superficie p-4 has-[:checked]:border-violeta has-[:checked]:ring-2 has-[:checked]:ring-violeta/30"
            >
              <input
                type="radio"
                name="modo"
                value={o.valor}
                checked={modo === o.valor}
                onChange={() => setModo(o.valor)}
                aria-describedby={e?.modo ? "modo-nota" : undefined}
                className="mt-0.5 size-5 shrink-0 accent-violeta"
              />
              <span>
                <span className="block font-titulo text-base font-semibold text-texto">{o.titulo}</span>
                <span className="mt-0.5 block text-sm leading-relaxed text-texto/70">{o.texto}</span>
              </span>
            </label>
          ))}
          {e?.modo ? <MensajeError id="modo-nota">{e.modo}</MensajeError> : null}
        </fieldset>

        {estado.errorGeneral ? (
          <Aviso tipo="error">{estado.errorGeneral}</Aviso>
        ) : null}

        <Boton type="submit" disabled={enviando} tamano="grande" ancho className="mt-1">
          {enviando
            ? "Apartando…"
            : modo === "todo"
              ? `Apartar y pagar ${equipo.total}`
              : modo === "dividido"
                ? `Apartar y pagar ${precio}`
                : "Apartar para mi equipo"}
        </Boton>
        <AceptarAlContinuar />
        <Boton variante="texto" onClick={onCerrar} disabled={enviando}>
          Cancelar
        </Boton>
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
  const panel = useFocoAlAbrir<HTMLDivElement>();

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
    <div className="fixed inset-0 z-20 flex items-end justify-center lg:items-center lg:p-8" role="dialog" aria-modal="true" aria-labelledby={idTitulo}>
      <button
        type="button"
        aria-label="Cerrar"
        onClick={() => !enviando && onCerrar()}
        className="absolute inset-0 bg-tinta/60 backdrop-blur-[2px]"
      />
      <div
        ref={panel}
        tabIndex={-1}
        className="relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-tarjeta bg-fondo px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-hoja dark:border-t dark:border-borde lg:max-h-[88dvh] lg:rounded-tarjeta lg:px-7 lg:pt-7 lg:pb-7 lg:dark:border focus:outline-none"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-texto/15 lg:hidden" aria-hidden />
        <h2 id={idTitulo} className="mt-4 font-titulo text-2xl font-bold tracking-tight text-texto lg:mt-0">
          {titulo}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-texto/70">{texto}</p>
        {children}
      </div>
    </div>
  );
}

// Diálogos: al abrir, el foco entra (el lector de pantalla lee el título y el
// teclado sigue desde ahí); al cerrar, regresa a donde estaba.
function useFocoAlAbrir<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus({ preventScroll: true });
    return () => anterior?.focus({ preventScroll: true });
  }, []);
  return ref;
}
