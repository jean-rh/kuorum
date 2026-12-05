-- Kuorum: Todo o nada, al alcanzar el mínimo o al vencer la fecha límite.
--
-- 1. offers.quorum_reached_at: cuándo se juntó el mínimo. Se escribe una sola
--    vez, dentro de comprometerse y con la oferta bloqueada (FOR UPDATE): si dos
--    personas se apuntan en el mismo segundo, la segunda espera y ya ve la
--    marca, así que el quórum no se dispara dos veces.
-- 2. En esa misma transacción todos los compromisos pasan a 'apartado' con
--    expires_at = now() + quorum_payment_minutes y cobro_por_generar = true.
--    Desde ahí siguen el flujo normal: cobro CoDi, webhook (confirmar_pago) y
--    vencimiento (vencer_apartados), que libera el lugar para apartados normales.
-- 3. reservations.cobro_por_generar: el servidor la reclama (la pone en false)
--    antes de crear el cobro push y la regresa a true si pey falla, para
--    reintentar después (src/lib/quorum.ts).
-- 4. apartar_lugar acepta ofertas Todo o nada una vez alcanzado el mínimo.
-- 5. cerrar_sin_minimo: si la fecha límite pasó sin quórum, los compromisos
--    quedan 'cancelado' (nadie recibe cobro). Se llama al consultar, como
--    vencer_apartados; no hay crons de Vercel.
--
-- Requiere 0001–0014. Es idempotente: se puede correr más de una vez.

alter table public.offers
  add column if not exists quorum_reached_at timestamptz;

alter table public.reservations
  add column if not exists cobro_por_generar boolean not null default false;

create index if not exists reservations_cobro_por_generar_idx
  on public.reservations (offer_id)
  where cobro_por_generar;

-- ---------------------------------------------------------------------------
-- comprometerse: igual que en 0014, pero el compromiso que llega al mínimo
-- convierte a todos en apartados. Ya alcanzado, rechaza con 'minimo_alcanzado'
-- (desde ahí se aparta normal con apartar_lugar).
-- ---------------------------------------------------------------------------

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
  v_alcanzo     boolean;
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
  if v_oferta.quorum_reached_at is not null then
    raise exception 'minimo_alcanzado' using errcode = 'P0001';
  end if;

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

  insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
  values (v_oferta.id, 'individual', btrim(p_alias), 'comprometido', 1, null)
  returning id into v_reservacion;

  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents);

  v_alcanzo := v_juntados + 1 >= v_oferta.min_units;

  if v_alcanzo then
    -- Una sola vez: quorum_reached_at era null y la oferta sigue bloqueada.
    update public.offers set quorum_reached_at = now() where id = v_oferta.id;

    update public.reservations
    set status            = 'apartado',
        expires_at        = now() + make_interval(mins => v_oferta.quorum_payment_minutes),
        cobro_por_generar = true
    where offer_id = v_oferta.id
      and status = 'comprometido';
  end if;

  reservacion    := v_reservacion;
  compromisos    := v_juntados + 1;
  minimo         := v_oferta.min_units;
  alcanzo_minimo := v_alcanzo;
  return next;
end;
$$;

revoke execute on function public.comprometerse(uuid, text, text) from public, anon, authenticated;
grant execute on function public.comprometerse(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- apartar_lugar: igual que en 0005, pero en Todo o nada se puede apartar una
-- vez que se juntó el mínimo.
-- ---------------------------------------------------------------------------

create or replace function public.apartar_lugar(
  p_offer_id uuid,
  p_alias    text,
  p_phone    text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_oferta      public.offers%rowtype;
  v_ocupados    integer;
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
  if v_oferta.min_units is not null and v_oferta.quorum_reached_at is null then
    raise exception 'todo_o_nada_no_disponible' using errcode = 'P0001';
  end if;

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
      r.status in ('comprometido', 'confirmado')
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_ocupados + 1 > v_oferta.units then
    raise exception 'sin_lugares' using errcode = 'P0001';
  end if;

  insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
  values (
    v_oferta.id,
    'individual',
    btrim(p_alias),
    'apartado',
    1,
    now() + make_interval(mins => v_oferta.payment_window_minutes)
  )
  returning id into v_reservacion;

  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents);

  return v_reservacion;
end;
$$;

revoke execute on function public.apartar_lugar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apartar_lugar(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- cerrar_sin_minimo: la fecha límite pasó sin juntar el mínimo.
-- ---------------------------------------------------------------------------
--
-- Con la oferta bloqueada (el mismo candado que comprometerse), así que no se
-- cruza con un último compromiso. Solo es para tener la base al día: la página
-- ya muestra "cancelada" en cuanto pasa la fecha límite sin quórum.
-- Regresa cuántos compromisos quedaron cancelados.

create or replace function public.cerrar_sin_minimo(p_offer_id uuid)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_total integer;
begin
  perform 1
  from public.offers
  where id = p_offer_id
    and min_units is not null
    and quorum_reached_at is null
    and deadline <= now()
  for update;
  if not found then
    return 0;
  end if;

  update public.reservations
  set status = 'cancelado'
  where offer_id = p_offer_id
    and status = 'comprometido';
  get diagnostics v_total = row_count;
  return v_total;
end;
$$;

revoke execute on function public.cerrar_sin_minimo(uuid) from public, anon, authenticated;
grant execute on function public.cerrar_sin_minimo(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Solo comprometerse marca el quórum. El dueño puede editar su oferta desde el
-- navegador (política "Dueño edita sus ofertas"), así que un trigger le impide
-- escribir quorum_reached_at (en Postgres no basta con revocar la columna si
-- tiene permiso sobre toda la tabla).
-- ---------------------------------------------------------------------------

create or replace function public.proteger_quorum()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and (
    (tg_op = 'INSERT' and new.quorum_reached_at is not null)
    or (tg_op = 'UPDATE' and new.quorum_reached_at is distinct from old.quorum_reached_at)
  ) then
    raise exception 'quorum_protegido' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists offers_proteger_quorum on public.offers;
create trigger offers_proteger_quorum
  before insert or update on public.offers
  for each row execute function public.proteger_quorum();
