-- MosirManager – RPC dyspozytora i urządzeń (S7): stan urządzeń, alerty, zadania serwisu,
-- zdalne otwarcie, kod serwisowy. Każda akcja super admina trafia do audit_log.

create function public.assert_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Tę operację może wykonać tylko MOSiR.' using errcode = '42501';
  end if;
end;
$$;

-- ───────────────────────── urządzenie raportuje stan (symulator) ─────────────────────────
-- Bateria < 20% → ALERT_BATTERY + zadanie dla serwisu. Przejście w offline → ALERT_OFFLINE.
-- Bez duplikatów: nowy alert tylko, gdy nie ma otwartego alertu tego typu dla urządzenia.
create function public.report_device_status(
  p_device_id uuid,
  p_device_secret text,
  p_battery_pct int,
  p_online boolean
)
returns table (alert_type public.event_type, alert_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_low_battery constant int := 20;
  v_device public.devices;
  v_event_id bigint;
  v_alert_id uuid;
begin
  if not exists (
    select 1 from public.device_secrets s where s.device_id = p_device_id and s.secret = p_device_secret
  ) then
    raise exception 'Nieautoryzowane urządzenie.' using errcode = '42501';
  end if;
  if p_battery_pct is not null and p_battery_pct not between 0 and 100 then
    raise exception 'Poziom baterii musi być od 0 do 100.' using errcode = 'P0001';
  end if;

  select * into v_device from public.devices d where d.id = p_device_id for update;
  update public.devices set battery_pct = p_battery_pct, online = p_online where id = p_device_id;

  if p_battery_pct is not null and p_battery_pct < c_low_battery and not exists (
    select 1 from public.alerts a where a.device_id = p_device_id and a.type = 'ALERT_BATTERY' and a.status <> 'RESOLVED'
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, p_device_id, 'ALERT_BATTERY', jsonb_build_object('battery_pct', p_battery_pct))
    returning id into v_event_id;
    insert into public.alerts (event_id, facility_id, device_id, type)
    values (v_event_id, v_device.facility_id, p_device_id, 'ALERT_BATTERY')
    returning id into v_alert_id;
    insert into public.service_tasks (alert_id, facility_id, device_id, description)
    values (v_alert_id, v_device.facility_id, p_device_id,
            format('Wymień baterię: %s (%s%%).', v_device.name, p_battery_pct));
    return query select 'ALERT_BATTERY'::public.event_type, v_alert_id;
  end if;

  if v_device.online and not p_online and not exists (
    select 1 from public.alerts a where a.device_id = p_device_id and a.type = 'ALERT_OFFLINE' and a.status <> 'RESOLVED'
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, p_device_id, 'ALERT_OFFLINE', '{}'::jsonb)
    returning id into v_event_id;
    insert into public.alerts (event_id, facility_id, device_id, type)
    values (v_event_id, v_device.facility_id, p_device_id, 'ALERT_OFFLINE')
    returning id into v_alert_id;
    return query select 'ALERT_OFFLINE'::public.event_type, v_alert_id;
  end if;
end;
$$;

-- ───────────────────────── zdalne otwarcie ─────────────────────────
create function public.remote_open(p_device_id uuid, p_reason text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device public.devices;
  v_event_id bigint;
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

  insert into public.events (facility_id, device_id, actor_id, type, payload)
  values (v_device.facility_id, v_device.id, auth.uid(), 'REMOTE_OPEN', jsonb_build_object('reason', p_reason))
  returning id into v_event_id;
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'remote_open', 'device', v_device.id::text, jsonb_build_object('reason', p_reason));
  return v_event_id;
end;
$$;

-- ───────────────────────── kod serwisowy (domyślnie 30 min) ─────────────────────────
create function public.issue_service_code(p_facility_id uuid, p_minutes int default 30)
returns table (credential_id uuid, pin char(6), qr_token text, valid_to timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_credential_id uuid;
begin
  perform public.assert_super_admin();
  if not exists (select 1 from public.facilities f where f.id = p_facility_id) then
    raise exception 'Nie ma takiego obiektu.' using errcode = 'P0002';
  end if;
  if p_minutes is null or p_minutes not between 5 and 240 then
    raise exception 'Kod serwisowy może działać od 5 do 240 minut.' using errcode = 'P0001';
  end if;

  v_credential_id := public.issue_credential(
    p_facility_id, 'SERVICE', null, v_now, v_now + make_interval(mins => p_minutes)
  );

  insert into public.events (facility_id, actor_id, type, payload)
  values (p_facility_id, auth.uid(), 'SERVICE_CODE', jsonb_build_object('credential_id', v_credential_id, 'minutes', p_minutes));
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'issue_service_code', 'facility', p_facility_id::text, jsonb_build_object('minutes', p_minutes));

  return query
  select c.id, c.pin, c.qr_token, c.valid_to from public.access_credentials c where c.id = v_credential_id;
end;
$$;

-- ───────────────────────── alerty i zadania serwisu ─────────────────────────
create function public.set_alert_status(p_alert_id uuid, p_status public.alert_status)
returns public.alert_status
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  update public.alerts set status = p_status where id = p_alert_id;
  if not found then
    raise exception 'Nie ma takiego alertu.' using errcode = 'P0002';
  end if;
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'set_alert_status', 'alert', p_alert_id::text, jsonb_build_object('status', p_status));
  return p_status;
end;
$$;

-- Zamknięcie zadania serwisu rozwiązuje też alert, z którego powstało.
create function public.complete_service_task(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alert_id uuid;
begin
  perform public.assert_super_admin();
  update public.service_tasks set status = 'DONE' where id = p_task_id returning alert_id into v_alert_id;
  if not found then
    raise exception 'Nie ma takiego zadania.' using errcode = 'P0002';
  end if;
  update public.alerts set status = 'RESOLVED' where id = v_alert_id;
  insert into public.audit_log (actor_id, action, target_type, target_id)
  values (auth.uid(), 'complete_service_task', 'service_task', p_task_id::text);
end;
$$;

grant execute on function public.report_device_status(uuid, text, int, boolean) to anon, authenticated;
grant execute on function public.remote_open(uuid, text) to authenticated;
grant execute on function public.issue_service_code(uuid, int) to authenticated;
grant execute on function public.set_alert_status(uuid, public.alert_status) to authenticated;
grant execute on function public.complete_service_task(uuid) to authenticated;
-- assert_super_admin: tylko wewnętrznie.
