-- Kuorum: apartar para un equipo.
--
-- En una oferta con group_size >= 2 cada unidad es un equipo: una reservación
-- de tipo 'grupo' ocupa 1 unidad. El capitán aparta y es el primer integrante.
--
-- Modo de pago:
--   'todo'     : el capitán paga todo (un cobro por precio × integrantes).
--   'dividido' : cada integrante paga su parte; el cobro del capitán es solo la suya.
--
-- La reservación se confirma cuando no queda ningún integrante pendiente y lo
-- pagado cubre total_cents (en 'dividido' eso pasa hasta que pagan todos).
-- Por eso aquí también se actualiza confirmar_pago (0007_confirmar.sql).
--
-- Requiere 0001–0009. Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- Columnas
-- ---------------------------------------------------------------------------

alter table public.reservations
  add column if not exists team_name        text,
  add column if not exists payment_mode     text,
  add column if not exists expected_members smallint,
  -- bigint: precio (hasta $1,000,000) × 100 integrantes no cabe en integer.
  add column if not exists total_cents      bigint,
  -- Para el link de invitación. Aleatorio y distinto del id: conocer el id de
  -- la reservación (p. ej. por la URL del capitán) no sirve para unirse.
  add column if not exists invite_token     text;

alter table public.members
  add column if not exists is_captain boolean not null default false;

alter table public.reservations
  drop constraint if exists reservations_team_name_check,
  drop constraint if exists reservations_payment_mode_check,
  drop constraint if exists reservations_expected_members_check,
  drop constraint if exists reservations_total_cents_check,
  drop constraint if exists reservations_invite_token_check,
  drop constraint if exists reservations_grupo_check;

alter table public.reservations
  add constraint reservations_team_name_check
    check (team_name is null or char_length(team_name) between 1 and 40),
  add constraint reservations_payment_mode_check
    check (payment_mode is null or payment_mode in ('todo', 'dividido')),
  add constraint reservations_expected_members_check
    check (expected_members is null or expected_members between 2 and 100),
  add constraint reservations_total_cents_check
    check (total_cents is null or total_cents > 0),
  add constraint reservations_invite_token_check
    check (invite_token is null or invite_token ~ '^[0-9a-f]{64}$'),
  -- Un equipo siempre trae todos sus datos.
  add constraint reservations_grupo_check
    check (
      kind <> 'grupo'
      or (team_name is not null and payment_mode is not null and expected_members is not null
          and total_cents is not null and invite_token is not null)
    );

create unique index if not exists reservations_invite_token_key
  on public.reservations (invite_token);

-- Un solo capitán por reservación.
create unique index if not exists members_un_capitan_idx
  on public.members (reservation_id) where is_captain;

-- ---------------------------------------------------------------------------
-- apartar_equipo
-- ---------------------------------------------------------------------------
--
-- Igual que apartar_lugar (0005_apartar.sql), en una sola transacción:
-- 1. Bloquea la fila de la oferta (FOR UPDATE).
-- 2. Cuenta equipos ocupados: confirmados + apartados que no han vencido.
-- 3. Si hay lugar, crea la reservación 'grupo' (1 unidad, vence en
--    payment_window_minutes) con el capitán como primer integrante.
--
-- Errores: código corto en el mensaje para que el servidor lo traduzca.

