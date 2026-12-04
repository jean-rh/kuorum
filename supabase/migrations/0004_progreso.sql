-- Kuorum: progreso hacia el mínimo de Todo o nada.
--
-- Cuenta las unidades que ya se juntaron: comprometidas (Todo o nada),
-- apartadas vigentes y confirmadas. Igual que available_units: solo devuelve
-- un número, nunca datos de las reservaciones, y null si la oferta no existe
-- o no está publicada (salvo para su dueño).
-- Es idempotente: se puede correr más de una vez.

create or replace function public.committed_units(p_offer_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select sum(r.units)::integer
    from public.reservations r
    where r.offer_id = o.id
      and (
        r.status in ('comprometido', 'confirmado')
        or (r.status = 'apartado' and r.expires_at > now())
      )
  ), 0)
  from public.offers o
  where o.id = p_offer_id
    and (o.published or o.owner_id = (select auth.uid()));
$$;

revoke execute on function public.committed_units(uuid) from public;
grant execute on function public.committed_units(uuid) to anon, authenticated, service_role;
