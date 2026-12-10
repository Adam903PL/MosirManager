-- S1/S2: rezerwacja, kolizje, czas szkoły, limit PENDING, płatność, wygaśnięcie.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

-- Termin w strefie Lublina: najbliższy dzień tygodnia (1 = pn) + p_weeks tygodni, godzina p_hour.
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
create function pg_temp.set_clock(p_at timestamptz) returns void language sql as $$
  update public.settings set value = to_jsonb((p_at - now())::text) where key = 'demo_time_offset';
$$;

grant execute on function pg_temp.slot(int, int, int) to anon, authenticated, service_role;
grant execute on function pg_temp.login(text) to anon, authenticated, service_role;
grant execute on function pg_temp.set_clock(timestamptz) to anon, authenticated, service_role;

-- ── S1: Jan rezerwuje Orlik Husarska wt 19–20 ──
select pg_temp.login('jan@demo.pl');
select set_config('test.jan_entry', entry_id::text, true), set_config('test.jan_payment', payment_id::text, true),
       set_config('test.jan_hold', (expires_at - server_now)::text, true), set_config('test.jan_amount', amount_pln::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(2, 19), 1, 10);

select is(current_setting('test.jan_hold')::interval, interval '15 minutes', 'rezerwacja blokuje slot na 15 min');
select is(current_setting('test.jan_amount')::numeric, 80::numeric, 'cena = cena obiektu za godzinę');
select is((select status from public.calendar_entries where id = current_setting('test.jan_entry')::uuid),
          'PENDING'::public.entry_status, 'nowa rezerwacja ma status PENDING');

-- ── dwie osoby na ten sam slot ──
select pg_temp.login('ola@demo.pl');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(2, 19), 1, 5)$$,
  '23P01', 'Termin właśnie zajęty – wybierz inny.', 'drugi chętny na ten sam slot dostaje „termin zajęty”');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(2, 18), 2, 5)$$,
  '23P01', 'Termin właśnie zajęty – wybierz inny.', 'częściowo nachodząca rezerwacja też jest odrzucona');

-- ── max 2 PENDING na konto: własny stan, niezależny od wieku seeda/cron ──
reset role;
update public.payments set status = 'EXPIRED' where status = 'PENDING' and entry_id in (
  select id from public.calendar_entries where organizer_id = 'aaaaaaaa-0000-4000-8000-000000000005' and status = 'PENDING'
);
update public.calendar_entries set status = 'EXPIRED'
where organizer_id = 'aaaaaaaa-0000-4000-8000-000000000005' and status = 'PENDING';
select pg_temp.login('ola@demo.pl');
select lives_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(3, 19), 1, 5)$$,
  'pierwsza nieopłacona rezerwacja przechodzi');
select lives_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(3, 20), 1, 5)$$,
  'druga nieopłacona rezerwacja przechodzi');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(5, 20), 1, 5)$$,
  'P0001', 'Masz już 2 nieopłacone rezerwacje. Opłać je albo poczekaj, aż wygasną.', 'trzecia nieopłacona rezerwacja jest odrzucona');

-- ── walidacje ──
select pg_temp.login('jan@demo.pl');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(2, 21), 2, 5)$$,
  'P0001', 'Obiekt nie jest udostępniany w tych godzinach.', 'rezerwacja wychodząca poza okno operatora jest odrzucona');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(4, 19), 1, 31)$$,
  'P0001', 'Liczba osób musi być od 1 do 30.', 'liczba osób nie może przekroczyć pojemności');

-- ── czas szkoły bez wyjątków: nawet gdy ktoś rozszerzy okno operatora na rano ──
reset role;
update public.operator_hours set open_time = '07:00'
where facility_id = 'cccccccc-0000-4000-8000-000000000001' and weekday = 2;
select pg_temp.login('jan@demo.pl');
select throws_ok(
  $$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(2, 10), 1, 5)$$,
  'P0001', 'W tym czasie obiekt należy do szkoły.', 'RPC odrzuca rezerwację w czasie szkoły');
reset role;
select throws_ok(
  $$insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, expires_at)
    values ('cccccccc-0000-4000-8000-000000000001', 'RESERVATION',
            tstzrange(pg_temp.slot(2, 10), pg_temp.slot(2, 11)), 'PAID', 'aaaaaaaa-0000-4000-8000-000000000004', 5, null)$$,
  '23P01', null, 'baza odrzuca rezerwację w czasie szkoły nawet z pominięciem RPC');

-- ── płatność: tylko service_role (webhook), idempotentnie ──
select pg_temp.login('jan@demo.pl');
select throws_ok(
  $$select * from public.confirm_payment(current_setting('test.jan_payment')::uuid, 'tx_hack')$$,
  '42501', null, 'użytkownik nie może sam potwierdzić płatności');
select throws_ok(
  $$select public.issue_credential('cccccccc-0000-4000-8000-000000000001', 'SERVICE', null, now(), now() + interval '1 hour')$$,
  '42501', null, 'użytkownik nie może sam wygenerować kodu dostępu');
reset role;
set local role service_role;
select is((select payment_status from public.confirm_payment(current_setting('test.jan_payment')::uuid, 'tx_test_1')),
          'PAID'::public.payment_status, 'webhook potwierdza płatność');
select is((select payment_status from public.confirm_payment(current_setting('test.jan_payment')::uuid, 'tx_test_1')),
          'PAID'::public.payment_status, 'powtórzony webhook jest idempotentny');
reset role;
select is((select count(*) from public.access_credentials
           where entry_id = current_setting('test.jan_entry')::uuid and pin ~ '^[0-9]{6}$'
             and valid_from = pg_temp.slot(2, 19) - interval '10 minutes' and valid_to = pg_temp.slot(2, 20)),
          1::bigint, 'po płatności powstaje dokładnie jeden kod, ważny od 10 min przed startem');

-- ── S2: porzucona płatność ──
select pg_temp.login('klub.siatka@demo.pl');
select set_config('test.klub_entry', entry_id::text, true), set_config('test.klub_payment', payment_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.slot(4, 20), 1, 12);
reset role;
select pg_temp.set_clock(now() + interval '16 minutes');
select public.expire_pending();
select results_eq(
  $$select e.status::text, p.status::text from public.calendar_entries e join public.payments p on p.entry_id = e.id
    where e.id = current_setting('test.klub_entry')::uuid$$,
  $$values ('EXPIRED', 'EXPIRED')$$, 'po 15 min bez płatności rezerwacja i płatność wygasają');
select pg_temp.login('jan@demo.pl');
select is((select count(*) from public.get_availability('cccccccc-0000-4000-8000-000000000001',
            pg_temp.slot(4, 20), pg_temp.slot(4, 21)) where slot_start = pg_temp.slot(4, 20)),
          1::bigint, 'wygasły slot wraca do puli');
reset role;
set local role service_role;
select is((select payment_status from public.confirm_payment(current_setting('test.klub_payment')::uuid, 'tx_late')),
          'REFUNDED'::public.payment_status, 'płatność po wygaśnięciu jest zwracana, bez kodu');

select * from finish();
rollback;
