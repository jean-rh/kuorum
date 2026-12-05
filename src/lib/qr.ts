import "server-only";

import QRCode from "qrcode";

// QR dibujado en el servidor como un solo trazo SVG (un cuadrito por módulo
// oscuro), con 4 módulos de margen blanco para que cualquier cámara lo lea.
// Lo usan el comprobante (/c/[codigo]) y la invitación del equipo (/e/[token]).
// La URL siempre sale de `absoluta` (src/lib/sitio.ts), nunca de los
// encabezados de la petición.

export type QrSvg = { url: string; tamano: number; trazo: string };

export function qrSvg(url: string): QrSvg {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: "M" });
  const margen = 4;
  let trazo = "";
  for (let fila = 0; fila < modules.size; fila++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(fila, col)) trazo += `M${col + margen} ${fila + margen}h1v1h-1z`;
    }
  }
  return { url, tamano: modules.size + margen * 2, trazo };
}
