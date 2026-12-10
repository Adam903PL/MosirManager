-- MosirManager – schemat bazowy.
-- Kalendarz to JEDNA tabela z dwiema warstwami (czas szkoły / czas operatora).
-- Kolizje pilnuje baza: constraint EXCLUDE na tstzrange, a nie kod aplikacji.

create extension if not exists btree_gist with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────── enumy ─────────────────────────
create type public.app_role as enum ('user', 'school_admin', 'super_admin');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');
create type public.facility_type as enum ('orlik', 'hall', 'pool');
create type public.access_mode as enum ('SELF_SERVICE', 'SELF_SERVICE_PATH', 'STAFFED');
create type public.device_kind as enum ('PADLOCK', 'DOOR_READER', 'TURNSTILE', 'ALARM_ZONE', 'LIGHT', 'INTERCOM');
create type public.entry_kind as enum ('SCHOOL_BLOCK', 'OPERATOR_BLOCK', 'RESERVATION');
create type public.entry_status as enum ('ACTIVE', 'PENDING', 'PAID', 'EXPIRED', 'CANCELLED', 'TO_RESCHEDULE', 'REFUNDED');
create type public.payment_status as enum ('PENDING', 'PAID', 'EXPIRED', 'REFUNDED');
create type public.credential_kind as enum ('BOOKING', 'SERIES', 'SERVICE');
create type public.event_type as enum (
  'OPEN_OK', 'OPEN_DENIED', 'WRONG_CODE', 'ALERT_BRUTE_FORCE', 'ALERT_BATTERY', 'ALERT_OFFLINE',
  'REMOTE_OPEN', 'SERVICE_CODE', 'LIGHT_ON', 'LIGHT_OFF', 'INTERCOM_CALL', 'BLOCK_CONFLICT'
);
create type public.alert_status as enum ('OPEN', 'ACK', 'RESOLVED');
create type public.task_status as enum ('TODO', 'DONE');

-- ───────────────────────── zegar demo ─────────────────────────
create table public.settings (
  key text primary key,
  value jsonb not null
);

insert into public.settings (key, value) values ('demo_time_offset', to_jsonb('0 seconds'::text));

-- Jedyne źródło „teraz” w systemie. Nigdzie nie używamy gołego now().
create function public.app_now()
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select now() + coalesce(
    (select (s.value #>> '{}')::interval from public.settings s where s.key = 'demo_time_offset'),
    interval '0'
  );
$$;

-- ───────────────────────── ludzie i role ─────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'user',
  display_name text,
  blocked_at timestamptz,
  created_at timestamptz not null default public.app_now()
);

create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text
);

create table public.school_admins (
  user_id uuid not null references public.profiles (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  primary key (user_id, school_id)
);
create index school_admins_school_idx on public.school_admins (school_id);

create table public.admin_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  school_id uuid not null references public.schools (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz not null,
  created_at timestamptz not null default public.app_now()
);

-- ───────────────────────── obiekty i urządzenia ─────────────────────────
create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete restrict,
  name text not null,
  type public.facility_type not null,
  capacity int not null check (capacity > 0),
  access_mode public.access_mode not null,
  price_per_hour_pln numeric(8, 2) not null check (price_per_hour_pln >= 0),
  has_locker_room boolean not null default false,
  description text
);
create index facilities_school_idx on public.facilities (school_id);

