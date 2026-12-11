# MosirManager – kontekst projektu i plan (dla agenta AI)

> Ten plik to źródło prawdy o projekcie. Czytaj go w całości przed każdym zadaniem.
> Gdy coś jest niejasne, wybierz najprostsze rozwiązanie zgodne z tym plikiem i dopisz decyzję do sekcji „Dziennik decyzji”.

---

## 0. TL;DR

Hackathon „Sport po dzwonku” (MOSiR Lublin × Techni Schools), 10–11.12.2026.
Budujemy system, przez który MOSiR po lekcjach udostępnia mieszkańcom szkolne obiekty sportowe (Orliki, sale, basen):
rezerwacja całego obiektu na godzinę → płatność (mock) → kod dostępu (PIN/QR) → wejście bez recepcji przez symulowane zamki.
Szkoła zarządza swoim czasem, MOSiR jest operatorem i super adminem.

**Termin: repo na GitHubie do 11.12 godz. 10:00. Freeze kodu 8:30. Speech 11.12 od 11:30.**

Zasada nadrzędna z briefu: _jury woli jeden przepływ działający od początku do końca niż sześć niedokończonych ekranów._
Mniej funkcji, ale dokończonych, przetestowanych i opisanych.

---

## 1. Brief w pigułce

- Problem: po lekcjach szkolne obiekty stoją puste; każda szkoła ma własne zasady (telefon, mail, klucz u woźnego);
  mieszkaniec nie wie, gdzie i kiedy może zagrać.
- Pilotaż: **szkoła** = właściciel i gospodarz (ma pierwszeństwo, ustala godziny zastrzeżone, zgłasza remonty);
  **MOSiR** = operator po godzinach (sprzedaż, rezerwacje, dostęp, obsługa techniczna, dyspozytor);
  **Gmina Lublin** = finansuje, patrzy na wskaźniki. Cel: +50% wykorzystania popołudni.
- 5 obiektów: 1 basen przyszkolny, 2 Orliki (m.in. ul. Husarska), 2 sale gimnastyczne.
- Rdzeń (obowiązkowy): **01** kalendarz z dwiema warstwami (czas szkoły / czas operatora, pilnowanie kolizji),
  **02** rezerwacja + płatność (mock), blokada slotu 15 min, bilet z kodem w telefonie.
- Rozszerzenia (wybieramy): **03** kody dostępu (ścieżka zamków), **05** dyspozytor/dashboard. (04 check-in poza zakresem; raport pilotażu wdrożony.)
- Sprzęt (zamki, kłódki, światło, domofon) **symulujemy programowo** jako API.
- Wymagania niefunkcjonalne: RODO (minimalizacja danych, OAuth Google/Apple, brak danych kart), logi zdarzeń z retencją,
  bezpieczna transmisja do zamków (PRD: AES-128 + SHA-256 – wystarczy opisać projekt),
  **rezerwacje komercyjne zablokowane w czasie szkolnym bez wyjątków**.
- Oddajemy: repo (działający kod, README z instrukcją uruchomienia, dane testowe: 5 obiektów, harmonogramy, klienci, rezerwacje, kody),
  speech (problem, rozwiązanie, demo na scenariuszach, wartość, następny krok), **decyzje projektowe**
  (podział czasu szkoła/operator, generowanie i unieważnianie kodów, co gdy technologia zawodzi, z czego zrezygnowaliśmy).
- Kod przechodzi automatyczną analizę. Jury pyta, co wygenerowało AI, jak to sprawdziliśmy i gdzie AI się myliło,
  oraz o wąskie gardła (dwie osoby na ten sam slot, blokada 15 min, zamek bez połączenia, 5 vs 40 obiektów).

### Kryteria oceny (100 pkt)

| Kryterium                                                                          | Pkt |
| ---------------------------------------------------------------------------------- | --- |
| Jakość kodu i architektury (struktura, model danych, README, analiza automatyczna) | 25  |
| Działające demo (minimum S1 + S2)                                                  | 20  |
| Trafność (realny problem, role szkoły/MOSiR/mieszkańca)                            | 20  |
| Użyteczność i UX (rezerwacja bez instrukcji, czytelny panel operatora)             | 15  |
| Prezentacja i speech                                                               | 10  |
| Bezpieczeństwo i potencjał (kody, dane, płatności, awarie, rozwój)                 | 10  |

### Scenariusze z briefu

- **S1** Godzina na Orliku: rezerwacja Husarska wt 19–20, płatność, kod do bramy i zaplecza ważny na czas gry. **(must)**
- **S2** Porzucona płatność: brak płatności w 15 min → slot wraca do puli, rezerwacja „wygasła”, brak aktywnego kodu. **(must)**
- **S3** Szkoła zmienia plan: dzień otwarty w sobotę 9–14 → sloty znikają, kolidujące rezerwacje dostają powiadomienie i propozycję przeniesienia. **(wdrożone)**
- **S4** Klub na semestr: sala wt i czw 18:00–19:30, kod cykliczny trenera działa tylko w tych godzinach. **(stretch)**
- **S5** Check-in ze zdjęciem usterki. (poza zakresem – opis)
- **S6** Pięć błędnych prób kodu → alert u operatora + zdarzenie w logu. **(wdrożone)**
- **S7** Bateria 18% → alert + zadanie dla serwisu; operator otwiera zdalnie lub wydaje kod serwisowy. **(wdrożone)**
- **S8** Światło na start gry i gasnące 5 min po ostatniej rezerwacji — wdrożone; domofon tylko jako zdarzenie.
- **S9** Raport pilotażu dla gminy — wdrożony (CSV i druk).

---

## 2. Nasz produkt

**Nazwa: MosirManager.**

Model: **organizator** (mieszkaniec, grupa znajomych, klub) rezerwuje **cały obiekt** na 1–3 h dla zadeklarowanej liczby osób,
płaci **za godzinę za obiekt** (cena nie zależy od liczby osób). Rezerwacje co tydzień są następnym krokiem (S4).
Po opłaceniu dostaje **jeden kod dostępu na rezerwację** (PIN 6 cyfr + osobny losowy token jako QR), który udostępnia znajomym („Udostępnij”).
Wejście bez recepcji: kod otwiera tylko zamki ze ścieżki danego obiektu (np. brama → zaplecze; wejście boczne → szatnia → sala).
Organizator odpowiada za grupę i za szkody.

### 3 panele

| Panel             | Kto                           | Gdzie             | Zakres                                                                  |
| ----------------- | ----------------------------- | ----------------- | ----------------------------------------------------------------------- |
| **Użytkownik**    | mieszkaniec, grupa, klub      | **mobile** (Expo) | szuka obiektu, rezerwuje, płaci, ma bilet z kodem                       |
| **Admin obiektu** | dyrektor szkoły / zastępca    | **web** `/school` | tylko czas swoich szkół: kalendarz, blokady, kolizje, historia          |
| **Super admin**   | MOSiR (operator + dyspozytor) | **web** `/admin`  | wszystko: szkoły, obiekty, adminowie, zamki, alerty, rezerwacje, zwroty |

Dodatkowo w web: publiczny landing `/` i **Symulator urządzeń** `/simulator`. Płatność w mobile jest symulowana z animacją, bez bramki; MCP kupuje wyłącznie z salda. Karta demo i doładowania wymagają `settings.demo_payments=true`.

