// Ofertas de demostración (scripts/crear-demos.ts). Compartido por cliente y servidor.

export const SLUGS_DEMO = {
  evento: "demo-evento",
  equipos: "demo-equipos",
  preventa: "demo-preventa",
  producto: "demo-producto",
} as const;

export const esDemo = (slug: string) => slug.startsWith("demo-");

// Ofertas de ejemplo de la cuenta del jurado (scripts/jurado.ts): slug "jurado-"
// y actividad simulada. Se marcan con este texto en la oferta pública y el panel.
export const esEjemploJurado = (slug: string) => slug.startsWith("jurado-");
export const TEXTO_EJEMPLO = "Oferta de ejemplo · actividad simulada";
