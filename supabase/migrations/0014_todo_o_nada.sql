-- Kuorum: modo Todo o nada para ofertas individuales con mínimo.
--
-- 1. El mínimo (min_units) solo existe en ofertas de 1 persona por equipo.
-- 2. quorum_payment_minutes: tiempo para pagar cuando se alcanza el mínimo
--    (por defecto 60 minutos).
-- 3. Los compromisos (status 'comprometido') ocupan unidades: available_units
--    ahora los cuenta, igual que committed_units (0004_progreso.sql).
-- 4. comprometerse: la persona se apunta sin cobro y sin vencimiento propio.
--
-- Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- offers
-- ---------------------------------------------------------------------------

alter table public.offers
  add column if not exists quorum_payment_minutes integer not null default 60;

alter table public.offers
  drop constraint if exists offers_quorum_payment_minutes_check,
  drop constraint if exists offers_min_units_individual_check;

-- pey exige al menos 6 minutos de vigencia en un cobro CoDi.
alter table public.offers
  add constraint offers_quorum_payment_minutes_check
    check (quorum_payment_minutes between 6 and 1440);

-- not valid: se aplica a toda fila nueva o editada sin revisar las que ya
-- existían (si hubiera una oferta por equipos con mínimo, no tumba la migración).
alter table public.offers
  add constraint offers_min_units_individual_check
    check (min_units is null or group_size = 1) not valid;

-- ---------------------------------------------------------------------------
-- available_units: ahora también resta los compromisos.
-- ---------------------------------------------------------------------------

create or replace function public.available_units(p_offer_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    0,
    o.units - coalesce((
      select sum(r.units)::integer
      from public.reservations r
      where r.offer_id = o.id
        and (
          r.status in ('comprometido', 'confirmado')
          or (r.status = 'apartado' and r.expires_at > now())
        )
    ), 0)
  )
  from public.offers o
  where o.id = p_offer_id
    and (o.published or o.owner_id = (select auth.uid()));
$$;

revoke execute on function public.available_units(uuid) from public;
grant execute on function public.available_units(uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- comprometerse
-- ---------------------------------------------------------------------------

-- Todo pasa en una sola transacción, con la fila de la oferta bloqueada
-- (FOR UPDATE): dos personas apuntándose a la vez esperan su turno, así que ni
-- el conteo ni la revisión del celular se cruzan.
--
-- Regresa una fila:
--   reservacion    id de la reservación nueva
--   compromisos    unidades juntadas contando esta (como committed_units)
--   minimo         min_units de la oferta
--   alcanzo_minimo true solo si ESTE compromiso fue el que llegó al mínimo
--
-- Errores con código corto en el mensaje, como apartar_lugar.
create or replace function public.comprometerse(
  p_offer_id uuid,
  p_alias    text,
  p_phone    text
)
returns table (reservacion uuid, compromisos integer, minimo integer, alcanzo_minimo boolean)
language plpgsql
set search_path = ''
as $$
declare
  v_oferta      public.offers%rowtype;
  v_juntados    integer;
  v_reservacion uuid;
begin
  if p_alias is null or char_length(btrim(p_alias)) not between 1 and 40 then
    raise exception 'alias_invalido' using errcode = 'P0001';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'celular_invalido' using errcode = 'P0001';
  end if;

  select * into v_oferta
  from public.offers
  where id = p_offer_id
  for update;

  if not found or not v_oferta.published then
    raise exception 'oferta_no_encontrada' using errcode = 'P0001';
  end if;
  if v_oferta.deadline <= now() then
    raise exception 'oferta_cerrada' using errcode = 'P0001';
  end if;
  if v_oferta.group_size <> 1 then
    raise exception 'solo_individual' using errcode = 'P0001';
  end if;
  if v_oferta.min_units is null then
    raise exception 'sin_minimo' using errcode = 'P0001';
  end if;

  -- El mismo celular solo se apunta una vez por oferta (mientras su lugar siga
  -- contando: comprometido, apartado vigente o confirmado).
  if exists (
    select 1
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = v_oferta.id
      and m.phone = p_phone
      and (
        r.status in ('comprometido', 'confirmado')
        or (r.status = 'apartado' and r.expires_at > now())
      )
  ) then
    raise exception 'celular_ya_apuntado' using errcode = 'P0001';
  end if;

  select coalesce(sum(r.units), 0)::integer into v_juntados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and (
      r.status in ('comprometido', 'confirmado')
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_juntados + 1 > v_oferta.units then
    raise exception 'sin_lugares' using errcode = 'P0001';
  end if;

  -- Sin expires_at: el compromiso dura hasta que se alcance el mínimo o cierre la oferta.
  insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
  values (v_oferta.id, 'individual', btrim(p_alias), 'comprometido', 1, null)
  returning id into v_reservacion;

  -- Sin cobro: el integrante queda pendiente hasta que se junte el mínimo.
  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents);

  reservacion    := v_reservacion;
  compromisos    := v_juntados + 1;
  minimo         := v_oferta.min_units;
  alcanzo_minimo := v_juntados < v_oferta.min_units and v_juntados + 1 >= v_oferta.min_units;
  return next;
end;
$$;

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas.
revoke execute on function public.comprometerse(uuid, text, text) from public, anon, authenticated;
grant execute on function public.comprometerse(uuid, text, text) to service_role;
