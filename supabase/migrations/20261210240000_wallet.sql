-- Saldo konta (portfel). Księga operacji tylko do dopisywania: saldo = suma kwot.
-- Wpłata demo (bez bramki), płatność z salda i automatyczny zwrot na saldo, gdy płatność
-- opłacona z salda przechodzi w REFUNDED (anulowanie, zwrot po kolizji, automatyczny zwrot).
-- Na tych funkcjach oprze się asystent MCP kupujący w imieniu użytkownika.
create type public.wallet_tx_kind as enum ('TOP_UP', 'PAYMENT', 'REFUND');

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.wallet_tx_kind not null,
  amount_pln numeric(10, 2) not null,
  payment_id uuid references public.payments (id) on delete restrict,
  created_at timestamptz not null default public.app_now(),
  check (
    (kind = 'TOP_UP' and amount_pln > 0 and payment_id is null)
    or (kind = 'PAYMENT' and amount_pln < 0 and payment_id is not null)
    or (kind = 'REFUND' and amount_pln > 0 and payment_id is not null)
  )
);
create index wallet_transactions_user_idx on public.wallet_transactions (user_id, created_at desc);
-- Jedna płatność z salda i jeden zwrot na płatność – powtórzenia nie podwoją pieniędzy.
create unique index wallet_transactions_payment_once on public.wallet_transactions (payment_id, kind)
  where kind in ('PAYMENT', 'REFUND');

alter table public.wallet_transactions enable row level security;
revoke all on public.wallet_transactions from anon;
revoke insert, update, delete, truncate on public.wallet_transactions from authenticated;
create policy "wallet_transactions: read own" on public.wallet_transactions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));

-- ───────────────────────── saldo ─────────────────────────
create function public.wallet_balance()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(t.amount_pln), 0)::numeric(10, 2)
  from public.wallet_transactions t
  where t.user_id = auth.uid();
$$;

-- ───────────────────────── wpłata demo ─────────────────────────
create function public.top_up_wallet(p_amount_pln numeric)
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

-- ───────────────────────── płatność: karta demo albo saldo ─────────────────────────
drop function public.pay_reservation(uuid);

create function public.pay_reservation(p_payment_id uuid, p_source text default 'CARD')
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

-- ───────────────────────── zwrot na saldo ─────────────────────────
-- Każda ścieżka zwrotu (anulowanie, rezygnacja po kolizji, automatyczny zwrot, MOSiR)
-- zmienia status płatności na REFUNDED; trigger oddaje pieniądze na saldo, jeśli były z salda.
create function public.refund_wallet_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.wallet_transactions (user_id, kind, amount_pln, payment_id)
  select t.user_id, 'REFUND', -t.amount_pln, t.payment_id
  from public.wallet_transactions t
  where t.payment_id = new.id and t.kind = 'PAYMENT'
  on conflict do nothing;
  return new;
end;
$$;

create trigger payments_refund_wallet
  after update of status on public.payments
  for each row
  when (old.status = 'PAID' and new.status = 'REFUNDED')
  execute function public.refund_wallet_payment();

-- ───────────────────────── salda dla MOSiR ─────────────────────────
create function public.list_wallets()
returns table (user_id uuid, email text, display_name text, balance_pln numeric, last_tx_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'Tylko MOSiR widzi salda użytkowników.' using errcode = '42501';
  end if;
  return query
  select t.user_id, u.email::text, p.display_name, sum(t.amount_pln)::numeric(10, 2), max(t.created_at)
  from public.wallet_transactions t
  join public.profiles p on p.id = t.user_id
  join auth.users u on u.id = t.user_id
  group by t.user_id, u.email, p.display_name
  order by max(t.created_at) desc;
end;
$$;

revoke execute on function public.wallet_balance() from public, anon, authenticated;
grant execute on function public.wallet_balance() to authenticated;
revoke execute on function public.top_up_wallet(numeric) from public, anon, authenticated;
grant execute on function public.top_up_wallet(numeric) to authenticated;
revoke execute on function public.pay_reservation(uuid, text) from public, anon, authenticated;
grant execute on function public.pay_reservation(uuid, text) to authenticated;
revoke execute on function public.refund_wallet_payment() from public, anon, authenticated;
revoke execute on function public.list_wallets() from public, anon, authenticated;
grant execute on function public.list_wallets() to authenticated;
