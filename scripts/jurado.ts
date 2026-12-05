// Cuenta del jurado: un acceso con correo y contraseña (/entrar/jurado) y sus
// propias ofertas de ejemplo con actividad simulada, separadas de las demos
// públicas (demo-*).
//
//   npm run jurado:crear      crea la cuenta (o le pone la contraseña de nuevo)
//                             y, si no tiene ofertas, crea las de ejemplo.
//   npm run jurado:reiniciar  respaldo + borra TODAS las ofertas de la cuenta
//                             del jurado (con apartados, integrantes, cobros y
//                             lista de espera) y vuelve a crear las de ejemplo.
//                             No toca nada de nadie más.
//
// Lee de .env.local: JURADO_CORREO, JURADO_CONTRASENA (12+ caracteres),
// NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY. La contraseña nunca se
// imprime ni se guarda en el repositorio.
//
// La cuenta se marca con app_metadata.jurado = true (solo service_role puede
// escribir app_metadata): es lo único que deja entrar con contraseña.
// Por seguridad, el script se niega a convertir en jurado una cuenta que ya
// existía sin esa marca (por ejemplo, la de un organizador real).
//
// Los celulares de la actividad simulada son ficticios (55 0000 0xxx) y los
// cobros llevan simulated = true: ninguno pasó por pey.

import { randomBytes, randomInt } from "node:crypto";
import { createClient, type User } from "@supabase/supabase-js";
import { z } from "zod";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const comando = z.enum(["crear", "reiniciar"]).safeParse(process.argv[2]);
if (!comando.success) {
  console.error("Uso: npm run jurado:crear  o  npm run jurado:reiniciar");
  process.exit(1);
}

