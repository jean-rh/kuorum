import type { Metadata } from "next";
import { LogoEnlace } from "@/components/logo";
import { BotonLink, claseBoton } from "@/components/ui/boton";
import { Pagina } from "@/components/ui/pagina";
import Link from "next/link";
import { Tarjeta } from "@/components/ui/tarjeta";
import { SLUGS_DEMO } from "@/lib/ofertas/demo";
import { JsonLd, PREGUNTAS_FRECUENTES, datosPreguntas } from "@/lib/seo/json-ld";
import { absoluta } from "@/lib/sitio";
import { QuorumAnimado } from "./quorum-animado";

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

// Desde 1024 px: hero en dos columnas con la tarjeta animada, "Cómo funciona"
// en tres columnas, demos en 2×2 (4 en pantallas muy anchas) y preguntas en dos
// columnas. "Cómo funciona" también va en celular, en una columna.
const PASOS = [
  {
    titulo: "Crea tu oferta",
    texto: "Lugares de un evento, piezas de un producto o pedidos de una preventa, con precio y fecha límite.",
  },
  {
    titulo: "Comparte el link",
    texto: "Cada quien aparta y paga con CoDi desde la app de su banco, solo o con su equipo.",
  },
  {
    titulo: "Cobra sin perseguir a nadie",
    texto: "El dinero llega directo a tu cuenta y ves cada pago en vivo en tu panel.",
  },
] as const;

