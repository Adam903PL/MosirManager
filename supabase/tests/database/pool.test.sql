-- Basen (STAFFED): rezerwacja całego basenu do 6 osób, cena za godzinę, brak samoobsługowej ścieżki zamków;
-- kod z basenu nie otwiera zamków innych obiektów (wejście z obsługą, kod tylko do okazania).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
select is((select access_mode::text from public.facilities where id = 'cccccccc-0000-4000-8000-000000000005'), 'STAFFED',
          'basen jest obiektem z obsługą (ratownicy)');
select is((select count(*) from public.access_paths where facility_id = 'cccccccc-0000-4000-8000-000000000005'), 0::bigint,
          'basen nie ma samoobsługowej ścieżki zamków');

select pg_temp.login('ola@demo.pl');
-- Pierwszy wolny slot basenu w najbliższy poniedziałek po lekcjach.
select set_config('test.slot', (select a.slot_start from public.get_availability('cccccccc-0000-4000-8000-000000000005',
  ((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days')::date + time '16:00') at time zone 'Europe/Warsaw',
  ((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days')::date + time '22:00') at time zone 'Europe/Warsaw') a
  order by 1 limit 1)::text, true);

select throws_ok($$select * from public.create_reservation('cccccccc-0000-4000-8000-000000000005',
  current_setting('test.slot')::timestamptz, 1, 7)$$, 'P0001', 'Liczba osób musi być od 1 do 6.',
  'basen przyjmuje najwyżej 6 osób');
select set_config('test.pay', r.payment_id::text, true) || set_config('test.amount', r.amount_pln::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000005', current_setting('test.slot')::timestamptz, 1, 6) r;
select is(current_setting('test.amount')::numeric, 60::numeric, 'godzina basenu kosztuje 60 zł, niezależnie od liczby osób');
select is((select p.payment_status from public.pay_reservation(current_setting('test.pay')::uuid, 'CARD') p),
          'PAID'::public.payment_status, 'rezerwację basenu można opłacić');

reset role;
update public.settings set value = to_jsonb((current_setting('test.slot')::timestamptz - now())::text) where key = 'demo_time_offset';
select is((select v.granted from public.validate_access('dddddddd-0000-4000-8000-000000000011',
            (select secret from public.device_secrets where device_id = 'dddddddd-0000-4000-8000-000000000011'),
            (select c.pin from public.access_credentials c join public.payments p on p.entry_id = c.entry_id
             where p.id = current_setting('test.pay')::uuid)) v), false,
          'kod z basenu nie otwiera bramy Orlika (kod działa tylko na swoim obiekcie)');

select * from finish();
rollback;
