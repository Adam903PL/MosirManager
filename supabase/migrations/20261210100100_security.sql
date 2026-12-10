-- MosirManager – role, RLS i granty.
-- Zasada: klient (anon/authenticated) tylko CZYTA przez RLS. Każdy zapis idzie przez funkcje RPC
-- (security definer), które same sprawdzają rolę. Wyjątki: profiles.display_name, notifications.read_at.

-- ───────────────────────── helpery ról ─────────────────────────
create function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin' and p.blocked_at is null
  );
$$;

create function public.is_school_admin(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.school_admins sa
    join public.profiles p on p.id = sa.user_id
    where sa.user_id = auth.uid() and sa.school_id = p_school_id and p.blocked_at is null
  );
$$;

create function public.is_facility_admin(p_facility_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.facilities f
    where f.id = p_facility_id and public.is_school_admin(f.school_id)
  );
$$;

-- ───────────────────────── profil dla nowego konta ─────────────────────────
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── granty ─────────────────────────
-- Nowe tabele i funkcje w public NIE dostają automatycznie uprawnień dla klientów.
-- Każda nowa funkcja RPC musi mieć jawne `grant execute ... to <rola>`.
alter default privileges for role postgres in schema public
  revoke insert, update, delete, truncate on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from public, anon, authenticated;

revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function public.app_now() to anon, authenticated;
grant execute on function public.is_super_admin() to authenticated;
grant execute on function public.is_school_admin(uuid) to authenticated;
grant execute on function public.is_facility_admin(uuid) to authenticated;

grant update (display_name) on public.profiles to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ───────────────────────── RLS ─────────────────────────
alter table public.settings enable row level security;
alter table public.profiles enable row level security;
alter table public.schools enable row level security;
alter table public.school_admins enable row level security;
alter table public.admin_invitations enable row level security;
alter table public.facilities enable row level security;
alter table public.operator_hours enable row level security;
alter table public.devices enable row level security;
alter table public.device_secrets enable row level security;
alter table public.access_paths enable row level security;
alter table public.reservation_series enable row level security;
alter table public.calendar_entries enable row level security;
alter table public.payments enable row level security;
alter table public.access_credentials enable row level security;
alter table public.events enable row level security;
alter table public.alerts enable row level security;
alter table public.service_tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

-- device_secrets: celowo brak polityk – czyta tylko service_role i funkcje security definer.

-- dane publiczne dla zalogowanych: oferta obiektów
create policy "settings: read" on public.settings for select to authenticated using (true);
create policy "schools: read" on public.schools for select to authenticated using (true);
create policy "facilities: read" on public.facilities for select to authenticated using (true);
create policy "operator_hours: read" on public.operator_hours for select to authenticated using (true);
create policy "devices: read" on public.devices for select to authenticated using (true);
create policy "access_paths: read" on public.access_paths for select to authenticated using (true);

-- ludzie
create policy "profiles: read own or super admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "school_admins: read own or super admin" on public.school_admins for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));

create policy "admin_invitations: super admin" on public.admin_invitations for select to authenticated
  using ((select public.is_super_admin()));

-- kalendarz: blokady widzą wszyscy zalogowani (brak danych osobowych),
-- rezerwacje – organizator, admin szkoły obiektu i MOSiR
create policy "calendar_entries: read" on public.calendar_entries for select to authenticated
  using (
    kind <> 'RESERVATION'
    or organizer_id = (select auth.uid())
    or (select public.is_super_admin())
    or public.is_facility_admin(facility_id)
  );

create policy "reservation_series: read" on public.reservation_series for select to authenticated
  using (
    organizer_id = (select auth.uid())
    or (select public.is_super_admin())
    or public.is_facility_admin(facility_id)
  );

-- pieniądze i kody: tylko właściciel rezerwacji i MOSiR
create policy "payments: read" on public.payments for select to authenticated
  using (
    (select public.is_super_admin())
    or exists (select 1 from public.calendar_entries e
               where e.id = payments.entry_id and e.organizer_id = (select auth.uid()))
    or exists (select 1 from public.reservation_series s
               where s.id = payments.series_id and s.organizer_id = (select auth.uid()))
  );

create policy "access_credentials: read" on public.access_credentials for select to authenticated
  using (
    (select public.is_super_admin())
    or exists (select 1 from public.calendar_entries e
               where e.id = access_credentials.entry_id and e.organizer_id = (select auth.uid()))
    or exists (select 1 from public.reservation_series s
               where s.id = access_credentials.series_id and s.organizer_id = (select auth.uid()))
  );

-- operacje: MOSiR wszystko, szkoła – zdarzenia swoich obiektów
create policy "events: read" on public.events for select to authenticated
  using ((select public.is_super_admin()) or public.is_facility_admin(facility_id));
create policy "alerts: super admin" on public.alerts for select to authenticated
  using ((select public.is_super_admin()));
create policy "service_tasks: super admin" on public.service_tasks for select to authenticated
  using ((select public.is_super_admin()));
create policy "audit_log: super admin" on public.audit_log for select to authenticated
  using ((select public.is_super_admin()));

create policy "notifications: read own" on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy "notifications: mark own as read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
