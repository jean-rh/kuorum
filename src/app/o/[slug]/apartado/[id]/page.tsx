import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { claseBoton } from "@/components/ui/boton";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina } from "@/components/ui/pagina";
import { TarjetaEstado } from "@/components/ui/tarjeta";
import { esquemaIdReservacion, esquemaSlug, ultimos4 } from "@/lib/apartados/esquema";
import { MENSAJE_PAGOS_NO_DISPONIBLES, PEY_SIN_COBROS, rutaApartado } from "@/lib/cobros";
import { qrComprobante } from "@/lib/comprobante";
import { calendarioDelCobro } from "@/lib/comprobante/calendario";
import { segundosConfirmacion, textoConfirmacion } from "@/lib/confirmacion";
import { cerrarEscalonada, cerrarSinMinimo, cobrarApartado, generarCobrosQuorum } from "@/lib/quorum";
import { createAdminClient } from "@/lib/supabase/admin";
import { escalonesDe, precioVigente, siguienteEscalon } from "@/lib/ofertas/escalones";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { Confirmado } from "./confirmado";
import { RecordarApartado } from "@/components/apartados/guardados";
import { EscribirOrganizador } from "@/components/escribir-organizador";
import { tieneWhatsapp } from "@/lib/ofertas/contacto";
import { folio } from "@/lib/panel/tipos";
import { concordar, textosUnidad, type TipoOferta } from "@/lib/ofertas/textos";
import { Esperando } from "./esperando";
import { EsperandoMinimo } from "./esperando-minimo";
import { PagoTardio } from "./pago-tardio";
import { Detalles, DisposicionPago, Estado, InstruccionesQr, Pago, VolverALaOferta, pesos, type Cobro } from "./pago";

export const metadata: Metadata = {
  title: "Tu lugar · Kuorum",
  robots: { index: false, follow: false },
};

const ZONA = "America/Mexico_City";

// La página es dinámica: Apartado llama a io() dentro de <Suspense>, así que todo
// lo que lee (la reservación y la hora) se calcula en cada petición.
export default function ApartadoPage({ params }: PageProps<"/o/[slug]/apartado/[id]">) {
  return (
    <Pagina ancho="medio">
      <Suspense fallback={<EsqueletoApartado />}>
        <Apartado params={params} />
      </Suspense>
    </Pagina>
  );
}

function EsqueletoApartado() {
  return (
    <Cargando className="mt-4 lg:mx-auto lg:w-full lg:max-w-md">
      <Esqueleto className="h-72" />
      <Esqueleto className="h-36" />
      <Esqueleto className="h-48" />
    </Cargando>
  );
}

