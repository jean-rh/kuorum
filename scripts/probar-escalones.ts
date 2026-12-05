// Prueba el precio escalonado de Todo o nada (0034_precio_escalonado.sql)
// contra la base REAL, con cobros SIMULADOS (PEY_SIMULAR_COBROS: nunca llama a
// pey). Usa el mismo código del servidor: comprometerse, cerrarYCobrar y
// generarCobrosQuorum (src/lib/quorum.ts), que crea los cobros con generarCobro;
// luego cada cobro se confirma con confirmar_pago, como lo haría el webhook.
//
// Cuatro casos: sin escalones, con un escalón alcanzado, con dos (cerrando
// antes de tiempo, como "Cerrar y cobrar ahora") y sin llegar al mínimo.
//
// Regla 8 de CLAUDE.md: nunca toca las demos públicas ni la cuenta del jurado.
// Crea un organizador temporal y ofertas propias con slug "prueba-" y nombre
// "Prueba…", y al terminar (pase o falle) borra cobros, integrantes,
// reservaciones, ofertas y el usuario, en ese orden.
//
// Uso: npm run probar:escalones (corre npm run respaldo antes).

import { randomInt, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { cerrarYCobrar } from "../src/lib/quorum";

process.loadEnvFile(".env.local");

if (process.env.NODE_ENV === "production") {
  console.error("probar:escalones no corre con NODE_ENV=production: los cobros tienen que ser simulados.");
  process.exit(1);
}
// generarCobro lee esta variable en cada cobro: con ella nunca se llama a pey.
process.env.PEY_SIMULAR_COBROS = "true";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const admin = createClient(url, llaveServicio, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

type Resultado = { prueba: string; ok: boolean; detalle: string };
const resultados: Resultado[] = [];
const anotar = (prueba: string, ok: boolean, detalle = "") => resultados.push({ prueba, ok, detalle });

const creados = { usuario: null as string | null, ofertas: [] as string[], webhooks: [] as string[] };
const sufijo = randomUUID().slice(0, 8);
// Celulares ficticios que no chocan entre corridas.
const celular = () => `55${String(randomInt(0, 100_000_000)).padStart(8, "0")}`;

// Nunca toca ofertas que no sean de prueba de esta corrida.
function esDePrueba(slug: string) {
  return slug.startsWith("prueba-") && !slug.startsWith("demo-") && !slug.startsWith("jurado-");
}

async function crearOferta(caso: string, escalones: { t1?: [number, number]; t2?: [number, number] }) {
  const slug = `prueba-escalones-${caso}-${sufijo}`;
  if (!esDePrueba(slug)) throw new Error(`Slug inesperado: ${slug}`);
  const { data, error } = await admin
    .from("offers")
    .insert({
      owner_id: creados.usuario,
      type: "preventa",
      slug,
      name: `Prueba escalones ${caso}`,
      deadline: new Date(Date.now() + 86_400_000).toISOString(),
      unit_price_cents: 10000,
      units: 20,
      min_units: 3,
      quorum_payment_minutes: 60,
      published: true,
      ...(escalones.t1 ? { tier1_units: escalones.t1[0], tier1_price_cents: escalones.t1[1] } : {}),
      ...(escalones.t2 ? { tier2_units: escalones.t2[0], tier2_price_cents: escalones.t2[1] } : {}),
    })
    .select("id")
    .single();
  if (error) throw new Error(`No se pudo crear la oferta ${caso}: ${error.message}`);
  creados.ofertas.push(data.id);
  return data.id as string;
}

async function apuntar(oferta: string, cantidad = 1) {
  const { data, error } = await admin.rpc("comprometerse", {
    p_offer_id: oferta,
    p_alias: "Prueba",
    p_phone: celular(),
    p_cantidad: cantidad,
  });
  if (error) throw new Error(`comprometerse falló: ${error.message}`);
  return (data as { alcanzo_minimo: boolean }[])[0];
}

async function vencer(oferta: string) {
  const { error } = await admin
    .from("offers")
    .update({ deadline: new Date(Date.now() - 60_000).toISOString() })
    .eq("id", oferta)
    .like("slug", "prueba-%");
  if (error) throw new Error(`No se pudo vencer la oferta: ${error.message}`);
}

type Cobro = { num_ref: string; amount_cents: number; simulated: boolean; status: string };

async function cobrosDe(oferta: string): Promise<{ units: number; status: string; cobros: Cobro[] }[]> {
  const { data, error } = await admin
    .from("reservations")
    .select("units, status, members(charges!charges_member_id_fkey(num_ref, amount_cents, simulated, status))")
    .eq("offer_id", oferta)
    .order("created_at");
  if (error) throw new Error(`No se pudieron leer los cobros: ${error.message}`);
  return (data as unknown as { units: number; status: string; members: { charges: Cobro[] }[] }[]).map((r) => ({
    units: r.units,
    status: r.status,
    cobros: r.members.flatMap((m) => m.charges),
  }));
}

// Lo que haría el webhook firmado de pey con cada cobro simulado.
async function pagarTodo(oferta: string) {
  for (const r of await cobrosDe(oferta)) {
    for (const c of r.cobros) {
      if (c.status !== "pendiente" || !c.simulated) continue;
      const webhookId = `prueba_${randomUUID()}`;
      creados.webhooks.push(webhookId);
      const { error } = await admin.rpc("confirmar_pago", {
        p_webhook_id: webhookId,
        p_num_ref: c.num_ref,
        p_amount_cents: c.amount_cents,
        p_transaction_id: `prueba_${randomUUID()}`,
        p_paid_at: new Date().toISOString(),
      });
      if (error) throw new Error(`confirmar_pago falló: ${error.message}`);
    }
  }
}

// Revisa montos y que todo quede confirmado después de pagar.
async function revisarCobros(caso: string, oferta: string, precio: number) {
  const filas = await cobrosDe(oferta);
  const montosOk = filas.every((r) => r.cobros.length === 1 && r.cobros[0].amount_cents === precio * r.units && r.cobros[0].simulated);
  anotar(
    `${caso}: un cobro simulado por persona de ${precio / 100} × cantidad`,
    montosOk,
    filas.map((r) => `${r.units}×→${r.cobros.map((c) => c.amount_cents / 100).join("/") || "sin cobro"}`).join(", "),
  );
  await pagarTodo(oferta);
  const despues = await cobrosDe(oferta);
  anotar(`${caso}: todo confirmado tras el webhook`, despues.every((r) => r.status === "confirmado"));
}

async function main() {
  const { data: u, error } = await admin.auth.admin.createUser({
    email: `kuorum-prueba-escalones-${sufijo}@example.com`,
    email_confirm: true,
  });
  if (error || !u.user) throw new Error(`No se pudo crear el organizador de prueba: ${error?.message}`);
  creados.usuario = u.user.id;

  // 1. Sin escalones: cobro al llegar al mínimo, precio base (como siempre).
  {
    const o = await crearOferta("sin", {});
    await apuntar(o);
    await apuntar(o);
    const tercero = await apuntar(o);
    anotar("sin escalones: el tercero llega al mínimo", tercero.alcanzo_minimo);
    await cerrarYCobrar(o); // no cierra nada; manda los cobros del quórum
    await revisarCobros("sin escalones", o, 10000);
  }

  // 2. Un escalón alcanzado (5 de 5, el 2 no): $80.
  {
    const o = await crearOferta("uno", { t1: [5, 8000], t2: [8, 7000] });
    for (let i = 0; i < 3; i++) await apuntar(o);
    await apuntar(o, 2);
    const antes = await cobrosDe(o);
    anotar(
      "un escalón: con el mínimo juntado nadie recibe cobro antes del cierre",
      antes.every((r) => r.status === "comprometido" && r.cobros.length === 0),
    );
    const temprano = await cerrarYCobrar(o);
    anotar("un escalón: antes de la fecha límite no cierra solo", temprano === null);
    await vencer(o);
    const cierre = await cerrarYCobrar(o);
    anotar("un escalón: cierra con $80", cierre?.precioCentavos === 8000 && cierre.cobros === 4, JSON.stringify(cierre));
    const otra = await cerrarYCobrar(o);
    anotar("un escalón: un segundo cierre no hace nada", otra === null);
    await revisarCobros("un escalón", o, 8000);
  }

  // 3. Dos escalones (8 pedidos) y cierre anticipado: $70.
  {
    const o = await crearOferta("dos", { t1: [5, 8000], t2: [8, 7000] });
    for (let i = 0; i < 8; i++) await apuntar(o);
    const cierre = await cerrarYCobrar(o, { anticipado: true });
    anotar("dos escalones: cerrar y cobrar ahora con $70", cierre?.precioCentavos === 7000 && cierre.cobros === 8, JSON.stringify(cierre));
    const otra = await cerrarYCobrar(o, { anticipado: true });
    anotar("dos escalones: no se puede disparar dos veces", otra === null);
    await revisarCobros("dos escalones", o, 7000);
  }

  // 4. Sin llegar al mínimo: nadie recibe cobro.
  {
    const o = await crearOferta("sinminimo", { t1: [5, 8000] });
    await apuntar(o);
    await apuntar(o);
    await vencer(o);
    const cierre = await cerrarYCobrar(o);
    const { error: e } = await admin.rpc("cerrar_sin_minimo", { p_offer_id: o });
    const filas = await cobrosDe(o);
    anotar(
      "sin mínimo: no cierra con precio, se cancela y no hay cobros",
      cierre === null && !e && filas.every((r) => r.status === "cancelado" && r.cobros.length === 0),
    );
  }
}

// Borra todo lo de esta corrida, en el orden de la regla 8: cobros,
// integrantes, reservaciones y oferta; al final el usuario temporal.
async function limpiar() {
  for (const oferta of creados.ofertas) {
    const { data: reservaciones } = await admin.from("reservations").select("id").eq("offer_id", oferta);
    const idsR = (reservaciones ?? []).map((r) => r.id);
    const { data: integrantes } = idsR.length
      ? await admin.from("members").select("id").in("reservation_id", idsR)
      : { data: [] };
    const idsM = (integrantes ?? []).map((m) => m.id);
    if (idsM.length) {
      await admin.from("charges").update({ payer_member_id: null }).in("member_id", idsM);
      await admin.from("charges").delete().in("member_id", idsM);
      await admin.from("members").delete().in("id", idsM);
    }
    if (idsR.length) await admin.from("reservations").delete().in("id", idsR);
    const { error } = await admin.from("offers").delete().eq("id", oferta).like("slug", "prueba-escalones-%");
    if (error) console.error(`No se pudo borrar la oferta ${oferta}: ${error.message}`);
  }
  if (creados.webhooks.length) await admin.from("webhook_events").delete().in("webhook_id", creados.webhooks);
  if (creados.usuario) {
    const { error } = await admin.auth.admin.deleteUser(creados.usuario);
    if (error) console.error(`No se pudo borrar el usuario de prueba: ${error.message}`);
  }
}

async function correr() {
  let fallo: unknown = null;
  try {
    await main();
  } catch (e) {
    fallo = e;
  } finally {
    await limpiar();
  }

  for (const r of resultados) console.log(`${r.ok ? "✔" : "✘"} ${r.prueba}${r.detalle ? ` — ${r.detalle}` : ""}`);
  if (fallo) console.error("La prueba se detuvo:", fallo instanceof Error ? fallo.message : fallo);
  const malas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - malas} de ${resultados.length} pasaron. Datos de prueba borrados.`);
  process.exit(fallo || malas ? 1 : 0);
}

void correr();
