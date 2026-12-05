// Precio escalonado de Todo o nada (0034_precio_escalonado.sql), sin la base
// real: aplica todas las migraciones en PGlite y recorre el flujo completo
// (comprometerse, cierre, cobro y webhook) en cuatro casos: sin escalones, con
// un escalón alcanzado, con dos y sin llegar al mínimo.
//
// Los cobros son simulados como los crea generarCobro (src/lib/cobros.ts) con
// PEY_SIMULAR_COBROS: una fila en charges con simulated = true y amount_cents =
// members.share_cents, el monto que puso la base. Luego se confirman con
// confirmar_pago, la misma función que llama el webhook firmado de pey.
// Uso: npm test

import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { escalonesDe, precioVigente, siguienteEscalon } from "../src/lib/ofertas/escalones";
import { validarOferta } from "../src/lib/ofertas/esquema";
import { crearBaseLocal } from "./base-local";

let db: PGlite;
const organizador = randomUUID();
let celulares = 0;
const nuevoCelular = () => `55000${String(++celulares).padStart(5, "0")}`;

before(async () => {
  db = await crearBaseLocal();
  await db.query("insert into auth.users (id, email) values ($1, 'escalones@prueba.local')", [organizador]);
});

after(async () => {
  await db?.close();
});

type Escalones = { t1?: [number, number]; t2?: [number, number] };

