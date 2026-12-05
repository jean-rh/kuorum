import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { Aviso } from "@/components/ui/aviso";
import { Etiqueta } from "@/components/ui/etiqueta";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Barra, Pagina } from "@/components/ui/pagina";
import { Tarjeta } from "@/components/ui/tarjeta";
import { ApartadosGuardados } from "@/components/apartados/guardados";
import { CompartirAvance } from "@/components/compartir-avance";
import { EscribirOrganizador } from "@/components/escribir-organizador";
import { tieneWhatsapp } from "@/lib/ofertas/contacto";
import { absoluta } from "@/lib/sitio";
import { TEXTO_EJEMPLO, esDemo, esEjemploJurado } from "@/lib/ofertas/demo";
import { linkMapa, textoFechaEvento, textoUbicacion } from "@/lib/ofertas/evento";
import { obtenerOfertaPublica, type OfertaPublica } from "@/lib/ofertas/publica";
import { TEXTOS_TIPO, concordar, formatearPesos as pesos, textosUnidad, type TextosUnidad } from "@/lib/ofertas/textos";
import { cerrarSinMinimo, cerrarYCobrar } from "@/lib/quorum";
import { escalonesDe, precioVigente, siguienteEscalon, type Escalon } from "@/lib/ofertas/escalones";
import { promoverFila } from "@/lib/espera";
import { JsonLd, datosOferta } from "@/lib/seo/json-ld";
import { BotonApartar } from "./boton-apartar";

const ZONA = "America/Mexico_City";

export async function generateMetadata({ params }: PageProps<"/o/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const o = await obtenerOfertaPublica(slug);
  if (!o) return { title: "Oferta no encontrada · Kuorum", robots: { index: false } };

  const u = textosUnidad(o.type, o.group_size);
  const titulo = `${o.name} · Kuorum`;
  const cuandoDonde = [textoFechaEvento(o), textoUbicacion(o)].filter(Boolean).join(" · ");
  const resumen =
    (cuandoDonde ? `${capitalizar(cuandoDonde)}. ` : "") +
    `${pesos(o.unit_price_cents)} por ${u.precioPor}` +
    (o.group_size >= 2 ? `, equipos de ${o.group_size}` : "") +
    `. Aparta y paga con CoDi antes del ${fechaCorta(o.deadline)}.`;
  const descripcion = o.description ? `${recortar(o.description, 150)} · ${resumen}` : resumen;

  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: `/o/${slug}` },
    // La imagen sale de opengraph-image.tsx (nombre, precio y disponibilidad).
    openGraph: { title: o.name, description: descripcion, siteName: "Kuorum", locale: "es_MX", type: "website", url: `/o/${slug}` },
    twitter: { card: "summary_large_image", title: o.name, description: descripcion },
  };
}

export default function OfertaPublicaPage({ params }: PageProps<"/o/[slug]">) {
  return (
    // pb-40: deja lugar al botón fijo de abajo (en computadora va en la columna derecha).
    <Pagina ancho="medio" className="pb-40 lg:pb-16">
      <Suspense fallback={<EsqueletoOferta />}>
        <Oferta params={params} />
      </Suspense>
    </Pagina>
  );
}

function EsqueletoOferta() {
  return (
    <Cargando className="mt-4">
      <Esqueleto className="h-64" />
      <Esqueleto className="h-28" />
      <Esqueleto className="h-24" />
    </Cargando>
  );
}

// Tope del selector "¿Cuántos?": lo que queda, el máximo por persona y el
// máximo de $1,000,000 por cobro CoDi. La base lo vuelve a revisar al apartar.
function maximoPorCompra(o: OfertaPublica): number {
  return Math.max(
    1,
    Math.min(
      o.disponibles ?? 1,
      o.max_per_person ?? Number.POSITIVE_INFINITY,
      Math.floor(100_000_000 / o.unit_price_cents),
    ),
  );
}

