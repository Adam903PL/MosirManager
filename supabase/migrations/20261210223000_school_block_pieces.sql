-- Blokada szkoły wypełnia tylko luki w istniejącym czasie szkoły zamiast scalać okresy.
-- Poprzednia wersja (20261210222000) anulowała plan lekcji pod nową blokadą, więc zdjęcie
-- np. remontu usuwało też lekcje i otwierało czas szkoły na rezerwacje komercyjne.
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
  v_free tstzmultirange;
  v_piece tstzrange;
  v_block_id uuid;
  v_first_id uuid;
  v_pieces int := 0;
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

  if exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id and e.kind = 'OPERATOR_BLOCK'
      and e.status = 'ACTIVE' and e.period && v_period
  ) then
    raise exception 'W tym czasie jest już inna blokada (szkoły lub MOSiR).' using errcode = 'P0001';
  end if;

  -- Części okresu, które jeszcze nie należą do szkoły (aktywne bloki szkoły są rozłączne).
  select tstzmultirange(v_period) - coalesce(range_agg(e.period), '{}'::tstzmultirange)
    into v_free
  from public.calendar_entries e
  where e.facility_id = p_facility_id and e.kind = 'SCHOOL_BLOCK'
    and e.status = 'ACTIVE' and e.period && v_period;

  if isempty(v_free) then
    raise exception 'W tym czasie obiekt już należy do szkoły.' using errcode = 'P0001';
  end if;

  v_displaced := public.displace_reservations(p_facility_id, v_period, v_uid, 'szkoła potrzebuje obiektu: ' || btrim(p_reason));

  -- Części jednej blokady mają wspólne created_at/created_by/reason – tak zdejmuje je remove_school_block.
  for v_piece in select u.r from unnest(v_free) as u (r) order by lower(u.r) loop
    begin
      insert into public.calendar_entries (facility_id, kind, period, status, reason, created_by)
      values (p_facility_id, 'SCHOOL_BLOCK', v_piece, 'ACTIVE', btrim(p_reason), v_uid)
      returning id into v_block_id;
    exception when exclusion_violation then
      raise exception 'W tym czasie jest już inna blokada (szkoły lub MOSiR).' using errcode = 'P0001';
    end;
    v_first_id := coalesce(v_first_id, v_block_id);
    v_pieces := v_pieces + 1;
  end loop;

  if public.is_super_admin() then
    insert into public.audit_log (actor_id, action, target_type, target_id, payload)
    values (v_uid, 'add_school_block', 'calendar_entry', v_first_id::text,
            jsonb_build_object('emergency', p_emergency, 'displaced', v_displaced, 'pieces', v_pieces));
  end if;

  return query select v_first_id, v_displaced;
end;
$$;

revoke execute on function public.add_school_block(uuid, timestamptz, timestamptz, text, boolean) from public, anon, authenticated;
grant execute on function public.add_school_block(uuid, timestamptz, timestamptz, text, boolean) to authenticated;

-- Zdejmuje blokadę dodaną przez szkołę/MOSiR (wszystkie jej części). Stałego planu lekcji
-- (wpisy bez autora z harmonogramu) nie da się zdjąć – to nie jest edytor harmonogramu.
-- Zdjęcie nie reaktywuje rezerwacji ani kodów przestawionych przy dodaniu blokady.
create or replace function public.remove_school_block(p_block_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_block public.calendar_entries;
  v_now timestamptz;
  v_removed int;
  v_periods text;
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
  v_now := public.app_now();
  select * into v_block from public.calendar_entries e where e.id = p_block_id for update;
  if v_block.kind <> 'SCHOOL_BLOCK' or v_block.status <> 'ACTIVE' then
    raise exception 'Można zdjąć tylko aktywną blokadę szkoły.' using errcode = 'P0001';
  end if;
  if v_block.created_by is null then
    raise exception 'Stałego planu lekcji nie zdejmujesz tutaj – to część harmonogramu szkoły.' using errcode = 'P0001';
  end if;
  if upper(v_block.period) <= v_now then
    raise exception 'Nie można zdjąć zakończonej blokady.' using errcode = 'P0001';
  end if;

  with removed as (
    update public.calendar_entries e set status = 'CANCELLED'
    where e.facility_id = v_block.facility_id and e.kind = 'SCHOOL_BLOCK' and e.status = 'ACTIVE'
      and e.created_by = v_block.created_by and e.created_at = v_block.created_at
      and e.reason is not distinct from v_block.reason
      and upper(e.period) > v_now
    returning e.period
  )
  select count(*), string_agg(r.period::text, ', ' order by lower(r.period)) into v_removed, v_periods
  from removed r;

  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'remove_school_block', 'calendar_entry', v_block.id::text,
          jsonb_build_object('facility_id', v_block.facility_id, 'periods', v_periods,
                             'pieces', v_removed, 'reason', v_block.reason));
end;
$$;

revoke execute on function public.remove_school_block(uuid) from public, anon, authenticated;
grant execute on function public.remove_school_block(uuid) to authenticated;
