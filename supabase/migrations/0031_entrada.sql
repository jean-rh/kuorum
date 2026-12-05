-- Kuorum: check-in en la entrada.
--
-- El organizador lee el QR del comprobante (/c/[codigo]) o escribe el folio en
-- /panel/[oferta]/entrada y la entrada queda registrada UNA sola vez.
--
-- 1. charges.checked_in_at / checked_in_by: hora de entrada y quién la registró.
--    Va en el cobro porque el comprobante es del cobro: en "Cada quien paga lo
--    suyo" cada integrante entra con el suyo; en "Pago todo yo" el del capitán
--    hace entrar a todo el equipo; en individuales con cantidad, a todas sus
--    unidades. Un trigger impide quitarla o cambiarla una vez puesta.
-- 2. registrar_entrada(p_offer_id, p_codigo, p_num_ref): con el cobro
--    bloqueado (FOR UPDATE) revisa que sea de esa oferta y del dueño de la
--    sesión, que el comprobante sea válido (mismas reglas que /c/: cobro
--    pagado, integrante pagado y reservación confirmada) y que no haya entrado.
--    Dos lecturas al mismo tiempo: la segunda espera el bloqueo y responde
--    'ya_entro' con la hora de la primera.
--    resultado: entro · ya_entro · otra_oferta · no_pagado · devuelto · no_existe
--    De un cobro de otra oferta solo dice eso: nunca alias ni datos.
-- 3. mis_entradas(p_offer_id): "Entraron 12 de 20" (personas confirmadas).
-- 4. exportar_apartados: igual que en 0019, más la hora de entrada.
--
-- Requiere 0001–0030. Es idempotente: se puede correr más de una vez.

alter table public.charges
  add column if not exists checked_in_at timestamptz,
  add column if not exists checked_in_by uuid references auth.users (id) on delete set null;

-- Una entrada registrada no se borra ni se mueve (solo registrar_entrada la pone).
create or replace function public.proteger_entrada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.checked_in_at is not null
     and (new.checked_in_at is distinct from old.checked_in_at
          or new.checked_in_by is distinct from old.checked_in_by) then
    raise exception 'entrada_registrada' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists charges_proteger_entrada on public.charges;
create trigger charges_proteger_entrada
  before update of checked_in_at, checked_in_by on public.charges
  for each row execute function public.proteger_entrada();

