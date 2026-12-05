-- Kuorum: límites contra abuso, todo en la base (en Vercel cada petición puede
-- correr en un servidor distinto, así que la memoria del servidor no sirve).
--
-- 1. action_attempts guarda también intentos por celular o correo, no solo
--    por IP: columna `tipo` ('ip' o 'clave') y `clave_hash` (antes ip_hash).
--    Siempre hash sha-256 desde el servidor (src/lib/limites.ts): aquí nunca
--    llega la IP, el celular ni el correo en claro.
-- 2. limitar_accion(...) revisa la IP y la clave (celular o correo) en UNA
--    llamada: si cualquiera de las dos ya llegó a su máximo en la ventana,
--    regresa false y no registra nada; si no, registra las dos y regresa true.
--    limitar_intento (0025) sigue funcionando para el código anterior.
-- 3. Un celular no puede tener más de un apartado esperando pago en la misma
--    oferta, sea individual, compromiso de Todo o nada, capitán o integrante
--    de un equipo: trigger en members ('celular_con_apartado'). apartar_lugar
--    y comprometerse ya lo revisaban (0019); ahora también apartar_equipo y
--    unirse_equipo, con un candado por oferta y celular contra carreras.
-- 4. apartado_pendiente(oferta, celular, alias): el apartado sin pagar de ese
--    celular en la oferta, para mandar a la persona a él en vez de crear otro.
--    Solo responde si el alias también coincide, para que con solo conocer un
--    celular no se pueda abrir el apartado de otra persona.
-- 5. borrar_intentos_viejos(): borra action_attempts y recovery_attempts de
--    más de 24 horas. Cada hora con pg_cron (como 0009_limpieza.sql); si
--    pg_cron no está, solo avisa con un NOTICE.
--
-- Requiere 0001–0027. Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- 1. Tabla de intentos
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'action_attempts' and column_name = 'ip_hash'
  ) then
    alter table public.action_attempts rename column ip_hash to clave_hash;
  end if;
end;
$$;

alter table public.action_attempts
  add column if not exists tipo text not null default 'ip';

alter table public.action_attempts drop constraint if exists action_attempts_tipo_check;
alter table public.action_attempts
  add constraint action_attempts_tipo_check check (tipo in ('ip', 'clave'));

drop index if exists public.action_attempts_ip_idx;
create index if not exists action_attempts_clave_idx
  on public.action_attempts (accion, tipo, clave_hash, created_at);

-- ---------------------------------------------------------------------------
-- 2. limitar_accion
-- ---------------------------------------------------------------------------

create or replace function public.limitar_accion(
  p_accion           text,
  p_ip               text,
  p_maximo_ip        integer,
  p_clave            text,
  p_maximo_clave     integer,
  p_ventana_segundos integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_desde timestamptz;
begin
  if p_accion is null or p_accion !~ '^[a-z_]{1,40}$'
     or p_ip is null or p_ip !~ '^[0-9a-f]{64}$'
     or p_maximo_ip is null or p_maximo_ip not between 1 and 10000
     or (p_clave is not null and p_clave !~ '^[0-9a-f]{64}$')
     or (p_clave is not null and (p_maximo_clave is null or p_maximo_clave not between 1 and 10000))
     or p_ventana_segundos is null or p_ventana_segundos not between 1 and 86400 then
    raise exception 'parametros_invalidos' using errcode = 'P0001';
  end if;

  -- Candados por IP y por clave (siempre en ese orden): dos intentos
  -- simultáneos no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended('ip:' || p_accion || ':' || p_ip, 0));
  if p_clave is not null then
    perform pg_advisory_xact_lock(hashtextextended('clave:' || p_accion || ':' || p_clave, 0));
  end if;

  -- Por si pg_cron no está: de vez en cuando (no en cada llamada) limpia aquí.
  if random() < 0.02 then
    perform public.borrar_intentos_viejos();
  end if;

  v_desde := now() - make_interval(secs => p_ventana_segundos);

  if (
    select count(*) from public.action_attempts
    where accion = p_accion and tipo = 'ip' and clave_hash = p_ip and created_at > v_desde
  ) >= p_maximo_ip then
    return false;
  end if;

  if p_clave is not null and (
    select count(*) from public.action_attempts
    where accion = p_accion and tipo = 'clave' and clave_hash = p_clave and created_at > v_desde
  ) >= p_maximo_clave then
    return false;
  end if;

  insert into public.action_attempts (clave_hash, accion, tipo) values (p_ip, p_accion, 'ip');
  if p_clave is not null then
    insert into public.action_attempts (clave_hash, accion, tipo) values (p_clave, p_accion, 'clave');
  end if;
  return true;
