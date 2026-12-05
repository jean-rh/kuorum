-- Kuorum: límite de intentos por IP en las acciones públicas que crean
-- apartados o cobros.
--
-- Sin límite, un script podía apartar o apuntarse con celulares inventados
-- (acaparar el inventario; en Todo o nada los compromisos no vencen y la oferta
-- quedaba bloqueada) o mandar pushes CoDi a celulares ajenos desde la cuenta de
-- pey del organizador.
--
-- limitar_intento(p_ip, p_accion, p_maximo, p_ventana_segundos):
--   true  = se permite (y se cuenta el intento).
--   false = ya hubo p_maximo intentos de esa IP para esa acción en la ventana.
--   La IP llega como hash sha-256 desde el servidor (src/lib/limites.ts): aquí
--   nunca se guarda en claro, igual que recovery_attempts (0020_recuperar.sql).
--   Los intentos de más de un día se borran.
--
-- Requiere 0001–0024. Es idempotente: se puede correr más de una vez.

create table if not exists public.action_attempts (
  id         bigint generated always as identity primary key,
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  accion     text not null check (accion ~ '^[a-z_]{1,40}$'),
  created_at timestamptz not null default now()
);

create index if not exists action_attempts_ip_idx
  on public.action_attempts (accion, ip_hash, created_at);

create index if not exists action_attempts_created_at_idx
  on public.action_attempts (created_at);

-- Sin políticas: nadie la lee desde el navegador; solo la función.
alter table public.action_attempts enable row level security;
revoke all on public.action_attempts from anon, authenticated;

create or replace function public.limitar_intento(
  p_ip               text,
  p_accion           text,
  p_maximo           integer,
  p_ventana_segundos integer
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_intentos integer;
begin
  if p_ip is null or p_ip !~ '^[0-9a-f]{64}$'
     or p_accion is null or p_accion !~ '^[a-z_]{1,40}$'
     or p_maximo is null or p_maximo not between 1 and 10000
     or p_ventana_segundos is null or p_ventana_segundos not between 1 and 86400 then
    raise exception 'parametros_invalidos' using errcode = 'P0001';
  end if;

  -- Un candado por IP y acción: dos intentos simultáneos no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended(p_accion || ':' || p_ip, 0));

  -- Limpieza de vez en cuando (no en cada llamada).
  if random() < 0.02 then
    delete from public.action_attempts where created_at < now() - interval '1 day';
  end if;

  select count(*)::integer into v_intentos
  from public.action_attempts
  where accion = p_accion
    and ip_hash = p_ip
    and created_at > now() - make_interval(secs => p_ventana_segundos);

  if v_intentos >= p_maximo then
    return false;
  end if;

  insert into public.action_attempts (ip_hash, accion) values (p_ip, p_accion);
  return true;
end;
$$;

revoke execute on function public.limitar_intento(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.limitar_intento(text, text, integer, integer) to service_role;