async function Oferta({ params }: Pick<PageProps<"/o/[slug]">, "params">) {
  const { slug } = await params;
  const publica = await obtenerOfertaPublica(slug);
  if (!publica) notFound();

  await io();
  // Lista de espera (0032_lista_espera.sql): un lugar que se liberó es primero
  // de quien está formado, así que antes de mostrar disponibles se mueve la fila.
  const dados = publica.group_size === 1 && publica.disponibles ? await promoverFila(publica.id) : 0;
  const o: OfertaPublica =
    dados > 0 && publica.disponibles !== null
      ? { ...publica, disponibles: Math.max(0, publica.disponibles - dados) }
      : publica;
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const vencida = new Date(o.deadline).getTime() <= Date.now();
  // Precio escalonado (0034): el organizador puede cerrar y cobrar antes de la fecha límite.
  const cerrada = vencida || Boolean(o.cierre_cobrado_at);
  const escalones = escalonesDe(o);
  const escalonada = escalones.length > 0;
  // Lo que se muestra; el monto que se cobra lo calcula la base al cerrar.
  const precioActual = o.precio_cierre_cents ?? precioVigente(o.unit_price_cents, escalones, o.juntados ?? 0);
  const agotada = o.disponibles === 0;
  const u = textosUnidad(o.type, o.group_size);
  const enEquipo = o.group_size >= 2;
  // Todo o nada (solo individual): "Me apunto" mientras se junta el mínimo; ya
  // juntado se aparta normal; si pasó la fecha límite sin juntarlo, se canceló.
  const quorum = estadoQuorum(o, cerrada);
  // Como los vencimientos: se calcula al consultar y la base se pone al día aparte.
  if (quorum === "cancelada") after(() => cerrarSinMinimo(o.id));
  // Con escalones, el cobro sale al cierre: si ya pasó la fecha límite y nadie
  // ha cerrado, esta visita cierra y manda los cobros (una sola vez, en la base).
  if (escalonada && o.quorum_reached_at && !o.cierre_cobrado_at && vencida) after(() => cerrarYCobrar(o.id));
  const apuntarse =
    (quorum === "juntando" || quorum === "bajando") && o.min_units !== null && !enEquipo
      ? { nombre: o.name, minimo: numero(o.min_units), fecha: fechaLarga(o.deadline), plural: u.plural, escalonada }
      : undefined;
  // "Escríbele al organizador": solo si la oferta tiene WhatsApp (el número no llega a esta página).
  const conWhatsapp = await tieneWhatsapp(slug);
  const compartir = !cerrada && quorum !== "cancelada";

  return (
    <>
      <JsonLd datos={datosOferta(o, slug, { cerrada, agotada, cancelada: quorum === "cancelada" })} />
      {/* En celular, una sola columna en este orden (max-lg:order-*); desde 1024 px,
          la oferta a la izquierda y a la derecha una tarjeta fija con precio,
          disponibles, marcador y el botón. Las dos columnas son `contents` en celular. */}
      <div className="flex flex-col lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start lg:gap-8 xl:grid-cols-[minmax(0,1fr)_25rem]">
      <div className="max-lg:contents lg:flex lg:flex-col">
      <Tarjeta as="article" tono="destacada" relleno="grande" className="mt-4 overflow-hidden max-lg:order-1 lg:mt-0 lg:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-violeta px-3 py-1 text-xs font-semibold tracking-wide text-white uppercase">
            {TEXTOS_TIPO[o.type]?.nombre ?? "Oferta"}
          </span>
          {o.min_units ? (
            <span className="rounded-full bg-ambar/15 px-3 py-1 text-xs font-semibold text-ambar">Todo o nada</span>
          ) : null}
          {esEjemploJurado(slug) ? (
            <span className="rounded-full bg-hueso px-3 py-1 text-xs font-semibold text-tinta">{TEXTO_EJEMPLO}</span>
          ) : esDemo(slug) ? (
            <span className="rounded-full border border-hueso/20 px-3 py-1 text-xs font-medium text-hueso/70">
              Demostración
            </span>
          ) : null}
        </div>

        <h1 className="mt-4 font-titulo text-[1.75rem] leading-[1.1] font-bold tracking-tight text-balance sm:text-[2rem] lg:text-[2.5rem]">
          {o.name}
        </h1>

        <CuandoYDonde o={o} />

        <p className="mt-3 flex items-center gap-2 text-sm text-hueso/70">
          <span className={`size-2 shrink-0 rounded-full ${cerrada ? "bg-coral" : "bg-verde"}`} aria-hidden />
          {cerrada ? "Cerró el " : o.event_starts_at ? "Aparta antes del " : "Cierra el "}
          {fechaLarga(o.cierre_cobrado_at && o.cierre_cobrado_at < o.deadline ? o.cierre_cobrado_at : o.deadline)}
        </p>

        <div className="mt-6 border-t border-hueso/10 pt-5 lg:hidden">
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums">{pesos(precioActual)}</span>
            <span className="text-base text-hueso/70">por {u.precioPor}</span>
          </p>
          {enEquipo ? (
            <p className="mt-1 text-sm text-hueso/70">
              Equipo de {o.group_size} personas · {pesos(o.unit_price_cents * o.group_size)} por equipo
            </p>
          ) : null}
          {o.max_per_person && !enEquipo ? (
            <p className="mt-1 text-sm text-hueso/70">
              Máximo {numero(o.max_per_person)} {o.max_per_person === 1 ? u.singular : u.plural} por persona
            </p>
          ) : null}
          <p className="mt-3 text-xs font-medium text-hueso/60">Pagas con CoDi desde la app de tu banco</p>
        </div>
      </Tarjeta>

      <div className="max-lg:order-2">
        <ApartadosGuardados slug={slug} />
      </div>

      {enEquipo ? (
        <Aviso tipo="info" grande titulo="Cuando todos pagan, tu equipo entra" className="mt-3 max-lg:order-5">
          Quien aparta es el capitán y elige: pagar todo ({pesos(o.unit_price_cents * o.group_size)}) o que cada
          quien pague su parte ({pesos(o.unit_price_cents)}) desde su celular. El equipo entra cuando se paga
          completo.
        </Aviso>
      ) : null}

      {o.description ? (
        <Tarjeta className="mt-3 max-lg:order-6 lg:p-8">
          <h2 className="font-titulo text-base font-semibold lg:text-lg">Detalles</h2>
          <p className="mt-2 text-[0.95rem] leading-relaxed whitespace-pre-line text-texto/75">{o.description}</p>
        </Tarjeta>
      ) : null}

      <p className="mt-5 text-center text-sm max-lg:order-7 lg:text-left">
        <Link
          href={`/o/${slug}/recuperar`}
          className="inline-flex min-h-11 items-center font-medium text-violeta-texto underline-offset-4 hover:underline"
        >
          ¿Perdiste tu comprobante?
        </Link>
      </p>
      </div>

      <aside
        aria-label="Apartar"
        className="max-lg:contents lg:sticky lg:top-8 lg:rounded-tarjeta lg:border lg:border-borde lg:bg-superficie lg:p-6 lg:shadow-destacada"
      >
        <div className="hidden lg:block">
          <p className="flex flex-wrap items-baseline gap-x-1.5">
            <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums">{pesos(precioActual)}</span>
            <span className="text-base text-texto/60">por {u.precioPor}</span>
          </p>
          {enEquipo ? (
            <p className="mt-1 text-sm text-texto/60">
              Equipo de {o.group_size} personas · {pesos(o.unit_price_cents * o.group_size)} por equipo
            </p>
          ) : null}
          {o.max_per_person && !enEquipo ? (
            <p className="mt-1 text-sm text-texto/60">
              Máximo {numero(o.max_per_person)} {o.max_per_person === 1 ? u.singular : u.plural} por persona
            </p>
          ) : null}
          <p className="mt-2 text-xs font-medium text-texto/60">Pagas con CoDi desde la app de tu banco</p>
        </div>

        {o.disponibles !== null ? (
          <Disponibilidad o={o} u={u} agotada={agotada} className="max-lg:order-3" />
        ) : null}

        {quorum ? (
          <TodoONada
            o={o}
            plural={u.plural}
            estado={quorum}
            escalones={escalones}
            precioActual={precioActual}
            className="max-lg:order-4"
          />
        ) : null}

      <BotonApartar
        estado={quorum === "cancelada" ? "cancelada" : cerrada ? "cerrada" : agotada ? "agotada" : "abierta"}
        slug={slug}
        disponible={!o.min_units || quorum === "alcanzado"}
        precio={pesos(precioActual)}
        minutosPago={o.payment_window_minutes}
        equipo={
          enEquipo ? { integrantes: o.group_size, total: pesos(o.unit_price_cents * o.group_size) } : undefined
        }
        todoONada={apuntarse}
        listaEspera={!enEquipo && !escalonada}
        cantidad={
          enEquipo
            ? undefined
            : {
                maximo: maximoPorCompra(o),
                precioCentavos: precioActual,
                singular: u.singular,
                plural: u.plural,
                femenino: u.femenino,
              }
        }
      />
      {compartir || conWhatsapp ? (
        <div className="mt-3 flex flex-col gap-3 max-lg:order-4 lg:mt-4">
          {compartir ? (
            <CompartirAvance
              datos={{
                nombre: o.name,
                tipo: o.type,
                personasPorEquipo: o.group_size,
                unidades: o.units,
                disponibles: o.disponibles,
                minimo: o.min_units,
                juntados: o.juntados,
                quorumAlcanzado: quorum === "alcanzado" || quorum === "bajando",
                url: absoluta(`/o/${slug}`),
              }}
            />
          ) : null}
          {conWhatsapp ? <EscribirOrganizador slug={slug} /> : null}
        </div>
      ) : null}
      </aside>
      </div>
    </>
  );
}