end;
$$;

revoke execute on function public.limitar_accion(text, text, integer, text, integer, integer) from public, anon, authenticated;
grant execute on function public.limitar_accion(text, text, integer, text, integer, integer) to service_role;

-- La versión de 0025 (solo IP), sobre la columna renombrada, para que el
-- código desplegado antes de esta migración siga limitando.
create or replace function public.limitar_intento(
  p_ip               text,
  p_accion           text,
  p_maximo           integer,
  p_ventana_segundos integer
)
returns boolean
language sql
volatile
security definer
set search_path = ''
as $$
  select public.limitar_accion(p_accion, p_ip, p_maximo, null, null, p_ventana_segundos);
$$;

revoke execute on function public.limitar_intento(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.limitar_intento(text, text, integer, integer) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Un apartado esperando pago por celular y oferta
-- ---------------------------------------------------------------------------

create or replace function public.un_apartado_por_celular()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_oferta uuid;
begin
  -- Plazas de "Yo te cubro" sin celular.
  if new.phone is null then
    return new;
  end if;

  select r.offer_id into v_oferta from public.reservations r where r.id = new.reservation_id;

  -- Dos inserciones simultáneas del mismo celular en la misma oferta (por
  -- ejemplo, unirse a dos equipos distintos) se forman en fila.
  perform pg_advisory_xact_lock(hashtextextended('celular:' || v_oferta::text || ':' || new.phone, 0));

  if exists (
    select 1
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = v_oferta
      and m.phone = new.phone
      and m.id <> new.id
      and m.payment_status = 'pendiente'
      and (
        r.status = 'comprometido'
        or (r.status = 'apartado' and r.expires_at > now())
      )
  ) then
    raise exception 'celular_con_apartado' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke execute on function public.un_apartado_por_celular() from public, anon, authenticated;

drop trigger if exists members_un_apartado_por_celular on public.members;
create trigger members_un_apartado_por_celular
  before insert on public.members
  for each row execute function public.un_apartado_por_celular();

-- ---------------------------------------------------------------------------
-- 4. apartado_pendiente
-- ---------------------------------------------------------------------------

create or replace function public.apartado_pendiente(
  p_offer_id uuid,
  p_phone    text,
  p_alias    text
)
returns table (tipo text, reservacion uuid, integrante uuid, token text)
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when r.kind = 'individual' then 'individual'
           when m.is_captain then 'capitan'
           else 'integrante'
         end,
         r.id,
         m.id,
         case when r.kind = 'grupo' and not m.is_captain then r.invite_token end
  from public.members m
  join public.reservations r on r.id = m.reservation_id
  where r.offer_id = p_offer_id
    and p_phone ~ '^[0-9]{10}$'
    and m.phone = p_phone
    and lower(btrim(m.alias)) = lower(btrim(p_alias))
    and m.payment_status = 'pendiente'
    and (
      r.status = 'comprometido'
      or (r.status = 'apartado' and r.expires_at > now())
    )
  order by r.created_at desc
  limit 1;
$$;

revoke execute on function public.apartado_pendiente(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apartado_pendiente(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Limpieza
-- ---------------------------------------------------------------------------

create or replace function public.borrar_intentos_viejos()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_borrados integer;
  v_mas      integer;
begin
  delete from public.action_attempts where created_at < now() - interval '24 hours';
  get diagnostics v_borrados = row_count;
  delete from public.recovery_attempts where created_at < now() - interval '24 hours';
  get diagnostics v_mas = row_count;
  return v_borrados + v_mas;
end;
$$;

revoke execute on function public.borrar_intentos_viejos() from public, anon, authenticated;
grant execute on function public.borrar_intentos_viejos() to service_role;

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible en este proyecto: no se programó la limpieza de intentos.';
    return;
  end if;

  create extension if not exists pg_cron;

  perform cron.schedule(
    'kuorum-borrar-intentos',
    '17 * * * *',
    'select public.borrar_intentos_viejos()'
  );
end;
$$;

-- Para revisar:   select * from cron.job where jobname = 'kuorum-borrar-intentos';
-- Para quitarla:  select cron.unschedule('kuorum-borrar-intentos');
