-- Kuorum: lista de espera en ofertas individuales.
--
-- 1. waitlist: una fila por persona formada en una oferta agotada (alias,
--    celular y un token aleatorio para su pantalla /o/[slug]/espera/[token]).
--    Solo service_role la lee: ni el público ni el organizador la tocan directo.
-- 2. promover_lista_espera(oferta): con la oferta bloqueada, mientras haya
--    unidades libres le da a la primera persona de la fila un apartado de 10
--    minutos SIN cobro (reservación 'apartado' normal, sin cobro_por_generar).
--    El cobro CoDi solo se crea cuando la persona, en su pantalla, toca "Pagar"
--    (las reglas del hackatón prohíben cobros no solicitados). Si no paga, el
--    apartado vence como cualquier otro y el lugar pasa a la siguiente.
-- 3. apartar_lugar (reemplaza la versión de 0019): antes de contar, promueve la
--    fila, así un lugar que se libera es primero de quien estaba esperando.
-- 4. unirse_lista_espera, estado_lista_espera y mis_lista_espera (panel).
-- 5. pg_cron: cada minuto promueve las filas (por si nadie tiene la página
--    abierta) y cada hora borra las filas de ofertas que cerraron hace más de un día.
--
-- Requiere 0001–0031. Es idempotente: se puede correr más de una vez.

-- ---------------------------------------------------------------------------
-- 1. Tabla
-- ---------------------------------------------------------------------------

create table if not exists public.waitlist (
  id             uuid primary key default gen_random_uuid(),
  offer_id       uuid not null references public.offers (id) on delete cascade,
  -- Orden de llegada (no se usa created_at: dos en el mismo instante empatan).
  turno          bigint generated always as identity,
  alias          text not null check (char_length(alias) between 1 and 40),
  phone          text not null check (phone ~ '^[0-9]{10}$'),
  -- 64 hex aleatorios: la llave de su pantalla. Nunca es el id.
  token          text not null unique
                   default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
                   check (token ~ '^[0-9a-f]{64}$'),
  -- esperando: en la fila. con_lugar: ya recibió su apartado (reservation_id).
  -- fuera: ya no puede recibir lugar (llegó a su máximo por persona).
  estado         text not null default 'esperando' check (estado in ('esperando', 'con_lugar', 'fuera')),
  reservation_id uuid references public.reservations (id) on delete set null,
  lugar_en       timestamptz,
  created_at     timestamptz not null default now(),
  check (estado <> 'con_lugar' or lugar_en is not null)
);

create index if not exists waitlist_fila_idx on public.waitlist (offer_id, turno) where estado = 'esperando';

-- Un celular se forma una sola vez por oferta mientras espera.
create unique index if not exists waitlist_un_celular_idx on public.waitlist (offer_id, phone) where estado = 'esperando';

alter table public.waitlist enable row level security;
revoke all on public.waitlist from anon, authenticated;
grant select, insert, update, delete on public.waitlist to service_role;

-- Minutos que tiene quien recibe un lugar de la fila para tocar "Pagar" y pagar.
create or replace function public.minutos_lista_espera()
returns integer
language sql
immutable
set search_path = ''
as $$ select 10 $$;

-- ---------------------------------------------------------------------------
-- 2. promover_lista_espera
-- ---------------------------------------------------------------------------

