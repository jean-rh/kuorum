"use client";

import { createContext, useActionState, useContext, useState, type ReactNode } from "react";
import type { Quien } from "@/lib/apartados/esquema";
import type { EquipoPublico, PlazaPublica } from "@/lib/apartados/estado";
import { cubrirPlaza, type EstadoCubrir } from "./acciones";

// Estado del equipo compartido en la pantalla: lo pinta el servidor y lo
// actualiza la consulta cada 2 s de Esperando (una sola consulta para la
// cuenta regresiva y la barra). Solo muestra: el servidor decide quién pagó.

type Valor = { equipo: EquipoPublico; publicar: (equipo: EquipoPublico) => void };

const Contexto = createContext<Valor | null>(null);

export function EquipoEnVivo({ inicial, children }: { inicial: EquipoPublico; children: ReactNode }) {
  const [equipo, setEquipo] = useState(inicial);
  // Si el servidor vuelve a pintar la página (router.refresh), manda lo suyo.
  const [previo, setPrevio] = useState(inicial);
  if (inicial !== previo) {
    setPrevio(inicial);
    setEquipo(inicial);
  }
  return <Contexto value={{ equipo, publicar: setEquipo }}>{children}</Contexto>;
}

// Para Esperando: si está dentro de un equipo, le pasa lo que recibe.
export function usePublicarEquipo(): ((equipo: EquipoPublico) => void) | null {
  return useContext(Contexto)?.publicar ?? null;
}

const TEXTO_ESTADO = { libre: "falta unirse", unido: "se unió, falta que pague", pagado: "ya pagó" } as const;

const CLASE_ESTADO = {
  libre: "border-2 border-dashed border-tinta/20 bg-tinta/5 text-tinta/40",
  unido: "border-2 border-ambar bg-ambar/15 text-amber-800",
  pagado: "border-2 border-verde bg-verde text-white",
} as const;

function textoCubre(plaza: PlazaPublica): string | null {
  if (!plaza.cubre) return null;
  return plaza.cubre.pagado ? `Cubierto por ${plaza.cubre.alias}` : `${plaza.cubre.alias} la va a cubrir`;
}

function Plaza({ plaza, numero }: { plaza: PlazaPublica; numero: number }) {
  const cubre = textoCubre(plaza);
  const etiqueta = `Plaza ${numero}${plaza.capitan ? ", capitán" : ""}${plaza.iniciales ? ` (${plaza.iniciales})` : ""}: ${TEXTO_ESTADO[plaza.estado]}${cubre ? `. ${cubre}` : ""}`;
  return (
    <li
      aria-label={etiqueta}
      title={etiqueta}
      className={`relative flex size-12 items-center justify-center rounded-full font-titulo text-sm font-bold transition-colors duration-500 motion-reduce:transition-none ${CLASE_ESTADO[plaza.estado]}`}
    >
      <span aria-hidden>{plaza.iniciales ?? (plaza.estado === "pagado" ? "✓" : "")}</span>
      {plaza.capitan ? (
        <span
          aria-hidden
          className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-violeta text-[0.6rem] font-bold text-white ring-2 ring-white"
        >
          C
        </span>
      ) : null}
    </li>
  );
}

// "Yo te cubro" junto a una plaza pendiente. El servidor revisa que quien lo
// toca ya haya pagado y aparta la plaza con bloqueo: si alguien más ganó, lo
// dice aquí.
function BotonCubrir({ quien, numero, libre }: { quien: Quien; numero: number; libre: boolean }) {
  const [estado, accion, enviando] = useActionState<EstadoCubrir, FormData>(
    cubrirPlaza.bind(null, quien, numero, libre, null),
    {},
  );
  return (
    <form action={accion} className="contents">
      <button
        type="submit"
        disabled={enviando}
        className="h-9 shrink-0 rounded-xl bg-violeta px-3 font-titulo text-sm font-semibold text-white transition active:scale-[0.97] disabled:opacity-60 motion-reduce:transition-none"
      >
        {enviando ? "Apartando…" : "Yo te cubro"}
      </button>
      {estado.error ? (
        <p className="basis-full text-xs text-coral" role="alert">
          {estado.error}
        </p>
      ) : null}
    </form>
  );
}

