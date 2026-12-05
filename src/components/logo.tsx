import Link from "next/link";

// Generado a partir de Space Grotesk Bold con el texto convertido a trazos.
// Los mismos trazos están en public/marca/kuorum-*.svg.

const LETRAS =
  "M196 700L70 700L70 0L196 0L196 387L214 387L378 204L542 204L313 444L550 700L388 700L214 503L196 503L196 700ZM823 708L823 708Q765 708 721.5 681.5Q678 655 654 608Q630 561 630 500L630 500L630 204L756 204L756 490Q756 546 783.5 574Q811 602 862 602L862 602Q920 602 952 563.5Q984 525 984 456L984 456L984 204L1110 204L1110 700L986 700L986 635L968 635Q956 660 923 684Q890 708 823 708ZM1988 700L1862 700L1862 204L1986 204L1986 260L2004 260Q2015 230 2040.5 216Q2066 202 2100 202L2100 202L2160 202L2160 314L2098 314Q2050 314 2019 339.5Q1988 365 1988 418L1988 418L1988 700ZM2447 708L2447 708Q2389 708 2345.5 681.5Q2302 655 2278 608Q2254 561 2254 500L2254 500L2254 204L2380 204L2380 490Q2380 546 2407.5 574Q2435 602 2486 602L2486 602Q2544 602 2576 563.5Q2608 525 2608 456L2608 456L2608 204L2734 204L2734 700L2610 700L2610 635L2592 635Q2580 660 2547 684Q2514 708 2447 708ZM3000 700L2874 700L2874 204L2998 204L2998 258L3016 258Q3029 233 3059 214.5Q3089 196 3138 196L3138 196Q3191 196 3223 216.5Q3255 237 3272 270L3272 270L3290 270Q3307 238 3338 217Q3369 196 3426 196L3426 196Q3472 196 3509.5 215.5Q3547 235 3569.5 274.5Q3592 314 3592 374L3592 374L3592 700L3466 700L3466 383Q3466 342 3445 321.5Q3424 301 3386 301L3386 301Q3343 301 3319.5 328.5Q3296 356 3296 407L3296 407L3296 700L3170 700L3170 383Q3170 342 3149 321.5Q3128 301 3090 301L3090 301Q3047 301 3023.5 328.5Q3000 356 3000 407L3000 407L3000 700Z";
const ARCO_VIOLETA = "M1566.5 273.3A196 196 0 1 1 1307.3 532.5";
const ARCO_VERDE = "M1307.3 371.5A196 196 0 0 1 1405.5 273.3";

// auto: texto Tinta en modo claro y Hueso en modo oscuro (sigue al sistema).
const TONOS = {
  auto: { texto: "currentColor", anillo: "#5B3DF5", final: "#22C55E" },
  claro: { texto: "#0E0E1A", anillo: "#5B3DF5", final: "#22C55E" },
  oscuro: { texto: "#F6F5FB", anillo: "#5B3DF5", final: "#22C55E" },
  blanco: { texto: "#FFFFFF", anillo: "#FFFFFF", final: "#22C55E" },
} as const;

export function Logo({ tono = "auto", className = "h-6 w-auto" }: { tono?: keyof typeof TONOS; className?: string }) {
  const c = TONOS[tono];
  return (
    <svg viewBox="70 0 3522 714" role="img" aria-label="Kuorum" className={`${tono === "auto" ? "text-texto" : ""} ${className}`}>
      <path d={LETRAS} fill={c.texto} />
      <path d={ARCO_VIOLETA} fill="none" stroke={c.anillo} strokeWidth={132} strokeLinecap="round" />
      <path d={ARCO_VERDE} fill="none" stroke={c.final} strokeWidth={132} strokeLinecap="round" />
    </svg>
  );
}

// Logo que lleva al inicio: "/" en las pantallas públicas y "/panel" (Mis
// ofertas) dentro del panel. Mide 44 px de alto para tocarlo fácil, con margen
// negativo para no mover el resto de la pantalla.
export function LogoEnlace({
  href = "/",
  className = "mx-1 h-5 w-auto lg:h-6",
  tono,
  alinear = "self-start",
}: {
  href?: "/" | "/panel";
  className?: string;
  // self-start en la columna de Pagina; "" dentro de un encabezado en fila.
  alinear?: string;
  tono?: keyof typeof TONOS;
}) {
  return (
    <Link
      href={href}
      aria-label={href === "/panel" ? "Kuorum: ir a Mis ofertas" : "Kuorum: ir al inicio"}
      className={`-my-3 inline-flex min-h-11 items-center rounded-campo ${alinear}`}
    >
      <Logo tono={tono} className={className} />
    </Link>
  );
}
