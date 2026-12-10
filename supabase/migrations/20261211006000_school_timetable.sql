-- Stały plan lekcji jako reguła tygodniowa szkoły. extend_school_timetable dosuwa z niej SCHOOL_BLOCK
-- (created_by = null, czyli plan, którego nie zdejmie remove_school_block) na p_days dni do przodu,
-- tylko w lukach – nie rusza istniejących wpisów. Cron robi to codziennie, więc czas szkoły nie kończy się po seedzie.

create table public.school_timetable (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities (id) on delete cascade,
  weekday int not null check (weekday between 1 and 7), -- 1 = pn … 7 = nd, jak isodow
  start_time time not null,
  end_time time not null,
  reason text not null default 'Zajęcia szkolne',
  check (end_time > start_time),
  unique (facility_id, weekday, start_time)
);

alter table public.school_timetable enable row level security;
revoke all on public.school_timetable from anon;
revoke insert, update, delete, truncate on public.school_timetable from authenticated;
create policy "school_timetable: read staff" on public.school_timetable for select to authenticated
  using (
    public.is_super_admin()
    or exists (select 1 from public.facilities f where f.id = facility_id and public.is_school_admin(f.school_id))
  );

create function public.extend_school_timetable(p_days int default 28)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_today date := (public.app_now() at time zone 'Europe/Warsaw')::date;
  v_slot record;
  v_added int := 0;
  v_n int;
begin
  -- Cron (bez użytkownika) albo MOSiR.
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Plan lekcji dosuwa system albo MOSiR.' using errcode = '42501';
  end if;
  if p_days is null or p_days not between 1 and 60 then
    raise exception 'Plan lekcji dosuwamy na 1–60 dni.' using errcode = 'P0001';
  end if;

  for v_slot in
    select t.facility_id, t.reason,
           tstzrange((d.day::date + t.start_time) at time zone 'Europe/Warsaw',
                     (d.day::date + t.end_time) at time zone 'Europe/Warsaw', '[)') as w
    from generate_series(v_today, v_today + p_days, interval '1 day') as d (day)
    join public.school_timetable t on t.weekday = extract(isodow from d.day)
  loop
    -- Ten sam zamek co przy blokadach szkoły i rezerwacjach tego obiektu.
    perform pg_advisory_xact_lock(hashtextextended(v_slot.facility_id::text, 0));
    insert into public.calendar_entries (facility_id, kind, period, status, reason)
    select v_slot.facility_id, 'SCHOOL_BLOCK', g.piece, 'ACTIVE', v_slot.reason
    from unnest(
      tstzmultirange(v_slot.w) - coalesce(
        (select range_agg(e.period) from public.calendar_entries e
         where e.facility_id = v_slot.facility_id and e.status in ('ACTIVE', 'PENDING', 'PAID')
           and e.period && v_slot.w),
        '{}'::tstzmultirange)
    ) as g (piece)
    where upper(g.piece) > v_now;
    get diagnostics v_n = row_count;
    v_added := v_added + v_n;
  end loop;
  return v_added;
end;
$$;
grant execute on function public.extend_school_timetable(int) to authenticated;

-- Reguły dla istniejących obiektów (Cloud); lokalnie obiekty dodaje seed, który wstawia te same reguły.
insert into public.school_timetable (facility_id, weekday, start_time, end_time)
select f.id, d.weekday, time '07:30', time '16:00'
from public.facilities f cross join generate_series(1, 5) as d (weekday)
on conflict do nothing;

select public.extend_school_timetable(28);
select cron.schedule('extend-school-timetable', '10 0 * * *', 'select public.extend_school_timetable(28)');
