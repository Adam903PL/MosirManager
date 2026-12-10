-- S3: szkoła zmienia plan – podgląd kolizji, blokada, przestawienie rezerwacji, rozwiązanie konfliktu.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.slot(p_isodow int, p_hour int, p_weeks int default 1) returns timestamptz language sql as $$
  select (((now() at time zone 'Europe/Warsaw')::date
          + (((p_isodow - extract(isodow from (now() at time zone 'Europe/Warsaw'))::int + 6) % 7) + 1)
          + 7 * p_weeks) + make_time(p_hour, 0, 0)) at time zone 'Europe/Warsaw';
$$;
create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.slot(int, int, int) to authenticated;
grant execute on function pg_temp.login(text) to authenticated;

-- Seed: Jan ma PAID na Orlik Husarska w sobotę (+1 tydz.) 10–12; Ola PAID w środę 18–20.
select set_config('test.jan_entry', (select id::text from public.calendar_entries
  where organizer_id = 'aaaaaaaa-0000-4000-8000-000000000004' and kind = 'RESERVATION'), true);
select set_config('test.ola_entry', (select id::text from public.calendar_entries
  where organizer_id = 'aaaaaaaa-0000-4000-8000-000000000005' and status = 'PAID'), true);

-- ── uprawnienia ──
select pg_temp.login('jan@demo.pl');
select throws_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
  pg_temp.slot(6, 9), pg_temp.slot(6, 14), 'Dzień otwarty')$$, '42501', null, 'mieszkaniec nie blokuje obiektu');
select pg_temp.login('dyrektor.b@demo.pl');
select throws_ok($$select * from public.preview_school_block('cccccccc-0000-4000-8000-000000000001',
  pg_temp.slot(6, 9), pg_temp.slot(6, 14))$$, '42501', null, 'dyrektor B nie blokuje obiektów szkoły A');

-- ── podgląd kolizji ──
select pg_temp.login('dyrektor.a@demo.pl');
select results_eq(
  $$select entry_id::text, status::text from public.preview_school_block('cccccccc-0000-4000-8000-000000000001',
    pg_temp.slot(6, 9), pg_temp.slot(6, 14))$$,
  $$values (current_setting('test.jan_entry'), 'PAID')$$, 'podgląd pokazuje kolidującą rezerwację Jana');
select is((select count(*) from public.calendar_entries where id = current_setting('test.jan_entry')::uuid and status = 'PAID'),
          1::bigint, 'podgląd niczego nie zmienia');

-- ── reguła 72 h (jutro 17–19, poza lekcjami) ──
select throws_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000003',
  pg_temp.slot(5, 17, 0), pg_temp.slot(5, 19, 0), 'Apel')$$, 'P0001',
  'Zwykłą blokadę dodajesz co najmniej 72 h wcześniej. Na krótszy termin użyj blokady awaryjnej.',
  'zwykła blokada wymaga 72 h wyprzedzenia');
select lives_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000003',
  pg_temp.slot(5, 17, 0), pg_temp.slot(5, 19, 0), 'Awaria ogrzewania', true)$$,
  'blokada awaryjna działa od razu');

-- ── S3: dzień otwarty w sobotę 9–14 ──
select is((select displaced from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
            pg_temp.slot(6, 9), pg_temp.slot(6, 14), 'Dzień otwarty')),
          1, 'blokada przestawia 1 rezerwację');
select throws_ok($$select * from public.add_school_block('cccccccc-0000-4000-8000-000000000001',
  pg_temp.slot(6, 13), pg_temp.slot(6, 15), 'Turniej')$$, 'P0001',
  'W tym czasie jest już inna blokada (szkoły lub MOSiR).', 'nakładające się blokady są odrzucane');
reset role;
select is((select status from public.calendar_entries where id = current_setting('test.jan_entry')::uuid),
          'TO_RESCHEDULE'::public.entry_status, 'rezerwacja Jana czeka na zmianę terminu');
select is((select count(*) from public.access_credentials
           where entry_id = current_setting('test.jan_entry')::uuid and revoked_at is null), 0::bigint,
          'kod Jana jest unieważniony');
select is((select count(*) from public.events where entry_id = current_setting('test.jan_entry')::uuid and type = 'BLOCK_CONFLICT'),
          1::bigint, 'kolizja trafia do logu zdarzeń');

select pg_temp.login('jan@demo.pl');
select ok((select body from public.notifications where entry_id = current_setting('test.jan_entry')::uuid) like '%Dzień otwarty%',
          'Jan dostaje powiadomienie z powodem');
select throws_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(6, 10), 1, 5)$$,
  'P0001', 'W tym czasie obiekt należy do szkoły.', 'zablokowane sloty znikają z oferty');

-- ── rozwiązanie konfliktu ──
select pg_temp.login('ola@demo.pl');
select throws_ok($$select public.resolve_conflict(current_setting('test.jan_entry')::uuid, pg_temp.slot(6, 15))$$,
  '42501', null, 'cudzej rezerwacji nie da się przenieść');
select pg_temp.login('jan@demo.pl');
select is(public.resolve_conflict(current_setting('test.jan_entry')::uuid, pg_temp.slot(6, 15)), 'PAID'::public.entry_status,
          'Jan przenosi rezerwację na 15:00');
reset role;
select is((select count(*) from public.access_credentials
           where entry_id = current_setting('test.jan_entry')::uuid and revoked_at is null
             and valid_from = pg_temp.slot(6, 15) - interval '10 minutes' and valid_to = pg_temp.slot(6, 17)),
          1::bigint, 'po przeniesieniu jest nowy kod na nowy termin (2 h jak wcześniej)');

-- ── blokada MOSiR + zwrot ──
select pg_temp.login('mosir@demo.pl');
select throws_ok($$select * from public.add_operator_block('cccccccc-0000-4000-8000-000000000001',
  pg_temp.slot(3, 12, 0), pg_temp.slot(3, 17, 0), 'Serwis nawierzchni')$$, 'P0001',
  'Blokada MOSiR nie może wchodzić w czas szkoły.', 'blokada MOSiR nie wchodzi w czas szkoły');
select is((select displaced from public.add_operator_block('cccccccc-0000-4000-8000-000000000001',
            pg_temp.slot(3, 18, 0), pg_temp.slot(3, 19, 0), 'Serwis oświetlenia')), 1, 'blokada MOSiR przestawia rezerwację Oli');
select pg_temp.login('ola@demo.pl');
select public.resolve_conflict(current_setting('test.ola_entry')::uuid);
reset role;
select results_eq(
  $$select e.status::text, p.status::text from public.calendar_entries e join public.payments p on p.entry_id = e.id
    where e.id = current_setting('test.ola_entry')::uuid$$,
  $$values ('REFUNDED', 'REFUNDED')$$, 'Ola wybiera zwrot pieniędzy');

-- Blokada wstecz nie przestawia rozegranych rezerwacji (brak zwrotu za grę)
reset role;
update public.settings set value = to_jsonb((pg_temp.slot(4, 21, 0) - now())::text) where key = 'demo_time_offset';
select pg_temp.login('dyrektor.a@demo.pl');
select is((select displaced from public.add_school_block('cccccccc-0000-4000-8000-000000000003',
            pg_temp.slot(4, 17, 0), pg_temp.slot(4, 22, 0), 'Awaria po meczu', true)),
          0, 'blokada awaryjna z początkiem w przeszłości nie przestawia rozegranej rezerwacji');

select * from finish();
rollback;
