-- Kuorum: límites de personas por equipo (1–100) y unidades (1–10,000).
--
-- group_size = personas por equipo. En eventos con group_size >= 2 cada
-- unidad es un equipo; unit_price_cents siempre es por persona o por unidad.
-- Es idempotente: se puede correr más de una vez.

-- Quita las restricciones CHECK que solo tocan group_size o solo units, sin
-- depender del nombre que Postgres les puso en 0001.
do $$
declare
  restriccion record;
begin
  for restriccion in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.offers'::regclass
      and c.contype = 'c'
      and c.conkey in (
        array[(select attnum from pg_attribute where attrelid = 'public.offers'::regclass and attname = 'group_size')],
        array[(select attnum from pg_attribute where attrelid = 'public.offers'::regclass and attname = 'units')]
      )
  loop
    execute format('alter table public.offers drop constraint %I', restriccion.conname);
  end loop;
end;
$$;

alter table public.offers
  add constraint offers_group_size_check check (group_size between 1 and 100),
  add constraint offers_units_check check (units between 1 and 10000);

-- El mínimo de Todo o nada (min_units <= units) ya lo garantiza 0001.
