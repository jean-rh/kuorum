-- Pagos no disponibles: cuando pey rechaza un cobro con INVALID_STATE ("API
-- key does not have CoDi enabled"), nadie puede pagar esa oferta hasta que se
-- resuelva en pey. src/lib/cobros.ts guarda el tipo de error de pey en el
-- cobro cancelado y el panel lo avisa aparte de los cobros fallidos comunes.
--
-- 1. charges.fallo_tipo: el `type` del error de pey (p. ej. INVALID_STATE).
--    Solo mayúsculas y guion bajo: nunca el mensaje ni datos personales.
-- 2. mis_alertas (0029_alertas_panel.sql) agrega pagos_no_disponibles: cobros
--    rechazados con INVALID_STATE en las últimas 24 horas en esa oferta, solo
--    si después no se creó ningún cobro en pey para ella (si uno ya salió, pey
--    volvió a aceptar cobros y el aviso se apaga solo). Esos cobros ya no se
--    cuentan en cobros_fallidos, para no avisar dos veces.

alter table public.charges
  add column if not exists fallo_tipo text
  check (fallo_tipo is null or fallo_tipo ~ '^[A-Z_]{1,40}$');

-- Cambia la forma de la respuesta: hay que borrarla y crearla de nuevo.
drop function if exists public.mis_alertas(uuid);

create function public.mis_alertas(p_offer_id uuid default null)
returns table (
  oferta                uuid,
  cobros_fallidos       integer,
  en_revision           integer,
  por_devolver          integer,
  pagos_no_disponibles  integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with cobros as (
    select o.id as oferta, c.status::text as estado, c.pey_charge_id, c.resolved_at, c.created_at, c.fallo_tipo
    from public.charges c
    join public.members m on m.id = c.member_id
    join public.reservations r on r.id = m.reservation_id
    join public.offers o on o.id = r.offer_id
    where o.owner_id = (select auth.uid())
      and (p_offer_id is null or o.id = p_offer_id)
  ),
  ultimo_exito as (
    select oferta, max(created_at) as en
    from cobros
    where pey_charge_id is not null
    group by oferta
  ),
  conteos as (
    select c.oferta,
           count(*) filter (
             where c.estado = 'cancelado'
               and c.pey_charge_id is null
               and c.fallo_tipo is distinct from 'INVALID_STATE'
               and c.created_at > now() - interval '24 hours'
           )::integer as cobros_fallidos,
           count(*) filter (where c.estado = 'revisar' and c.resolved_at is null)::integer as en_revision,
           count(*) filter (where c.estado = 'reembolso_pendiente' and c.resolved_at is null)::integer as por_devolver,
           count(*) filter (
             where c.fallo_tipo = 'INVALID_STATE'
               and c.created_at > now() - interval '24 hours'
               and c.created_at > coalesce(u.en, '-infinity'::timestamptz)
           )::integer as pagos_no_disponibles
    from cobros c
    left join ultimo_exito u on u.oferta = c.oferta
    group by c.oferta
  )
  select oferta, cobros_fallidos, en_revision, por_devolver, pagos_no_disponibles
  from conteos
  where cobros_fallidos + en_revision + por_devolver + pagos_no_disponibles > 0;
$$;

revoke execute on function public.mis_alertas(uuid) from public, anon;
grant execute on function public.mis_alertas(uuid) to authenticated, service_role;