---

## 3. Architektura

- **Monorepo pnpm** (bez Turborepo).
- **Backend: Supabase** (Postgres + Auth + RLS + Storage; Realtime opcjonalnie – domyślnie polling co 3 s).
  Demo używa **Supabase Cloud**; lokalny Supabase służy do migracji/testów i niezależnego uruchomienia
  (telefon w tej samej sieci używa adresu LAN komputera; instrukcja w README).
- **Web: Next.js** (App Router, TypeScript, Tailwind, shadcn/ui, `@supabase/ssr`).
- **Mobile: Expo** (Expo Router, TypeScript, `@supabase/supabase-js`, `react-native-qrcode-svg`), demo przez Expo Go.
- **Logika biznesowa w Postgresie jako funkcje RPC** – jedno źródło logiki dla web i mobile.
- **Next route handlers** z service role tylko tam, gdzie potrzebny sekret: zaproszenia adminów, symulator urządzeń (sekrety zamków). Webhook prawdziwej bramki płatności (`confirm_payment`) to następny krok.
- Brak Edge Functions (trzeci runtime bez zysku).
- **Asystent MCP** (`apps/mcp`, oficjalny `@modelcontextprotocol/sdk`, stdio): działa jako zalogowany mieszkaniec (anon key + sesja, RLS, nigdy service role) i woła te same RPC co mobile. Narzędzia: obiekty, wolne terminy, saldo, wycena, `book_and_pay` (wymaga wyceny z tej sesji ≤ 5 min i `confirm_amount_pln` równej cenie, limit jednej transakcji `MOSIR_MCP_MAX_PLN` = 300 zł, po błędzie płatności anuluje rezerwację), moje rezerwacje, anulowanie (zwrot na saldo). Instrukcja: `apps/mcp/README.md`.

### Struktura repo

```
MosirManager/
├─ apps/
│  ├─ web/            # Next.js: /, /admin, /school, /simulator, /login, /invite/accept
│  ├─ mobile/         # Expo: panel użytkownika
│  └─ mcp/            # asystent MCP (stdio): rezerwacja i płatność z salda w imieniu mieszkańca
├─ packages/
│  └─ shared/         # typy DB, stałe, kontrola env, helpery Europe/Warsaw, tokeny UI i dane modeli SVG
├─ supabase/
│  ├─ migrations/     # schemat, constrainty, funkcje, RLS, granty
│  ├─ seed.sql        # dane demo
│  └─ tests/          # pgTAP
├─ docs/
│  ├─ DECISIONS.md    # decyzje projektowe (wymagane przez brief)
│  └─ AI_LOG.md       # co wygenerowało AI, jak sprawdziliśmy, gdzie się myliło
├─ pnpm-workspace.yaml # nodeLinker: hoisted (Expo w monorepo); brak .npmrc
├─ .env.example
└─ README.md
```

---

## 4. Model danych

```sql
create extension if not exists btree_gist;

-- role i ludzie
create type app_role as enum ('user','school_admin','super_admin');
profiles(id uuid pk → auth.users, role app_role default 'user', display_name, blocked_at timestamptz)
school_admins(user_id → profiles, school_id → schools, pk(user_id, school_id))
admin_invitations(id, email, school_id, invited_by, status ['pending','accepted','revoked'], expires_at)

-- obiekty i urządzenia
schools(id, name, address)
facilities(id, school_id, name, type ['orlik','hall','pool'], capacity int,
           access_mode ['SELF_SERVICE','SELF_SERVICE_PATH','STAFFED'],
           price_per_hour_pln numeric, has_locker_room bool, description)
operator_hours(facility_id, weekday 1–7, open_time, close_time)          -- okno MOSiR
school_timetable(id, facility_id, weekday 1–7, start_time, end_time, reason) -- reguła tygodniowa
devices(id, facility_id, name, kind ['PADLOCK','DOOR_READER','TURNSTILE','ALARM_ZONE','LIGHT','INTERCOM'],
        online bool, battery_pct int)
device_secrets(device_id pk → devices, secret text)                    -- RLS włączone, brak polityk dla klientów
access_paths(facility_id, device_id, position int)                        -- uporządkowana ścieżka wejścia

-- kalendarz (JEDNA tabela, dwie warstwy)
calendar_entries(id, facility_id,
                 kind ['SCHOOL_BLOCK','OPERATOR_BLOCK','RESERVATION'],
                 period tstzrange,  -- zawsze '[)'
                 status ['ACTIVE','PENDING','PAID','EXPIRED','CANCELLED','TO_RESCHEDULE','REFUNDED'],
                 organizer_id, series_id, people_count, reason, created_by, expires_at, created_at)
  EXCLUDE USING gist (facility_id WITH =, period WITH &&)
    WHERE (status IN ('ACTIVE','PENDING','PAID'))
reservation_series(id, organizer_id, facility_id, weekdays int[], start_time, end_time, from_date, to_date)

-- pieniądze i dostęp
payments(id, entry_id or series_id, amount_pln, status ['PENDING','PAID','EXPIRED','REFUNDED'],
         provider_tx_id unique, created_at, paid_at)
access_credentials(id, entry_id null, series_id null, kind ['BOOKING','SERIES','SERVICE'],
                   pin char(6), qr_token text unique, valid_from, valid_to, revoked_at)

-- zdarzenia
events(id, at, facility_id, device_id, entry_id, actor_id,
       type ['OPEN_OK','OPEN_DENIED','WRONG_CODE','ALERT_BRUTE_FORCE','ALERT_BATTERY','ALERT_OFFLINE',
             'REMOTE_OPEN','SERVICE_CODE','LIGHT_ON','LIGHT_OFF','INTERCOM_CALL','BLOCK_CONFLICT'], payload jsonb)
alerts(id, event_id, facility_id, device_id, type, status ['OPEN','ACK','RESOLVED'], created_at)
service_tasks(id, alert_id, facility_id, device_id, description, status ['TODO','DONE'])
notifications(id, user_id, title, body, entry_id, read_at, created_at)    -- in-app, zamiast push
wallet_transactions(id, user_id, kind ['TOP_UP','PAYMENT','REFUND'], amount_pln, payment_id, created_at)  -- saldo = suma
audit_log(id, actor_id, action, target_type, target_id, payload jsonb, at)

settings(key text pk, value jsonb)   -- demo_time_offset, demo_payments, pilot_baseline_pct
-- events, notifications i audit_log mają recorded_at = prawdziwy czas zapisu (retencja).
```

---

## 5. Logika (funkcje RPC w Postgresie)

**Publiczne RPC biznesowe:** `security definer`, `set search_path = ''`, sprawdzanie uprawnień,
`revoke execute ... from public, anon, authenticated` + `grant execute` tylko odpowiedniej roli.

