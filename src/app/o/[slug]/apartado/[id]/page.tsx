import type { Metadata } from "next";
import { io } from "next/cache";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { esquemaIdReservacion, esquemaSlug, ultimos4 } from "@/lib/apartados/esquema";
import { createAdminClient } from "@/lib/supabase/admin";
import { CambiarMetodo } from "./cambiar-metodo";
import { Confirmado } from "./confirmado";
import { Esperando } from "./esperando";
import { PagoTardio } from "./pago-tardio";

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
  created_at: string;
  offer: { slug: string; name: string } | null;
  members: { alias: string; phone: string; share_cents: number; payment_status: string; charges: Cobro[] }[];
};

type Cobro = {
  num_ref: string;
  method: "qr" | "push" | null;
  status: string;
  qr_image: string | null;
  simulated: boolean;
  amount_cents: number;
  paid_at: string | null;
  created_at: string;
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
    .select(
      "id, status, expires_at, created_at, offer:offers(slug, name), members(alias, phone, share_cents, payment_status, charges(num_ref, method, status, qr_image, simulated, amount_cents, paid_at, created_at))",
    )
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
  const cobro =
    integrante.charges
      .filter((c) => c.status === "pendiente")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null;
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const ahora = Date.now();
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
    return (
      <>
        <Confirmado
          id={data.id}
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
          inicio={data.created_at}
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

function VolverALaOferta({ slug }: { slug: string }) {
  return (
    <Link
      href={`/o/${slug}`}
      className="mt-6 flex h-12 items-center justify-center rounded-2xl border border-tinta/15 font-titulo text-base font-semibold text-tinta transition active:scale-[0.98] motion-reduce:transition-none"
    >
      Volver a la oferta
    </Link>
  );
}

function Pago({
  slug,
  id,
  cobro,
  celular4,
  monto,
}: {
  slug: string;
  id: string;
  cobro: Cobro | null;
  celular4: string;
  monto: string;
}) {
  if (!cobro || !cobro.method) {
    return (
      <section className="mt-3 rounded-3xl border border-coral/30 bg-coral/10 p-5">
        <h2 className="font-titulo text-base font-semibold text-tinta">Falta tu cobro CoDi</h2>
        <p className="mt-1 text-sm leading-relaxed text-tinta/70">
          Tu lugar sigue apartado, pero no tenemos un cobro activo. Elige cómo quieres pagar.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <CambiarMetodo slug={slug} id={id} metodo="push" variante="boton" />
          <CambiarMetodo slug={slug} id={id} metodo="qr" />
        </div>
      </section>
    );
  }

  return (
    <section className="mt-3 rounded-3xl bg-white p-5">
      {cobro.method === "push" ? (
        <>
          <h2 className="font-titulo text-lg font-semibold leading-snug text-tinta">
            Revisa la app de tu banco: te llegó un cobro de Kuorum por {monto}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            Lo mandamos por CoDi al celular •• •••• {celular4}. Ábrelo en la app de tu banco y acéptalo antes de
            que se acabe el tiempo.
          </p>
        </>
      ) : (
        <>
          <h2 className="font-titulo text-lg font-semibold text-tinta">Escanea con la app de tu banco</h2>
          <p className="mt-1 text-sm leading-relaxed text-tinta/70">
            Abre CoDi en la app de tu banco y escanea este código para pagar {monto}.
          </p>
          <div className="mx-auto mt-4 flex size-64 items-center justify-center rounded-2xl border border-tinta/10 bg-white p-3">
            {cobro.qr_image ? (
              <Image
                src={`data:image/png;base64,${cobro.qr_image}`}
                alt={`Código QR CoDi para pagar ${monto}`}
                width={232}
                height={232}
                unoptimized
                className="size-full [image-rendering:pixelated]"
              />
            ) : (
              <p className="px-4 text-center text-sm text-tinta/60">
                {cobro.simulated ? "QR simulado" : "No pudimos dibujar el QR. Pide que te llegue al celular."}
              </p>
            )}
          </div>
        </>
      )}

      <p className="mt-3 text-center text-xs text-tinta/50">Referencia: {cobro.num_ref}</p>

      <div className="mt-2">
        <CambiarMetodo slug={slug} id={id} metodo={cobro.method === "push" ? "qr" : "push"} />
      </div>

      {cobro.simulated && process.env.NODE_ENV !== "production" ? (
        <Simulacion numRef={cobro.num_ref} centavos={cobro.amount_cents} push={cobro.method === "push"} />
      ) : null}
    </section>
  );
}

// Solo aparece con cobros creados en modo simulación (PEY_SIMULAR_COBROS, nunca en producción).
function Simulacion({ numRef, centavos, push }: { numRef: string; centavos: number; push: boolean }) {
  const monto = centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
  const comando = `npm run webhook:simular -- --numRef ${numRef} --monto ${monto}${push ? " --push" : ""}`;
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-ambar bg-ambar/10 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Modo simulación · solo desarrollo</p>
      <p className="mt-1 text-sm text-tinta/70">No se llamó a pey. Para simular el pago, corre en otra terminal:</p>
      <code className="mt-2 block break-all rounded-xl bg-tinta p-3 font-mono text-xs leading-relaxed text-hueso select-all">
        {comando}
      </code>
    </div>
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
