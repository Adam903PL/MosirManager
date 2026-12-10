-- S9: raport pilotażu dla gminy – zakres, uprawnienia i liczby (okno operatora, rezerwacje, przychód, otwarcia).
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
-- Wiersz raportu Orlika Husarska za jeden dzień.
create function pg_temp.husarska(p_day date) returns record language sql as $$
  select (x.offered_hours, x.booked_hours, x.utilization_pct, x.revenue_pln, x.paid_reservations, x.entries)
  from public.pilot_report(p_day, p_day) x where x.facility_name = 'Orlik ul. Husarska';
$$;
grant execute on function pg_temp.login(text), pg_temp.husarska(date) to authenticated;
select set_config('test.mon', (date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days')::date::text, true);

-- ── uprawnienia i zakres ──
select pg_temp.login('mosir@demo.pl');
select is((select count(*) from public.pilot_report(current_date - 7, current_date)), 5::bigint,
          'MOSiR widzi raport wszystkich 5 obiektów');
select pg_temp.login('dyrektor.a@demo.pl');
select is((select array_agg(x.facility_name order by x.facility_name) from public.pilot_report(current_date - 7, current_date) x),
          array['Orlik ul. Husarska', 'Sala gimnastyczna SP A'], 'dyrektor A widzi tylko obiekty swojej szkoły');
select pg_temp.login('jan@demo.pl');
select throws_ok($$select * from public.pilot_report(current_date - 7, current_date)$$, '42501',
  'Raport jest dostępny dla MOSiR i dyrektorów szkół.', 'mieszkaniec nie dostaje raportu');
select pg_temp.login('mosir@demo.pl');
select throws_ok($$select * from public.pilot_report(current_date, current_date - 1)$$, 'P0001',
  'Nieprawidłowy zakres dat.', 'koniec przed początkiem jest odrzucany');
select throws_ok($$select * from public.pilot_report(current_date - 92, current_date)$$, 'P0001',
  'Raport obejmuje najwyżej 92 dni.', 'zakres dłuższy niż 92 dni jest odrzucany');

-- ── godziny udostępnione: okno operatora minus czas szkoły ──
select is((select x.offered_hours from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), 6.0,
          'poniedziałek: okno 16–22 = 6 h (czas szkoły 7:30–16 nie jest wystawiany)');
select is((select x.offered_hours from public.pilot_report(current_setting('test.mon')::date + 5, current_setting('test.mon')::date + 5) x
           where x.facility_name = 'Orlik ul. Husarska'), 14.0, 'sobota: okno 8–22 = 14 h');

-- ── rezerwacja, przychód i otwarcie wchodzą do raportu ──
select set_config('test.before', (select x.booked_hours::text || ';' || x.revenue_pln::text || ';' || x.paid_reservations::text || ';' || x.entries::text
  from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
  where x.facility_name = 'Orlik ul. Husarska'), true);
select pg_temp.login('jan@demo.pl');
select set_config('test.pay', r.payment_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000001',
  (select a.slot_start from public.get_availability('cccccccc-0000-4000-8000-000000000001',
     (current_setting('test.mon')::date + time '16:00') at time zone 'Europe/Warsaw',
     (current_setting('test.mon')::date + time '22:00') at time zone 'Europe/Warsaw') a order by 1 limit 1), 1, 10) r;
select public.pay_reservation(current_setting('test.pay')::uuid, 'CARD');
reset role;
insert into public.events (facility_id, device_id, type, at)
values ('cccccccc-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000011', 'OPEN_OK',
        (current_setting('test.mon')::date + time '18:05') at time zone 'Europe/Warsaw');
select pg_temp.login('mosir@demo.pl');
select is((select x.booked_hours from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), split_part(current_setting('test.before'), ';', 1)::numeric + 1,
          'opłacona godzina zwiększa godziny zarezerwowane');
select is((select x.revenue_pln from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), split_part(current_setting('test.before'), ';', 2)::numeric + 80,
          'opłacona godzina (80 zł) zwiększa przychód');
select is((select x.paid_reservations from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), split_part(current_setting('test.before'), ';', 3)::int + 1,
          'opłacona rezerwacja jest liczona');
select is((select x.entries from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), split_part(current_setting('test.before'), ';', 4)::int + 1,
          'udane otwarcie kodem jest liczone');
select is((select x.utilization_pct = round(100 * x.booked_hours / x.offered_hours, 1)
           from public.pilot_report(current_setting('test.mon')::date, current_setting('test.mon')::date) x
           where x.facility_name = 'Orlik ul. Husarska'), true, 'wykorzystanie = zarezerwowane / udostępnione');

select * from finish();
rollback;
