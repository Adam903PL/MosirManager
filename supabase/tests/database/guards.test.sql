-- Poprawki po ocenie: płatności demo za przełącznikiem, ochrona lekcji przy zdalnym otwarciu
-- i kodzie serwisowym, limit 5 nadchodzących rezerwacji na konto.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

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
-- Najbliższy poniedziałek o podanej godzinie czasu Europe/Warsaw (czas szkoły z seeda: 7:30–16:00).
create function pg_temp.mon(p_hours numeric) returns timestamptz language sql as $$
  select ((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days'
          + make_interval(secs => p_hours * 3600)) at time zone 'Europe/Warsaw');
$$;
-- Wskazówka (HINT) błędu zgłoszonego przez polecenie; 'brak błędu', gdy przeszło.
create function pg_temp.hint_of(p_sql text) returns text language plpgsql as $$
declare v_hint text;
begin
  execute p_sql;
  return 'brak błędu';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return v_hint;
end $$;
create function pg_temp.upcoming() returns bigint language sql as $$
  select count(*) from public.calendar_entries e
  where e.organizer_id = auth.uid() and e.kind = 'RESERVATION'
    and e.status in ('PENDING', 'PAID') and upper(e.period) > public.app_now();
$$;
create function pg_temp.fill_to_limit(p_facility uuid) returns int language plpgsql as $$
declare v_slot record; v_pay uuid; v_made int := 0;
begin
  for v_slot in
    select a.slot_start from public.get_availability(p_facility, public.app_now(), public.app_now() + interval '7 days') a
    order by 1
  loop
    exit when pg_temp.upcoming() >= 5;
    select r.payment_id into v_pay from public.create_reservation(p_facility, v_slot.slot_start, 1, 5) r;
    perform public.pay_reservation(v_pay, 'CARD');
    v_made := v_made + 1;
  end loop;
  return v_made;
end $$;
grant execute on function pg_temp.login(text), pg_temp.hint_of(text), pg_temp.upcoming(),
  pg_temp.fill_to_limit(uuid) to authenticated;

-- ── płatności demo za przełącznikiem ──
select is((select value from public.settings where key = 'demo_payments'), 'true'::jsonb,
          'płatności demo są domyślnie włączone (demo)');
select pg_temp.login('jan@demo.pl');
select lives_ok($$select public.top_up_wallet(50)$$, 'przy włączonym trybie demo doładowanie działa');

reset role;
select pg_temp.set_clock(pg_temp.mon(10));
update public.settings set value = 'false'::jsonb where key = 'demo_payments';
select pg_temp.login('jan@demo.pl');
select throws_ok($$select public.top_up_wallet(50)$$, 'P0001',
  'Płatności demonstracyjne są wyłączone – doładowanie wymaga prawdziwej bramki płatności.',
  'po wyłączeniu trybu demo darmowe doładowanie jest odrzucane');
select set_config('test.pay1', r.payment_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
  (select a.slot_start from public.get_availability('cccccccc-0000-4000-8000-000000000002',
     public.app_now(), public.app_now() + interval '7 days') a order by 1 limit 1), 1, 5) r;
select throws_ok($$select * from public.pay_reservation(current_setting('test.pay1')::uuid, 'CARD')$$, 'P0001',
  'Płatności demonstracyjne są wyłączone – zapłać z salda albo przez operatora płatności.',
  'po wyłączeniu trybu demo karta demo nie opłaci rezerwacji');
select is((select p.payment_status from public.pay_reservation(current_setting('test.pay1')::uuid, 'WALLET') p),
          'PAID'::public.payment_status, 'płatność z salda działa niezależnie od trybu demo');
reset role;
update public.settings set value = 'true'::jsonb where key = 'demo_payments';

-- ── ochrona lekcji (poniedziałek 10:00 – czas szkoły) ──
select pg_temp.login('mosir@demo.pl');
select is(pg_temp.hint_of($$select public.remote_open('dddddddd-0000-4000-8000-000000000021')$$),
          'LESSON_IN_PROGRESS', 'w czasie lekcji zdalne otwarcie bez trybu awaryjnego jest odrzucane');
