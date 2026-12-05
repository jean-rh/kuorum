-- Kuorum: comprobante verificable.
--
-- Cada cobro lleva un código aleatorio largo (comprobante_code) que va en el QR
-- del comprobante "¡Ya quedaste!" y abre /c/[codigo]. No es el folio (K- + numRef,
-- de 1 a 7 dígitos y fácil de adivinar): son 64 caracteres hex, ~244 bits
-- aleatorios (gen_random_uuid es de Postgres, no necesita pgcrypto).
--
-- Se genera al crear el cobro (default), pero /c/ solo lo da por válido si el
-- cobro está pagado, el integrante sigue pagado y la reservación confirmada.
-- La página lo lee con service_role: charges sigue sin acceso desde el navegador.
--
-- Al agregar la columna, Postgres evalúa el default (volátil) por fila, así que
-- los cobros que ya existían reciben cada uno su propio código.
-- Es idempotente: se puede correr más de una vez.

alter table public.charges
  add column if not exists comprobante_code text
    not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

alter table public.charges
  drop constraint if exists charges_comprobante_code_check;

alter table public.charges
  add constraint charges_comprobante_code_check
    check (comprobante_code ~ '^[0-9a-f]{64}$');

create unique index if not exists charges_comprobante_code_key
  on public.charges (comprobante_code);
