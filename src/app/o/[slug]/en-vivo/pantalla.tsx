"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SvgQr } from "@/components/qr-ampliable";
import { Logo } from "@/components/logo";
import { concordar, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import type { EnVivo } from "@/lib/panel/tipos";
import type { QrSvg } from "@/lib/qr";
import { Confeti } from "./confeti";

const CADA_MS = 3000;

type Logro = "minimo" | "agotada";

type Bloqueo = { release: () => Promise<void> };
type ConWakeLock = Navigator & { wakeLock?: { request: (tipo: "screen") => Promise<Bloqueo> } };

const SIN_DATOS: EnVivo = { confirmados: 0, juntados: null, disponibles: null, quorumAlcanzado: false, personas: [] };

// Pantalla grande para proyectar: siempre oscura (fondo Tinta), se vuelve a
// pedir cada 3 s a /api/panel/[oferta]/en-vivo (solo el dueño recibe
// respuesta). Solo muestra lo que dice la base: alias y conteos.
export function PantallaGrande({
  ofertaId,
  nombre,
  tipo,
  personasPorEquipo,
  unidades,
  minimo,
  url,
  qr,
  inicial,
}: {
  ofertaId: string;
  nombre: string;
  tipo: TipoOferta;
  personasPorEquipo: number;
  unidades: number;
  minimo: number | null;
  url: string;
  qr: QrSvg;
  inicial: EnVivo | null;
}) {
  const [datos, setDatos] = useState<EnVivo>(inicial ?? SIN_DATOS);
  const [sinConexion, setSinConexion] = useState(inicial === null);
  const [celebracion, setCelebracion] = useState<{ logro: Logro; vez: number } | null>(null);
  const ultimo = useRef(datos);

  const consultar = useCallback(async () => {
    try {
      const r = await fetch(`/api/panel/${ofertaId}/en-vivo`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const nuevo = (await r.json()) as EnVivo;
      const antes = ultimo.current;
      ultimo.current = nuevo;
      setDatos(nuevo);
      setSinConexion(false);
      // Celebra solo el cambio que se vio en pantalla, no lo que ya estaba.
      if (antes.confirmados < unidades && nuevo.confirmados >= unidades) {
        setCelebracion((c) => ({ logro: "agotada", vez: (c?.vez ?? 0) + 1 }));
      } else if (minimo !== null && !antes.quorumAlcanzado && nuevo.quorumAlcanzado) {
        setCelebracion((c) => ({ logro: "minimo", vez: (c?.vez ?? 0) + 1 }));
      }
    } catch {
      setSinConexion(true);
    }
  }, [ofertaId, unidades, minimo]);

  useEffect(() => {
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") void consultar();
    }, CADA_MS);
    return () => clearInterval(intervalo);
  }, [consultar]);

  // Que la pantalla no se apague mientras se proyecta (si el navegador deja).
  useEffect(() => {
    let bloqueo: Bloqueo | null = null;
    let activo = true;
    const pedir = async () => {
      try {
        const wl = (navigator as ConWakeLock).wakeLock;
        if (!wl || document.visibilityState !== "visible") return;
        const nuevo = await wl.request("screen");
        if (activo) bloqueo = nuevo;
        else void nuevo.release();
      } catch {
        // Sin permiso o sin Wake Lock: no pasa nada.
      }
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") {
        void pedir();
        void consultar();
      }
    };
    void pedir();
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      activo = false;
      document.removeEventListener("visibilitychange", alVolver);
      void bloqueo?.release().catch(() => {});
    };
  }, [consultar]);

  const u = textosUnidad(tipo, personasPorEquipo);
  const esEquipo = personasPorEquipo >= 2;
  const juntando = minimo !== null && !datos.quorumAlcanzado;
  const valor = juntando ? (datos.juntados ?? datos.personas.length) : datos.confirmados;
  const meta = juntando ? minimo : unidades;
  const porcentaje = meta > 0 ? Math.min(100, (valor / meta) * 100) : 0;
  const agotada = datos.confirmados >= unidades;
  const faltan = Math.max(0, meta - valor);

  const subtitulo = juntando
    ? `${faltan === 1 ? "Falta 1" : `Faltan ${faltan.toLocaleString("es-MX")}`} para que se arme · nadie paga hasta entonces`
    : `${u.plural} ${concordar(u, "confirmados")}${
        !agotada && datos.disponibles !== null
          ? ` · ${datos.disponibles === 1 ? "queda 1" : `quedan ${datos.disponibles.toLocaleString("es-MX")}`}`
          : ""
      }`;

  const textoLogro = agotada
    ? `¡Se ${unidades === 1 ? "agotó" : "agotaron"} ${concordar(u, unidades === 1 ? "el" : "los")} ${unidades === 1 ? u.singular : u.plural}!`
    : minimo !== null && datos.quorumAlcanzado
      ? "¡Se juntó el mínimo!"
      : null;

  const tituloLista = juntando ? "Ya se apuntaron" : esEquipo ? "Equipos completos" : "Ya confirmaron";

  return (
    <main className="relative flex min-h-dvh flex-col gap-6 overflow-hidden bg-tinta p-6 text-hueso lg:gap-10 lg:p-12">
      <header className="flex items-center justify-between gap-4">
        <Logo tono="oscuro" className="h-8 w-auto lg:h-12" />
        <div className="flex items-center gap-3">
          <p className="flex items-center gap-2 text-sm text-hueso/70 lg:text-base">
            <span
              aria-hidden
              className={`size-2.5 rounded-full ${sinConexion ? "bg-coral" : "bg-verde motion-safe:animate-pulse"}`}
            />
            {sinConexion ? "Sin conexión, reintentando" : "En vivo"}
          </p>
          <BotonPantallaCompleta />
          <a
            href={`/panel/${ofertaId}`}
            className="inline-flex h-11 items-center rounded-boton px-3 text-sm font-medium text-hueso/70 hover:bg-white/10 hover:text-hueso"
          >
            Salir
          </a>
        </div>
      </header>

      <div className="grid flex-1 gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-12">
        <div className="flex min-w-0 flex-col gap-6 lg:gap-10">
          <h1 className="font-titulo text-4xl leading-tight font-bold tracking-tight text-balance md:text-6xl xl:text-7xl">
            {nombre}
          </h1>

          <section aria-label="Avance">
            <p className="font-titulo text-[clamp(4.5rem,13vw,12rem)] leading-none font-bold tabular-nums">
              {valor.toLocaleString("es-MX")}
              <span className="text-hueso/60"> de {meta.toLocaleString("es-MX")}</span>
            </p>
            <div
              className="mt-5 h-6 w-full overflow-hidden rounded-full bg-white/15 lg:mt-8 lg:h-10"
              role="progressbar"
              aria-valuenow={Math.round(porcentaje)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${valor} de ${meta}`}
            >
              <div
                className={`h-full rounded-full motion-safe:transition-[width] motion-safe:duration-700 ${
                  porcentaje >= 100 ? "bg-verde" : "bg-violeta"
                }`}
                style={{ width: `${porcentaje}%` }}
              />
            </div>
            <p className="mt-3 text-xl text-hueso/80 first-letter:uppercase lg:mt-5 lg:text-3xl">{subtitulo}</p>
          </section>

          {/* Región ya presente desde el inicio para anunciar la celebración. */}
          <div role="status" aria-live="polite">
            {textoLogro ? (
              <p
                key={textoLogro}
                className="inline-block rounded-tarjeta bg-verde px-6 py-3 font-titulo text-3xl font-bold text-tinta motion-safe:animate-entra lg:text-5xl"
              >
                {textoLogro}
              </p>
            ) : null}
          </div>

          <section aria-labelledby="titulo-lista" className="min-h-0">
            <h2 id="titulo-lista" className="text-lg font-medium text-hueso/70 lg:text-2xl">
              {tituloLista}
            </h2>
            {datos.personas.length === 0 ? (
              <p className="mt-3 text-2xl text-hueso/60 lg:text-3xl">
                {juntando ? "Sé la primera persona en apuntarte." : "Escanea el QR y sé de los primeros."}
              </p>
            ) : (
              <ul className="mt-4 flex max-h-[40vh] flex-wrap gap-3 overflow-hidden lg:gap-4">
                {datos.personas.map((p) => (
                  <li
                    key={p.id}
                    className="max-w-full truncate rounded-full bg-white/10 px-5 py-2 text-2xl font-semibold motion-safe:animate-entra lg:px-6 lg:py-3 lg:text-4xl"
                  >
                    {p.nombre}
                    {p.cantidad > 1 ? <span className="font-normal text-hueso/70"> × {p.cantidad}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* El QR, en la esquina de abajo a la derecha. Negro sobre blanco. */}
        <aside className="flex flex-col items-center gap-3 self-end justify-self-center rounded-tarjeta bg-white p-5 text-tinta shadow-destacada lg:justify-self-end">
          <div className="size-[min(60vw,16rem)] lg:size-[min(32vh,20rem)]">
            <SvgQr qr={qr} etiqueta={`Código QR de ${url}`} />
          </div>
          <p className="font-titulo text-xl font-bold lg:text-2xl">Aparta desde tu celular</p>
          <p className="max-w-[20rem] truncate text-sm text-tinta/70 lg:text-base">{url.replace(/^https?:\/\//, "")}</p>
        </aside>
      </div>

      {celebracion ? (
        <Confeti key={celebracion.vez} onTerminar={() => setCelebracion(null)} />
      ) : null}
    </main>
  );
}

// "Pantalla completa" (requestFullscreen necesita un clic). Se oculta mientras
// la pantalla ya está completa; Esc la cierra.
function BotonPantallaCompleta() {
  const [completa, setCompleta] = useState(false);
  const [disponible, setDisponible] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- depende del navegador, no existe en el servidor
    setDisponible(Boolean(document.documentElement.requestFullscreen));
    const alCambiar = () => setCompleta(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", alCambiar);
    return () => document.removeEventListener("fullscreenchange", alCambiar);
  }, []);
  if (!disponible || completa) return null;
  return (
    <button
      type="button"
      onClick={() => void document.documentElement.requestFullscreen().catch(() => {})}
      className="inline-flex h-11 items-center gap-2 rounded-boton border border-white/25 px-4 text-sm font-semibold text-hueso hover:bg-white/10"
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Pantalla completa
    </button>
  );
}
