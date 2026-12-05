"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { TiempoRestante } from "@/app/e/[token]/tiempo-restante";
import { Aviso } from "@/components/ui/aviso";
import { Boton, claseBoton } from "@/components/ui/boton";
import { Tarjeta, TarjetaEstado } from "@/components/ui/tarjeta";
import type { EstadoEspera } from "@/lib/espera";
import { pagarDesdeLaFila, type EstadoPagarEspera } from "./acciones";

const CADA_MS = 3000;
const inicialPagar: EstadoPagarEspera = {};

// Pantalla de quien está en la lista de espera. Consulta su estado cada 3 s
// (consultar también mueve la fila en la base): en cuanto le toca un lugar lo ve
// aquí, con su cuenta regresiva y el botón "Pagar". Solo muestra: el cobro se
// crea únicamente al tocar "Pagar" y lo confirma el webhook de pey.
export function Fila({
  slug,
  token,
  inicial,
  precio,
  unidad,
  minutos,
}: {
  slug: string;
  token: string;
  inicial: EstadoEspera;
  precio: string | null;
  // "un lugar", "una pieza"…
  unidad: string;
  minutos: number;
}) {
  const router = useRouter();
  const [espera, setEspera] = useState(inicial);
  const [sinConexion, setSinConexion] = useState(false);

  const consultar = useCallback(async () => {
    try {
      const r = await fetch(`/api/espera/${token}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const nueva = (await r.json()) as EstadoEspera;
      setEspera(nueva);
      setSinConexion(false);
      if (nueva.estado === "cobro" && nueva.rutaApartado) router.replace(nueva.rutaApartado);
    } catch {
      setSinConexion(true);
    }
  }, [token, router]);

  const final = espera.estado === "vencido" || espera.estado === "cerrada" || espera.estado === "fuera";
  useEffect(() => {
    if (final) return;
    const intervalo = setInterval(() => void consultar(), CADA_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void consultar();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [consultar, final]);

  // Al tocarle lugar: vibra (si se puede) y el foco va al título para que el
  // lector de pantalla lo lea.
  const titulo = useRef<HTMLHeadingElement>(null);
  const anterior = useRef(inicial.estado);
  useEffect(() => {
    if (anterior.current !== "con_lugar" && espera.estado === "con_lugar") {
      navigator.vibrate?.(200);
      titulo.current?.focus();
    }
    anterior.current = espera.estado;
  }, [espera.estado]);

  // Región que existe desde el principio para anunciar los cambios de lugar.
  const anuncio =
    espera.estado === "esperando" && espera.lugar !== null
      ? `Vas en el lugar ${espera.lugar} de la fila.`
      : espera.estado === "con_lugar"
        ? `¡Se liberó ${unidad} para ti! Tienes ${minutos} minutos para pagar.`
        : "";

  return (
    <>
      <p role="status" className="sr-only">
        {anuncio}
      </p>

      {espera.estado === "esperando" ? (
        <EnLaFila espera={espera} unidad={unidad} minutos={minutos} />
      ) : espera.estado === "con_lugar" && espera.vence ? (
        <ConLugar
          slug={slug}
          token={token}
          espera={espera}
          vence={espera.vence}
          precio={precio}
          unidad={unidad}
          titulo={titulo}
        />
      ) : espera.estado === "cerrada" ? (
        <TarjetaEstado tono="coral" titulo="La oferta cerró">
          No se liberó ningún lugar antes de la fecha límite. No se te cobró nada.
        </TarjetaEstado>
      ) : espera.estado === "fuera" ? (
        <TarjetaEstado tono="ambar" titulo="Ya tienes el máximo por persona">
          Con este celular ya compraste lo más que se puede en esta oferta, así que salimos de la fila. No se te
          cobró nada más.
        </TarjetaEstado>
      ) : espera.estado === "vencido" ? (
        <TarjetaEstado tono="coral" titulo="Se acabó tu tiempo">
          No tocaste “Pagar” a tiempo y el lugar pasó a la siguiente persona de la fila. No se te cobró nada. Si
          todavía quieres, puedes volver a formarte.
        </TarjetaEstado>
      ) : (
        <TarjetaEstado tono="destacada" titulo="Abriendo tu cobro…" />
      )}

      {sinConexion && !final ? (
        <Aviso tipo="advertencia" className="mt-3" role="status">
          No pudimos actualizar. Lo que ves puede no estar al día; seguimos intentando.
        </Aviso>
      ) : null}

      <Link
        href={`/o/${slug}`}
        className={claseBoton({ variante: "secundario", ancho: true, className: "mt-6" })}
      >
        {espera.estado === "vencido" ? "Volver a formarme" : "Volver a la oferta"}
      </Link>
    </>
  );
}

function EnLaFila({ espera, unidad, minutos }: { espera: EstadoEspera; unidad: string; minutos: number }) {
  const delante = espera.lugar !== null ? espera.lugar - 1 : null;
  return (
    <>
      <Tarjeta tono="destacada" relleno="grande" className="mt-4">
        <p className="text-sm font-medium text-hueso/70">Estás en la fila, {espera.alias}</p>
        <p className="mt-2 flex items-baseline gap-2">
          <span className="font-titulo text-6xl font-bold tracking-tight tabular-nums">
            {espera.lugar !== null ? `#${espera.lugar.toLocaleString("es-MX")}` : "—"}
          </span>
          <span className="text-base text-hueso/70">
            de {espera.enFila.toLocaleString("es-MX")} {espera.enFila === 1 ? "persona" : "personas"}
          </span>
        </p>
        <p className="mt-3 text-sm text-hueso/80">
          {delante === 0
            ? `Eres la siguiente persona: en cuanto se libere ${unidad}, es para ti.`
            : delante !== null
              ? `${delante.toLocaleString("es-MX")} ${delante === 1 ? "persona va" : "personas van"} antes que tú.`
              : null}
        </p>
        <p className="mt-4 flex items-center gap-2 text-xs text-hueso/70">
          <span className="size-2 rounded-full bg-verde motion-safe:animate-pulse" aria-hidden />
          Esta página se actualiza sola
        </p>
      </Tarjeta>

      <Aviso tipo="info" grande titulo="Deja esta página abierta" className="mt-3">
        Cuando te toque, aquí aparece el botón “Pagar” y tienes {minutos} minutos para tocarlo y pagar con CoDi. Si
        no tienes la página abierta, el lugar pasa a la siguiente persona cuando se acaben. No te cobramos nada
        hasta que toques “Pagar”.
      </Aviso>
    </>
  );
}

function ConLugar({
  slug,
  token,
  espera,
  vence,
  precio,
  unidad,
  titulo,
}: {
  slug: string;
  token: string;
  espera: EstadoEspera;
  vence: string;
  precio: string | null;
  unidad: string;
  titulo: React.RefObject<HTMLHeadingElement | null>;
}) {
  const [estado, accion, enviando] = useActionState(pagarDesdeLaFila.bind(null, slug, token), inicialPagar);
  return (
    <>
      <Tarjeta tono="destacada" relleno="grande" className="mt-4 motion-safe:animate-entra" aria-labelledby="titulo-te-toco">
        <span className="rounded-full bg-verde px-3 py-1 text-xs font-semibold text-tinta">¡Te tocó!</span>
        <h1
          id="titulo-te-toco"
          ref={titulo}
          tabIndex={-1}
          className="mt-3 font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance focus:outline-none sm:text-[2rem]"
        >
          {espera.alias}, se liberó {unidad} para ti
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-hueso/80">
          Toca “Pagar” y te mandamos el cobro CoDi{precio ? ` por ${precio}` : ""}. Si no pagas antes de que se
          acabe el tiempo, pasa a la siguiente persona de la fila.
        </p>
        <p className="mt-4 flex items-baseline gap-2">
          <span className="text-sm text-hueso/70">Quedan</span>
          <TiempoRestante venceEn={vence} />
        </p>
        <form action={accion} className="mt-5">
          <Boton type="submit" disabled={enviando} tamano="grande" ancho variante="principal">
            {enviando ? "Generando tu cobro…" : precio ? `Pagar ${precio}` : "Pagar"}
          </Boton>
        </form>
      </Tarjeta>
      {estado.error ? (
        <Aviso tipo="error" className="mt-3">
          {estado.error}
        </Aviso>
      ) : null}
    </>
  );
}