| Funkcja                                                                        | Kto                                       | Co robi                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app_now()`                                                                    | wszyscy                                   | `now() + demo_time_offset`; czas logiki biznesowej. Wyjątek: retencja i `recorded_at` używają prawdziwego `now()`.                                                                                                                                      |
| `expire_pending()`                                                             | system                                    | PENDING z `expires_at <= app_now()` → EXPIRED (+ payment EXPIRED); TO_RESCHEDULE z początkiem `<= app_now()` → REFUNDED (+ payment REFUNDED, kod unieważniony, powiadomienie o zwrocie). Wołane leniwie, przez pg_cron co minutę i przez zegar demo.    |
| `get_availability(facility, from, to)`                                         | authenticated                             | wolne sloty 60 min w oknie operatora minus wpisy kalendarza.                                                                                                                                                                                            |
| `create_reservation(facility, start, hours, people)`                           | authenticated                             | Blokada użytkownika, potem obiektu; `expire_pending()`, okno operatora, zakaz czasu szkoły, pojemność, max 2 PENDING i 5 nadchodzących PENDING/PAID z końcem w przyszłości. PENDING na 15 min i payment; zwraca expires_at i server_now, kolizja 23P01. |
| `create_series(facility, weekdays, start_time, end_time, from, to, people)`    | user                                      | Plan S4, funkcja niezaimplementowana: generator wystąpień Europe/Warsaw z podglądem kolizji i jedną płatnością. Model serii i walidacja kodu SERIES już działają.                                                                                       |
| `confirm_payment(payment_id, provider_tx_id)`                                  | **tylko service_role**                    | idempotentnie: PAID → entry PAID → generuje access_credential. Płatność po wygaśnięciu → REFUNDED.                                                                                                                                                      |
| `cancel_reservation(entry_id)`                                                 | właściciel / super_admin                  | CANCELLED, revoke kodów, zwrot.                                                                                                                                                                                                                         |
| `preview_school_block(facility, period)`                                       | school_admin (swoja szkoła) / super_admin | zwraca listę kolidujących rezerwacji (bez zmian w danych).                                                                                                                                                                                              |
| `add_school_block(facility, period, reason, emergency bool)`                   | school_admin / super_admin                | w jednej transakcji: kolidujące rezerwacje → TO_RESCHEDULE + revoke kodów + notification + event BLOCK_CONFLICT, **potem** insert SCHOOL_BLOCK ACTIVE. Zwykła blokada min. 72 h wcześniej, awaryjna natychmiast.                                        |
| `add_operator_block(...)`                                                      | super_admin                               | blokada serwisowa/turniej MOSiR (nie może wchodzić w czas szkoły).                                                                                                                                                                                      |
| `resolve_conflict(entry_id, new_start or null)`                                | właściciel                                | przeniesienie na wskazany wolny termin albo zwrot (REFUNDED).                                                                                                                                                                                           |
| `validate_access(device_id, device_secret, code)`                              | symulator (sekret urządzenia)             | czy kod (PIN lub QR) jest ważny teraz i czy urządzenie jest na ścieżce obiektu; loguje OPEN_OK / WRONG_CODE; **5 WRONG_CODE w 10 min → ALERT_BRUTE_FORCE**.                                                                                             |
| `report_device_status(device_id, device_secret, battery, online)`              | symulator                                 | aktualizacja; bateria < 20% → ALERT_BATTERY + service_task; offline → ALERT_OFFLINE.                                                                                                                                                                    |
| `remote_open(device_id, reason = null, emergency = false)`                     | super_admin                               | Zamek online: REMOTE_OPEN + audit_log. W czasie szkoły tylko awaryjnie z powodem; hint LESSON_IN_PROGRESS.                                                                                                                                              |
| `issue_service_code(facility, minutes = 30, emergency = false, reason = null)` | super_admin                               | SERVICE na 5–240 min, domyślnie 30; jeśli ważność nachodzi na szkołę, tylko awaryjnie z powodem.                                                                                                                                                        |
| `set_demo_time(offset)`                                                        | super_admin                               | ustawia offset i woła `expire_pending()`.                                                                                                                                                                                                               |

### Kontrakt RPC – zaimplementowane (stan po migracjach z nocy 10/11.12)

Wywołanie: `supabase.rpc('nazwa', { p_... })`. Funkcje `returns table` zwracają **tablicę** wierszy.
Błędy: `error.message` jest po polsku i gotowe do pokazania w UI; `error.code`: `23P01` termin zajęty,
`42501` brak uprawnień, `P0002` nie istnieje, `P0001` reguła biznesowa.

| RPC                                                                                       | Kto                                                                                   | Zwraca                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_availability(p_facility_id, p_from, p_to)`                                           | authenticated                                                                         | `[{ slot_start, slot_end }]` – wolne sloty 60 min, zakres zapytania ≤ 31 dni; oferuje starty najwyżej 21 dni od `app_now()`                                                                                                                                                                                                      |
| `create_reservation(p_facility_id, p_start, p_hours, p_people)`                           | authenticated                                                                         | `[{ entry_id, payment_id, amount_pln, expires_at, server_now }]`; start ≤ 21 dni od app_now(), 1–3 h, max 2 PENDING i 5 nadchodzących PENDING/PAID z końcem w przyszłości, blokada użytkownika → obiektu.                                                                                                                        |
| `pay_reservation(p_payment_id, p_source = 'CARD')`                                        | organizator rezerwacji (mobile, MCP)                                                  | `[{ payment_status, entry_id }]` – `PAID` (idempotentnie, kod wydany raz); `p_source`: `'CARD'` (karta demo, bez bramki, tylko `demo_payments=true`) albo `'WALLET'` (z salda; brak środków → P0001 „Za mało środków na saldzie…”); po wygaśnięciu P0001 „Czas na płatność minął – zarezerwuj termin jeszcze raz.”               |
| `wallet_balance()`                                                                        | authenticated                                                                         | saldo zalogowanego w zł (`numeric`)                                                                                                                                                                                                                                                                                              |
| `top_up_wallet(p_amount_pln)`                                                             | authenticated (niezablokowany)                                                        | nowe saldo; tylko przy `demo_payments=true`; wpłata demo bez bramki 10–2000 zł, saldo maks. 5000 zł                                                                                                                                                                                                                              |
| `list_wallets()`                                                                          | super_admin                                                                           | `[{ user_id, email, display_name, balance_pln, last_tx_at }]` – konta z operacjami salda                                                                                                                                                                                                                                         |
| `confirm_payment(p_payment_id, p_provider_tx_id)`                                         | **service_role** (kontrakt webhooka; w demo wołany wewnętrznie przez pay_reservation) | `[{ payment_status, entry_id }]` – `PAID` albo `REFUNDED` (po wygaśnięciu)                                                                                                                                                                                                                                                       |
| `cancel_reservation(p_entry_id)`                                                          | właściciel / super_admin                                                              | `'CANCELLED'` (PAID → zwrot, kody unieważnione)                                                                                                                                                                                                                                                                                  |
| `validate_access(p_device_id, p_device_secret, p_code)`                                   | anon/authenticated                                                                    | `[{ granted, reason }]` – sekret urządzenia czyta serwer Next z `device_secrets` przez `admin.ts`                                                                                                                                                                                                                                |
| `set_demo_time(p_offset interval)`                                                        | super_admin                                                                           | nowe `app_now()`; „+15 min” = obecny offset + 15 min, reset = `'0'`                                                                                                                                                                                                                                                              |
| `expire_pending()`                                                                        | authenticated / system (+ pg_cron co minutę)                                          | liczba zmienionych rezerwacji: wygasłe PENDING + automatycznie zwrócone TO_RESCHEDULE; zwrot i powiadomienie wykonywane raz                                                                                                                                                                                                      |
| `report_device_status(p_device_id, p_device_secret, p_battery_pct, p_online)`             | anon/authenticated (symulator)                                                        | `[{ alert_type, alert_id }]` – nowe alerty (bateria < 20% → alert + zadanie serwisu; offline → alert)                                                                                                                                                                                                                            |
| `remote_open(p_device_id, p_reason = null, p_emergency = false)`                          | super_admin                                                                           | id zdarzenia REMOTE_OPEN; offline → błąd. W czasie szkoły zwykła próba → P0001 i hint LESSON_IN_PROGRESS; awaryjna wymaga powodu, payload emergency/during_lesson/reason widoczny dla szkoły.                                                                                                                                    |
| `issue_service_code(p_facility_id, p_minutes = 30, p_emergency = false, p_reason = null)` | super_admin                                                                           | `[{ credential_id, pin, qr_token, valid_to }]`; 5–240 min. Ważność nachodząca na szkołę wymaga trybu awaryjnego i powodu; hint LESSON_IN_PROGRESS, zdarzenie SERVICE_CODE dla szkoły.                                                                                                                                            |
| `set_alert_status(p_alert_id, p_status)`                                                  | super_admin                                                                           | `'ACK'` / `'RESOLVED'`                                                                                                                                                                                                                                                                                                           |
| `complete_service_task(p_task_id)`                                                        | super_admin                                                                           | void; rozwiązuje też alert zadania                                                                                                                                                                                                                                                                                               |
| `preview_school_block(p_facility_id, p_start, p_end)`                                     | admin szkoły obiektu / super_admin                                                    | `[{ entry_id, starts_at, ends_at, status, people_count }]` – kolidujące rezerwacje, bez zmian w danych                                                                                                                                                                                                                           |
| `add_school_block(p_facility_id, p_start, p_end, p_reason, p_emergency = false)`          | admin szkoły obiektu / super_admin                                                    | `[{ block_id, displaced }]`; zwykła ≥ 72 h wcześniej, awaryjna od razu; wypełnia tylko luki w istniejącym czasie szkoły (części mają wspólnego autora, `created_at` i powód; okres w całości szkolny → błąd); OPERATOR_BLOCK nadal koliduje błędem; PAID → TO_RESCHEDULE + kod unieważniony + powiadomienie, PENDING → CANCELLED |
| `remove_school_block(p_block_id)`                                                         | admin szkoły obiektu / super_admin                                                    | void; aktywna blokada dodana przez szkołę/MOSiR (bez stałego planu lekcji z harmonogramu) z końcem w przyszłości → wszystkie jej części CANCELLED + audit_log; nie przywraca przesuniętych rezerwacji ani kodów                                                                                                                  |
| `add_operator_block(p_facility_id, p_start, p_end, p_reason)`                             | super_admin                                                                           | `[{ block_id, displaced }]`; nie może wchodzić w czas szkoły                                                                                                                                                                                                                                                                     |
| `resolve_conflict(p_entry_id, p_new_start = null)`                                        | właściciel                                                                            | `'PAID'` (przeniesienie, ta sama długość, nowy kod, start najwyżej za 21 dni) albo `'REFUNDED'` (null = zwrot); po automatycznym zwrocie nie można przywrócić rezerwacji                                                                                                                                                         |
| `create_admin_invitation(p_email, p_school_id)`                                           | super_admin                                                                           | `[{ invitation_id, existing_user }]`; istniejące konto tylko gdy już jest dyrektorem i nie jest zablokowane (konto mieszkańca → błąd); `existing_user = false` → route handler (service role) woła `auth.admin.generateLink({ type: 'invite', email })` i pokazuje link; `true` → konto od razu przypięte, link niepotrzebny     |
| `list_school_admins()`                                                                    | super_admin                                                                           | `[{ user_id, email, display_name, status: 'invited'/'active'/'blocked', school_ids, school_names }]`                                                                                                                                                                                                                             |
| `assign_school_admin(p_user_id, p_school_id, p_replace = true)`                           | super_admin                                                                           | void; `p_replace` odpina od pozostałych szkół                                                                                                                                                                                                                                                                                    |
| `block_school_admin(p_user_id)`                                                           | super_admin                                                                           | void; odpina od szkół + `blocked_at`; ban logowania robi route handler (`auth.admin.updateUserById(id, { ban_duration })`)                                                                                                                                                                                                       |
| `pilot_report(p_from date, p_to date)`                                                    | MOSiR / dyrektor swoich szkół                                                         | Wiersze per obiekt: identyfikatory i nazwy obiektu/szkoły, offered_hours, booked_hours, utilization_pct, revenue_pln, paid_reservations, cancelled_reservations, expired_reservations, entries (OPEN_OK), incidents (alerty). Zakres ≤ 92 dni w Europe/Warsaw.                                                                   |
| `extend_school_timetable(p_days = 28)`                                                    | system / super_admin                                                                  | Liczba dopisanych SCHOOL_BLOCK z reguł tygodniowych, tylko w lukach, zakres 1–60 dni; cron codziennie dosuwa 28 dni.                                                                                                                                                                                                             |
| `purge_old_data()`                                                                        | system / super_admin                                                                  | JSON `{ events_anonymized, notifications_deleted, audit_deleted }`; 12 mies. / 90 dni / 24 mies. od recorded_at i prawdziwego now(); audit usuwa tylko system bez użytkownika (cron), każde wywołanie zostawia ślad.                                                                                                             |

