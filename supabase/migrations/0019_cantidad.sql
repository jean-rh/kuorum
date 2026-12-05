-- Kuorum: cantidad por compra (productos, preventas y eventos individuales).
--
-- 1. offers.max_per_person: máximo de unidades por persona (por celular),
--    opcional. null = sin límite. Solo en ofertas de 1 persona por equipo.
-- 2. apartar_lugar y comprometerse reciben p_cantidad (1 por defecto). Con la
--    oferta bloqueada (FOR UPDATE) apartan todas las unidades juntas en UNA
--    reservación (reservations.units = cantidad) con UN integrante cuyo
--    share_cents = precio × cantidad: un solo cobro y un solo comprobante.
--    available_units, committed_units y confirmar_pago ya suman
--    reservations.units, así que no cambian. En Todo o nada la cantidad
--    cuenta para el mínimo.
-- 3. Un celular no puede tener dos apartados SIN PAGAR en la misma oferta
--    (apartado vigente o compromiso de Todo o nada), pero sí volver a comprar
--    después de pagar, mientras no pase del máximo por persona.
-- 4. mis_apartados y exportar_apartados regresan la cantidad.
--
-- Requiere 0001–0018. Es idempotente: se puede correr más de una vez.

alter table public.offers
  add column if not exists max_per_person integer;

alter table public.offers
  drop constraint if exists offers_max_per_person_check;
alter table public.offers
  add constraint offers_max_per_person_check
    check (
      max_per_person is null
      or (max_per_person between 1 and 10000 and max_per_person <= units and group_size = 1)
    );

-- ---------------------------------------------------------------------------
-- Revisión común: cantidad válida, celular sin apartados por pagar y máximo
-- por persona. Se llama con la oferta ya bloqueada.
-- ---------------------------------------------------------------------------

