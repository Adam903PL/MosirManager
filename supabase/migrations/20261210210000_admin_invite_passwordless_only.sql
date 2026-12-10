-- Utwardzenie triggera zaproszeń (przegląd bezpieczeństwa): konto utworzone linkiem zaproszenia nie ma
-- jeszcze hasła. Rolę dyrektora przy ustawieniu invited_at dostaje więc tylko konto bez hasła, które
-- nigdy się nie logowało. Konto założone samodzielnie (z hasłem) w oknie między zaproszeniem a linkiem
-- nie dostanie roli.

drop trigger on_auth_user_invited on auth.users;

create trigger on_auth_user_invited
  after update of invited_at on auth.users
  for each row
  when (
    old.invited_at is null and new.invited_at is not null
    and old.last_sign_in_at is null
    and coalesce(old.encrypted_password, '') = ''
  )
  execute function public.handle_user_invited();
