-- Kuorum: registro de la aceptación de los términos de uso al crear una oferta.
--
-- terminos_version:      versión aceptada, la fecha de los términos ("2026-12-04").
-- terminos_aceptados_en: cuándo se aceptaron. La pone la base con now() al
--                        insertar (lo que mande el navegador se ignora).
--
-- Las ofertas anteriores quedan en null (se crearon sin la casilla). Las dos
-- columnas van juntas, y el dueño no las puede cambiar después: un trigger lo
-- impide para anon y authenticated, como con quorum_reached_at (0015).
-- Es idempotente: se puede correr más de una vez.

alter table public.offers
  add column if not exists terminos_aceptados_en timestamptz,
  add column if not exists terminos_version      text;

alter table public.offers drop constraint if exists offers_terminos_check;
alter table public.offers
  add constraint offers_terminos_check check (
    (terminos_version is null) = (terminos_aceptados_en is null)
    and (terminos_version is null or terminos_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
  );

create or replace function public.registrar_terminos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- La hora siempre es la de la base.
    new.terminos_aceptados_en := case when new.terminos_version is null then null else now() end;
  elsif current_user in ('anon', 'authenticated') and (
    new.terminos_version is distinct from old.terminos_version
    or new.terminos_aceptados_en is distinct from old.terminos_aceptados_en
  ) then
    raise exception 'terminos_protegidos' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists offers_registrar_terminos on public.offers;
create trigger offers_registrar_terminos
  before insert or update on public.offers
  for each row execute function public.registrar_terminos();

-- Para revisar:  select slug, terminos_version, terminos_aceptados_en from public.offers order by created_at desc;
