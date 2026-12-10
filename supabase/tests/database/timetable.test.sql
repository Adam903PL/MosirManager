-- Stały plan lekcji: reguła tygodniowa, RLS i dosuwanie czasu szkoły poza 4 tygodnie z seeda.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;
-- Poniedziałek za 6 tygodni, 10:00 – poza blokami szkoły z seeda (4 tygodnie).
select set_config('test.far', (((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '42 days')::date
  + time '10:00') at time zone 'Europe/Warsaw')::text, true);

select pg_temp.login('dyrektor.a@demo.pl');
select is((select count(*) from public.school_timetable), 10::bigint,
          'dyrektor A widzi plan lekcji swoich 2 obiektów (pn–pt)');
select pg_temp.login('jan@demo.pl');
select is((select count(*) from public.school_timetable), 0::bigint, 'mieszkaniec nie widzi planu lekcji');
select throws_ok($$insert into public.school_timetable (facility_id, weekday, start_time, end_time)
  values ('cccccccc-0000-4000-8000-000000000001', 6, '09:00', '14:00')$$, '42501', null,
  'mieszkaniec nie zmieni planu lekcji');
select throws_ok($$select public.extend_school_timetable(28)$$, '42501', 'Plan lekcji dosuwa system albo MOSiR.',
  'mieszkaniec nie dosuwa planu');

reset role;
select is((select count(*) from public.calendar_entries e
           where e.facility_id = 'cccccccc-0000-4000-8000-000000000001' and e.kind = 'SCHOOL_BLOCK'
             and e.status = 'ACTIVE' and e.period @> current_setting('test.far')::timestamptz), 0::bigint,
          'za 6 tygodni seed nie ma już czasu szkoły');
-- Zegar demo 3 tygodnie do przodu, potem dzienny cron (bez użytkownika).
select set_config('request.jwt.claims', '', true);
update public.settings set value = to_jsonb('21 days'::text) where key = 'demo_time_offset';
select ok(public.extend_school_timetable(28) > 0, 'cron dosuwa plan lekcji z reguły');
select is((select count(*) from public.calendar_entries e
           where e.facility_id = 'cccccccc-0000-4000-8000-000000000001' and e.kind = 'SCHOOL_BLOCK'
             and e.status = 'ACTIVE' and e.created_by is null
             and e.period @> current_setting('test.far')::timestamptz), 1::bigint,
          'po dosunięciu poniedziałek 10:00 za 6 tygodni należy do szkoły (plan, którego nie da się zdjąć)');
select is(public.extend_school_timetable(28), 0, 'drugie wywołanie niczego nie dubluje');

select * from finish();
rollback;
