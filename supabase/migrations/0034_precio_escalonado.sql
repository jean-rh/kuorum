-- Kuorum: precio escalonado en Todo o nada.
--
-- 1. offers.tier1_units / tier1_price_cents y tier2_units / tier2_price_cents:
--    hasta dos escalones opcionales ("si llegamos a 20, cuesta $80"). El precio
--    base (unit_price_cents) aplica al llegar al mínimo. Solo con mínimo y 1
--    persona por equipo; mínimo < escalón 1 < escalón 2 <= unidades y cada
--    escalón más barato que el anterior (CHECK offers_escalones_check).
-- 2. Con escalones, el cobro ya no se dispara al juntarse el mínimo, porque el
--    precio todavía puede bajar: comprometerse solo marca quorum_reached_at y
--    sigue aceptando compromisos hasta la fecha límite (o hasta llenar).
-- 3. cerrar_escalonada: con la oferta bloqueada y una sola vez
--    (cierre_cobrado_at), calcula el precio del escalón alcanzado, reescribe
--    members.share_cents = precio × cantidad y pasa los compromisos a 'apartado'
--    con cobro_por_generar = true. Desde ahí sigue el flujo de siempre
--    (src/lib/quorum.ts, webhook, vencimiento). La llama el servidor al pasar la
--    fecha límite (al abrir cualquier pantalla de la oferta y en el cron
--    diario) o el dueño con "Cerrar y cobrar ahora" (p_anticipado).
-- 4. Una oferta con escalones nunca crea apartados directos (apartar_lugar,
--    lista de espera): pagarían el precio base antes del cierre. Lo impiden
--    dos triggers.
-- 5. Sin escalones (tier1_units null) todo funciona igual que antes.
--
-- Requiere 0001–0033. Es idempotente: se puede correr más de una vez.

alter table public.offers
  add column if not exists tier1_units integer,
  add column if not exists tier1_price_cents integer,
  add column if not exists tier2_units integer,
  add column if not exists tier2_price_cents integer,
  add column if not exists cierre_cobrado_at timestamptz,
  add column if not exists precio_cierre_cents integer;

alter table public.offers
  drop constraint if exists offers_escalones_check,
  drop constraint if exists offers_precio_cierre_check;

alter table public.offers
  add constraint offers_escalones_check check (
    (tier1_units is null) = (tier1_price_cents is null)
    and (tier2_units is null) = (tier2_price_cents is null)
    and (tier2_units is null or tier1_units is not null)
    and (
      tier1_units is null
      or (
        min_units is not null
        and group_size = 1
        and tier1_units > min_units
        and tier1_units <= units
        and tier1_price_cents >= 100
        and tier1_price_cents < unit_price_cents
      )
    )
    and (
      tier2_units is null
      or (
        tier2_units > tier1_units
        and tier2_units <= units
        and tier2_price_cents >= 100
        and tier2_price_cents < tier1_price_cents
      )
    )
  ),
  add constraint offers_precio_cierre_check check (precio_cierre_cents is null or precio_cierre_cents >= 100);

-- La página pública muestra el precio actual y el siguiente escalón, y sabe si
-- ya se cerró. cierre_cobrado_at y precio_cierre_cents no dicen nada privado.
grant select (
  tier1_units,
  tier1_price_cents,
  tier2_units,
  tier2_price_cents,
  cierre_cobrado_at,
  precio_cierre_cents
) on public.offers to anon, authenticated;

-- ---------------------------------------------------------------------------
-- precio_escalonado: precio por unidad según cuántas unidades se juntaron.
-- ---------------------------------------------------------------------------

