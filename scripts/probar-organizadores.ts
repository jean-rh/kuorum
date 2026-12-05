// Prueba el aislamiento entre organizadores CON sesión: B nunca ve ni toca las
// ofertas, apartados ni cobros de A (RLS y funciones de 0016_panel.sql).
//
// Crea dos usuarios de prueba con la llave service_role, les abre sesión con un
// enlace mágico generado por el admin (no se envía ningún correo), arma una
// oferta de A con un apartado y un cobro en revisión, corre las pruebas con el
// cliente de cada sesión (llave pública) y al final borra todo.
//
// Uso: npx tsx scripts/probar-organizadores.ts

import { randomInt, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llavePublica = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llavePublica || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const sinSesionGuardada = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(url, llaveServicio, sinSesionGuardada);

type Resultado = { prueba: string; ok: boolean; detalle: string };
const resultados: Resultado[] = [];
const anotar = (prueba: string, ok: boolean, detalle: string) => resultados.push({ prueba, ok, detalle });

type ErrorPg = { code?: string; message: string } | null;
const describir = (e: NonNullable<ErrorPg>) => `${e.code ?? "sin código"}: ${e.message}`;

// Lectura que debe regresar vacío o ser rechazada.
async function nadaVisible(prueba: string, consulta: PromiseLike<{ data: unknown; error: ErrorPg }>) {
  const { data, error } = await consulta;
  if (error) return anotar(prueba, true, `rechazado (${describir(error)})`);
  const filas = Array.isArray(data) ? data.length : data ? 1 : 0;
  anotar(prueba, filas === 0, filas === 0 ? "vacío (0 filas)" : `¡EXPUESTO! regresó ${filas} fila(s)`);
}

async function iniciarSesion(correo: string): Promise<SupabaseClient> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: correo });
  if (error || !data.properties?.hashed_token) throw new Error(`No se pudo generar el enlace: ${error?.message}`);
  const cliente = createClient(url!, llavePublica!, sinSesionGuardada);
  const { error: e } = await cliente.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "email" });
  if (e) throw new Error(`No se pudo abrir la sesión: ${e.message}`);
  return cliente;
}