create or replace function public.apartar_equipo(
  p_offer_id     uuid,
  p_team_name    text,
  p_alias        text,
  p_phone        text,
  p_payment_mode text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_oferta      public.offers%rowtype;
  v_ocupados    integer;
  v_total       bigint;
  v_parte       bigint;
  v_reservacion uuid;
begin
  if p_team_name is null or char_length(btrim(p_team_name)) not between 1 and 40 then
    raise exception 'nombre_equipo_invalido' using errcode = 'P0001';
  end if;
  if p_alias is null or char_length(btrim(p_alias)) not between 1 and 40 then
    raise exception 'alias_invalido' using errcode = 'P0001';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'celular_invalido' using errcode = 'P0001';
  end if;
  if p_payment_mode is null or p_payment_mode not in ('todo', 'dividido') then
    raise exception 'modo_invalido' using errcode = 'P0001';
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
  if v_oferta.group_size < 2 then
    raise exception 'solo_equipos' using errcode = 'P0001';
  end if;
  if v_oferta.min_units is not null then
    raise exception 'todo_o_nada_no_disponible' using errcode = 'P0001';
  end if;

  -- Montos calculados aquí, nunca recibidos del cliente.
  v_total := v_oferta.unit_price_cents::bigint * v_oferta.group_size;
  v_parte := case when p_payment_mode = 'todo' then v_total else v_oferta.unit_price_cents end;
  -- pey acepta hasta $1,000,000 por cobro.
  if v_parte > 100000000 then
    raise exception 'monto_excedido' using errcode = 'P0001';
  end if;

  -- Mismo celular con un apartado vigente en esta oferta.
  if exists (
    select 1
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = v_oferta.id
      and r.status = 'apartado'
      and r.expires_at > now()
      and m.phone = p_phone
  ) then
    raise exception 'celular_con_apartado' using errcode = 'P0001';
  end if;

  select coalesce(sum(r.units), 0)::integer into v_ocupados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and (
      r.status = 'confirmado'
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_ocupados + 1 > v_oferta.units then
    raise exception 'sin_lugares' using errcode = 'P0001';
  end if;

  insert into public.reservations (
    offer_id, kind, holder_alias, status, units, expires_at,
    team_name, payment_mode, expected_members, total_cents, invite_token
  )
  values (
    v_oferta.id,
    'grupo',
    btrim(p_alias),
    'apartado',
    1,
    now() + make_interval(mins => v_oferta.payment_window_minutes),
    btrim(p_team_name),
    p_payment_mode,
    v_oferta.group_size,
    v_total,
    -- 64 caracteres hex, ~244 bits aleatorios (gen_random_uuid es de Postgres,
    -- no necesita pgcrypto).
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  )
  returning id into v_reservacion;

  insert into public.members (reservation_id, alias, phone, share_cents, is_captain)
  values (v_reservacion, btrim(p_alias), p_phone, v_parte::integer, true);

  return v_reservacion;
end;
$$;

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas.
revoke execute on function public.apartar_equipo(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.apartar_equipo(uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- confirmar_pago: igual que en 0007, salvo el paso final. Una reservación de
-- equipo se confirma solo cuando lo pagado cubre su total_cents.
-- ---------------------------------------------------------------------------

create or replace function public.confirmar_pago(
  p_webhook_id     text,
  p_num_ref        text,
  p_amount_cents   integer,
  p_transaction_id text,
  p_paid_at        timestamptz
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_cobro       public.charges%rowtype;
  v_integrante  public.members%rowtype;
  v_reservacion public.reservations%rowtype;
  v_oferta      public.offers%rowtype;
  v_ocupados    integer;
begin
  -- 1. Idempotencia.
  insert into public.webhook_events (webhook_id) values (p_webhook_id)
  on conflict (webhook_id) do nothing;
  if not found then
    return 'duplicado';
  end if;

  -- 2. Cobro por numRef.
  select * into v_cobro from public.charges where num_ref = p_num_ref for update;
  if not found then
    return 'cobro_no_encontrado';
  end if;

  if v_cobro.status in ('pagado', 'revisar', 'reembolso_pendiente') then
    return 'pago_repetido';
  end if;

  -- 3. Monto distinto: a revisión, sin confirmar.
  if p_amount_cents <> v_cobro.amount_cents then
    update public.charges
    set status = 'revisar', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
        amount_paid_cents = p_amount_cents
    where id = v_cobro.id;
    return 'monto_distinto';
  end if;

  select * into v_integrante from public.members where id = v_cobro.member_id for update;
  select * into v_reservacion from public.reservations where id = v_integrante.reservation_id for update;
  select * into v_oferta from public.offers where id = v_reservacion.offer_id for update;

  if v_reservacion.status = 'confirmado' then
    update public.charges
    set status = 'reembolso_pendiente', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
        amount_paid_cents = p_amount_cents
    where id = v_cobro.id;
    return 'doble_pago';
  end if;

  -- 5. Pago tardío: el apartado ya no cuenta como lugar ocupado.
  if not (v_reservacion.status = 'apartado' and v_reservacion.expires_at > now()) then
    select coalesce(sum(r.units), 0)::integer into v_ocupados
    from public.reservations r
    where r.offer_id = v_oferta.id
      and r.id <> v_reservacion.id
      and (
        r.status = 'confirmado'
        or (r.status = 'apartado' and r.expires_at > now())
      );

    if v_ocupados + v_reservacion.units > v_oferta.units then
      update public.charges
      set status = 'reembolso_pendiente', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
          amount_paid_cents = p_amount_cents
      where id = v_cobro.id;
      update public.members set payment_status = 'reembolso_pendiente' where id = v_integrante.id;
      update public.reservations set status = 'vencido' where id = v_reservacion.id;
      return 'reembolso_pendiente';
    end if;
  end if;

  -- 4. Confirmar.
  update public.charges
  set status = 'pagado', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
      amount_paid_cents = p_amount_cents
  where id = v_cobro.id;
  update public.members set payment_status = 'pagado' where id = v_integrante.id;

  -- La reservación se confirma cuando pagaron todos sus integrantes y, en
  -- equipos, lo pagado cubre el total (con 'dividido' faltan los demás).
  if not exists (
    select 1 from public.members m
    where m.reservation_id = v_reservacion.id and m.payment_status <> 'pagado'
  ) and (
    v_reservacion.total_cents is null
    or (
      select coalesce(sum(m.share_cents), 0)
      from public.members m
      where m.reservation_id = v_reservacion.id and m.payment_status = 'pagado'
    ) >= v_reservacion.total_cents
  ) then
    update public.reservations set status = 'confirmado' where id = v_reservacion.id;
    return case when v_reservacion.status = 'apartado' and v_reservacion.expires_at > now()
                then 'confirmado' else 'confirmado_tardio' end;
  end if;

  return 'pago_parcial';
end;
$$;

revoke execute on function public.confirmar_pago(text, text, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.confirmar_pago(text, text, integer, text, timestamptz) to service_role;
