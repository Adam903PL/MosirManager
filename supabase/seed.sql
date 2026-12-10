-- MosirManager – dane demo. Hasło wszystkich kont: demo1234
-- Daty liczone względem dnia uruchomienia seeda (strefa Europe/Warsaw).
-- Stałe UUID-y, żeby dało się do nich odwoływać w testach i scenariuszach:
--   konta      aaaaaaaa-0000-4000-8000-00000000000N
--   szkoły     bbbbbbbb-0000-4000-8000-00000000000N
--   obiekty    cccccccc-0000-4000-8000-00000000000N
--   urządzenia dddddddd-0000-4000-8000-0000000000NN

-- ───────────────────────── konta ─────────────────────────
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('demo1234', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('display_name', u.display_name), now(), now(), '', '', '', ''
from (values
  ('aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'mosir@demo.pl', 'Dyspozytor MOSiR'),
  ('aaaaaaaa-0000-4000-8000-000000000002'::uuid, 'dyrektor.a@demo.pl', 'Dyrektor SP A'),
  ('aaaaaaaa-0000-4000-8000-000000000003'::uuid, 'dyrektor.b@demo.pl', 'Dyrektor SP B'),
  ('aaaaaaaa-0000-4000-8000-000000000004'::uuid, 'jan@demo.pl', 'Jan Kowalski'),
  ('aaaaaaaa-0000-4000-8000-000000000005'::uuid, 'ola@demo.pl', 'Ola Nowak'),
  ('aaaaaaaa-0000-4000-8000-000000000006'::uuid, 'klub.siatka@demo.pl', 'Klub Siatkarski Lublin'),
  -- organizator historii pilotażu (raport dla gminy), żeby nie zaśmiecać biletów kont z demo
  ('aaaaaaaa-0000-4000-8000-000000000007'::uuid, 'mieszkancy@demo.pl', 'Mieszkańcy – historia pilotażu')
) as u (id, email, display_name);

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@demo.pl';

-- profile tworzy trigger on_auth_user_created; tu tylko role
update public.profiles set role = 'super_admin' where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.profiles set role = 'school_admin'
  where id in ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000003');

-- ───────────────────────── szkoły i obiekty ─────────────────────────
insert into public.schools (id, name, address) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Szkoła Podstawowa A', 'ul. Husarska, Lublin'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Szkoła Podstawowa B', 'Lublin'),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'Szkoła z basenem', 'Lublin');