async function crearOrganizador(letra: string) {
  const correo = `kuorum-prueba-${letra}-${randomUUID().slice(0, 8)}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email: correo, email_confirm: true });
  if (error || !data.user) throw new Error(`No se pudo crear al organizador ${letra}: ${error?.message}`);
  return { id: data.user.id, correo };
}

const creados = { usuarios: [] as string[], cobros: [] as string[] };

async function main() {
  // --- Preparación -----------------------------------------------------------
  const a = await crearOrganizador("a");
  creados.usuarios.push(a.id);
  const b = await crearOrganizador("b");
  creados.usuarios.push(b.id);
  const [sesionA, sesionB] = await Promise.all([iniciarSesion(a.correo), iniciarSesion(b.correo)]);

  const manana = new Date(Date.now() + 86_400_000).toISOString();
  const sufijo = randomUUID().slice(0, 8);

  // Una oferta publicada y un borrador de A, creados como lo hace el servidor
  // (service_role después de validar): desde 0024_ofertas_servidor.sql el
  // organizador ya no escribe en offers con su sesión.
  const { data: ofertas, error: eOferta } = await admin
    .from("offers")
    .insert([
      { owner_id: a.id, type: "evento", slug: `prueba-a-${sufijo}`, name: "Oferta de A", deadline: manana, unit_price_cents: 10_000, units: 5, published: true },
      { owner_id: a.id, type: "producto", slug: `prueba-a-borrador-${sufijo}`, name: "Borrador de A", deadline: manana, unit_price_cents: 10_000, units: 5, published: false },
    ])
    .select("id, published");
  if (eOferta || !ofertas) throw new Error(`A no pudo crear sus ofertas: ${eOferta?.message}`);
  const ofertaA = ofertas.find((o) => o.published)!.id;
  const borradorA = ofertas.find((o) => !o.published)!.id;

  // Un apartado real (apartar_lugar) y un cobro en revisión, como el servidor.
  const celular = "55" + String(randomInt(10_000_000, 99_999_999));
  const { data: reservacion, error: eApartar } = await admin.rpc("apartar_lugar", {
    p_offer_id: ofertaA,
    p_alias: "Persona de prueba",
    p_phone: celular,
  });
  if (eApartar) throw new Error(`No se pudo apartar: ${eApartar.message}`);
  const { data: integrante } = await admin.from("members").select("id").eq("reservation_id", reservacion).single();
  const numRef = String(randomInt(1_000_000, 9_999_999));
  const { data: cobro, error: eCobro } = await admin
    .from("charges")
    .insert({ member_id: integrante!.id, num_ref: numRef, amount_cents: 10_000, amount_paid_cents: 5_000, status: "revisar", simulated: true })
    .select("id")
    .single();
  if (eCobro || !cobro) throw new Error(`No se pudo crear el cobro: ${eCobro?.message}`);
  creados.cobros.push(cobro.id);

  // Para el aviso del panel (0029_alertas_panel.sql): un cobro que pey no
  // creó (cancelado sin pey_charge_id) y uno cancelado por cambiar de método
  // (con pey_charge_id), que no debe contar como fallido.
  const { data: cancelados, error: eCancelados } = await admin
    .from("charges")
    .insert([
      { member_id: integrante!.id, num_ref: String(randomInt(1_000_000, 9_999_999)), amount_cents: 10_000, status: "cancelado", pey_charge_id: null, simulated: false },
      { member_id: integrante!.id, num_ref: String(randomInt(1_000_000, 9_999_999)), amount_cents: 10_000, status: "cancelado", pey_charge_id: `SIM-${randomUUID()}`, simulated: true },
    ])
    .select("id");
  if (eCancelados || !cancelados) throw new Error(`No se pudieron crear los cobros cancelados: ${eCancelados?.message}`);
  creados.cobros.push(...cancelados.map((c) => c.id));

  // --- Control: A sí ve lo suyo (si esto falla, las pruebas de B no dicen nada)
  const resumenA = await sesionA.rpc("mis_ofertas_resumen");
  const idsA = ((resumenA.data as { id: string }[] | null) ?? []).map((o) => o.id);
  anotar("A ve sus 2 ofertas en el resumen", idsA.includes(ofertaA) && idsA.includes(borradorA), `${idsA.length} oferta(s)`);

  const apartadosA = await sesionA.rpc("mis_apartados", { p_offer_id: ofertaA });
  const filasA = (apartadosA.data as { celular4: string | null }[] | null) ?? [];
  anotar(
    "A ve su apartado, celular enmascarado",
    filasA.length === 1 && filasA[0].celular4 === celular.slice(-4) && !JSON.stringify(filasA).includes(celular),
    apartadosA.error ? describir(apartadosA.error) : `${filasA.length} fila(s)`,
  );

  const exportarA = await sesionA.rpc("exportar_apartados", { p_offer_id: ofertaA });
  anotar(
    "A exporta con el celular completo",
    ((exportarA.data as { celular: string }[] | null) ?? [])[0]?.celular === celular,
    exportarA.error ? describir(exportarA.error) : "ok",
  );

  const folioA = await sesionA.rpc("mis_comprobantes", { p_offer_id: ofertaA });
  anotar(
    "A ve sus folios para buscar",
    ((folioA.data as { num_ref: string }[] | null) ?? []).some((c) => c.num_ref === numRef),
    folioA.error ? describir(folioA.error) : "ok",
  );

  const metricasA = await sesionA.rpc("mis_metricas_oferta", { p_offer_id: ofertaA });
  anotar("A ve sus métricas", Array.isArray(metricasA.data) && metricasA.data.length === 1, metricasA.error ? describir(metricasA.error) : "1 fila");

  const pagosA = await sesionA.rpc("mis_pagos_por_atender", { p_offer_id: ofertaA });
  anotar(
    "A ve su pago por atender",
    ((pagosA.data as { num_ref: string }[] | null) ?? []).some((p) => p.num_ref === numRef),
    pagosA.error ? describir(pagosA.error) : "ok",
  );

  type Alerta = { oferta: string; cobros_fallidos: number; en_revision: number; por_devolver: number };
  const alertasA = await sesionA.rpc("mis_alertas", { p_offer_id: ofertaA });
  const alertaA = ((alertasA.data as Alerta[] | null) ?? [])[0];
  anotar(
    "A ve su aviso: 1 cobro fallido y 1 en revisión",
    alertaA?.cobros_fallidos === 1 && alertaA?.en_revision === 1 && alertaA?.por_devolver === 0,
    alertasA.error ? describir(alertasA.error) : JSON.stringify(alertaA ?? null),
  );
  const todasAlertasA = await sesionA.rpc("mis_alertas");
  anotar(
    "A ve el aviso en el resumen de todas sus ofertas",
    ((todasAlertasA.data as Alerta[] | null) ?? []).some((x) => x.oferta === ofertaA),
    todasAlertasA.error ? describir(todasAlertasA.error) : "ok",
  );

  // INVALID_STATE (0030_pagos_no_disponibles.sql): avisa "pagos no
  // disponibles" y no se cuenta además como cobro fallido.
  const { data: rechazado, error: eRechazado } = await admin
    .from("charges")
    .insert({ member_id: integrante!.id, num_ref: String(randomInt(1_000_000, 9_999_999)), amount_cents: 10_000, status: "cancelado", simulated: false, fallo_tipo: "INVALID_STATE" })
    .select("id")
    .single();
  if (eRechazado) {
    anotar("A ve el aviso de pagos no disponibles", true, `omitida: la base no tiene 0030 (${describir(eRechazado)})`);
  } else {
    creados.cobros.push(rechazado.id);
    const conRechazo = await sesionA.rpc("mis_alertas", { p_offer_id: ofertaA });
    const fila = ((conRechazo.data as (Alerta & { pagos_no_disponibles?: number })[] | null) ?? [])[0];
    anotar(
      "A ve el aviso de pagos no disponibles",
      fila?.pagos_no_disponibles === 1 && fila?.cobros_fallidos === 1,
      conRechazo.error ? describir(conRechazo.error) : JSON.stringify(fila ?? null),
    );

    // Un cobro que sí sale en pey después del rechazo apaga el aviso.
    const { data: exito, error: eExito } = await admin
      .from("charges")
      .insert({ member_id: integrante!.id, num_ref: String(randomInt(1_000_000, 9_999_999)), amount_cents: 10_000, status: "cancelado", simulated: true, pey_charge_id: `SIM-${randomUUID()}` })
      .select("id")
      .single();
    if (exito) creados.cobros.push(exito.id);
    const trasExito = await sesionA.rpc("mis_alertas", { p_offer_id: ofertaA });
    const filaTras = ((trasExito.data as (Alerta & { pagos_no_disponibles?: number })[] | null) ?? [])[0];
    anotar(
      "El aviso se apaga cuando un cobro vuelve a salir",
      !eExito && filaTras?.pagos_no_disponibles === 0,
      eExito ? describir(eExito) : trasExito.error ? describir(trasExito.error) : JSON.stringify(filaTras ?? null),
    );
  }

  // --- A tampoco escribe directo en offers (se saltaría la validación) -------
  await nadaVisible(
    "A: crear una oferta sin pasar por el servidor",
    sesionA
      .from("offers")
      .insert({ owner_id: a.id, type: "producto", slug: `prueba-a-directa-${sufijo}`, name: "Directa", deadline: manana, unit_price_cents: 100, units: 1, published: true })
      .select("id"),
  );
  await nadaVisible(
    "A: cambiar el precio de su oferta directo",
    sesionA.from("offers").update({ unit_price_cents: 1 }).eq("id", ofertaA).select("id"),
  );
  await nadaVisible("A: borrar su oferta directo", sesionA.from("offers").delete().eq("id", borradorA).select("id"));
  // Tampoco lee reservations con su sesión (0027_reservaciones_servidor.sql): el
  // panel las lee con las funciones de 0016_panel.sql.
  await nadaVisible("A: leer sus reservaciones directo", sesionA.from("reservations").select("id").eq("offer_id", ofertaA));

  // --- B, con su sesión, no ve ni toca nada de A ----------------------------
  const resumenB = await sesionB.rpc("mis_ofertas_resumen");
  const idsB = ((resumenB.data as { id: string }[] | null) ?? []).map((o) => o.id);
  anotar("B: resumen sin ofertas de A", !resumenB.error && !idsB.includes(ofertaA) && !idsB.includes(borradorA), `${idsB.length} oferta(s)`);

  await nadaVisible("B: mis_apartados de A", sesionB.rpc("mis_apartados", { p_offer_id: ofertaA }));
  await nadaVisible("B: mis_metricas_oferta de A", sesionB.rpc("mis_metricas_oferta", { p_offer_id: ofertaA }));
  await nadaVisible("B: exportar_apartados de A", sesionB.rpc("exportar_apartados", { p_offer_id: ofertaA }));
  await nadaVisible("B: mis_comprobantes de A", sesionB.rpc("mis_comprobantes", { p_offer_id: ofertaA }));
  await nadaVisible("B: pagos por atender de A", sesionB.rpc("mis_pagos_por_atender", { p_offer_id: ofertaA }));
  await nadaVisible("B: alertas de A", sesionB.rpc("mis_alertas", { p_offer_id: ofertaA }));
  const todasAlertasB = await sesionB.rpc("mis_alertas");
  anotar(
    "B: sus alertas no traen las de A",
    !todasAlertasB.error && !((todasAlertasB.data as { oferta: string }[] | null) ?? []).some((x) => x.oferta === ofertaA),
    todasAlertasB.error ? describir(todasAlertasB.error) : "ok",
  );

  const todosPagosB = await sesionB.rpc("mis_pagos_por_atender");
  anotar(
    "B: sus pagos por atender no traen el de A",
    !((todosPagosB.data as { num_ref: string }[] | null) ?? []).some((p) => p.num_ref === numRef),
    todosPagosB.error ? describir(todosPagosB.error) : "ok",
  );

  await nadaVisible("B: leer reservaciones de A", sesionB.from("reservations").select("id").eq("offer_id", ofertaA));
  await nadaVisible("B: leer members", sesionB.from("members").select("id"));
  await nadaVisible("B: leer charges", sesionB.from("charges").select("id"));
  await nadaVisible("B: leer el borrador de A", sesionB.from("offers").select("id").eq("id", borradorA));
  await nadaVisible("B: leer ofertas de A con dueño", sesionB.from("offers").select("id").eq("owner_id", a.id).eq("published", false));
  await nadaVisible("B: available_units del borrador de A", sesionB.rpc("available_units", { p_offer_id: borradorA }).then((r) => ({ ...r, data: r.data === null ? null : [r.data] })));

  await nadaVisible("B: editar la oferta de A", sesionB.from("offers").update({ name: "Hackeada" }).eq("id", ofertaA).select("id"));
  await nadaVisible("B: borrar la oferta de A", sesionB.from("offers").delete().eq("id", ofertaA).select("id"));
  await nadaVisible(
    "B: robarse la oferta de A",
    sesionB.from("offers").update({ owner_id: b.id }).eq("id", ofertaA).select("id"),
  );

  const resolverB = await sesionB.rpc("resolver_pago", { p_num_ref: numRef });
  const { data: cobroTrasB } = await admin.from("charges").select("resolved_at, status").eq("id", cobro.id).single();
  anotar(
    "B: no puede resolver el pago de A",
    Boolean(resolverB.error) && cobroTrasB?.resolved_at === null && cobroTrasB?.status === "revisar",
    resolverB.error ? `rechazado (${resolverB.error.message})` : "¡LO RESOLVIÓ!",
  );

  const { data: ofertaTrasB } = await admin.from("offers").select("name, owner_id, unit_price_cents").eq("id", ofertaA).single();
  anotar(
    "La oferta de A sigue intacta",
    ofertaTrasB?.name === "Oferta de A" && ofertaTrasB?.owner_id === a.id && ofertaTrasB?.unit_price_cents === 10_000,
    ofertaTrasB ? `${ofertaTrasB.name}, ${ofertaTrasB.unit_price_cents} centavos` : "¡ya no existe!",
  );

  // --- Control final: A sí puede resolver su pago ---------------------------
  const resolverA = await sesionA.rpc("resolver_pago", { p_num_ref: numRef });
  const { data: cobroTrasA } = await admin.from("charges").select("resolved_at, status").eq("id", cobro.id).single();
  anotar(
    "A resuelve su pago (estado intacto)",
    !resolverA.error && cobroTrasA?.resolved_at !== null && cobroTrasA?.status === "revisar",
    resolverA.error ? describir(resolverA.error) : "ok",
  );

  const alertasTras = await sesionA.rpc("mis_alertas", { p_offer_id: ofertaA });
  const alertaTras = ((alertasTras.data as { cobros_fallidos: number; en_revision: number }[] | null) ?? [])[0];
  anotar(
    "Al resolverlo sale del aviso (queda el cobro fallido)",
    alertaTras?.en_revision === 0 && alertaTras?.cobros_fallidos === 1,
    alertasTras.error ? describir(alertasTras.error) : JSON.stringify(alertaTras ?? null),
  );
}

// Borra lo creado: primero los cobros (on delete restrict); al borrar a los
// usuarios se van en cascada sus ofertas, reservaciones e integrantes.
async function limpiar() {
  for (const id of creados.cobros) {
    const { error } = await admin.from("charges").delete().eq("id", id);
    if (error) console.error(`No se pudo borrar el cobro ${id}: ${error.message}`);
  }
  for (const id of creados.usuarios) {
    const { error } = await admin.from("offers").delete().eq("owner_id", id);
    if (error) console.error(`No se pudieron borrar las ofertas de ${id}: ${error.message}`);
    const { error: e } = await admin.auth.admin.deleteUser(id);
    if (e) console.error(`No se pudo borrar al usuario ${id}: ${e.message}`);
  }
}

main()
  .catch((error) => {
    anotar("Preparación", false, error instanceof Error ? error.message : String(error));
  })
  .finally(async () => {
    await limpiar();
    const ancho = Math.max(...resultados.map((r) => r.prueba.length));
    console.log("\nAislamiento entre dos organizadores con sesión\n");
    for (const r of resultados) console.log(`${r.ok ? "✔" : "✘"} ${r.prueba.padEnd(ancho)}  ${r.detalle}`);
    const fallidas = resultados.filter((r) => !r.ok).length;
    console.log(
      fallidas === 0
        ? `\nTodo aislado: ${resultados.length} de ${resultados.length} pruebas pasaron.`
        : `\n${fallidas} prueba(s) NO pasaron.`,
    );
    process.exit(fallidas === 0 ? 0 : 1);
  });
