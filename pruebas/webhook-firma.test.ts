// Firma del webhook de pey (Standard Webhooks), sin la base real: llama al
// route handler de src/app/api/webhooks/pey/route.ts con peticiones firmadas
// y sin firmar. En lugar de Supabase hay un servidor local que solo anota qué
// funciones se llamaron, para comprobar que nada sin firma válida llega a
// confirmar_pago (regla 2 de CLAUDE.md).
// Uso: npm test (corre con --conditions=react-server por "server-only").

import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, test } from "node:test";
import { Webhook } from "standardwebhooks";

// Secreto falso, solo para estas pruebas (formato whsec_ + base64).
const SECRETO = `whsec_${Buffer.from("secreto-de-prueba-kuorum-32-bytes").toString("base64")}`;
const OTRO_SECRETO = `whsec_${Buffer.from("otro-secreto-que-no-es-el-bueno!").toString("base64")}`;

type Llamada = { ruta: string; cuerpo: unknown };
let llamadas: Llamada[] = [];
let servidor: Server;
let POST: (request: Request) => Promise<Response>;

before(async () => {
  servidor = createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (parte) => (cuerpo += parte));
    req.on("end", () => {
      llamadas.push({ ruta: req.url ?? "", cuerpo: cuerpo ? JSON.parse(cuerpo) : null });
      res.setHeader("content-type", "application/json");
      res.end(req.url?.startsWith("/rest/v1/rpc/confirmar_pago") ? JSON.stringify("confirmado") : "null");
    });
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
  const { port } = servidor.address() as AddressInfo;

  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${port}`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "llave-falsa-de-prueba";
  process.env.PEY_WEBHOOK_SECRET = SECRETO;

  ({ POST } = await import("../src/app/api/webhooks/pey/route"));
});

after(() => new Promise<void>((listo) => servidor.close(() => listo())));

beforeEach(() => {
  llamadas = [];
  process.env.PEY_WEBHOOK_SECRET = SECRETO;
});

const pagoValido = {
  type: "codi.qr.payment_received",
  numRef: "1234567",
  amount: 250.5,
  transactionId: "tx-prueba-1",
  datePaid: 1_790_000_000,
};

function peticion(cuerpo: string, encabezados: Record<string, string>) {
  return new Request("http://localhost/api/webhooks/pey", {
    method: "POST",
    headers: { "content-type": "application/json", ...encabezados },
    body: cuerpo,
  });
}

function firmada(payload: unknown, opciones: { secreto?: string; id?: string; fecha?: Date } = {}) {
  const cuerpo = JSON.stringify(payload);
  const id = opciones.id ?? "msg_prueba_1";
  const fecha = opciones.fecha ?? new Date();
  const firma = new Webhook(opciones.secreto ?? SECRETO).sign(id, fecha, cuerpo);
  return {
    cuerpo,
    encabezados: {
      "webhook-id": id,
      "webhook-timestamp": String(Math.floor(fecha.getTime() / 1000)),
      "webhook-signature": firma,
    },
  };
}

const llamoConfirmar = () => llamadas.some((l) => l.ruta.startsWith("/rest/v1/rpc/confirmar_pago"));

describe("webhook de pey: firma", () => {
  test("firma válida: confirma el pago con montos en centavos", async () => {
    const { cuerpo, encabezados } = firmada(pagoValido);
    const respuesta = await POST(peticion(cuerpo, encabezados));
    assert.equal(respuesta.status, 200);
    const rpc = llamadas.find((l) => l.ruta.startsWith("/rest/v1/rpc/confirmar_pago"));
    assert.ok(rpc, "no llamó a confirmar_pago");
    assert.deepEqual(rpc.cuerpo, {
      p_webhook_id: "msg_prueba_1",
      p_num_ref: "1234567",
      p_amount_cents: 25050,
      p_transaction_id: "tx-prueba-1",
      p_paid_at: new Date(pagoValido.datePaid * 1000).toISOString(),
    });
  });

  test("sin encabezados de firma: 401 y no toca la base", async () => {
    const respuesta = await POST(peticion(JSON.stringify(pagoValido), {}));
    assert.equal(respuesta.status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("firmada con otro secreto: 401", async () => {
    const { cuerpo, encabezados } = firmada(pagoValido, { secreto: OTRO_SECRETO });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("cuerpo alterado después de firmar (otro monto): 401", async () => {
    const { encabezados } = firmada(pagoValido);
    const alterado = JSON.stringify({ ...pagoValido, amount: 1 });
    assert.equal((await POST(peticion(alterado, encabezados))).status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("webhook-id distinto al firmado: 401", async () => {
    const { cuerpo, encabezados } = firmada(pagoValido);
    assert.equal((await POST(peticion(cuerpo, { ...encabezados, "webhook-id": "msg_otro" }))).status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("timestamp viejo (10 minutos): 401 aunque la firma sea correcta", async () => {
    const { cuerpo, encabezados } = firmada(pagoValido, { fecha: new Date(Date.now() - 10 * 60_000) });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("timestamp en el futuro (10 minutos): 401", async () => {
    const { cuerpo, encabezados } = firmada(pagoValido, { fecha: new Date(Date.now() + 10 * 60_000) });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 401);
    assert.equal(llamadas.length, 0);
  });

  test("sin PEY_WEBHOOK_SECRET en el entorno: 500 y no toca la base", async () => {
    delete process.env.PEY_WEBHOOK_SECRET;
    const { cuerpo, encabezados } = firmada(pagoValido);
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 500);
    assert.equal(llamadas.length, 0);
  });
});

describe("webhook de pey: firma válida pero sin pago que confirmar", () => {
  test("otro tipo de evento: 200 y se ignora", async () => {
    const { cuerpo, encabezados } = firmada({ type: "account.updated" });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 200);
    assert.equal(llamoConfirmar(), false);
  });

  test("pago con forma inesperada (numRef de 8 dígitos): 200 sin confirmar", async () => {
    const { cuerpo, encabezados } = firmada({ ...pagoValido, numRef: "12345678" });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 200);
    assert.equal(llamoConfirmar(), false);
  });

  test("monto negativo: 200 sin confirmar", async () => {
    const { cuerpo, encabezados } = firmada({ ...pagoValido, amount: -5 });
    assert.equal((await POST(peticion(cuerpo, encabezados))).status, 200);
    assert.equal(llamoConfirmar(), false);
  });
});
