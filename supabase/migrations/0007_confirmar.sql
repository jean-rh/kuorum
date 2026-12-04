-- Kuorum: confirmar pagos que llegan por el webhook firmado de pey.
--
-- confirmar_pago hace todo en una sola transacción:
--   1. Idempotencia: inserta el webhook-id en webhook_events. Si ya existía,
--      no hace nada más. Si algo falla después, se deshace también este
--      insert y el reintento de pey se procesa normal.
--   2. Busca el cobro por numRef.
--   3. Si el monto no coincide: cobro en 'revisar', no se confirma nada.
--   4. Si coincide: cobro e integrante 'pagado' y reservación 'confirmado'.
--   5. Pago tardío (el apartado ya venció): se confirma si todavía hay lugar;
--      si no, cobro e integrante quedan en 'reembolso_pendiente'.
-- Solo service_role la ejecuta (la usa el webhook).
--
-- Es idempotente: se puede correr más de una vez.

-- Nuevos estados de pago. (ADD VALUE no se puede deshacer; IF NOT EXISTS
-- permite volver a correr el archivo.)
alter type public.payment_status add value if not exists 'revisar';
alter type public.payment_status add value if not exists 'reembolso_pendiente';

-- Datos del pago recibido (para conciliar y, si hace falta, devolver).
alter table public.charges
  add column if not exists paid_at            timestamptz,
  add column if not exists pey_transaction_id text,
  add column if not exists amount_paid_cents  integer;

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

  -- Un QR se puede pagar más de una vez mientras no vence (regla de pey).
  -- Un segundo pago sobre un cobro ya resuelto se reporta y no cambia nada.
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
  -- Mismo candado que apartar_lugar: el conteo de lugares no se cruza.
  select * into v_oferta from public.offers where id = v_reservacion.offer_id for update;

  -- La reservación ya estaba confirmada (p. ej. pagó el QR y también el push
  -- después de cambiar de método): este segundo pago se devuelve.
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

  -- La reservación se confirma cuando pagaron todos sus integrantes
  -- (en individual es uno; deja listo el caso de equipos).
  if not exists (
    select 1 from public.members m
    where m.reservation_id = v_reservacion.id and m.payment_status <> 'pagado'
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

-- Para el panel del organizador: pagos que requieren acción en SUS ofertas.
-- Solo alias y últimos 4 dígitos del celular, nunca el número completo.
create or replace function public.mis_pagos_por_atender()
returns table (
  oferta        text,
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
  select o.name, m.alias, right(m.phone, 4), c.num_ref, c.status::text,
         c.amount_cents, c.amount_paid_cents, c.paid_at
  from public.charges c
  join public.members m on m.id = c.member_id
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where o.owner_id = (select auth.uid())
    -- Como texto: los valores nuevos del enum no se pueden usar en la misma
    -- transacción que los agrega, y esta función se valida al crearse.
    and c.status::text in ('revisar', 'reembolso_pendiente')
  order by c.paid_at desc nulls last;
$$;

revoke execute on function public.mis_pagos_por_atender() from public, anon;
grant execute on function public.mis_pagos_por_atender() to authenticated, service_role;
