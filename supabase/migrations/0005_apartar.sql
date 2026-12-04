-- Kuorum: apartar un lugar individual sin sobreventa.
--
-- Todo pasa en una sola transacción (la de la llamada a la función):
-- 1. Bloquea la fila de la oferta (FOR UPDATE). Dos personas apartando a la
--    vez en la misma oferta esperan su turno, así que el conteo no se cruza.
-- 2. Cuenta lugares ocupados: confirmados + apartados que no han vencido.
-- 3. Si hay lugar, crea la reservación (apartado, vence en
--    payment_window_minutes) y su integrante.
--
-- Errores: se lanzan con un código corto en el mensaje (p. ej.
-- 'sin_lugares') para que el servidor los traduzca. Solo service_role la ejecuta.
-- Es idempotente: se puede correr más de una vez.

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
  -- Por ahora solo inscripción individual de cobro inmediato.
  if v_oferta.group_size <> 1 then
    raise exception 'solo_individual' using errcode = 'P0001';
  end if;
  if v_oferta.min_units is not null then
    raise exception 'todo_o_nada_no_disponible' using errcode = 'P0001';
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

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas:
-- hay que quitárselo explícitamente, no basta con PUBLIC.
revoke execute on function public.apartar_lugar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.apartar_lugar(uuid, text, text) to service_role;