select throws_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000021', '  ', true)$$, 'P0001',
  'Podaj powód działania awaryjnego.', 'tryb awaryjny wymaga powodu');
select lives_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000021', 'Uczeń zatrzaśnięty w szatni', true)$$,
                'awaryjnie, z powodem, MOSiR otwiera zamek w czasie lekcji');
select is((select (e.payload->>'emergency')::boolean and (e.payload->>'during_lesson')::boolean
           from public.events e where e.type = 'REMOTE_OPEN' order by e.id desc limit 1), true,
          'zdarzenie zdalnego otwarcia jest oznaczone jako awaryjne w czasie lekcji');
select is(pg_temp.hint_of($$select * from public.issue_service_code('cccccccc-0000-4000-8000-000000000002')$$),
          'LESSON_IN_PROGRESS', 'kod serwisowy ważny w czasie lekcji wymaga trybu awaryjnego');
select is((select count(*) from public.issue_service_code('cccccccc-0000-4000-8000-000000000002', 30, true,
            'Wymiana baterii przed popołudniem')), 1::bigint, 'awaryjnie, z powodem, kod serwisowy powstaje');
select pg_temp.login('dyrektor.b@demo.pl');
select is((select count(*) from public.events e
           where e.facility_id = 'cccccccc-0000-4000-8000-000000000002'
             and e.type in ('REMOTE_OPEN', 'SERVICE_CODE') and e.payload->>'emergency' = 'true'), 2::bigint,
          'dyrektor szkoły widzi awaryjne działania MOSiR na swoim obiekcie');

reset role;
select pg_temp.set_clock(pg_temp.mon(15.75));
select pg_temp.login('mosir@demo.pl');
select is(pg_temp.hint_of($$select * from public.issue_service_code('cccccccc-0000-4000-8000-000000000002', 30)$$),
          'LESSON_IN_PROGRESS', 'kod wydany o 15:45 na 30 min nachodzi na lekcje – też wymaga trybu awaryjnego');
reset role;
select pg_temp.set_clock(pg_temp.mon(18));
select pg_temp.login('mosir@demo.pl');
select lives_ok($$select public.remote_open('dddddddd-0000-4000-8000-000000000021', 'Klient przy bramie')$$,
                'po lekcjach zdalne otwarcie działa normalnie');
select is((select (e.payload->>'during_lesson')::boolean from public.events e
           where e.type = 'REMOTE_OPEN' order by e.id desc limit 1), false,
          'otwarcie po lekcjach nie jest oznaczone jako w czasie lekcji');

-- ── limit 5 nadchodzących rezerwacji ──
select pg_temp.login('klub.siatka@demo.pl');
select pg_temp.fill_to_limit('cccccccc-0000-4000-8000-000000000002');
select is(pg_temp.upcoming(), 5::bigint, 'klub ma 5 nadchodzących rezerwacji');
select throws_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
    (select a.slot_start from public.get_availability('cccccccc-0000-4000-8000-000000000002',
       public.app_now(), public.app_now() + interval '7 days') a order by 1 limit 1), 1, 5)$$, 'P0001',
  'Masz już 5 nadchodzących rezerwacji. Anuluj którąś albo poczekaj, aż się odbędzie.',
  'szósta nadchodząca rezerwacja jest odrzucana');
select public.cancel_reservation((select e.id from public.calendar_entries e
  where e.organizer_id = auth.uid() and e.status = 'PAID' and upper(e.period) > public.app_now()
  order by lower(e.period) desc limit 1));
select lives_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000002',
    (select a.slot_start from public.get_availability('cccccccc-0000-4000-8000-000000000002',
       public.app_now(), public.app_now() + interval '7 days') a order by 1 limit 1), 1, 5)$$,
  'po anulowaniu jednej rezerwacji można zarezerwować kolejną');

-- ── uprawnienia ──
reset role;
select ok(not has_function_privilege('anon', 'public.remote_open(uuid, text, boolean)', 'execute'),
          'anon nie wywoła zdalnego otwarcia');
select ok(not has_function_privilege('authenticated',
            'public.assert_lesson_override(boolean, boolean, text, text)', 'execute'),
          'pomocnicza funkcja ochrony lekcji nie jest wystawiona klientom');

select * from finish();
rollback;