create or replace function public.promover_lista_espera(p_offer_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_oferta      public.offers%rowtype;
  v_entrada     public.waitlist%rowtype;
  v_ocupados    integer;
  v_reservacion uuid;
  v_dados       integer := 0;
  v_saltados    uuid[] := '{}';
begin
  -- Revisión barata sin bloquear: la llaman cada consulta de la pantalla de
  -- espera y cada apartar_lugar.
  if not exists (select 1 from public.waitlist w where w.offer_id = p_offer_id and w.estado = 'esperando') then
    return 0;
  end if;

  select * into v_oferta from public.offers where id = p_offer_id for update;

  if not found
     or not v_oferta.published
     or v_oferta.deadline <= now()
     or v_oferta.group_size <> 1
     or (v_oferta.min_units is not null and v_oferta.quorum_reached_at is null) then
    return 0;
  end if;

  loop
    select coalesce(sum(r.units), 0)::integer into v_ocupados
    from public.reservations r
    where r.offer_id = v_oferta.id
      and (
        r.status in ('comprometido', 'confirmado')
        or (r.status = 'apartado' and r.expires_at > now())
      );
    exit when v_ocupados >= v_oferta.units;

    select * into v_entrada
    from public.waitlist w
    where w.offer_id = v_oferta.id
      and w.estado = 'esperando'
      and not (w.id = any (v_saltados))
    order by w.turno
    limit 1
    for update;
    exit when not found;

    begin
      perform public.revisar_cantidad(v_oferta, v_entrada.phone, 1);

      insert into public.reservations (offer_id, kind, holder_alias, status, units, expires_at)
      values (
        v_oferta.id,
        'individual',
        v_entrada.alias,
        'apartado',
        1,
        now() + make_interval(mins => public.minutos_lista_espera())
      )
      returning id into v_reservacion;

      insert into public.members (reservation_id, alias, phone, share_cents)
      values (v_reservacion, v_entrada.alias, v_entrada.phone, v_oferta.unit_price_cents);

      update public.waitlist
         set estado = 'con_lugar', reservation_id = v_reservacion, lugar_en = now()
       where id = v_entrada.id;

      v_dados := v_dados + 1;
    exception
      when sqlstate 'P0001' then
        if sqlerrm = 'maximo_por_persona' then
          -- Ya compró su máximo con ese celular: no puede recibir más.
          update public.waitlist set estado = 'fuera' where id = v_entrada.id;
        else
          -- Tiene otro apartado sin pagar en la oferta: se queda en la fila y
          -- este lugar pasa a la siguiente persona.
          v_saltados := v_saltados || v_entrada.id;
        end if;
    end;
  end loop;

  return v_dados;
end;
$$;

revoke execute on function public.promover_lista_espera(uuid) from public, anon, authenticated;
grant execute on function public.promover_lista_espera(uuid) to service_role;

-- Todas las ofertas con alguien esperando (para pg_cron).
create or replace function public.promover_listas_espera()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_oferta uuid;
  v_total  integer := 0;
begin
  for v_oferta in
    select distinct w.offer_id from public.waitlist w where w.estado = 'esperando'
  loop
    v_total := v_total + public.promover_lista_espera(v_oferta);
  end loop;
  return v_total;
end;
$$;

revoke execute on function public.promover_listas_espera() from public, anon, authenticated;
grant execute on function public.promover_listas_espera() to service_role;

-- ---------------------------------------------------------------------------
-- 3. apartar_lugar: igual que en 0019, pero primero atiende a la fila.
-- ---------------------------------------------------------------------------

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

  -- Los lugares que se liberaron son primero de quien está en la fila.
  perform public.promover_lista_espera(v_oferta.id);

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
-- 4a. unirse_lista_espera: regresa el token de la pantalla de espera.
-- ---------------------------------------------------------------------------

create or replace function public.unirse_lista_espera(
  p_offer_id uuid,
  p_alias    text,
  p_phone    text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_oferta   public.offers%rowtype;
  v_ocupados integer;
  v_token    text;
  v_alias    text;
begin
  if p_alias is null or char_length(btrim(p_alias)) not between 1 and 40 then
    raise exception 'alias_invalido' using errcode = 'P0001';
  end if;
  if p_phone is null or p_phone !~ '^[0-9]{10}$' then
    raise exception 'celular_invalido' using errcode = 'P0001';
  end if;

  select * into v_oferta from public.offers where id = p_offer_id for update;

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

  -- Ya está en la fila (o ya recibió su lugar y todavía puede pagarlo): con
  -- el mismo alias, regresa a su pantalla; con otro, no se abre la de otra persona.
  select w.token, w.alias into v_token, v_alias
  from public.waitlist w
  left join public.reservations r on r.id = w.reservation_id
  where w.offer_id = v_oferta.id
    and w.phone = p_phone
    and (
      w.estado = 'esperando'
      or (w.estado = 'con_lugar' and r.status = 'apartado' and r.expires_at > now())
    )
  order by w.turno desc
  limit 1;

  if v_token is not null then
    if lower(btrim(v_alias)) = lower(btrim(p_alias)) then
      return v_token;
    end if;
    raise exception 'celular_en_fila' using errcode = 'P0001';
  end if;

  perform public.revisar_cantidad(v_oferta, p_phone, 1);
  perform public.promover_lista_espera(v_oferta.id);

  select coalesce(sum(r.units), 0)::integer into v_ocupados
  from public.reservations r
  where r.offer_id = v_oferta.id
    and (
      r.status in ('comprometido', 'confirmado')
      or (r.status = 'apartado' and r.expires_at > now())
    );
  if v_ocupados < v_oferta.units then
    raise exception 'hay_lugar' using errcode = 'P0001';
  end if;

  insert into public.waitlist (offer_id, alias, phone)
  values (v_oferta.id, btrim(p_alias), p_phone)
  returning token into v_token;

  return v_token;
end;
$$;

revoke execute on function public.unirse_lista_espera(uuid, text, text) from public, anon, authenticated;
grant execute on function public.unirse_lista_espera(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4b. estado_lista_espera: lo que ve la persona en su pantalla. Antes de
-- responder promueve la fila, así quien tiene la página abierta ve su lugar
-- en cuanto se libera. Nada de celulares ni datos de otras personas.
--
--   estado      esperando | con_lugar | cobro | vencido | cerrada | fuera
--   lugar       su número en la fila (solo esperando)
--   en_fila     cuántas personas esperan en total
--   vence       hasta cuándo puede pagar (con_lugar)
--   reservacion solo con estado 'cobro': ya tocó "Pagar" y tiene cobro, su
--               pantalla del apartado se encarga de lo demás
-- ---------------------------------------------------------------------------

create or replace function public.estado_lista_espera(p_token text)
returns table (
  estado      text,
  oferta      uuid,
  slug        text,
  nombre      text,
  alias       text,
  lugar       integer,
  en_fila     integer,
  vence       timestamptz,
  reservacion uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_w        public.waitlist%rowtype;
  v_o        public.offers%rowtype;
  v_r        public.reservations%rowtype;
  v_estado   text;
  v_lugar    integer;
  v_en_fila  integer;
  v_cobro    boolean := false;
  v_oferta   uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;

  select w.offer_id into v_oferta from public.waitlist w where w.token = p_token;
  if v_oferta is null then
    return;
  end if;

  perform public.promover_lista_espera(v_oferta);

  select * into v_w from public.waitlist w where w.token = p_token;
  select * into v_o from public.offers o where o.id = v_w.offer_id;

  select count(*)::integer into v_en_fila
  from public.waitlist w
  where w.offer_id = v_w.offer_id and w.estado = 'esperando';

  if v_w.estado = 'esperando' then
    if not v_o.published or v_o.deadline <= now() then
      v_estado := 'cerrada';
    else
      v_estado := 'esperando';
      select count(*)::integer into v_lugar
      from public.waitlist w
      where w.offer_id = v_w.offer_id and w.estado = 'esperando' and w.turno <= v_w.turno;
    end if;
  elsif v_w.estado = 'fuera' then
    v_estado := 'fuera';
  else
    select * into v_r from public.reservations r where r.id = v_w.reservation_id;
    select exists (
      select 1
      from public.members m
      join public.charges c on c.member_id = m.id
      where m.reservation_id = v_r.id
    ) into v_cobro;

    if v_r.id is null then
      v_estado := 'vencido';
    elsif v_cobro then
      v_estado := 'cobro';
    elsif v_r.status = 'apartado' and v_r.expires_at > now() then
      v_estado := 'con_lugar';
    else
      v_estado := 'vencido';
    end if;
  end if;

  return query select
    v_estado,
    v_o.id,
    v_o.slug,
    v_o.name,
    v_w.alias,
    v_lugar,
    v_en_fila,
    case when v_estado = 'con_lugar' then v_r.expires_at end,
    case when v_estado = 'cobro' then v_r.id end;
end;
$$;

revoke execute on function public.estado_lista_espera(text) from public, anon, authenticated;
grant execute on function public.estado_lista_espera(text) to service_role;

-- ---------------------------------------------------------------------------
-- 4c. mis_lista_espera: para el panel, filtrada por dueño. Solo números.
--   en_espera  personas esperando un lugar (oferta todavía abierta)
--   con_lugar  personas a las que ya se les dio un lugar y no han pagado
-- ---------------------------------------------------------------------------

create or replace function public.mis_lista_espera(p_offer_id uuid)
returns table (
  en_espera integer,
  con_lugar integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      select count(*)::integer
      from public.waitlist w
      where w.offer_id = o.id
        and w.estado = 'esperando'
        and o.deadline > now()
    ),
    (
      select count(*)::integer
      from public.waitlist w
      join public.reservations r on r.id = w.reservation_id
      where w.offer_id = o.id
        and w.estado = 'con_lugar'
        and r.status = 'apartado'
        and r.expires_at > now()
    )
  from public.offers o
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid());
$$;

revoke execute on function public.mis_lista_espera(uuid) from public, anon;
grant execute on function public.mis_lista_espera(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Tareas programadas
-- ---------------------------------------------------------------------------

-- Las filas de ofertas que ya cerraron no sirven para nada: se borran (con
-- celular y alias) un día después de la fecha límite. Las reservaciones que
-- salieron de la fila siguen su propia conservación (0023_conservacion.sql).
create or replace function public.borrar_listas_cerradas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_borrados integer;
begin
  delete from public.waitlist w
  using public.offers o
  where o.id = w.offer_id
    and o.deadline < now() - interval '1 day';
  get diagnostics v_borrados = row_count;
  return v_borrados;
end;
$$;

revoke execute on function public.borrar_listas_cerradas() from public, anon, authenticated;
grant execute on function public.borrar_listas_cerradas() to service_role;

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron no está disponible en este proyecto: la fila solo avanza cuando alguien abre la oferta o su pantalla de espera.';
    return;
  end if;

  create extension if not exists pg_cron;

  perform cron.schedule(
    'kuorum-promover-lista-espera',
    '* * * * *',
    'select public.promover_listas_espera()'
  );
  perform cron.schedule(
    'kuorum-borrar-listas-cerradas',
    '41 * * * *',
    'select public.borrar_listas_cerradas()'
  );
end;
$$;

-- Para revisar:   select * from cron.job where jobname like 'kuorum-%lista%';
-- Para quitarlas: select cron.unschedule('kuorum-promover-lista-espera');
--                 select cron.unschedule('kuorum-borrar-listas-cerradas');
