-- MosirManager – S3: szkoła zmienia plan. Blokady szkoły i MOSiR, podgląd kolizji,
-- przestawienie kolidujących rezerwacji (TO_RESCHEDULE + powiadomienie) i rozwiązanie konfliktu przez gracza.

-- ───────────────────────── wspólna walidacja terminu ─────────────────────────
-- Czy obiekt można zarezerwować na [p_start, p_end): pełna godzina, przyszłość, okno operatora, poza czasem szkoły.
create function public.assert_bookable(p_facility_id uuid, p_start timestamptz, p_end timestamptz)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_local_start timestamp := p_start at time zone 'Europe/Warsaw';
  v_local_end timestamp := p_end at time zone 'Europe/Warsaw';
begin
  if date_trunc('hour', v_local_start) <> v_local_start then
    raise exception 'Rezerwacja zaczyna się o pełnej godzinie.' using errcode = 'P0001';
  end if;
  if p_start < public.app_now() then
    raise exception 'Nie można rezerwować w przeszłości.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.operator_hours oh
    where oh.facility_id = p_facility_id
      and oh.weekday = extract(isodow from v_local_start)
      and v_local_end::date = v_local_start::date
      and v_local_start::time >= oh.open_time
      and v_local_end::time <= oh.close_time
  ) then
    raise exception 'Obiekt nie jest udostępniany w tych godzinach.' using errcode = 'P0001';
  end if;
  -- Czytelny komunikat; twardą gwarancję daje i tak constraint no_overlap.
  if exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'SCHOOL_BLOCK' and e.status = 'ACTIVE'
      and e.period && tstzrange(p_start, p_end, '[)')
  ) then
    raise exception 'W tym czasie obiekt należy do szkoły.' using errcode = 'P0001';
  end if;
end;
$$;

-- create_reservation korzysta teraz ze wspólnej walidacji (zachowanie bez zmian).
create or replace function public.create_reservation(
  p_facility_id uuid,
  p_start timestamptz,
  p_hours int,
  p_people int
)
returns table (entry_id uuid, payment_id uuid, amount_pln numeric, expires_at timestamptz, server_now timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz;
  v_facility public.facilities;
  v_end timestamptz;
  v_entry_id uuid;
  v_payment_id uuid;
  v_amount numeric;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.blocked_at is not null) then
    raise exception 'Konto jest zablokowane.' using errcode = '42501';
  end if;

  -- Jedna operacja naraz na obiekt: druga osoba czeka na koniec tej transakcji.
  perform pg_advisory_xact_lock(hashtextextended(p_facility_id::text, 0));
  perform public.expire_pending();
  v_now := public.app_now();

  select * into v_facility from public.facilities f where f.id = p_facility_id;
  if not found then
    raise exception 'Nie ma takiego obiektu.' using errcode = 'P0002';
  end if;
  if p_hours is null or p_hours not between 1 and 3 then
    raise exception 'Rezerwacja trwa od 1 do 3 godzin.' using errcode = 'P0001';
  end if;
  if p_people is null or p_people not between 1 and v_facility.capacity then
    raise exception 'Liczba osób musi być od 1 do %.', v_facility.capacity using errcode = 'P0001';
  end if;

  v_end := p_start + make_interval(hours => p_hours);
  perform public.assert_bookable(p_facility_id, p_start, v_end);

  if (select count(*) from public.calendar_entries e
      where e.organizer_id = v_uid and e.status = 'PENDING') >= 2 then
    raise exception 'Masz już 2 nieopłacone rezerwacje. Opłać je albo poczekaj, aż wygasną.' using errcode = 'P0001';
  end if;

  v_amount := v_facility.price_per_hour_pln * p_hours;
  v_expires := v_now + interval '15 minutes';

  begin
    insert into public.calendar_entries
      (facility_id, kind, period, status, organizer_id, people_count, created_by, expires_at)
    values
      (p_facility_id, 'RESERVATION', tstzrange(p_start, v_end, '[)'), 'PENDING', v_uid, p_people, v_uid, v_expires)
    returning id into v_entry_id;
  exception when exclusion_violation then
    raise exception 'Termin właśnie zajęty – wybierz inny.' using errcode = '23P01';
  end;

  insert into public.payments (entry_id, amount_pln)
  values (v_entry_id, v_amount)
  returning id into v_payment_id;

  return query select v_entry_id, v_payment_id, v_amount, v_expires, v_now;
end;
$$;

