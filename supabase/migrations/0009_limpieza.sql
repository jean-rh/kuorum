-- Kuorum: tarea cada minuto que marca como vencidos los apartados viejos
-- (Supabase Cron / pg_cron). Requiere 0008_vencer.sql.
--
-- Opcional: los lugares se liberan solos aunque esta tarea no exista (ver
-- 0008_vencer.sql). No usa crons de Vercel.
--
-- Si pg_cron no está disponible en el proyecto, no falla: solo avisa con un
-- NOTICE y no programa nada.
-- Es idempotente: cron.schedule con el mismo nombre actualiza la tarea.

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible en este proyecto: no se programó la limpieza.';
    return;
  end if;

  create extension if not exists pg_cron;

  perform cron.schedule(
    'kuorum-vencer-apartados',
    '* * * * *',
    'select public.vencer_apartados()'
  );
end;
$$;

-- Para revisar:   select * from cron.job where jobname = 'kuorum-vencer-apartados';
--                 select * from cron.job_run_details order by start_time desc limit 10;
-- Para quitarla:  select cron.unschedule('kuorum-vencer-apartados');
