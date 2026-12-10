-- S1/S6: kody dostępu na zamkach, ścieżka wejścia, okno ważności, brute force.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.slot(p_isodow int, p_hour int, p_minute int default 0, p_weeks int default 1) returns timestamptz language sql as $$
  select (((now() at time zone 'Europe/Warsaw')::date
          + (((p_isodow - extract(isodow from (now() at time zone 'Europe/Warsaw'))::int + 6) % 7) + 1)
          + 7 * p_weeks) + make_time(p_hour, p_minute, 0)) at time zone 'Europe/Warsaw';
$$;
create function pg_temp.set_clock(p_at timestamptz) returns void language sql as $$
  update public.settings set value = to_jsonb((p_at - now())::text) where key = 'demo_time_offset';
$$;
-- Symulowane urządzenie: zna swój sekret i wysyła kod.
create function pg_temp.try_code(p_device uuid, p_code text) returns text language sql as $$
  select case when v.granted then 'OPEN' else v.reason end
  from public.validate_access(p_device, (select secret from public.device_secrets where device_id = p_device), p_code) v;
$$;

grant execute on function pg_temp.slot(int, int, int, int) to anon, authenticated, service_role;
grant execute on function pg_temp.set_clock(timestamptz) to anon, authenticated, service_role;
grant execute on function pg_temp.try_code(uuid, text) to anon, authenticated, service_role;

-- Seed: Jan ma PIN 482913 na Orlik Husarska, sobota 10–12 (kod działa od 9:50).
-- Każdy nieważny kod dostaje ten sam komunikat – zamek nie zdradza, czy PIN istnieje.
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000011', '482913'),
          'Nieprawidłowy kod.', 'kod przed terminem nie otwiera bramy');
select is((select payload ->> 'reason' from public.events
           where device_id = 'dddddddd-0000-4000-8000-000000000011' order by id desc limit 1),
          'outside_window', 'dyspozytor widzi w logu, że kod istnieje, ale jest poza oknem');

select pg_temp.set_clock(pg_temp.slot(6, 9, 45));
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000011', '482913'),
          'Nieprawidłowy kod.', '15 min przed startem kod jeszcze nie działa');

select pg_temp.set_clock(pg_temp.slot(6, 9, 55));
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000011', '482913'),
          'OPEN', '10 min przed startem PIN otwiera bramę');
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000012', '482913'),
          'OPEN', 'ten sam PIN otwiera zaplecze (ścieżka obiektu)');
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000011',
            (select qr_token from public.access_credentials where pin = '482913')),
          'OPEN', 'token QR działa jak PIN');
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000013', '482913'),
          'To urządzenie nie przyjmuje kodów.', 'oświetlenie nie jest na ścieżce wejścia');
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000021', '482913'),
          'Nieprawidłowy kod.', 'kod nie otwiera innego obiektu');
select is((select count(*) from public.events
           where device_id = 'dddddddd-0000-4000-8000-000000000011' and type = 'OPEN_OK' and at = public.app_now()),
          2::bigint, 'każde otwarcie trafia do logu zdarzeń');

-- S6: 5 nieudanych prób w 10 min na obiekcie → alert + lockout (liczone na cały obiekt, nie na drzwi)
select pg_temp.try_code('dddddddd-0000-4000-8000-000000000031', '000000') from generate_series(1, 2);
select pg_temp.try_code('dddddddd-0000-4000-8000-000000000033', '000000') from generate_series(1, 2);
select is((select count(*) from public.alerts
           where facility_id = 'cccccccc-0000-4000-8000-000000000003' and type = 'ALERT_BRUTE_FORCE'),
          0::bigint, '4 błędne kody nie wywołują alertu');
select pg_temp.try_code('dddddddd-0000-4000-8000-000000000034', '000000');
select is((select count(*) from public.alerts
           where facility_id = 'cccccccc-0000-4000-8000-000000000003' and type = 'ALERT_BRUTE_FORCE' and status = 'OPEN'),
          1::bigint, 'piąta nieudana próba (na różnych drzwiach obiektu) → alert brute force');
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000031', '306158'),
          'Zbyt wiele błędnych prób. Spróbuj za kilka minut albo użyj domofonu.', 'w czasie lockoutu obiekt odrzuca każdy kod');
select is((select count(*) from public.alerts
           where facility_id = 'cccccccc-0000-4000-8000-000000000003' and type = 'ALERT_BRUTE_FORCE'),
          1::bigint, 'kolejne próby nie dublują alertu');
select pg_temp.set_clock(pg_temp.slot(6, 10, 6));
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000031', '000000'),
          'Nieprawidłowy kod.', 'po 10 min lockout mija');

-- Anulowana rezerwacja = martwy kod
select pg_temp.set_clock(now());
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select public.cancel_reservation((select entry_id from public.access_credentials where pin = '482913'));
reset role;
select pg_temp.set_clock(pg_temp.slot(6, 10, 30));
select is(pg_temp.try_code('dddddddd-0000-4000-8000-000000000011', '482913'),
          'Nieprawidłowy kod.', 'po anulowaniu rezerwacji kod przestaje działać');

-- Urządzenie bez poprawnego sekretu nie może sprawdzać kodów
set local role anon;
select throws_ok(
  $$select * from public.validate_access('dddddddd-0000-4000-8000-000000000011', 'zly-sekret', '482913')$$,
  '42501', 'Nieautoryzowane urządzenie.', 'zły sekret urządzenia jest odrzucany');

select * from finish();
rollback;
