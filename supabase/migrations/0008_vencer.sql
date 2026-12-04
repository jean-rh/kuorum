-- Kuorum: marcar como 'vencido' los apartados cuyo tiempo ya pasó.
--
-- No es lo que libera el lugar: available_units, committed_units,
-- apartar_lugar y confirmar_pago ya solo cuentan apartados con
-- expires_at > now(), así que un lugar queda libre en cuanto vence, aunque
-- nadie llame a esta función. Esto solo deja la base al día (panel, reportes).
--
-- Usa now() de la base, no la hora del servidor de Next. Con p_reservacion_id
-- vence solo esa reservación (la usa GET /api/apartados/[id]/estado); sin él,
-- todas (la usa la tarea de 0009_limpieza.sql).
--
-- Si confirmar_pago tiene bloqueada la reservación, este UPDATE espera y luego
-- vuelve a revisar el WHERE: si ya quedó 'confirmado', no la toca.
-- Un pago tardío sobre un apartado 'vencido' se sigue procesando igual en
-- confirmar_pago (paso 5).
-- Es idempotente: se puede correr más de una vez.

create or replace function public.vencer_apartados(p_reservacion_id uuid default null)
returns integer
language sql
volatile
set search_path = ''
as $$
  with vencidos as (
    update public.reservations
    set status = 'vencido'
    where status = 'apartado'
      and expires_at <= now()
      and (p_reservacion_id is null or id = p_reservacion_id)
    returning 1
  )
  select count(*)::integer from vencidos;
$$;

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas.
revoke execute on function public.vencer_apartados(uuid) from public, anon, authenticated;
grant execute on function public.vencer_apartados(uuid) to service_role;
