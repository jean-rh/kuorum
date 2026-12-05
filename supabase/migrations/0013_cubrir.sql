-- Kuorum: "Yo te cubro".
--
-- En un equipo con "Cada quien paga lo suyo", un integrante que ya pagó puede
-- cubrir una plaza pendiente: la de alguien que se unió y no ha pagado, o una
-- que nadie ha ocupado todavía.
--
-- 1. cubrir_plaza aparta la plaza para quien cubre, con la reservación
--    bloqueada (FOR UPDATE): si dos personas tocan "Yo te cubro" en la misma
--    plaza a la vez, la segunda espera y recibe 'plaza_cubierta'.
--      - Plaza de alguien unido: members.payer_member_id = quien cubre.
--      - Plaza libre: se crea un integrante sin celular ("Lugar cubierto") con
--        payer_member_id = quien cubre. Ocupa la plaza: nadie más se une a ella.
-- 2. El cobro (src/lib/cobros.ts) es por la parte de esa plaza, a nombre de
--    la plaza (charges.member_id) y con charges.payer_member_id = quien cubre.
--    El push va al celular de quien cubre, nunca al de la persona cubierta.
-- 3. confirmar_pago, al pagar cualquier cobro de una plaza, cancela los demás
--    cobros pendientes de esa plaza (el de la persona cubierta o el de quien
--    cubre): nadie paga dos veces. Si de todos modos llega un segundo pago
--    para una plaza ya pagada, queda en 'reembolso_pendiente' ('doble_pago').
-- 4. mis_pagos_por_atender muestra a quien pagó de verdad (quien cubre).
--
-- Requiere 0001–0012. Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- Columnas
-- ---------------------------------------------------------------------------

-- Una plaza cubierta sin unirse no tiene celular: paga quien la cubre.
alter table public.members alter column phone drop not null;

alter table public.members drop constraint if exists members_celular_o_pagador_check;
alter table public.members
  add constraint members_celular_o_pagador_check
    check (phone is not null or payer_member_id is not null);

-- Quién paga este cobro: null = el propio integrante de la plaza.
alter table public.charges
  add column if not exists payer_member_id uuid references public.members (id) on delete restrict;

create index if not exists charges_payer_member_id_idx
  on public.charges (payer_member_id) where payer_member_id is not null;

-- ---------------------------------------------------------------------------
-- cubrir_plaza
-- ---------------------------------------------------------------------------
--
-- p_plaza: posición de la plaza en la barra del quórum (1 = capitán; luego los
-- integrantes por orden de llegada; después las libres). Es el mismo orden que
-- resumirEquipo (src/lib/apartados/equipo.ts): capitán, created_at, id.
-- p_libre: true si en la pantalla la plaza se veía libre. Si mientras tanto
-- alguien se unió a ella, se rechaza ('plaza_ocupada') en vez de cubrir a
-- otra persona sin querer.
--
-- Si la plaza ya la cubre p_pagador y sigue pendiente, la regresa igual: así
-- quien cubre puede volver a generar su cobro o cambiar de método.
--
-- Errores (código corto en el mensaje, para que el servidor lo traduzca):
--   equipo_no_encontrado, pago_todo_yo, equipo_confirmado, equipo_vencido,
--   no_puedes_cubrir (quien cubre no es del equipo o no ha pagado),
--   plaza_invalida, plaza_ocupada, plaza_cubierta, plaza_pagada.

