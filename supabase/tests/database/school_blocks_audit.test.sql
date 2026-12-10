begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
-- Własny poniedziałek i szkolny harmonogram; brak zależności od dat seeda.
select set_config('test.start', ((date_trunc('week', public.app_now() at time zone 'Europe/Warsaw')::date + 14 + time '07:00') at time zone 'Europe/Warsaw')::text, true);
delete from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000001';
insert into public.calendar_entries (id, facility_id, kind, period, status, reason) values
  ('eeeeeeee-0000-4000-8000-000000000011', 'cccccccc-0000-4000-8000-000000000001', 'SCHOOL_BLOCK',
   tstzrange(current_setting('test.start')::timestamptz + interval '30 minutes', current_setting('test.start')::timestamptz + interval '9 hours', '[)'), 'ACTIVE', 'Lekcje'),
  ('eeeeeeee-0000-4000-8000-000000000012', 'cccccccc-0000-4000-8000-000000000001', 'SCHOOL_BLOCK',
   tstzrange(current_setting('test.start')::timestamptz + interval '12 hours', current_setting('test.start')::timestamptz + interval '14 hours', '[)'), 'ACTIVE', 'Apel');
select pg_temp.login('dyrektor.a@demo.pl');
select is((select count(*) from public.preview_school_block('cccccccc-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz, current_setting('test.start')::timestamptz + interval '13 hours')), 0::bigint, 'podgląd pokazuje wyłącznie rezerwacje');
-- Remont 7:00–20:00 na planie lekcji 7:30–16:00 i apelu 19:00–21:00 wypełnia tylko luki.
select set_config('test.block', block_id::text, true) from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz, current_setting('test.start')::timestamptz + interval '13 hours', 'Remont');
select results_eq($$select lower(period), upper(period), reason from public.calendar_entries
    where facility_id = 'cccccccc-0000-4000-8000-000000000001' and kind = 'SCHOOL_BLOCK' and status = 'ACTIVE' order by lower(period)$$,
  $$values (current_setting('test.start')::timestamptz, current_setting('test.start')::timestamptz + interval '30 minutes', 'Remont'::text),
           (current_setting('test.start')::timestamptz + interval '30 minutes', current_setting('test.start')::timestamptz + interval '9 hours', 'Lekcje'::text),
           (current_setting('test.start')::timestamptz + interval '9 hours', current_setting('test.start')::timestamptz + interval '12 hours', 'Remont'::text),
           (current_setting('test.start')::timestamptz + interval '12 hours', current_setting('test.start')::timestamptz + interval '14 hours', 'Apel'::text)$$,
  'blokada całego dnia wypełnia tylko luki w czasie szkoły');
select is((select count(*) from public.calendar_entries where id in ('eeeeeeee-0000-4000-8000-000000000011', 'eeeeeeee-0000-4000-8000-000000000012')
  and status = 'ACTIVE'), 2::bigint, 'plan lekcji pod remontem zostaje aktywny');
select throws_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000001', current_setting('test.start')::timestamptz + interval '1 hour', current_setting('test.start')::timestamptz + interval '2 hours', 'Kółko')$$,
  'P0001', 'W tym czasie obiekt już należy do szkoły.', 'blokada w całości w czasie szkoły ma czytelny błąd');
select pg_temp.login('dyrektor.b@demo.pl');
select throws_ok($$select public.remove_school_block(current_setting('test.block')::uuid)$$, '42501', null, 'dyrektor B nie zdejmie blokady szkoły A');
select pg_temp.login('jan@demo.pl');
select throws_ok($$select public.remove_school_block(current_setting('test.block')::uuid)$$, '42501', null, 'mieszkaniec nie zdejmie blokady');
select pg_temp.login('dyrektor.a@demo.pl');
select lives_ok($$select public.remove_school_block(current_setting('test.block')::uuid)$$, 'dyrektor A zdejmuje własną blokadę');
select is((select count(*) from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000001' and reason = 'Remont' and status = 'CANCELLED'),
  2::bigint, 'zdjęcie blokady zdejmuje obie jej części');
select is((select count(*) from public.calendar_entries where id in ('eeeeeeee-0000-4000-8000-000000000011', 'eeeeeeee-0000-4000-8000-000000000012')
  and status = 'ACTIVE'), 2::bigint, 'po zdjęciu remontu plan lekcji nadal obowiązuje');
reset role;
select is((select count(*) from public.audit_log where action = 'remove_school_block' and target_id = current_setting('test.block')),
  1::bigint, 'zdjęcie blokady dyrektora trafia do audytu');
select pg_temp.login('dyrektor.a@demo.pl');
select throws_ok($$select public.remove_school_block('eeeeeeee-0000-4000-8000-000000000011')$$,
  'P0001', 'Stałego planu lekcji nie zdejmujesz tutaj – to część harmonogramu szkoły.', 'stałego planu lekcji nie da się zdjąć');
select pg_temp.login('mosir@demo.pl');
select set_config('test.school', block_id::text, true) from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz + interval '15 hours', current_setting('test.start')::timestamptz + interval '16 hours', 'Zawody');
select set_config('test.operator', block_id::text, true) from public.add_operator_block('cccccccc-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz + interval '10 hours', current_setting('test.start')::timestamptz + interval '11 hours', 'Serwis');
select throws_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
  current_setting('test.start')::timestamptz + interval '9 hours', current_setting('test.start')::timestamptz + interval '13 hours', 'Remont')$$,
  'P0001', 'W tym czasie jest już inna blokada (szkoły lub MOSiR).', 'blokada szkoły nie wchodzi na blokadę operatora');
select is((select count(*) from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000001' and reason = 'Remont' and status = 'ACTIVE'),
  0::bigint, 'odrzucona blokada nie zostawia części');
select throws_ok($$select public.remove_school_block(current_setting('test.operator')::uuid)$$, 'P0001', null, 'RPC nie zdejmuje blokad operatora');
select lives_ok($$select public.remove_school_block(current_setting('test.school')::uuid)$$, 'MOSiR może zdjąć blok szkoły');
reset role;
insert into public.calendar_entries (id, facility_id, kind, period, status, reason, created_by) values
  ('eeeeeeee-0000-4000-8000-000000000013', 'cccccccc-0000-4000-8000-000000000001', 'SCHOOL_BLOCK',
   tstzrange(public.app_now() - interval '1 hour', public.app_now(), '[)'), 'ACTIVE', 'Zakończony',
   (select id from auth.users where email = 'dyrektor.a@demo.pl'));
select pg_temp.login('dyrektor.a@demo.pl');
select throws_ok($$select public.remove_school_block('eeeeeeee-0000-4000-8000-000000000013')$$, 'P0001', 'Nie można zdjąć zakończonej blokady.', 'zakończonego bloku nie można zdjąć');
select throws_ok($$select public.remove_school_block(current_setting('test.block')::uuid)$$, 'P0001', null, 'anulowanego bloku nie można zdjąć drugi raz');
select throws_ok($$select public.remove_school_block('eeeeeeee-0000-4000-8000-000000000099')$$, 'P0002', null, 'brak bloku ma czytelny błąd');
select ok(not has_function_privilege('anon', 'public.remove_school_block(uuid)', 'execute'), 'anon nie wywoła zdejmowania bloku');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc where oid = 'public.remove_school_block(uuid)'::regprocedure), 'RPC ma security definer i pusty search_path');
select * from finish();
rollback;
