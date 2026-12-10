-- Płatności demonstracyjne za przełącznikiem settings.demo_payments.
-- Karta demo i doładowanie salda nie pobierają pieniędzy, więc na produkcji są wyłączone:
-- wtedy rezerwację opłaca tylko webhook bramki (confirm_payment, service_role) albo saldo.
-- Brak klucza = wyłączone (bezpieczna wartość domyślna).

insert into public.settings (key, value) values ('demo_payments', 'true'::jsonb)
on conflict (key) do nothing;

create function public.demo_payments_enabled()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.value = 'true'::jsonb from public.settings s where s.key = 'demo_payments'), false);
$$;
-- demo_payments_enabled: tylko wewnętrznie (klient czyta settings przez RLS).

create or replace function public.top_up_wallet(p_amount_pln numeric)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if exists (select 1 from public.profiles p where p.id = v_uid and p.blocked_at is not null) then
    raise exception 'Konto jest zablokowane.' using errcode = '42501';
  end if;
  if not public.demo_payments_enabled() then
    raise exception 'Płatności demonstracyjne są wyłączone – doładowanie wymaga prawdziwej bramki płatności.' using errcode = 'P0001';
  end if;
  if p_amount_pln is null or p_amount_pln < 10 or p_amount_pln > 2000 or p_amount_pln <> round(p_amount_pln, 2) then
    raise exception 'Wpłata musi wynosić od 10 do 2000 zł.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('wallet:' || v_uid::text, 0));
  if (select coalesce(sum(t.amount_pln), 0) from public.wallet_transactions t where t.user_id = v_uid) + p_amount_pln > 5000 then
    raise exception 'Saldo nie może przekroczyć 5000 zł.' using errcode = 'P0001';
  end if;

  insert into public.wallet_transactions (user_id, kind, amount_pln) values (v_uid, 'TOP_UP', p_amount_pln);
  return public.wallet_balance();
end;
$$;

create or replace function public.pay_reservation(p_payment_id uuid, p_source text default 'CARD')
returns table (payment_status public.payment_status, entry_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_payment public.payments;
  v_entry public.calendar_entries;
  v_balance numeric;
  v_tx_id uuid;
begin
  if v_uid is null then
    raise exception 'Musisz być zalogowany.' using errcode = '42501';
  end if;
  if p_source not in ('CARD', 'WALLET') then
    raise exception 'Nieznane źródło płatności.' using errcode = 'P0001';
  end if;
  if p_source = 'CARD' and not public.demo_payments_enabled() then
    raise exception 'Płatności demonstracyjne są wyłączone – zapłać z salda albo przez operatora płatności.' using errcode = 'P0001';
  end if;

  perform public.expire_pending();
  -- Najpierw blokada salda, potem wiersza płatności – ta sama kolejność co w wpłacie.
  perform pg_advisory_xact_lock(hashtextextended('wallet:' || v_uid::text, 0));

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

  if p_source = 'CARD' then
    return query select * from public.confirm_payment(v_payment.id, 'card-' || gen_random_uuid()::text);
    return;
  end if;

  select coalesce(sum(t.amount_pln), 0) into v_balance from public.wallet_transactions t where t.user_id = v_uid;
  if v_balance < v_payment.amount_pln then
    raise exception 'Za mało środków na saldzie (masz % zł, potrzeba % zł).', v_balance, v_payment.amount_pln
      using errcode = 'P0001';
  end if;
  insert into public.wallet_transactions (user_id, kind, amount_pln, payment_id)
  values (v_uid, 'PAYMENT', -v_payment.amount_pln, v_payment.id)
  returning id into v_tx_id;
  return query select * from public.confirm_payment(v_payment.id, 'wallet-' || v_tx_id::text);
end;
$$;
