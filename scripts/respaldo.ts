// Exporta todas las tablas de public (y los usuarios de Auth) a un JSON con
// fecha en respaldos/, que está en .gitignore porque lleva datos personales
// (celulares, alias, correos). Solo lee: no cambia nada en la base.
//
// Uso: npm run respaldo
//
// Las tablas se descubren solas (las que expone la API de Supabase), así que
// una tabla nueva entra al respaldo sin tocar este script. Lee las llaves de
// .env.local y usa service_role.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const llaveServicio = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !llaveServicio) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}

const admin = createClient(url, llaveServicio, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const LOTE = 1000;

type Definicion = { properties: Record<string, { description?: string }> };

// La raíz de PostgREST describe cada tabla expuesta y marca su llave primaria
// con <pk/>; ordenar por ella hace que la paginación no salte ni repita filas.
async function tablas(): Promise<{ nombre: string; llave: string[] }[]> {
  const r = await fetch(`${url}/rest/v1/`, { headers: { apikey: llaveServicio!, Authorization: `Bearer ${llaveServicio}` } });
  if (!r.ok) throw new Error(`No se pudo leer la lista de tablas: ${r.status}`);
  const { definitions } = (await r.json()) as { definitions: Record<string, Definicion> };
  return Object.entries(definitions)
    .map(([nombre, d]) => ({
      nombre,
      llave: Object.entries(d.properties)
        .filter(([, p]) => p.description?.includes("<pk/>"))
        .map(([columna]) => columna),
    }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

// 42501: la tabla existe pero service_role no tiene SELECT (por ejemplo
// action_attempts, que solo se usa desde funciones y guarda hashes de 24 h).
class SinPermiso extends Error {}

async function filas(nombre: string, llave: string[]): Promise<unknown[]> {
  const todas: unknown[] = [];
  for (let desde = 0; ; desde += LOTE) {
    let consulta = admin.from(nombre).select("*");
    for (const columna of llave) consulta = consulta.order(columna, { ascending: true });
    const { data, error } = await consulta.range(desde, desde + LOTE - 1);
    if (error?.code === "42501") throw new SinPermiso(nombre);
    if (error) throw new Error(`${nombre}: ${error.code ?? ""} ${error.message}`);
    todas.push(...data);
    if (data.length < LOTE) return todas;
  }
}

// offers.owner_id apunta a auth.users: sin ellos el respaldo no se podría restaurar.
async function usuarios() {
  const todos = [];
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: LOTE });
    if (error) throw new Error(`auth.users: ${error.message}`);
    todos.push(
      ...data.users.map((u) => ({ id: u.id, email: u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at })),
    );
    if (data.users.length < LOTE) return todos;
  }
}

async function main() {
  const fecha = new Date();
  const datos: Record<string, unknown[]> = {};
  const omitidas: string[] = [];
  for (const { nombre, llave } of await tablas()) {
    try {
      datos[nombre] = await filas(nombre, llave);
    } catch (e) {
      if (!(e instanceof SinPermiso)) throw e;
      omitidas.push(nombre);
    }
  }
  datos["auth.users"] = await usuarios();

  const carpeta = join(process.cwd(), "respaldos");
  mkdirSync(carpeta, { recursive: true });
  // 2026-12-05T18-30-05Z: sin ":" para que funcione en Windows.
  const archivo = join(carpeta, `respaldo-${fecha.toISOString().replace(/\.\d+Z$/, "Z").replaceAll(":", "-")}.json`);
  writeFileSync(archivo, JSON.stringify({ creado: fecha.toISOString(), origen: new URL(url!).host, tablas: datos, omitidas }, null, 2));

  const ancho = Math.max(...[...Object.keys(datos), ...omitidas].map((n) => n.length));
  for (const [nombre, lista] of Object.entries(datos)) console.log(`${nombre.padEnd(ancho)}  ${lista.length} filas`);
  for (const nombre of omitidas) console.log(`${nombre.padEnd(ancho)}  omitida: service_role no tiene permiso de lectura`);
  console.log(`\nRespaldo guardado en ${archivo}`);
}

main().catch((e) => {
  console.error("El respaldo falló:", e instanceof Error ? e.message : e);
  process.exit(1);
});
