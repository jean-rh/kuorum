import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { esquemaIdReservacion, esquemaSlug, ultimos4 } from "@/lib/apartados/esquema";
import { rutaApartado } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";
import { Confirmado } from "../../apartado/[id]/confirmado";
import { Esperando } from "../../apartado/[id]/esperando";
import { Estado, Pago, VolverALaOferta, pesos, type Cobro } from "../../apartado/[id]/pago";
import { PagoTardio } from "../../apartado/[id]/pago-tardio";
import { CompartirInvitacion } from "./compartir-invitacion";

export const metadata: Metadata = {
  title: "Tu equipo · Kuorum",
  robots: { index: false, follow: false },
};

const ZONA = "America/Mexico_City";

// Pantalla del capitán después de apartar para su equipo. Dinámica: Equipo
// llama a io() dentro de <Suspense>. Igual que la del apartado individual,
// solo muestra: quien marca algo como pagado es el webhook firmado de pey.
export default function EquipoPage({ params }: PageProps<"/o/[slug]/equipo/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <p className="px-1 font-titulo text-lg font-bold tracking-tight text-violeta">Kuorum</p>
      <Suspense fallback={<Esqueleto />}>
        <Equipo params={params} />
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

type Integrante = {
  alias: string;
  phone: string;
  share_cents: number;
  payment_status: string;
  is_captain: boolean;
  created_at: string;
  charges: Cobro[];
};

type Fila = {
  id: string;
  kind: "individual" | "grupo";
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  created_at: string;
  team_name: string | null;
  payment_mode: "todo" | "dividido" | null;
  expected_members: number | null;
  total_cents: number | null;
  invite_token: string | null;
  offer: { slug: string; name: string } | null;
  members: Integrante[];
};

// Lee con service_role y saca de aquí solo lo que se puede mostrar: alias,
// últimos 4 del celular del capitán, montos y, para el capitán, el link de
// invitación (los celulares de los demás integrantes nunca salen de aquí).
async function Equipo({ params }: Pick<PageProps<"/o/[slug]/equipo/[id]">, "params">) {
  const crudos = await params;
  const slug = esquemaSlug.safeParse(crudos.slug);
  const id = esquemaIdReservacion.safeParse(crudos.id);
  if (!slug.success || !id.success) notFound();

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select(
      "id, kind, status, expires_at, created_at, team_name, payment_mode, expected_members, total_cents, invite_token, offer:offers(slug, name), members(alias, phone, share_cents, payment_status, is_captain, created_at, charges(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at))",
    )
    .eq("id", id.data)
    .maybeSingle<Fila>();

  if (error) console.error("[equipo] No se pudo leer la reservación", error.code, error.message);
  if (!data || data.offer?.slug !== slug.data) notFound();
  if (data.kind !== "grupo") redirect(rutaApartado(slug.data, data.id, "individual"));

  const capitan = data.members.find((m) => m.is_captain);
  if (!capitan || !data.team_name || !data.payment_mode || !data.expected_members || !data.total_cents) notFound();

  const equipo = data.team_name;
  const integrantes = data.expected_members;
  const todoYo = data.payment_mode === "todo";
  const pagados = data.members.filter((m) => m.payment_status === "pagado").length;
  const capitanPago = capitan.payment_status === "pagado";
  const celular4 = ultimos4(capitan.phone);
  const parte = pesos(capitan.share_cents);
  const total = pesos(data.total_cents);

  const cobro =
    capitan.charges
      .filter((c) => c.status === "pendiente")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();
  const vencido =
    data.status === "vencido" ||
    data.status === "cancelado" ||
    (data.status === "apartado" && (!data.expires_at || new Date(data.expires_at).getTime() <= ahora));
  const pagado = data.status === "confirmado";
  const porDevolver = capitan.payment_status === "reembolso_pendiente";
  const enRevision = !pagado && capitan.charges.some((c) => c.status === "revisar");
  const hora = (iso: string) =>
    new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(new Date(iso));

  if (pagado && !porDevolver) {
    const cobroPagado =
      capitan.charges
        .filter((c) => c.status === "pagado")
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0] ?? null;
    return (
      <>
        <Confirmado
          id={data.id}
          folio={cobroPagado ? `K-${cobroPagado.num_ref.padStart(7, "0")}` : `K-${data.id.slice(0, 8).toUpperCase()}`}
          oferta={data.offer.name}
          alias={equipo}
          monto={total}
          fecha={new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
            new Date(cobroPagado?.paid_at ?? data.created_at),
          )}
          mensaje={`El lugar de ${equipo} está pagado completo y confirmado. Nos vemos ahí.`}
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
            Se acabó el tiempo y liberamos el lugar de tu equipo
          </h1>
          <p className="mt-2 text-sm leading-relaxed opacity-90">
            No se completó el pago a tiempo, así que el lugar quedó libre para otro equipo. Si todavía hay equipos
            disponibles, puedes apartar otra vez. Si ya habías pagado, no te preocupes: el organizador ve tu pago y
            lo resuelve.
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
          texto="Tu pago llegó después de que venció el apartado y los lugares ya se habían ocupado. El organizador te va a devolver tu dinero."
        />
      ) : enRevision ? (
        <Estado
          clase="bg-ambar text-tinta"
          titulo="Estamos revisando tu pago"
          texto="Recibimos un pago por un monto distinto al de tu cobro. El organizador lo va a revisar y te va a contactar."
        />
      ) : data.expires_at ? (
        <Esperando
          id={data.id}
          alias={capitan.alias}
          inicio={data.created_at}
          venceEn={data.expires_at}
          horaVence={hora(data.expires_at)}
          titulo={`¡Listo, ${capitan.alias}! ${equipo} tiene su lugar apartado`}
          etiqueta={capitanPago ? "Esperando a tu equipo" : "Esperando tu pago"}
          pagadosIniciales={pagados}
        />
      ) : null}

      <section className="mt-3 rounded-3xl bg-white p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-titulo text-xl font-bold tracking-tight text-tinta">{equipo}</h2>
          <span className="shrink-0 text-sm text-tinta/60">
            {integrantes} integrantes
          </span>
        </div>
        <p className="mt-1 text-sm leading-relaxed text-tinta/70">
          {todoYo
            ? `Pago todo yo: tu cobro de ${total} cubre a los ${integrantes} integrantes.`
            : `Cada quien paga lo suyo: ${parte} por integrante. El lugar se confirma cuando paguen los ${integrantes}.`}
        </p>

        <ul className="mt-4 flex flex-col divide-y divide-tinta/10">
          {data.members
            .slice()
            .sort((a, b) => Number(b.is_captain) - Number(a.is_captain) || a.created_at.localeCompare(b.created_at))
            .map((m, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-3">
                <span className="min-w-0">
                  <span className="block truncate font-medium text-tinta">{m.alias}</span>
                  <span className="block text-xs text-tinta/60">{m.is_captain ? "Capitán" : "Integrante"}</span>
                </span>
                <EstadoIntegrante estado={m.payment_status} />
              </li>
            ))}
          {todoYo
            ? null
            : Array.from({ length: Math.max(0, integrantes - data.members.length) }, (_, i) => (
                <li key={`libre-${i}`} className="flex items-center justify-between gap-3 py-3">
                  <span className="text-tinta/40">Integrante {data.members.length + i + 1}</span>
                  <span className="shrink-0 rounded-full bg-tinta/5 px-2.5 py-0.5 text-xs font-semibold text-tinta/50">
                    Por invitar
                  </span>
                </li>
              ))}
        </ul>

        {!todoYo && data.invite_token && data.members.length < integrantes ? (
          <CompartirInvitacion ruta={`/e/${data.invite_token}`} equipo={equipo} />
        ) : null}
      </section>

      <section className="mt-3 rounded-3xl bg-white p-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
          <dt className="text-tinta/60">Oferta</dt>
          <dd className="text-right font-medium text-tinta">{data.offer.name}</dd>
          <dt className="text-tinta/60">Capitán</dt>
          <dd className="text-right font-medium text-tinta">{capitan.alias}</dd>
          <dt className="text-tinta/60">Celular</dt>
          <dd className="text-right font-medium tabular-nums text-tinta">•• •••• {celular4}</dd>
          {todoYo ? null : (
            <>
              <dt className="text-tinta/60">Total del equipo</dt>
              <dd className="text-right font-medium text-tinta">{total}</dd>
            </>
          )}
          <dt className="text-tinta/60">{todoYo ? "Total" : "Tu parte"}</dt>
          <dd className="text-right font-titulo text-lg font-bold text-tinta">{parte}</dd>
        </dl>
      </section>

      {porDevolver || enRevision ? null : capitanPago ? (
        <section className="mt-3 rounded-3xl border border-verde/30 bg-verde/10 p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">Ya pagaste tu parte</h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            Recibimos tus {parte}. Faltan {integrantes - pagados} de {integrantes} integrantes por pagar.
          </p>
        </section>
      ) : (
        <Pago slug={slug.data} id={data.id} cobro={cobro} celular4={celular4} monto={parte} />
      )}

      <VolverALaOferta slug={slug.data} />
    </>
  );
}

function EstadoIntegrante({ estado }: { estado: string }) {
  const [clase, texto] =
    estado === "pagado"
      ? ["bg-verde/15 text-green-700", "Pagado"]
      : estado === "pendiente"
        ? ["bg-ambar/15 text-amber-700", "Pendiente"]
        : ["bg-coral/10 text-coral", "Por revisar"];
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${clase}`}>{texto}</span>;
}
