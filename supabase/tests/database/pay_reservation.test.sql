begin;
create extension if not exists pgtap with schema extensions;
select plan(10);
create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
-- Własny wolny termin: sobota za tydzień 18:00 na Orliku nr 2, bez zależności od seeda.
select set_config('test.start', (((date_trunc('week', public.app_now() at time zone 'Europe/Warsaw')::date + 12) + time '18:00') at time zone 'Europe/Warsaw')::text, true);
delete from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000002' and kind = 'RESERVATION';

select pg_temp.login('jan@demo.pl');
select set_config('test.payment', payment_id::text, true), set_config('test.entry', entry_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000002', current_setting('test.start')::timestamptz, 1, 5);

select pg_temp.login('ola@demo.pl');
select throws_ok($$select * from public.pay_reservation(current_setting('test.payment')::uuid)$$, '42501',
  'To nie jest Twoja rezerwacja.', 'nie zapłacisz za cudzą rezerwację');

select pg_temp.login('jan@demo.pl');
select results_eq($$select payment_status::text, entry_id from public.pay_reservation(current_setting('test.payment')::uuid)$$,
  $$values ('PAID', current_setting('test.entry')::uuid)$$, 'organizator opłaca rezerwację w aplikacji');
select is((select status::text from public.calendar_entries where id = current_setting('test.entry')::uuid), 'PAID', 'rezerwacja jest opłacona');
select is((select count(*) from public.access_credentials where entry_id = current_setting('test.entry')::uuid and revoked_at is null),
  1::bigint, 'po płatności powstaje jeden kod');
select results_eq($$select payment_status::text from public.pay_reservation(current_setting('test.payment')::uuid)$$,
  $$values ('PAID')$$, 'ponowne „Zapłać” nie pobiera drugi raz');
select is((select count(*) from public.access_credentials where entry_id = current_setting('test.entry')::uuid),
  1::bigint, 'ponowne „Zapłać” nie wydaje drugiego kodu');

-- Porzucona płatność (S2): po 15 min nie da się już zapłacić.
select set_config('test.payment2', payment_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000002', current_setting('test.start')::timestamptz + interval '2 hours', 1, 5);
reset role;
update public.settings set value = to_jsonb('16 minutes'::text) where key = 'demo_time_offset';
select pg_temp.login('jan@demo.pl');
select throws_ok($$select * from public.pay_reservation(current_setting('test.payment2')::uuid)$$, 'P0001',
  'Czas na płatność minął – zarezerwuj termin jeszcze raz.', 'po wygaśnięciu płatność jest odrzucona');
reset role;
select is((select count(*) from public.access_credentials c join public.payments p on p.entry_id = c.entry_id
  where p.id = current_setting('test.payment2')::uuid), 0::bigint, 'porzucona płatność nie daje kodu');

select ok(not has_function_privilege('anon', 'public.pay_reservation(uuid, text)', 'execute'), 'anon nie wywoła płatności');
select ok(not has_function_privilege('authenticated', 'public.confirm_payment(uuid, text)', 'execute'), 'webhook bramki nadal tylko dla service_role');
select * from finish();
rollback;
