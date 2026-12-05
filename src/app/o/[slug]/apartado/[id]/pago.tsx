import Image from "next/image";
import Link from "next/link";
import type { Quien } from "@/lib/apartados/esquema";
import { CambiarMetodo } from "./cambiar-metodo";

// Piezas de servidor que comparten la pantalla del apartado individual y la del
// equipo: el cobro vigente (QR o push), el aviso de simulación y los avisos.

export type Cobro = {
  num_ref: string;
  method: "qr" | "push" | null;
  status: string;
  qr_image: string | null;
  simulated: boolean;
  amount_cents: number;
  paid_at: string | null;
  created_at: string;
};

export function VolverALaOferta({ slug }: { slug: string }) {
  return (
    <Link
      href={`/o/${slug}`}
      className="mt-6 flex h-12 items-center justify-center rounded-2xl border border-tinta/15 font-titulo text-base font-semibold text-tinta transition active:scale-[0.98] motion-reduce:transition-none"
    >
      Volver a la oferta
    </Link>
  );
}

export function Pago({
  slug,
  id,
  cobro,
  celular4,
  monto,
  integrante,
  cobertura,
}: {
  slug: string;
  id: string;
  cobro: Cobro | null;
  celular4: string;
  monto: string;
  integrante?: { token: string; id: string };
  // "Yo te cubro": cobro por la plaza que cubre quien ve la pantalla.
  cobertura?: { quien: Quien; plaza: number };
}) {
  if (!cobro || !cobro.method) {
    return (
      <section className="mt-3 rounded-3xl border border-coral/30 bg-coral/10 p-5">
        <h2 className="font-titulo text-base font-semibold text-tinta">Falta tu cobro CoDi</h2>
        <p className="mt-1 text-sm leading-relaxed text-tinta/70">
          El lugar sigue apartado, pero no tenemos un cobro activo. Elige cómo quieres pagar.
        </p>
        <div className="mt-4 flex flex-col gap-2">
          <CambiarMetodo slug={slug} id={id} metodo="push" variante="boton" integrante={integrante} cobertura={cobertura} />
          <CambiarMetodo slug={slug} id={id} metodo="qr" integrante={integrante} cobertura={cobertura} />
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
        <CambiarMetodo
          slug={slug}
          id={id}
          metodo={cobro.method === "push" ? "qr" : "push"}
          integrante={integrante}
          cobertura={cobertura}
        />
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

export function Estado({ clase, titulo, texto }: { clase: string; titulo: string; texto: string }) {
  return (
    <section className={`mt-4 rounded-3xl p-6 shadow-xl ${clase}`}>
      <h1 className="font-titulo text-[2rem] font-bold leading-[1.1] tracking-tight">{titulo}</h1>
      <p className="mt-2 text-sm leading-relaxed opacity-90">{texto}</p>
    </section>
  );
}

export function pesos(centavos: number) {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: centavos % 100 === 0 ? 0 : 2,
  }).format(centavos / 100);
}
