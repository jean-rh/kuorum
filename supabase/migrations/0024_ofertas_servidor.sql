-- Kuorum: las ofertas solo se crean y cambian desde el servidor.
--
-- Hasta 0023 el organizador tenía INSERT y UPDATE sobre offers con su sesión
-- (políticas "Dueño crea sus ofertas" y "Dueño edita sus ofertas"). Con la
-- llave pública y su token podía escribir directo en la API REST de Supabase y
-- saltarse la validación con zod de "Nueva oferta": crear ofertas sin aceptar
-- los términos, con fecha límite en el pasado o con el evento antes de la fecha
-- límite, o cambiar precio, unidades y personas por equipo con apartados ya
-- hechos. La interfaz nunca edita ofertas, y la server action de "Nueva oferta"
-- ahora inserta con service_role después de validar y de tomar el dueño de la
-- sesión verificada (src/app/panel/nueva/acciones.ts).
--
-- Desde el navegador queda solo lectura: el público ve las publicadas y el
-- dueño ve las suyas (políticas de 0001, sin cambios).
--
-- Requiere 0001–0023. Es idempotente: se puede correr más de una vez.

drop policy if exists "Dueño crea sus ofertas" on public.offers;
drop policy if exists "Dueño edita sus ofertas" on public.offers;

revoke insert, update, delete, truncate on public.offers from anon, authenticated;
grant select on public.offers to anon, authenticated;
grant select, insert, update, delete on public.offers to service_role;

-- Para revisar: solo SELECT para anon y authenticated.
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_schema = 'public' and table_name = 'offers' order by 1, 2;
