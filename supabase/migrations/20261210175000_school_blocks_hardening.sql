-- Utwardzenie S3 (przegląd bezpieczeństwa):
-- 1. Funkcje wewnętrzne: jawny revoke + sprawdzenie uprawnień w displace_reservations (obrona w głąb;
--    globalny revoke z 20261210110000 już blokował wywołanie – sprawdzone has_function_privilege).
-- 2. Blokada z początkiem w przeszłości przestawiała rozegrane rezerwacje → można było wyłudzić zwrot.
--    Teraz blokada zaczyna się najwcześniej „teraz”, a przestawiane są tylko niezakończone rezerwacje.
-- 3. resolve_conflict: wymaga zalogowania; zablokowane konto może wziąć zwrot, ale nie przenieść rezerwacji.

revoke execute on function public.displace_reservations(uuid, tstzrange, uuid, text) from public, anon, authenticated;
revoke execute on function public.assert_bookable(uuid, timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.displace_reservations(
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
  -- Obrona w głąb: funkcja jest wewnętrzna, ale i tak sprawdza uprawnienia wołającego.
  if not (public.is_super_admin() or public.is_facility_admin(p_facility_id)) then
    raise exception 'Brak uprawnień do blokowania tego obiektu.' using errcode = '42501';
  end if;
  select f.name into v_facility_name from public.facilities f where f.id = p_facility_id;

  for v_entry in
    select e.* from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'RESERVATION'
      and e.status in ('PENDING', 'PAID') and e.period && p_period
      and upper(e.period) > public.app_now()  -- rozegranych rezerwacji nie ruszamy (brak zwrotu za grę)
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

create or replace function public.add_school_block(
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

  -- Blokada działa najwcześniej od teraz – przeszłości nie przestawiamy.
  v_period := tstzrange(greatest(p_start, v_now), p_end, '[)');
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

create or replace function public.add_operator_block(p_facility_id uuid, p_start timestamptz, p_end timestamptz, p_reason text)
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
  perform public.assert_super_admin();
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
  v_period := tstzrange(greatest(p_start, v_now), p_end, '[)');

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

create or replace function public.resolve_conflict(p_entry_id uuid, p_new_start timestamptz default null)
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
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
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

  -- Zwrot zawsze możliwy; nowy termin (i nowy kod) tylko dla niezablokowanego konta.
  if exists (select 1 from public.profiles p where p.id = v_uid and p.blocked_at is not null)
     and not public.is_super_admin() then
    raise exception 'Konto jest zablokowane.' using errcode = '42501';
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
