-- Ochrona lekcji: dyspozytor nie otworzy zamka ani nie wyda kodu serwisowego w czasie szkoły
-- bez trybu awaryjnego i powodu. Zdarzenie niesie emergency/during_lesson, więc szkoła widzi je w swoim panelu.

create function public.school_time_overlaps(p_facility_id uuid, p_period tstzrange)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.calendar_entries e
    where e.facility_id = p_facility_id
      and e.kind = 'SCHOOL_BLOCK'
      and e.status = 'ACTIVE'
      and e.period && p_period
  );
$$;

create function public.assert_lesson_override(
  p_during_lesson boolean,
  p_emergency boolean,
  p_reason text,
  p_action text
)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_during_lesson and not p_emergency then
    raise exception 'Trwają zajęcia szkolne – % tylko w trybie awaryjnym, z podaniem powodu.', p_action
      using errcode = 'P0001', hint = 'LESSON_IN_PROGRESS';
  end if;
  if p_emergency and p_reason is null then
    raise exception 'Podaj powód działania awaryjnego.' using errcode = 'P0001';
  end if;
end;
$$;
-- school_time_overlaps, assert_lesson_override: tylko wewnętrznie.

drop function public.remote_open(uuid, text);
drop function public.issue_service_code(uuid, int);

create function public.remote_open(p_device_id uuid, p_reason text default null, p_emergency boolean default false)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device public.devices;
  v_event_id bigint;
  v_now timestamptz := public.app_now();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_emergency boolean := coalesce(p_emergency, false);
  v_during_lesson boolean;
begin
  perform public.assert_super_admin();

  select * into v_device from public.devices d where d.id = p_device_id;
  if not found then
    raise exception 'Nie ma takiego urządzenia.' using errcode = 'P0002';
  end if;
  if v_device.kind not in ('PADLOCK', 'DOOR_READER', 'TURNSTILE') then
    raise exception 'To urządzenie nie jest zamkiem.' using errcode = 'P0001';
  end if;
  if not v_device.online then
    raise exception 'Zamek jest offline – wydaj kod serwisowy albo wyślij serwis z kluczem awaryjnym.' using errcode = 'P0001';
  end if;

  v_during_lesson := public.school_time_overlaps(v_device.facility_id, tstzrange(v_now, v_now, '[]'));
  perform public.assert_lesson_override(v_during_lesson, v_emergency, v_reason, 'zdalne otwarcie');

  insert into public.events (facility_id, device_id, actor_id, type, payload)
  values (v_device.facility_id, v_device.id, auth.uid(), 'REMOTE_OPEN',
          jsonb_build_object('reason', v_reason, 'emergency', v_emergency, 'during_lesson', v_during_lesson))
  returning id into v_event_id;
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'remote_open', 'device', v_device.id::text,
          jsonb_build_object('reason', v_reason, 'emergency', v_emergency, 'during_lesson', v_during_lesson));
  return v_event_id;
end;
$$;
grant execute on function public.remote_open(uuid, text, boolean) to authenticated;

create function public.issue_service_code(
  p_facility_id uuid,
  p_minutes int default 30,
  p_emergency boolean default false,
  p_reason text default null
)
returns table (credential_id uuid, pin char(6), qr_token text, valid_to timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_credential_id uuid;
  v_valid_to timestamptz;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_emergency boolean := coalesce(p_emergency, false);
  v_during_lesson boolean;
begin
  perform public.assert_super_admin();
  if not exists (select 1 from public.facilities f where f.id = p_facility_id) then
    raise exception 'Nie ma takiego obiektu.' using errcode = 'P0002';
  end if;
  if p_minutes is null or p_minutes not between 5 and 240 then
    raise exception 'Kod serwisowy może działać od 5 do 240 minut.' using errcode = 'P0001';
  end if;
  v_valid_to := v_now + make_interval(mins => p_minutes);
  v_during_lesson := public.school_time_overlaps(p_facility_id, tstzrange(v_now, v_valid_to, '[)'));
  perform public.assert_lesson_override(v_during_lesson, v_emergency, v_reason, 'kod serwisowy');

  v_credential_id := public.issue_credential(
    p_facility_id, 'SERVICE', null, v_now, v_valid_to
  );

  insert into public.events (facility_id, actor_id, type, payload)
  values (p_facility_id, auth.uid(), 'SERVICE_CODE', jsonb_build_object('credential_id', v_credential_id, 'minutes', p_minutes, 'valid_to', v_valid_to,
                            'reason', v_reason, 'emergency', v_emergency, 'during_lesson', v_during_lesson));
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'issue_service_code', 'facility', p_facility_id::text,
          jsonb_build_object('minutes', p_minutes, 'reason', v_reason, 'emergency', v_emergency, 'during_lesson', v_during_lesson));

  return query
  select c.id, c.pin, c.qr_token, c.valid_to from public.access_credentials c where c.id = v_credential_id;
end;
$$;
grant execute on function public.issue_service_code(uuid, int, boolean, text) to authenticated;