create or replace function public.precio_escalonado(p_oferta public.offers, p_juntados integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_oferta.tier2_units is not null and p_juntados >= p_oferta.tier2_units then p_oferta.tier2_price_cents
    when p_oferta.tier1_units is not null and p_juntados >= p_oferta.tier1_units then p_oferta.tier1_price_cents
    else p_oferta.unit_price_cents
  end;
$$;

revoke execute on function public.precio_escalonado(public.offers, integer) from public, anon, authenticated;
grant execute on function public.precio_escalonado(public.offers, integer) to service_role;

-- ---------------------------------------------------------------------------
-- comprometerse: igual que en 0019, salvo en ofertas con escalones.
-- ---------------------------------------------------------------------------

create or replace function public.comprometerse(
  p_offer_id uuid,
  p_alias    text,
  p_phone    text,
  p_cantidad integer default 1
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
  v_escalonada  boolean;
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
  v_escalonada := v_oferta.tier1_units is not null;

  if v_oferta.deadline <= now() or v_oferta.cierre_cobrado_at is not null then
    raise exception 'oferta_cerrada' using errcode = 'P0001';
  end if;
  if v_oferta.group_size <> 1 then
    raise exception 'solo_individual' using errcode = 'P0001';
  end if;
  if v_oferta.min_units is null then
    raise exception 'sin_minimo' using errcode = 'P0001';
  end if;
  -- Con escalones se sigue apuntando después del mínimo: el precio puede bajar.
  if v_oferta.quorum_reached_at is not null and not v_escalonada then
    raise exception 'minimo_alcanzado' using errcode = 'P0001';
  end if;

  -- Antes del cobro nadie ha pagado: un compromiso por celular.
  if exists (
    select 1
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = v_oferta.id
      and m.phone = p_phone
      and r.status = 'comprometido'
  ) then
    raise exception 'celular_ya_apuntado' using errcode = 'P0001';
  end if;

  perform public.revisar_cantidad(v_oferta, p_phone, p_cantidad);

  select coalesce(sum(r.units), 0)::integer into v_juntados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and (
      r.status in ('comprometido', 'confirmado')
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_juntados + p_cantidad > v_oferta.units then
    raise exception 'sin_lugares' using errcode = 'P0001';
  end if;

  insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
  values (v_oferta.id, 'individual', btrim(p_alias), 'comprometido', p_cantidad, null)
  returning id into v_reservacion;

  -- Con escalones es solo referencia: cerrar_escalonada pone el monto final.
  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents * p_cantidad);

  -- Solo el compromiso que cruza el mínimo (quorum_reached_at era null).
  v_alcanzo := v_oferta.quorum_reached_at is null and v_juntados + p_cantidad >= v_oferta.min_units;

  if v_alcanzo then
    -- Una sola vez: quorum_reached_at era null y la oferta sigue bloqueada.
    update public.offers set quorum_reached_at = now() where id = v_oferta.id;

    -- Sin escalones, el cobro sale ya (como en 0015). Con escalones, al cierre.
    if not v_escalonada then
      update public.reservations
      set status            = 'apartado',
          expires_at        = now() + make_interval(mins => v_oferta.quorum_payment_minutes),
          cobro_por_generar = true
      where offer_id = v_oferta.id
        and status = 'comprometido';
    end if;
  end if;

  reservacion    := v_reservacion;
  compromisos    := v_juntados + p_cantidad;
  minimo         := v_oferta.min_units;
  alcanzo_minimo := v_alcanzo;
  return next;
end;
$$;

revoke execute on function public.comprometerse(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.comprometerse(uuid, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- cerrar_escalonada: cobra con el precio del escalón alcanzado.
-- ---------------------------------------------------------------------------
--
-- Solo hace algo si la oferta tiene escalones, ya juntó el mínimo, no se ha
-- cerrado y pasó la fecha límite (o p_anticipado: el dueño tocó "Cerrar y
-- cobrar ahora"; el servidor revisa antes que sea el dueño). Con la oferta
-- bloqueada y cierre_cobrado_at escrito una sola vez, dos llamadas al mismo
-- tiempo no cobran dos veces: la segunda no regresa filas.
-- Sin mínimo a la fecha límite no toca nada: eso es cerrar_sin_minimo.

create or replace function public.cerrar_escalonada(p_offer_id uuid, p_anticipado boolean default false)
returns table (cobros integer, precio_cents integer, juntados integer)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_oferta   public.offers%rowtype;
  v_juntados integer;
  v_cobros   integer;
  v_precio   integer;
begin
  select * into v_oferta
  from public.offers
  where id = p_offer_id
  for update;

  if not found
     or v_oferta.tier1_units is null
     or v_oferta.quorum_reached_at is null
     or v_oferta.cierre_cobrado_at is not null then
    return;
  end if;
  if not p_anticipado and v_oferta.deadline > now() then
    return;
  end if;

  select coalesce(sum(r.units), 0)::integer, count(*)::integer
    into v_juntados, v_cobros
  from public.reservations r
  where r.offer_id = v_oferta.id
    and r.status = 'comprometido';

  v_precio := public.precio_escalonado(v_oferta, v_juntados);

  update public.members m
  set share_cents = v_precio * r.units
  from public.reservations r
  where r.id = m.reservation_id
    and r.offer_id = v_oferta.id
    and r.status = 'comprometido';

  update public.reservations
  set status            = 'apartado',
      expires_at        = now() + make_interval(mins => v_oferta.quorum_payment_minutes),
      cobro_por_generar = true
  where offer_id = v_oferta.id
    and status = 'comprometido';

  update public.offers
  set cierre_cobrado_at   = now(),
      precio_cierre_cents = v_precio
  where id = v_oferta.id;

  cobros       := v_cobros;
  precio_cents := v_precio;
  juntados     := v_juntados;
  return next;
end;
$$;

revoke execute on function public.cerrar_escalonada(uuid, boolean) from public, anon, authenticated;
grant execute on function public.cerrar_escalonada(uuid, boolean) to service_role;

-- Ofertas que ya deberían haberse cerrado (para el cron diario de respaldo).
create or replace function public.escalonadas_por_cerrar()
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select o.id
  from public.offers o
  where o.tier1_units is not null
    and o.quorum_reached_at is not null
    and o.cierre_cobrado_at is null
    and o.deadline <= now();
$$;

revoke execute on function public.escalonadas_por_cerrar() from public, anon, authenticated;
grant execute on function public.escalonadas_por_cerrar() to service_role;

-- ---------------------------------------------------------------------------
-- Con escalones no hay apartados directos ni lista de espera.
-- ---------------------------------------------------------------------------
--
-- Solo cerrar_escalonada convierte compromisos en apartados (con UPDATE), así
-- que un INSERT de un apartado en una oferta con escalones (apartar_lugar,
-- promover_lista_espera) se rechaza, igual que una fila nueva de lista de espera.

create or replace function public.sin_apartados_escalonada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'apartado' and exists (
    select 1 from public.offers o where o.id = new.offer_id and o.tier1_units is not null
  ) then
    raise exception 'todo_o_nada_no_disponible' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create or replace function public.sin_espera_escalonada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.offers o where o.id = new.offer_id and o.tier1_units is not null) then
    raise exception 'todo_o_nada_no_disponible' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function public.sin_apartados_escalonada() from public, anon, authenticated;
revoke execute on function public.sin_espera_escalonada() from public, anon, authenticated;

drop trigger if exists reservations_sin_apartados_escalonada on public.reservations;
create trigger reservations_sin_apartados_escalonada
  before insert on public.reservations
  for each row execute function public.sin_apartados_escalonada();

drop trigger if exists waitlist_sin_escalonada on public.waitlist;
create trigger waitlist_sin_escalonada
  before insert on public.waitlist
  for each row execute function public.sin_espera_escalonada();

-- ---------------------------------------------------------------------------
-- Solo cerrar_escalonada escribe el cierre (como quorum_reached_at en 0015).
-- ---------------------------------------------------------------------------

create or replace function public.proteger_cierre()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and (
    (tg_op = 'INSERT' and (new.cierre_cobrado_at is not null or new.precio_cierre_cents is not null))
    or (tg_op = 'UPDATE' and (
      new.cierre_cobrado_at is distinct from old.cierre_cobrado_at
      or new.precio_cierre_cents is distinct from old.precio_cierre_cents
    ))
  ) then
    raise exception 'cierre_protegido' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists offers_proteger_cierre on public.offers;
create trigger offers_proteger_cierre
  before insert or update on public.offers
  for each row execute function public.proteger_cierre();
