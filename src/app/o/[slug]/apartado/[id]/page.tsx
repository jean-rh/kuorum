import { Logo } from "@/components/logo";
import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { esquemaIdReservacion, esquemaSlug, ultimos4 } from "@/lib/apartados/esquema";
import { rutaApartado } from "@/lib/cobros";
import { qrComprobante } from "@/lib/comprobante";
import { cerrarSinMinimo, cobrarApartado } from "@/lib/quorum";
import { createAdminClient } from "@/lib/supabase/admin";
import { Confirmado } from "./confirmado";
import { Esperando } from "./esperando";
import { EsperandoMinimo } from "./esperando-minimo";
import { PagoTardio } from "./pago-tardio";
import { Estado, Pago, VolverALaOferta, pesos, type Cobro } from "./pago";

export const metadata: Metadata = {
  title: "Tu lugar · Kuorum",
  robots: { index: false, follow: false },
};

const ZONA = "America/Mexico_City";

// La página es dinámica: Apartado llama a io() dentro de <Suspense>, así que todo
// lo que lee (la reservación y la hora) se calcula en cada petición.
export default function ApartadoPage({ params }: PageProps<"/o/[slug]/apartado/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <Logo className="mx-1 h-5 w-auto self-start" />
      <Suspense fallback={<Esqueleto />}>
        <Apartado params={params} />
      </Suspense>
    </main>
  );
}

function Esqueleto() {
  return (
    <div className="mt-4 flex flex-col gap-3" aria-hidden>
      <div className="h-56 animate-pulse rounded-3xl bg-tinta/10" />
      <div className="h-40 animate-pulse rounded-3xl bg-tinta/5" />
    </div>
  );
}

type Fila = {
  id: string;
  kind: "individual" | "grupo";
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  created_at: string;
  cobro_por_generar: boolean;
  offer: {
    id: string;
    slug: string;
    name: string;
    deadline: string;
    min_units: number | null;
    quorum_reached_at: string | null;
  } | null;
  members: { alias: string; phone: string; share_cents: number; payment_status: string; charges: Cobro[] }[];
};

