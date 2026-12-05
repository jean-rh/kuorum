import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Kuorum: Cuando todos pagan, tu equipo entra.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const spaceGrotesk = await readFile(join(process.cwd(), "src/assets/fuentes/SpaceGrotesk-Bold.ttf"));
const logo = await readFile(join(process.cwd(), "public/marca/kuorum-blanco.svg"), "utf8");
const logoSrc = `data:image/svg+xml;base64,${Buffer.from(logo).toString("base64")}`;

// Proporción del logo (viewBox de kuorum-blanco.svg): 3522 × 714.
const ANCHO_LOGO = 640;
const ALTO_LOGO = Math.round((ANCHO_LOGO * 714) / 3522);

export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: "#5B3DF5",
          color: "#FFFFFF",
          fontFamily: "Space Grotesk",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse solo acepta <img> */}
        <img src={logoSrc} width={ANCHO_LOGO} height={ALTO_LOGO} alt="" />
        <div style={{ marginTop: 56, fontSize: 64, lineHeight: 1.1, letterSpacing: "-0.02em", maxWidth: 900 }}>
          Cuando todos pagan, tu equipo entra.
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Space Grotesk", data: spaceGrotesk, style: "normal", weight: 700 }],
    },
  );
}
