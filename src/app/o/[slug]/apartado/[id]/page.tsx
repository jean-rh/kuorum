import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { esquemaIdReservacion, esquemaSlug, ultimos4 } from "@/lib/apartados/esquema";
import { createAdminClient } from "@/lib/supabase/admin";
import { Cuenta } from "./cuenta";

export const metadata: Metadata = {
  title: "Tu lugar · Kuorum",
  robots: { index: false, follow: false },
};

const ZONA = "America/Mexico_City";

export default function ApartadoPage({ params }: PageProps<"/o/[slug]/apartado/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 pb-10">
      <p className="px-1 font-titulo text-lg font-bold tracking-tight text-violeta">Kuorum</p>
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
  status: "comprometido" | "apartado" | "confirmado" | "vencido" | "cancelado";
  expires_at: string | null;
  offer: { slug: string; name: string } | null;
  members: { alias: string; phone: string; share_cents: number }[];
};

// Lee con service_role (reservations y members no son públicas) y saca de aquí
// solo lo que se puede mostrar: alias, últimos 4 del celular y montos.
async function Apartado({ params }: Pick<PageProps<"/o/[slug]/apartado/[id]">, "params">) {
  const crudos = await params;
  const slug = esquemaSlug.safeParse(crudos.slug);
  const id = esquemaIdReservacion.safeParse(crudos.id);
  if (!slug.success || !id.success) notFound();

  await io();
  const { data, error } = await createAdminClient()
    .from("reservations")
    .select("id, status, expires_at, offer:offers(slug, name), members(alias, phone, share_cents)")
    .eq("id", id.data)
    .maybeSingle<Fila>();

  if (error) console.error("[apartado] No se pudo leer la reservación", error.code, error.message);
  if (!data || data.offer?.slug !== slug.data || data.members.length === 0) notFound();

  const integrante = data.members[0];
  const vista = {
    alias: integrante.alias,
    celular4: ultimos4(integrante.phone),
    monto: pesos(data.members.reduce((total, m) => total + m.share_cents, 0)),
    oferta: data.offer.name,
  };
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();
  const vencido =
    data.status === "vencido" ||
    data.status === "cancelado" ||
    (data.status === "apartado" && (!data.expires_at || new Date(data.expires_at).getTime() <= ahora));
  const pagado = data.status === "confirmado";

  return (
    <>
      {pagado ? (
        <Estado clase="bg-verde text-white" titulo="¡Pagado!" texto="Tu lugar está confirmado. Nos vemos ahí." />
      ) : vencido ? (
        <Estado
          clase="bg-coral text-white"
          titulo="Se acabó el tiempo"
          texto="El lugar se liberó porque no se completó el pago. Si todavía hay lugares, puedes apartar otra vez."
        />
      ) : (
        <section className="mt-4 rounded-3xl bg-tinta p-6 text-hueso shadow-xl shadow-violeta/10">
          <span className="rounded-full bg-ambar px-3 py-1 text-xs font-semibold uppercase tracking-wide text-tinta">
            Apartado
          </span>
          <h1 className="mt-4 font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight">
            ¡Listo, {vista.alias}! Tu lugar está apartado
          </h1>
          {data.expires_at ? (
            <Cuenta
              venceEn={data.expires_at}
              horaVence={new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(
                new Date(data.expires_at),
              )}
            />
          ) : null}
        </section>
      )}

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

      {!pagado && !vencido ? (
        <section className="mt-3 rounded-3xl border border-violeta/15 bg-violeta/5 p-5">
          <h2 className="font-titulo text-base font-semibold text-tinta">Paga con CoDi</h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            El cobro con CoDi se conecta muy pronto. Guarda este link para volver a tu lugar.
          </p>
        </section>
      ) : null}

      <Link
        href={`/o/${slug.data}`}
        className="mt-6 flex h-12 items-center justify-center rounded-2xl border border-tinta/15 font-titulo text-base font-semibold text-tinta transition active:scale-[0.98]"
      >
        {vencido ? "Apartar otra vez" : "Volver a la oferta"}
      </Link>
    </>
  );
}

function Estado({ clase, titulo, texto }: { clase: string; titulo: string; texto: string }) {
  return (
    <section className={`mt-4 rounded-3xl p-6 shadow-xl ${clase}`}>
      <h1 className="font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight">{titulo}</h1>
      <p className="mt-2 text-sm leading-relaxed opacity-90">{texto}</p>
    </section>
  );
}

function pesos(centavos: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: centavos % 100 === 0 ? 0 : 2,
  }).format(centavos / 100);
}