-- Okno, w którym MOSiR może sprzedawać obiekt (weekday: 1 = pn … 7 = nd, jak isodow).
create table public.operator_hours (
  facility_id uuid not null references public.facilities (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  open_time time not null,
  close_time time not null,
  primary key (facility_id, weekday),
  check (open_time < close_time)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete cascade,
  name text not null,
  kind public.device_kind not null,
  online boolean not null default true,
  battery_pct int check (battery_pct between 0 and 100),
  created_at timestamptz not null default public.app_now()
);
create index devices_facility_idx on public.devices (facility_id);

-- Sekret urządzenia trzymamy osobno: tabela bez polityk RLS, więc klient API nigdy jej nie odczyta.
create table public.device_secrets (
  device_id uuid primary key references public.devices (id) on delete cascade,
  secret text not null default encode(extensions.gen_random_bytes(16), 'hex')
);

-- Uporządkowana ścieżka wejścia: które zamki otwiera kod i w jakiej kolejności.
create table public.access_paths (
  facility_id uuid not null references public.facilities (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  position int not null check (position > 0),
  primary key (facility_id, position),
  unique (facility_id, device_id)
);

-- ───────────────────────── kalendarz ─────────────────────────
create table public.reservation_series (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.profiles (id) on delete cascade,
  facility_id uuid not null references public.facilities (id) on delete cascade,
  weekdays smallint[] not null check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[] and cardinality(weekdays) > 0),
  start_time time not null,
  end_time time not null,
  from_date date not null,
  to_date date not null,
  people_count int not null check (people_count > 0),
  created_at timestamptz not null default public.app_now(),
  check (start_time < end_time),
  check (from_date <= to_date)
);

create table public.calendar_entries (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete cascade,
  kind public.entry_kind not null,
  period tstzrange not null,
  status public.entry_status not null,
  organizer_id uuid references public.profiles (id) on delete set null,
  series_id uuid references public.reservation_series (id) on delete set null,
  people_count int check (people_count > 0),
  reason text,
  created_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default public.app_now(),

  -- zakres zawsze domknięty z lewej, otwarty z prawej, ograniczony i niepusty
  constraint period_is_bounded_half_open check (
    not isempty(period) and not lower_inf(period) and not upper_inf(period)
    and lower_inc(period) and not upper_inc(period)
  ),
  constraint reservation_has_organizer check ((kind = 'RESERVATION') = (organizer_id is not null)),
  constraint reservation_has_people check (kind <> 'RESERVATION' or people_count is not null),
  constraint block_status_valid check (kind = 'RESERVATION' or status in ('ACTIVE', 'CANCELLED')),
  constraint reservation_status_valid check (kind <> 'RESERVATION' or status <> 'ACTIVE'),
  constraint pending_has_expiry check (status <> 'PENDING' or expires_at is not null),

  -- Serce systemu: dwa aktywne wpisy na tym samym obiekcie nie mogą na siebie zachodzić.
  -- Rezerwacja w czasie szkoły jest niemożliwa, bo czas szkoły to aktywny SCHOOL_BLOCK.
  constraint no_overlap exclude using gist (facility_id with =, period with &&)
    where (status in ('ACTIVE', 'PENDING', 'PAID'))
);
create index calendar_entries_organizer_idx on public.calendar_entries (organizer_id);
create index calendar_entries_pending_idx on public.calendar_entries (expires_at) where status = 'PENDING';
create index calendar_entries_series_idx on public.calendar_entries (series_id) where series_id is not null;

-- ───────────────────────── płatności i dostęp ─────────────────────────
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid references public.calendar_entries (id) on delete cascade,
  series_id uuid references public.reservation_series (id) on delete cascade,
  amount_pln numeric(10, 2) not null check (amount_pln >= 0),
  status public.payment_status not null default 'PENDING',
  provider_tx_id text unique,
  created_at timestamptz not null default public.app_now(),
  paid_at timestamptz,
  check (num_nonnulls(entry_id, series_id) = 1)
);
create index payments_entry_idx on public.payments (entry_id);
create index payments_series_idx on public.payments (series_id);

create table public.access_credentials (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete cascade,
  entry_id uuid references public.calendar_entries (id) on delete cascade,
  series_id uuid references public.reservation_series (id) on delete cascade,
  kind public.credential_kind not null,
  pin char(6) not null check (pin ~ '^[0-9]{6}$'),
  qr_token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default public.app_now(),
  check (valid_from < valid_to),
  check (
    (kind = 'BOOKING' and entry_id is not null and series_id is null)
    or (kind = 'SERIES' and series_id is not null and entry_id is null)
    or (kind = 'SERVICE' and entry_id is null and series_id is null)
  ),
  -- Ten sam PIN nie może działać jednocześnie dwa razy na tym samym obiekcie.
  constraint pin_unique_in_time exclude using gist (
    facility_id with =, pin with =, tstzrange(valid_from, valid_to) with &&
  ) where (revoked_at is null)
);
create index access_credentials_entry_idx on public.access_credentials (entry_id);
create index access_credentials_series_idx on public.access_credentials (series_id);

-- ───────────────────────── zdarzenia, alerty, serwis ─────────────────────────
create table public.events (
  id bigint generated always as identity primary key,
  at timestamptz not null default public.app_now(),
  facility_id uuid references public.facilities (id) on delete cascade,
  device_id uuid references public.devices (id) on delete set null,
  entry_id uuid references public.calendar_entries (id) on delete set null,
  actor_id uuid references public.profiles (id) on delete set null,
  type public.event_type not null,
  payload jsonb not null default '{}'::jsonb
);
create index events_facility_at_idx on public.events (facility_id, at desc);
create index events_device_type_at_idx on public.events (device_id, type, at desc);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  event_id bigint references public.events (id) on delete set null,
  facility_id uuid not null references public.facilities (id) on delete cascade,
  device_id uuid references public.devices (id) on delete set null,
  type public.event_type not null,
  status public.alert_status not null default 'OPEN',
  created_at timestamptz not null default public.app_now()
);
create index alerts_open_idx on public.alerts (created_at desc) where status = 'OPEN';

create table public.service_tasks (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid references public.alerts (id) on delete set null,
  facility_id uuid not null references public.facilities (id) on delete cascade,
  device_id uuid references public.devices (id) on delete set null,
  description text not null,
  status public.task_status not null default 'TODO',
  created_at timestamptz not null default public.app_now()
);

-- Powiadomienia in-app (zamiast push).
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  body text not null,
  entry_id uuid references public.calendar_entries (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default public.app_now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  payload jsonb not null default '{}'::jsonb,
  at timestamptz not null default public.app_now()
);