-- ───────────────────────── przestawienie kolidujących rezerwacji ─────────────────────────
-- PAID → TO_RESCHEDULE (kod unieważniony, gracz wybiera nowy termin albo zwrot).
-- PENDING → CANCELLED (nieopłacona, nie ma czego przenosić).
-- Każda zmiana: powiadomienie in-app + zdarzenie BLOCK_CONFLICT.
create function public.displace_reservations(
  p_facility_id uuid,
  p_period tstzrange,
  p_actor_id uuid,
  p_reason text
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry public.calendar_entries;
  v_facility_name text;
  v_when text;
  v_count int := 0;
begin
  select f.name into v_facility_name from public.facilities f where f.id = p_facility_id;

  for v_entry in
    select e.* from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'RESERVATION'
      and e.status in ('PENDING', 'PAID') and e.period && p_period
    for update
  loop
    v_when := to_char(lower(v_entry.period) at time zone 'Europe/Warsaw', 'DD.MM, HH24:MI');

    if v_entry.status = 'PAID' then
      update public.calendar_entries set status = 'TO_RESCHEDULE' where id = v_entry.id;
      update public.access_credentials set revoked_at = public.app_now()
      where entry_id = v_entry.id and revoked_at is null;
      insert into public.notifications (user_id, title, body, entry_id)
      values (v_entry.organizer_id, 'Twoja rezerwacja wymaga zmiany terminu',
              format('%s, %s – %s. Wybierz nowy termin albo zwrot pieniędzy.', v_facility_name, v_when, p_reason),
              v_entry.id);
    else
      update public.calendar_entries set status = 'CANCELLED', expires_at = null where id = v_entry.id;
      update public.payments set status = 'EXPIRED' where entry_id = v_entry.id and status = 'PENDING';
      insert into public.notifications (user_id, title, body, entry_id)
      values (v_entry.organizer_id, 'Rezerwacja anulowana',
              format('%s, %s – %s. Rezerwacja nie była opłacona, wybierz inny termin.', v_facility_name, v_when, p_reason),
              v_entry.id);
    end if;

    insert into public.events (facility_id, entry_id, actor_id, type, payload)
    values (p_facility_id, v_entry.id, p_actor_id, 'BLOCK_CONFLICT',
            jsonb_build_object('previous_status', v_entry.status, 'reason', p_reason));
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- ───────────────────────── podgląd kolizji (bez zmian w danych) ─────────────────────────
-- RODO: dyrektor widzi tylko termin, status i liczbę osób – bez danych organizatora.
create function public.preview_school_block(p_facility_id uuid, p_start timestamptz, p_end timestamptz)
returns table (entry_id uuid, starts_at timestamptz, ends_at timestamptz, status public.entry_status, people_count int)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.is_super_admin() or public.is_facility_admin(p_facility_id)) then
    raise exception 'Możesz blokować tylko obiekty swojej szkoły.' using errcode = '42501';
  end if;
  if p_end <= p_start then
    raise exception 'Koniec blokady musi być po początku.' using errcode = 'P0001';
  end if;

  perform public.expire_pending();

  return query
  select e.id, lower(e.period), upper(e.period), e.status, e.people_count
  from public.calendar_entries e
  where e.facility_id = p_facility_id and e.kind = 'RESERVATION'
    and e.status in ('PENDING', 'PAID') and e.period && tstzrange(p_start, p_end, '[)')
  order by lower(e.period);
end;
$$;

-- ───────────────────────── blokada szkoły ─────────────────────────
-- Zwykła: co najmniej 72 h wcześniej. Awaryjna: od razu (np. awaria, dzień otwarty ogłoszony nagle).
create function public.add_school_block(
  p_facility_id uuid,
  p_start timestamptz,
  p_end timestamptz,
  p_reason text,
  p_emergency boolean default false
)
returns table (block_id uuid, displaced int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz;
  v_period tstzrange;
  v_block_id uuid;
  v_displaced int;
begin
  if not (public.is_super_admin() or public.is_facility_admin(p_facility_id)) then
    raise exception 'Możesz blokować tylko obiekty swojej szkoły.' using errcode = '42501';
  end if;
  if p_end <= p_start then
    raise exception 'Koniec blokady musi być po początku.' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Podaj powód blokady.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_facility_id::text, 0));
  perform public.expire_pending();
  v_now := public.app_now();

  if p_end <= v_now then
    raise exception 'Blokada nie może być w przeszłości.' using errcode = 'P0001';
  end if;
  if not p_emergency and p_start < v_now + interval '72 hours' then
    raise exception 'Zwykłą blokadę dodajesz co najmniej 72 h wcześniej. Na krótszy termin użyj blokady awaryjnej.' using errcode = 'P0001';
  end if;

  v_period := tstzrange(p_start, p_end, '[)');
  v_displaced := public.displace_reservations(p_facility_id, v_period, v_uid, 'szkoła potrzebuje obiektu: ' || btrim(p_reason));

  begin
    insert into public.calendar_entries (facility_id, kind, period, status, reason, created_by)
    values (p_facility_id, 'SCHOOL_BLOCK', v_period, 'ACTIVE', btrim(p_reason), v_uid)
    returning id into v_block_id;
  exception when exclusion_violation then
    raise exception 'W tym czasie jest już inna blokada (szkoły lub MOSiR).' using errcode = 'P0001';
  end;

  if public.is_super_admin() then
    insert into public.audit_log (actor_id, action, target_type, target_id, payload)
    values (v_uid, 'add_school_block', 'calendar_entry', v_block_id::text,
            jsonb_build_object('emergency', p_emergency, 'displaced', v_displaced));
  end if;

  return query select v_block_id, v_displaced;