insert into public.school_admins (user_id, school_id) values
  ('aaaaaaaa-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000001'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002');

insert into public.facilities (id, school_id, name, type, capacity, access_mode, price_per_hour_pln, has_locker_room, description) values
  ('cccccccc-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'Orlik ul. Husarska', 'orlik', 30, 'SELF_SERVICE', 80, true,
   'Boisko piłkarskie ze sztuczną trawą, oświetlenie. Wejście bramą od ulicy, zaplecze z szatnią.'),
  ('cccccccc-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000002', 'Orlik nr 2', 'orlik', 30, 'SELF_SERVICE', 80, false,
   'Boisko wielofunkcyjne. Bez szatni.'),
  ('cccccccc-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000001', 'Sala gimnastyczna SP A', 'hall', 40, 'SELF_SERVICE_PATH', 120, true,
   'Sala z boiskiem do siatkówki i koszykówki. Wejście bocznymi drzwiami, reszta szkoły odcięta.'),
  ('cccccccc-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000002', 'Sala gimnastyczna SP B', 'hall', 40, 'STAFFED', 120, true,
   'Wejście przez szkołę – w czasie rezerwacji jest obecny pracownik.'),
  ('cccccccc-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000003', 'Basen przyszkolny', 'pool', 6, 'STAFFED', 60, true,
   'Rezerwacja całego basenu (do 6 osób). Wejście z ratownikiem. Rezerwacja torów to następny krok.');

-- okno operatora: pn–pt 16–22, sob–nd 8–22
insert into public.operator_hours (facility_id, weekday, open_time, close_time)
select f.id, d.weekday, case when d.weekday <= 5 then time '16:00' else time '08:00' end, time '22:00'
from public.facilities f cross join generate_series(1, 7) as d (weekday);

insert into public.devices (id, facility_id, name, kind, online, battery_pct) values
  ('dddddddd-0000-4000-8000-000000000011', 'cccccccc-0000-4000-8000-000000000001', 'Kłódka bramy', 'PADLOCK', true, 76),
  ('dddddddd-0000-4000-8000-000000000012', 'cccccccc-0000-4000-8000-000000000001', 'Kłódka zaplecza', 'PADLOCK', true, 64),
  ('dddddddd-0000-4000-8000-000000000013', 'cccccccc-0000-4000-8000-000000000001', 'Oświetlenie boiska', 'LIGHT', true, null),
  ('dddddddd-0000-4000-8000-000000000014', 'cccccccc-0000-4000-8000-000000000001', 'Domofon', 'INTERCOM', true, null),
  ('dddddddd-0000-4000-8000-000000000021', 'cccccccc-0000-4000-8000-000000000002', 'Kłódka bramy', 'PADLOCK', true, 18),
  ('dddddddd-0000-4000-8000-000000000031', 'cccccccc-0000-4000-8000-000000000003', 'Wejście boczne', 'DOOR_READER', true, 91),
  ('dddddddd-0000-4000-8000-000000000032', 'cccccccc-0000-4000-8000-000000000003', 'Strefa alarmowa korytarza', 'ALARM_ZONE', true, null),
  ('dddddddd-0000-4000-8000-000000000033', 'cccccccc-0000-4000-8000-000000000003', 'Drzwi szatni', 'DOOR_READER', true, 88),
  ('dddddddd-0000-4000-8000-000000000034', 'cccccccc-0000-4000-8000-000000000003', 'Drzwi sali', 'DOOR_READER', true, 85),
  ('dddddddd-0000-4000-8000-000000000051', 'cccccccc-0000-4000-8000-000000000005', 'Kołowrót basenu', 'TURNSTILE', true, null);

insert into public.device_secrets (device_id) select id from public.devices;

insert into public.access_paths (facility_id, device_id, position) values
  ('cccccccc-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000011', 1),
  ('cccccccc-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000012', 2),
  ('cccccccc-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000021', 1),
  ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000031', 1),
  ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000032', 2),
  ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000033', 3),
  ('cccccccc-0000-4000-8000-000000000003', 'dddddddd-0000-4000-8000-000000000034', 4);

-- ───────────────────────── czas szkoły: pn–pt 7:30–16:00, 4 tygodnie ─────────────────────────
insert into public.calendar_entries (facility_id, kind, period, status, reason)
select f.id, 'SCHOOL_BLOCK',
       tstzrange((d + time '07:30') at time zone 'Europe/Warsaw', (d + time '16:00') at time zone 'Europe/Warsaw', '[)'),
       'ACTIVE', 'Zajęcia szkolne'
from public.facilities f
cross join generate_series(
  date_trunc('week', (now() at time zone 'Europe/Warsaw'))::date,
  date_trunc('week', (now() at time zone 'Europe/Warsaw'))::date + 27,
  interval '1 day'
) as g (day)
cross join lateral (select g.day::date as d) as x
where extract(isodow from d) <= 5;

-- Ten sam plan jako reguła tygodniowa: cron (extend_school_timetable) dosuwa go dalej niż 4 tygodnie.
insert into public.school_timetable (facility_id, weekday, start_time, end_time)
select f.id, d.weekday, time '07:30', time '16:00'
from public.facilities f cross join generate_series(1, 5) as d (weekday);

-- ───────────────────────── rezerwacje, płatności, kody, zdarzenia ─────────────────────────
do $$
declare
  v_today date := (now() at time zone 'Europe/Warsaw')::date;
  -- najbliższy wtorek/środa/czwartek/piątek (zawsze w przyszłości)
  v_tue date := v_today + (((2 - extract(isodow from v_today)::int + 6) % 7) + 1);
  v_wed date := v_today + (((3 - extract(isodow from v_today)::int + 6) % 7) + 1);
  v_thu date := v_today + (((4 - extract(isodow from v_today)::int + 6) % 7) + 1);
  v_fri date := v_today + (((5 - extract(isodow from v_today)::int + 6) % 7) + 1);
  -- sobota za co najmniej 72 h – pod zwykłą (nieawaryjną) blokadę szkoły w scenariuszu S3
  v_sat date := v_today + (((6 - extract(isodow from v_today)::int + 6) % 7) + 1) + 7;
  v_entry uuid;
  v_event bigint;
  v_alert uuid;
  v_period tstzrange;

  orlik_husarska constant uuid := 'cccccccc-0000-4000-8000-000000000001';
  orlik_2 constant uuid := 'cccccccc-0000-4000-8000-000000000002';
  sala_a constant uuid := 'cccccccc-0000-4000-8000-000000000003';
  jan constant uuid := 'aaaaaaaa-0000-4000-8000-000000000004';
  ola constant uuid := 'aaaaaaaa-0000-4000-8000-000000000005';
  klub constant uuid := 'aaaaaaaa-0000-4000-8000-000000000006';
begin
  -- Jan: Orlik Husarska, sobota 10–12, opłacone (S3: koliduje z dniem otwartym 9–14)
  v_period := tstzrange((v_sat + time '10:00') at time zone 'Europe/Warsaw', (v_sat + time '12:00') at time zone 'Europe/Warsaw', '[)');
  insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by)
  values (orlik_husarska, 'RESERVATION', v_period, 'PAID', jan, 14, jan) returning id into v_entry;
  insert into public.payments (entry_id, amount_pln, status, provider_tx_id, paid_at)
  values (v_entry, 160, 'PAID', 'mock_seed_001', now());
  insert into public.access_credentials (facility_id, entry_id, kind, pin, valid_from, valid_to)
  values (orlik_husarska, v_entry, 'BOOKING', '482913', lower(v_period) - interval '10 minutes', upper(v_period));

  -- Ola: Orlik Husarska, środa 18–20, opłacone
  v_period := tstzrange((v_wed + time '18:00') at time zone 'Europe/Warsaw', (v_wed + time '20:00') at time zone 'Europe/Warsaw', '[)');
  insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by)
  values (orlik_husarska, 'RESERVATION', v_period, 'PAID', ola, 10, ola) returning id into v_entry;
  insert into public.payments (entry_id, amount_pln, status, provider_tx_id, paid_at)
  values (v_entry, 160, 'PAID', 'mock_seed_002', now());
  insert into public.access_credentials (facility_id, entry_id, kind, pin, valid_from, valid_to)
  values (orlik_husarska, v_entry, 'BOOKING', '715204', lower(v_period) - interval '10 minutes', upper(v_period));

  -- Klub: Sala SP A, czwartek 18–20, opłacone
  v_period := tstzrange((v_thu + time '18:00') at time zone 'Europe/Warsaw', (v_thu + time '20:00') at time zone 'Europe/Warsaw', '[)');
  insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by)
  values (sala_a, 'RESERVATION', v_period, 'PAID', klub, 18, klub) returning id into v_entry;
  insert into public.payments (entry_id, amount_pln, status, provider_tx_id, paid_at)
  values (v_entry, 240, 'PAID', 'mock_seed_003', now());
  insert into public.access_credentials (facility_id, entry_id, kind, pin, valid_from, valid_to)
  values (sala_a, v_entry, 'BOOKING', '306158', lower(v_period) - interval '10 minutes', upper(v_period));

  -- Ola: Orlik Husarska, wtorek 20–21, porzucona płatność → EXPIRED (slot wolny, brak kodu)
  v_period := tstzrange((v_tue + time '20:00') at time zone 'Europe/Warsaw', (v_tue + time '21:00') at time zone 'Europe/Warsaw', '[)');
  insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by, expires_at, created_at)
  values (orlik_husarska, 'RESERVATION', v_period, 'EXPIRED', ola, 8, ola, now() - interval '1 hour', now() - interval '75 minutes')
  returning id into v_entry;
  insert into public.payments (entry_id, amount_pln, status) values (v_entry, 80, 'EXPIRED');

  -- Ola: Orlik nr 2, piątek 17–18, czeka na płatność (PENDING, 15 min)
  v_period := tstzrange((v_fri + time '17:00') at time zone 'Europe/Warsaw', (v_fri + time '18:00') at time zone 'Europe/Warsaw', '[)');
  insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by, expires_at)
  values (orlik_2, 'RESERVATION', v_period, 'PENDING', ola, 6, ola, public.app_now() + interval '15 minutes')
  returning id into v_entry;
  insert into public.payments (entry_id, amount_pln, status) values (v_entry, 80, 'PENDING');

  -- zdarzenia historyczne
  insert into public.events (at, facility_id, device_id, type, payload) values
    (now() - interval '2 days', orlik_husarska, 'dddddddd-0000-4000-8000-000000000011', 'OPEN_OK', '{"via":"PIN"}'),
    (now() - interval '2 days', orlik_husarska, 'dddddddd-0000-4000-8000-000000000013', 'LIGHT_ON', '{}'),
    (now() - interval '1 day', sala_a, 'dddddddd-0000-4000-8000-000000000031', 'WRONG_CODE', '{"via":"PIN"}');

  -- jeden otwarty alert: kłódka Orlika nr 2 ma 18% baterii (S7)
  insert into public.events (facility_id, device_id, type, payload)
  values (orlik_2, 'dddddddd-0000-4000-8000-000000000021', 'ALERT_BATTERY', '{"battery_pct":18}')
  returning id into v_event;
  insert into public.alerts (event_id, facility_id, device_id, type)
  values (v_event, orlik_2, 'dddddddd-0000-4000-8000-000000000021', 'ALERT_BATTERY')
  returning id into v_alert;
  insert into public.service_tasks (alert_id, facility_id, device_id, description)
  values (v_alert, orlik_2, 'dddddddd-0000-4000-8000-000000000021', 'Wymień baterię w kłódce bramy (18%).');