Płatność (mobile): „Zapłać” → wybór źródła (karta demo / saldo) → animacja → `pay_reservation` → bilet. Brak płatności w 15 min → rezerwacja wygasa (S2). Saldo: księga `wallet_transactions` (RLS: własne operacje, MOSiR wszystkie; zapis tylko przez RPC) – `TOP_UP`, `PAYMENT`, `REFUND`; każda płatność z salda, która przechodzi w REFUNDED (anulowanie, rezygnacja po kolizji, automatyczny zwrot), wraca na saldo triggerem. Seed: Jan ma 1000 zł. Asystent MCP kupuje z salda przez te same RPC.
Odczyty bez RPC (RLS): `facilities`, `operator_hours`, `access_paths`+`devices`, moje `calendar_entries`/`payments`/`access_credentials`, `notifications`, `settings`.
Zamek: każdy nieważny kod → „Nieprawidłowy kod.” (bez zdradzania, czy PIN istnieje); 5 nieudanych prób na obiekcie w oknie `(app_now() - 10 min, app_now()]` → alert + lockout PIN-ów (komunikat „Zbyt wiele błędnych prób…”). Zdarzenia z przyszłości po cofnięciu zegara nie są liczone. Ważny losowy token QR BOOKING/SERIES/SERVICE nadal działa w lockoucie (pełna walidacja czasu, opłacenia, ścieżki i unieważnienia); każdy PIN, także serwisowy, jest blokowany. Odrzucone próby podczas lockoutu nadal podtrzymują licznik.
Powiadomienia: tabela `notifications` (RLS: własne; `read_at` można ustawić). Propozycje przeniesienia w mobile: `get_availability` dla tego obiektu.
Rolę dyrektora dostaje tylko konto utworzone linkiem zaproszenia (`invited_at`), nie samodzielna rejestracja.
Jeszcze NIE ma: `create_series` (S4).

