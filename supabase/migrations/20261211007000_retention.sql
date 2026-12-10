-- Retencja danych (RODO, minimalizacja): zdarzenia starsze niż 12 miesięcy zostają tylko jako statystyka
-- (obiekt, urządzenie, typ, czas) – bez osoby, rezerwacji i szczegółów; przeczytane powiadomienia znikają
-- po 90 dniach, audit_log po 24 miesiącach. Płatności i księga salda zostają (obowiązki księgowe).

create function public.purge_old_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := public.app_now();
  v_events int;
  v_notifications int;
  v_audit int;
begin
  -- Cron (bez użytkownika) albo MOSiR.
  if auth.uid() is not null and not public.is_super_admin() then
    raise exception 'Retencję uruchamia system albo MOSiR.' using errcode = '42501';
  end if;

  update public.events e
  set actor_id = null, entry_id = null, payload = '{}'::jsonb
  where e.at < v_now - interval '12 months'
    and (e.actor_id is not null or e.entry_id is not null or e.payload <> '{}'::jsonb);
  get diagnostics v_events = row_count;

  delete from public.notifications n
  where n.read_at is not null and n.created_at < v_now - interval '90 days';
  get diagnostics v_notifications = row_count;

  delete from public.audit_log a where a.at < v_now - interval '24 months';
  get diagnostics v_audit = row_count;

  return jsonb_build_object(
    'events_anonymized', v_events,
    'notifications_deleted', v_notifications,
    'audit_deleted', v_audit
  );
end;
$$;
grant execute on function public.purge_old_data() to authenticated;

select cron.schedule('purge-old-data', '30 3 * * *', 'select public.purge_old_data()');
