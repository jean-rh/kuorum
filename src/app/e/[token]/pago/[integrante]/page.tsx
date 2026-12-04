import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Confirmado } from "@/app/o/[slug]/apartado/[id]/confirmado";
import { Esperando } from "@/app/o/[slug]/apartado/[id]/esperando";
import { Estado, Pago, VolverALaOferta, pesos, type Cobro } from "@/app/o/[slug]/apartado/[id]/pago";
import { PagoTardio } from "@/app/o/[slug]/apartado/[id]/pago-tardio";
import { esquemaIdIntegrante, esquemaToken, ultimos4 } from "@/lib/apartados/esquema";
import { rutaApartado } from "@/lib/cobros";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "Tu parte · Kuorum",
  robots: { index: false, follow: false },
};

const ZONA = "America/Mexico_City";

// Pantalla de pago de un integrante que se unió con el link de invitación. Se
// llega con el token y el id del integrante (ambos imposibles de adivinar).
// El id de la reservación nunca llega al navegador: el estado se consulta por
// token en /api/e/[token]/estado. Solo muestra: quien marca algo como pagado es
// el webhook firmado de pey.
export default function PagoIntegrantePage({ params }: PageProps<"/e/[token]/pago/[integrante]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <p className="px-1 font-titulo text-lg font-bold tracking-tight text-violeta">Kuorum</p>
      <Suspense fallback={<Esqueleto />}>
        <PagoIntegrante params={params} />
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
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  created_at: string;
  team_name: string;
  expected_members: number;
  offer: { slug: string; name: string } | null;
  members: {
    id: string;
    alias: string;
    phone: string;
    share_cents: number;
    payment_status: string;
    is_captain: boolean;
    created_at: string;
    charges: Cobro[];
  }[];
};