### Kontrakt RPC – poprawki po ocenie: zaimplementowane (noc 10/11.12, main i Supabase Cloud)

| RPC / zmiana                                                                              | Kto                                              | Zwraca / zachowanie                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `settings.demo_payments` (bool, seed `true`)                                              | –                                                | `false` → `pay_reservation(..., 'CARD')` i `top_up_wallet` dają P0001 „Płatności demonstracyjne są wyłączone…”; płatność z salda działa; produkcyjna droga opłacenia to tylko webhook bramki (`confirm_payment`, service_role). Mobile ukrywa „Karta demo” i „Doładuj”, gdy `false` (także przy błędzie odczytu ustawienia).                     |
| `remote_open(p_device_id, p_reason = null, p_emergency = false)`                          | super_admin                                      | id zdarzenia. Gdy na obiekcie trwa czas szkoły (aktywny SCHOOL_BLOCK obejmuje `app_now()`) i `p_emergency = false` → P0001, `error.hint = 'LESSON_IN_PROGRESS'`, komunikat „Trwają zajęcia szkolne…”. Awaryjnie wymaga niepustego `p_reason`. Zdarzenie `REMOTE_OPEN` ma `payload: { reason, emergency, during_lesson }` i widzi je szkoła.      |
| `issue_service_code(p_facility_id, p_minutes = 30, p_emergency = false, p_reason = null)` | super_admin                                      | jak dotąd; gdy ważność kodu nachodzi na czas szkoły – te same zasady i `hint` co `remote_open`. Zdarzenie `SERVICE_CODE` z `payload: { reason, emergency, during_lesson, valid_to }`.                                                                                                                                                            |
| `create_reservation(...)`                                                                 | authenticated                                    | najwyżej 5 nadchodzących rezerwacji (PENDING/PAID z końcem w przyszłości), w tym 2 nieopłacone. Blokada najpierw per użytkownik, potem obiekt chroni limity także przy równoległych zakupach na różnych obiektach.                                                                                                                               |
| `pilot_report(p_from date, p_to date)`                                                    | super_admin; dyrektor (swoje)                    | `[{ facility_id, facility_name, facility_type, school_id, school_name, offered_hours, booked_hours, utilization_pct, revenue_pln, paid_reservations, cancelled_reservations, expired_reservations, entries, incidents }]` – wiersz na obiekt; dni w Europe/Warsaw, zakres ≤ 92 dni. Cel pilotażu: `settings.pilot_baseline_pct` (seed 30) × 1,5. |
| światło (S8)                                                                              | system                                           | `expire_pending()` woła automatykę: `LIGHT_ON` na start opłaconej rezerwacji, `LIGHT_OFF` 5 min po końcu (zdarzenia z `device_id` urządzenia LIGHT i `entry_id`). Stan światła = ostatnie zdarzenie `LIGHT_*` urządzenia z `at <= app_now()`.                                                                                                    |
| `school_timetable` (tabela) + `extend_school_timetable(p_days = 28)`                      | odczyt: MOSiR, dyrektor; RPC: system/super_admin | stały plan lekcji jako reguła tygodniowa `(facility_id, weekday 1–7, start_time, end_time, reason)`; cron codziennie dosuwa SCHOOL_BLOCK planu na 28 dni do przodu (tylko w lukach).                                                                                                                                                             |
| `purge_old_data()`                                                                        | system (cron dzienny) / super_admin              | retencja od prawdziwego `recorded_at` i `now()`: zdarzenia > 12 mies. anonimizowane (`actor_id`, `entry_id`, `payload`), przeczytane powiadomienia > 90 dni usuwane; audit_log > 24 mies. usuwa tylko system bez użytkownika (cron). Każde uruchomienie zapisuje wynik w audit_log. Świadomy wyjątek od `app_now()`.                             |

### Reguły czasu i kodów

- Sloty 60 min od pełnej godziny, rezerwacja 1–3 h. Strefa czasowa: **Europe/Warsaw** (uwaga na DST 28.03.2027).
- Horyzont startu rezerwacji i przeniesienia: 21 dni od `app_now()` (włącznie); dostępność stosuje ten sam limit.
- Okno operatora (seed): pn–pt 16:00–22:00, sob–nd 8:00–22:00. Czas szkoły: pn–pt 7:30–16:00 jako SCHOOL_BLOCK z reguł `school_timetable`; cron codziennie dosuwa plan na 28 dni. W `/school` działa podgląd reguł, bez edytora.
- Kod generowany **dopiero po opłaceniu**. Ważny od 10 min przed startem do końca rezerwacji.
- Kod serii (S4) przypisany do `series_id`: `validate_access` sprawdza, czy teraz trwa opłacone wystąpienie.
- Światło S8 wdrożone: ON na start opłaconej rezerwacji, OFF 5 min po końcu ostatniej; rezerwacje jedna po drugiej nie gaszą światła. Automatykę woła `expire_pending` (cron co minutę, operacje i zegar demo).
- Wyjście zawsze wolne (droga ewakuacyjna) – blokujemy tylko wejście.
- Timer 15:00 w aplikacji liczony z `expires_at` i `server_now` z serwera, nie z zegara telefonu.

### Tryby dostępu obiektu (odpowiedź na „nie otworzy reszty szkoły”)

- `SELF_SERVICE` – osobne wejście z zewnątrz (Orliki): kod otwiera bramę i zaplecze.
- `SELF_SERVICE_PATH` – wejście przez szkołę, reszta odcięta: kod otwiera tylko ścieżkę (wejście boczne → strefa alarmu → szatnia → sala).
- `STAFFED` – nie da się odciąć reszty / basen (ratownicy, ESOK): rezerwacja możliwa, ale wejście z obsługą. Bilet mówi „pokaż kod obsłudze”; basen nie ma samoobsługowej ścieżki zamków.

---

## 6. Role, uprawnienia i bezpieczeństwo

| Akcja                                  | user                                          | school_admin               | super_admin                         |
| -------------------------------------- | --------------------------------------------- | -------------------------- | ----------------------------------- |
| rezerwuje, płaci, dostaje kod          | ✅                                            | ✅ (w mobile jak user)     | ✅                                  |
| blokady szkoły                         | ❌                                            | ✅ tylko swoje szkoły      | ✅ awaryjne w imieniu szkoły        |
| blokady operatora                      | ❌                                            | ❌                         | ✅                                  |
| obiekty, cennik, zamki, ścieżki        | ❌                                            | 👁 odczyt swoich            | ✅                                  |
| zapraszanie / blokowanie adminów       | ❌                                            | ❌                         | ✅                                  |
| zdalne otwarcie, kod serwisowy, alerty | ❌                                            | ❌                         | ✅                                  |
| zwroty                                 | ✅ własne: anulowanie / rezygnacja po kolizji | ✅ własne jako organizator | ✅ każda rezerwacja                 |
| rezerwacja w czasie szkoły             | ❌                                            | ❌                         | ❌ (**bez wyjątków**, pilnuje baza) |

