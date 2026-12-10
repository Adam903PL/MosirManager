-- Raport pilotażu dla gminy (S9) i wskaźniki pulpitu: wykorzystanie czasu operatora, przychód,
-- otwarcia kodem i incydenty per obiekt. MOSiR widzi wszystkie obiekty, dyrektor – obiekty swoich szkół.
-- Cel pilotażu: wykorzystanie bazowe (settings.pilot_baseline_pct, założenie do potwierdzenia z gminą) × 1,5.

insert into public.settings (key, value) values ('pilot_baseline_pct', '30'::jsonb)
on conflict (key) do nothing;

create function public.pilot_report(p_from date, p_to date)
returns table (
  facility_id uuid,
  facility_name text,
  facility_type text,
  school_id uuid,
  school_name text,
  offered_hours numeric,
  booked_hours numeric,
  utilization_pct numeric,
  revenue_pln numeric,
  paid_reservations int,
  cancelled_reservations int,
  expired_reservations int,
  entries int,
  incidents int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_super boolean := public.is_super_admin();
  v_start timestamptz;
  v_end timestamptz;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if not v_super and not exists (select 1 from public.school_admins sa where sa.user_id = v_uid) then
    raise exception 'Raport jest dostępny dla MOSiR i dyrektorów szkół.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Nieprawidłowy zakres dat.' using errcode = 'P0001';
  end if;
  if p_to - p_from > 91 then
    raise exception 'Raport obejmuje najwyżej 92 dni.' using errcode = 'P0001';
  end if;

  v_start := p_from::timestamp at time zone 'Europe/Warsaw';
  v_end := (p_to + 1)::timestamp at time zone 'Europe/Warsaw';

  return query
  with fac as (
    select f.id, f.name, f.type::text as type, s.id as school_id, s.name as school_name
    from public.facilities f
    join public.schools s on s.id = f.school_id
    where v_super or public.is_school_admin(f.school_id)
  ),
  windows as (
    -- Okno operatora każdego dnia zakresu (dni i godziny w Europe/Warsaw).
    select oh.facility_id,
           tstzrange((d.day + oh.open_time) at time zone 'Europe/Warsaw',
                     (d.day + oh.close_time) at time zone 'Europe/Warsaw', '[)') as w
    from generate_series(p_from, p_to, interval '1 day') as d (day)
    join public.operator_hours oh
      on oh.weekday = extract(isodow from d.day) and oh.facility_id in (select fac.id from fac)
  ),
  offered as (
    -- Okno minus czas szkoły i blokady operatora = godziny realnie wystawione do sprzedaży.
    select w.facility_id, sum(extract(epoch from upper(r.piece) - lower(r.piece))) / 3600 as hours
    from windows w
    cross join lateral unnest(
      tstzmultirange(w.w) - coalesce(
        (select range_agg(e.period) from public.calendar_entries e
         where e.facility_id = w.facility_id and e.kind in ('SCHOOL_BLOCK', 'OPERATOR_BLOCK')
           and e.status = 'ACTIVE' and e.period && w.w),
        '{}'::tstzmultirange)
    ) as r (piece)
    group by w.facility_id
  ),
  res as (
    select e.facility_id,
           sum(case when e.status = 'PAID'
                    then extract(epoch from upper(e.period * tstzrange(v_start, v_end)) - lower(e.period * tstzrange(v_start, v_end))) / 3600
                    else 0 end) as booked,
           count(*) filter (where e.status = 'PAID') as paid,
           count(*) filter (where e.status in ('CANCELLED', 'REFUNDED')) as cancelled,
           count(*) filter (where e.status = 'EXPIRED') as expired
    from public.calendar_entries e
    where e.kind = 'RESERVATION' and e.period && tstzrange(v_start, v_end)
    group by e.facility_id
  ),
  money as (
    select e.facility_id, sum(p.amount_pln) as revenue
    from public.payments p
    join public.calendar_entries e on e.id = p.entry_id
    where p.status = 'PAID' and lower(e.period) >= v_start and lower(e.period) < v_end
    group by e.facility_id
  ),
  ev as (
    select x.facility_id, count(*) as opens
    from public.events x
    where x.type = 'OPEN_OK' and x.at >= v_start and x.at < v_end
    group by x.facility_id
  ),
  al as (
    select a.facility_id, count(*) as n
    from public.alerts a
    where a.created_at >= v_start and a.created_at < v_end
    group by a.facility_id
  )
  select fac.id, fac.name, fac.type, fac.school_id, fac.school_name,
         round(coalesce(o.hours, 0), 1),
         round(coalesce(r.booked, 0), 1),
         case when coalesce(o.hours, 0) > 0 then round(100 * coalesce(r.booked, 0) / o.hours, 1) else 0 end,
         coalesce(m.revenue, 0),
         coalesce(r.paid, 0)::int,
         coalesce(r.cancelled, 0)::int,
         coalesce(r.expired, 0)::int,
         coalesce(ev.opens, 0)::int,
         coalesce(al.n, 0)::int
  from fac
  left join offered o on o.facility_id = fac.id
  left join res r on r.facility_id = fac.id
  left join money m on m.facility_id = fac.id
  left join ev on ev.facility_id = fac.id
  left join al on al.facility_id = fac.id
  order by fac.school_name, fac.name;
end;
$$;
grant execute on function public.pilot_report(date, date) to authenticated;
