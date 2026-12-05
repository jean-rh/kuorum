// Base Postgres en memoria (PGlite) con lo mínimo de Supabase para correr las
// migraciones de supabase/migrations: los roles anon, authenticated y
// service_role, el esquema auth con auth.users y auth.uid(), y los permisos
// por defecto que Supabase da en el esquema public. No toca la base real.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const CARPETA_MIGRACIONES = join(process.cwd(), "supabase", "migrations");

const SUPABASE_MINIMO = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  raw_app_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Igual que en Supabase: el usuario sale de los claims del JWT de la petición.
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select nullif(auth.jwt() ->> 'role', '')
$$;
grant execute on all functions in schema auth to anon, authenticated, service_role;

-- Permisos por defecto de Supabase en public: las migraciones los recortan.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export async function crearBaseLocal(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(SUPABASE_MINIMO);

  const migraciones = readdirSync(CARPETA_MIGRACIONES)
    .filter((nombre) => nombre.endsWith(".sql"))
    .sort();
  for (const nombre of migraciones) {
    try {
      await db.exec(readFileSync(join(CARPETA_MIGRACIONES, nombre), "utf8"));
    } catch (error) {
      throw new Error(`La migración ${nombre} falló en PGlite: ${(error as Error).message}`);
    }
  }
  return db;
}

// Corre una consulta como lo haría PostgREST: con el rol y los claims del JWT,
// dentro de una transacción que siempre se deshace.
export async function comoRol<T = Record<string, unknown>>(
  db: PGlite,
  rol: "anon" | "authenticated" | "service_role",
  sql: string,
  parametros: unknown[] = [],
  usuario?: string,
): Promise<{ filas: T[]; error: { code?: string; message: string } | null }> {
  const claims = JSON.stringify(usuario ? { sub: usuario, role: rol } : { role: rol });
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims]);
    await db.exec(`set local role ${rol}`);
    const { rows } = await db.query<T>(sql, parametros);
    return { filas: rows, error: null };
  } catch (error) {
    const e = error as { code?: string; message: string };
    return { filas: [], error: { code: e.code, message: e.message } };
  } finally {
    await db.exec("rollback");
  }
}
