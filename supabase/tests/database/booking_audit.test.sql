begin;
create extension if not exists pgtap with schema extensions;
select plan(14);
create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
select set_config('test.start', (((public.app_now() at time zone 'Europe/Warsaw')::date + 7 + time '18:00') at time zone 'Europe/Warsaw')::text, true);
-- Własne dane: żadnej zależności od PENDING z seeda.
delete from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000002' and kind = 'RESERVATION';
insert into public.calendar_entries (id, facility_id, kind, period, status, organizer_id, people_count)
values ('eeeeeeee-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000002', 'RESERVATION',
  tstzrange(current_setting('test.start')::timestamptz, current_setting('test.start')::timestamptz + interval '1 hour', '[)'),
  'TO_RESCHEDULE', 'aaaaaaaa-0000-4000-8000-000000000004', 5);
insert into public.payments (entry_id, amount_pln, status) values ('eeeeeeee-0000-4000-8000-000000000001', 80, 'PAID');
insert into public.access_credentials (facility_id, entry_id, kind, pin, valid_from, valid_to, revoked_at)
values ('cccccccc-0000-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000001', 'BOOKING', '993311',
  current_setting('test.start')::timestamptz - interval '10 minutes', current_setting('test.start')::timestamptz + interval '1 hour', public.app_now());

select pg_temp.login('jan@demo.pl');
select throws_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
  current_setting('test.start')::timestamptz + interval '28 days', 1, 5)$$, 'P0001',
  'Rezerwować można najwyżej 21 dni do przodu.', 'nowa rezerwacja poza horyzontem jest odrzucona');
select throws_ok($$select public.resolve_conflict('eeeeeeee-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz + interval '28 days')$$, 'P0001',
  'Rezerwować można najwyżej 21 dni do przodu.', 'przeniesienie nie omija horyzontu');
select is((select count(*) from public.get_availability('cccccccc-0000-4000-8000-000000000002',
  current_setting('test.start')::timestamptz + interval '28 days 2 hours', current_setting('test.start')::timestamptz + interval '28 days 3 hours')),
  0::bigint, 'dostępność nie oferuje terminów poza horyzontem');

reset role;
-- Dokładna granica 21 dni (ten sam lokalny wieczór, pełna godzina).
update public.settings set value = to_jsonb(((current_setting('test.start')::timestamptz - interval '14 days')
  - public.app_now() + (value #>> '{}')::interval)::text) where key = 'demo_time_offset';
select pg_temp.login('jan@demo.pl');
select lives_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
  current_setting('test.start')::timestamptz + interval '7 days', 1, 5)$$, 'start dokładnie za 21 dni jest dozwolony');
select throws_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
  current_setting('test.start')::timestamptz + interval '7 days 1 hour', 1, 5)$$, 'P0001',
  'Rezerwować można najwyżej 21 dni do przodu.', 'godzina za granicą horyzontu jest odrzucona');
reset role;
update public.settings set value = to_jsonb(((current_setting('test.start')::timestamptz - interval '1 second')
  - public.app_now() + (value #>> '{}')::interval)::text) where key = 'demo_time_offset';
select public.expire_pending();
select is((select status from public.calendar_entries where id = 'eeeeeeee-0000-4000-8000-000000000001'),
  'TO_RESCHEDULE'::public.entry_status, 'przed początkiem można jeszcze zmienić termin');
update public.settings set value = to_jsonb(((value #>> '{}')::interval + interval '1 second')::text) where key = 'demo_time_offset';
select pg_temp.login('jan@demo.pl');
-- Odczyt dostępności także uruchamia leniwe zwroty.
select throws_ok($$select public.resolve_conflict('eeeeeeee-0000-4000-8000-000000000001', public.app_now() + interval '1 day')$$,
  'P0001', 'Ta rezerwacja nie czeka na zmianę terminu.', 'przeniesienie odświeża status po leniwym wygaszeniu');
select * from public.get_availability('cccccccc-0000-4000-8000-000000000002', public.app_now(), public.app_now() + interval '1 hour');
select results_eq($$select e.status::text, p.status::text from public.calendar_entries e join public.payments p on p.entry_id = e.id
  where e.id = 'eeeeeeee-0000-4000-8000-000000000001'$$, $$values ('REFUNDED', 'REFUNDED')$$,
  'w chwili początku nierozwiązany konflikt otrzymuje automatyczny zwrot');
select is((select count(*) from public.notifications where entry_id = 'eeeeeeee-0000-4000-8000-000000000001'
  and body like 'Zwróciliśmy pieniądze%'), 1::bigint, 'organizator dostaje powiadomienie o zwrocie');
select public.expire_pending();
select is((select count(*) from public.notifications where entry_id = 'eeeeeeee-0000-4000-8000-000000000001'
  and body like 'Zwróciliśmy pieniądze%'), 1::bigint, 'kolejne wygaszenie nie powiela zwrotu ani powiadomienia');
select throws_ok($$select public.resolve_conflict('eeeeeeee-0000-4000-8000-000000000001', public.app_now() + interval '1 day')$$,
  'P0001', 'Ta rezerwacja nie czeka na zmianę terminu.', 'zwróconej rezerwacji nie można reaktywować');
select is((select count(*) from public.access_credentials where entry_id = 'eeeeeeee-0000-4000-8000-000000000001' and revoked_at is null),
  0::bigint, 'po zwrocie nie ma aktywnego kodu');
select ok(not has_function_privilege('anon', 'public.expire_pending()', 'execute'), 'anon nie wywołuje wygaszania');
select ok(not has_function_privilege('authenticated', 'public.assert_bookable(uuid, timestamptz, timestamptz)', 'execute'), 'walidator pozostaje wewnętrzny');
select * from finish();
rollback;
