-- Kuorum: panel del organizador.
--
-- members y charges no tienen acceso desde el navegador (0001/0002). El panel
-- los lee solo con estas funciones security definer, que SIEMPRE filtran por
-- offers.owner_id = auth.uid(): un organizador nunca ve ofertas, apartados ni
-- cobros de otro. Las ofertas de otros dueños regresan vacío, igual que si no
-- existieran.
--
-- 1. charges.webhook_at: cuándo llegó el webhook que resolvió el cobro (lo
--    pone un trigger, sin tocar confirmar_pago). Sirve para el tiempo promedio
--    de confirmación (cobro creado → webhook).
-- 2. charges.resolved_at / resolved_by: "Marcar como resuelto" en Pagos por
--    atender. El estado del cobro no cambia (es un registro financiero); solo
--    deja de aparecer como pendiente de atender.
-- 3. mis_ofertas_resumen, mis_apartados, mis_metricas_oferta,
--    exportar_apartados, resolver_pago y mis_pagos_por_atender(p_offer_id).
--
-- Requiere 0001–0015. Es idempotente: se puede correr más de una vez.

alter table public.charges
  add column if not exists webhook_at  timestamptz,
  add column if not exists resolved_at timestamptz,
  add column if not exists resolved_by uuid references auth.users (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Llegada del webhook: el primer paso de un cobro a pagado, revisar o
-- reembolso_pendiente lo hace confirmar_pago dentro del webhook, así que now()
-- es la hora de llegada.
-- ---------------------------------------------------------------------------

create or replace function public.marcar_llegada_webhook()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.webhook_at is null
     and old.status::text not in ('pagado', 'revisar', 'reembolso_pendiente')
     and new.status::text in ('pagado', 'revisar', 'reembolso_pendiente') then
    new.webhook_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists charges_marcar_llegada_webhook on public.charges;
create trigger charges_marcar_llegada_webhook
  before update of status on public.charges
  for each row execute function public.marcar_llegada_webhook();

-- ---------------------------------------------------------------------------
-- mis_ofertas_resumen: cada oferta del usuario con su estado, unidades
-- ocupadas y lo cobrado. El estado se calcula aquí con now() para que la
-- página no dependa de la hora del servidor de Next.
--   borrador · cancelada (Todo o nada sin mínimo al cerrar) · juntando ·
--   llena · cerrada · quorum (se juntó el mínimo) · activa
-- ---------------------------------------------------------------------------

create or replace function public.mis_ofertas_resumen()
returns table (
  id               uuid,
  slug             text,
  tipo             text,
  nombre           text,
  deadline         timestamptz,
  unit_price_cents integer,
  units            integer,
  group_size       smallint,
  min_units        integer,
  estado           text,
  ocupadas         integer,
  cobrado_cents    bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.slug, o.type::text, o.name, o.deadline, o.unit_price_cents,
         o.units, o.group_size, o.min_units,
         case
           when not o.published then 'borrador'
           when o.min_units is not null and o.quorum_reached_at is null and o.deadline <= now() then 'cancelada'
           when o.min_units is not null and o.quorum_reached_at is null then 'juntando'
           when oc.ocupadas >= o.units then 'llena'
           when o.deadline <= now() then 'cerrada'
           when o.quorum_reached_at is not null then 'quorum'
           else 'activa'
         end,
         oc.ocupadas,
         co.cobrado
  from public.offers o
  cross join lateral (
    select coalesce(sum(r.units), 0)::integer as ocupadas
    from public.reservations r
    where r.offer_id = o.id
      and (
        r.status in ('comprometido', 'confirmado')
        or (r.status = 'apartado' and r.expires_at > now())
      )
  ) oc
  cross join lateral (
    select coalesce(sum(coalesce(c.amount_paid_cents, c.amount_cents)), 0)::bigint as cobrado
    from public.charges c
    join public.members m on m.id = c.member_id
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = o.id and c.status = 'pagado'
  ) co
  where o.owner_id = (select auth.uid())
  order by o.created_at desc;
$$;

revoke execute on function public.mis_ofertas_resumen() from public, anon;
grant execute on function public.mis_ofertas_resumen() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- mis_apartados: una fila por reservación de una oferta del usuario. Solo los
-- últimos 4 dígitos del celular (se consulta cada pocos segundos; el celular
-- completo sale solo en exportar_apartados). Los cobros ya resueltos no
-- cambian el estado.
--   estado: comprometido · apartado · confirmado · vencido · cancelado ·
--           reembolso_pendiente · revision
-- ---------------------------------------------------------------------------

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
  pagaron     integer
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
         end
  from public.reservations r
  join public.offers o on o.id = r.offer_id
  -- Titular: el capitán en equipos; el único integrante en individuales.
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
-- mis_metricas_oferta: los cuatro números de arriba del detalle.
--   promedio_segundos: segundos entre que se creó el cobro y llegó el webhook
--   que lo pagó (webhook_at; antes de esta migración, paid_at de pey).
-- ---------------------------------------------------------------------------

create or replace function public.mis_metricas_oferta(p_offer_id uuid)
returns table (
  confirmados       integer,
  esperando         integer,
  cobrado_cents     bigint,
  promedio_segundos numeric,
  pagos_medidos     integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.reservations r
      where r.offer_id = o.id and r.status = 'confirmado'),
    (select count(*)::integer from public.reservations r
      where r.offer_id = o.id and r.status = 'apartado' and r.expires_at > now()),
    coalesce(p.cobrado, 0)::bigint,
    round(p.promedio, 1),
    coalesce(p.medidos, 0)::integer
  from public.offers o
  cross join lateral (
    select sum(coalesce(c.amount_paid_cents, c.amount_cents)) as cobrado,
           avg(greatest(0, extract(epoch from coalesce(c.webhook_at, c.paid_at) - c.created_at)))
             filter (where coalesce(c.webhook_at, c.paid_at) is not null) as promedio,
           count(*) filter (where coalesce(c.webhook_at, c.paid_at) is not null) as medidos
    from public.charges c
    join public.members m on m.id = c.member_id
    join public.reservations r on r.id = m.reservation_id
    where r.offer_id = o.id and c.status = 'pagado'
  ) p
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid());
$$;

revoke execute on function public.mis_metricas_oferta(uuid) from public, anon;
grant execute on function public.mis_metricas_oferta(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- exportar_apartados: una fila por persona, con el celular COMPLETO. Es
-- información del propio organizador; solo la recibe el dueño de la oferta.
-- Si alguien cubrió la plaza ("Yo te cubro"), el celular es el de quien pagó.
-- ---------------------------------------------------------------------------

create or replace function public.exportar_apartados(p_offer_id uuid)
returns table (
  equipo      text,
  alias       text,
  celular     text,
  estado      text,
  monto_cents integer,
  num_ref     text,
  fecha       timestamptz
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
         coalesce(ch.paid_at, ch.created_at, m.created_at)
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

-- ---------------------------------------------------------------------------
-- mis_pagos_por_atender: igual que en 0013, sin los ya resueltos y,
-- opcionalmente, de una sola oferta.
-- ---------------------------------------------------------------------------

drop function if exists public.mis_pagos_por_atender();

create or replace function public.mis_pagos_por_atender(p_offer_id uuid default null)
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
    and (p_offer_id is null or o.id = p_offer_id)
    and c.status::text in ('revisar', 'reembolso_pendiente')
    and c.resolved_at is null
  order by c.paid_at desc nulls last;
$$;

revoke execute on function public.mis_pagos_por_atender(uuid) from public, anon;
grant execute on function public.mis_pagos_por_atender(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- resolver_pago: "Marcar como resuelto". Solo el dueño de la oferta y solo
-- cobros en revisar o reembolso_pendiente que no estén resueltos.
-- ---------------------------------------------------------------------------

create or replace function public.resolver_pago(p_num_ref text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_num_ref is null or p_num_ref !~ '^[0-9]{1,7}$' then
    raise exception 'pago_no_encontrado' using errcode = 'P0001';
  end if;

  update public.charges c
  set resolved_at = now(), resolved_by = (select auth.uid())
  from public.members m
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where c.num_ref = p_num_ref
    and m.id = c.member_id
    and o.owner_id = (select auth.uid())
    and c.status::text in ('revisar', 'reembolso_pendiente')
    and c.resolved_at is null;

  if not found then
    raise exception 'pago_no_encontrado' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function public.resolver_pago(text) from public, anon;
grant execute on function public.resolver_pago(text) to authenticated, service_role;
