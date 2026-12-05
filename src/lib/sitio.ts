// URL pública del sitio, para metadataBase, sitemap.xml, robots.txt y JSON-LD.
// SITIO_URL manda; en Vercel, el dominio de producción del proyecto; en
// desarrollo, localhost. No depende de la petición, así se puede prerenderizar.
export function urlDelSitio(): URL {
  const configurada = process.env.SITIO_URL;
  if (configurada) {
    try {
      return new URL(configurada);
    } catch {
      // Valor mal escrito: se sigue con lo demás.
    }
  }
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (vercel) return new URL(`https://${vercel}`);
  return new URL("http://localhost:3000");
}

export const absoluta = (ruta: string) => new URL(ruta, urlDelSitio()).toString();
