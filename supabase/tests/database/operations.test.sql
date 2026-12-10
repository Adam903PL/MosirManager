-- S7: bateria/offline → alerty i zadania serwisu; zdalne otwarcie, kod serwisowy, obsługa alertów.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.report(p_device uuid, p_battery int, p_online boolean) returns bigint language sql as $$
  select count(*) from public.report_device_status(
    p_device, (select secret from public.device_secrets where device_id = p_device), p_battery, p_online);
$$;
create function pg_temp.set_clock(p_at timestamptz) returns void language sql as $$
  update public.settings set value = to_jsonb((p_at - now())::text) where key = 'demo_time_offset';
$$;
grant execute on function pg_temp.login(text) to anon, authenticated, service_role;
-- Wieczór najbliższego poniedziałku: poza czasem szkoły, więc zdalne otwarcie nie wymaga trybu awaryjnego
-- (ochronę lekcji sprawdza guards.test.sql).
select set_config('test.t0',
  ((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days 18 hours') at time zone 'Europe/Warsaw')::text, true);
select pg_temp.set_clock(current_setting('test.t0')::timestamptz);

-- ── urządzenia raportują stan ──
select is(pg_temp.report('dddddddd-0000-4000-8000-000000000021', 15, true), 0::bigint,
          'otwarty alert baterii z seeda nie jest dublowany');
select is(pg_temp.report('dddddddd-0000-4000-8000-000000000011', 18, true), 1::bigint,
          'bateria 18% → alert');
select is((select count(*) from public.service_tasks
           where device_id = 'dddddddd-0000-4000-8000-000000000011' and status = 'TODO'), 1::bigint,
          'alert baterii tworzy zadanie dla serwisu');
select is(pg_temp.report('dddddddd-0000-4000-8000-000000000012', 64, false), 1::bigint,
          'zamek przechodzi w offline → alert');
select is((select type from public.alerts where device_id = 'dddddddd-0000-4000-8000-000000000012'),
          'ALERT_OFFLINE'::public.event_type, 'alert offline ma właściwy typ');
select throws_ok(
  $$select * from public.report_device_status('dddddddd-0000-4000-8000-000000000011', 'zly', 50, true)$$,
  '42501', 'Nieautoryzowane urządzenie.', 'raport bez sekretu urządzenia jest odrzucany');

-- ── zdalne otwarcie ──
select pg_temp.login('jan@demo.pl');
select throws_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000021')$$, '42501', null,
                 'mieszkaniec nie otworzy zamka zdalnie');
select pg_temp.login('mosir@demo.pl');
select lives_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000021', 'Klient przy bramie, słaba bateria')$$,
                'MOSiR otwiera zamek zdalnie');
select throws_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000012')$$, 'P0001',
                 'Zamek jest offline – wydaj kod serwisowy albo wyślij serwis z kluczem awaryjnym.',
                 'zamka offline nie da się otworzyć zdalnie');
select throws_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000013')$$, 'P0001',
                 'To urządzenie nie jest zamkiem.', 'światła nie „otwieramy”');
select is((select count(*) from public.audit_log where action = 'remote_open'), 1::bigint,
          'zdalne otwarcie trafia do audit_log');

-- ── kod serwisowy ──
select set_config('test.service_pin', pin, true), set_config('test.service_qr', qr_token, true)
from public.issue_service_code('cccccccc-0000-4000-8000-000000000002');
reset role;
select is((select v.granted from public.validate_access('dddddddd-0000-4000-8000-000000000021',
            (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000021'),
            current_setting('test.service_pin')) v), true, 'kod serwisowy otwiera zamek');
select public.validate_access('dddddddd-0000-4000-8000-000000000021',
  (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000021'), '000000')
from generate_series(1, 5);
select is((select v.granted from public.validate_access('dddddddd-0000-4000-8000-000000000021',
            (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000021'),
            current_setting('test.service_pin')) v), false, 'w lockoucie PIN serwisowy NIE działa (nie da się go zgadywać)');
select is((select v.granted from public.validate_access('dddddddd-0000-4000-8000-000000000021',
            (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000021'),
            current_setting('test.service_qr')) v), true, 'w lockoucie działa token QR kodu serwisowego');
select pg_temp.set_clock(current_setting('test.t0')::timestamptz + interval '31 minutes');
select is((select v.granted from public.validate_access('dddddddd-0000-4000-8000-000000000021',
            (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000021'),
            current_setting('test.service_pin')) v), false, 'kod serwisowy wygasa po 30 min');

-- ── alerty i zadania ──
select pg_temp.login('mosir@demo.pl');
select is(public.set_alert_status(
            (select id from public.alerts where device_id = 'dddddddd-0000-4000-8000-000000000012'), 'ACK'),
          'ACK'::public.alert_status, 'dyspozytor potwierdza alert');
select public.complete_service_task(
  (select id from public.service_tasks where device_id = 'dddddddd-0000-4000-8000-000000000011'));
select is((select status from public.alerts where device_id = 'dddddddd-0000-4000-8000-000000000011'),
          'RESOLVED'::public.alert_status, 'zamknięcie zadania serwisu rozwiązuje alert');
select pg_temp.login('dyrektor.a@demo.pl');
select throws_ok($$select * from public.issue_service_code('cccccccc-0000-4000-8000-000000000001')$$, '42501', null,
                 'dyrektor szkoły nie wydaje kodów serwisowych');

select * from finish();
rollback;
