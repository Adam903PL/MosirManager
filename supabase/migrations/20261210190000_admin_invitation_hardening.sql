-- Utwardzenie D5 (przegląd bezpieczeństwa): zaproszenie istniejącego konta przypina je tylko wtedy,
-- gdy e-mail jest potwierdzony (inaczej obca osoba mogłaby wcześniej założyć konto na adres dyrektora),
-- i nie zdejmuje blokady konta jako efektu ubocznego.

create or replace function public.create_admin_invitation(p_email text, p_school_id uuid)
returns table (invitation_id uuid, existing_user boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_user_id uuid;
  v_confirmed boolean;
  v_invitation_id uuid;
begin
  perform public.assert_super_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Podaj poprawny adres e-mail.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.schools s where s.id = p_school_id) then
    raise exception 'Nie ma takiej szkoły.' using errcode = 'P0002';
  end if;

  select u.id, u.email_confirmed_at is not null into v_user_id, v_confirmed
  from auth.users u where lower(u.email) = v_email;

  if v_user_id is not null then
    -- Konto mogła założyć obca osoba na cudzy adres: przypinamy tylko konto z potwierdzonym e-mailem.
    if not v_confirmed then
      raise exception 'Konto z tym adresem nie ma potwierdzonego e-maila. Poproś o potwierdzenie albo podaj inny adres.' using errcode = 'P0001';
    end if;
    -- Zaproszenie nie zdejmuje blokady po cichu.
    if exists (select 1 from public.profiles p where p.id = v_user_id and p.blocked_at is not null) then
      raise exception 'To konto jest zablokowane.' using errcode = 'P0001';
    end if;
    update public.profiles set role = 'school_admin'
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
