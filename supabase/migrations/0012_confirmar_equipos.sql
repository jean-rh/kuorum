-- Kuorum: confirmación de pagos de equipos.
--
-- 1. Al pagar un integrante se marca 'pagado'. La reservación 'grupo' pasa a
--    'confirmado' solo cuando:
--      - "Cada quien paga lo suyo" ('dividido'): pagaron las expected_members
--        plazas y lo pagado cubre total_cents.
--      - "Pago todo yo" ('todo'): el capitán pagó y su pago cubre total_cents.
-- 2. Todo con la reservación bloqueada (FOR UPDATE). Dos integrantes que pagan
--    en el mismo segundo esperan su turno; el segundo cuenta ya con el pago del
--    primero (en READ COMMITTED cada sentencia de plpgsql ve lo ya confirmado),
--    así que el equipo no se queda sin confirmar ni se confirma dos veces.
--    Orden de candados: cobro → reservación → oferta → integrante.
-- 3. Si el equipo vence sin completarse se libera su lugar (status 'vencido') y
--    los integrantes que ya habían pagado, con sus cobros, quedan en
--    'reembolso_pendiente': aparecen en "Pagos por atender" del panel.
--    Lo hace liberar_equipo, que usan vencer_apartados y confirmar_pago.
-- 4. Se mantiene lo de 0007: idempotencia por webhook-id, comparación de monto
--    y pagos tardíos (se confirman solo si todavía hay lugar).
--    En equipos, un pago tardío confirma solo si completa al equipo, hay lugar
--    y nadie del equipo quedó ya en 'reembolso_pendiente' (eso significa que el
--    equipo ya se liberó y el organizador pudo haber devuelto el dinero).
--
-- Requiere 0001–0011. Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- liberar_equipo: la reservación ya debe estar bloqueada por quien la llama.
-- ---------------------------------------------------------------------------

create or replace function public.liberar_equipo(p_reservacion_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.reservations
  set status = 'vencido'
  where id = p_reservacion_id and status = 'apartado';

  -- Primero los cobros (se buscan por los integrantes que todavía están 'pagado').
  update public.charges c
  set status = 'reembolso_pendiente'
  from public.members m
  where m.id = c.member_id
    and m.reservation_id = p_reservacion_id
    and m.payment_status = 'pagado'
    and c.status = 'pagado';

  update public.members
  set payment_status = 'reembolso_pendiente'
  where reservation_id = p_reservacion_id
    and payment_status = 'pagado';
end;
$$;

revoke execute on function public.liberar_equipo(uuid) from public, anon, authenticated;
grant execute on function public.liberar_equipo(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- vencer_apartados: igual que en 0008, pero un equipo vencido además marca a
-- sus integrantes pagados como 'reembolso_pendiente'.
-- ---------------------------------------------------------------------------
--
-- FOR UPDATE: si confirmar_pago tiene bloqueada la reservación, espera y vuelve
-- a revisar el WHERE; si ya quedó 'confirmado', la salta. Orden por id para que
-- dos llamadas a la vez no se bloqueen entre sí.

create or replace function public.vencer_apartados(p_reservacion_id uuid default null)
returns integer
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_fila  record;
  v_total integer := 0;
begin
  for v_fila in
    select r.id, r.kind
    from public.reservations r
    where r.status = 'apartado'
      and r.expires_at <= now()
      and (p_reservacion_id is null or r.id = p_reservacion_id)
    order by r.id
    for update
  loop
    if v_fila.kind = 'grupo' then
      perform public.liberar_equipo(v_fila.id);
    else
      update public.reservations set status = 'vencido' where id = v_fila.id;
    end if;
    v_total := v_total + 1;
  end loop;

  return v_total;
end;
$$;

revoke execute on function public.vencer_apartados(uuid) from public, anon, authenticated;
grant execute on function public.vencer_apartados(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- confirmar_pago
-- ---------------------------------------------------------------------------
--
-- Resultados (los lee src/app/api/webhooks/pey/route.ts):
--   duplicado, cobro_no_encontrado, pago_repetido, monto_distinto, doble_pago,
--   confirmado, confirmado_tardio, pago_parcial,
--   reembolso_pendiente (pago tardío sin lugar),
--   equipo_vencido (pago tardío de un equipo que no se completó a tiempo).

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
  perform 1 from public.members where id = v_cobro.member_id for update;

  -- Ya estaba confirmada (p. ej. pagó el QR y también el push): se devuelve.
  if v_reservacion.status = 'confirmado' then
    update public.charges
    set status = 'reembolso_pendiente', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
        amount_paid_cents = p_amount_cents
    where id = v_cobro.id;
    return 'doble_pago';
  end if;

  v_vigente := v_reservacion.status = 'apartado' and v_reservacion.expires_at > now();

  -- 4. Registrar el pago de este integrante.
  update public.charges
  set status = 'pagado', paid_at = p_paid_at, pey_transaction_id = p_transaction_id,
      amount_paid_cents = p_amount_cents
  where id = v_cobro.id;
  update public.members set payment_status = 'pagado' where id = v_cobro.member_id;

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
    -- El equipo venció sin completarse: se libera y se devuelve lo pagado
    -- (incluido este pago).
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
-- mis_pagos_por_atender: agrega el nombre del equipo (null si es individual)
-- para que el panel explique por qué hay que devolver. Cambia el tipo que
-- regresa, así que se borra y se vuelve a crear.
-- ---------------------------------------------------------------------------

drop function if exists public.mis_pagos_por_atender();

create function public.mis_pagos_por_atender()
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
  select o.name, r.team_name, m.alias, right(m.phone, 4), c.num_ref, c.status::text,
         c.amount_cents, c.amount_paid_cents, c.paid_at
  from public.charges c
  join public.members m on m.id = c.member_id
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where o.owner_id = (select auth.uid())
    and c.status::text in ('revisar', 'reembolso_pendiente')
  order by c.paid_at desc nulls last;
$$;

revoke execute on function public.mis_pagos_por_atender() from public, anon;
grant execute on function public.mis_pagos_por_atender() to authenticated, service_role;
