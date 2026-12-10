-- S8: światło włącza się na start opłaconej rezerwacji i gaśnie 5 min po końcu; między rezerwacjami nie gaśnie.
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
create function pg_temp.at_mon(p_time time) returns timestamptz language sql as $$
  select ((date_trunc('week', now() at time zone 'Europe/Warsaw') + interval '7 days')::date + p_time) at time zone 'Europe/Warsaw';
$$;
-- Ustaw zegar demo i przelicz automatykę (jak cron co minutę).
create function pg_temp.tick(p_time time) returns void language plpgsql as $$
begin
  update public.settings set value = to_jsonb((pg_temp.at_mon(p_time) - now())::text) where key = 'demo_time_offset';
  perform public.expire_pending();
end $$;
create function pg_temp.light(p_type public.event_type) returns bigint language sql as $$
  -- Tylko zdarzenia rezerwacji z tego testu (seed ma własne zdarzenia światła).
  select count(*) from public.events x
  where x.device_id = 'dddddddd-0000-4000-8000-000000000013' and x.type = p_type
    and x.entry_id in (select e.id from public.calendar_entries e
                       where e.organizer_id = 'aaaaaaaa-0000-4000-8000-000000000004'
                         and lower(e.period) >= pg_temp.at_mon('00:00'));
$$;
grant execute on function pg_temp.login(text), pg_temp.at_mon(time) to authenticated;

-- Jan: poniedziałek 18–19 i 19–20 na Orliku Husarska (dwie rezerwacje jedna po drugiej).
select pg_temp.tick('12:00');
select pg_temp.login('jan@demo.pl');
select public.pay_reservation(r.payment_id, 'CARD')
from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.at_mon('18:00'), 1, 10) r;
select public.pay_reservation(r.payment_id, 'CARD')
from public.create_reservation('cccccccc-0000-4000-8000-000000000001', pg_temp.at_mon('19:00'), 1, 10) r;
reset role;

select pg_temp.tick('17:50');
select is(pg_temp.light('LIGHT_ON'), 0::bigint, 'przed rezerwacją światło jest zgaszone');
select pg_temp.tick('18:01');
select is(pg_temp.light('LIGHT_ON'), 1::bigint, 'start opłaconej rezerwacji → LIGHT_ON');
select pg_temp.tick('18:02');
select is(pg_temp.light('LIGHT_ON'), 1::bigint, 'kolejne przeliczenie nie dubluje zdarzenia');
select pg_temp.tick('19:06');
select is(pg_temp.light('LIGHT_OFF'), 0::bigint, 'między rezerwacjami jedna po drugiej światło nie gaśnie');
select is(pg_temp.light('LIGHT_ON'), 2::bigint, 'druga rezerwacja ma własne LIGHT_ON');
select pg_temp.tick('20:03');
select is(pg_temp.light('LIGHT_OFF'), 0::bigint, 'do 5 min po końcu światło jeszcze świeci');
select pg_temp.tick('20:06');
select is(pg_temp.light('LIGHT_OFF'), 1::bigint, '5 min po końcu ostatniej rezerwacji → LIGHT_OFF');
select pg_temp.tick('20:10');
select is(pg_temp.light('LIGHT_OFF'), 1::bigint, 'zgaszone światło nie dostaje kolejnych LIGHT_OFF');

select * from finish();
rollback;
