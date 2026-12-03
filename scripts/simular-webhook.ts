// Simula un webhook codi.qr.payment_received de pey, firmado con Standard Webhooks.
// Sirve para probar el flujo sin cobros reales mientras se activa la cuenta CoDi.
//
// Uso:
//   npm run webhook:simular                         -> http://localhost:3000/api/webhooks/pey
//   npm run webhook:simular -- <url>                -> otra URL
//   npm run webhook:simular -- --firma-falsa        -> mismo evento con firma inválida (espera 401)
//
// Solo corre en tu computadora: lee PEY_WEBHOOK_SECRET de .env.local.
// La app no tiene ninguna ruta que dispare eventos simulados.
// Formato del evento: https://docs.pey.mx/docs/webhooks/codi/qr/

import { randomBytes, randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import { Webhook } from "standardwebhooks";
import { z } from "zod";

const URL_POR_DEFECTO = "http://localhost:3000/api/webhooks/pey";

// ULID: 10 caracteres de tiempo + 16 aleatorios, en base32 de Crockford.
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function ulid(): string {
  let tiempo = Date.now();
  let parteTiempo = "";
  for (let i = 0; i < 10; i++) {
    parteTiempo = CROCKFORD[tiempo % 32] + parteTiempo;
    tiempo = Math.floor(tiempo / 32);
  }
  const aleatorio = Array.from(randomBytes(16), (b) => CROCKFORD[b % 32]).join("");
  return parteTiempo + aleatorio;
}

function leerArgumentos() {
  const args = process.argv.slice(2);
  const firmaFalsa = args.includes("--firma-falsa");
  const desconocidas = args.filter((a) => a.startsWith("--") && a !== "--firma-falsa");
  if (desconocidas.length > 0) {
    throw new Error(`Opción desconocida: ${desconocidas.join(", ")}`);
  }
  const posicionales = args.filter((a) => !a.startsWith("--"));
  if (posicionales.length > 1) {
    throw new Error("Solo se acepta una URL de destino.");
  }
  const url = z
    .url({ protocol: /^https?$/ })
    .parse(posicionales[0] ?? URL_POR_DEFECTO);
  return { url, firmaFalsa };
}

async function main() {
  const { url, firmaFalsa } = leerArgumentos();

  if (!existsSync(".env.local")) {
    throw new Error("No existe .env.local en la raíz del proyecto.");
  }
  process.loadEnvFile(".env.local");
  const secreto = process.env.PEY_WEBHOOK_SECRET;
  if (!secreto) {
    throw new Error("Falta PEY_WEBHOOK_SECRET en .env.local.");
  }

  const { hostname } = new URL(url);
  if (hostname !== "localhost" && hostname !== "127.0.0.1") {
    console.warn(
      `Aviso: vas a mandar un evento simulado a ${hostname}. Con el secreto real, ` +
        "ese servidor lo tratará como un pago auténtico.",
    );
  }

  const evento = {
    amount: 0.01,
    apiKeyId: `sim_${ulid()}`,
    codiQrId: `SIM${randomBytes(4).toString("hex").toUpperCase()}`,
    concept: "Prueba Kuorum",
    datePaid: Math.floor(Date.now() / 1000),
    numRef: String(randomInt(1, 10_000_000)),
    transactionId: ulid(),
    type: "codi.qr.payment_received",
  };

  const cuerpo = JSON.stringify(evento);
  const webhookId = `msg_${ulid()}`;
  const fecha = new Date();
  const firma = firmaFalsa
    ? `v1,${randomBytes(32).toString("base64")}`
    : new Webhook(secreto).sign(webhookId, fecha, cuerpo);

  const respuesta = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": webhookId,
      "webhook-timestamp": String(Math.floor(fecha.getTime() / 1000)),
      "webhook-signature": firma,
    },
    body: cuerpo,
  });

  const esperado = firmaFalsa ? 401 : 200;
  console.log(`Evento simulado ${firmaFalsa ? "con firma FALSA " : ""}enviado a ${url}`);
  console.log(`  webhook-id: ${webhookId}`);
  console.log(`  numRef:     ${evento.numRef}`);
  console.log(`  monto:      $${evento.amount} MXN`);
  console.log(`  Respuesta:  ${respuesta.status} (se esperaba ${esperado})`);

  if (respuesta.status !== esperado) {
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  if (error instanceof z.ZodError) {
    console.error("URL de destino inválida. Ejemplo: http://localhost:3000/api/webhooks/pey");
  } else if (error instanceof TypeError && error.message === "fetch failed") {
    console.error("No se pudo conectar. ¿Está corriendo npm run dev?");
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exit(1);
});
