import type { Metadata } from "next";
import { BotonLink } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import Link from "next/link";
import { Tarjeta } from "@/components/ui/tarjeta";
import { SLUGS_DEMO } from "@/lib/ofertas/demo";
import { JsonLd, PREGUNTAS_FRECUENTES, datosPreguntas } from "@/lib/seo/json-ld";
import { absoluta } from "@/lib/sitio";

export const metadata: Metadata = {
  title: "Kuorum · Aparta y cobra con CoDi, solo o en grupo",
  description:
    "Aparta y cobra lugares de un evento, piezas de un producto o pedidos de una preventa con CoDi. Pago individual, pago dividido en equipo y modo Todo o nada.",
  alternates: { canonical: "/" },
};

const SITIO = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Kuorum",
  url: absoluta("/"),
  inLanguage: "es-MX",
  description: "Aparta y cobra con CoDi, solo o en grupo. Cuando todos pagan, tu equipo entra.",
};

// Cada caso de uso lleva a su oferta de demostración (npm run demos).
const CASOS = [
  {
    titulo: "Pago individual",
    texto: "Cada quien aparta y paga su lugar con CoDi desde la app de su banco.",
    color: "bg-violeta",
    slug: SLUGS_DEMO.evento,
  },
  {
    titulo: "Pago en grupo",
    texto: "El total se reparte y cada integrante paga su parte desde su celular.",
    color: "bg-verde",
    slug: SLUGS_DEMO.equipos,
  },
  {
    titulo: "Todo o nada",
    texto: "Solo se cobra si se junta el mínimo. Si no, nadie paga.",
    color: "bg-ambar",
    slug: SLUGS_DEMO.preventa,
  },
  {
    titulo: "Producto limitado",
    texto: "Pocas piezas: quien aparta primero y paga, se la lleva.",
    color: "bg-coral",
    slug: SLUGS_DEMO.producto,
  },
] as const;

export default function Inicio() {
  return (
    <Pagina>
      <JsonLd datos={SITIO} />
      <JsonLd datos={datosPreguntas()} />
      <Tarjeta tono="destacada" relleno="grande" as="article" className="mt-6">
        <h1 className="font-titulo text-[2.25rem] leading-[1.05] font-bold tracking-tight text-balance">
          Cuando todos pagan, tu equipo entra.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-hueso/75">
          Aparta y cobra lugares, piezas o pedidos con CoDi. Sin efectivo y sin perseguir a nadie.
        </p>
        <BotonLink href="/panel/nueva" tamano="grande" ancho className="mt-6">
          Crear mi oferta
        </BotonLink>
        <BotonLink
          href={`/o/${SLUGS_DEMO.equipos}`}
          variante="texto"
          ancho
          className="mt-2 text-hueso/80 hover:text-hueso"
        >
          Ver una oferta de ejemplo
        </BotonLink>
      </Tarjeta>

      <h2 className="mt-8 px-1 font-titulo text-lg font-semibold text-texto">Pruébalo con una demo</h2>
      <ul className="mt-3 flex flex-col gap-3">
        {CASOS.map((c) => (
          <Tarjeta as="li" key={c.titulo} relleno="ninguno">
            <Link
              href={`/o/${c.slug}`}
              className="flex items-start gap-3 rounded-tarjeta p-5 transition hover:bg-hundido active:scale-[0.99] motion-reduce:transition-none"
            >
              <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${c.color}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-titulo text-base font-semibold">{c.titulo}</span>
                <span className="mt-0.5 block text-sm leading-relaxed text-texto/70">{c.texto}</span>
                <span className="mt-2 block text-sm font-semibold text-violeta-texto">Ver la demo →</span>
              </span>
            </Link>
          </Tarjeta>
        ))}
      </ul>

      <h2 className="mt-8 px-1 font-titulo text-lg font-semibold text-texto">Preguntas frecuentes</h2>
      <Tarjeta as="div" relleno="ninguno" className="mt-3 divide-y divide-borde">
        {PREGUNTAS_FRECUENTES.map((p) => (
          <details key={p.pregunta} className="group px-5 py-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-titulo text-base font-semibold [&::-webkit-details-marker]:hidden">
              {p.pregunta}
              <span
                className="shrink-0 text-violeta-texto transition group-open:rotate-45 motion-reduce:transition-none"
                aria-hidden
              >
                +
              </span>
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-texto/70">{p.respuesta}</p>
          </details>
        ))}
      </Tarjeta>

      <div className="mt-8 flex flex-col items-center gap-1">
        <p className="text-sm text-texto/60">¿Ya tienes ofertas?</p>
        <BotonLink href="/panel" variante="secundario" ancho>
          Entrar a mi panel
        </BotonLink>
      </div>

      <nav className="mt-8 flex justify-center gap-4 text-xs text-texto/60">
        <Link href="/terminos" className="underline underline-offset-2 hover:text-texto">
          Términos de uso
        </Link>
        <Link href="/privacidad" className="underline underline-offset-2 hover:text-texto">
          Aviso de privacidad
        </Link>
      </nav>
    </Pagina>
  );
}