// Fecha y ubicación del evento (0021_fecha_lugar.sql). Sin datos no muestra nada.
function CuandoYDonde({ o }: { o: OfertaPublica }) {
  const fecha = textoFechaEvento(o);
  const lugar = textoUbicacion(o);
  const mapa = linkMapa(o);
  if (!fecha && !lugar) return null;

  return (
    <ul className="mt-4 flex flex-col gap-2.5 text-[0.95rem] text-hueso">
      {fecha ? (
        <li className="flex items-start gap-2.5">
          <Icono d="M8 2v3M16 2v3M3.5 9h17M5 4.5h14A1.5 1.5 0 0 1 20.5 6v13a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V6A1.5 1.5 0 0 1 5 4.5Z" />
          <span>
            <span className="sr-only">Fecha del evento: </span>
            {capitalizar(fecha)}
          </span>
        </li>
      ) : null}
      {lugar ? (
        <li className="flex items-start gap-2.5">
          <Icono
            d={
              o.location_type === "en_linea"
                ? "M3.5 5h17v11h-17zM8 20h8M12 16v4"
                : "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z"
            }
          />
          <span className="min-w-0">
            <span className="sr-only">Ubicación: </span>
            <span className="block">{lugar}</span>
            {o.location_type === "presencial" && o.venue_address ? (
              <span className="block text-sm text-hueso/70">{o.venue_address}</span>
            ) : null}
            {mapa ? (
              <a
                href={mapa}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-sm font-medium text-hueso underline underline-offset-4"
              >
                Ver en el mapa
              </a>
            ) : null}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

function Icono({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-0.5 size-5 shrink-0 text-hueso/70"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}

const capitalizar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Disponibilidad({
  o,
  u,
  agotada,
  className = "",
}: {
  o: OfertaPublica;
  u: TextosUnidad;
  agotada: boolean;
  className?: string;
}) {
  const disponibles = o.disponibles ?? 0;
  const ocupados = Math.min(100, Math.round(((o.units - disponibles) / o.units) * 100));
  const pocos = !agotada && disponibles <= Math.max(1, Math.ceil(o.units * 0.2));

  return (
    // En la tarjeta fija de computadora va sin marco propio.
    <Tarjeta
      className={`mt-3 lg:mt-5 lg:rounded-none lg:border-0 lg:border-t lg:bg-transparent lg:px-0 lg:pt-5 lg:pb-0 lg:shadow-none ${className}`}
    >
      <div className="flex items-end justify-between gap-3">
        <p className="min-w-0">
          <span className="font-titulo text-3xl font-bold tracking-tight tabular-nums">{numero(disponibles)}</span>
          <span className="text-base text-texto/60">
            {" "}
            de {numero(o.units)} {u.plural} disponibles
          </span>
        </p>
        {agotada ? (
          <Etiqueta tono="coral">Agotado</Etiqueta>
        ) : pocos ? (
          <Etiqueta tono="ambar">¡Quedan {concordar(u, "pocos")}!</Etiqueta>
        ) : null}
      </div>
      <Barra porcentaje={ocupados} color={agotada ? "bg-coral" : "bg-violeta"} etiqueta={`${ocupados}% apartado`} />
    </Tarjeta>
  );
}

// "bajando": precio escalonado, ya se juntó el mínimo y sigue abierta (la gente
// se sigue apuntando y el precio puede bajar; el cobro sale al cierre).
type EstadoQuorum = "juntando" | "bajando" | "alcanzado" | "cancelada";

function estadoQuorum(o: OfertaPublica, cerrada: boolean): EstadoQuorum | null {
  if (!o.min_units) return null;
  if (o.quorum_reached_at) return escalonesDe(o).length > 0 && !cerrada ? "bajando" : "alcanzado";
  return cerrada ? "cancelada" : "juntando";
}

function TodoONada({
  o,
  plural,
  estado,
  escalones,
  precioActual,
  className = "",
}: {
  o: OfertaPublica;
  plural: string;
  estado: EstadoQuorum;
  escalones: readonly Escalon[];
  precioActual: number;
  className?: string;
}) {
  const minimo = o.min_units ?? 0;
  const escalonada = escalones.length > 0;

  if (estado === "alcanzado") {
    return (
      <Aviso tipo="exito" grande antetitulo="Todo o nada" titulo="¡Se juntó el mínimo! Revisa la app de tu banco" className={`mt-3 lg:mt-5 ${className}`} role="status">
        Si te apuntaste, te llegó un cobro CoDi al celular que nos diste
        {escalonada ? <> con el precio alcanzado ({pesos(precioActual)} por cada uno)</> : null}. Tienes{" "}
        {minutos(o.quorum_payment_minutes)} para pagarlo; si no, tu lugar se libera para alguien más.
      </Aviso>
    );
  }

  if (estado === "bajando") {
    const juntados = o.juntados ?? 0;
    const siguiente = siguienteEscalon(escalones, juntados);
    return (
      <Aviso tipo="exito" grande antetitulo="Todo o nada · precio escalonado" titulo="¡Ya se juntó el mínimo! Va" className={`mt-3 lg:mt-5 ${className}`}>
        <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-texto">
          <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">{numero(juntados)}</span>
          <span className="text-base text-texto/70">{plural} apuntados</span>
        </p>
        <p className="mt-2 text-texto">
          Precio actual: <strong className="tabular-nums">{pesos(precioActual)}</strong>
          {siguiente ? (
            <>
              {" · "}
              <strong className="text-verde-texto">
                {numero(siguiente.faltan)} más y baja a {pesos(siguiente.escalon.precioCentavos)} para todos
              </strong>
            </>
          ) : (
            " · ya es el precio más bajo"
          )}
        </p>
        <Escalones o={o} escalones={escalones} juntados={juntados} />
        <p className="mt-3 text-texto/75">Los cobros se envían al cierre, con el precio alcanzado.</p>
      </Aviso>
    );
  }

  if (estado === "cancelada") {
    return (
      <Aviso tipo="error" grande antetitulo="Todo o nada" titulo="Cancelada: no se juntó el mínimo" className={`mt-3 lg:mt-5 ${className}`} role="status">
        Hacían falta {numero(minimo)} {plural} antes de la fecha límite. No se le cobró a nadie.
      </Aviso>
    );
  }

  const juntados = o.juntados;
  const faltan = juntados === null ? null : Math.max(0, minimo - juntados);
  const porcentaje = juntados === null ? 0 : (juntados / minimo) * 100;

  return (
    <Aviso tipo="advertencia" grande antetitulo="Todo o nada" className={`mt-3 lg:mt-5 ${className}`}>
      {juntados !== null ? (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-2 text-texto">
            <span className="font-titulo text-4xl font-bold tracking-tight tabular-nums sm:text-5xl">
              {numero(juntados)} de {numero(minimo)}
            </span>
            <span className="font-titulo text-xl font-semibold text-ambar-texto">· faltan {numero(faltan ?? 0)}</span>
          </p>
          <Barra
            porcentaje={porcentaje}
            color="bg-ambar"
            etiqueta={`${numero(juntados)} de ${numero(minimo)} ${plural} para el mínimo`}
          />
        </>
      ) : (
        <p className="mt-1 font-titulo text-2xl font-bold tracking-tight text-texto">
          Mínimo: {numero(minimo)} {plural}
        </p>
      )}
      {escalonada ? <Escalones o={o} escalones={escalones} juntados={juntados ?? 0} /> : null}
      <p className="mt-3 text-texto/75">
        Si no se juntan {numero(minimo)} {plural} antes de la fecha límite, no se cobra a nadie.
        {escalonada ? " Los cobros se envían al cierre, con el precio alcanzado." : null}
      </p>
    </Aviso>
  );
}

// Lista de precios: el base al llegar al mínimo y cada escalón, con el alcanzado marcado.
function Escalones({ o, escalones, juntados }: { o: OfertaPublica; escalones: readonly Escalon[]; juntados: number }) {
  const filas = [{ unidades: o.min_units ?? 0, precioCentavos: o.unit_price_cents }, ...escalones];
  const vigente = precioVigente(o.unit_price_cents, escalones, juntados);
  const alcanzado = (o.min_units ?? 0) <= juntados;
  return (
    <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Precios por escalón">
      {filas.map((f, i) => {
        const actual = alcanzado && f.precioCentavos === vigente;
        return (
          <li key={f.unidades} className={`flex justify-between gap-3 ${actual ? "font-semibold text-texto" : "text-texto/70"}`}>
            <span>
              {i === 0 ? "Al llegar al mínimo" : "Si llegamos a"} ({numero(f.unidades)})
              {actual ? <span className="sr-only"> (precio actual)</span> : null}
            </span>
            <span className="tabular-nums">
              {actual ? "✓ " : ""}
              {pesos(f.precioCentavos)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const minutos = (n: number) =>
  n % 60 === 0 ? `${n / 60} ${n === 60 ? "hora" : "horas"}` : `${numero(n)} minutos`;

const numero = (n: number) => n.toLocaleString("es-MX");

function fechaLarga(iso: string) {
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    timeZone: ZONA,
  }).format(new Date(iso));
}

function fechaCorta(iso: string) {
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: ZONA }).format(new Date(iso));
}

function recortar(texto: string, max: number) {
  const limpio = texto.replace(/\s+/g, " ").trim();
  return limpio.length <= max ? limpio : `${limpio.slice(0, max - 1).trimEnd()}…`;
}
