-- Poprawka D5: Supabase Auth (generateLink type 'invite') zakłada konto INSERT-em, a `invited_at` ustawia
-- dopiero kolejnym UPDATE-em. Trigger tylko na INSERT nie widział zaproszenia i nadawał rolę 'user'
-- (wykrył to worker Web B testem na prawdziwym Auth). Rolę nadajemy więc także, gdy `invited_at`
-- zmienia się z null na wartość, i tylko kontu, które jeszcze nigdy się nie logowało.

create function public.apply_admin_invitation(p_user_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.admin_invitations i
    where lower(i.email) = lower(p_email) and i.status = 'pending' and i.expires_at > public.app_now()
  ) then
    return;
  end if;
  update public.profiles set role = 'school_admin' where id = p_user_id and role = 'user';
  insert into public.school_admins (user_id, school_id)
  select p_user_id, i.school_id from public.admin_invitations i
  where lower(i.email) = lower(p_email) and i.status = 'pending' and i.expires_at > public.app_now()
  on conflict do nothing;
  update public.admin_invitations set status = 'accepted'
  where lower(email) = lower(p_email) and status = 'pending';
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', new.email));
  -- Samodzielna rejestracja nie ma invited_at – nie dostaje roli dyrektora.
  if new.invited_at is not null then
    perform public.apply_admin_invitation(new.id, new.email);
  end if;
  return new;
end;
$$;

create function public.handle_user_invited()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.apply_admin_invitation(new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_invited
  after update of invited_at on auth.users
  for each row
  when (old.invited_at is null and new.invited_at is not null and old.last_sign_in_at is null)
  execute function public.handle_user_invited();

revoke execute on function public.apply_admin_invitation(uuid, text) from public, anon, authenticated;
revoke execute on function public.handle_user_invited() from public, anon, authenticated;
