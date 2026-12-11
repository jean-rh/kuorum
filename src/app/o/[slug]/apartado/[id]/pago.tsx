import Image from "next/image";
import { cookies, headers } from "next/headers";
import { userAgent } from "next/server";
import type { ReactNode } from "react";
import Link from "next/link";
import { QrAmpliable } from "@/components/qr-ampliable";
import { Aviso } from "@/components/ui/aviso";
import { claseBoton } from "@/components/ui/boton";
import { Tarjeta, TarjetaEstado, type TonoTarjeta } from "@/components/ui/tarjeta";
import type { Quien } from "@/lib/apartados/esquema";
import { formatearPesos } from "@/lib/ofertas/textos";
import { folio } from "@/lib/panel/tipos";
import { COOKIE_RESPALDO_QR, esCelular, metodoPorDispositivo } from "@/lib/cobros";
import { CambiarMetodo } from "./cambiar-metodo";
import { GuardarQr } from "./guardar-qr";
import { PrimeraVezCodi } from "./primera-vez-codi";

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
  // Llegada del webhook (para "Pago confirmado en 3.2 segundos").
  webhook_at?: string | null;
};

export function VolverALaOferta({ slug, className = "" }: { slug: string; className?: string }) {
  return (
    <Link
      href={`/o/${slug}`}
      className={claseBoton({ variante: "secundario", ancho: true, className: `mt-6 ${className}` })}
    >
      Volver a la oferta
    </Link>
  );
}

