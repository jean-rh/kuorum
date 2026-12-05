-- Aviso del panel: cuántos cobros fallaron y cuántos pagos esperan revisión
-- por oferta, para mostrarlo arriba en /panel y en /panel/[oferta].
--
-- Cobro fallido: Kuorum lo registró pero pey no lo creó (src/lib/cobros.ts lo
-- deja en 'cancelado' sin pey_charge_id). Un cobro que se canceló porque la
-- persona cambió de método o porque se pagó otro sí tiene pey_charge_id, y los
-- simulados llevan 'SIM-...', así que no cuentan. Solo las últimas 24 horas:
-- el aviso se apaga solo cuando pey vuelve a funcionar.
--
-- En revisión: 'revisar' (monto distinto). Por devolver: 'reembolso_pendiente'.
-- Los dos sin marcar como resueltos, igual que mis_pagos_por_atender.
--
-- Igual que el resto del panel (0016_panel.sql): security definer y siempre
-- filtrada por offers.owner_id = auth.uid(). Solo regresa ofertas con algo.

create or replace function public.mis_alertas(p_offer_id uuid default null)
returns table (
  oferta           uuid,
  cobros_fallidos  integer,
  en_revision      integer,
  por_devolver     integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id,
         count(*) filter (
           where c.status::text = 'cancelado'
             and c.pey_charge_id is null
             and c.created_at > now() - interval '24 hours'
         )::integer,
         count(*) filter (where c.status::text = 'revisar' and c.resolved_at is null)::integer,
         count(*) filter (where c.status::text = 'reembolso_pendiente' and c.resolved_at is null)::integer
  from public.charges c
  join public.members m on m.id = c.member_id
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where o.owner_id = (select auth.uid())
    and (p_offer_id is null or o.id = p_offer_id)
    and (
      (c.status::text = 'cancelado' and c.pey_charge_id is null and c.created_at > now() - interval '24 hours')
      or (c.status::text in ('revisar', 'reembolso_pendiente') and c.resolved_at is null)
    )
  group by o.id;
$$;

revoke execute on function public.mis_alertas(uuid) from public, anon;
grant execute on function public.mis_alertas(uuid) to authenticated, service_role;
