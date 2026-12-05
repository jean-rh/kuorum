import { Logo } from "@/components/logo";
import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { obtenerOfertaPublica, type OfertaPublica } from "@/lib/ofertas/publica";
import { TEXTOS_TIPO, textosUnidad } from "@/lib/ofertas/textos";
import { cerrarSinMinimo } from "@/lib/quorum";
import { BotonApartar } from "./boton-apartar";

const ZONA = "America/Mexico_City";

export async function generateMetadata({ params }: PageProps<"/o/[slug]">): Promise<Metadata> {
  const o = await obtenerOfertaPublica((await params).slug);
  if (!o) return { title: "Oferta no encontrada · Kuorum", robots: { index: false } };

  const u = textosUnidad(o.type, o.group_size);
  const titulo = `${o.name} · Kuorum`;
  const resumen =
    `${pesos(o.unit_price_cents)} por ${u.precioPor}` +
    (o.group_size >= 2 ? `, equipos de ${o.group_size}` : "") +
    `. Aparta y paga con CoDi antes del ${fechaCorta(o.deadline)}.`;
  const descripcion = o.description ? `${recortar(o.description, 150)} · ${resumen}` : resumen;

  return {
    title: titulo,
    description: descripcion,
    openGraph: { title: o.name, description: descripcion, siteName: "Kuorum", locale: "es_MX", type: "website" },
    twitter: { card: "summary", title: o.name, description: descripcion },
  };
}

export default function OfertaPublicaPage({ params }: PageProps<"/o/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-40">
      <Logo className="mx-1 h-5 w-auto self-start" />
      <Suspense fallback={<Esqueleto />}>
        <Oferta params={params} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-4 flex flex-col gap-3" aria-hidden>
      <div className="h-64 animate-pulse rounded-3xl bg-tinta/10" />
      <div className="h-28 animate-pulse rounded-3xl bg-tinta/5" />
      <div className="h-24 animate-pulse rounded-3xl bg-tinta/5" />
    </div>
  );
}

async function Oferta({ params }: Pick<PageProps<"/o/[slug]">, "params">) {
  const { slug } = await params;
  const o = await obtenerOfertaPublica(slug);
  if (!o) notFound();

  await io();
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const cerrada = new Date(o.deadline).getTime() <= Date.now();
  const agotada = o.disponibles === 0;
  const u = textosUnidad(o.type, o.group_size);
  const enEquipo = o.group_size >= 2;
  // Todo o nada (solo individual): "Me apunto" mientras se junta el mínimo; ya
  // juntado se aparta normal; si pasó la fecha límite sin juntarlo, se canceló.
  const quorum = estadoQuorum(o, cerrada);
  // Como los vencimientos: se calcula al consultar y la base se pone al día aparte.
  if (quorum === "cancelada") after(() => cerrarSinMinimo(o.id));
  const apuntarse =
    quorum === "juntando" && o.min_units !== null && !enEquipo
      ? { nombre: o.name, minimo: numero(o.min_units), fecha: fechaLarga(o.deadline), plural: u.plural }
      : undefined;

  return (
    <>
      <article className="mt-4 overflow-hidden rounded-3xl bg-tinta p-6 text-hueso shadow-xl shadow-violeta/10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-violeta px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
            {TEXTOS_TIPO[o.type]?.nombre ?? "Oferta"}
          </span>
          {o.min_units ? (
            <span className="rounded-full bg-ambar/15 px-3 py-1 text-xs font-semibold text-ambar">Todo o nada</span>
          ) : null}
        </div>

        <h1 className="mt-4 font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight text-balance">{o.name}</h1>

        <p className="mt-3 flex items-center gap-2 text-sm text-hueso/70">
          <span className={`size-2 shrink-0 rounded-full ${cerrada ? "bg-coral" : "bg-verde"}`} aria-hidden />
          {cerrada ? "Cerró el " : "Cierra el "}
          {fechaLarga(o.deadline)}
        </p>

        <div className="mt-6 border-t border-hueso/10 pt-5">
          <p className="flex items-baseline gap-1.5">
            <span className="font-titulo text-4xl font-bold tracking-tight">{pesos(o.unit_price_cents)}</span>
            <span className="text-base text-hueso/60">por {u.precioPor}</span>
          </p>
          {enEquipo ? (
            <p className="mt-1 text-sm text-hueso/70">
              Equipo de {o.group_size} personas · {pesos(o.unit_price_cents * o.group_size)} por equipo
            </p>
          ) : null}
          <p className="mt-3 text-xs font-medium text-hueso/50">Pago seguro con CoDi desde la app de tu banco</p>
        </div>
      </article>

      {o.disponibles !== null ? <Disponibilidad o={o} plural={u.plural} agotada={agotada} /> : null}

      {quorum ? <TodoONada o={o} plural={u.plural} estado={quorum} /> : null}

      {enEquipo ? (
        <section className="mt-3 rounded-3xl border border-violeta/15 bg-violeta/5 p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">Cuando todos pagan, tu equipo entra</h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            Quien aparta es el capitán y elige: pagar todo ({pesos(o.unit_price_cents * o.group_size)}) o que cada
            integrante pague su parte ({pesos(o.unit_price_cents)}) con su propio cobro CoDi. El lugar del equipo
            queda confirmado cuando se paga completo.
          </p>
        </section>
      ) : null}

      {o.description ? (
        <section className="mt-3 rounded-3xl bg-white p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">Detalles</h2>
          <p className="mt-2 whitespace-pre-line text-[0.95rem] leading-relaxed text-tinta/75">{o.description}</p>
        </section>
      ) : null}

      <BotonApartar
        estado={quorum === "cancelada" ? "cancelada" : cerrada ? "cerrada" : agotada ? "agotada" : "abierta"}
        slug={slug}
        disponible={!o.min_units || quorum === "alcanzado"}
        precio={pesos(o.unit_price_cents)}
        minutosPago={o.payment_window_minutes}
        equipo={
          enEquipo ? { integrantes: o.group_size, total: pesos(o.unit_price_cents * o.group_size) } : undefined
        }
        todoONada={apuntarse}
      />
    </>
  );
}