const admin = createClient(url, llaveServicio, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

// Versión de los términos que se registra en las ofertas (src/lib/legal.ts).
const TERMINOS_VERSION = "2026-12-04";

// ---------------------------------------------------------------------------
// Cuenta
// ---------------------------------------------------------------------------

function leerCorreo(): string {
  const correo = z.email().safeParse(process.env.JURADO_CORREO?.trim().toLowerCase());
  if (!correo.success) {
    console.error("Falta JURADO_CORREO (un correo válido) en .env.local");
    process.exit(1);
  }
  return correo.data;
}

function leerContrasena(): string {
  const contrasena = z.string().min(12).max(72).safeParse(process.env.JURADO_CONTRASENA);
  if (!contrasena.success) {
    console.error("Falta JURADO_CONTRASENA en .env.local (de 12 a 72 caracteres).");
    process.exit(1);
  }
  return contrasena.data;
}

async function buscarUsuario(email: string): Promise<User | null> {
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudieron leer los usuarios: ${error.message}`);
    const usuario = data.users.find((u) => u.email?.toLowerCase() === email);
    if (usuario) return usuario;
    if (data.users.length < 200) return null;
  }
}

const esJurado = (u: User) => u.app_metadata?.jurado === true;

async function crearCuenta(): Promise<User> {
  const correo = leerCorreo();
  const contrasena = leerContrasena();
  const existente = await buscarUsuario(correo);

  if (existente && !esJurado(existente)) {
    console.error(
      `✘ ${correo} ya es una cuenta de Kuorum que no es del jurado. Usa otro correo en JURADO_CORREO: ` +
        "jurado:reiniciar borra todas las ofertas de esta cuenta.",
    );
    process.exit(1);
  }

  if (existente) {
    const { data, error } = await admin.auth.admin.updateUserById(existente.id, {
      password: contrasena,
      email_confirm: true,
      app_metadata: { ...existente.app_metadata, jurado: true },
    });
    if (error) throw new Error(`No se pudo actualizar la cuenta: ${error.message}`);
    console.log(`✔ Cuenta del jurado actualizada (${correo}); contraseña puesta de nuevo.`);
    return data.user;
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
    app_metadata: { jurado: true },
  });
  if (error) throw new Error(`No se pudo crear la cuenta: ${error.message}`);
  console.log(`✔ Cuenta del jurado creada (${correo}).`);
  return data.user;
}

async function cuentaExistente(): Promise<User> {
  const correo = leerCorreo();
  const usuario = await buscarUsuario(correo);
  if (!usuario) {
    console.error(`✘ No existe la cuenta ${correo}. Corre primero npm run jurado:crear.`);
    process.exit(1);
  }
  if (!esJurado(usuario)) {
    console.error(`✘ ${correo} no es la cuenta del jurado (sin app_metadata.jurado). No toco nada.`);
    process.exit(1);
  }
  return usuario;
}

// ---------------------------------------------------------------------------
// Borrar (solo la cuenta del jurado)
// ---------------------------------------------------------------------------

async function borrarOfertas(duenoId: string) {
  const { data: ofertas, error } = await admin.from("offers").select("id, slug").eq("owner_id", duenoId);
  if (error) throw new Error(`No se pudieron leer las ofertas: ${error.message}`);
  if (!ofertas.length) return;

  const idsOfertas = ofertas.map((o) => o.id);
  const { data: reservaciones, error: eRes } = await admin
    .from("reservations")
    .select("id")
    .in("offer_id", idsOfertas);
  if (eRes) throw new Error(`No se pudieron leer los apartados: ${eRes.message}`);
  const idsReservaciones = reservaciones.map((r) => r.id);

  // Orden: cobros, integrantes, lista de espera, reservaciones y oferta
  // (charges.member_id es "on delete restrict").
  for (const lote of enLotes(idsReservaciones, 200)) {
    const { data: integrantes, error: eInt } = await admin.from("members").select("id").in("reservation_id", lote);
    if (eInt) throw new Error(`No se pudieron leer los integrantes: ${eInt.message}`);
    const idsIntegrantes = integrantes.map((m) => m.id);
    for (const loteInt of enLotes(idsIntegrantes, 200)) {
      const { error: eCob } = await admin.from("charges").delete().in("member_id", loteInt);
      if (eCob) throw new Error(`No se pudieron borrar los cobros: ${eCob.message}`);
    }
    const { error: eBorrarInt } = await admin.from("members").delete().in("reservation_id", lote);
    if (eBorrarInt) throw new Error(`No se pudieron borrar los integrantes: ${eBorrarInt.message}`);
  }

  const { error: eEsp } = await admin.from("waitlist").delete().in("offer_id", idsOfertas);
  // Base sin 0032: no hay lista de espera que borrar.
  if (eEsp && eEsp.code !== "42P01" && eEsp.code !== "PGRST205") {
    throw new Error(`No se pudo borrar la lista de espera: ${eEsp.message}`);
  }

  for (const lote of enLotes(idsReservaciones, 200)) {
    const { error: eBorrarRes } = await admin.from("reservations").delete().in("id", lote);
    if (eBorrarRes) throw new Error(`No se pudieron borrar los apartados: ${eBorrarRes.message}`);
  }

  const { error: eOfe } = await admin.from("offers").delete().eq("owner_id", duenoId).in("id", idsOfertas);
  if (eOfe) throw new Error(`No se pudieron borrar las ofertas: ${eOfe.message}`);
  console.log(`✔ Borradas ${ofertas.length} ofertas de la cuenta del jurado (${ofertas.map((o) => o.slug).join(", ")}).`);
}

function enLotes<T>(lista: T[], tamano: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) lotes.push(lista.slice(i, i + tamano));
  return lotes;
}

// ---------------------------------------------------------------------------
// Ofertas de ejemplo y actividad simulada
// ---------------------------------------------------------------------------

const MINUTO = 60_000;
const ahora = Date.now();
const hace = (minutos: number) => new Date(ahora - minutos * MINUTO).toISOString();
const en = (minutos: number) => new Date(ahora + minutos * MINUTO).toISOString();
const DIA = 24 * 60;

let siguienteCelular = 1;
// Celulares ficticios y distintos en cada integrante: 55 0000 0001, 0002…
const celular = () => `55000${String(siguienteCelular++).padStart(5, "0")}`;
const tokenHex = () => randomBytes(32).toString("hex");

const NOMBRES = [
  "Ana", "Beto", "Caro", "Dani", "Emi", "Fer", "Gaby", "Hugo", "Isa", "Javi", "Karla", "Leo", "Mau",
  "Nati", "Óscar", "Pau", "Quique", "Rocío", "Sofi", "Toño", "Uri", "Vale", "Wendy", "Xime", "Yoli", "Zoe",
  "Andrés", "Bere", "César", "Diana", "Edgar", "Flor", "Gus", "Hilda", "Iván", "Juli",
];
let siguienteNombre = 0;
// Se ven como ejemplos en el panel, el CSV y los comprobantes: "Ana (ejemplo)".
const alias = () => `${NOMBRES[siguienteNombre++ % NOMBRES.length]} (ejemplo)`;

type Oferta = { id: string; unit_price_cents: number };

async function crearOferta(duenoId: string, datos: Record<string, unknown>): Promise<Oferta> {
  const { data: ocupada } = await admin.from("offers").select("owner_id").eq("slug", datos.slug).maybeSingle();
  if (ocupada && ocupada.owner_id !== duenoId) {
    throw new Error(`El slug ${datos.slug} ya es de otro organizador; no lo toco.`);
  }
  const { data, error } = await admin
    .from("offers")
    .insert({ ...datos, owner_id: duenoId, published: true, terminos_version: TERMINOS_VERSION })
    .select("id, unit_price_cents")
    .single();
  if (error) throw new Error(`${datos.slug}: ${error.message}`);
  console.log(`✔ /o/${datos.slug}`);
  return data;
}

async function insertar<T>(tabla: string, fila: Record<string, unknown>, columnas = "id"): Promise<T> {
  const { data, error } = await admin.from(tabla).insert(fila).select(columnas).single();
  if (error) throw new Error(`${tabla}: ${error.message}`);
  return data as T;
}

type EstadoCobro = "pagado" | "pendiente" | "vencido" | "revisar";

// Cobro simulado. numRef al azar: si choca con uno existente, se intenta otro.
async function cobro(
  integranteId: string,
  monto: number,
  estado: EstadoCobro,
  creadoHaceMin: number,
  opciones: { vigenciaMin?: number; montoPagado?: number } = {},
) {
  const metodo = randomInt(0, 3) === 0 ? "qr" : "push";
  const segundosEnPagar = randomInt(18, 140);
  const resuelto = estado === "pagado" || estado === "revisar";
  const pagadoEn = new Date(ahora - creadoHaceMin * MINUTO + segundosEnPagar * 1000).toISOString();

  for (let intento = 0; intento < 20; intento++) {
    const { error } = await admin.from("charges").insert({
      member_id: integranteId,
      num_ref: String(randomInt(1, 10_000_000)),
      amount_cents: monto,
      status: estado,
      method: metodo,
      simulated: true,
      created_at: hace(creadoHaceMin),
      expires_at: estado === "pendiente" ? en(opciones.vigenciaMin ?? 10) : hace(creadoHaceMin - 15),
      paid_at: resuelto ? pagadoEn : null,
      webhook_at: resuelto ? pagadoEn : null,
    });
    if (!error) return;
    if (error.code !== "23505") throw new Error(`charges: ${error.message}`);
  }
  throw new Error("No se encontró un numRef libre");
}

// Apartado individual (o compromiso) con su integrante y, si aplica, su cobro.
async function individual(
  oferta: Oferta,
  opciones: {
    estado: "confirmado" | "apartado" | "vencido" | "comprometido";
    cantidad?: number;
    haceMin: number;
    cobro?: EstadoCobro;
    vigenciaMin?: number;
  },
) {
  const cantidad = opciones.cantidad ?? 1;
  const monto = oferta.unit_price_cents * cantidad;
  const nombre = alias();
  const reservacion = await insertar<{ id: string }>("reservations", {
    offer_id: oferta.id,
    kind: "individual",
    holder_alias: nombre,
    status: opciones.estado,
    units: cantidad,
    created_at: hace(opciones.haceMin),
    expires_at:
      opciones.estado === "comprometido"
        ? null
        : opciones.estado === "apartado"
          ? en(opciones.vigenciaMin ?? 10)
          : hace(opciones.haceMin - 15),
  });
  const pagado = opciones.estado === "confirmado";
  const integrante = await insertar<{ id: string }>("members", {
    reservation_id: reservacion.id,
    alias: nombre,
    phone: celular(),
    share_cents: monto,
    payment_status: pagado ? "pagado" : opciones.estado === "vencido" ? "vencido" : "pendiente",
    created_at: hace(opciones.haceMin),
  });
  const estadoCobro = opciones.cobro ?? (pagado ? "pagado" : opciones.estado === "apartado" ? "pendiente" : null);
  if (estadoCobro) {
    await cobro(integrante.id, monto, estadoCobro, opciones.haceMin, { vigenciaMin: opciones.vigenciaMin });
  }
}

// Equipo: "todo" (el capitán paga el total) o "dividido" (cada quien su parte).
// `pagaron` = cuántas plazas ya pagaron; `unidos` = cuántos se unieron.
async function equipo(
  oferta: Oferta,
  integrantes: number,
  opciones: {
    nombre: string;
    modo: "todo" | "dividido";
    estado: "confirmado" | "apartado";
    unidos?: number;
    pagaron?: number;
    haceMin: number;
    vigenciaMin?: number;
  },
) {
  const total = oferta.unit_price_cents * integrantes;
  const parte = opciones.modo === "todo" ? total : total / integrantes;
  const capitan = alias();
  const reservacion = await insertar<{ id: string }>("reservations", {
    offer_id: oferta.id,
    kind: "grupo",
    holder_alias: capitan,
    status: opciones.estado,
    units: 1,
    team_name: `${opciones.nombre} (ejemplo)`,
    payment_mode: opciones.modo,
    expected_members: integrantes,
    total_cents: total,
    invite_token: tokenHex(),
    created_at: hace(opciones.haceMin),
    expires_at: opciones.estado === "apartado" ? en(opciones.vigenciaMin ?? 25) : hace(opciones.haceMin - 30),
  });

  const unidos = opciones.modo === "todo" ? 1 : (opciones.unidos ?? integrantes);
  const pagaron = opciones.estado === "confirmado" ? unidos : (opciones.pagaron ?? 0);
  for (let i = 0; i < unidos; i++) {
    const nombre = i === 0 ? capitan : alias();
    const pago = i < pagaron;
    const minutos = opciones.haceMin - i * 3;
    const integrante = await insertar<{ id: string }>("members", {
      reservation_id: reservacion.id,
      alias: nombre,
      phone: celular(),
      share_cents: parte,
      is_captain: i === 0,
      payment_status: pago ? "pagado" : "pendiente",
      created_at: hace(minutos),
    });
    await cobro(integrante.id, parte, pago ? "pagado" : "pendiente", minutos, { vigenciaMin: opciones.vigenciaMin ?? 25 });
  }
}

async function listaEspera(ofertaId: string, personas: number) {
  for (let i = 0; i < personas; i++) {
    const { error } = await admin.from("waitlist").insert({
      offer_id: ofertaId,
      alias: alias(),
      phone: celular(),
      created_at: hace(60 - i * 7),
    });
    if (error) {
      console.warn(`  (sin lista de espera: ${error.message})`);
      return;
    }
  }
}

async function crearEjemplos(duenoId: string) {
  // 1. Evento individual con cantidad: confirmados, esperando pago, vencido y un pago en revisión.
  const evento = await crearOferta(duenoId, {
    slug: "jurado-evento",
    type: "evento",
    name: "Taller de café de especialidad",
    description:
      "Ejemplo para el jurado. Aprende a preparar café de filtro con baristas de Veracruz. Incluye degustación de 4 orígenes.",
    unit_price_cents: 35_000,
    units: 40,
    group_size: 1,
    min_units: null,
    max_per_person: 4,
    payment_window_minutes: 15,
    deadline: en(20 * DIA),
    event_starts_at: en(21 * DIA),
    event_ends_at: en(21 * DIA + 180),
    location_type: "presencial",
    venue_name: "Tostador del barrio",
    venue_address: "Roma Norte, Ciudad de México",
  });
  const cantidades = [1, 2, 1, 1, 3, 2, 1, 1, 2, 1, 1, 4, 1, 2];
  for (const [i, cantidad] of cantidades.entries()) {
    await individual(evento, { estado: "confirmado", cantidad, haceMin: 6 * DIA - i * 500 });
  }
  await individual(evento, { estado: "apartado", cantidad: 2, haceMin: 3, vigenciaMin: 12 });
  await individual(evento, { estado: "apartado", haceMin: 6, vigenciaMin: 9 });
  await individual(evento, { estado: "vencido", haceMin: 2 * DIA, cobro: "vencido" });
  await individual(evento, { estado: "vencido", haceMin: DIA, cobro: "revisar" });

  // 2. Evento en equipos: "Pago todo yo", "Cada quien paga lo suyo" y uno a medias.
  const equipos = await crearOferta(duenoId, {
    slug: "jurado-equipos",
    type: "evento",
    name: "Torneo relámpago de fútbol 5",
    description:
      "Ejemplo para el jurado. El capitán aparta para su equipo de 5 y cada integrante paga su parte con su propio cobro CoDi.",
    unit_price_cents: 12_000,
    units: 12,
    group_size: 5,
    min_units: null,
    max_per_person: null,
    payment_window_minutes: 60,
    deadline: en(12 * DIA),
    event_starts_at: en(13 * DIA),
    event_ends_at: null,
    location_type: "presencial",
    venue_name: "Canchas de la colonia",
    venue_address: "Coyoacán, Ciudad de México",
  });
  await equipo(equipos, 5, { nombre: "Los Pumitas", modo: "todo", estado: "confirmado", haceMin: 4 * DIA });
  await equipo(equipos, 5, { nombre: "Deportivo Godínez", modo: "dividido", estado: "confirmado", haceMin: 3 * DIA });
  await equipo(equipos, 5, { nombre: "Real Tacos", modo: "dividido", estado: "confirmado", haceMin: 2 * DIA });
  await equipo(equipos, 5, {
    nombre: "Atlético Chilaquil",
    modo: "dividido",
    estado: "apartado",
    unidos: 4,
    pagaron: 2,
    haceMin: 20,
    vigenciaMin: 40,
  });

  // 3. Producto agotado con lista de espera.
  const producto = await crearOferta(duenoId, {
    slug: "jurado-producto",
    type: "producto",
    name: "Tazas de barro negro · edición limitada",
    description:
      "Ejemplo para el jurado. Tazas hechas a mano en San Bartolo Coyotepec, Oaxaca. Se agotaron: apúntate a la lista de espera.",
    unit_price_cents: 28_000,
    units: 20,
    group_size: 1,
    min_units: null,
    max_per_person: 3,
    payment_window_minutes: 15,
    deadline: en(30 * DIA),
  });
  for (const [i, cantidad] of [2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 2, 1].entries()) {
    await individual(producto, { estado: "confirmado", cantidad, haceMin: 2 * DIA - i * 150 });
  }
  await listaEspera(producto.id, 3);

  // 4. Preventa Todo o nada juntando el mínimo (13 de 20).
  const preventa = await crearOferta(duenoId, {
    slug: "jurado-preventa",
    type: "preventa",
    name: "Preventa de roscas de reyes",
    description:
      "Ejemplo para el jurado. Todo o nada: horneamos solo si se juntan 20 pedidos. Si no se llega, nadie paga.",
    unit_price_cents: 45_000,
    units: 60,
    group_size: 1,
    min_units: 20,
    max_per_person: 2,
    quorum_payment_minutes: 60,
    payment_window_minutes: 15,
    deadline: en(10 * DIA),
  });
  for (const [i, cantidad] of [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 1].entries()) {
    await individual(preventa, { estado: "comprometido", cantidad, haceMin: 3 * DIA - i * 300 });
  }
}

// ---------------------------------------------------------------------------

async function main() {
  if (comando.data === "crear") {
    const usuario = await crearCuenta();
    const { count, error } = await admin
      .from("offers")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", usuario.id);
    if (error) throw new Error(`No se pudieron contar las ofertas: ${error.message}`);
    if (count) {
      console.log(`La cuenta ya tiene ${count} ofertas; no las toco. Para empezar de cero: npm run jurado:reiniciar`);
      return;
    }
    await crearEjemplos(usuario.id);
  } else {
    const usuario = await cuentaExistente();
    await borrarOfertas(usuario.id);
    await crearEjemplos(usuario.id);
  }
  console.log("Listo. El jurado entra en /entrar/jurado.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