- **Super admin nie da się zarejestrować** – pierwsze konto w `seed.sql`, kolejne tylko przez SQL.
- `revoke update (role) on profiles from authenticated` – rola zmieniana tylko przez RPC super admina.
- Helpery `is_super_admin()`, `is_school_admin(school_id)` używane w RLS i w RPC.
- RLS na każdej tabeli od pierwszej migracji. Next middleware chroni `/admin` i `/school`, ale prawdziwą ochroną jest RLS.
- Klucz service role **tylko** w zmiennych środowiskowych serwera Next. Nigdy w mobile, nigdy w repo.
- Uczestnicy grupy nie są w systemie (RODO: zero danych uczestników). Organizator: e-mail + nazwa.
- Każda akcja super admina → `audit_log`.

### Onboarding admina obiektu

1. Super admin → „Szkoły” → szkoła → „Zaproś administratora” (e-mail).
2. Route handler Next (sprawdza super admina, service role) → `auth.admin.generateLink({ type: 'invite' })` + rekord `admin_invitations`.
3. Link pokazuje się na ekranie z „Kopiuj” (bez wysyłki maila – limity SMTP Supabase).
4. Dyrektor otwiera link → ustawia hasło → trigger nadaje rolę `school_admin` i przypisuje szkołę.
5. Lista adminów: zaproszony / aktywny / zablokowany; akcje: ponów, przypisz do innej szkoły, zablokuj (odpięcie + ban).

---

## 7. Ekrany

### Mobile – użytkownik (Expo)

| Priorytet | Ekran                                                                                                                               |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| P0        | Logowanie (e-mail + hasło; konta demo z seeda)                                                                                      |
| P0        | Lista obiektów (typ, cena/h, tryb: „bez szatni”, „wejście z obsługą”)                                                               |
| P0        | Obiekt: opis, capacity, cena, ścieżka wejścia, 3 tygodnie wolnych slotów                                                            |
| P0        | Rezerwacja: slot, liczba godzin, liczba osób                                                                                        |
| P0        | Podsumowanie: cena, timer 15:00 (z serwera), „Zapłać” → animacja płatności w aplikacji (bez bramki) → `pay_reservation` → bilet     |
| P0        | Bilet: obiekt, termin, PIN + QR, ważność („aktywny za 2 h” / „aktywny” / „wygasł”), ścieżka wejścia, „Udostępnij kod” (share sheet) |
| P1        | Moje rezerwacje + powiadomienia (in-app) o kolizji → „przenieś na najbliższy wolny” / „zwrot”                                       |
| P2        | Rezerwacja „co tydzień” (S4)                                                                                                        |

### Web `/school` – admin obiektu

| Priorytet | Ekran                                                                                     |
| --------- | ----------------------------------------------------------------------------------------- |
| P0        | Kalendarz tygodnia obiektu: warstwa szkoły (szara), rezerwacje (kolor), wolne             |
| P0        | „Dodaj blokadę”: obiekt, zakres, powód, zwykła/awaryjna → **podgląd kolizji** → zatwierdź |
| P1        | Pulpit szkoły: obiekty, najbliższe rezerwacje, ostatnie zdarzenia                         |
| P1        | Ścieżka dostępu obiektu (podgląd, które drzwi otwiera kod)                                |

### Web `/admin` – super admin (MOSiR)

| Priorytet | Ekran                                                                                                                                                                   |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0        | Pulpit dyspozytora: 5 kafelków obiektów (trwająca rezerwacja, urządzenia online/bateria), lista alertów, log zdarzeń; akcje: zdalne otwarcie, kod serwisowy, ACK alertu |
| P0        | Administratorzy: zaproszenie (link do skopiowania), lista ze statusami, blokada                                                                                         |
| P1        | Szkoły i obiekty (odczyt z seeda: obiekty, urządzenia, ścieżki, cennik)                                                                                                 |
| P1        | Rezerwacje: lista, anuluj, zwrot                                                                                                                                        |
| P1        | Kalendarz dowolnego obiektu + blokady operatora                                                                                                                         |
| P1        | Zadania serwisu                                                                                                                                                         |
| P1        | Raport dla gminy (S9) `/admin/raport` (do 92 dni, CSV, druk), KPI dziś / 7 dni; salda `/admin/salda`                                                                    |

### Web – narzędzia demo

| Priorytet | Ekran                                                                                                                                                                                                                                                                                     |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0        | `/simulator` – wybór obiektu i urządzenia; „Czytnik / PIN”; pole tokenu QR; suwak baterii; przełącznik online; wynik (zielone/czerwone). Czytnik QR kamerą nie jest zaimplementowany (brak pakietu skanera) – następny krok. Domofon reprezentowany jako zdarzenie, bez rozmowy głosowej. |
| P0        | Zegar demo (w `/simulator` i `/admin`): „+15 min”, „skocz do daty i godziny”, „reset”                                                                                                                                                                                                     |

### Świadomie poza zakresem (do README)

Edycja/CRUD szkół i obiektów (dane z seeda), edytor stałego harmonogramu szkoły (reguła tygodniowa, cron i podgląd już działają), osobne panele serwisu i gminy (raport w panelu MOSiR działa),
QR per uczestnik i śluzy wejściowe, check-in ze zdjęciem (S5), push, faktury (zostaje pole NIP), prawdziwe płatności,
OAuth Google/Apple (następny krok), integracja z ESOK i kołowrotami basenu, Apple/Google Wallet.

---

## 8. Dane testowe (`seed.sql`)

- Szkoły i obiekty:
  - Orlik ul. Husarska – `SELF_SERVICE`, capacity 30, 80 zł/h, urządzenia: kłódka bramy (PADLOCK), kłódka zaplecza (PADLOCK), LIGHT, INTERCOM.
  - Orlik nr 2 – `SELF_SERVICE`, capacity 30, 80 zł/h, **kłódka z baterią 18%** (pod S7).
  - Sala gimnastyczna SP A – `SELF_SERVICE_PATH`, capacity 40, 120 zł/h, ścieżka: DOOR_READER wejście boczne → ALARM_ZONE → DOOR_READER szatnia → DOOR_READER sala.
  - Sala gimnastyczna SP B – `STAFFED`, capacity 40, 120 zł/h.
  - Basen przyszkolny – `STAFFED`, capacity 6 (cały basen w MVP; tory to następny krok), 60 zł/h, TURNSTILE.
- Okna operatora i początkowe blokady szkolne pn–pt 7:30–16:00 na 4 tygodnie; reguły `school_timetable` i cron stale dosuwają blokady na 28 dni.
- Konta (hasło demo w README):
  - `mosir@demo.pl` – super_admin
  - `dyrektor.a@demo.pl` – school_admin szkoły A (Orlik Husarska + Sala SP A)
  - `dyrektor.b@demo.pl` – school_admin szkoły B
  - `jan@demo.pl`, `ola@demo.pl` – user
  - `klub.siatka@demo.pl` – user (klub)
- Kilka rezerwacji PAID, jedna PENDING, jedna EXPIRED, kilka zdarzeń i jeden otwarty alert.

---

## 9. Scenariusz demo (kolejność na speechu)

