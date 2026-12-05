-- Kuorum: plazo de conservación del aviso de privacidad.
--
-- borrar_datos_vencidos() borra los datos personales (alias y celular) de los
-- apartados de ofertas cuya fecha límite pasó hace más de 12 meses. Conserva
-- montos, estados, folios (charges.num_ref) y comprobantes para el registro
-- del organizador: el alias queda como "Datos borrados" y el celular en null.
--
-- No toca apartados con un pago por atender sin resolver (revisar o
-- reembolso_pendiente sin resolved_at): el organizador necesita el contacto
-- para devolver el dinero. Se borran en cuanto lo marque como resuelto.
--
-- Se programa cada día a las 09:00 UTC (03:00 en el centro de México) con
-- pg_cron, como 0009_limpieza.sql: si pg_cron no está disponible, solo avisa
-- con un NOTICE. Es idempotente: se puede correr más de una vez.

alter table public.members
  add column if not exists datos_borrados_en timestamptz;
alter table public.reservations
  add column if not exists datos_borrados_en timestamptz;

-- Un integrante con los datos borrados ya no tiene celular ni pagador.
alter table public.members drop constraint if exists members_celular_o_pagador_check;
alter table public.members
  add constraint members_celular_o_pagador_check
    check (phone is not null or payer_member_id is not null or datos_borrados_en is not null);

create or replace function public.borrar_datos_vencidos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservaciones uuid[];
begin
  select coalesce(array_agg(r.id), '{}')
    into v_reservaciones
  from public.reservations r
  join public.offers o on o.id = r.offer_id
  where o.deadline < now() - interval '12 months'
    and r.datos_borrados_en is null
    and not exists (
      select 1
      from public.members m
      join public.charges c on c.member_id = m.id
      where m.reservation_id = r.id
        and c.status::text in ('revisar', 'reembolso_pendiente')
        and c.resolved_at is null
    );

  if cardinality(v_reservaciones) = 0 then
    return 0;
  end if;

  update public.members
     set alias = 'Datos borrados', phone = null, datos_borrados_en = now()
   where reservation_id = any (v_reservaciones)
     and datos_borrados_en is null;

  update public.reservations
     set holder_alias = 'Datos borrados', datos_borrados_en = now()
   where id = any (v_reservaciones);

  return cardinality(v_reservaciones);
end;
$$;

-- Solo la tarea programada (o el SQL editor) la corre.
revoke execute on function public.borrar_datos_vencidos() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible en este proyecto: no se programó el borrado de datos.';
    return;
  end if;

  create extension if not exists pg_cron;

  perform cron.schedule(
    'kuorum-borrar-datos-vencidos',
    '0 9 * * *',
    'select public.borrar_datos_vencidos()'
  );
end;
$$;

-- Para revisar:   select * from cron.job where jobname = 'kuorum-borrar-datos-vencidos';
--                 select * from cron.job_run_details order by start_time desc limit 10;
-- Para probarla:  select public.borrar_datos_vencidos();  -- regresa cuántos apartados borró
-- Para quitarla:  select cron.unschedule('kuorum-borrar-datos-vencidos');