create or replace function public.revisar_cantidad(
  p_oferta   public.offers,
  p_phone    text,
  p_cantidad integer
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_del_celular integer;
begin
  if p_cantidad is null or p_cantidad < 1 or p_cantidad > p_oferta.units then
    raise exception 'cantidad_invalida' using errcode = 'P0001';
  end if;
  -- pey cobra hasta $1,000,000 por cobro CoDi (en bigint: no se desborda).
  if p_oferta.unit_price_cents::bigint * p_cantidad > 100000000 then
    raise exception 'monto_excedido' using errcode = 'P0001';
  end if;

  -- Apartados sin pagar de este celular en la oferta.
  if exists (
    select 1
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = p_oferta.id
      and m.phone = p_phone
      and (
        r.status = 'comprometido'
        or (r.status = 'apartado' and r.expires_at > now())
      )
  ) then
    raise exception 'celular_con_apartado' using errcode = 'P0001';
  end if;

  if p_oferta.max_per_person is not null then
    select coalesce(sum(r.units), 0)::integer into v_del_celular
    from public.members m
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = p_oferta.id
      and m.phone = p_phone
      and r.status = 'confirmado';
    if v_del_celular + p_cantidad > p_oferta.max_per_person then
      raise exception 'maximo_por_persona' using errcode = 'P0001';
    end if;
  end if;
end;
$$;

revoke execute on function public.revisar_cantidad(public.offers, text, integer) from public, anon, authenticated;
grant execute on function public.revisar_cantidad(public.offers, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- apartar_lugar con cantidad (reemplaza la versión de 0015).
-- ---------------------------------------------------------------------------

drop function if exists public.apartar_lugar(uuid, text, text);

create or replace function public.apartar_lugar(
  p_offer_id uuid,
  p_alias    text,
  p_phone    text,
  p_cantidad integer default 1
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

  perform public.revisar_cantidad(v_oferta, p_phone, p_cantidad);

  select coalesce(sum(r.units), 0)::integer into v_ocupados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and (
      r.status in ('comprometido', 'confirmado')
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_ocupados + p_cantidad > v_oferta.units then
    raise exception 'sin_lugares' using errcode = 'P0001';
  end if;

  insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
  values (
    v_oferta.id,
    'individual',
    btrim(p_alias),
    'apartado',
    p_cantidad,
    now() + make_interval(mins => v_oferta.payment_window_minutes)
  )
  returning id into v_reservacion;

  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents * p_cantidad);

  return v_reservacion;
end;
$$;

revoke execute on function public.apartar_lugar(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.apartar_lugar(uuid, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- comprometerse con cantidad (reemplaza la versión de 0015). La cantidad
-- cuenta para el mínimo.
-- ---------------------------------------------------------------------------

drop function if exists public.comprometerse(uuid, text, text);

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

  -- Antes de que se junte el mínimo nadie ha pagado: un compromiso por celular.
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

  insert into public.members (reservation_id, alias, phone, share_cents)
  values (v_reservacion, btrim(p_alias), p_phone, v_oferta.unit_price_cents * p_cantidad);

  v_alcanzo := v_juntados + p_cantidad >= v_oferta.min_units;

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
  compromisos    := v_juntados + p_cantidad;
  minimo         := v_oferta.min_units;
  alcanzo_minimo := v_alcanzo;
  return next;
end;
$$;

revoke execute on function public.comprometerse(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.comprometerse(uuid, text, text, integer) to service_role;

-- ---------------------------------------------------------------------------
-- mis_apartados: igual que en 0016, más la cantidad.
-- ---------------------------------------------------------------------------

drop function if exists public.mis_apartados(uuid);

create or replace function public.mis_apartados(p_offer_id uuid)
returns table (
  id          uuid,
  equipo      text,
  alias       text,
  celular4    text,
  estado      text,
  monto_cents bigint,
  num_ref     text,
  creado      timestamptz,
  integrantes integer,
  pagaron     integer,
  cantidad    integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         r.team_name,
         coalesce(t.alias, r.holder_alias),
         right(t.phone, 4),
         case
           when exists (
             select 1 from public.charges c join public.members m on m.id = c.member_id
             where m.reservation_id = r.id and c.status::text = 'revisar' and c.resolved_at is null
           ) then 'revision'
           when exists (
             select 1 from public.charges c join public.members m on m.id = c.member_id
             where m.reservation_id = r.id and c.status::text = 'reembolso_pendiente' and c.resolved_at is null
           ) then 'reembolso_pendiente'
           when r.status = 'apartado' and r.expires_at <= now() then 'vencido'
           else r.status::text
         end,
         coalesce(r.total_cents, (select sum(m.share_cents) from public.members m where m.reservation_id = r.id))::bigint,
         (select c.num_ref from public.charges c where c.member_id = t.id order by c.created_at desc limit 1),
         r.created_at,
         case when r.kind = 'grupo' then r.expected_members::integer end,
         case
           when r.kind <> 'grupo' then null
           when r.payment_mode = 'todo' then
             case when t.payment_status::text in ('pagado', 'reembolso_pendiente') then r.expected_members::integer else 0 end
           else (
             select count(*)::integer from public.members m
             where m.reservation_id = r.id and m.payment_status::text in ('pagado', 'reembolso_pendiente')
           )
         end,
         r.units
  from public.reservations r
  join public.offers o on o.id = r.offer_id
  left join lateral (
    select m.id, m.alias, m.phone, m.payment_status
    from public.members m
    where m.reservation_id = r.id
    order by m.is_captain desc, m.created_at, m.id
    limit 1
  ) t on true
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid())
  order by r.created_at desc;
$$;

revoke execute on function public.mis_apartados(uuid) from public, anon;
grant execute on function public.mis_apartados(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- exportar_apartados: igual que en 0016, más la cantidad (1 por integrante
-- en equipos).
-- ---------------------------------------------------------------------------

drop function if exists public.exportar_apartados(uuid);

create or replace function public.exportar_apartados(p_offer_id uuid)
returns table (
  equipo      text,
  alias       text,
  celular     text,
  estado      text,
  monto_cents integer,
  num_ref     text,
  fecha       timestamptz,
  cantidad    integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.team_name,
         case when p.id is null then m.alias else m.alias || ' (cubierto por ' || p.alias || ')' end,
         coalesce(m.phone, p.phone),
         case
           when ch.status::text = 'revisar' and ch.resolved_at is null then 'revision'
           when ch.status::text = 'reembolso_pendiente' and ch.resolved_at is null then 'reembolso_pendiente'
           when r.status = 'confirmado' then 'confirmado'
           when m.payment_status = 'pagado' then 'pagado'
           when r.status = 'apartado' and r.expires_at <= now() then 'vencido'
           else r.status::text
         end,
         m.share_cents,
         ch.num_ref,
         coalesce(ch.paid_at, ch.created_at, m.created_at),
         case when r.kind = 'grupo' then 1 else r.units end
  from public.members m
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  left join lateral (
    select c.status, c.num_ref, c.paid_at, c.created_at, c.resolved_at, c.payer_member_id
    from public.charges c
    where c.member_id = m.id
    order by (c.status::text <> 'cancelado') desc, c.created_at desc
    limit 1
  ) ch on true
  left join public.members p on p.id = coalesce(ch.payer_member_id, m.payer_member_id)
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid())
  order by r.created_at, m.is_captain desc, m.created_at, m.id;
$$;

revoke execute on function public.exportar_apartados(uuid) from public, anon;
grant execute on function public.exportar_apartados(uuid) to authenticated, service_role;