create or replace function public.cubrir_plaza(
  p_reservacion_id uuid,
  p_pagador_id     uuid,
  p_plaza          integer,
  p_libre          boolean
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_reservacion public.reservations%rowtype;
  v_pagador     public.members%rowtype;
  v_plaza       public.members%rowtype;
  v_integrantes integer;
  v_id          uuid;
begin
  select * into v_reservacion
  from public.reservations
  where id = p_reservacion_id and kind = 'grupo'
  for update;

  if not found then
    raise exception 'equipo_no_encontrado' using errcode = 'P0001';
  end if;
  if v_reservacion.payment_mode = 'todo' then
    raise exception 'pago_todo_yo' using errcode = 'P0001';
  end if;
  if v_reservacion.status = 'confirmado' then
    raise exception 'equipo_confirmado' using errcode = 'P0001';
  end if;
  if v_reservacion.status <> 'apartado' or v_reservacion.expires_at <= now() then
    raise exception 'equipo_vencido' using errcode = 'P0001';
  end if;

  select * into v_pagador
  from public.members
  where id = p_pagador_id and reservation_id = v_reservacion.id;

  if not found or v_pagador.phone is null or v_pagador.payment_status <> 'pagado' then
    raise exception 'no_puedes_cubrir' using errcode = 'P0001';
  end if;
  if p_plaza is null or p_plaza < 1 or p_plaza > v_reservacion.expected_members then
    raise exception 'plaza_invalida' using errcode = 'P0001';
  end if;

  select count(*)::integer into v_integrantes
  from public.members
  where reservation_id = v_reservacion.id;

  -- Plaza libre: se ocupa con un integrante sin celular que paga quien cubre.
  if p_plaza > v_integrantes then
    if not p_libre then
      raise exception 'plaza_invalida' using errcode = 'P0001';
    end if;
    insert into public.members (reservation_id, alias, phone, share_cents, payer_member_id)
    values (
      v_reservacion.id,
      'Lugar cubierto',
      null,
      (v_reservacion.total_cents / v_reservacion.expected_members)::integer,
      v_pagador.id
    )
    returning id into v_id;
    return v_id;
  end if;

  select * into v_plaza
  from public.members
  where reservation_id = v_reservacion.id
  order by is_captain desc, created_at, id
  offset p_plaza - 1
  limit 1
  for update;

  if v_plaza.payment_status <> 'pendiente' then
    raise exception 'plaza_pagada' using errcode = 'P0001';
  end if;
  if v_plaza.payer_member_id = v_pagador.id then
    return v_plaza.id;
  end if;
  if v_plaza.payer_member_id is not null then
    raise exception 'plaza_cubierta' using errcode = 'P0001';
  end if;
  if p_libre then
    raise exception 'plaza_ocupada' using errcode = 'P0001';
  end if;

  update public.members set payer_member_id = v_pagador.id where id = v_plaza.id;
  return v_plaza.id;
end;
$$;

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas.
revoke execute on function public.cubrir_plaza(uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.cubrir_plaza(uuid, uuid, integer, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- confirmar_pago: igual que en 0012, más:
--   - Si la plaza ya estaba pagada (por ella misma o por quien la cubre), el
--     pago nuevo queda en 'reembolso_pendiente' ('doble_pago').
--   - Al pagar, los demás cobros pendientes de la plaza se cancelan.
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
  v_reservacion public.reservations%rowtype;
  v_oferta      public.offers%rowtype;
  v_estado      text;
  v_vigente     boolean;
  v_pagados     integer;
  v_pendientes  integer;
  v_suma        bigint;
  v_completo    boolean;
  v_ocupados    integer;
begin
  -- 1. Idempotencia. Si algo falla después, también se deshace este insert y
  --    el reintento de pey se procesa normal.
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

  -- Un QR se puede pagar más de una vez mientras no vence (regla de pey).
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

  -- Candado de la reservación antes de leer a sus integrantes.
  select r.* into v_reservacion
  from public.reservations r
  join public.members m on m.reservation_id = r.id
  where m.id = v_cobro.member_id
  for update of r;
  -- Mismo candado que apartar_lugar / apartar_equipo: el conteo no se cruza.
  select * into v_oferta from public.offers where id = v_reservacion.offer_id for update;
  select payment_status::text into v_estado from public.members where id = v_cobro.member_id for update;

  -- Ya estaba confirmada (p. ej. pagó el QR y también el push), o esta plaza
  -- ya se había pagado (p. ej. la persona pagó y también quien la cubría): se
  -- devuelve.
  if v_reservacion.status = 'confirmado' or v_estado <> 'pendiente' then
    update public.charges
    set status = 'reembolso_pendiente', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
        amount_paid_cents = p_amount_cents
    where id = v_cobro.id;
    return 'doble_pago';
  end if;

  v_vigente := v_reservacion.status = 'apartado' and v_reservacion.expires_at > now();

  -- 4. Registrar el pago de esta plaza y cancelar sus otros cobros pendientes
  --    (el suyo o el de quien la cubría): ya no hay nada que pagar por ella.
  update public.charges
  set status = 'pagado', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
      amount_paid_cents = p_amount_cents
  where id = v_cobro.id;
  update public.members set payment_status = 'pagado' where id = v_cobro.member_id;
  update public.charges
  set status = 'cancelado'
  where member_id = v_cobro.member_id and status = 'pendiente' and id <> v_cobro.id;

  -- ¿Ya está completo?
  select count(*) filter (where m.payment_status = 'pagado')::integer,
         count(*) filter (where m.payment_status <> 'pagado')::integer,
         coalesce(sum(m.share_cents) filter (where m.payment_status = 'pagado'), 0)::bigint
  into v_pagados, v_pendientes, v_suma
  from public.members m
  where m.reservation_id = v_reservacion.id;

  if v_reservacion.kind = 'grupo' then
    v_completo := v_suma >= v_reservacion.total_cents
      and v_pagados >= case when v_reservacion.payment_mode = 'todo' then 1
                            else v_reservacion.expected_members end;
  else
    v_completo := v_pendientes = 0;
  end if;

  -- A tiempo.
  if v_vigente then
    if v_completo then
      update public.reservations set status = 'confirmado' where id = v_reservacion.id;
      return 'confirmado';
    end if;
    return 'pago_parcial';
  end if;

  -- 5. Pago tardío.
  if v_reservacion.kind = 'grupo' and (
    not v_completo
    or exists (
      select 1 from public.members m
      where m.reservation_id = v_reservacion.id and m.payment_status = 'reembolso_pendiente'
    )
  ) then
    perform public.liberar_equipo(v_reservacion.id);
    return 'equipo_vencido';
  end if;

  select coalesce(sum(r.units), 0)::integer into v_ocupados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and r.id <> v_reservacion.id
    and (
      r.status = 'confirmado'
      or (r.status = 'apartado' and r.expires_at > now())
    );

  if v_ocupados + v_reservacion.units > v_oferta.units then
    if v_reservacion.kind = 'grupo' then
      perform public.liberar_equipo(v_reservacion.id);
    else
      update public.charges set status = 'reembolso_pendiente' where id = v_cobro.id;
      update public.members set payment_status = 'reembolso_pendiente' where id = v_cobro.member_id;
      update public.reservations set status = 'vencido' where id = v_reservacion.id and status = 'apartado';
    end if;
    return 'reembolso_pendiente';
  end if;

  update public.reservations set status = 'confirmado' where id = v_reservacion.id;
  return 'confirmado_tardio';
end;
$$;

revoke execute on function public.confirmar_pago(text, text, integer, text, timestamptz) from public, anon, authenticated;
grant execute on function public.confirmar_pago(text, text, integer, text, timestamptz) to service_role;

-- ---------------------------------------------------------------------------
-- mis_pagos_por_atender: si el cobro lo pagó quien cubría la plaza, se muestra
-- a esa persona (es a quien hay que devolverle). Mismo tipo que en 0012.
-- ---------------------------------------------------------------------------

create or replace function public.mis_pagos_por_atender()
returns table (
  oferta        text,
  equipo        text,
  alias         text,
  celular4      text,
  num_ref       text,
  estado        text,
  esperado      integer,
  recibido      integer,
  pagado_en     timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.name,
         r.team_name,
         case
           when p.id is null then m.alias
           when m.phone is null then p.alias || ' (cubrió un lugar)'
           else p.alias || ' (cubrió a ' || m.alias || ')'
         end,
         right(coalesce(p.phone, m.phone), 4),
         c.num_ref, c.status::text, c.amount_cents, c.amount_paid_cents, c.paid_at
  from public.charges c
  join public.members m on m.id = c.member_id
  left join public.members p on p.id = c.payer_member_id
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where o.owner_id = (select auth.uid())
    and c.status::text in ('revisar', 'reembolso_pendiente')
  order by c.paid_at desc nulls last;
$$;

revoke execute on function public.mis_pagos_por_atender() from public, anon;
grant execute on function public.mis_pagos_por_atender() to authenticated, service_role;
