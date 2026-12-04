// Simula un webhook de pago CoDi de pey, firmado con Standard Webhooks.
// Sirve para probar el flujo sin cobros reales mientras se activa la cuenta CoDi.
//
// Uso:
//   npm run webhook:simular                         -> http://localhost:3000/api/webhooks/pey
//   npm run webhook:simular -- <url>                -> otra URL
//   npm run webhook:simular -- --firma-falsa        -> mismo evento con firma inválida (espera 401)
//   npm run webhook:simular -- --numRef 1234567 --monto 200
//                                                   -> paga un apartado concreto (QR)
//   npm run webhook:simular -- --numRef 1234567 --monto 200 --push
//                                                   -> lo mismo, como pago de notificación push
//
// Sin --numRef / --monto se usan un numRef aleatorio y $0.01.
// La página del apartado en modo simulación muestra el comando exacto.
//
// Solo corre en tu computadora: lee PEY_WEBHOOK_SECRET de .env.local.
// La app no tiene ninguna ruta que dispare eventos simulados.
// Formato del evento: https://docs.pey.mx/docs/webhooks/codi/qr/ y https://docs.pey.mx/docs/webhooks/codi/pn/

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

const OPCIONES_CON_VALOR = ["--numRef", "--monto"] as const;
const BANDERAS = ["--firma-falsa", "--push"] as const;

const numRefValido = z.string().regex(/^[0-9]{1,7}$/, "--numRef debe tener de 1 a 7 dígitos, por ejemplo --numRef 1234567");
// Pesos con hasta 2 decimales, como los manda pey: "200", "199.50".
const montoValido = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "--monto va en pesos, por ejemplo --monto 200 o --monto 199.50")
  .transform(Number)
  .pipe(z.number().positive("--monto debe ser mayor a 0").max(1_000_000, "--monto no puede pasar de 1,000,000"));

function leerArgumentos() {
  const args = process.argv.slice(2);
  const valores: Partial<Record<(typeof OPCIONES_CON_VALOR)[number], string>> = {};
  const banderas = new Set<string>();
  const posicionales: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) {
      posicionales.push(arg);
      continue;
    }
    const [nombre, enLinea] = arg.split("=", 2);
    if ((OPCIONES_CON_VALOR as readonly string[]).includes(nombre)) {
      const valor = enLinea ?? args[++i];
      if (valor === undefined || valor.startsWith("--")) throw new Error(`Falta el valor de ${nombre}.`);
      valores[nombre as (typeof OPCIONES_CON_VALOR)[number]] = valor;
    } else if ((BANDERAS as readonly string[]).includes(arg)) {
      banderas.add(arg);
    } else {
      throw new Error(`Opción desconocida: ${arg}`);
    }
  }

  if (posicionales.length > 1) {
    throw new Error("Solo se acepta una URL de destino.");
  }
  const url = z
    .url({ protocol: /^https?$/ })
    .parse(posicionales[0] ?? URL_POR_DEFECTO);

  return {
    url,
    firmaFalsa: banderas.has("--firma-falsa"),
    push: banderas.has("--push"),
    numRef: valores["--numRef"] !== undefined ? numRefValido.parse(valores["--numRef"]) : undefined,
    monto: valores["--monto"] !== undefined ? montoValido.parse(valores["--monto"]) : undefined,
  };
}

async function main() {
  const { url, firmaFalsa, push, numRef, monto } = leerArgumentos();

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

  // El evento de push no trae codiQrId (ver docs de codi.pn.payment_received).
  const evento = {
    amount: monto ?? 0.01,
    apiKeyId: `sim_${ulid()}`,
    ...(push ? {} : { codiQrId: `SIM${randomBytes(4).toString("hex").toUpperCase()}` }),
    concept: "Prueba Kuorum",
    datePaid: Math.floor(Date.now() / 1000),
    numRef: numRef ?? String(randomInt(1, 10_000_000)),
    transactionId: ulid(),
    type: push ? "codi.pn.payment_received" : "codi.qr.payment_received",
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
  console.log(`  tipo:       ${evento.type}`);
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
    const propio = error.issues.find((i) => i.message.startsWith("--"));
    console.error(propio?.message ?? "URL de destino inválida. Ejemplo: http://localhost:3000/api/webhooks/pey");
  } else if (error instanceof TypeError && error.message === "fetch failed") {
    console.error("No se pudo conectar. ¿Está corriendo npm run dev?");
  } else {
    console.error(error instanceof Error ? error.message : error);
  }
  process.exit(1);
});
