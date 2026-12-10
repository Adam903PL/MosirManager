-- Poprawka przeglądu bezpieczeństwa retencji: zegar demo (app_now) ustawia MOSiR, więc przesunięcie go
-- o lata do przodu pozwalało skasować własne wpisy audit_log. Retencja niszczy dane, dlatego jako jedyne
-- miejsce w systemie liczy granice od prawdziwego zegara (now()). audit_log czyści tylko cron (bez użytkownika),
-- a każde uruchomienie zostawia wpis w audit_log.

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
  where e.at < v_real_now - interval '12 months'
    and (e.actor_id is not null or e.entry_id is not null or e.payload <> '{}'::jsonb);
  get diagnostics v_events = row_count;

  delete from public.notifications n
  where n.read_at is not null and n.created_at < v_real_now - interval '90 days';
  get diagnostics v_notifications = row_count;

  -- Ślad działań MOSiR usuwa wyłącznie harmonogram, nigdy wywołanie z konta.
  if v_uid is null then
    delete from public.audit_log a where a.at < v_real_now - interval '24 months';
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
