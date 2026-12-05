import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Páginas privadas o personales: no se indexan. Las páginas también llevan
  // <meta name="robots" content="noindex">; el encabezado cubre además las
  // respuestas que no son HTML (exportar CSV, APIs).
  async headers() {
    const noIndexar = [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }];
    return [
      "/panel",
      "/panel/:ruta*",
      "/entrar",
      "/e/:ruta*",
      "/c/:ruta*",
      "/o/:slug/apartado/:ruta*",
      "/o/:slug/equipo/:ruta*",
      "/o/:slug/recuperar",
      "/api/:ruta*",
    ].map((source) => ({ source, headers: noIndexar }));
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
