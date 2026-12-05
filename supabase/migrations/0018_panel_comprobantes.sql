-- Kuorum: comprobantes y folios en el panel del organizador.
--
-- mis_comprobantes(p_offer_id): una fila por cobro de una oferta del usuario,
-- con su numRef (para buscar por folio K-…, también los de cada integrante de
-- un equipo) y, solo si el comprobante es válido, su comprobante_code para el
-- enlace "Ver comprobante" (/c/[codigo]). Válido = las mismas reglas que /c/:
-- cobro pagado, integrante pagado y reservación confirmada.
--
-- security definer y siempre filtrada por offers.owner_id = auth.uid(), como las
-- de 0016_panel.sql: un organizador nunca recibe folios ni códigos de otro.
-- Requiere 0001–0017. Es idempotente: se puede correr más de una vez.

create or replace function public.mis_comprobantes(p_offer_id uuid)
returns table (
  reservacion uuid,
  alias       text,
  num_ref     text,
  codigo      text
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id,
         m.alias,
         c.num_ref,
         case
           when c.status::text = 'pagado'
            and m.payment_status::text = 'pagado'
            and r.status = 'confirmado'
           then c.comprobante_code
         end
  from public.charges c
  join public.members m on m.id = c.member_id
  join public.reservations r on r.id = m.reservation_id
  join public.offers o on o.id = r.offer_id
  where o.id = p_offer_id
    and o.owner_id = (select auth.uid())
  order by r.created_at desc, m.is_captain desc, m.created_at, c.created_at;
$$;

revoke execute on function public.mis_comprobantes(uuid) from public, anon;
grant execute on function public.mis_comprobantes(uuid) to authenticated, service_role;
