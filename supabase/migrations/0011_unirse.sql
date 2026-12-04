-- Kuorum: unirse a un equipo con el link de invitación (/e/[token]).
--
-- unirse_equipo hace todo en una sola transacción, con la reservación del
-- equipo bloqueada (FOR UPDATE): dos personas que se unen a la vez esperan su
-- turno, así que el equipo nunca pasa de sus integrantes esperados.
--
-- Rechaza (código corto en el mensaje, para que el servidor lo traduzca):
--   equipo_no_encontrado : el token no existe.
--   pago_todo_yo         : el capitán paga todo; nadie más se une para pagar.
--   equipo_confirmado    : el equipo ya pagó completo.
--   equipo_vencido       : el apartado del equipo ya venció o se canceló.
--   equipo_completo      : ya están todos los integrantes.
--   celular_en_equipo    : ese celular ya está en el equipo.
--
-- Si todo está bien, agrega al integrante con su parte (total ÷ integrantes,
-- calculada aquí) y regresa la reservación y el integrante nuevo.
-- Solo service_role la ejecuta. Requiere 0010_equipos.sql.
-- Es idempotente: se puede correr más de una vez.

create or replace function public.unirse_equipo(
  p_token text,
  p_alias text,
  p_phone text
)
returns table (reservacion_id uuid, integrante_id uuid)
language plpgsql
set search_path = ''
as $$
declare
  v_reservacion public.reservations%rowtype;
  v_integrantes integer;
  v_integrante  uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'equipo_no_encontrado' using errcode = 'P0001';
  end if;
  if p_alias is null or char_length(btrim(p_alias)) not between 1 and 40 then
    raise exception 'alias_invalido' using errcode = 'P0001';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'celular_invalido' using errcode = 'P0001';
  end if;

  select * into v_reservacion
  from public.reservations
  where invite_token = p_token
    and kind = 'grupo'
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
  -- Con now() de la base, igual que los conteos de lugares.
  if v_reservacion.status <> 'apartado' or v_reservacion.expires_at <= now() then
    raise exception 'equipo_vencido' using errcode = 'P0001';
  end if;

  select count(*)::integer into v_integrantes
  from public.members
  where reservation_id = v_reservacion.id;

  if v_integrantes >= v_reservacion.expected_members then
    raise exception 'equipo_completo' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.members
    where reservation_id = v_reservacion.id and phone = p_phone
  ) then
    raise exception 'celular_en_equipo' using errcode = 'P0001';
  end if;

  -- total_cents = precio × integrantes (0010_equipos.sql): la división es exacta
  -- y no cambia aunque el organizador edite el precio después.
  insert into public.members (reservation_id, alias, phone, share_cents)
  values (
    v_reservacion.id,
    btrim(p_alias),
    p_phone,
    (v_reservacion.total_cents / v_reservacion.expected_members)::integer
  )
  returning id into v_integrante;

  return query select v_reservacion.id, v_integrante;
end;
$$;

-- Supabase da EXECUTE a anon y authenticated por defecto en funciones nuevas.
revoke execute on function public.unirse_equipo(text, text, text) from public, anon, authenticated;
grant execute on function public.unirse_equipo(text, text, text) to service_role;
