-- Retencja: stare zdarzenia anonimizowane, stare przeczytane powiadomienia usuwane, świeże dane nietknięte.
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
grant execute on function pg_temp.login(text) to authenticated;

insert into public.events (facility_id, device_id, actor_id, type, at, payload) values
  ('cccccccc-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000011',
   'aaaaaaaa-0000-4000-8000-000000000004', 'WRONG_CODE', public.app_now() - interval '13 months', '{"code_hint":"48"}'),
  ('cccccccc-0000-4000-8000-000000000001', 'dddddddd-0000-4000-8000-000000000011',
   'aaaaaaaa-0000-4000-8000-000000000004', 'WRONG_CODE', public.app_now() - interval '1 day', '{"code_hint":"48"}');
insert into public.notifications (user_id, title, body, read_at, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000004', 'stare przeczytane', 'x', public.app_now() - interval '100 days', public.app_now() - interval '100 days'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'stare nieprzeczytane', 'x', null, public.app_now() - interval '100 days'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'świeże przeczytane', 'x', public.app_now(), public.app_now());

select pg_temp.login('jan@demo.pl');
select throws_ok($$select public.purge_old_data()$$, '42501', 'Retencję uruchamia system albo MOSiR.',
  'mieszkaniec nie uruchomi retencji');

reset role;
select set_config('request.jwt.claims', '', true);
select ok((public.purge_old_data()->>'events_anonymized')::int >= 1, 'cron anonimizuje stare zdarzenia');
select is((select count(*) from public.events where at < public.app_now() - interval '12 months'
           and (actor_id is not null or payload <> '{}'::jsonb)), 0::bigint,
          'zdarzenie sprzed 13 miesięcy nie ma już osoby ani szczegółów');
select is((select count(*) from public.events where at < public.app_now() - interval '12 months' and type = 'WRONG_CODE'
           and facility_id = 'cccccccc-0000-4000-8000-000000000001'), 1::bigint,
          'zanonimizowane zdarzenie zostaje do statystyk (obiekt, typ, czas)');
select is((select actor_id from public.events where at > public.app_now() - interval '2 days' and type = 'WRONG_CODE'
           and payload->>'code_hint' = '48'), 'aaaaaaaa-0000-4000-8000-000000000004'::uuid,
          'świeże zdarzenie jest nietknięte');
select is((select array_agg(title order by title) from public.notifications
           where user_id = 'aaaaaaaa-0000-4000-8000-000000000004' and title in ('stare przeczytane', 'stare nieprzeczytane', 'świeże przeczytane')),
          array['stare nieprzeczytane', 'świeże przeczytane'],
          'usunięte jest tylko przeczytane powiadomienie starsze niż 90 dni');
select is((public.purge_old_data()->>'events_anonymized')::int, 0, 'drugie wywołanie nie ma nic do zrobienia');
select ok(not has_function_privilege('anon', 'public.purge_old_data()', 'execute'), 'anon nie uruchomi retencji');
select ok(exists (select 1 from public.audit_log where action = 'purge_old_data'),
          'każde uruchomienie retencji zostawia wpis w audit_log');

-- Zegar demo 3 lata do przodu nie przyspiesza niszczenia danych, a MOSiR nie kasuje audit_log.
insert into public.audit_log (actor_id, action, target_type, target_id, payload)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'remote_open', 'device', 'test', '{}');
update public.settings set value = to_jsonb('1100 days'::text) where key = 'demo_time_offset';
select pg_temp.login('mosir@demo.pl');
select is((public.purge_old_data()->>'audit_deleted')::int, 0, 'MOSiR (z konta) nie usuwa wpisów audit_log');
reset role;
select is((select actor_id from public.events where at > now() - interval '2 days' and type = 'WRONG_CODE'
           and payload->>'code_hint' = '48'), 'aaaaaaaa-0000-4000-8000-000000000004'::uuid,
          'przesunięty zegar demo nie anonimizuje świeżych zdarzeń');

select * from finish();
rollback;
