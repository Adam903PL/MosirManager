# AI_LOG – co wygenerowało AI, jak sprawdziliśmy, gdzie się myliło

| Kiedy | Co wygenerowało AI | Jak sprawdziliśmy | Pomyłka AI / poprawka |
|---|---|---|---|
| 10.12 | Szkielet monorepo, schemat bazy, RLS, seed | `supabase db reset`, logowanie przez API, zapytania jako Jan/anon/MOSiR, próba rezerwacji w czasie szkoły (23P01) | Wygenerowane typy DB zawierały komunikat błędu zamiast typów: CLI wziął `SUPABASE_DB_PASSWORD` (hasło Cloud) z `.env.local` także dla lokalnej bazy, a skrypt nadpisywał plik mimo błędu. Poprawka: zmiana nazwy zmiennej, zapis typów przez plik tymczasowy. |
| 10.12 | Konfiguracja pnpm | `pnpm config get node-linker` | `.npmrc` z `node-linker=hoisted` jest ignorowany przez pnpm 12 – przeniesione do `pnpm-workspace.yaml`. |
| 10.12 | RPC rezerwacji, płatności, zamków + 43 testy pgTAP | `supabase test db`, smoke test RPC w Cloud | AI uznało, że `alter default privileges ... in schema public revoke execute ... from public` zablokuje nowe funkcje. Nie zablokowało: domyślny EXECUTE dla PUBLIC jest globalny. Test „użytkownik nie może sam potwierdzić płatności” nie przeszedł – każdy mógł wołać `confirm_payment` i `issue_credential` (sam wygenerować kod do zamka). Poprawka: migracja `20261210110000_function_privileges.sql` + test na `issue_credential`. |
