-- MosirManager – onboarding administratorów szkół (D5).
-- Przepływ: MOSiR wywołuje create_admin_invitation (z sesji super admina) → route handler Next generuje
-- link `auth.admin.generateLink({ type: 'invite' })` → Supabase zakłada konto → trigger nadaje rolę
-- school_admin i przypina szkołę z zaproszenia → dyrektor ustawia hasło z linku.

-- Trigger profilu: konto z oczekującym zaproszeniem od razu dostaje rolę i szkołę.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.email));

  -- Tylko konto utworzone linkiem zaproszenia (invited_at) – samodzielna rejestracja na zaproszony
  -- e-mail nie daje roli dyrektora.
  if new.invited_at is not null and exists (
    select 1 from public.admin_invitations i
    where lower(i.email) = lower(new.email) and i.status = 'pending' and i.expires_at > public.app_now()
  ) then
    update public.profiles set role = 'school_admin' where id = new.id;
    insert into public.school_admins (user_id, school_id)
    select new.id, i.school_id from public.admin_invitations i
    where lower(i.email) = lower(new.email) and i.status = 'pending' and i.expires_at > public.app_now()
    on conflict do nothing;
    update public.admin_invitations set status = 'accepted'
    where lower(email) = lower(new.email) and status = 'pending';
  end if;
  return new;
end;
$$;

-- ───────────────────────── zaproszenie ─────────────────────────
-- Istniejące konto → od razu przypięte do szkoły (existing_user = true, link niepotrzebny).
-- Nowy e-mail → rekord pending ważny 7 dni; route handler generuje link zaproszenia.
create function public.create_admin_invitation(p_email text, p_school_id uuid)
returns table (invitation_id uuid, existing_user boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_user_id uuid;
  v_invitation_id uuid;
begin
  perform public.assert_super_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Podaj poprawny adres e-mail.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.schools s where s.id = p_school_id) then
    raise exception 'Nie ma takiej szkoły.' using errcode = 'P0002';
  end if;

  select u.id into v_user_id from auth.users u where lower(u.email) = v_email;

  if v_user_id is not null then
    update public.profiles set role = 'school_admin', blocked_at = null
    where id = v_user_id and role <> 'super_admin';
    insert into public.school_admins (user_id, school_id) values (v_user_id, p_school_id)
    on conflict do nothing;
    insert into public.admin_invitations (email, school_id, invited_by, status, expires_at)
    values (v_email, p_school_id, auth.uid(), 'accepted', public.app_now())
    returning id into v_invitation_id;
  else
    update public.admin_invitations set status = 'revoked'
    where email = v_email and school_id = p_school_id and status = 'pending';
    insert into public.admin_invitations (email, school_id, invited_by, status, expires_at)
    values (v_email, p_school_id, auth.uid(), 'pending', public.app_now() + interval '7 days')
    returning id into v_invitation_id;
  end if;

  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'create_admin_invitation', 'school', p_school_id::text,
          jsonb_build_object('email', v_email, 'existing_user', v_user_id is not null));
  return query select v_invitation_id, v_user_id is not null;
end;
$$;

-- ───────────────────────── lista adminów ze statusem ─────────────────────────
-- invited = konto założone z linku, jeszcze bez logowania; active; blocked.
create function public.list_school_admins()
returns table (
  user_id uuid,
  email text,
  display_name text,
  status text,
  school_ids uuid[],
  school_names text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  return query
  select p.id, u.email::text, p.display_name,
         case when p.blocked_at is not null then 'blocked'
              when u.last_sign_in_at is null then 'invited'
              else 'active' end,
         coalesce(array_agg(s.id order by s.name) filter (where s.id is not null), '{}'),
         coalesce(array_agg(s.name order by s.name) filter (where s.id is not null), '{}')
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.school_admins sa on sa.user_id = p.id
  left join public.schools s on s.id = sa.school_id
  where p.role = 'school_admin'
  group by p.id, u.email, p.display_name, p.blocked_at, u.last_sign_in_at
  order by p.display_name;
end;
$$;

-- ───────────────────────── przepięcie i blokada ─────────────────────────
create function public.assign_school_admin(p_user_id uuid, p_school_id uuid, p_replace boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  if not exists (select 1 from public.profiles p where p.id = p_user_id and p.role = 'school_admin') then
    raise exception 'To konto nie jest administratorem szkoły.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.schools s where s.id = p_school_id) then
    raise exception 'Nie ma takiej szkoły.' using errcode = 'P0002';
  end if;
  if p_replace then
    delete from public.school_admins where user_id = p_user_id and school_id <> p_school_id;
  end if;
  insert into public.school_admins (user_id, school_id) values (p_user_id, p_school_id) on conflict do nothing;
  insert into public.audit_log (actor_id, action, target_type, target_id, payload)
  values (auth.uid(), 'assign_school_admin', 'profile', p_user_id::text,
          jsonb_build_object('school_id', p_school_id, 'replace', p_replace));
end;
$$;

-- Blokada: odpięcie od szkół + blocked_at (RLS i RPC przestają go wpuszczać).
-- Ban logowania w Supabase Auth robi route handler (auth.admin.updateUserById, ban_duration).
create function public.block_school_admin(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_super_admin();
  update public.profiles set blocked_at = public.app_now()
  where id = p_user_id and role = 'school_admin';
  if not found then
    raise exception 'To konto nie jest administratorem szkoły.' using errcode = 'P0002';
  end if;
  delete from public.school_admins where user_id = p_user_id;
  insert into public.audit_log (actor_id, action, target_type, target_id)
  values (auth.uid(), 'block_school_admin', 'profile', p_user_id::text);
end;
$$;

grant execute on function public.create_admin_invitation(text, uuid) to authenticated;
grant execute on function public.list_school_admins() to authenticated;
grant execute on function public.assign_school_admin(uuid, uuid, boolean) to authenticated;
grant execute on function public.block_school_admin(uuid) to authenticated;
