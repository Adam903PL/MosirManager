-- Scalanie blokad szkoły w jednej transakcji; blokady operatora nadal kolidują.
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
  v_existing public.calendar_entries;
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
  -- Aktywne szkolne okresy są rozłączne (EXCLUDE), więc jeden przebieg daje ich sumę
  -- z nowym okresem. Zachowujemy stare wpisy jako historię zamiast je usuwać.
  for v_existing in
    select e.* from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'SCHOOL_BLOCK'
      and e.status = 'ACTIVE' and e.period && v_period
    order by lower(e.period)
    for update
  loop
    v_period := tstzrange(least(lower(v_period), lower(v_existing.period)),
                         greatest(upper(v_period), upper(v_existing.period)), '[)');
    update public.calendar_entries set status = 'CANCELLED' where id = v_existing.id;
  end loop;

  if exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'OPERATOR_BLOCK'
      and e.status = 'ACTIVE' and e.period && v_period
  ) then
    raise exception 'W tym czasie jest już inna blokada (szkoły lub MOSiR).' using errcode = 'P0001';
  end if;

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


revoke execute on function public.add_school_block(uuid, timestamptz, timestamptz, text, boolean) from public, anon, authenticated;
grant execute on function public.add_school_block(uuid, timestamptz, timestamptz, text, boolean) to authenticated;

-- Zdjęcie blokady nie reaktywuje rezerwacji ani kodów przestawionych przy jej dodaniu.
create function public.remove_school_block(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_block public.calendar_entries;
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  select * into v_block from public.calendar_entries e where e.id = p_block_id;
  if not found then
    raise exception 'Nie ma takiej blokady.' using errcode = 'P0002';
  end if;
  if not (public.is_super_admin() or public.is_facility_admin(v_block.facility_id)) then
    raise exception 'Możesz zdejmować tylko blokady swojej szkoły.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_block.facility_id::text, 0));
  select * into v_block from public.calendar_entries e where e.id = p_block_id for update;
  if v_block.kind <> 'SCHOOL_BLOCK' or v_block.status <> 'ACTIVE' then
    raise exception 'Można zdjąć tylko aktywną blokadę szkoły.' using errcode = 'P0001';
  end if;
  if upper(v_block.period) <= public.app_now() then
    raise exception 'Nie można zdjąć zakończonej blokady.' using errcode = 'P0001';
  end if;

  update public.calendar_entries set status = 'CANCELLED' where id = v_block.id;
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'remove_school_block', 'calendar_entry', v_block.id::text,
          jsonb_build_object('facility_id', v_block.facility_id, 'period', v_block.period::text, 'reason', v_block.reason));
end;
$$;
revoke execute on function public.remove_school_block(uuid) from public, anon, authenticated;
grant execute on function public.remove_school_block(uuid) to authenticated;
