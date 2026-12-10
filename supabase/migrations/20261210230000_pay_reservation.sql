-- Płatność w aplikacji mobilnej bez zewnętrznej bramki (demo). Organizator sam potwierdza
-- płatność za swoją rezerwację; logikę opłacenia (status, kod dostępu) dzieli z confirm_payment,
-- które zostaje kontraktem webhooka prawdziwej bramki (tylko service_role).
-- Następny krok: pobranie kwoty z salda konta zamiast płatności symulowanej.
create function public.pay_reservation(p_payment_id uuid)
returns table (payment_status public.payment_status, entry_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_payment public.payments;
  v_entry public.calendar_entries;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;

  perform public.expire_pending();

  select * into v_payment from public.payments p where p.id = p_payment_id for update;
  if not found or v_payment.entry_id is null then
    raise exception 'Nie ma takiej płatności.' using errcode = 'P0002';
  end if;
  select * into v_entry from public.calendar_entries e where e.id = v_payment.entry_id for update;
  if v_entry.organizer_id is distinct from v_uid then
    raise exception 'To nie jest Twoja rezerwacja.' using errcode = '42501';
  end if;

  -- Ponowne „Zapłać” (np. po utracie połączenia) nie pobiera drugi raz.
  if v_payment.status = 'PAID' then
    return query select v_payment.status, v_payment.entry_id;
    return;
  end if;
  -- W aplikacji płatność po czasie jest odrzucana zamiast pobierana i zwracana.
  if v_payment.status <> 'PENDING' or v_entry.status <> 'PENDING' then
    raise exception 'Czas na płatność minął – zarezerwuj termin jeszcze raz.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.blocked_at is not null) then
    raise exception 'Konto jest zablokowane.' using errcode = '42501';
  end if;

  return query select * from public.confirm_payment(v_payment.id, 'app-' || gen_random_uuid()::text);
end;
$$;

revoke execute on function public.pay_reservation(uuid) from public, anon, authenticated;
grant execute on function public.pay_reservation(uuid) to authenticated;
