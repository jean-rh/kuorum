// Ofertas de demostración (scripts/crear-demos.ts). Compartido por cliente y servidor.

export const SLUGS_DEMO = {
  evento: "demo-evento",
  equipos: "demo-equipos",
  preventa: "demo-preventa",
  producto: "demo-producto",
} as const;

export const esDemo = (slug: string) => slug.startsWith("demo-");
