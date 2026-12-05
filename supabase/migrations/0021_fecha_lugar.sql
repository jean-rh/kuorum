-- Kuorum: fecha y ubicación de los eventos.
--
-- 1. offers.event_starts_at / event_ends_at: cuándo empieza el evento y,
--    opcional, cuándo termina. Distinto de deadline (hasta cuándo se aparta).
--    La app exige el inicio en eventos nuevos y que la fecha límite no pase
--    del inicio; la base solo exige que el fin sea después del inicio.
-- 2. offers.location_type: 'presencial', 'en_linea' o null (no aplica).
--    - presencial: venue_name obligatorio y venue_address opcional.
--    - en_linea: online_platform opcional ("Zoom", "Discord"…). El link para
--      entrar no se guarda: lo manda el organizador a quien pagó.
-- 3. Todo esto solo en eventos: productos y preventas lo dejan en null.
--
-- Las columnas son públicas como el resto de la oferta (RLS de 0001: anon ve
-- las publicadas). Requiere 0001–0020. Es idempotente.

alter table public.offers
  add column if not exists event_starts_at timestamptz,
  add column if not exists event_ends_at   timestamptz,
  add column if not exists location_type   text,
  add column if not exists venue_name      text,
  add column if not exists venue_address   text,
  add column if not exists online_platform text;

alter table public.offers drop constraint if exists offers_evento_fechas_check;
alter table public.offers
  add constraint offers_evento_fechas_check
    check (
      (type = 'evento' or (event_starts_at is null and event_ends_at is null))
      and (event_ends_at is null or (event_starts_at is not null and event_ends_at > event_starts_at))
    );

alter table public.offers drop constraint if exists offers_ubicacion_check;
alter table public.offers
  add constraint offers_ubicacion_check
    check (
      (location_type is null or (type = 'evento' and location_type in ('presencial', 'en_linea')))
      and (venue_name is null or char_length(venue_name) between 1 and 120)
      and (venue_address is null or char_length(venue_address) between 1 and 300)
      and (online_platform is null or char_length(online_platform) between 1 and 80)
      and (
        location_type is null and venue_name is null and venue_address is null and online_platform is null
        or location_type = 'presencial' and venue_name is not null and online_platform is null
        or location_type = 'en_linea' and venue_name is null and venue_address is null
      )
    );
