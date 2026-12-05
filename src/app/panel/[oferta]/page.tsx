import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso } from "@/components/ui/aviso";
import { claseBoton } from "@/components/ui/boton";
import { Cargando, Esqueleto } from "@/components/ui/estados";
import { Pagina, Titulo } from "@/components/ui/pagina";
import { TEXTO_EJEMPLO, esEjemploJurado } from "@/lib/ofertas/demo";
import { TEXTOS_TIPO, type TipoOferta, textosUnidad } from "@/lib/ofertas/textos";
import { cargarCierre, cargarDetalle, cargarOfertaPropia, cargarWhatsappPropio, esquemaIdOferta } from "@/lib/panel/datos";
import { formatearPesos } from "@/lib/ofertas/textos";
import { cerrarYCobrar } from "@/lib/quorum";
import { after } from "next/server";
import { CerrarYCobrar } from "./cerrar-cobrar";
import { absoluta } from "@/lib/sitio";
import { EditarWhatsapp } from "./whatsapp";
import { createClient } from "@/lib/supabase/server";
import { DetalleEnVivo } from "./en-vivo";

export const metadata: Metadata = {
  title: "Detalle de oferta · Kuorum",
  robots: { index: false, follow: false },
};

export default function DetallePage({ params }: PageProps<"/panel/[oferta]">) {
  return (
    <Pagina ancho="amplio" inicio="/panel">
      <Link href="/panel" className="mt-6 inline-flex min-h-11 items-center self-start text-sm font-medium text-violeta-texto">
        ← Mis ofertas
      </Link>
      <Suspense fallback={<EsqueletoDetalle />}>
        <Contenido params={params} />
      </Suspense>
    </Pagina>
  );
}

function EsqueletoDetalle() {
  return (
    <Cargando className="mt-4">
      <Esqueleto className="h-9 w-2/3 rounded-campo" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Esqueleto className="h-24" />
        <Esqueleto className="h-24" />
        <Esqueleto className="col-span-2 h-20 lg:col-span-1 lg:h-24" />
        <Esqueleto className="col-span-2 h-20 lg:col-span-1 lg:h-24" />
      </div>
      <Esqueleto className="h-24" />
      <Esqueleto className="h-24" />
    </Cargando>
  );
}

// Lee la sesión (cookies): va dentro de Suspense. Solo el dueño ve la oferta;
// a cualquier otra persona le responde "no encontrada".
async function Contenido({ params }: Pick<PageProps<"/panel/[oferta]">, "params">) {
  const { oferta: crudo } = await params;
  const id = esquemaIdOferta.safeParse(crudo);
  if (!id.success) notFound();

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const duenoId = data?.claims?.sub;
  if (!duenoId) redirect(`/entrar?siguiente=/panel/${id.data}`);

  const oferta = await cargarOfertaPropia(id.data, duenoId);
  if (!oferta) notFound();

  const [resultado, whatsapp, cierre] = await Promise.all([
    cargarDetalle(supabase, id.data),
    cargarWhatsappPropio(id.data, duenoId),
    cargarCierre(id.data, duenoId),
  ]);
  const tipo = oferta.type as TipoOferta;
  const u = textosUnidad(tipo, oferta.group_size);
  // createClient() ya llamó a io(): la hora es la de esta petición.
  // eslint-disable-next-line react-hooks/purity -- después de io() corre en cada petición
  const vencida = new Date(oferta.deadline).getTime() <= Date.now();
  // Precio escalonado (0034): también cierra cuando el organizador cobra antes.
  const cerrada = vencida || Boolean(cierre?.cerradaEn);
  // Ya pasó la fecha límite con el mínimo y nadie ha cerrado: esta visita cierra y cobra.
  if (cierre?.disponible && vencida) after(() => cerrarYCobrar(oferta.id));
  // "Compartir avance": solo publicada y mientras se puede apartar (los números van en vivo).
  const compartir = cerrada || !oferta.published
    ? null
    : {
        nombre: oferta.name,
        tipo,
        personasPorEquipo: oferta.group_size,
        unidades: oferta.units,
        minimo: oferta.min_units,
        quorumAlcanzado: Boolean(oferta.quorum_reached_at),
        url: absoluta(`/o/${oferta.slug}`),
      };

  return (
    <section className="mt-4">
      <p className="text-xs font-medium tracking-wide text-texto/60 uppercase">
        {(TEXTOS_TIPO[tipo] ?? TEXTOS_TIPO.evento).nombre} · {oferta.units.toLocaleString("es-MX")} {u.plural}
        {oferta.min_units ? ` · mín. ${oferta.min_units}` : ""}
      </p>
      <Titulo className="mt-1 lg:text-[2.25rem]">{oferta.name}</Titulo>
      {esEjemploJurado(oferta.slug) ? (
        <Aviso tipo="info" titulo={TEXTO_EJEMPLO} className="mt-3">
          Los apartados, pagos y personas de esta oferta son ficticios: ningún cobro pasó por pey.
        </Aviso>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-3">
        <Link
          href={`/o/${oferta.slug}`}
          className="flex min-h-11 min-w-0 items-center text-sm text-violeta-texto underline-offset-2 hover:underline"
        >
          <span className="truncate">/o/{oferta.slug}</span>
        </Link>
        <div className="flex shrink-0 flex-wrap justify-end gap-2">
          {/* Pantalla grande para proyectar el quórum, en otra pestaña. */}
          <a
            href={`/o/${oferta.slug}/en-vivo`}
            target="_blank"
            rel="noopener"
            className={claseBoton({ variante: "secundario", tamano: "chico" })}
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
              <rect x="3" y="4" width="18" height="12" rx="1.5" />
              <path d="M8 20h8M12 16v4" strokeLinecap="round" />
            </svg>
            Pantalla grande
          </a>
          <a
            href={`/panel/${oferta.id}/exportar`}
            download
            className={claseBoton({ variante: "secundario", tamano: "chico" })}
          >
            Exportar CSV
          </a>
        </div>
      </div>

      {resultado.ok ? (
        <DetalleEnVivo ofertaId={oferta.id} inicial={resultado.detalle} compartir={compartir} />
      ) : (
        <Aviso tipo="error" titulo="No pudimos cargar los apartados" className="mt-6">
          Revisa tu conexión y recarga la página.
        </Aviso>
      )}

      {cierre?.disponible && !vencida ? (
        <CerrarYCobrar
          ofertaId={oferta.id}
          cobros={cierre.cobros}
          precioCentavos={cierre.precioActualCentavos}
          conCantidad={cierre.conCantidad}
          unidad={u.singular}
        />
      ) : cierre?.cerradaEn && cierre.precioCierreCentavos ? (
        <Aviso tipo="exito" titulo="Oferta cerrada y cobrada" className="mt-6">
          Se cobró con el precio alcanzado: {formatearPesos(cierre.precioCierreCentavos)} por {u.singular}.
        </Aviso>
      ) : null}

      {whatsapp.disponible ? <EditarWhatsapp ofertaId={oferta.id} actual={whatsapp.numero} /> : null}
    </section>
  );
}
