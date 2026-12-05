import type { NextConfig } from "next";

const esDesarrollo = process.env.NODE_ENV === "development";

// Origen de Supabase (https://xxxx.supabase.co) para connect-src: el navegador
// solo habla con Supabase si algún componente de cliente usa
// src/lib/supabase/client.ts (Auth o Realtime); https y wss.
function origenSupabase(): string[] {
  try {
    const { origin } = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return [origin, origin.replace(/^http/, "ws")];
  } catch {
    return [];
  }
}

// CSP sin nonces: con Cache Components y Partial Prefetching las páginas tienen
// un cascarón estático, y un nonce por petición obligaría a renderizar todo en
// cada visita (node_modules/next/dist/docs/app/guides/content-security-policy.md).
// Por eso los scripts en línea de Next van con 'unsafe-inline'; lo demás queda
// cerrado: sin plugins, sin <base> ajeno, formularios solo al propio sitio y sin
// iframes de otros sitios (anti-clickjacking). Los QR de pey llegan como data:.
// 'unsafe-eval' solo en desarrollo (React lo usa para depurar).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${esDesarrollo ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  ["connect-src 'self'", ...origenSupabase()].join(" "),
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function permisos(camara: string): string {
  return [camara, "microphone=()", "geolocation=()", "payment=()", "usb=()"].join(", ");
}

const seguridad = [
  { key: "Content-Security-Policy", value: csp },
  // Para navegadores que no entienden frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  // Las rutas llevan tokens (invitación, apartado, comprobante): a otros sitios
  // solo se manda el dominio, nunca la ruta completa.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Nada de cámara (salvo en /panel, abajo), micrófono,
  // ubicación ni pagos del navegador. Compartir (navigator.share) y copiar al
  // portapapeles siguen permitidos.
  { key: "Permissions-Policy", value: permisos("camera=()") },
];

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
      "/o/:slug/espera/:ruta*",
      "/o/:slug/recuperar",
      "/o/:slug/en-vivo",
      "/api/:ruta*",
    ]
      .map((source) => ({ source, headers: noIndexar }))
      // Encabezados de seguridad en todas las respuestas (páginas, APIs e imágenes OG).
      .concat({ source: "/(.*)", headers: seguridad })
      // Check-in en la entrada (/panel/[oferta]/entrada) lee el QR con la cámara,
      // solo desde el propio sitio. Se permite en todo /panel (solo organizadores
      // con sesión) porque el encabezado es del documento y se llega ahí con
      // navegación del lado del cliente. Va al final porque, si dos reglas ponen
      // el mismo encabezado, gana la última.
      .concat(
        ["/panel", "/panel/:ruta*"].map((source) => ({
          source,
          headers: [{ key: "Permissions-Policy", value: permisos("camera=(self)") }],
        })),
      );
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