export default function Inicio() {
  return (
    <Pagina
      ancho="amplio"
      encabezado={
        <header className="flex items-center justify-between gap-4">
          <LogoEnlace className="mx-1 h-5 w-auto lg:h-7" alinear="" />
          <nav className="hidden items-center gap-2 lg:flex" aria-label="Principal">
            <a href="#demos" className={claseBoton({ variante: "texto", className: "text-base" })}>
              Ver demos
            </a>
            <BotonLink href="/panel" variante="secundario" tamano="chico" className="px-5">
              Entrar
            </BotonLink>
          </nav>
        </header>
      }
    >
      <JsonLd datos={SITIO} />
      <JsonLd datos={datosPreguntas()} />
      <Tarjeta
        tono="destacada"
        relleno="grande"
        as="article"
        className="mt-6 lg:mt-10 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center lg:gap-14 lg:p-14"
      >
        <div>
          <h1 className="font-titulo text-[2.25rem] leading-[1.05] font-bold tracking-tight text-balance lg:text-[3.5rem]">
            Cuando todos pagan, tu equipo entra.
          </h1>
          <p className="mt-3 text-base leading-relaxed text-hueso/75 lg:mt-5 lg:max-w-lg lg:text-lg">
            Aparta y cobra lugares, piezas o pedidos con CoDi. Sin efectivo y sin perseguir a nadie.
          </p>
          {/* Diferenciador. Ningún texto fijo promete un tiempo exacto: los tiempos
              solo se muestran medidos (src/lib/confirmacion.ts). */}
          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-hueso/10 px-3.5 py-1.5 text-sm font-semibold text-hueso lg:mt-6 lg:text-base">
            <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-verde" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
              <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Sin comisión. El pago se confirma solo.
          </p>
          <div className="lg:mt-8 lg:flex lg:items-center lg:gap-3">
            <BotonLink href="/panel/nueva" tamano="grande" ancho className="mt-6 lg:mt-0 lg:w-auto">
              Crear mi oferta
            </BotonLink>
            {/* `!`: el color de la variante "texto" (Tinta en modo claro) ganaba y el
                enlace no se veía sobre la tarjeta oscura. */}
            <BotonLink
              href={`/o/${SLUGS_DEMO.equipos}`}
              variante="texto"
              ancho
              className="mt-2 text-hueso/80! hover:text-hueso! lg:mt-0 lg:w-auto lg:text-base"
            >
              Ver una oferta de ejemplo
            </BotonLink>
          </div>
        </div>
        <div className="hidden lg:block">
          <QuorumAnimado />
        </div>
      </Tarjeta>

      {/* En celular, una columna de pasos compactos (número a un lado); desde 768 px, tres columnas. */}
      <section className="mt-8 md:mt-12 lg:mt-20" aria-labelledby="como-funciona">
        <h2 id="como-funciona" className="px-1 font-titulo text-lg font-semibold text-texto lg:text-3xl lg:font-bold">
          Cómo funciona
        </h2>
        <ol className="mt-3 flex flex-col gap-3 md:mt-4 md:grid md:grid-cols-3 md:gap-4 lg:mt-6 lg:gap-6">
          {PASOS.map((p, i) => (
            <Tarjeta as="li" key={p.titulo} className="flex items-start gap-4 md:block md:p-6">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-violeta font-titulo text-base font-bold text-white md:size-10 md:text-lg">
                {i + 1}
              </span>
              <span className="block min-w-0">
                <span className="block font-titulo text-base font-semibold md:mt-4 md:text-lg">{p.titulo}</span>
                <span className="mt-0.5 block text-sm leading-relaxed text-texto/70 md:mt-1">{p.texto}</span>
              </span>
            </Tarjeta>
          ))}
        </ol>
      </section>

      <section id="demos" className="scroll-mt-6" aria-labelledby="titulo-demos">
        <h2
          id="titulo-demos"
          className="mt-8 px-1 font-titulo text-lg font-semibold text-texto lg:mt-20 lg:text-3xl lg:font-bold"
        >
          Pruébalo con una demo
        </h2>
        <ul className="mt-3 flex flex-col gap-3 md:grid md:grid-cols-2 lg:mt-6 lg:gap-6 xl:grid-cols-4">
          {CASOS.map((c) => (
            <Tarjeta as="li" key={c.titulo} relleno="ninguno">
              <Link
                href={`/o/${c.slug}`}
                className="flex h-full items-start gap-3 rounded-tarjeta p-5 transition hover:bg-hundido active:scale-[0.99] motion-reduce:transition-none lg:p-6"
              >
                <span className={`mt-1.5 size-2.5 shrink-0 rounded-full ${c.color}`} aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col self-stretch">
                  <span className="block font-titulo text-base font-semibold lg:text-lg">{c.titulo}</span>
                  <span className="mt-0.5 block text-sm leading-relaxed text-texto/70">{c.texto}</span>
                  <span className="mt-2 block text-sm font-semibold text-violeta-texto lg:mt-auto lg:pt-4">
                    Ver la demo →
                  </span>
                </span>
              </Link>
            </Tarjeta>
          ))}
        </ul>
      </section>

      <section aria-labelledby="titulo-preguntas">
        <h2
          id="titulo-preguntas"
          className="mt-8 px-1 font-titulo text-lg font-semibold text-texto lg:mt-20 lg:text-3xl lg:font-bold"
        >
          Preguntas frecuentes
        </h2>
        <Tarjeta
          as="div"
          relleno="ninguno"
          className="mt-3 divide-y divide-borde lg:mt-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-4 lg:divide-y-0 lg:border-0 lg:bg-transparent lg:shadow-none"
        >
          {PREGUNTAS_FRECUENTES.map((p) => (
            <details
              key={p.pregunta}
              className="group px-5 py-4 lg:rounded-tarjeta lg:border lg:border-borde lg:bg-superficie lg:px-6 lg:py-5 lg:shadow-tarjeta"
            >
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
      </section>

      <div className="mt-8 flex flex-col items-center gap-1 lg:mx-auto lg:mt-20 lg:w-full lg:max-w-sm">
        <p className="text-sm text-texto/60">¿Ya tienes ofertas?</p>
        <BotonLink href="/panel" variante="secundario" ancho>
          Entrar a mi panel
        </BotonLink>
      </div>

      <nav className="mt-8 flex justify-center gap-4 text-xs text-texto/70 lg:mt-12">
        <Link href="/terminos" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-texto">
          Términos de uso
        </Link>
        <Link href="/privacidad" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-texto">
          Aviso de privacidad
        </Link>
      </nav>
    </Pagina>
  );
}
