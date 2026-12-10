-- Role i RLS: kto co widzi; zapis tylko przez RPC.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

grant execute on function pg_temp.login(text) to anon, authenticated, service_role;

-- Dyrektor A: wszystkie rezerwacje swoich obiektów (Orlik Husarska, Sala SP A), nic ze szkoły B.
-- Wzorzec liczony bez RLS (seed ma też historię pilotażu, więc liczba zależy od danych).
select set_config('test.school_a_reservations', (select count(*) from public.calendar_entries where kind = 'RESERVATION'
  and facility_id in ('cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003'))::text, true);
select pg_temp.login('dyrektor.a@demo.pl');
select is((select count(*) from public.calendar_entries where kind = 'RESERVATION'
           and facility_id in ('cccccccc-0000-4000-8000-000000000001', 'cccccccc-0000-4000-8000-000000000003')),
          current_setting('test.school_a_reservations')::bigint, 'dyrektor A widzi wszystkie rezerwacje swojej szkoły');
select is((select count(*) from public.calendar_entries where kind = 'RESERVATION'
           and facility_id = 'cccccccc-0000-4000-8000-000000000002'),
          0::bigint, 'dyrektor A nie widzi rezerwacji szkoły B');
select throws_ok($$select public.set_demo_time(interval '1 hour')$$, '42501', null,
                 'dyrektor nie zmienia zegara demo');

-- Jan: tylko swoje rezerwacje i kody; blokady szkolne widoczne (brak danych osobowych)
select pg_temp.login('jan@demo.pl');
select is((select count(*) from public.calendar_entries where kind = 'RESERVATION'), 1::bigint,
          'mieszkaniec widzi tylko swoje rezerwacje');
select is((select count(*) from public.access_credentials), 1::bigint, 'mieszkaniec widzi tylko swój kod');
select ok((select count(*) from public.calendar_entries where kind = 'SCHOOL_BLOCK') > 0,
          'mieszkaniec widzi czas szkoły');
select is((select count(*) from public.device_secrets), 0::bigint, 'sekrety urządzeń są niewidoczne');
select is((select count(*) from public.alerts), 0::bigint, 'alerty widzi tylko MOSiR');
select throws_ok(
  $$insert into public.calendar_entries (facility_id, kind, period, status, organizer_id, people_count, expires_at)
    values ('cccccccc-0000-4000-8000-000000000001', 'RESERVATION', tstzrange(now() + interval '30 days', now() + interval '30 days 1 hour'),
            'PAID', auth.uid(), 5, null)$$,
  '42501', null, 'zapis do kalendarza z pominięciem RPC jest zabroniony');
select throws_ok($$update public.profiles set role = 'super_admin' where id = auth.uid()$$, '42501', null,
                 'użytkownik nie nada sobie roli');

-- Niezalogowany nie widzi niczego
reset role;
set local role anon;
select throws_ok($$select * from public.facilities$$, '42501', null, 'anon nie ma dostępu do danych');

select * from finish();
rollback;