type Fila = {
  id: string;
  kind: "individual" | "grupo";
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  created_at: string;
  cobro_por_generar: boolean;
  units: number;
  offer: {
    id: string;
    slug: string;
    name: string;
    type: TipoOferta;
    group_size: number;
    deadline: string;
    min_units: number | null;
    quorum_reached_at: string | null;
  } | null;
  members: { id: string; alias: string; phone: string; share_cents: number; payment_status: string; charges: Cobro[] }[];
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
        "id, kind, status, expires_at, created_at, cobro_por_generar, units, offer:offers(id, slug, name, type, group_size, deadline, min_units, quorum_reached_at), members(id, alias, phone, share_cents, payment_status, charges!charges_member_id_fkey(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at, webhook_at))",
      )
      .eq("id", id.data)
      .maybeSingle<Fila>();
  let { data, error } = await leer();

  // Precio escalonado (0034): un compromiso con la fecha límite vencida y el
  // mínimo juntado. Esta visita cierra la oferta (una sola vez, en la base, con
  // el precio del escalón alcanzado); su cobro sale abajo y el de los demás
  // después de responder.
  if (
    data?.status === "comprometido" &&
    data.offer?.slug === slug.data &&
    data.offer.quorum_reached_at &&
    // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
    new Date(data.offer.deadline).getTime() <= Date.now()
  ) {
    const ofertaId = data.offer.id;
    if (await cerrarEscalonada(ofertaId)) {
      after(() => generarCobrosQuorum(ofertaId));
      ({ data, error } = await leer());
    }
  }

  // Todo o nada: el cobro push del quórum falló (o no se ha creado). Se reintenta
  // aquí, al abrir la persona su link; cobrarApartado lo reclama, así que no se
  // duplica con la pasada que corre después del quórum.
  if (data?.status === "apartado" && data.cobro_por_generar && data.offer?.slug === slug.data) {
    // Siempre se vuelve a leer: si se creó el cobro aparece, y si pey no acepta
    // cobros el apartado ya quedó liberado.
    await cobrarApartado(data.id);
    ({ data, error } = await leer());
  }

  if (error) console.error("[apartado] No se pudo leer la reservación", error.code, error.message);
  if (!data || data.offer?.slug !== slug.data || data.members.length === 0) notFound();
  // Los equipos tienen su propia pantalla.
  if (data.kind === "grupo") redirect(rutaApartado(slug.data, data.id, "grupo"));

  const integrante = data.members[0];
  // Guarda este apartado en el dispositivo para encontrarlo desde la oferta.
  const ultimoCobro =
    [...integrante.charges].sort(
      (a, b) => Number(b.status === "pagado") - Number(a.status === "pagado") || b.created_at.localeCompare(a.created_at),
    )[0] ?? null;
  const recordar = <RecordarApartado slug={slug.data} folio={ultimoCobro ? folio(ultimoCobro.num_ref) : null} />;
  const conWhatsapp = await tieneWhatsapp(slug.data);
  // "Escríbele al organizador" con el folio, si la oferta tiene WhatsApp.
  const duda = (className = "") =>
    conWhatsapp ? (
      <EscribirOrganizador slug={slug.data} folio={ultimoCobro ? folio(ultimoCobro.num_ref) : null} className={`mt-3 ${className}`} />
    ) : null;
  const u = textosUnidad(data.offer.type, data.offer.group_size);
  const varias = data.units > 1;
  // "Tu lugar", "Tu pieza", "Tus 3 pedidos"… con el adjetivo que concuerda.
  const tuUnidad = varias ? `tus ${data.units.toLocaleString("es-MX")} ${u.plural}` : `tu ${u.singular}`;
  const estaAdj = (adjetivo: string) =>
    varias ? `están ${concordar(u, `${adjetivo}s`)}` : `está ${concordar(u, adjetivo)}`;
  const vista = {
    alias: integrante.alias,
    celular4: ultimos4(integrante.phone),
    monto: pesos(data.members.reduce((total, m) => total + m.share_cents, 0)),
    oferta: data.offer.name,
    // "3 piezas" cuando se apartó más de una unidad (0019_cantidad.sql).
    cantidad:
      data.units > 1
        ? `${data.units.toLocaleString("es-MX")} ${textosUnidad(data.offer.type, data.offer.group_size).plural}`
        : null,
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
      <Angosto>
        {recordar}
        <Estado
          tono="coral"
          titulo="Cancelada: no se juntó el mínimo"
          texto={`No se juntaron ${minimo} antes de la fecha límite, así que ${data.offer.name} no va. No se te cobró nada.`}
        />
        <VolverALaOferta slug={slug.data} />
      </Angosto>
    );
  }

  if (data.status === "comprometido") {
    const cierre = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
      new Date(data.offer.deadline),
    );
    // Precio escalonado (0034): el cobro sale al cierre. Lo que se muestra es
    // el precio de hoy; el monto final lo calcula la base al cerrar.
    const publica = await obtenerOfertaPublica(slug.data);
    const escalones = publica ? escalonesDe(publica) : [];
    if (publica && escalones.length > 0) {
      const juntados = publica.juntados ?? 0;
      const hoy = precioVigente(publica.unit_price_cents, escalones, juntados);
      const siguiente = siguienteEscalon(escalones, juntados);
      const yaSeJunto = Boolean(data.offer.quorum_reached_at);
      return (
        <Angosto>
          {recordar}
          <Estado
            tono="destacada"
            titulo={`¡Listo, ${vista.alias}! Estás apuntado`}
            texto={`Todavía no pagas nada. Los cobros se envían al cierre (${cierre}), con el precio alcanzado, al celular •• •••• ${vista.celular4}. ${
              yaSeJunto
                ? `Ya se juntó el mínimo: hoy pagarías ${pesos(hoy * data.units)}${data.units > 1 ? ` (${pesos(hoy)} cada uno)` : ""}.`
                : `Si no se juntan ${(data.offer.min_units ?? 0).toLocaleString("es-MX")} antes del cierre, no se cobra a nadie.`
            }${siguiente ? ` ${siguiente.faltan.toLocaleString("es-MX")} más y baja a ${pesos(siguiente.escalon.precioCentavos)} para todos.` : ""}`}
          />
          <EsperandoMinimo id={data.id} escalonada />
          <VolverALaOferta slug={slug.data} />
          {duda()}
        </Angosto>
      );
    }
    return (
      <Angosto>
        {recordar}
        <Estado
          tono="destacada"
          titulo={`¡Listo, ${vista.alias}! Estás apuntado`}
          texto={`Todavía no pagas nada. Cuando se junte el mínimo, te llega un cobro CoDi de ${vista.monto} al celular •• •••• ${vista.celular4} y aquí ves cuánto tiempo tienes para pagar. Si no se junta antes del ${cierre}, no se cobra a nadie.`}
        />
        <EsperandoMinimo id={data.id} />
        <VolverALaOferta slug={slug.data} />
        {duda()}
      </Angosto>
    );
  }

  // Si el apartado nació de un compromiso, su tiempo para pagar empezó al juntarse
  // el mínimo o, con precio escalonado, al cierre: su primer cobro sale entonces.
  const quorum = data.offer.quorum_reached_at;
  const primerCobro = quorum
    ? [...integrante.charges].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.created_at
    : undefined;
  const inicio = [data.created_at, quorum, primerCobro]
    .filter((f): f is string => Boolean(f))
    .reduce((ultimo, f) => (new Date(f).getTime() > new Date(ultimo).getTime() ? f : ultimo));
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
    const [qr, calendario] = await Promise.all([qrComprobante(cobroPagado?.num_ref), calendarioDelCobro(cobroPagado?.num_ref)]);
    return (
      <Angosto boleto>
        {recordar}
        <Confirmado
          id={data.id}
          qr={qr}
          calendario={calendario}
          confirmacion={textoConfirmacion(segundosConfirmacion(cobroPagado?.created_at, cobroPagado?.webhook_at))}
          folio={cobroPagado ? `K-${cobroPagado.num_ref.padStart(7, "0")}` : `K-${data.id.slice(0, 8).toUpperCase()}`}
          oferta={vista.oferta}
          alias={vista.alias}
          monto={vista.monto}
          cantidad={vista.cantidad}
          mensaje={`Tu pago llegó y ${tuUnidad} ${estaAdj("confirmado")}.${data.offer.type === "evento" ? " Nos vemos ahí." : ""}`}
          fecha={new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
            new Date(cobroPagado?.paid_at ?? data.created_at),
          )}
        />
        <VolverALaOferta slug={slug.data} className="lg:w-80 lg:self-center" />
        {duda("lg:w-80 lg:self-center")}
      </Angosto>
    );
  }

  // Todo o nada: pey no aceptó el cobro del quórum (INVALID_STATE) y el
  // apartado se liberó (src/lib/quorum.ts). No se le cobró nada.
  if (data.status === "cancelado" && !porDevolver && !enRevision && (await sinPagosDisponibles(data.members.map((m) => m.id)))) {
    return (
      <Angosto>
        {recordar}
        <Estado tono="coral" titulo="No pudimos generar tu cobro" texto={`${MENSAJE_PAGOS_NO_DISPONIBLES} No se te cobró nada.`} />
        <VolverALaOferta slug={slug.data} />
      </Angosto>
    );
  }

  if (vencido && !porDevolver && !enRevision) {
    return (
      <Angosto boleto>
        {recordar}
        <TarjetaEstado tono="coral" animar titulo={`Se acabó el tiempo y liberamos ${tuUnidad}`}>
          No nos llegó tu pago a tiempo. Si todavía hay {u.plural}, puedes apartar otra vez. Si ya habías pagado, no
          te preocupes: el organizador ve tu pago y lo resuelve.
        </TarjetaEstado>
        {data.expires_at ? <PagoTardio id={data.id} venceEn={data.expires_at} /> : null}
        <Link href={`/o/${slug.data}`} className={claseBoton({ tamano: "grande", ancho: true, className: "mt-4 lg:w-80 lg:self-center" })}>
          Intentar de nuevo
        </Link>
      </Angosto>
    );
  }

  const conPago = !porDevolver && !enRevision;
  const estado = porDevolver ? (
    <Estado
      tono="ambar"
      titulo={`Recibimos tu pago, pero ya no quedaban ${u.plural}`}
      texto={`Tu pago llegó cuando ya había vencido tu apartado y no quedaban ${u.plural}. El organizador te devuelve tu dinero.`}
    />
  ) : enRevision ? (
    <Estado
      tono="ambar"
      titulo="Estamos revisando tu pago"
      texto="Recibimos un pago por un monto distinto al de tu apartado. El organizador lo revisa y te contacta."
    />
  ) : data.expires_at ? (
    <Esperando
      id={data.id}
      alias={vista.alias}
      inicio={inicio}
      venceEn={data.expires_at}
      horaVence={hora(data.expires_at)}
      titulo={`¡Listo, ${vista.alias}! ${capitalizar(tuUnidad)} ${estaAdj("apartado")}`}
      queSeLibera={tuUnidad}
      metodo={cobro?.method ?? null}
    />
  ) : null;
  const detalles = (
    <Detalles
      filas={[
        ["Oferta", vista.oferta],
        ["A nombre de", vista.alias],
        ["Celular", `•• •••• ${vista.celular4}`],
        ...(vista.cantidad ? ([["Cantidad", vista.cantidad]] as [string, string][]) : []),
        ["Total", vista.monto],
      ]}
    />
  );

  if (!conPago) {
    return (
      <Angosto>
        {recordar}
        {estado}
        {detalles}
        <VolverALaOferta slug={slug.data} />
        {duda()}
      </Angosto>
    );
  }

  // Esperando el pago: en computadora el QR va grande a la izquierda y la cuenta
  // regresiva, las instrucciones y los detalles a la derecha.
  return (
    <>
      {recordar}
      <DisposicionPago
        arriba={estado}
        antes={detalles}
        principal={<Pago slug={slug.data} id={data.id} cobro={cobro} celular4={vista.celular4} monto={vista.monto} />}
        instrucciones={cobro?.method === "qr" ? <InstruccionesQr monto={vista.monto} /> : undefined}
        despues={
          <>
            <VolverALaOferta slug={slug.data} className="lg:mt-3" />
            {duda()}
          </>
        }
      />
    </>
  );
}

// Los estados que no son "esperando el pago" se quedan en columna de celular,
// también en computadora.
function Angosto({ children, boleto = false }: { children: React.ReactNode; boleto?: boolean }) {
  // `boleto`: confirmado, vencido y pago tardío van más anchos desde 1024 px.
  return <div className={`flex w-full flex-col lg:mx-auto ${boleto ? "lg:max-w-3xl" : "lg:max-w-md"}`}>{children}</div>;
}

const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

// true si algún cobro de este apartado lo rechazó pey con INVALID_STATE
// (charges.fallo_tipo, 0030_pagos_no_disponibles.sql). Sin esa migración, false.
async function sinPagosDisponibles(integrantes: string[]): Promise<boolean> {
  if (!integrantes.length) return false;
  const { data, error } = await createAdminClient()
    .from("charges")
    .select("id")
    .in("member_id", integrantes)
    .eq("fallo_tipo", PEY_SIN_COBROS)
    .limit(1);
  return !error && (data?.length ?? 0) > 0;
}