end;
$$;

-- ───────────────────────── blokada MOSiR (serwis, turniej) ─────────────────────────
create function public.add_operator_block(p_facility_id uuid, p_start timestamptz, p_end timestamptz, p_reason text)
returns table (block_id uuid, displaced int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_period tstzrange := tstzrange(p_start, p_end, '[)');
  v_block_id uuid;
  v_displaced int;
begin
  perform public.assert_super_admin();
  if p_end <= p_start then
    raise exception 'Koniec blokady musi być po początku.' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'Podaj powód blokady.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_facility_id::text, 0));
  perform public.expire_pending();

  if exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'SCHOOL_BLOCK' and e.status = 'ACTIVE' and e.period && v_period
  ) then
    raise exception 'Blokada MOSiR nie może wchodzić w czas szkoły.' using errcode = 'P0001';
  end if;

  v_displaced := public.displace_reservations(p_facility_id, v_period, v_uid, 'MOSiR: ' || btrim(p_reason));

  begin
    insert into public.calendar_entries (facility_id, kind, period, status, reason, created_by)
    values (p_facility_id, 'OPERATOR_BLOCK', v_period, 'ACTIVE', btrim(p_reason), v_uid)
    returning id into v_block_id;
  exception when exclusion_violation then
    raise exception 'W tym czasie jest już inna blokada MOSiR.' using errcode = 'P0001';
  end;

  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (v_uid, 'add_operator_block', 'calendar_entry', v_block_id::text, jsonb_build_object('displaced', v_displaced));
  return query select v_block_id, v_displaced;
end;
$$;

-- ───────────────────────── gracz rozwiązuje konflikt ─────────────────────────
-- p_new_start = null → zwrot pieniędzy; inaczej przeniesienie na nowy termin o tej samej długości + nowy kod.
create function public.resolve_conflict(p_entry_id uuid, p_new_start timestamptz default null)
returns public.entry_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.calendar_entries;
  v_new_period tstzrange;
begin
  select * into v_entry from public.calendar_entries e where e.id = p_entry_id for update;
  if not found or v_entry.kind <> 'RESERVATION' then
    raise exception 'Nie ma takiej rezerwacji.' using errcode = 'P0002';
  end if;
  if v_entry.organizer_id is distinct from v_uid and not public.is_super_admin() then
    raise exception 'To nie jest Twoja rezerwacja.' using errcode = '42501';
  end if;
  if v_entry.status <> 'TO_RESCHEDULE' then
    raise exception 'Ta rezerwacja nie czeka na zmianę terminu.' using errcode = 'P0001';
  end if;

  if p_new_start is null then
    update public.calendar_entries set status = 'REFUNDED' where id = v_entry.id;
    update public.payments set status = 'REFUNDED' where entry_id = v_entry.id and status = 'PAID';
    return 'REFUNDED';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_entry.facility_id::text, 0));
  perform public.expire_pending();

  v_new_period := tstzrange(p_new_start, p_new_start + (upper(v_entry.period) - lower(v_entry.period)), '[)');
  perform public.assert_bookable(v_entry.facility_id, lower(v_new_period), upper(v_new_period));

  begin
    update public.calendar_entries set period = v_new_period, status = 'PAID' where id = v_entry.id;
  exception when exclusion_violation then
    raise exception 'Termin właśnie zajęty – wybierz inny.' using errcode = '23P01';
  end;

  perform public.issue_credential(
    v_entry.facility_id, 'BOOKING', v_entry.id,
    lower(v_new_period) - interval '10 minutes', upper(v_new_period)
  );
  return 'PAID';
end;
$$;

grant execute on function public.preview_school_block(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.add_school_block(uuid, timestamptz, timestamptz, text, boolean) to authenticated;
grant execute on function public.add_operator_block(uuid, timestamptz, timestamptz, text) to authenticated;
grant execute on function public.resolve_conflict(uuid, timestamptz) to authenticated;
-- assert_bookable, displace_reservations: tylko wewnętrznie.