export async function Pago({
  slug,
  id,
  cobro,
  celular4,
  monto,
  integrante,
  cobertura,
  ayudaCodi = true,
}: {
  slug: string;
  id: string;
  cobro: Cobro | null;
  celular4: string;
  monto: string;
  integrante?: { token: string; id: string };
  // "Yo te cubro": cobro por la plaza que cubre quien ve la pantalla.
  cobertura?: { quien: Quien; plaza: number };
  // "¿Primera vez con CoDi?". En el equipo puede haber varios cobros en la
  // misma pantalla (el propio y los de "Yo te cubro"): solo uno lo lleva.
  ayudaCodi?: boolean;
}) {
  const dispositivo = userAgent({ headers: await headers() }).device.type;
  if (!cobro || !cobro.method) {
    // Sin cobro: el botón principal es QR y el push queda como enlace.
    const preferido = metodoPorDispositivo(dispositivo);
    const otro = preferido === "push" ? "qr" : "push";
    return (
      <Aviso tipo="error" grande titulo="Falta tu cobro CoDi" className="mt-3" role="status">
        Tu lugar sigue apartado, pero no hay un cobro activo. Elige cómo quieres pagar.
        <div className="mt-4 flex flex-col gap-2">
          <CambiarMetodo slug={slug} id={id} metodo={preferido} variante="boton" integrante={integrante} cobertura={cobertura} />
          <CambiarMetodo slug={slug} id={id} metodo={otro} integrante={integrante} cobertura={cobertura} />
        </div>
      </Aviso>
    );
  }

  const enCelular = esCelular(dispositivo);
  // Este QR se generó porque falló el push (generarCobro en src/lib/cobros.ts).
  const respaldoQr = cobro.method === "qr" && (await cookies()).get(COOKIE_RESPALDO_QR)?.value === cobro.num_ref;

  return (
    <Tarjeta className="mt-3 lg:p-10">
      {respaldoQr ? (
        <Aviso tipo="advertencia" className="mb-4" role="status">
          No pudimos mandarlo a tu celular, usa este QR.
        </Aviso>
      ) : null}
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
          <h2 className="font-titulo text-lg font-semibold lg:text-center lg:text-3xl lg:font-bold">
            {enCelular && cobro.qr_image ? "Guarda el QR y págalo en la app de tu banco" : "Escanea con la app de tu banco"}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-texto/70 lg:text-center lg:text-base">
            {enCelular && cobro.qr_image ? "Con este código pagas " : "Abre CoDi en la app de tu banco y escanea este código para pagar "}
            <span className="lg:font-semibold lg:text-texto">{monto}</span>.
          </p>
          {/* Negro sobre blanco también en modo oscuro: así lo leen las cámaras.
              En computadora el QR es el protagonista: hasta 22 rem. */}
          {cobro.qr_image ? (
            <div className="mt-4 lg:mt-8">
              <QrAmpliable
                etiqueta={`Ampliar el código QR para pagar ${monto}`}
                pie={monto}
                detalle={`Folio ${folio(cobro.num_ref)}`}
                className="mx-auto aspect-square w-full max-w-64 p-3 lg:max-w-[22rem] lg:p-5"
              >
                <Image
                  src={`data:image/png;base64,${cobro.qr_image}`}
                  alt={`Código QR CoDi para pagar ${monto}`}
                  width={320}
                  height={320}
                  unoptimized
                  className="size-full [image-rendering:pixelated]"
                />
              </QrAmpliable>
              {enCelular ? (
                <div className="mt-4">
                  <GuardarQr base64={cobro.qr_image} nombre={`kuorum-${folio(cobro.num_ref)}.png`} />
                  <p className="mt-2 text-center text-sm leading-relaxed text-texto/75">
                    Abre la app de tu banco → CoDi → Leer QR → elige la imagen de tu galería.
                  </p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mx-auto mt-4 flex aspect-square w-full max-w-64 items-center justify-center rounded-campo border border-borde bg-white p-3 lg:mt-8 lg:max-w-[22rem] lg:p-5">
              <p className="px-4 text-center text-sm text-tinta/70">
                {cobro.simulated ? "QR simulado" : "No pudimos dibujar el QR. Pide que te llegue al celular."}
              </p>
            </div>
          )}
        </>
      )}

      <p className="mt-3 text-center text-xs text-texto/60 tabular-nums lg:mt-5 lg:text-sm">Folio {folio(cobro.num_ref)}</p>

      <div className="mt-2">
        <CambiarMetodo
          slug={slug}
          id={id}
          metodo={cobro.method === "push" ? "qr" : "push"}
          integrante={integrante}
          cobertura={cobertura}
        />
      </div>

      {ayudaCodi ? <PrimeraVezCodi metodo={cobro.method} /> : null}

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
export function Detalles({ filas, className = "" }: { filas: [etiqueta: string, valor: string][]; className?: string }) {
  return (
    <Tarjeta className={`mt-3 ${className}`}>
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

// Pantalla de pago: en celular, una columna en el orden de siempre (arriba,
// antes, principal, después). Desde 1024 px el cobro (`principal`, con el QR)
// va grande a la izquierda y lo demás a la derecha: cuenta regresiva,
// instrucciones (solo computadora) y detalles.
export function DisposicionPago({
  arriba,
  antes,
  principal,
  despues,
  instrucciones,
}: {
  arriba?: ReactNode;
  antes?: ReactNode;
  principal: ReactNode;
  despues?: ReactNode;
  instrucciones?: ReactNode;
}) {
  const primero = "lg:[&>*:first-child]:mt-0";
  return (
    <div className="flex flex-col lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
      <div className={`max-lg:order-3 lg:col-start-1 lg:row-start-1 ${primero}`}>{principal}</div>
      <div className={`max-lg:contents lg:col-start-2 lg:row-start-1 lg:flex lg:flex-col ${primero}`}>
        <div className={`max-lg:order-1 ${primero}`}>{arriba}</div>
        {instrucciones ? <div className="hidden lg:block">{instrucciones}</div> : null}
        <div className="max-lg:order-2">{antes}</div>
        <div className="max-lg:order-4">{despues}</div>
      </div>
    </div>
  );
}

// Pasos para pagar con QR, junto al código (solo en computadora).
export function InstruccionesQr({ monto }: { monto: string }) {
  const pasos = [
    "Abre la app de tu banco en tu celular.",
    "Entra a CoDi y elige pagar con código QR.",
    `Escanea el código de esta pantalla y confirma el pago de ${monto}.`,
    "Listo: esta pantalla se actualiza sola en cuanto llega tu pago.",
  ];
  return (
    <Tarjeta as="div" className="mt-3">
      <h2 className="font-titulo text-base font-semibold">Cómo pagar</h2>
      <ol className="mt-3 flex flex-col gap-3 text-sm leading-relaxed text-texto/75">
        {pasos.map((paso, i) => (
          <li key={paso} className="flex items-start gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-violeta text-xs font-bold text-white">
              {i + 1}
            </span>
            <span className="pt-0.5">{paso}</span>
          </li>
        ))}
      </ol>
    </Tarjeta>
  );
}
