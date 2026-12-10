-- D5: zaproszenia i zarządzanie administratorami szkół.
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

create function pg_temp.login(p_email text) returns void language plpgsql as $$
declare v_id uuid;
begin
  execute 'reset role';
  v_id := (select id from auth.users where email = p_email);
  perform set_config('request.jwt.claims', json_build_object('sub', v_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function pg_temp.login(text) to authenticated;

select pg_temp.login('jan@demo.pl');
select throws_ok($$select * from public.create_admin_invitation('x@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000003')$$,
                 '42501', null, 'mieszkaniec nie zaprasza adminów');

-- Nowy dyrektor szkoły C (basen)
select pg_temp.login('mosir@demo.pl');
select is((select existing_user from public.create_admin_invitation(' Nowy.Dyrektor@demo.pl ', 'bbbbbbbb-0000-4000-8000-000000000003')),
          false, 'zaproszenie dla nowego e-maila czeka na link');
select throws_ok($$select * from public.create_admin_invitation('to-nie-email', 'bbbbbbbb-0000-4000-8000-000000000003')$$,
                 'P0001', 'Podaj poprawny adres e-mail.', 'zły e-mail jest odrzucany');

-- Samodzielna rejestracja na zaproszony e-mail nie daje roli
reset role;
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000098', 'authenticated', 'authenticated',
        'NOWY.dyrektor@demo.pl', '{}'::jsonb, now(), now());
select is((select role from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000098'),
          'user'::public.app_role, 'rejestracja bez linku zaproszenia nie daje roli dyrektora');
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000098';

-- Supabase zakłada konto przy generowaniu linku zaproszenia (invited_at)
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, invited_at, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000099', 'authenticated', 'authenticated',
        'nowy.dyrektor@demo.pl', '{}'::jsonb, now(), now(), now());
select is((select role from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000099'),
          'school_admin'::public.app_role, 'konto z zaproszenia dostaje rolę school_admin');
select is((select array_agg(school_id) from public.school_admins where user_id = 'aaaaaaaa-0000-4000-8000-000000000099'),
          array['bbbbbbbb-0000-4000-8000-000000000003']::uuid[], 'i jest przypięte do szkoły z zaproszenia');
select is((select status from public.admin_invitations where email = 'nowy.dyrektor@demo.pl'),
          'accepted'::public.invitation_status, 'zaproszenie jest przyjęte');

-- Nowy dyrektor widzi tylko swoją szkołę
select pg_temp.login('nowy.dyrektor@demo.pl');
select lives_ok($$select * from public.preview_school_block('cccccccc-0000-4000-8000-000000000005', now() + interval '10 days', now() + interval '10 days 1 hour')$$,
                'nowy dyrektor zarządza basenem swojej szkoły');
select throws_ok($$select * from public.preview_school_block('cccccccc-0000-4000-8000-000000000001', now() + interval '10 days', now() + interval '10 days 1 hour')$$,
                 '42501', null, 'ale nie Orlikiem szkoły A');

-- Istniejące konto → od razu przypięte; lista ze statusami; blokada; przepięcie
select pg_temp.login('mosir@demo.pl');
select is((select existing_user from public.create_admin_invitation('dyrektor.b@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000003')),
          true, 'istniejące konto jest przypinane od razu');
select public.block_school_admin('aaaaaaaa-0000-4000-8000-000000000003');
select results_eq(
  $$select email, status from public.list_school_admins() where email in ('dyrektor.b@demo.pl', 'nowy.dyrektor@demo.pl') order by email$$,
  $$values ('dyrektor.b@demo.pl', 'blocked'), ('nowy.dyrektor@demo.pl', 'invited')$$,
  'lista adminów pokazuje statusy: zablokowany / zaproszony');
select public.assign_school_admin('aaaaaaaa-0000-4000-8000-000000000099', 'bbbbbbbb-0000-4000-8000-000000000001');
select is((select array_agg(school_id) from public.school_admins where user_id = 'aaaaaaaa-0000-4000-8000-000000000099'),
          array['bbbbbbbb-0000-4000-8000-000000000001']::uuid[], 'przepięcie admina do innej szkoły');

select throws_ok($$select * from public.create_admin_invitation('dyrektor.b@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000002')$$,
                 'P0001', 'To konto jest zablokowane.', 'zaproszenie nie zdejmuje blokady');
reset role;
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000097', 'authenticated', 'authenticated',
        'podszywacz@demo.pl', '{}'::jsonb, now(), now());
update auth.users set email_confirmed_at = now() where email = 'podszywacz@demo.pl';  -- autoconfirm
select pg_temp.login('mosir@demo.pl');
select throws_ok($$select * from public.create_admin_invitation('podszywacz@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000001')$$,
                 'P0001', null, 'samodzielnie założone konto (nawet potwierdzone) nie zostaje dyrektorem przez zaproszenie');
select throws_ok($$select * from public.create_admin_invitation('jan@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000001')$$,
                 'P0001', null, 'konto mieszkańca nie zostaje dyrektorem przez zaproszenie');

select pg_temp.login('dyrektor.b@demo.pl');
select throws_ok($$select * from public.preview_school_block('cccccccc-0000-4000-8000-000000000004', now() + interval '10 days', now() + interval '10 days 1 hour')$$,
                 '42501', null, 'zablokowany dyrektor traci dostęp');

-- Prawdziwy Auth: INSERT bez invited_at, potem UPDATE invited_at (tak działa generateLink 'invite')
select pg_temp.login('mosir@demo.pl');
select * from public.create_admin_invitation('druga.dyrektorka@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000002');
reset role;
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000096', 'authenticated', 'authenticated',
        'druga.dyrektorka@demo.pl', '{}'::jsonb, now(), now());
update auth.users set invited_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000096';
select is((select role from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000096'),
          'school_admin'::public.app_role, 'rola nadana także, gdy Auth ustawia invited_at po założeniu konta');

-- Konto z hasłem założone samodzielnie w oknie między zaproszeniem a linkiem nie dostaje roli
select pg_temp.login('mosir@demo.pl');
select * from public.create_admin_invitation('okno.ataku@demo.pl', 'bbbbbbbb-0000-4000-8000-000000000002');
reset role;
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000095', 'authenticated', 'authenticated',
        'okno.ataku@demo.pl', extensions.crypt('haslo-napastnika', extensions.gen_salt('bf')), '{}'::jsonb, now(), now());
update auth.users set invited_at = now() where id = 'aaaaaaaa-0000-4000-8000-000000000095';
select is((select role from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000095'),
          'user'::public.app_role, 'konto z hasłem (samodzielna rejestracja) nie dostaje roli z zaproszenia');

select * from finish();
rollback;
