-- Kuorum: esquema inicial.
--
-- Montos siempre en centavos (integer). Fechas en timestamptz.
-- RLS activo en todas las tablas. El servidor usa la llave service_role,
-- que se salta RLS; el navegador (anon / authenticated) solo ve lo que
-- permiten las políticas de abajo.

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------

create type public.offer_type as enum ('evento', 'producto', 'preventa');

create type public.reservation_kind as enum ('individual', 'grupo');

create type public.reservation_status as enum (
  'comprometido', -- se unió a una oferta Todo o nada; aún no se cobra
  'apartado',     -- tiene unidades retenidas hasta expires_at mientras paga
  'confirmado',   -- todas las partes pagadas (lo marca solo el webhook)
  'vencido',      -- se acabó el tiempo sin completar el pago
  'cancelado'
);

create type public.payment_status as enum ('pendiente', 'pagado', 'vencido', 'cancelado');

-- ---------------------------------------------------------------------------
-- updated_at automático
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- offers
-- ---------------------------------------------------------------------------

create table public.offers (
  id                     uuid primary key default gen_random_uuid(),
  owner_id               uuid not null references auth.users (id) on delete cascade,
  type                   public.offer_type not null,
  slug                   text not null unique
                           check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 80),
  name                   text not null check (char_length(name) between 1 and 120),
  description            text check (char_length(description) <= 2000),
  deadline               timestamptz not null,
  unit_price_cents       integer not null check (unit_price_cents > 0),
  units                  integer not null check (units > 0),
  group_size             smallint not null default 1 check (group_size between 1 and 5),
  min_units              integer check (min_units > 0 and min_units <= units), -- null = sin Todo o nada
  -- pey exige al menos 6 minutos de vigencia en un QR CoDi.
  payment_window_minutes integer not null default 15 check (payment_window_minutes between 6 and 1440),
  published              boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);

create index offers_owner_id_idx on public.offers (owner_id);

create trigger offers_set_updated_at
  before update on public.offers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- reservations
-- ---------------------------------------------------------------------------

create table public.reservations (
  id           uuid primary key default gen_random_uuid(),
  offer_id     uuid not null references public.offers (id) on delete cascade,
  kind         public.reservation_kind not null,
  holder_alias text not null check (char_length(holder_alias) between 1 and 40),
  status       public.reservation_status not null default 'comprometido',
  units        integer not null check (units > 0),
  expires_at   timestamptz, -- obligatorio mientras está apartado
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (status <> 'apartado' or expires_at is not null)
);

-- Sirve al conteo de disponibles: solo filas que ocupan unidades.
create index reservations_offer_activas_idx
  on public.reservations (offer_id, status, expires_at)
  where status in ('apartado', 'confirmado');

create index reservations_offer_id_idx on public.reservations (offer_id);

create trigger reservations_set_updated_at
  before update on public.reservations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- members (datos personales: sin acceso desde el navegador)
-- ---------------------------------------------------------------------------

create table public.members (
  id              uuid primary key default gen_random_uuid(),
  reservation_id  uuid not null references public.reservations (id) on delete cascade,
  alias           text not null check (char_length(alias) between 1 and 40),
  phone           text not null check (phone ~ '^[0-9]{10}$'), -- celular de 10 dígitos
  share_cents     integer not null check (share_cents > 0),
  -- Quién paga esta parte: null = el propio integrante; si no, otro
  -- integrante de la MISMA reservación (lo garantiza la llave compuesta).
  payer_member_id uuid,
  payment_status  public.payment_status not null default 'pendiente',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (reservation_id, id),
  foreign key (reservation_id, payer_member_id)
    references public.members (reservation_id, id) on delete set null (payer_member_id)
);

create index members_reservation_id_idx on public.members (reservation_id);

create trigger members_set_updated_at
  before update on public.members
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- charges (cobros CoDi en pey)
-- ---------------------------------------------------------------------------

create table public.charges (
  id             uuid primary key default gen_random_uuid(),
  -- restrict: un cobro es un registro financiero, no se borra en cascada.
  member_id      uuid not null references public.members (id) on delete restrict,
  num_ref        text not null unique check (num_ref ~ '^[0-9]{1,7}$'), -- numRef de pey: 1 a 7 dígitos
  pey_charge_id  text unique, -- id que devuelve pey al crear el QR
  amount_cents   integer not null check (amount_cents > 0),
  status         public.payment_status not null default 'pendiente',
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index charges_member_id_idx on public.charges (member_id);

create trigger charges_set_updated_at
  before update on public.charges
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- webhook_events (idempotencia: un webhook-id se procesa una sola vez)
-- ---------------------------------------------------------------------------

create table public.webhook_events (
  webhook_id  text primary key,
  received_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.offers         enable row level security;
alter table public.reservations   enable row level security;
alter table public.members        enable row level security;
alter table public.charges        enable row level security;
alter table public.webhook_events enable row level security;

-- offers: el público lee solo las publicadas.
create policy "Público lee ofertas publicadas"
  on public.offers for select
  to anon, authenticated
  using (published);

-- offers: el dueño lee, crea y edita solo las suyas.
create policy "Dueño lee sus ofertas"
  on public.offers for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Dueño crea sus ofertas"
  on public.offers for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Dueño edita sus ofertas"
  on public.offers for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- reservations: el dueño de la oferta las ve; nadie más (las crea el servidor).
create policy "Dueño ve reservaciones de sus ofertas"
  on public.reservations for select
  to authenticated
  using (
    exists (
      select 1 from public.offers o
      where o.id = reservations.offer_id
        and o.owner_id = (select auth.uid())
    )
  );

-- members, charges y webhook_events: sin políticas = sin acceso para
-- anon/authenticated. Además se quitan los permisos de tabla por defensa en
-- profundidad. Solo service_role (servidor) los usa.
revoke all on public.members, public.charges, public.webhook_events from anon, authenticated;

-- Tampoco se borra ni se escribe en reservaciones desde el navegador.
revoke insert, update, delete, truncate on public.reservations from anon, authenticated;
revoke delete, truncate on public.offers from anon, authenticated;
revoke insert, update on public.offers from anon;

-- ---------------------------------------------------------------------------
-- Unidades disponibles (sin exponer datos personales)
-- ---------------------------------------------------------------------------

-- unidades - (apartados vigentes + confirmados). Devuelve null si la oferta
-- no existe o no está publicada (salvo para su dueño), para no revelar
-- ofertas privadas. security definer: cuenta reservaciones sin abrirlas al
-- público; solo devuelve un número.
create function public.available_units(p_offer_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    0,
    o.units - coalesce((
      select sum(r.units)::integer
      from public.reservations r
      where r.offer_id = o.id
        and (
          r.status = 'confirmado'
          or (r.status = 'apartado' and r.expires_at > now())
        )
    ), 0)
  )
  from public.offers o
  where o.id = p_offer_id
    and (o.published or o.owner_id = (select auth.uid()));
$$;

revoke execute on function public.available_units(uuid) from public;
grant execute on function public.available_units(uuid) to anon, authenticated, service_role;
