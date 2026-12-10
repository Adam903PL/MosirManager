-- Poprawka przeglądu bezpieczeństwa: limit rezerwacji na konto był sprawdzany tylko pod blokadą obiektu,
-- więc dwa równoległe żądania tej samej osoby na różne obiekty mogły go przekroczyć.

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

  -- Limity na konto (2 nieopłacone, 5 nadchodzących) liczone pod blokadą użytkownika: równoległe
  -- rezerwacje na różne obiekty nie ominą ich. Kolejność zawsze: użytkownik, potem obiekt.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_uid::text, 0));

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
  -- Jedno konto nie wykupi kalendarza: najwyżej 5 nadchodzących rezerwacji naraz.
  if (select count(*) from public.calendar_entries e
      where e.organizer_id = v_uid and e.kind = 'RESERVATION'
        and e.status in ('PENDING', 'PAID') and upper(e.period) > v_now) >= 5 then
    raise exception 'Masz już 5 nadchodzących rezerwacji. Anuluj którąś albo poczekaj, aż się odbędzie.' using errcode = 'P0001';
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
