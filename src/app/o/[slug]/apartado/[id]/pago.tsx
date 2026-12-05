import Image from "next/image";
import Link from "next/link";
import { Aviso } from "@/components/ui/aviso";
import { claseBoton } from "@/components/ui/boton";
import { Tarjeta, TarjetaEstado, type TonoTarjeta } from "@/components/ui/tarjeta";
import type { Quien } from "@/lib/apartados/esquema";
import { formatearPesos } from "@/lib/ofertas/textos";
import { folio } from "@/lib/panel/tipos";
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
    <Link href={`/o/${slug}`} className={claseBoton({ variante: "secundario", ancho: true, className: "mt-6" })}>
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
      <Aviso tipo="error" grande titulo="Falta tu cobro CoDi" className="mt-3" role="status">
        Tu lugar sigue apartado, pero no hay un cobro activo. Elige cómo quieres pagar.
        <div className="mt-4 flex flex-col gap-2">
          <CambiarMetodo slug={slug} id={id} metodo="push" variante="boton" integrante={integrante} cobertura={cobertura} />
          <CambiarMetodo slug={slug} id={id} metodo="qr" integrante={integrante} cobertura={cobertura} />
        </div>
      </Aviso>
    );
  }

  return (
    <Tarjeta className="mt-3">
      {cobro.method === "push" ? (
        <>
          <h2 className="font-titulo text-lg leading-snug font-semibold">
            Revisa la app de tu banco: te llegó un cobro de Kuorum por {monto}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-texto/70">
            Te lo mandamos por CoDi al celular •• •••• {celular4}. Acéptalo en la app de tu banco antes de que se
            acabe el tiempo.
          </p>
        </>
      ) : (
        <>
          <h2 className="font-titulo text-lg font-semibold">Escanea con la app de tu banco</h2>
          <p className="mt-1 text-sm leading-relaxed text-texto/70">
            Abre CoDi en la app de tu banco y escanea este código para pagar {monto}.
          </p>
          {/* Negro sobre blanco también en modo oscuro: así lo leen las cámaras. */}
          <div className="mx-auto mt-4 flex aspect-square w-full max-w-64 items-center justify-center rounded-campo border border-borde bg-white p-3">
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
              <p className="px-4 text-center text-sm text-tinta/70">
                {cobro.simulated ? "QR simulado" : "No pudimos dibujar el QR. Pide que te llegue al celular."}
              </p>
            )}
          </div>
        </>
      )}

      <p className="mt-3 text-center text-xs text-texto/60 tabular-nums">Folio {folio(cobro.num_ref)}</p>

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
    </Tarjeta>
  );
}

// Solo aparece con cobros creados en modo simulación (PEY_SIMULAR_COBROS, nunca en producción).
function Simulacion({ numRef, centavos, push }: { numRef: string; centavos: number; push: boolean }) {
  const monto = centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
  const comando = `npm run webhook:simular -- --numRef ${numRef} --monto ${monto}${push ? " --push" : ""}`;
  return (
    <Aviso tipo="advertencia" antetitulo="Modo simulación · solo desarrollo" className="mt-4 border-dashed">
      No se llamó a pey. Para simular el pago, corre en otra terminal:
      <code className="mt-2 block rounded-campo bg-tinta p-3 font-mono text-xs leading-relaxed break-all text-hueso select-all">
        {comando}
      </code>
    </Aviso>
  );
}

// Tarjeta grande con el estado del apartado (apuntado, en revisión, por devolver…).
export function Estado({
  tono,
  titulo,
  texto,
}: {
  tono: Exclude<TonoTarjeta, "normal">;
  titulo: string;
  texto: string;
}) {
  return (
    <TarjetaEstado tono={tono} titulo={titulo}>
      {texto}
    </TarjetaEstado>
  );
}

// Datos del apartado (oferta, a nombre de, celular, total). El último renglón
// se resalta: es el monto que paga quien ve la pantalla.
export function Detalles({ filas }: { filas: [etiqueta: string, valor: string][] }) {
  return (
    <Tarjeta className="mt-3">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
        {filas.map(([etiqueta, valor], i) => {
          const ultimo = i === filas.length - 1;
          return (
            <div key={etiqueta} className="contents">
              <dt className="text-texto/60">{etiqueta}</dt>
              <dd
                className={`text-right tabular-nums ${ultimo ? "font-titulo text-lg leading-tight font-bold" : "font-medium"}`}
              >
                {valor}
              </dd>
            </div>
          );
        })}
      </dl>
    </Tarjeta>
  );
}

// Montos siempre como "$1,250.00".
export const pesos = formatearPesos;
