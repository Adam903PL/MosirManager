-- Poprawka przeglądu bezpieczeństwa: kolumny at/created_at wypełnia zegar demo, więc cofnięcie go przed
-- działaniem dawało wpis „sprzed lat”, który cron od razu by usunął lub zanonimizował. Retencja liczy teraz
-- od recorded_at – prawdziwego czasu zapisu (now()), którego klient nie ustawi (brak grantu na tę kolumnę).

alter table public.events add column recorded_at timestamptz not null default now();
alter table public.notifications add column recorded_at timestamptz not null default now();
alter table public.audit_log add column recorded_at timestamptz not null default now();

create or replace function public.purge_old_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_real_now timestamptz := now(); -- celowo nie app_now(): zegar demo nie może przyspieszać niszczenia danych
  v_uid uuid := auth.uid();
  v_events int;
  v_notifications int;
  v_audit int := 0;
  v_result jsonb;
begin
  -- Cron (bez użytkownika) albo MOSiR.
  if v_uid is not null and not public.is_super_admin() then
    raise exception 'Retencję uruchamia system albo MOSiR.' using errcode = '42501';
  end if;

  update public.events e
  set actor_id = null, entry_id = null, payload = '{}'::jsonb
  where e.recorded_at < v_real_now - interval '12 months'
    and (e.actor_id is not null or e.entry_id is not null or e.payload <> '{}'::jsonb);
  get diagnostics v_events = row_count;

  delete from public.notifications n
  where n.read_at is not null and n.recorded_at < v_real_now - interval '90 days';
  get diagnostics v_notifications = row_count;

  -- Ślad działań MOSiR usuwa wyłącznie harmonogram, nigdy wywołanie z konta.
  if v_uid is null then
    delete from public.audit_log a where a.recorded_at < v_real_now - interval '24 months';
    get diagnostics v_audit = row_count;
  end if;

  v_result := jsonb_build_object(
    'events_anonymized', v_events,
    'notifications_deleted', v_notifications,
    'audit_deleted', v_audit
  );
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (v_uid, 'purge_old_data', 'retention', null, v_result);
  return v_result;
end;
$$;