end;
$$;

-- ───────────────────────── saldo demo: Jan wpłacił 1000 zł ─────────────────────────
insert into public.wallet_transactions (user_id, kind, amount_pln)
values ('aaaaaaaa-0000-4000-8000-000000000004', 'TOP_UP', 1000);

-- ───────────────────────── historia pilotażu: 4 tygodnie wstecz (S9, raport dla gminy) ─────────────────────────
-- Ok. 38% godzin okna operatora opłaconych (deterministycznie z hashtext, więc każdy seed daje te same liczby),
-- z otwarciem pierwszego zamka ścieżki. Tylko w lukach, bez kolizji z resztą danych.
do $$
declare
  hist constant uuid := 'aaaaaaaa-0000-4000-8000-000000000007';
  v_day date;
  v_fac record;
  v_hour int;
  v_period tstzrange;
  v_entry uuid;
  v_first_device uuid;
begin
  for v_day in select g::date from generate_series(current_date - 28, current_date - 1, interval '1 day') as g loop
    for v_fac in select f.id, f.price_per_hour_pln, f.capacity from public.facilities f loop
      select ap.device_id into v_first_device
      from public.access_paths ap where ap.facility_id = v_fac.id order by ap.position limit 1;
      for v_hour in (case when extract(isodow from v_day) <= 5 then 16 else 8 end) .. 21 loop
        continue when abs(hashtext(v_fac.id::text || v_day::text || v_hour::text)) % 100 >= 38;
        v_period := tstzrange((v_day + make_time(v_hour, 0, 0)) at time zone 'Europe/Warsaw',
                              (v_day + make_time(v_hour + 1, 0, 0)) at time zone 'Europe/Warsaw', '[)');
        continue when exists (
          select 1 from public.calendar_entries e
          where e.facility_id = v_fac.id and e.status in ('ACTIVE', 'PENDING', 'PAID') and e.period && v_period
        );
        insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, created_by, created_at)
        values (v_fac.id, 'RESERVATION', v_period, 'PAID', hist, least(v_fac.capacity, 8), hist, lower(v_period) - interval '3 days')
        returning id into v_entry;
        insert into public.payments (entry_id, amount_pln, status, provider_tx_id, created_at, paid_at)
        values (v_entry, v_fac.price_per_hour_pln, 'PAID', 'seed-hist-' || v_entry, lower(v_period) - interval '3 days',
                lower(v_period) - interval '3 days');
        if v_first_device is not null then
          insert into public.events (facility_id, device_id, entry_id, type, at)
          values (v_fac.id, v_first_device, v_entry, 'OPEN_OK', lower(v_period) - interval '4 minutes');
        end if;
      end loop;
    end loop;
  end loop;
end $$;
