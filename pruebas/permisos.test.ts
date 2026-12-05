// Permisos de la base, sin la base real: aplica todas las migraciones en PGlite
// (Postgres en memoria) y revisa lo mismo que `npm run probar:permisos` con la
// llave pública, más el aislamiento entre dos organizadores con sesión.
// Uso: npm test

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { comoRol, crearBaseLocal } from "./base-local";

let db: PGlite;
const organizadorA = randomUUID();
const organizadorB = randomUUID();
let ofertaPublicadaA = "";
let ofertaBorradorA = "";

// Columnas que leen /o/[slug], su imagen OG y el sitemap (0026_columnas_publicas.sql).
const COLUMNAS_PUBLICAS =
  "id, slug, type, name, description, deadline, unit_price_cents, units, group_size, min_units, max_per_person, payment_window_minutes, quorum_payment_minutes, quorum_reached_at, event_starts_at, event_ends_at, location_type, venue_name, venue_address, online_platform, tier1_units, tier1_price_cents, tier2_units, tier2_price_cents, cierre_cobrado_at, precio_cierre_cents, updated_at";

before(async () => {
  db = await crearBaseLocal();
  await db.query("insert into auth.users (id, email) values ($1, 'a@prueba.local'), ($2, 'b@prueba.local')", [
    organizadorA,
    organizadorB,
  ]);
  const insertar = `
    insert into public.offers (owner_id, type, slug, name, deadline, unit_price_cents, units, published, event_starts_at)
    values ($1, 'evento', $2, $3, now() + interval '7 days', 10000, 10, $4, now() + interval '8 days')
    returning id`;
  ofertaPublicadaA = (await db.query<{ id: string }>(insertar, [organizadorA, "prueba-publicada", "Prueba publicada", true])).rows[0].id;
  ofertaBorradorA = (await db.query<{ id: string }>(insertar, [organizadorA, "prueba-borrador", "Prueba borrador", false])).rows[0].id;

  // Un apartado con su integrante y su cobro, para que haya algo que proteger.
  const reservacion = (
    await db.query<{ id: string }>(
      `insert into public.reservations (offer_id, kind, units, status, expires_at, holder_alias)
       values ($1, 'individual', 1, 'apartado', now() + interval '10 minutes', 'Prueba') returning id`,
      [ofertaPublicadaA],
    )
  ).rows[0].id;
  const integrante = (
    await db.query<{ id: string }>(
      `insert into public.members (reservation_id, alias, phone, share_cents)
       values ($1, 'Prueba', '5500000000', 10000) returning id`,
      [reservacion],
    )
  ).rows[0].id;
  await db.query(
    `insert into public.charges (member_id, num_ref, amount_cents, status) values ($1, '1234567', 10000, 'pendiente')`,
    [integrante],
  );
});

after(async () => {
  await db?.close();
});

// Pasa si Postgres la rechaza o si no regresa filas.
async function sinFilas(
  rol: "anon" | "authenticated",
  sql: string,
  parametros: unknown[] = [],
  usuario?: string,
) {
  const { filas, error } = await comoRol(db, rol, sql, parametros, usuario);
  if (error) return;
  assert.equal(filas.length, 0, `regresó ${filas.length} fila(s): ${JSON.stringify(filas[0])}`);
}

// Pasa solo si la escritura se rechaza por permisos o RLS (42501) o no toca filas.
async function escrituraBloqueada(rol: "anon" | "authenticated", sql: string, parametros: unknown[] = [], usuario?: string) {
  const { filas, error } = await comoRol(db, rol, sql, parametros, usuario);
  if (error) {
    assert.equal(error.code, "42501", `falló, pero no por permisos: ${error.code} ${error.message}`);
    return;
  }
  assert.equal(filas.length, 0, `escribió ${filas.length} fila(s)`);
}

