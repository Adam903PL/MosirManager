begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create function pg_temp.try_code(p_code text) returns boolean language sql as $$
  select granted from public.validate_access('dddddddd-0000-4000-8000-000000000011',
    (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000011'), p_code);
$$;
-- Zegar wynika z biletu, nie z godziny wykonania seeda.
update public.settings set value = to_jsonb(((select valid_from from public.access_credentials where pin = '482913')
  - public.app_now() + (value #>> '{}')::interval)::text) where key = 'demo_time_offset';
delete from public.events where facility_id = 'cccccccc-0000-4000-8000-000000000001';
select set_config('test.clock', public.app_now()::text, true);
-- Symulacja skoku o godzinę do przodu, pięciu prób i cofnięcia zegara.
update public.settings set value = to_jsonb(((value #>> '{}')::interval + interval '1 hour')::text)
where key = 'demo_time_offset';
select pg_temp.try_code('000000') from generate_series(1, 5);
update public.settings set value = to_jsonb(((value #>> '{}')::interval - interval '1 hour')::text)
where key = 'demo_time_offset';
select is(pg_temp.try_code('482913'), true, 'próby z przyszłości nie blokują ważnego PIN-u po cofnięciu zegara');

select pg_temp.try_code('000000') from generate_series(1, 5);
select is(pg_temp.try_code('482913'), false, 'lockout blokuje ważny PIN rezerwacji');
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '482913')),
  true, 'ważny QR BOOKING przechodzi podczas lockoutu');
select is(pg_temp.try_code('losowy-dlugi-token-ktory-nie-istnieje'), false, 'losowy QR nie przechodzi podczas lockoutu');
select is((select count(*) from public.events where type = 'OPEN_DENIED' and payload ->> 'reason' = 'locked_out'
  and facility_id = 'cccccccc-0000-4000-8000-000000000001' and at = public.app_now()),
  2::bigint, 'odrzucone próby podczas lockoutu są zapisywane i podtrzymują limit');
update public.settings set value = to_jsonb(((value #>> '{}')::interval + interval '9 minutes')::text)
where key = 'demo_time_offset';
select pg_temp.try_code('482913') from generate_series(1, 4);
select is(pg_temp.try_code('482913'), false, 'próba PIN-em pod koniec okna nadal jest blokowana');
update public.settings set value = to_jsonb(((value #>> '{}')::interval + interval '2 minutes')::text)
where key = 'demo_time_offset';
select is(pg_temp.try_code('482913'), false, 'pięć prób podczas lockoutu podtrzymuje blokadę po wygaśnięciu pierwszych prób');
-- QR nadal wymaga opłaconej rezerwacji, właściwego czasu i braku unieważnienia.
update public.access_credentials set revoked_at = public.app_now() where pin = '482913';
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '482913')),
  false, 'unieważniony QR nie omija lockoutu');
update public.access_credentials set revoked_at = null where pin = '482913';
update public.calendar_entries set status = 'TO_RESCHEDULE' where id = (select entry_id from public.access_credentials where pin = '482913');
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '482913')),
  false, 'QR nieopłaconej/odwołanej rezerwacji nie otwiera');
update public.calendar_entries set status = 'PAID' where id = (select entry_id from public.access_credentials where pin = '482913');
update public.access_credentials set valid_from = public.app_now() - interval '1 hour', valid_to = public.app_now() where pin = '482913';
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '482913')),
  false, 'wygasły QR nie otwiera podczas lockoutu');
select ok(not has_function_privilege('anon', 'public.issue_credential(uuid, public.credential_kind, uuid, timestamptz, timestamptz)', 'execute'),
  'anon nie generuje kodów');
insert into public.reservation_series (id, organizer_id, facility_id, weekdays, start_time, end_time, from_date, to_date, people_count)
values ('eeeeeeee-0000-4000-8000-000000000022', 'aaaaaaaa-0000-4000-8000-000000000004', 'cccccccc-0000-4000-8000-000000000001',
  array[6]::smallint[], '10:00', '12:00', (public.app_now() at time zone 'Europe/Warsaw')::date, (public.app_now() at time zone 'Europe/Warsaw')::date, 5);
update public.calendar_entries set series_id = 'eeeeeeee-0000-4000-8000-000000000022'
where id = (select entry_id from public.access_credentials where pin = '482913');
insert into public.access_credentials (facility_id, series_id, kind, pin, valid_from, valid_to)
values ('cccccccc-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000022', 'SERIES', '882244',
  public.app_now() - interval '1 hour', public.app_now() + interval '1 hour');
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '882244')), true,
  'ważny QR SERIES działa w lockoucie podczas opłaconego wystąpienia');
update public.calendar_entries set status = 'TO_RESCHEDULE' where series_id = 'eeeeeeee-0000-4000-8000-000000000022';
select is(pg_temp.try_code((select qr_token from public.access_credentials where pin = '882244')), false,
  'QR SERIES wymaga trwającego opłaconego wystąpienia');
select * from finish();
rollback;
