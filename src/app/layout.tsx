import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { urlDelSitio } from "@/lib/sitio";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Hace absolutas las URLs de imágenes OG y canonical.
  metadataBase: urlDelSitio(),
  title: "Kuorum",
  description: "Cuando todos pagan, tu equipo entra.",
  applicationName: "Kuorum",
  openGraph: { siteName: "Kuorum", locale: "es_MX", type: "website" },
  twitter: { card: "summary_large_image" },
};

// La barra del navegador toma el color del fondo: Hueso en claro, Tinta en oscuro.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F5FB" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0E1A" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-MX"
      className={`${inter.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