// Lee con service_role (reservations y members no son públicas) y saca de aquí
// solo lo que se puede mostrar: alias, últimos 4 del celular y montos.
async function Apartado({ params }: Pick<PageProps<"/o/[slug]/apartado/[id]">, "params">) {
  const crudos = await params;
  const slug = esquemaSlug.safeParse(crudos.slug);
  const id = esquemaIdReservacion.safeParse(crudos.id);
  if (!slug.success || !id.success) notFound();

  await io();
  const leer = () =>
    createAdminClient()
      .from("reservations")
      .select(
        "id, kind, status, expires_at, created_at, cobro_por_generar, offer:offers(id, slug, name, deadline, min_units, quorum_reached_at), members(alias, phone, share_cents, payment_status, charges!charges_member_id_fkey(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at))",
      )
      .eq("id", id.data)
      .maybeSingle<Fila>();
  let { data, error } = await leer();

  // Todo o nada: el cobro push del quórum falló (o no se ha creado). Se reintenta
  // aquí, al abrir la persona su link; cobrarApartado lo reclama, así que no se
  // duplica con la pasada que corre después del quórum.
  if (data?.status === "apartado" && data.cobro_por_generar && data.offer?.slug === slug.data) {
    if (await cobrarApartado(data.id)) ({ data, error } = await leer());
  }

  if (error) console.error("[apartado] No se pudo leer la reservación", error.code, error.message);
  if (!data || data.offer?.slug !== slug.data || data.members.length === 0) notFound();
  // Los equipos tienen su propia pantalla.
  if (data.kind === "grupo") redirect(rutaApartado(slug.data, data.id, "grupo"));

  const integrante = data.members[0];
  const vista = {
    alias: integrante.alias,
    celular4: ultimos4(integrante.phone),
    monto: pesos(data.members.reduce((total, m) => total + m.share_cents, 0)),
    oferta: data.offer.name,
  };
  const cobro =
    integrante.charges
      .filter((c) => c.status === "pendiente")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();

  // Todo o nada sin mínimo: la fecha límite pasó y nadie recibió cobro.
  const sinMinimo =
    data.offer.min_units !== null &&
    !data.offer.quorum_reached_at &&
    (data.status === "comprometido" || data.status === "cancelado") &&
    new Date(data.offer.deadline).getTime() <= ahora;
  if (sinMinimo) {
    const ofertaId = data.offer.id;
    const minimo = (data.offer.min_units ?? 0).toLocaleString("es-MX");
    if (data.status === "comprometido") after(() => cerrarSinMinimo(ofertaId));
    return (
      <>
        <Estado
          clase="bg-coral text-white shadow-coral/20"
          titulo="Cancelada: no se juntó el mínimo"
          texto={`No se juntaron ${minimo} antes de la fecha límite, así que ${data.offer.name} no va. No se te cobró nada.`}
        />
        <VolverALaOferta slug={slug.data} />
      </>
    );
  }

  if (data.status === "comprometido") {
    return (
      <>
        <Estado
          clase="bg-tinta text-hueso shadow-violeta/10"
          titulo={`¡Listo, ${vista.alias}! Estás apuntado`}
          texto={`Todavía no pagas nada. Cuando se junte el mínimo te llega un cobro CoDi de ${vista.monto} al celular •• •••• ${vista.celular4} y aquí ves cuánto tiempo tienes para pagarlo. Si no se junta antes del ${new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(new Date(data.offer.deadline))}, no se cobra a nadie.`}
        />
        <EsperandoMinimo id={data.id} />
        <VolverALaOferta slug={slug.data} />
      </>
    );
  }

  // Si el apartado nació de un compromiso, su tiempo para pagar empezó al juntarse el mínimo.
  const quorum = data.offer.quorum_reached_at;
  const inicio =
    quorum && new Date(quorum).getTime() > new Date(data.created_at).getTime() ? quorum : data.created_at;
  const vencido =
    data.status === "vencido" ||
    data.status === "cancelado" ||
    (data.status === "apartado" && (!data.expires_at || new Date(data.expires_at).getTime() <= ahora));
  const pagado = data.status === "confirmado";
  const porDevolver = integrante.payment_status === "reembolso_pendiente";
  const enRevision = !pagado && integrante.charges.some((c) => c.status === "revisar");
  const hora = (iso: string) =>
    new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(new Date(iso));

  if (pagado && !porDevolver) {
    const cobroPagado =
      integrante.charges
        .filter((c) => c.status === "pagado")
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0] ?? null;
    const qr = await qrComprobante(cobroPagado?.num_ref);
    return (
      <>
        <Confirmado
          id={data.id}
          qr={qr}
          folio={cobroPagado ? `K-${cobroPagado.num_ref.padStart(7, "0")}` : `K-${data.id.slice(0, 8).toUpperCase()}`}
          oferta={vista.oferta}
          alias={vista.alias}
          monto={vista.monto}
          fecha={new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
            new Date(cobroPagado?.paid_at ?? data.created_at),
          )}
        />
        <VolverALaOferta slug={slug.data} />
      </>
    );
  }

  if (vencido && !porDevolver && !enRevision) {
    return (
      <>
        <section className="mt-4 rounded-3xl bg-coral p-6 text-white shadow-xl shadow-coral/20 motion-safe:animate-entra">
          <h1 className="font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight" role="status">
            Se acabó el tiempo y liberamos tu lugar
          </h1>
          <p className="mt-2 text-sm leading-relaxed opacity-90">
            No nos llegó el pago a tiempo, así que el lugar quedó libre para alguien más. Si todavía hay lugares,
            puedes apartar otra vez. Si ya habías pagado, no te preocupes: el organizador ve tu pago y lo resuelve.
          </p>
        </section>
        {data.expires_at ? <PagoTardio id={data.id} venceEn={data.expires_at} /> : null}
        <Link
          href={`/o/${slug.data}`}
          className="mt-4 flex h-14 items-center justify-center rounded-2xl bg-violeta font-titulo text-base font-semibold text-white shadow-lg shadow-violeta/25 transition active:scale-[0.98] motion-reduce:transition-none"
        >
          Intentar de nuevo
        </Link>
      </>
    );
  }

  return (
    <>
      {porDevolver ? (
        <Estado
          clase="bg-ambar text-tinta"
          titulo="Recibimos tu pago, pero ya no había lugar"
          texto="Tu pago llegó después de que venció tu apartado y los lugares ya se habían ocupado. El organizador te va a devolver tu dinero."
        />
      ) : enRevision ? (
        <Estado
          clase="bg-ambar text-tinta"
          titulo="Estamos revisando tu pago"
          texto="Recibimos un pago por un monto distinto al de tu lugar. El organizador lo va a revisar y te va a contactar."
        />
      ) : data.expires_at ? (
        <Esperando
          id={data.id}
          alias={vista.alias}
          inicio={inicio}
          venceEn={data.expires_at}
          horaVence={hora(data.expires_at)}
        />
      ) : null}

      <section className="mt-3 rounded-3xl bg-white p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-tinta/60">Oferta</dt>
          <dd className="text-right font-medium text-tinta">{vista.oferta}</dd>
          <dt className="text-tinta/60">A nombre de</dt>
          <dd className="text-right font-medium text-tinta">{vista.alias}</dd>
          <dt className="text-tinta/60">Celular</dt>
          <dd className="text-right font-medium tabular-nums text-tinta">•• •••• {vista.celular4}</dd>
          <dt className="text-tinta/60">Total</dt>
          <dd className="text-right font-titulo text-lg font-bold text-tinta">{vista.monto}</dd>
        </dl>
      </section>

      {!porDevolver && !enRevision ? (
        <Pago slug={slug.data} id={data.id} cobro={cobro} celular4={vista.celular4} monto={vista.monto} />
      ) : null}

      <VolverALaOferta slug={slug.data} />
    </>
  );
}
