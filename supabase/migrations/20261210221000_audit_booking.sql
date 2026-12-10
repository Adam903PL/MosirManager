-- Nierozwiązana kolizja nie może zatrzymywać pieniędzy bez końca.
create or replace function public.expire_pending()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
  v_refunded int;
  v_now timestamptz := public.app_now();
begin
  -- Cron i wewnętrzne operacje serwera działają bez użytkownika.
  if auth.uid() is null and session_user not in ('postgres', 'supabase_admin')
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;

  with expired as (
    update public.calendar_entries e set status = 'EXPIRED'
    where e.status = 'PENDING' and e.expires_at <= v_now
    returning e.id
  ), expired_payments as (
    update public.payments p set status = 'EXPIRED'
    from expired where p.entry_id = expired.id and p.status = 'PENDING'
    returning p.id
  )
  select count(*) into v_count from expired;

  -- UPDATE blokuje wiersze i ponownie sprawdza status po oczekiwaniu na inną transakcję.
  -- Tylko rzeczywista zmiana TO_RESCHEDULE → REFUNDED wysyła powiadomienie.
  with refunded as (
    update public.calendar_entries e set status = 'REFUNDED'
    where e.kind = 'RESERVATION' and e.status = 'TO_RESCHEDULE' and lower(e.period) <= v_now
    returning e.id, e.organizer_id, e.facility_id
  ), refunded_payments as (
    update public.payments p set status = 'REFUNDED'
    from refunded where p.entry_id = refunded.id and p.status = 'PAID'
    returning p.id
  ), revoked as (
    update public.access_credentials c set revoked_at = v_now
    from refunded where c.entry_id = refunded.id and c.revoked_at is null
    returning c.id
  ), notified as (
    insert into public.notifications (user_id, title, body, entry_id)
    select r.organizer_id, 'Zwrot za rezerwację',
      'Zwróciliśmy pieniądze za rezerwację obiektu ' || f.name || '. Nie wybrano nowego terminu przed rozpoczęciem rezerwacji.', r.id
    from refunded r join public.facilities f on f.id = r.facility_id
    returning id
  )
  select count(*) into v_refunded from refunded;
  return v_count + v_refunded;
end;
$$;
revoke execute on function public.expire_pending() from public, anon, authenticated;
grant execute on function public.expire_pending() to authenticated, service_role;

-- Wspólny horyzont dla nowych rezerwacji, przeniesień i oferowanej dostępności.
create or replace function public.assert_bookable(p_facility_id uuid, p_start timestamptz, p_end timestamptz)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_local_start timestamp := p_start at time zone 'Europe/Warsaw';
  v_local_end timestamp := p_end at time zone 'Europe/Warsaw';
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if p_start > public.app_now() + interval '21 days' then
    raise exception 'Rezerwować można najwyżej 21 dni do przodu.' using errcode = 'P0001';
  end if;
  if date_trunc('hour', v_local_start) <> v_local_start then
    raise exception 'Rezerwacja zaczyna się o pełnej godzinie.' using errcode = 'P0001';
  end if;
  if p_start < public.app_now() then
    raise exception 'Nie można rezerwować w przeszłości.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.operator_hours oh
    where oh.facility_id = p_facility_id
      and oh.weekday = extract(isodow from v_local_start)
      and v_local_end::date = v_local_start::date
      and v_local_start::time >= oh.open_time
      and v_local_end::time <= oh.close_time
  ) then
    raise exception 'Obiekt nie jest udostępniany w tych godzinach.' using errcode = 'P0001';
  end if;
  -- Czytelny komunikat; twardą gwarancję daje i tak constraint no_overlap.
  if exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'SCHOOL_BLOCK' and e.status = 'ACTIVE'
      and e.period && tstzrange(p_start, p_end, '[)')
  ) then
    raise exception 'W tym czasie obiekt należy do szkoły.' using errcode = 'P0001';
  end if;
end;
$$;