1. **S1** Jan: Husarska wt 19–20 → płatność z salda → bilet PIN/QR → zegar wt 18:55 → PIN na bramie i zapleczu → OPEN_OK w pulpicie.
2. **S8** Skok na start 19:00 → światło ON; skok na 20:06 → OFF (jeśli nie ma kolejnej rezerwacji). Nie anuluj S1 przed tym krokiem.
3. **S2** Ola rezerwuje przyszły wolny slot i nie płaci → +15 min → „Odśwież status” → wygasła, brak kodu, wolny slot.
4. **S3** Reset zegara; dyrektor A: sobota za tydzień 9–14 → podgląd kolizji → zatwierdzenie → Jan: powiadomienie → przeniesienie albo zwrot.
5. **S6** Husarska: 5 nieważnych PIN-ów → alert MOSiR.
6. **S7** Orlik nr 2 online: raport baterii 18% → alert + zadanie → zdalne otwarcie lub kod serwisowy.
7. **Ochrona lekcji** Skok na dzień roboczy 10:00 z aktywnym czasem szkoły → zwykłe zdalne otwarcie odrzucone → „Awaryjnie” z powodem → czerwone zdarzenie u dyrektora.
8. **Raport dla gminy** Reset zegara; `/admin/raport` → przygotowany zakres (≤ 92 dni) → wykorzystanie vs cel +50%, przychód, incydenty, CSV i druk. Baza 30% → cel 45% jest założeniem do potwierdzenia z gminą.
9. **Bonus MCP, 30 s na końcu** Wycena wolnego terminu → potwierdzenie dokładnej kwoty → zakup wyłącznie z salda, domyślny limit 300 zł → rezerwacja w aplikacji i panelu MOSiR.

Przy ograniczeniu czasu priorytetem są S1 i S2; pozostałe punkty skracamy, zachowując kolejność.
Zaproszenie dyrektora można pokazać w Q&A według README. S4 pozostaje planem; nie wykonujemy go na demo.
Szczegóły przygotowania, resetów i Q&A: [SPEECH.md](docs/SPEECH.md).

---

## 10. Jakość (pod automatyczną analizę kodu)

- TypeScript `strict`, ESLint + Prettier, zero `any`, zero sekretów w repo, `.env.example`.
- Skrypty w root: `pnpm lint`, `pnpm typecheck`, `pnpm test` (pgTAP przez `supabase test db`), `pnpm test:unit`.
- Wyniki po nocnych poprawkach: 245 testów pgTAP w 17 plikach zielonych (strumień DB); 40/40 unit PASS, w tym 18 mobile; próba Cloud S1/S2/S3/S6/S7 po wdrożeniu web 29/29 PASS (koordynator).
- Testy pgTAP (minimum): kolizja dwóch rezerwacji, wygaśnięcie PENDING, blokada szkoły przestawia rezerwację na TO_RESCHEDULE,
  brak rezerwacji w czasie szkoły, ważność kodu w czasie, 5 złych prób → alert, RLS (dyrektor A nie widzi szkoły B), user nie wywoła `confirm_payment`.
- Małe commity z sensownymi opisami. Typy DB generowane do `packages/shared`.
- README: opis, architektura (diagram), uruchomienie krok po kroku, konta demo, scenariusze, linki do DECISIONS.md i AI_LOG.md.

---

## 11. Odpowiedzi na trudne pytania jury (do DECISIONS.md i speechu)

1. **Dwie osoby na ten sam slot?** Decyduje baza, nie aplikacja: constraint EXCLUDE GiST na `tstzrange` + advisory lock na obiekt. Przegrany dostaje „termin właśnie zajęty”. Pokazujemy test.
2. **Blokada 15 min?** PENDING z `expires_at`, wygaszanie leniwe przy każdym odczycie/zapisie + cron. Max 2 PENDING i 5 nadchodzących na konto, pod blokadą użytkownika. Kod powstaje dopiero po płatności, więc nie ma czego unieważniać.
3. **Zamek bez połączenia?** Docelowo kody czasowe wgrywane do zamka z wyprzedzeniem (zamek sprawdza offline); unieważnienie czeka w kolejce, dlatego kody są krótkie i wydawane blisko terminu. Awaryjnie: kod serwisowy 30 min albo klucz awaryjny; dyspozytor dostaje alert „offline”. Projekt transmisji (nie wdrożona integracja): klucz per urządzenie, AES-128 + HMAC-SHA256, nonce i znacznik czasu przeciw replay.
4. **5 obiektów vs 40?** Indeksy GiST i blokady per obiekt ograniczają wzajemne oczekiwanie; nie mamy pomiaru dla 40 obiektów. Wąskim gardłem mogą być dyżury i API zamków, więc mamy światło, alerty i raport; dalej pomiary, wygaszanie w cronie i Realtime. Przelicznik ok. 1 dyspozytor / 2 obiekty bez automatyki jest założeniem organizacyjnym, nie wynikiem testu.
5. **Szkoła a reszta budynku?** Tryby dostępu (SELF_SERVICE / SELF_SERVICE_PATH / STAFFED) i ścieżka zamków per obiekt; obiekt, którego nie da się odciąć, nie jest samoobsługowy.
6. **Rola AI?** AI generowało migracje i ekrany; weryfikowaliśmy testami pgTAP i ręcznym przejściem scenariuszy. Konkretne pomyłki AI w AI_LOG.md.

---

## 12. Plan pracy i kamienie milowe

| Do    | Cel                                                                                                                                             |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 13:00 | GitHub + Supabase Cloud + szkielet monorepo; Next i Expo startują puste; `nodeLinker: hoisted` w pnpm-workspace.yaml; CI-skrypty lint/typecheck |
| 15:00 | Migracje: schemat, constraint, `app_now()`, RPC rezerwacji i płatności, RLS, granty, seed, testy pgTAP kolizji                                  |
| 18:00 | **S1 end-to-end na telefonie** (checkpoint: jeśli mobile nie działa → przepływ użytkownika w responsywnym Next)                                 |
| 22:00 | S2 + S3 (blokada dyrektora, powiadomienia)                                                                                                      |
| 02:00 | S6 + S7 (pulpit MOSiR, alerty, symulator baterii, zdalne otwarcie) + zaproszenia adminów                                                        |
| 08:30 | README, DECISIONS.md, AI_LOG.md, próba demo, **freeze**                                                                                         |
| 10:00 | Link do repo zgłoszony                                                                                                                          |

Podział na 3 strumienie po skończeniu migracji: **DB** (RPC, RLS, testy) · **Web** (/admin, /school, /simulator) · **Mobile**.

### Pierwsze zadanie dla agenta ✅ zrobione (10.12)

1. Szkielet monorepo wg struktury z sekcji 3 (pnpm workspaces, `nodeLinker: hoisted` w pnpm-workspace.yaml, `apps/web` Next.js TS + Tailwind, `apps/mobile` Expo Router TS, `packages/shared`).
2. `supabase init`, pierwsza migracja: extension `btree_gist`, enumy, tabele z sekcji 4, constraint EXCLUDE, `settings` + `app_now()`.
3. `seed.sql` z sekcji 8.
4. README z instrukcją uruchomienia.
   Nie rób UI, dopóki migracja i seed nie przechodzą `supabase db reset`.

---

## 13. Dziennik decyzji

