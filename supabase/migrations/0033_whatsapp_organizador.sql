-- Kuorum: WhatsApp del organizador para dudas (opcional).
--
-- offers.contacto_whatsapp: 10 dígitos (celular de México, sin +52) o null.
-- Solo lo usa el servidor para armar el enlace "Escríbele al organizador"
-- (/o/[slug]/whatsapp redirige a wa.me): nunca se muestra como texto, no va en
-- el JSON-LD ni en ninguna API pública.
--
-- NO se agrega al grant select por columna de 0026_columnas_publicas.sql, así
-- que anon y authenticated no lo pueden leer con la API de Supabase. Solo
-- service_role (que ya tiene la tabla completa) lo lee y lo escribe.
--
-- Requiere 0001–0032. Es idempotente: se puede correr más de una vez.

alter table public.offers
  add column if not exists contacto_whatsapp text;

alter table public.offers
  drop constraint if exists offers_contacto_whatsapp_formato;

alter table public.offers
  add constraint offers_contacto_whatsapp_formato
  check (contacto_whatsapp is null or contacto_whatsapp ~ '^[0-9]{10}$');

-- Por si algún grant amplio anterior se volviera a correr: que el navegador no lo lea.
revoke select (contacto_whatsapp) on public.offers from anon, authenticated;

-- Para revisar (debe salir vacío):
--   select grantee from information_schema.column_privileges
--   where table_schema = 'public' and table_name = 'offers'
--     and column_name = 'contacto_whatsapp' and grantee in ('anon', 'authenticated');
