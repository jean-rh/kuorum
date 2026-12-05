import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { claseBoton } from "@/components/ui/boton";
import { esquemaCodigoComprobante, leerComprobante } from "@/lib/comprobante";
import { Logo } from "@/components/logo";
import { MENSAJE_LIMITE, dentroDelLimite } from "@/lib/limites";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { textoConfirmacion } from "@/lib/confirmacion";
import { EscribirOrganizador } from "@/components/escribir-organizador";
import { tieneWhatsapp } from "@/lib/ofertas/contacto";
import { calendarioPorCodigo } from "@/lib/comprobante/calendario";
import { AgregarCalendario } from "@/components/agregar-calendario";

// Verificación pública del comprobante (lo abre el QR de "¡Ya quedaste!").
// Solo muestra oferta, alias, equipo, fecha de pago y estado: nunca celulares
// ni montos. No se indexa en buscadores.
export const metadata: Metadata = {
  title: "Comprobante · Kuorum",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

const ZONA = "America/Mexico_City";

export default function ComprobantePage({ params }: PageProps<"/c/[codigo]">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-4 py-8 md:max-w-md lg:py-16">
      <Suspense
        fallback={
          <Cargando>
            <Esqueleto className="h-[28rem]" />
          </Cargando>
        }
      >
        <Verificacion params={params} />
      </Suspense>
    </main>
  );
}

async function Verificacion({ params }: Pick<PageProps<"/c/[codigo]">, "params">) {
  const { codigo: crudo } = await params;
  const codigo = esquemaCodigoComprobante.safeParse(crudo);

  await io();
  const consulta = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: ZONA }).format(
    new Date(),
  );

  // Límite por IP (src/lib/limites.ts). No dice "no válido": quien revisa en
  // la entrada no debe rechazar un comprobante bueno por esto.
  if (!(await dentroDelLimite("comprobante"))) {
    return (
      <>
      <Boleto
        encabezado="bg-tinta dark:bg-hundido"
        banda="bg-ambar"
        icono={<path d="M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" strokeLinecap="round" strokeLinejoin="round" />}
        estado="Espera unos minutos"
        pie={`Consultado el ${consulta}`}
      >
        <p className="text-sm leading-relaxed text-texto/70">{MENSAJE_LIMITE}</p>
      </Boleto>
      <Salida href="/" texto="Ir al inicio" />
      </>
    );
  }

  const comprobante = codigo.success ? await leerComprobante(codigo.data) : { valido: false as const };

  if (!comprobante.valido) {
    return (
      <>
      <Boleto
        encabezado="bg-tinta dark:bg-hundido"
        banda="bg-coral"
        icono={<path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />}
        estado="Este comprobante no es válido"
        pie={`Consultado el ${consulta}`}
      >
        <p className="text-sm leading-relaxed text-texto/70">
          No existe, el pago se devolvió o el lugar ya no está confirmado. No lo aceptes como pase de entrada.
        </p>
      </Boleto>
      <Salida href="/" texto="Ir al inicio" />
      </>
    );
  }

  // Solo eventos con fecha; codigo.success ya es seguro aquí (el comprobante es válido).
  const calendario = codigo.success ? await calendarioPorCodigo(codigo.data) : null;
  const pagado = new Date(comprobante.pagadoEl);
  const fecha = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: ZONA }).format(pagado);
  const hora = new Intl.DateTimeFormat("es-MX", { timeStyle: "short", timeZone: ZONA }).format(pagado);

  return (
    <>
    <Boleto
      encabezado="bg-violeta"
      banda="bg-verde"
      oferta={comprobante.oferta}
      icono={<path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />}
      estado="Comprobante válido"
      pie={`Verificado en vivo el ${consulta}`}
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-4">
        <Dato etiqueta="A nombre de" className="col-span-2">
          <span className="font-titulo text-2xl font-bold tracking-tight md:text-3xl">{comprobante.alias}</span>
        </Dato>
        {comprobante.equipo ? (
          <Dato etiqueta="Equipo" className="col-span-2">
            {comprobante.equipo}
          </Dato>
        ) : null}
        <Dato etiqueta="Fecha de pago">{fecha}</Dato>
        <Dato etiqueta="Hora">{hora}</Dato>
        {comprobante.confirmadoEnSegundos !== null ? (
          <Dato etiqueta="Confirmación" className="col-span-2">
            <span className="tabular-nums">{textoConfirmacion(comprobante.confirmadoEnSegundos)}</span>
          </Dato>
        ) : null}
        <Dato etiqueta="Estado actual" className="col-span-2">
          <span className="inline-flex items-center gap-2">
            <span className="size-2.5 rounded-full bg-verde" aria-hidden />
            {comprobante.estado}
          </span>
        </Dato>
      </dl>
    </Boleto>
    <AgregarCalendario enlaces={calendario} className="mt-4" />
    <Salida href={`/o/${comprobante.slug}`} texto="Ver la oferta" />
    {/* Sin folio: esta página tampoco lo muestra (la abre quien escanea el QR). */}
    {(await tieneWhatsapp(comprobante.slug)) ? <EscribirOrganizador slug={comprobante.slug} className="mt-3" /> : null}
    </>
  );
}

