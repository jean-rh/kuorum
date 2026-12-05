-- Kuorum: reservations sin acceso desde el navegador.
--
-- La política "Dueño ve reservaciones de sus ofertas" (0001) revisa
-- offers.owner_id, que desde 0026_columnas_publicas.sql el navegador ya no
-- puede leer: cualquier SELECT de reservations con la sesión fallaba con
-- "permission denied for table offers", incluso para el dueño. La app nunca
-- leía reservations con la sesión: las páginas y acciones usan service_role y
-- el panel las funciones security definer de 0016_panel.sql. Se quita la
-- política y el GRANT, y reservations queda igual que members y charges: solo
-- service_role.
--
-- Requiere 0001–0026. Es idempotente: se puede correr más de una vez.

drop policy if exists "Dueño ve reservaciones de sus ofertas" on public.reservations;

revoke all on public.reservations from anon, authenticated;
grant select, insert, update, delete on public.reservations to service_role;

-- RLS sigue activo (sin políticas = nadie más que service_role).
alter table public.reservations enable row level security;

-- Para revisar: sin políticas y solo service_role con permisos.
--   select policyname from pg_policies where schemaname = 'public' and tablename = 'reservations';
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_schema = 'public' and table_name = 'reservations' order by 1, 2;
