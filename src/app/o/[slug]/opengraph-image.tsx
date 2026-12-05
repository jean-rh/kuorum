import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { io } from "next/cache";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { textoFechaCorta, textoUbicacion } from "@/lib/ofertas/evento";
import { obtenerOfertaPublica } from "@/lib/ofertas/publica";
import { TEXTOS_TIPO, formatearPesos, textosUnidad } from "@/lib/ofertas/textos";

// Vista previa del link de cada oferta (WhatsApp, Discord, iMessage…): logo,
// nombre, precio y disponibilidad con la paleta de Kuorum. Se arma en cada
// petición porque la disponibilidad cambia; los servicios la guardan un rato.
export const alt = "Oferta en Kuorum";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const VIOLETA = "#5B3DF5";
const VERDE = "#22C55E";
const AMBAR = "#F59E0B";
const CORAL = "#F43F5E";
const TINTA = "#0E0E1A";
const HUESO = "#F6F5FB";

const spaceGrotesk = await readFile(join(process.cwd(), "src/assets/fuentes/SpaceGrotesk-Bold.ttf"));
const logo = await readFile(join(process.cwd(), "public/marca/kuorum-blanco.svg"), "utf8");
const logoSrc = `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`;

// Proporción del logo (viewBox de kuorum-blanco.svg): 3522 × 714.
const ANCHO_LOGO = 260;
const ALTO_LOGO = Math.round((ANCHO_LOGO * 714) / 3522);

const numero = (n: number) => n.toLocaleString("es-MX");

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const o = await obtenerOfertaPublica((await params).slug);
  await io();
  const ahora = Date.now();

  let contenido: ReactNode;
  if (!o) {
    contenido = (
      <div style={{ display: "flex", fontSize: 64, lineHeight: 1.1, maxWidth: 900 }}>
        Cuando todos pagan, tu equipo entra.
      </div>
    );
  } else {
    const u = textosUnidad(o.type, o.group_size);
    const cerrada = new Date(o.deadline).getTime() <= ahora;
    const cancelada = cerrada && o.min_units !== null && !o.quorum_reached_at;
    const juntando = !cerrada && o.min_units !== null && !o.quorum_reached_at && o.juntados !== null;
    const disponibles = o.disponibles;
    const agotada = disponibles === 0;

    // Línea de estado y barra: "5 de 8 equipos disponibles" o, en Todo o nada, "9 de 15 · faltan 6".
    let estado: string | null = null;
    let color = VIOLETA;
    let porcentaje = 0;
    if (cancelada) {
      estado = "Cancelada: no se juntó el mínimo";
      color = CORAL;
    } else if (juntando && o.min_units) {
      const juntados = o.juntados ?? 0;
      estado = `${numero(juntados)} de ${numero(o.min_units)} ${u.plural} · faltan ${numero(Math.max(0, o.min_units - juntados))}`;
      color = AMBAR;
      porcentaje = Math.min(100, (juntados / o.min_units) * 100);
    } else if (cerrada) {
      estado = "Cerrada";
      color = CORAL;
    } else if (agotada) {
      estado = "Agotado";
      color = CORAL;
      porcentaje = 100;
    } else if (disponibles !== null) {
      estado = `${numero(disponibles)} de ${numero(o.units)} ${u.plural} disponibles`;
      color = disponibles <= Math.max(1, Math.ceil(o.units * 0.2)) ? AMBAR : VERDE;
      porcentaje = Math.min(100, ((o.units - disponibles) / o.units) * 100);
    }

    const nombre = o.name.length > 80 ? `${o.name.slice(0, 79).trimEnd()}…` : o.name;
    const tamanoNombre = nombre.length > 50 ? 52 : nombre.length > 28 ? 62 : 80;
    const cuandoDonde = [textoFechaCorta(o), textoUbicacion(o)].filter(Boolean).join(" · ");
    const lineaEvento = cuandoDonde.length > 60 ? `${cuandoDonde.slice(0, 59).trimEnd()}…` : cuandoDonde;
    const etiquetas = [TEXTOS_TIPO[o.type]?.nombre ?? "Oferta", o.min_units ? "Todo o nada" : null].filter(
      (e): e is string => e !== null,
    );

    contenido = (
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, width: "100%" }}>
        <div style={{ display: "flex", gap: 14 }}>
          {etiquetas.map((e, i) => (
            <div
              key={e}
              style={{
                display: "flex",
                padding: "8px 20px",
                borderRadius: 999,
                fontSize: 24,
                textTransform: "uppercase",
                letterSpacing: "0.04em",
                background: i === 0 ? VIOLETA : "rgba(245, 158, 11, 0.18)",
                color: i === 0 ? "#FFFFFF" : AMBAR,
              }}
            >
              {e}
            </div>
          ))}
        </div>

        <div
          style={{
            display: "flex",
            marginTop: 28,
            fontSize: tamanoNombre,
            lineHeight: 1.05,
            letterSpacing: "-0.02em",
            maxWidth: 1040,
          }}
        >
          {nombre}
        </div>

        {lineaEvento ? (
          <div style={{ display: "flex", marginTop: 18, fontSize: 32, color: "rgba(246, 245, 251, 0.8)" }}>
            {lineaEvento.charAt(0).toUpperCase() + lineaEvento.slice(1)}
          </div>
        ) : null}

        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto", paddingTop: 28 }}>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 16 }}>
            <div style={{ display: "flex", fontSize: 64, letterSpacing: "-0.02em" }}>
              {formatearPesos(o.unit_price_cents)}
            </div>
            <div style={{ display: "flex", fontSize: 32, paddingBottom: 8, color: "rgba(246, 245, 251, 0.7)" }}>
              {o.group_size >= 2 ? `por persona · equipos de ${o.group_size}` : `por ${u.precioPor}`}
            </div>
          </div>
          {estado ? (
            <div style={{ display: "flex", flexDirection: "column", marginTop: 24 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 34 }}>
                <div style={{ display: "flex", width: 18, height: 18, borderRadius: 999, background: color }} />
                {estado}
              </div>
              {!cerrada ? (
                <div
                  style={{
                    display: "flex",
                    marginTop: 18,
                    width: "100%",
                    height: 16,
                    borderRadius: 999,
                    background: "rgba(246, 245, 251, 0.12)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      width: `${Math.max(porcentaje, 2)}%`,
                      height: 16,
                      borderRadius: 999,
                      background: color,
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "56px 80px 64px",
          background: TINTA,
          color: HUESO,
          fontFamily: "Space Grotesk",
          borderTop: `12px solid ${VIOLETA}`,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 36 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse solo acepta <img> */}
          <img src={logoSrc} width={ANCHO_LOGO} height={ALTO_LOGO} alt="" />
          <div style={{ display: "flex", fontSize: 26, color: "rgba(246, 245, 251, 0.6)" }}>Paga con CoDi</div>
        </div>
        {contenido}
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Space Grotesk", data: spaceGrotesk, style: "normal", weight: 700 }],
    },
  );
}
