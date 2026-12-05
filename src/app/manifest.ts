import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kuorum",
    short_name: "Kuorum",
    description: "Cuando todos pagan, tu equipo entra.",
    lang: "es-MX",
    start_url: "/",
    display: "standalone",
    background_color: "#F6F5FB",
    theme_color: "#5B3DF5",
    icons: [
      { src: "/marca/icono-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/marca/icono-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/marca/icono-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