// Lista bajo la barra: quién cubre cada plaza y, para quien ya pagó, el botón
// "Yo te cubro" junto a cada plaza pendiente (sin unirse o sin pagar).
function Coberturas({ plazas, cubrir }: { plazas: PlazaPublica[]; cubrir?: Quien }) {
  const filas = plazas
    .map((plaza, i) => ({ plaza, numero: i + 1 }))
    .filter(({ plaza }) => plaza.cubre || (cubrir && plaza.estado !== "pagado"));
  if (filas.length === 0) return null;

  return (
    <ul className="mt-4 flex flex-col divide-y divide-tinta/5 rounded-2xl border border-tinta/10" aria-label="Plazas por cubrir">
      {filas.map(({ plaza, numero }) => {
        const quienEs = plaza.capitan ? "Capitán" : plaza.iniciales ? plaza.iniciales : `Plaza ${numero}`;
        const cubre = textoCubre(plaza);
        return (
          <li key={numero} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-tinta">
                {quienEs}
                {plaza.capitan && plaza.iniciales ? ` (${plaza.iniciales})` : ""}
              </p>
              <p className={`truncate text-xs ${plaza.cubre?.pagado ? "font-semibold text-green-700" : "text-tinta/60"}`}>
                {cubre ?? (plaza.estado === "libre" ? "Falta unirse" : "Falta pagar")}
              </p>
            </div>
            {cubrir && plaza.estado !== "pagado" && !plaza.cubre ? (
              <BotonCubrir quien={cubrir} numero={numero} libre={plaza.estado === "libre"} />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

// `cubrir`: solo si quien ve la pantalla ya pagó y el equipo sigue abierto.
export function BarraQuorum({ cubrir }: { cubrir?: Quien } = {}) {
  const valor = useContext(Contexto);
  if (!valor) return null;
  const { equipo } = valor;
  const faltan = equipo.esperados - equipo.pagadas;
  const porUnirse = equipo.plazas.filter((p) => p.estado === "libre").length;

  const resumen =
    equipo.modo === "todo"
      ? faltan === 0
        ? `${equipo.esperados} de ${equipo.esperados} pagados · ¡completo!`
        : `El capitán paga los ${equipo.esperados} lugares · falta su pago`
      : `${equipo.pagadas} de ${equipo.esperados} pagaron · ${faltan === 0 ? "¡completo!" : `falta${faltan === 1 ? "" : "n"} ${faltan}`}`;

  return (
    <div className="mt-4">
      <ul className="flex flex-wrap gap-2.5" aria-label="Quórum del equipo">
        {equipo.plazas.map((p, i) => (
          <Plaza key={i} plaza={p} numero={i + 1} />
        ))}
      </ul>
      <p className="mt-3 font-titulo text-base font-semibold text-tinta" role="status" aria-live="polite">
        {resumen}
      </p>
      {equipo.modo === "dividido" && porUnirse > 0 ? (
        <p className="mt-0.5 text-xs text-tinta/60">
          {porUnirse === 1 ? "1 lugar sigue sin unirse" : `${porUnirse} lugares siguen sin unirse`}
        </p>
      ) : null}
      {equipo.modo === "dividido" ? <Coberturas plazas={equipo.plazas} cubrir={cubrir} /> : null}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-tinta/60" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border border-dashed border-tinta/30 bg-tinta/5" />
          Falta unirse
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-ambar" />
          Falta pagar
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-verde" />
          Pagó
        </li>
      </ul>
    </div>
  );
}

// "Invitar a mi equipo": menú de compartir del celular; si no existe, copia el
// link. Se esconde solo cuando ya no quedan plazas libres.
export function InvitarEquipo({
  ruta,
  equipo,
  oferta,
  soyCapitan,
}: {
  ruta: string;
  equipo: string;
  oferta: string;
  soyCapitan: boolean;
}) {
  const valor = useContext(Contexto);
  const [copiado, setCopiado] = useState(false);
  if (valor && !valor.equipo.plazas.some((p) => p.estado === "libre")) return null;

  async function invitar() {
    const url = `${window.location.origin}${ruta}`;
    const texto = soyCapitan
      ? `Ya aparté lugar para ${equipo} en ${oferta}. Entra y paga tu parte: ${url}`
      : `Ya estoy en ${equipo} para ${oferta}. Entra y paga tu parte: ${url}`;
    if (typeof navigator.share === "function") {
      try {
        // El link va dentro del texto: así llega igual en cualquier app.
        await navigator.share({ title: equipo, text: texto });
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
      window.prompt("Copia el link de invitación:", url);
    }
  }

  return (
    <div className="mt-4 rounded-2xl bg-violeta/5 p-4">
      <p className="text-xs leading-relaxed text-tinta/60">
        Cada quien entra con el link, pone su propio celular y paga su parte con CoDi.
      </p>
      <button
        type="button"
        onClick={invitar}
        className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-violeta font-titulo text-base font-semibold text-white shadow-lg shadow-violeta/25 transition active:scale-[0.98] motion-reduce:transition-none"
      >
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span aria-live="polite">{copiado ? "¡Link copiado!" : "Invitar a mi equipo"}</span>
      </button>
    </div>
  );
}