describe("llave pública sin sesión (anon)", () => {
  for (const tabla of ["members", "charges", "webhook_events", "reservations", "waitlist"]) {
    test(`no lee ${tabla}`, () => sinFilas("anon", `select * from public.${tabla}`));
  }

  test("no crea ofertas", () =>
    escrituraBloqueada(
      "anon",
      `insert into public.offers (owner_id, type, slug, name, deadline, unit_price_cents, units, published)
       values ($1, 'evento', 'prueba-anon', 'Prueba anon', now() + interval '1 day', 100, 1, true) returning id`,
      [randomUUID()],
    ));

  test("no ve ofertas sin publicar", () => sinFilas("anon", "select id from public.offers where published = false"));

  test("no lee owner_id ni términos de las publicadas", async () => {
    await sinFilas("anon", "select owner_id from public.offers where published");
    await sinFilas("anon", "select terminos_version, terminos_aceptados_en, created_at from public.offers where published");
    await sinFilas("anon", "select * from public.offers where published");
  });

  test("control: sí lee las columnas públicas de la oferta publicada", async () => {
    const { filas, error } = await comoRol(db, "anon", `select ${COLUMNAS_PUBLICAS} from public.offers where published`);
    assert.equal(error, null, error?.message);
    assert.deepEqual(
      filas.map((f) => f.id),
      [ofertaPublicadaA],
    );
  });

  const oferta = randomUUID();
  const funcionesDeLectura: [string, unknown[]][] = [
    ["select * from public.mis_ofertas_resumen()", []],
    ["select * from public.mis_apartados($1)", [oferta]],
    ["select * from public.mis_metricas_oferta($1)", [oferta]],
    ["select * from public.mis_comprobantes($1)", [oferta]],
    ["select * from public.exportar_apartados($1)", [oferta]],
    ["select * from public.mis_pagos_por_atender()", []],
    ["select * from public.mis_alertas()", []],
    ["select * from public.mis_entradas($1)", [oferta]],
    ["select * from public.mis_lista_espera($1)", [oferta]],
    ["select * from public.estado_lista_espera($1)", ["0".repeat(64)]],
  ];
  for (const [sql, parametros] of funcionesDeLectura) {
    test(`panel y espera: ${sql.match(/public\.(\w+)/)![1]} no regresa nada`, () => sinFilas("anon", sql, parametros));
  }

  const funcionesDeEscritura: [string, unknown[]][] = [
    ["select public.resolver_pago($1)", ["1234567"]],
    ["select public.registrar_entrada($1, $2)", [oferta, "1234567"]],
    ["select public.unirse_lista_espera($1, $2, $3)", [oferta, "Prueba", "5500000000"]],
    ["select public.promover_lista_espera($1)", [oferta]],
  ];
  for (const [sql, parametros] of funcionesDeEscritura) {
    test(`no puede ejecutar ${sql.match(/public\.(\w+)/)![1]}`, async () => {
      const { error } = await comoRol(db, "anon", sql, parametros);
      assert.ok(error, "se ejecutó sin sesión");
      assert.equal(error.code, "42501", `falló, pero no por permisos: ${error.code} ${error.message}`);
    });
  }
});

describe("organizador con sesión (authenticated)", () => {
  test("no crea, edita ni borra ofertas directo (0024_ofertas_servidor.sql)", async () => {
    await escrituraBloqueada(
      "authenticated",
      `insert into public.offers (owner_id, type, slug, name, deadline, unit_price_cents, units)
       values ($1, 'evento', 'prueba-directa', 'Prueba directa', now() + interval '1 day', 100, 1) returning id`,
      [organizadorA],
      organizadorA,
    );
    await escrituraBloqueada(
      "authenticated",
      "update public.offers set unit_price_cents = 1 where id = $1 returning id",
      [ofertaPublicadaA],
      organizadorA,
    );
    await escrituraBloqueada("authenticated", "delete from public.offers where id = $1 returning id", [ofertaPublicadaA], organizadorA);
  });

  test("no lee members, charges ni reservations", async () => {
    for (const tabla of ["members", "charges", "reservations", "webhook_events"]) {
      await sinFilas("authenticated", `select * from public.${tabla}`, [], organizadorA);
    }
  });

  test("ve sus ofertas en el panel", async () => {
    const { filas, error } = await comoRol<{ id: string }>(
      db,
      "authenticated",
      "select * from public.mis_ofertas_resumen()",
      [],
      organizadorA,
    );
    assert.equal(error, null, error?.message);
    const ids = filas.map((f) => f.id).sort();
    assert.deepEqual(ids, [ofertaPublicadaA, ofertaBorradorA].sort());
  });

  test("no ve las ofertas, apartados ni cobros de otro organizador", async () => {
    await sinFilas("authenticated", "select * from public.mis_ofertas_resumen()", [], organizadorB);
    for (const funcion of ["mis_apartados", "mis_comprobantes", "exportar_apartados", "mis_entradas", "mis_lista_espera"]) {
      await sinFilas("authenticated", `select * from public.${funcion}($1)`, [ofertaPublicadaA], organizadorB);
    }
    await sinFilas("authenticated", "select * from public.mis_pagos_por_atender()", [], organizadorB);
  });
});