-- Personas que cubre un comprobante: el equipo completo si el capitán pagó todo,
-- una persona por integrante en "Cada quien paga lo suyo" y las unidades de la
-- reservación en individuales (cantidad).
create or replace function public.personas_del_cobro(p_kind text, p_payment_mode text, p_expected integer, p_units integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind = 'grupo' and p_payment_mode = 'todo' then coalesce(p_expected, 1)
    when p_kind = 'grupo' then 1
    else coalesce(p_units, 1)
  end;
$$;

-- ---------------------------------------------------------------------------
-- registrar_entrada
-- ---------------------------------------------------------------------------

drop function if exists public.registrar_entrada(uuid, text, text);

create function public.registrar_entrada(
  p_offer_id uuid,
  p_codigo   text default null,
  p_num_ref  text default null
)
returns table (
  resultado text,
  alias     text,
  equipo    text,
  personas  integer,
  num_ref   text,
  entro_en  timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_cobro   public.charges;
  v_miembro public.members;
  v_res     public.reservations;
  v_oferta  public.offers;
  v_hora    timestamptz;
begin
  if v_uid is null then
    raise exception 'sin_sesion' using errcode = 'P0001';
  end if;

  -- La oferta tiene que ser del usuario de la sesión.
  select * into v_oferta from public.offers o
  where o.id = p_offer_id and o.owner_id = v_uid;
  if not found then
    raise exception 'oferta_no_encontrada' using errcode = 'P0001';
  end if;

  if p_codigo is not null and p_codigo ~ '^[0-9a-f]{64}$' then
    select * into v_cobro from public.charges c
    where c.comprobante_code = p_codigo
    for update;
  elsif p_codigo is null and p_num_ref is not null and p_num_ref ~ '^[0-9]{1,7}$' then
    select * into v_cobro from public.charges c
    where c.num_ref = p_num_ref
    for update;
  end if;

  if v_cobro.id is null then
    return query select 'no_existe'::text, null::text, null::text, null::integer, null::text, null::timestamptz;
    return;
  end if;

  select * into v_miembro from public.members m where m.id = v_cobro.member_id;
  select * into v_res from public.reservations r where r.id = v_miembro.reservation_id;

  if v_res.offer_id is distinct from p_offer_id then
    return query select 'otra_oferta'::text, null::text, null::text, null::integer, null::text, null::timestamptz;
    return;
  end if;

  if v_cobro.status::text = 'reembolso_pendiente'
     or v_miembro.payment_status::text = 'reembolso_pendiente' then
    return query select 'devuelto'::text, v_miembro.alias, v_res.team_name, null::integer, v_cobro.num_ref,
                        null::timestamptz;
    return;
  end if;

  if v_cobro.status::text <> 'pagado'
     or v_miembro.payment_status::text <> 'pagado'
     or v_res.status::text <> 'confirmado' then
    return query select 'no_pagado'::text, v_miembro.alias, v_res.team_name, null::integer, v_cobro.num_ref,
                        null::timestamptz;
    return;
  end if;

  if v_cobro.checked_in_at is not null then
    v_hora := v_cobro.checked_in_at;
    return query select 'ya_entro'::text, v_miembro.alias,
                        case when v_res.kind::text = 'grupo' then v_res.team_name end,
                        public.personas_del_cobro(v_res.kind::text, v_res.payment_mode::text,
                                                  v_res.expected_members::integer, v_res.units::integer),
                        v_cobro.num_ref, v_hora;
    return;
  end if;

  update public.charges c
  set checked_in_at = now(), checked_in_by = v_uid
  where c.id = v_cobro.id
  returning c.checked_in_at into v_hora;

  return query select 'entro'::text, v_miembro.alias,
                      case when v_res.kind::text = 'grupo' then v_res.team_name end,
                      public.personas_del_cobro(v_res.kind::text, v_res.payment_mode::text,
                                                v_res.expected_members::integer, v_res.units::integer),
                      v_cobro.num_ref, v_hora;
end;
$$;

revoke execute on function public.registrar_entrada(uuid, text, text) from public, anon;
grant execute on function public.registrar_entrada(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- mis_entradas: personas que ya entraron de las confirmadas. Cuenta personas,
-- no comprobantes: un equipo "Pago todo yo" de 5 suma 5 con un solo QR.
-- ---------------------------------------------------------------------------

create or replace function public.mis_entradas(p_offer_id uuid)
returns table (
  entraron integer,
  total    integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((
      select sum(public.personas_del_cobro(r.kind::text, r.payment_mode::text,
                                           r.expected_members::integer, r.units::integer))
      from public.charges c
      join public.members m on m.id = c.member_id
      join public.reservations r on r.id = m.reservation_id
      where r.offer_id = o.id
        and r.status = 'confirmado'
        and c.status = 'pagado'
        and c.checked_in_at is not null
    ), 0)::integer,
    coalesce((
      select sum(case when r.kind::text = 'grupo' then coalesce(r.expected_members, 1) else r.units end)
      from public.reservations r
      where r.offer_id = o.id and r.status = 'confirmado'
    ), 0)::integer
  from public.offers o
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid());
$$;

revoke execute on function public.mis_entradas(uuid) from public, anon;
grant execute on function public.mis_entradas(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- exportar_apartados: igual que en 0019, más la hora de entrada.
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
  cantidad    integer,
  entrada     timestamptz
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
         case when r.kind = 'grupo' then 1 else r.units end,
         ch.checked_in_at
  from public.members m
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  left join lateral (
    select c.status, c.num_ref, c.paid_at, c.created_at, c.resolved_at, c.payer_member_id, c.checked_in_at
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
