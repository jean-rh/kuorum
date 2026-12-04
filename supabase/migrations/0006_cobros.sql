-- Kuorum: datos del cobro CoDi que se muestran en la página del apartado.
--
-- method:     'qr' (se escanea en otra pantalla) o 'push' (llega a la app del banco).
-- qr_image:   PNG en base64 que devuelve pey, para volver a mostrar el QR.
-- expires_at: hasta cuándo se puede pagar en pey (igual al vencimiento del apartado).
-- simulated:  true si se creó en modo simulación (solo desarrollo, nunca llamó a pey).
--
-- Un apartado puede tener varios cobros si la persona cambia de método; el
-- vigente es el último en estado 'pendiente'. Los anteriores quedan 'cancelado'.
-- Es idempotente: se puede correr más de una vez.

alter table public.charges
  add column if not exists method     text check (method in ('qr', 'push')),
  add column if not exists qr_image   text,
  add column if not exists expires_at timestamptz,
  add column if not exists simulated  boolean not null default false;

-- Para el webhook: buscar el cobro por numRef ya es rápido (num_ref es unique).