- Nazwa aplikacji: **MosirManager** (zastępuje roboczą nazwę „PoDzwonku”).
- Super admin = MOSiR (rola z briefu, nie wymyślona).
- Jeden kod na rezerwację (PIN + QR), udostępniany przez organizatora. QR per uczestnik = następny krok (wymaga czytników/śluz, których brief nie zakłada dla Orlików).
- Cena za obiekt za godzinę, nie za osobę; organizator odpowiada za grupę.
- Logika w RPC Postgresa, nie w API Next – jedno źródło prawdy dla web i mobile.
- Polling zamiast Realtime (mniej ryzyka na demo).
- Bez deep linków i bez wysyłki maili (ryzyko na demo).
- Supabase: **Cloud** (`mosir-manager`, eu-central-1) = wspólny backend aplikacji i demo; **lokalny** (Docker, porty 553xx) = pisanie migracji i testy pgTAP.
- Zmiany biznesowe przez RPC `security definer`; odczyty przez RLS. Wyjątki: własne profiles.display_name i notifications.read_at. Domyślne uprawnienia w `public` są odebrane klientom, więc **każda nowa funkcja RPC potrzebuje jawnego `grant execute`**, a nowa tabela – `enable row level security` i polityk.
- Sekrety urządzeń w osobnej tabeli `device_secrets` bez polityk RLS (zamiast kolumny w `devices`) – klient API nie odczyta ich nawet przez `select *`.
- `access_credentials.facility_id` (potrzebne dla kodów SERVICE) + constraint: ten sam PIN nie działa jednocześnie dwa razy na jednym obiekcie.
- pnpm 12 ignoruje `node-linker` w `.npmrc` → `nodeLinker: hoisted` jest w `pnpm-workspace.yaml`.
- `packages/shared` konsumowany jako źródło TS (bez builda); Next ma `transpilePackages`.
- Seed liczy daty względem dnia uruchomienia; rezerwacja Jana pod S3 jest w sobotę **za tydzień** (≥ 72 h → zwykła, nieawaryjna blokada).
- Uprawnienia funkcji: globalne `alter default privileges for role postgres revoke execute on functions from public` – nowa funkcja w `public` nie jest wywoływalna przez nikogo poza `postgres`/`service_role`, dopóki nie dostanie `grant execute`. Funkcje pomocnicze w testach też potrzebują grantu.
- Testy pgTAP: `supabase/tests/database/*.test.sql`, logowanie w teście przez `request.jwt.claims` + `role`, zegar przez `settings.demo_time_offset`.
- Makieta Astry (`docs/design/makieta-ui.html`) wyznacza kierunek UI web i mobile: jasny, ciepły motyw, ciemna zieleń i modele izometryczne.
- Tokeny kolorów i dane modeli SVG są wspólne w `@mosir/shared`; renderery web i native korzystają z tych samych danych.
- Publiczny landing działa pod `/` i prowadzi do paneli; aplikacja mieszkańca działa w Expo, z Expo Web jako planem B.
- Audyt DB: limit startu 21 dni i codziennie dosuwany plan 28 dni ograniczają sprzedaż do pokrytego harmonogramem okresu; nierozwiązane kolizje są automatycznie zwracane w chwili początku. Nowa blokada szkoły wypełnia tylko luki w czasie szkoły (nie scala), więc jej zdjęcie nie usuwa planu lekcji; stałego planu nie da się zdjąć przez RPC. Zdjęcie nie odtwarza przesuniętych rezerwacji.
- Płatność w aplikacji mobilnej i z salda przez MCP: bez strony bramki w web, płatność symulowana z animacją przez RPC `pay_reservation` (organizator). `confirm_payment` zostaje jako kontrakt webhooka prawdziwej bramki (service_role). Saldo konta i asystent MCP kupujący z salda są gotowe.
- Saldo jako księga operacji (tylko dopisywanie, saldo = suma), nie kolumna w profilu: pełna historia dla audytu i brak wyścigów przy zwrotach; blokada advisory per użytkownik przy wpłacie i płatności.
- Asystent MCP kupuje wyłącznie z salda i jako użytkownik (bez uprawnień serwera); zgoda = podanie kwoty z wyceny, twardy limit kwoty w serwerze MCP, a saldo i RLS pilnuje baza.
- `demo_payments` rozdziela symulację od produkcji: false odrzuca kartę demo i doładowania; saldo działa. Webhook confirm_payment pozostaje wyłącznie service_role.
- Ochrona lekcji: zdalne otwarcie i kod serwisowy w czasie szkoły tylko awaryjnie z powodem; czerwony wpis widoczny dla szkoły, bez danych organizatorów.
- Max 5 nadchodzących i 2 nieopłacone pod blokadą użytkownika → obiektu, żeby równoległe zakupy na różnych obiektach nie omijały limitu.
- Raport S9 i KPI działają; wykorzystanie łączne = suma zarezerwowanych / suma udostępnionych godzin. Baza 30% i cel 45% (+50%) są założeniem do potwierdzenia z gminą.
- Światło S8 działa przez zdarzenia i expire_pending; rezerwacje jedna po drugiej nie gaszą światła.
- Plan lekcji to reguły school_timetable + codzienny cron na 28 dni, z podglądem szkoły; edytor pozostaje poza zakresem.
- Retencja działa codziennie: zdarzenia 12 mies., przeczytane powiadomienia 90 dni, audit 24 mies. tylko systemowo; recorded_at i prawdziwe now() są świadomym wyjątkiem od app_now(), chroniącym ślady działań. Każde uruchomienie zostawia wpis.
- S4: model i walidacja kodu SERIES gotowe, generator wystąpień odłożony. OAuth, AES/HMAC zamków, tory basenu i ukrycie stanu zamków przed mieszkańcami to następne kroki. Wypchniętych migracji nie sprzątamy przez edycję historii.
- _(dopisuj kolejne decyzje tutaj)_

---

## 14. Zasady pracy w repo (dla każdego agenta: Claude, Codex, Antigravity)

- **Kto co robi: `docs/TASKS.md`** – wpisz się przy zadaniu, które bierzesz, i oznacz ✅ po skończeniu.
- `AGENTS.md` to symlink do tego pliku. W `apps/web/AGENTS.md` i `apps/mobile/AGENTS.md` są wskazówki frameworków
  (Next 16 i Expo SDK 58 różnią się od danych treningowych – czytaj dokumentację z `node_modules`/docs.expo.dev).
- **Migracje:** nowy plik w `supabase/migrations/` (nigdy nie edytuj już wypchniętego) → `pnpm db:reset` → `pnpm test` →
  `pnpm db:types` → commit. Do Cloud wypycha **tylko strumień DB** (`supabase db push --linked`), żeby nie było konfliktów.
- Po zmianie schematu zawsze `pnpm db:types` – web i mobile importują typ `Database` z `@mosir/shared`.
- Klienci Supabase: web `apps/web/src/lib/supabase/{client,server,admin}.ts`, mobile `apps/mobile/src/lib/supabase.ts`.
  `admin.ts` (service role) tylko w route handlerach, które same sprawdzają uprawnienia.
- Sekrety tylko w `.env.local` (ignorowane przez git); wzór w `.env.example`.
- Przed commitem: `pnpm typecheck && pnpm lint`. Commit = jedna rzecz, prefiks `feat:/fix:/chore:/docs:/test:`.
- Każdą istotną pomyłkę AI i to, jak ją wykryliśmy, dopisz do `docs/AI_LOG.md` (jury o to pyta).
