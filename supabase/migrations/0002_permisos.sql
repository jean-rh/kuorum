-- Kuorum: permisos de tabla (GRANT) para los roles de Supabase.
--
-- Sin estos GRANT, Postgres rechaza la consulta antes de evaluar RLS
-- ("42501 permission denied for table offers"). Los GRANT abren la tabla;
-- las políticas RLS de 0001 siguen decidiendo qué filas se ven o se tocan.
-- Es idempotente: se puede correr más de una vez.

grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- offers
-- ---------------------------------------------------------------------------

-- authenticated: el dueño administra sus ofertas (RLS filtra por owner_id).
grant select, insert, update, delete on public.offers to authenticated;

-- anon: solo lectura (RLS deja ver solo las publicadas).
revoke all on public.offers from anon;
grant select on public.offers to anon;

-- ---------------------------------------------------------------------------
-- reservations: solo lectura para el dueño de la oferta (RLS); las crea el servidor.
-- ---------------------------------------------------------------------------

revoke all on public.reservations from anon, authenticated;
grant select on public.reservations to authenticated;

-- ---------------------------------------------------------------------------
-- members, charges y webhook_events: solo service_role.
-- ---------------------------------------------------------------------------

revoke all on public.members, public.charges, public.webhook_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- service_role (servidor): se salta RLS, pero también necesita los GRANT.
-- ---------------------------------------------------------------------------

grant select, insert, update, delete
  on public.offers, public.reservations, public.members, public.charges, public.webhook_events
  to service_role;

-- ---------------------------------------------------------------------------
-- Unidades disponibles
-- ---------------------------------------------------------------------------

revoke execute on function public.available_units(uuid) from public;
grant execute on function public.available_units(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Verificación: RLS debe seguir activo en las cinco tablas.
-- ---------------------------------------------------------------------------

do $$
declare
  sin_rls text;
begin
  select string_agg(c.relname, ', ')
    into sin_rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relname in ('offers', 'reservations', 'members', 'charges', 'webhook_events')
    and not c.relrowsecurity;

  if sin_rls is not null then
    raise exception 'RLS no está activo en: %', sin_rls;
  end if;
end;
$$;
