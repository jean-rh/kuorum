// Genera un cobro CoDi por QR de $0.01 MXN en pey para probar la integración.
// Uso: npm run cobro:prueba
//
// Ojo: pey no tiene sandbox todavía, así que este cobro es real (en producción).
// Documentación: https://docs.pey.mx/docs/api/create-qr/

import { spawn } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

const URL_PEY = "https://api.pey.mx/codi/qr";
const ARCHIVO_QR = resolve(process.cwd(), "cobro-prueba.png");

const respuestaQr = z.object({
  id: z.string(),
  qrString: z.string(),
  qrImage: z.string().nullish(),
});

function abrir(ruta: string) {
  const [comando, args] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", ruta]]
      : process.platform === "darwin"
        ? ["open", [ruta]]
        : ["xdg-open", [ruta]];
  spawn(comando, args, { detached: true, stdio: "ignore" }).unref();
}

async function main() {
  if (!existsSync(".env.local")) {
    throw new Error("No existe .env.local en la raíz del proyecto.");
  }
  process.loadEnvFile(".env.local");

  const llave = process.env.PEY_API_KEY;
  if (!llave) {
    throw new Error("Falta PEY_API_KEY en .env.local.");
  }

  // numRef: 1 a 7 dígitos. Lo generamos nosotros.
  const numRef = String(randomInt(1, 10_000_000));

  const respuesta = await fetch(URL_PEY, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${llave}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: 0.01,
      concept: "Prueba Kuorum",
      numRef,
      expiration: 360, // mínimo permitido (6 min); 0 lo dejaría vivo para siempre
      generateImage: true,
    }),
  });

  const cuerpo: unknown = await respuesta.json().catch(() => null);
  if (!respuesta.ok) {
    // pey responde { error: { message, type, requestId } }; no incluye la llave.
    console.error(`pey respondió ${respuesta.status}:`, JSON.stringify(cuerpo));
    process.exit(1);
  }

  const qr = respuestaQr.parse(cuerpo);
  if (!qr.qrImage) {
    throw new Error(`pey creó el QR (${qr.id}) pero no devolvió la imagen.`);
  }

  writeFileSync(ARCHIVO_QR, Buffer.from(qr.qrImage, "base64"));

  console.log("Cobro CoDi creado");
  console.log(`  Referencia (numRef): ${numRef}`);
  console.log(`  IDC de Banxico:      ${qr.id}`);
  console.log(`  QR guardado en:      ${ARCHIVO_QR}`);
  console.log("  Expira en 6 minutos.");

  abrir(ARCHIVO_QR);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