function Disponibilidad({ o, plural, agotada }: { o: OfertaPublica; plural: string; agotada: boolean }) {
  const disponibles = o.disponibles ?? 0;
  const ocupados = Math.min(100, Math.round(((o.units - disponibles) / o.units) * 100));
  const pocos = !agotada && disponibles <= Math.max(1, Math.ceil(o.units * 0.2));

  return (
    <section className="mt-3 rounded-3xl bg-white p-5">
      <div className="flex items-end justify-between gap-3">
        <p className="text-tinta">
          <span className="font-titulo text-3xl font-bold tracking-tight">{numero(disponibles)}</span>
          <span className="text-base text-tinta/60">
            {" "}
            de {numero(o.units)} {plural} disponibles
          </span>
        </p>
        {agotada ? (
          <Etiqueta clase="bg-coral/10 text-coral">Agotado</Etiqueta>
        ) : pocos ? (
          <Etiqueta clase="bg-ambar/15 text-amber-700">¡Quedan pocos!</Etiqueta>
        ) : null}
      </div>
      <Barra porcentaje={ocupados} clase={agotada ? "bg-coral" : "bg-violeta"} etiqueta={`${ocupados}% apartado`} />
    </section>
  );
}

type EstadoQuorum = "juntando" | "alcanzado" | "cancelada";

function estadoQuorum(o: OfertaPublica, cerrada: boolean): EstadoQuorum | null {
  if (!o.min_units) return null;
  if (o.quorum_reached_at) return "alcanzado";
  return cerrada ? "cancelada" : "juntando";
}

function TodoONada({ o, plural, estado }: { o: OfertaPublica; plural: string; estado: EstadoQuorum }) {
  const minimo = o.min_units ?? 0;

  if (estado === "alcanzado") {
    return (
      <section className="mt-3 rounded-3xl border border-verde/30 bg-verde/10 p-5" role="status">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-green-700">Todo o nada</h2>
        <p className="mt-2 font-titulo text-2xl font-bold leading-tight tracking-tight text-tinta">
          ¡Se juntó el mínimo! Revisa la app de tu banco
        </p>
        <p className="mt-2 text-sm leading-relaxed text-tinta/70">
          Si te apuntaste, te llegó un cobro CoDi al celular que nos diste. Tienes{" "}
          {minutos(o.quorum_payment_minutes)} para pagarlo; si no, tu lugar se libera para alguien más.
        </p>
      </section>
    );
  }

  if (estado === "cancelada") {
    return (
      <section className="mt-3 rounded-3xl border border-coral/30 bg-coral/10 p-5" role="status">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-coral">Todo o nada</h2>
        <p className="mt-2 font-titulo text-2xl font-bold leading-tight tracking-tight text-tinta">
          Cancelada: no se juntó el mínimo
        </p>
        <p className="mt-2 text-sm leading-relaxed text-tinta/70">
          Hacían falta {numero(minimo)} {plural} antes de la fecha límite. No se le cobró a nadie.
        </p>
      </section>
    );
  }

  const juntados = o.juntados;
  const faltan = juntados === null ? null : Math.max(0, minimo - juntados);
  const porcentaje = juntados === null ? 0 : Math.min(100, Math.round((juntados / minimo) * 100));

  return (
    <section className="mt-3 rounded-3xl border border-ambar/30 bg-ambar/10 p-5">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-tinta/60">Todo o nada</h2>
      {juntados !== null ? (
        <>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2 text-tinta">
            <span className="font-titulo text-5xl font-bold tracking-tight">
              {numero(juntados)} de {numero(minimo)}
            </span>
            <span className="font-titulo text-xl font-semibold text-amber-700">· faltan {numero(faltan ?? 0)}</span>
          </p>
          <Barra
            porcentaje={porcentaje}
            clase="bg-ambar"
            etiqueta={`${numero(juntados)} de ${numero(minimo)} ${plural} para el mínimo`}
          />
        </>
      ) : (
        <p className="mt-2 font-titulo text-2xl font-bold tracking-tight text-tinta">
          Mínimo: {numero(minimo)} {plural}
        </p>
      )}
      <p className="mt-3 text-sm leading-relaxed text-tinta/70">
        Si no se juntan {numero(minimo)} {plural} antes de la fecha límite, no se cobra a nadie.
      </p>
    </section>
  );
}

const minutos = (n: number) =>
  n % 60 === 0 ? `${n / 60} ${n === 60 ? "hora" : "horas"}` : `${numero(n)} minutos`;

function Barra({ porcentaje, clase, etiqueta }: { porcentaje: number; clase: string; etiqueta: string }) {
  return (
    <div
      className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-tinta/10"
      role="progressbar"
      aria-valuenow={porcentaje}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={etiqueta}
    >
      <div className={`h-full rounded-full ${clase}`} style={{ width: `${porcentaje}%` }} />
    </div>
  );
}

function Etiqueta({ clase, children }: { clase: string; children: React.ReactNode }) {
  return <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${clase}`}>{children}</span>;
}

function pesos(centavos: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: centavos % 100 === 0 ? 0 : 2,
  }).format(centavos / 100);
}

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
