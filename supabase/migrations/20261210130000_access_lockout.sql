-- Poprawka bezpieczeństwa validate_access (wykryta w przeglądzie):
-- 1. Zamek odpowiadał inaczej na kod istniejący-poza-oknem niż na zmyślony → wyrocznia „czy taki PIN istnieje”.
--    Teraz każdy nieważny kod dostaje ten sam komunikat; szczegół (outside_window) zostaje tylko w logu dla MOSiR.
-- 2. Próby poza oknem nie liczyły się do limitu, a limit był per urządzenie (obejście: zmiana drzwi).
--    Teraz liczymy WSZYSTKIE nieudane próby na CAŁYM obiekcie.
-- 3. Po 5 nieudanych próbach w 10 min obiekt odrzuca każdy kod do końca okna (lockout) + alert u dyspozytora.
--    Świadomy kompromis: atakujący może na chwilę zablokować wejście, ale legalnego gracza wpuszcza
--    dyspozytor (domofon → zdalne otwarcie). Bez lockoutu 6-cyfrowy PIN dałoby się zgadywać bez limitu.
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

  select count(*) into v_failures
  from public.events ev
  where ev.facility_id = v_device.facility_id
    and ev.at > v_now - c_window
    and (ev.type = 'WRONG_CODE' or (ev.type = 'OPEN_DENIED' and ev.payload ->> 'reason' = 'outside_window'));

  if v_failures >= c_max_failures then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'OPEN_DENIED', jsonb_build_object('via', v_via, 'reason', 'locked_out'));
    return query select false, 'Zbyt wiele błędnych prób. Spróbuj za kilka minut albo użyj domofonu.';
    return;
  end if;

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

  if found then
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
