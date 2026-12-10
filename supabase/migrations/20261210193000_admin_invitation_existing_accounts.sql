-- Utwardzenie D5, krok 2 (przegląd bezpieczeństwa): potwierdzenie e-maila nie dowodzi własności adresu,
-- gdy auth ma wyłączone potwierdzenia (autoconfirm). Zaproszenie istniejącego konta działa więc tylko dla
-- konta, które już jest dyrektorem (dodanie kolejnej szkoły). Nowa rola dyrektora = wyłącznie link zaproszenia
-- (konto z invited_at, patrz handle_new_user).

create or replace function public.create_admin_invitation(p_email text, p_school_id uuid)
returns table (invitation_id uuid, existing_user boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_user_id uuid;
  v_role public.app_role;
  v_blocked boolean;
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
    -- Nie polegamy na potwierdzeniu e-maila (zależy od konfiguracji auth): zwykłe konto mógł wcześniej
    -- założyć ktokolwiek na adres dyrektora. Istniejące konto dostaje szkołę tylko, jeśli już jest
    -- dyrektorem (rolę nadał wcześniej link zaproszenia albo seed). Zaproszenie nie zdejmuje blokady.
    select p.role, p.blocked_at is not null into v_role, v_blocked from public.profiles p where p.id = v_user_id;
    if v_blocked then
      raise exception 'To konto jest zablokowane.' using errcode = 'P0001';
    end if;
    if v_role <> 'school_admin' then
      raise exception 'Ten adres ma już konto w aplikacji, które nie jest kontem dyrektora. Zaproś dyrektora na inny (służbowy) adres.' using errcode = 'P0001';
    end if;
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