create or replace function public.get_availability(p_facility_id uuid, p_from timestamptz, p_to timestamptz)
returns table (slot_start timestamptz, slot_end timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if p_to <= p_from or p_to - p_from > interval '31 days' then
    raise exception 'Zakres dat musi mieć od 1 minuty do 31 dni.' using errcode = 'P0001';
  end if;

  perform public.expire_pending();

  return query
  select s.slot_start, s.slot_start + interval '1 hour'
  from generate_series(
         (p_from at time zone 'Europe/Warsaw')::date,
         (p_to at time zone 'Europe/Warsaw')::date,
         interval '1 day'
       ) as d (day)
  join public.operator_hours oh
    on oh.facility_id = p_facility_id and oh.weekday = extract(isodow from d.day)
  cross join lateral generate_series(
         d.day::date + oh.open_time,
         d.day::date + oh.close_time - interval '1 hour',
         interval '1 hour'
       ) as h (local_start)
  cross join lateral (select h.local_start at time zone 'Europe/Warsaw' as slot_start) as s
  where s.slot_start >= p_from
    and s.slot_start < p_to
    and s.slot_start >= public.app_now()
    and s.slot_start <= public.app_now() + interval '21 days'
    and not exists (
      select 1 from public.calendar_entries e
      where e.facility_id = p_facility_id
        and e.status in ('ACTIVE', 'PENDING', 'PAID')
        and e.period && tstzrange(s.slot_start, s.slot_start + interval '1 hour', '[)')
    )
  order by s.slot_start;
end;
$$;


create or replace function public.resolve_conflict(p_entry_id uuid, p_new_start timestamptz default null)
returns public.entry_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.calendar_entries;
  v_new_period tstzrange;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  select * into v_entry from public.calendar_entries e where e.id = p_entry_id for update;
  if not found or v_entry.kind <> 'RESERVATION' then
    raise exception 'Nie ma takiej rezerwacji.' using errcode = 'P0002';
  end if;
  if v_entry.organizer_id is distinct from v_uid and not public.is_super_admin() then
    raise exception 'To nie jest Twoja rezerwacja.' using errcode = '42501';
  end if;
  perform public.expire_pending();
  -- Wygaszenie mogło właśnie zwrócić tę rezerwację; nie używamy starego statusu.
  select * into v_entry from public.calendar_entries e where e.id = p_entry_id;
  if v_entry.status <> 'TO_RESCHEDULE' then
    raise exception 'Ta rezerwacja nie czeka na zmianę terminu.' using errcode = 'P0001';
  end if;

  if p_new_start is null then
    update public.calendar_entries set status = 'REFUNDED' where id = v_entry.id;
    update public.payments set status = 'REFUNDED' where entry_id = v_entry.id and status = 'PAID';
    return 'REFUNDED';
  end if;

  -- Zwrot zawsze możliwy; nowy termin (i nowy kod) tylko dla niezablokowanego konta.
  if exists (select 1 from public.profiles p where p.id = v_uid and p.blocked_at is not null)
     and not public.is_super_admin() then
    raise exception 'Konto jest zablokowane.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_entry.facility_id::text, 0));

  v_new_period := tstzrange(p_new_start, p_new_start + (upper(v_entry.period) - lower(v_entry.period)), '[)');
  perform public.assert_bookable(v_entry.facility_id, lower(v_new_period), upper(v_new_period));

  begin
    update public.calendar_entries set period = v_new_period, status = 'PAID' where id = v_entry.id;
  exception when exclusion_violation then
    raise exception 'Termin właśnie zajęty – wybierz inny.' using errcode = '23P01';
  end;

  perform public.issue_credential(
    v_entry.facility_id, 'BOOKING', v_entry.id,
    lower(v_new_period) - interval '10 minutes', upper(v_new_period)
  );
  return 'PAID';
end;
$$;

revoke execute on function public.assert_bookable(uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.get_availability(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.get_availability(uuid, timestamptz, timestamptz) to authenticated;
revoke execute on function public.resolve_conflict(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.resolve_conflict(uuid, timestamptz) to authenticated;