async function PagoIntegrante({ params }: Pick<PageProps<"/e/[token]/pago/[integrante]">, "params">) {
  const crudos = await params;
  const token = esquemaToken.safeParse(crudos.token);
  const idIntegrante = esquemaIdIntegrante.safeParse(crudos.integrante);
  if (!token.success || !idIntegrante.success) notFound();

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select(
      "id, status, expires_at, created_at, team_name, expected_members, offer:offers(slug, name), members(id, alias, phone, share_cents, payment_status, is_captain, created_at, charges(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at))",
    )
    .eq("invite_token", token.data)
    .eq("kind", "grupo")
    .maybeSingle<Fila>();

  if (error) console.error("[pago integrante] No se pudo leer el equipo", error.code, error.message);
  const yo = data?.members.find((m) => m.id === idIntegrante.data);
  if (!data?.offer || !yo) notFound();
  // El capitán tiene su propia pantalla.
  if (yo.is_captain) redirect(rutaApartado(data.offer.slug, data.id, "grupo"));

  const urlEstado = `/api/e/${token.data}/estado`;
  const integrante = { token: token.data, id: yo.id };
  const equipo = data.team_name;
  const integrantes = data.expected_members;
  const pagados = data.members.filter((m) => m.payment_status === "pagado").length;
  const parte = pesos(yo.share_cents);
  const celular4 = ultimos4(yo.phone);
  const yaPague = yo.payment_status === "pagado";

  const cobro =
    yo.charges
      .filter((c) => c.status === "pendiente")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();
  const vencido =
    data.status === "vencido" ||
    data.status === "cancelado" ||
    (data.status === "apartado" && (!data.expires_at || new Date(data.expires_at).getTime() <= ahora));
  const pagado = data.status === "confirmado";
  const porDevolver = yo.payment_status === "reembolso_pendiente";
  const enRevision = !pagado && yo.charges.some((c) => c.status === "revisar");
  const hora = (iso: string) =>
    new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(new Date(iso));

  if (pagado && !porDevolver) {
    const cobroPagado =
      yo.charges
        .filter((c) => c.status === "pagado")
        .sort((a, b) => (b.paid_at ?? "").localeCompare(a.paid_at ?? ""))[0] ?? null;
    return (
      <>
        <Confirmado
          id={yo.id}
          folio={cobroPagado ? `K-${cobroPagado.num_ref.padStart(7, "0")}` : `K-${yo.id.slice(0, 8).toUpperCase()}`}
          oferta={data.offer.name}
          alias={`${yo.alias} · ${equipo}`}
          monto={parte}
          fecha={new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: ZONA }).format(
            new Date(cobroPagado?.paid_at ?? data.created_at),
          )}
          mensaje={`Pagaron los ${integrantes} y el lugar de ${equipo} está confirmado. Nos vemos ahí.`}
        />
        <VolverALaOferta slug={data.offer.slug} />
      </>
    );
  }

  if (vencido && !porDevolver && !enRevision) {
    return (
      <>
        <section className="mt-4 rounded-3xl bg-coral p-6 text-white shadow-xl shadow-coral/20 motion-safe:animate-entra">
          <h1 className="font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight" role="status">
            Se acabó el tiempo y se liberó el lugar del equipo
          </h1>
          <p className="mt-2 text-sm leading-relaxed opacity-90">
            {equipo} no completó el pago a tiempo. Si ya habías pagado tu parte, no te preocupes: el organizador ve
            tu pago y lo resuelve.
          </p>
        </section>
        {data.expires_at ? <PagoTardio id={yo.id} venceEn={data.expires_at} url={urlEstado} /> : null}
        <Link
          href={`/o/${data.offer.slug}`}
          className="mt-4 flex h-14 items-center justify-center rounded-2xl bg-violeta font-titulo text-base font-semibold text-white shadow-lg shadow-violeta/25 transition active:scale-[0.98] motion-reduce:transition-none"
        >
          Ver la oferta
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
          texto="Tu pago llegó después de que venció el equipo y los lugares ya se habían ocupado. El organizador te va a devolver tu dinero."
        />
      ) : enRevision ? (
        <Estado
          clase="bg-ambar text-tinta"
          titulo="Estamos revisando tu pago"
          texto="Recibimos un pago por un monto distinto al de tu parte. El organizador lo va a revisar y te va a contactar."
        />
      ) : data.expires_at ? (
        <Esperando
          id={yo.id}
          alias={yo.alias}
          inicio={data.created_at}
          venceEn={data.expires_at}
          horaVence={hora(data.expires_at)}
          titulo={`¡Listo, ${yo.alias}! Ya eres parte de ${equipo}`}
          etiqueta={yaPague ? "Esperando a tu equipo" : "Esperando tu pago"}
          pagadosIniciales={pagados}
          urlEstado={urlEstado}
        />
      ) : null}

      <section className="mt-3 rounded-3xl bg-white p-5">
        <div className="flex items-end justify-between gap-3">
          <p className="text-tinta">
            <span className="font-titulo text-2xl font-bold tracking-tight">
              {pagados} de {integrantes}
            </span>
            <span className="text-sm text-tinta/60"> ya pagaron</span>
          </p>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 border-t border-tinta/10 pt-4 text-sm">
          <dt className="text-tinta/60">Oferta</dt>
          <dd className="text-right font-medium text-tinta">{data.offer.name}</dd>
          <dt className="text-tinta/60">Equipo</dt>
          <dd className="text-right font-medium text-tinta">{equipo}</dd>
          <dt className="text-tinta/60">A nombre de</dt>
          <dd className="text-right font-medium text-tinta">{yo.alias}</dd>
          <dt className="text-tinta/60">Celular</dt>
          <dd className="text-right font-medium tabular-nums text-tinta">•• •••• {celular4}</dd>
          <dt className="text-tinta/60">Tu parte</dt>
          <dd className="text-right font-titulo text-lg font-bold text-tinta">{parte}</dd>
        </dl>
      </section>

      {porDevolver || enRevision ? null : yaPague ? (
        <section className="mt-3 rounded-3xl border border-verde/30 bg-verde/10 p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">Ya pagaste tu parte</h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            Recibimos tus {parte}. Faltan {integrantes - pagados} de {integrantes} integrantes por pagar.
          </p>
        </section>
      ) : (
        <Pago
          slug={data.offer.slug}
          id={yo.id}
          cobro={cobro}
          celular4={celular4}
          monto={parte}
          integrante={integrante}
        />
      )}

      <VolverALaOferta slug={data.offer.slug} />
    </>
  );
}
