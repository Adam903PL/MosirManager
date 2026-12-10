-- MosirManager – RPC: rezerwacja, płatność, wygaszanie, dostęp, zegar demo (scenariusze S1, S2, S6).
-- Wszystkie funkcje: security definer + pusty search_path + jawne granty.
-- Komunikaty błędów są po polsku i trafiają wprost do UI (error.message).
--   23P01 – termin zajęty (kolizja), 42501 – brak uprawnień, P0002 – brak obiektu, P0001 – reguła biznesowa.

create extension if not exists pg_cron with schema extensions;

-- ───────────────────────── wygaszanie nieopłaconych rezerwacji ─────────────────────────
-- Wołane leniwie przez każdą funkcję poniżej, co minutę przez pg_cron i przez zegar demo.
create function public.expire_pending()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  with expired as (
    update public.calendar_entries e
    set status = 'EXPIRED'
    where e.status = 'PENDING' and e.expires_at <= public.app_now()
    returning e.id
  ), expired_payments as (
    update public.payments p
    set status = 'EXPIRED'
    from expired
    where p.entry_id = expired.id and p.status = 'PENDING'
    returning p.id
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

select cron.schedule('expire-pending-reservations', '* * * * *', 'select public.expire_pending()');

-- ───────────────────────── wolne sloty ─────────────────────────
create function public.get_availability(p_facility_id uuid, p_from timestamptz, p_to timestamptz)
returns table (slot_start timestamptz, slot_end timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if p_to <= p_from or p_to - p_from > interval '31 days' then
    raise exception 'Zakres dat musi mieć od 1 minuty do 31 dni.' using errcode = 'P0001';
  end if;

  perform public.expire_pending();

  return query
  select s.slot_start, s.slot_start + interval '1 hour'
  from generate_series(
         (p_from at time zone 'Europe/Warsaw')::date,
         (p_to at time zone 'Europe/Warsaw')::date,
         interval '1 day'
       ) as d (day)
  join public.operator_hours oh
    on oh.facility_id = p_facility_id and oh.weekday = extract(isodow from d.day)
  cross join lateral generate_series(
         d.day::date + oh.open_time,
         d.day::date + oh.close_time - interval '1 hour',
         interval '1 hour'
       ) as h (local_start)
  cross join lateral (select h.local_start at time zone 'Europe/Warsaw' as slot_start) as s
  where s.slot_start >= p_from
    and s.slot_start < p_to
    and s.slot_start >= public.app_now()
    and not exists (
      select 1 from public.calendar_entries e
      where e.facility_id = p_facility_id
        and e.status in ('ACTIVE', 'PENDING', 'PAID')
        and e.period && tstzrange(s.slot_start, s.slot_start + interval '1 hour', '[)')
    )
  order by s.slot_start;
end;
$$;

-- ───────────────────────── nowa rezerwacja (PENDING, 15 min na płatność) ─────────────────────────
create function public.create_reservation(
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
  v_local_start timestamp;
  v_local_end timestamp;
  v_period tstzrange;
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

  -- Jedna rezerwacja naraz na obiekt: druga osoba czeka na koniec tej transakcji.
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
  v_period := tstzrange(p_start, v_end, '[)');
  v_local_start := p_start at time zone 'Europe/Warsaw';
  v_local_end := v_end at time zone 'Europe/Warsaw';

  if date_trunc('hour', v_local_start) <> v_local_start then
    raise exception 'Rezerwacja zaczyna się o pełnej godzinie.' using errcode = 'P0001';
  end if;
  if p_start < v_now then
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
      and e.period && v_period
  ) then
    raise exception 'W tym czasie obiekt należy do szkoły.' using errcode = 'P0001';
  end if;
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
      (p_facility_id, 'RESERVATION', v_period, 'PENDING', v_uid, p_people, v_uid, v_expires)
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

-- ───────────────────────── kod dostępu ─────────────────────────
create function public.generate_pin()
returns char(6)
language sql
volatile
security definer
set search_path = ''
as $$
  select lpad(
    (((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::int) & 2147483647) % 1000000)::text,
    6, '0'
  )::char(6);
$$;

-- Wstawia kod, losując PIN ponownie, gdy ten sam działa już w tym czasie na obiekcie.
create function public.issue_credential(
  p_facility_id uuid,
  p_kind public.credential_kind,
  p_entry_id uuid,
  p_valid_from timestamptz,
  p_valid_to timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for attempt in 1..20 loop
    begin
      insert into public.access_credentials (facility_id, entry_id, kind, pin, valid_from, valid_to)
      values (p_facility_id, p_entry_id, p_kind, public.generate_pin(), p_valid_from, p_valid_to)
      returning id into v_id;
      return v_id;
    exception when exclusion_violation then
      null; -- kolizja PIN-u w tym samym oknie czasu – losujemy jeszcze raz
    end;
  end loop;
  raise exception 'Nie udało się wygenerować unikalnego PIN-u.' using errcode = 'P0001';
end;
$$;

-- ───────────────────────── potwierdzenie płatności (tylko webhook / service_role) ─────────────────────────
create function public.confirm_payment(p_payment_id uuid, p_provider_tx_id text)
returns table (payment_status public.payment_status, entry_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments;
  v_entry public.calendar_entries;
begin
  perform public.expire_pending();

  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if not found then
    raise exception 'Nie ma takiej płatności.' using errcode = 'P0002';
  end if;
  if v_payment.entry_id is null then
    raise exception 'Płatności za serie nie są jeszcze obsługiwane.' using errcode = 'P0001';
  end if;

  -- Idempotencja: powtórzony webhook niczego nie zmienia.
  if v_payment.status in ('PAID', 'REFUNDED') then
    return query select v_payment.status, v_payment.entry_id;
    return;
  end if;

  select * into v_entry from public.calendar_entries e where e.id = v_payment.entry_id for update;

  if v_payment.status = 'PENDING' and v_entry.status = 'PENDING' then
    update public.payments
    set status = 'PAID', provider_tx_id = p_provider_tx_id, paid_at = public.app_now()
    where id = v_payment.id;

    update public.calendar_entries set status = 'PAID', expires_at = null where id = v_entry.id;

    -- Kod powstaje dopiero po opłaceniu; działa od 10 min przed startem do końca gry.
    perform public.issue_credential(
      v_entry.facility_id, 'BOOKING', v_entry.id,
      lower(v_entry.period) - interval '10 minutes', upper(v_entry.period)
    );
    return query select 'PAID'::public.payment_status, v_entry.id;
  else
    -- Pieniądze przyszły po wygaśnięciu blokady – slot mógł już przepaść, więc zwrot.
    update public.payments
    set status = 'REFUNDED', provider_tx_id = p_provider_tx_id, paid_at = public.app_now()
    where id = v_payment.id;
    return query select 'REFUNDED'::public.payment_status, v_entry.id;
  end if;
end;
$$;

-- ───────────────────────── anulowanie ─────────────────────────
create function public.cancel_reservation(p_entry_id uuid)
returns public.entry_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_entry public.calendar_entries;
  v_is_admin boolean := public.is_super_admin();
begin
  perform public.expire_pending();

  select * into v_entry from public.calendar_entries e where e.id = p_entry_id for update;
  if not found or v_entry.kind <> 'RESERVATION' then
    raise exception 'Nie ma takiej rezerwacji.' using errcode = 'P0002';
  end if;
  if v_entry.organizer_id is distinct from v_uid and not v_is_admin then
    raise exception 'To nie jest Twoja rezerwacja.' using errcode = '42501';
  end if;
  if v_entry.status not in ('PENDING', 'PAID', 'TO_RESCHEDULE') then
    raise exception 'Tej rezerwacji nie można już anulować.' using errcode = 'P0001';
  end if;
  if not v_is_admin and lower(v_entry.period) <= public.app_now() then
    raise exception 'Rezerwacja już się rozpoczęła.' using errcode = 'P0001';
  end if;

  update public.calendar_entries set status = 'CANCELLED', expires_at = null where id = v_entry.id;
  update public.payments
  set status = case when status = 'PAID' then 'REFUNDED'::public.payment_status else 'EXPIRED'::public.payment_status end
  where entry_id = v_entry.id and status in ('PENDING', 'PAID');
  update public.access_credentials set revoked_at = public.app_now()
  where entry_id = v_entry.id and revoked_at is null;

  if v_is_admin and v_entry.organizer_id is distinct from v_uid then
    insert into public.audit_log (actor_id, action, target_type, target_id)
    values (v_uid, 'cancel_reservation', 'calendar_entry', v_entry.id::text);
  end if;
  return 'CANCELLED';
end;
$$;

-- ───────────────────────── zamek: weryfikacja kodu (symulator urządzeń) ─────────────────────────
-- Urządzenie uwierzytelnia się swoim sekretem (device_secrets). Kod = PIN albo token QR.
-- 5 błędnych kodów na jednym urządzeniu w 10 min → ALERT_BRUTE_FORCE u dyspozytora.
create function public.validate_access(p_device_id uuid, p_device_secret text, p_code text)
returns table (granted boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_device public.devices;
  v_credential public.access_credentials;
  v_via text := case when p_code ~ '^[0-9]{6}$' then 'PIN' else 'QR' end;
  v_wrong_count int;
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
            where e.series_id = c.series_id and e.status = 'PAID'
              and e.period @> v_now))
    )
  limit 1;

  if found then
    insert into public.events (facility_id, device_id, entry_id, type, payload)
    values (v_device.facility_id, v_device.id, v_credential.entry_id, 'OPEN_OK',
            jsonb_build_object('via', v_via, 'credential_kind', v_credential.kind));
    return query select true, 'Otwarte.';
    return;
  end if;

  -- Kod istnieje, ale nie o tej porze → odmowa, nie liczymy jako próby zgadywania.
  if exists (
    select 1 from public.access_credentials c
    where c.facility_id = v_device.facility_id and (c.pin = p_code or c.qr_token = p_code) and c.revoked_at is null
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'OPEN_DENIED', jsonb_build_object('via', v_via, 'reason', 'outside_window'));
    return query select false, 'Kod nie jest aktywny o tej porze.';
    return;
  end if;

  insert into public.events (facility_id, device_id, type, payload)
  values (v_device.facility_id, v_device.id, 'WRONG_CODE', jsonb_build_object('via', v_via));

  select count(*) into v_wrong_count
  from public.events ev
  where ev.device_id = v_device.id and ev.type = 'WRONG_CODE' and ev.at > v_now - interval '10 minutes';

  if v_wrong_count >= 5 and not exists (
    select 1 from public.alerts a
    where a.device_id = v_device.id and a.type = 'ALERT_BRUTE_FORCE' and a.status = 'OPEN'
  ) then
    insert into public.events (facility_id, device_id, type, payload)
    values (v_device.facility_id, v_device.id, 'ALERT_BRUTE_FORCE', jsonb_build_object('wrong_codes_10min', v_wrong_count))
    returning id into v_event_id;
    insert into public.alerts (event_id, facility_id, device_id, type)
    values (v_event_id, v_device.facility_id, v_device.id, 'ALERT_BRUTE_FORCE');
  end if;

  return query select false, 'Nieprawidłowy kod.';
end;
$$;

-- ───────────────────────── zegar demo ─────────────────────────
create function public.set_demo_time(p_offset interval)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Tylko MOSiR może zmieniać zegar demo.' using errcode = '42501';
  end if;
  update public.settings set value = to_jsonb(p_offset::text) where key = 'demo_time_offset';
  insert into public.audit_log (actor_id, action, target_type, payload)
  values (auth.uid(), 'set_demo_time', 'settings', jsonb_build_object('offset', p_offset::text));
  perform public.expire_pending();
  return public.app_now();
end;
$$;

-- ───────────────────────── granty ─────────────────────────
grant execute on function public.expire_pending() to authenticated;
grant execute on function public.get_availability(uuid, timestamptz, timestamptz) to authenticated;
grant execute on function public.create_reservation(uuid, timestamptz, int, int) to authenticated;
grant execute on function public.cancel_reservation(uuid) to authenticated;
grant execute on function public.set_demo_time(interval) to authenticated;
grant execute on function public.validate_access(uuid, text, text) to anon, authenticated;
grant execute on function public.confirm_payment(uuid, text) to service_role;
-- generate_pin i issue_credential: tylko wewnętrznie (brak grantów dla klientów).
