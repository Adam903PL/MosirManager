begin;
create extension if not exists pgtap with schema extensions;
select plan(19);
create function pg_temp.login(p_email text) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', (select id from auth.users where email = p_email), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
-- Własne terminy: sobota za tydzień na Orliku nr 2 (80 zł/h), bez zależności od rezerwacji seeda.
select set_config('test.start', (((date_trunc('week', public.app_now() at time zone 'Europe/Warsaw')::date + 12) + time '16:00') at time zone 'Europe/Warsaw')::text, true);
delete from public.calendar_entries where facility_id = 'cccccccc-0000-4000-8000-000000000002' and kind = 'RESERVATION';
delete from public.wallet_transactions;

-- wpłata demo
select pg_temp.login('ola@demo.pl');
select is(public.wallet_balance(), 0::numeric, 'nowe konto ma saldo 0 zł');
select throws_ok($$select public.top_up_wallet(5)$$, 'P0001', 'Wpłata musi wynosić od 10 do 2000 zł.', 'za mała wpłata jest odrzucona');
select is(public.top_up_wallet(100), 100::numeric, 'wpłata 100 zł zwiększa saldo');

-- płatność z salda: za mało środków
select set_config('test.p1', payment_id::text, true), set_config('test.e1', entry_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000002', current_setting('test.start')::timestamptz, 2, 6);
select throws_like($$select * from public.pay_reservation(current_setting('test.p1')::uuid, 'WALLET')$$,
  'Za mało środków na saldzie%', 'brak środków blokuje płatność 160 zł');
select is(public.wallet_balance(), 100::numeric, 'nieudana płatność nie rusza salda');

-- płatność z salda: wystarczy
select public.top_up_wallet(100);
select results_eq($$select payment_status::text from public.pay_reservation(current_setting('test.p1')::uuid, 'WALLET')$$,
  $$values ('PAID')$$, 'płatność z salda opłaca rezerwację');
select is(public.wallet_balance(), 40::numeric, 'saldo pomniejszone o 160 zł');
select is((select count(*) from public.access_credentials where entry_id = current_setting('test.e1')::uuid and revoked_at is null),
  1::bigint, 'płatność z salda wydaje kod');
select results_eq($$select payment_status::text from public.pay_reservation(current_setting('test.p1')::uuid, 'WALLET')$$,
  $$values ('PAID')$$, 'ponowne „Zapłać” z salda jest idempotentne');
select is(public.wallet_balance(), 40::numeric, 'ponowne „Zapłać” nie pobiera drugi raz');

-- anulowanie zwraca pieniądze na saldo (trigger na REFUNDED)
select public.cancel_reservation(current_setting('test.e1')::uuid);
select is(public.wallet_balance(), 200::numeric, 'anulowanie opłaconej rezerwacji zwraca 160 zł na saldo');
select is((select count(*) from public.wallet_transactions where payment_id = current_setting('test.p1')::uuid and kind = 'REFUND'),
  1::bigint, 'zwrot zapisany raz w księdze');

-- karta demo nie rusza salda
select set_config('test.p2', payment_id::text, true)
from public.create_reservation('cccccccc-0000-4000-8000-000000000002', current_setting('test.start')::timestamptz + interval '3 hours', 1, 6);
select results_eq($$select payment_status::text from public.pay_reservation(current_setting('test.p2')::uuid)$$,
  $$values ('PAID')$$, 'domyślnie płaci karta demo');
select is(public.wallet_balance(), 200::numeric, 'płatność kartą nie zmienia salda');
select throws_ok($$select * from public.pay_reservation(current_setting('test.p2')::uuid, 'BITCOIN')$$, 'P0001',
  'Nieznane źródło płatności.', 'nieznane źródło płatności jest odrzucone');

-- prywatność i uprawnienia
select pg_temp.login('jan@demo.pl');
select is((select count(*) from public.wallet_transactions where user_id <> auth.uid()), 0::bigint, 'Jan nie widzi cudzych operacji salda');
select throws_ok($$select * from public.list_wallets()$$, '42501', null, 'mieszkaniec nie widzi sald innych');
select pg_temp.login('mosir@demo.pl');
select is((select balance_pln from public.list_wallets() where email = 'ola@demo.pl'), 200::numeric, 'MOSiR widzi saldo Oli');
select ok(not has_function_privilege('anon', 'public.top_up_wallet(numeric)', 'execute'), 'anon nie wpłaci na saldo');
select * from finish();
rollback;
