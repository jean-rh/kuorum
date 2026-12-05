-- Kuorum: "¿Perdiste tu comprobante?" — encontrar un apartado con folio y celular.
--
-- recuperar_apartado(p_ip, p_offer_id, p_num_ref, p_phone):
--   1. Límite por IP: como máximo 5 intentos cada 10 minutos (se cuentan
--      todos, salgan bien o no). Pasado el límite lanza 'demasiados_intentos'
--      sin buscar nada. La IP llega ya como hash (sha-256) desde el servidor:
--      aquí no se guarda la IP en claro. Los intentos de más de un día se borran.
--   2. Busca el cobro por numRef dentro de la oferta y solo responde si el
--      celular es el de quien lo paga (el integrante o, en "Yo te cubro",
--      quien cubre). Si no coincide algo, regresa cero filas: el servidor
--      muestra el mismo mensaje sin decir qué dato estuvo mal.
--   Regresa: tipo (individual · capitan · integrante), reservación, integrante
--   y token de invitación (solo para integrantes), para armar la ruta.
--
-- Requiere 0001–0019. Es idempotente: se puede correr más de una vez.

create table if not exists public.recovery_attempts (
  id         bigint generated always as identity primary key,
  ip_hash    text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists recovery_attempts_ip_idx
  on public.recovery_attempts (ip_hash, created_at);

-- Sin políticas: nadie la lee desde el navegador; solo la función.
alter table public.recovery_attempts enable row level security;
revoke all on public.recovery_attempts from anon, authenticated;

create or replace function public.recuperar_apartado(
  p_ip       text,
  p_offer_id uuid,
  p_num_ref  text,
  p_phone    text
)
returns table (tipo text, reservacion uuid, integrante uuid, token text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_intentos integer;
begin
  if p_ip is null or p_ip !~ '^[0-9a-f]{64}$' then
    raise exception 'ip_invalida' using errcode = 'P0001';
  end if;

  -- Un candado por IP: dos intentos simultáneos de la misma IP no se saltan el límite.
  perform pg_advisory_xact_lock(hashtextextended(p_ip, 0));

  delete from public.recovery_attempts where created_at < now() - interval '1 day';

  select count(*)::integer into v_intentos
  from public.recovery_attempts
  where ip_hash = p_ip
    and created_at > now() - interval '10 minutes';

  if v_intentos >= 5 then
    raise exception 'demasiados_intentos' using errcode = 'P0001';
  end if;

  insert into public.recovery_attempts (ip_hash) values (p_ip);

  if p_num_ref is null or p_num_ref !~ '^[0-9]{1,7}$'
     or p_phone is null or p_phone !~ '^[0-9]{10}$' then
    return;
  end if;

  return query
  select case
           when r.kind = 'individual' then 'individual'
           when quien.is_captain then 'capitan'
           else 'integrante'
         end,
         r.id,
         quien.id,
         case when r.kind = 'grupo' and not quien.is_captain then r.invite_token end
  from public.charges c
  join public.members m on m.id = c.member_id
  join public.reservations r on r.id = m.reservation_id
  -- Quien paga el cobro: el integrante o quien cubre su plaza.
  join public.members quien on quien.id = coalesce(c.payer_member_id, m.id)
  where c.num_ref = p_num_ref
    and r.offer_id = p_offer_id
    and quien.phone = p_phone
  limit 1;
end;
$$;

revoke execute on function public.recuperar_apartado(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.recuperar_apartado(text, uuid, text, text) to service_role;