// Pase tipo boleto: encabezado con la marca, banda de estado, cuerpo y, tras la
// perforación, el talón con la hora de la consulta.
function Boleto({
  encabezado,
  banda,
  oferta,
  icono,
  estado,
  pie,
  children,
}: {
  encabezado: string;
  banda: string;
  oferta?: string;
  icono: ReactNode;
  estado: string;
  pie: string;
  children: ReactNode;
}) {
  return (
    <article className="overflow-hidden rounded-tarjeta border border-borde bg-superficie shadow-destacada motion-safe:animate-entra">
      <header className={`${encabezado} px-5 pt-5 pb-6 text-white md:px-7 md:pt-7 md:pb-8`}>
        <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-[0.2em]">
          <Link href="/" aria-label="Kuorum: ir al inicio" className="-my-3 inline-flex min-h-11 items-center rounded-campo">
            <Logo tono="blanco" className="h-4 w-auto" />
          </Link>
          <span className="opacity-70">Comprobante</span>
        </div>
        {oferta ? (
          <>
            <p className="mt-5 text-xs uppercase tracking-wide opacity-70">Oferta</p>
            <p className="mt-1 font-titulo text-[1.75rem] font-bold leading-[1.1] tracking-tight break-words md:text-[2.25rem]">
              {oferta}
            </p>
          </>
        ) : null}
      </header>

      <div className={`${banda} flex items-center gap-3 px-5 py-4 text-tinta md:px-7`}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-tinta/10">
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
            {icono}
          </svg>
        </span>
        <h1 className="font-titulo text-xl font-bold leading-tight" role="status">
          {estado}
        </h1>
      </div>

      <div className="p-5 text-texto md:p-7">{children}</div>

      <div className="relative" aria-hidden>
        <div className="mx-5 border-t-2 border-dashed border-borde md:mx-7" />
        <div className="absolute -top-3 -left-3 size-6 rounded-full bg-fondo" />
        <div className="absolute -top-3 -right-3 size-6 rounded-full bg-fondo" />
      </div>

      <footer className="flex items-center justify-between gap-3 px-5 pt-4 pb-5 text-xs text-texto/60 md:px-7 md:pb-6">
        <span className="min-w-0">{pie}</span>
        <span className="shrink-0 font-titulo font-semibold text-violeta-texto">kuorum</span>
      </footer>
    </article>
  );
}

// Salida debajo del boleto: a la oferta si el comprobante es válido; si no, al inicio.
function Salida({ href, texto }: { href: string; texto: string }) {
  return (
    <Link href={href} className={claseBoton({ variante: "secundario", ancho: true, className: "mt-4" })}>
      {texto}
    </Link>
  );
}

function Dato({ etiqueta, className = "", children }: { etiqueta: string; className?: string; children: ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-xs tracking-wide text-texto/60 uppercase">{etiqueta}</dt>
      <dd className="mt-1 font-medium break-words">{children}</dd>
    </div>
  );
}
