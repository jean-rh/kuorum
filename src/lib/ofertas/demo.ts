// Ofertas de demostración (scripts/crear-demos.ts). Compartido por cliente y servidor.

export const SLUGS_DEMO = {
  evento: "demo-evento",
  equipos: "demo-equipos",
  preventa: "demo-preventa",
  producto: "demo-producto",
} as const;

// También las de la cuenta del jurado (scripts/jurado.ts), que llevan slug "jurado-".
export const esDemo = (slug: string) => slug.startsWith("demo-") || slug.startsWith("jurado-");
