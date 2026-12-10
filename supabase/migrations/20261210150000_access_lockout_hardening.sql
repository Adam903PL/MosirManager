-- Utwardzenie validate_access (drugi przegląd bezpieczeństwa):
-- 1. Wyścig (TOCTOU): równoległe próby mogły przejść limit, zanim licznik się zaktualizował.
--    → blokada doradcza per obiekt na czas sprawdzenia i zapisu próby.
-- 2. Lockout blokował też kod SERWISOWY, który MOSiR wydaje właśnie w czasie incydentu.
--    → ważny kod SERVICE omija lockout. Kody rezerwacji nadal są blokowane (świadomy kompromis:
--    wyjątek dla trafionych kodów rezerwacji przywróciłby zgadywanie bez limitu).
create or replace function public.validate_access(p_device_id uuid, p_device_secret text, p_code text)
returns table (granted boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_max_failures constant int := 5;
  c_window constant interval := '10 minutes';
  v_now timestamptz := public.app_now();
  v_device public.devices;
  v_credential public.access_credentials;
  v_via text := case when p_code ~ '^[0-9]{6}$' then 'PIN' else 'QR' end;
  v_failures int;
  v_event_id bigint;
begin
  if not exists (
    select 1 from public.device_secrets s where s.device_id = p_device_id and s.secret = p_device_secret
  ) then
    raise exception 'Nieautoryzowane urządzenie.' using errcode = '42501';
  end if;

  select * into v_device from public.devices d where d.id = p_device_id;

  if not exists (
    select 1 from public.access_paths ap where ap.device_id = v_device.id and ap.facility_id = v_device.facility_id
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'OPEN_DENIED', jsonb_build_object('via', v_via, 'reason', 'not_on_path'));
    return query select false, 'To urządzenie nie przyjmuje kodów.';
    return;
  end if;

  -- Jedna próba naraz na obiekt: licznik i zapis próby są spójne.
  perform pg_advisory_xact_lock(hashtextextended('access:' || v_device.facility_id::text, 0));

  select count(*) into v_failures
  from public.events ev
  where ev.facility_id = v_device.facility_id
    and ev.at > v_now - c_window
    and (ev.type = 'WRONG_CODE' or (ev.type = 'OPEN_DENIED' and ev.payload ->> 'reason' = 'outside_window'));

  select c.* into v_credential
  from public.access_credentials c
  where c.facility_id = v_device.facility_id
    and (c.pin = p_code or c.qr_token = p_code)
    and c.revoked_at is null
    and v_now >= c.valid_from and v_now < c.valid_to
    and (
      c.kind = 'SERVICE'
      or (c.kind = 'BOOKING' and exists (
            select 1 from public.calendar_entries e where e.id = c.entry_id and e.status = 'PAID'))
      or (c.kind = 'SERIES' and exists (
            select 1 from public.calendar_entries e
            where e.series_id = c.series_id and e.status = 'PAID' and e.period @> v_now))
    )
  limit 1;

  -- Lockout: odrzuca wszystko poza ważnym kodem serwisowym (ten sam komunikat dla trafionych i nietrafionych).
  if v_failures >= c_max_failures and (v_credential.id is null or v_credential.kind <> 'SERVICE') then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'OPEN_DENIED', jsonb_build_object('via', v_via, 'reason', 'locked_out'));
    return query select false, 'Zbyt wiele błędnych prób. Spróbuj za kilka minut albo użyj domofonu.';
    return;
  end if;

  if v_credential.id is not null then
    insert into public.events (facility_id, device_id, entry_id, type, payload)
    values (v_device.facility_id, v_device.id, v_credential.entry_id, 'OPEN_OK',
            jsonb_build_object('via', v_via, 'credential_kind', v_credential.kind));
    return query select true, 'Otwarte.';
    return;
  end if;

  -- Rozróżnienie tylko w logu dla dyspozytora; urządzenie dostaje jeden komunikat.
  if exists (
    select 1 from public.access_credentials c
    where c.facility_id = v_device.facility_id and (c.pin = p_code or c.qr_token = p_code) and c.revoked_at is null
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'OPEN_DENIED', jsonb_build_object('via', v_via, 'reason', 'outside_window'));
  else
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'WRONG_CODE', jsonb_build_object('via', v_via));
  end if;

  v_failures := v_failures + 1;
  if v_failures >= c_max_failures and not exists (
    select 1 from public.alerts a
    where a.facility_id = v_device.facility_id and a.type = 'ALERT_BRUTE_FORCE' and a.status = 'OPEN'
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'ALERT_BRUTE_FORCE', jsonb_build_object('failures_10min', v_failures))
    returning id into v_event_id;
    insert into public.alerts (event_id, facility_id, device_id, type)
    values (v_event_id, v_device.facility_id, v_device.id, 'ALERT_BRUTE_FORCE');
  end if;

  return query select false, 'Nieprawidłowy kod.';
end;
$$;
