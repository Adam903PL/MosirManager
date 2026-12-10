-- S8: automatyka światła. LIGHT_ON na start opłaconej rezerwacji, LIGHT_OFF 5 min po jej końcu.
-- Stan światła = ostatnie zdarzenie LIGHT_ON/LIGHT_OFF urządzenia z at <= app_now() (bez nowej kolumny).
-- Rezerwacje jedna po drugiej: światło nie gaśnie między nimi, bo OFF czeka, aż przez 5 min nie trwa żadna.

create function public.run_light_automation()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_on int;
  v_off int;
begin
  -- Jedno przebieg naraz; równoległe wywołanie pomija automatykę, bo zrobi ją ten pierwszy.
  if not pg_try_advisory_xact_lock(hashtextextended('light-automation', 0)) then
    return 0;
  end if;

  insert into public.events (facility_id, device_id, entry_id, type, at, payload)
  select e.facility_id, d.id, e.id, 'LIGHT_ON', v_now,
         jsonb_build_object('auto', true, 'off_after', upper(e.period) + interval '5 minutes')
  from public.calendar_entries e
  join public.devices d on d.facility_id = e.facility_id and d.kind = 'LIGHT'
  where e.kind = 'RESERVATION' and e.status = 'PAID' and e.period @> v_now
    and not exists (
      select 1 from public.events x where x.entry_id = e.id and x.device_id = d.id and x.type = 'LIGHT_ON'
    );
  get diagnostics v_on = row_count;

  insert into public.events (facility_id, device_id, entry_id, type, at, payload)
  select d.facility_id, d.id, last.entry_id, 'LIGHT_OFF', v_now, jsonb_build_object('auto', true)
  from public.devices d
  cross join lateral (
    select x.type, x.entry_id from public.events x
    where x.device_id = d.id and x.type in ('LIGHT_ON', 'LIGHT_OFF') and x.at <= v_now
    order by x.at desc, x.id desc
    limit 1
  ) last
  where d.kind = 'LIGHT' and last.type = 'LIGHT_ON'
    and not exists (
      select 1 from public.calendar_entries e
      where e.facility_id = d.facility_id and e.kind = 'RESERVATION' and e.status = 'PAID'
        and e.period && tstzrange(v_now - interval '5 minutes', v_now, '[]')
    );
  get diagnostics v_off = row_count;

  return v_on + v_off;
end;
$$;
-- run_light_automation: tylko wewnętrznie (wołana z expire_pending).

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
  -- S8: światło idzie za rezerwacjami (ten sam rytm: cron co minutę, zegar demo, leniwe wywołania).
  perform public.run_light_automation();
  return v_count + v_refunded;
end;
$$;