// Preventa publicada de prueba: $100 por pedido, 20 pedidos, mínimo 3.
async function crearOferta(escalones: Escalones = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.offers (owner_id, type, slug, name, deadline, unit_price_cents, units, min_units,
       quorum_payment_minutes, published, tier1_units, tier1_price_cents, tier2_units, tier2_price_cents)
     values ($1, 'preventa', $2, 'Prueba escalones', now() + interval '7 days', 10000, 20, 3, 60, true, $3, $4, $5, $6)
     returning id`,
    [
      organizador,
      `prueba-escalones-${randomUUID().slice(0, 8)}`,
      escalones.t1?.[0] ?? null,
      escalones.t1?.[1] ?? null,
      escalones.t2?.[0] ?? null,
      escalones.t2?.[1] ?? null,
    ],
  );
  return rows[0].id;
}

async function apuntar(oferta: string, cantidad = 1) {
  const { rows } = await db.query<{ reservacion: string; alcanzo_minimo: boolean }>(
    "select * from public.comprometerse($1, 'Prueba', $2, $3)",
    [oferta, nuevoCelular(), cantidad],
  );
  return rows[0];
}

async function error(sql: string, parametros: unknown[]): Promise<string | null> {
  try {
    await db.query(sql, parametros);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

const vencer = (oferta: string) =>
  db.query("update public.offers set deadline = now() - interval '1 minute' where id = $1", [oferta]);

const cerrar = async (oferta: string, anticipado = false) =>
  (
    await db.query<{ cobros: number; precio_cents: number; juntados: number }>(
      "select * from public.cerrar_escalonada($1, $2)",
      [oferta, anticipado],
    )
  ).rows;

type Fila = { reservacion: string; status: string; units: number; share_cents: number; cobro_por_generar: boolean; member_id: string };

async function apartados(oferta: string): Promise<Fila[]> {
  const { rows } = await db.query<Fila>(
    `select r.id as reservacion, r.status, r.units, r.cobro_por_generar, m.share_cents, m.id as member_id
     from public.reservations r join public.members m on m.reservation_id = r.id
     where r.offer_id = $1 order by r.created_at`,
    [oferta],
  );
  return rows;
}

// Lo que hace generarCobrosQuorum en modo simulación: reclama cada apartado
// marcado y crea su cobro por members.share_cents; luego llega el "webhook".
async function cobrarYPagarSimulado(oferta: string): Promise<number[]> {
  const montos: number[] = [];
  for (const a of await apartados(oferta)) {
    if (a.status !== "apartado" || !a.cobro_por_generar) continue;
    await db.query("update public.reservations set cobro_por_generar = false where id = $1", [a.reservacion]);
    const numRef = String(randomInt(1, 10_000_000));
    await db.query(
      `insert into public.charges (member_id, num_ref, amount_cents, status, method, expires_at, simulated)
       values ($1, $2, $3, 'pendiente', 'push', now() + interval '1 hour', true)`,
      [a.member_id, numRef, a.share_cents],
    );
    await db.query("select public.confirmar_pago($1, $2, $3, $4, now())", [
      `msg_${randomUUID()}`,
      numRef,
      a.share_cents,
      `tx_${randomUUID()}`,
    ]);
    montos.push(a.share_cents);
  }
  return montos;
}

describe("precio escalonado: cálculo para mostrar", () => {
  const escalones = escalonesDe({ tier1_units: 5, tier1_price_cents: 8000, tier2_units: 8, tier2_price_cents: 7000 });

  test("precio vigente y siguiente escalón", () => {
    assert.equal(precioVigente(10000, escalones, 3), 10000);
    assert.equal(precioVigente(10000, escalones, 5), 8000);
    assert.equal(precioVigente(10000, escalones, 9), 7000);
    assert.deepEqual(siguienteEscalon(escalones, 2), { escalon: { unidades: 5, precioCentavos: 8000 }, faltan: 3 });
    assert.equal(siguienteEscalon(escalones, 8), null);
  });

  test("sin escalones (o base sin 0034) no hay nada que calcular", () => {
    assert.deepEqual(escalonesDe({}), []);
    assert.equal(precioVigente(10000, [], 50), 10000);
  });

  const base = {
    tipo: "preventa",
    terminos: "on",
    nombre: "Prueba escalones",
    descripcion: "",
    fechaLimite: "2099-01-01T10:00",
    precio: "100",
    unidades: "20",
    minimo: "3",
  };

  test("zod acepta escalones válidos y rechaza los que no bajan o no suben", () => {
    const ok = validarOferta({ ...base, escalon1Unidades: "5", escalon1Precio: "80", escalon2Unidades: "8", escalon2Precio: "70" });
    assert.ok(ok.ok);
    if (ok.ok) assert.equal(ok.datos.escalon2Precio, 7000);

    const caro = validarOferta({ ...base, escalon1Unidades: "5", escalon1Precio: "120" });
    assert.ok(!caro.ok && caro.errores.escalon1Precio);

    const bajo = validarOferta({ ...base, escalon1Unidades: "3", escalon1Precio: "80" });
    assert.ok(!bajo.ok && bajo.errores.escalon1Unidades);

    const sinMinimo = validarOferta({ ...base, minimo: "", escalon1Unidades: "5", escalon1Precio: "80" });
    assert.ok(!sinMinimo.ok && sinMinimo.errores.escalon1Unidades);

    const soloDos = validarOferta({ ...base, escalon2Unidades: "8", escalon2Precio: "70" });
    assert.ok(!soloDos.ok && soloDos.errores.escalon1Unidades);
  });
});

describe("precio escalonado: la base", () => {
  test("CHECK rechaza escalones que no bajan de precio", async () => {
    const e = await error(
      `insert into public.offers (owner_id, type, slug, name, deadline, unit_price_cents, units, min_units, tier1_units, tier1_price_cents)
       values ($1, 'preventa', 'prueba-mal', 'Prueba mal', now() + interval '1 day', 10000, 20, 3, 5, 12000)`,
      [organizador],
    );
    assert.match(e ?? "", /offers_escalones_check/);
  });

  test("sin escalones: funciona igual que antes (cobro al llegar al mínimo, precio base)", async () => {
    const oferta = await crearOferta();
    await apuntar(oferta);
    await apuntar(oferta);
    const tercero = await apuntar(oferta);
    assert.equal(tercero.alcanzo_minimo, true);

    const filas = await apartados(oferta);
    assert.ok(filas.every((f) => f.status === "apartado" && f.cobro_por_generar && f.share_cents === 10000));
    assert.match((await error("select * from public.comprometerse($1, 'Prueba', $2, 1)", [oferta, nuevoCelular()])) ?? "", /minimo_alcanzado/);

    await vencer(oferta);
    assert.deepEqual(await cerrar(oferta), [], "cerrar_escalonada no toca ofertas sin escalones");

    assert.deepEqual(await cobrarYPagarSimulado(oferta), [10000, 10000, 10000]);
    assert.ok((await apartados(oferta)).every((f) => f.status === "confirmado"));
  });

  test("un escalón alcanzado: se cobra al cierre con el precio del escalón", async () => {
    const oferta = await crearOferta({ t1: [5, 8000], t2: [8, 7000] });
    await apuntar(oferta);
    await apuntar(oferta);
    const tercero = await apuntar(oferta);
    assert.equal(tercero.alcanzo_minimo, true);

    // Se juntó el mínimo, pero nadie recibe cobro todavía y se sigue apuntando.
    const { rows } = await db.query<{ quorum_reached_at: string | null }>("select quorum_reached_at from public.offers where id = $1", [oferta]);
    assert.ok(rows[0].quorum_reached_at);
    assert.ok((await apartados(oferta)).every((f) => f.status === "comprometido" && !f.cobro_por_generar));
    const cuarto = await apuntar(oferta, 2); // 5 pedidos: llega al escalón 1
    assert.equal(cuarto.alcanzo_minimo, false);

    // Nada de apartados directos ni lista de espera al precio base.
    assert.match((await error("select public.apartar_lugar($1, 'Prueba', $2, 1)", [oferta, nuevoCelular()])) ?? "", /todo_o_nada_no_disponible/);
    assert.match(
      (await error("insert into public.waitlist (offer_id, alias, phone) values ($1, 'Prueba', $2)", [oferta, nuevoCelular()])) ?? "",
      /todo_o_nada_no_disponible/,
    );

    // Antes de la fecha límite no cierra solo.
    assert.deepEqual(await cerrar(oferta), []);

    await vencer(oferta);
    const cierre = await cerrar(oferta);
    assert.deepEqual(cierre, [{ cobros: 4, precio_cents: 8000, juntados: 5 }]);
    assert.deepEqual(await cerrar(oferta), [], "un segundo cierre no hace nada");

    const filas = await apartados(oferta);
    assert.deepEqual(
      filas.map((f) => [f.status, f.units, f.share_cents, f.cobro_por_generar]),
      [
        ["apartado", 1, 8000, true],
        ["apartado", 1, 8000, true],
        ["apartado", 1, 8000, true],
        ["apartado", 2, 16000, true],
      ],
    );
    assert.match((await error("select * from public.comprometerse($1, 'Prueba', $2, 1)", [oferta, nuevoCelular()])) ?? "", /oferta_cerrada/);

    assert.deepEqual(await cobrarYPagarSimulado(oferta), [8000, 8000, 8000, 16000]);
    assert.ok((await apartados(oferta)).every((f) => f.status === "confirmado"));
  });

  test("dos escalones alcanzados con \"Cerrar y cobrar ahora\" (antes de la fecha límite)", async () => {
    const oferta = await crearOferta({ t1: [5, 8000], t2: [8, 7000] });
    // Antes del mínimo, cerrar antes de tiempo no hace nada.
    await apuntar(oferta);
    assert.deepEqual(await cerrar(oferta, true), []);
    for (let i = 0; i < 7; i++) await apuntar(oferta); // 8 pedidos: escalón 2

    const cierre = await cerrar(oferta, true);
    assert.deepEqual(cierre, [{ cobros: 8, precio_cents: 7000, juntados: 8 }]);
    assert.deepEqual(await cerrar(oferta, true), [], "no se puede disparar dos veces");

    const { rows } = await db.query<{ cierre_cobrado_at: string | null; precio_cierre_cents: number }>(
      "select cierre_cobrado_at, precio_cierre_cents from public.offers where id = $1",
      [oferta],
    );
    assert.ok(rows[0].cierre_cobrado_at);
    assert.equal(rows[0].precio_cierre_cents, 7000);
    assert.match((await error("select * from public.comprometerse($1, 'Prueba', $2, 1)", [oferta, nuevoCelular()])) ?? "", /oferta_cerrada/);

    const montos = await cobrarYPagarSimulado(oferta);
    assert.equal(montos.length, 8);
    assert.ok(montos.every((m) => m === 7000));
    assert.ok((await apartados(oferta)).every((f) => f.status === "confirmado"));
  });

  test("sin llegar al mínimo: no se cierra con precio y nadie recibe cobro", async () => {
    const oferta = await crearOferta({ t1: [5, 8000] });
    await apuntar(oferta);
    await apuntar(oferta);
    await vencer(oferta);

    assert.deepEqual(await cerrar(oferta), []);
    assert.deepEqual(await cerrar(oferta, true), []);
    const { rows } = await db.query<{ cancelados: number }>("select public.cerrar_sin_minimo($1) as cancelados", [oferta]);
    assert.equal(rows[0].cancelados, 2);

    assert.ok((await apartados(oferta)).every((f) => f.status === "cancelado" && !f.cobro_por_generar));
    assert.deepEqual(await cobrarYPagarSimulado(oferta), []);
    const cobros = await db.query<{ n: number }>(
      `select count(*)::int as n from public.charges c join public.members m on m.id = c.member_id
       join public.reservations r on r.id = m.reservation_id where r.offer_id = $1`,
      [oferta],
    );
    assert.equal(cobros.rows[0].n, 0);
  });
});
