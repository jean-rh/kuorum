-- Kuorum: el navegador solo lee las columnas públicas de offers.
--
-- Hasta 0025, anon y authenticated tenían SELECT sobre toda la tabla: con la
-- llave pública, cualquiera podía pedir a la API de Supabase owner_id (el id
-- de usuario del organizador), created_at y el registro de los términos de
-- una oferta publicada. Ahora el permiso es por columna: solo las que usan
-- las páginas públicas (/o/[slug], su imagen Open Graph y el sitemap).
-- Las filas las sigue decidiendo RLS (publicadas para todos, borradores solo
-- para su dueño, 0001).
--
-- Fuera del navegador: owner_id, created_at, terminos_version y
-- terminos_aceptados_en. El panel revisa el dueño en el servidor
-- (cargarOfertaPropia en src/lib/panel/datos.ts) y las funciones del panel son
-- security definer, así que no las necesitan.
--
-- OJO: una columna nueva de offers NO se puede leer desde el navegador hasta
-- que se agregue aquí (o en una migración nueva con el mismo grant).
--
-- Requiere 0001–0025. Es idempotente: se puede correr más de una vez.

revoke select on public.offers from anon, authenticated;

grant select (
  id,
  slug,
  type,
  name,
  description,
  deadline,
  unit_price_cents,
  units,
  group_size,
  min_units,
  max_per_person,
  payment_window_minutes,
  quorum_payment_minutes,
  quorum_reached_at,
  event_starts_at,
  event_ends_at,
  location_type,
  venue_name,
  venue_address,
  online_platform,
  published,
  updated_at
) on public.offers to anon, authenticated;

-- service_role (servidor) sigue con la tabla completa (0024).
grant select, insert, update, delete on public.offers to service_role;

-- Para revisar: columnas que puede leer anon.
--   select column_name from information_schema.column_privileges
--   where table_schema = 'public' and table_name = 'offers'
--     and grantee = 'anon' and privilege_type = 'SELECT' order by 1;
