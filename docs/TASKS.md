# Tablica zadań MVP

> Jedno źródło prawdy o tym, kto co robi. Bierzesz zadanie → wpisz się w kolumnie „Kto”, skończone → ✅.
> Kontrakt RPC: `CLAUDE.md` sekcja 5. Nie ruszaj cudzego katalogu bez uzgodnienia.

## Strumienie i właściciele

| Strumień                                    | Kto                          | Katalog                                           |
| ------------------------------------------- | ---------------------------- | ------------------------------------------------- |
| DB (RPC, RLS, testy, push do Cloud)         | Claude #1                    | `supabase/`, `packages/shared`                    |
| Web A: logowanie, panel szkoły, zaproszenia | Codex                        | `apps/web` (`/login`, `/school`, `/admin/admins`) |
| Web B: symulator, pulpit dyspozytora        | Claude #2 (start po Web A-1) | `apps/web` (`/simulator`, `/admin`)               |
| Mobile                                      | Antigravity                  | `apps/mobile`                                     |

## DB

| #   | Zadanie                                                                                                                                       | Scen.    | Kto                       | Stan                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------- | --------------------------------------------------------------------------- |
| D1  | Schemat, RLS, seed                                                                                                                            | –        | Claude #1                 | ✅                                                                          |
| D2  | Rezerwacja, płatność, wygasanie, zamki, zegar demo + testy                                                                                    | S1 S2 S6 | Claude #1                 | ✅                                                                          |
| D3  | Urządzenia, alerty, zdalne otwarcie, kod serwisowy + testy                                                                                    | S7       | Claude #1                 | ✅                                                                          |
| D4  | `preview_school_block`, `add_school_block` (72 h / awaryjna), `resolve_conflict`, powiadomienia, `add_operator_block` + testy                 | S3       | Claude #1                 | ✅                                                                          |
| D5  | Zaproszenia adminów: przyjęcie zaproszenia → rola + szkoła; blokada / przepięcie admina                                                       | rola     | Claude #1                 | ✅                                                                          |
| D6  | Światło ON/OFF wokół rezerwacji (wdrożone jako D13)                                                                                           | S8       | DB                        | ✅ D13: migracja light_automation i light.test.sql                          |
| D7  | (stretch) serie klubu `create_series`                                                                                                         | S4       |                           |                                                                             |
| D8  | Poprawki audytu DB: lockout/QR, zwroty, horyzont 21 dni, wypełnianie luk i zdejmowanie części blokad z ochroną planu lekcji, niezależne testy | S2 S3 S6 | Codex (task_667a106553c7) | ✅ wdrożone na main i Cloud; aktualnie 245 pgTAP w 17 plikach (strumień DB) |

## Web A (Codex)

Zdejmowanie blokad `/school` (audyt): Codex Web A – ✅ dialog i server action `remove_school_block`; grupowanie części, ochrona planu lekcji, test lokalny po `pnpm db:reset` jako dyrektor A, typecheck, lint i build. Test grupowania: `node --experimental-strip-types --test apps/web/src/app/school/school-blocks.test.mjs`.

| #   | Zadanie                                                                                                               | Scen. | Stan             |
| --- | --------------------------------------------------------------------------------------------------------------------- | ----- | ---------------- |
| WA1 | shadcn/ui, layout, `/login`, proxy sesji, wpuszczanie do `/admin` i `/school` wg roli                                 | –     | ✅               |
| WA2 | Usunięcie webowej bramki i endpointu płatności; opisy i dokumenty → płatność tylko w mobile (Codex task_858dadc63bee) | S1 S2 | ✅               |
| WA3 | `/school`: kalendarz tygodnia obiektu (szkoła szara, rezerwacje kolor, wolne)                                         | 01    | ✅               |
| WA4 | `/school`: „Dodaj blokadę” → podgląd kolizji → zatwierdź (po D4)                                                      | S3    | ✅               |
| WA5 | `/admin/admins`: zaproszenie (link do skopiowania), lista, blokada (po D5)                                            | rola  | ✅ Web B (Codex) |
| WA6 | (P1) `/admin/reservations`: lista, anuluj/zwrot                                                                       | –     | ✅ Web B (Codex) |

## Web B (Claude #2)

| #   | Zadanie                                                                                                                                      | Scen. | Stan |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- | ---- |
| WB1 | `/simulator`: obiekt → urządzenie, klawiatura PIN, pole tokenu QR, wynik zielony/czerwony (`validate_access` przez route handler z sekretem) | S1 S6 | ✅   |
| WB2 | `/simulator`: suwak baterii, przełącznik online (`report_device_status`), zegar demo (+15 min, skok do daty, reset)                          | S2 S7 | ✅   |
| WB3 | `/admin`: 5 kafelków obiektów (trwająca rezerwacja, urządzenia, bateria), lista alertów, log zdarzeń, polling 3 s                            | S6 S7 | ✅   |
| WB4 | `/admin`: akcje – zdalne otwarcie, kod serwisowy, ACK alertu, zamknięcie zadania serwisu                                                     | S7    | ✅   |

## Mobile (Antigravity)

| #   | Zadanie                                                                                                                            | Scen. | Stan |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----- | ---- |
| M1  | Usunięcie przykładów szablonu, logowanie, lista obiektów                                                                           | S1    | ✅   |
| M2  | Obiekt: opis, cena, ścieżka wejścia, 3 tygodnie wolnych slotów (`get_availability`)                                                | S1    | ✅   |
| M3  | Rezerwacja (godziny, osoby) → podsumowanie z timerem 15:00 z serwera → „Zapłać” w aplikacji → animacja → `pay_reservation` → bilet | S1 S2 | ✅   |
| M4  | Bilet: PIN + QR, ważność („aktywny za 2 h” / „aktywny” / „wygasł”), ścieżka wejścia, „Udostępnij”                                  | S1    | ✅   |
| M5  | Moje rezerwacje + powiadomienia o kolizji → „przenieś” / „zwrot” (po D4)                                                           | S3    | ✅   |

## Dokumentacja i demo

| #   | Zadanie                                                                             | Kto                         | Stan                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| X1  | `docs/DECISIONS.md` (podział czasu, kody, awarie, z czego zrezygnowaliśmy)          |                             | Claude #1 ✅                                                                                                                                                                   |
| X2  | Web dostępny z telefonu: Railway https://web-production-bde6afe4.up.railway.app     | Claude #1                   | ✅                                                                                                                                                                             |
| X3  | README: panele, scenariusze demo krok po kroku, testy i dokumenty                   | Codex                       | ✅                                                                                                                                                                             |
| X4  | Próba generalna S1, S2, S3, S6 i S7 na Cloud po migracjach; świeży seed przed sceną | Koordynator                 | ✅ API/web 29/29 PASS po nocnych poprawkach; fizyczny telefon i odświeżenie seeda przed sceną do wykonania                                                                     |
| X5  | Speech (problem, rozwiązanie, demo, wartość, następny krok)                         | Codex                       | ✅                                                                                                                                                                             |
| X6  | README: demo rzeczywistego zaproszenia dyrektora po WA5                             | Web B (Codex)               | ✅                                                                                                                                                                             |
| X7  | Lokalne granice Suspense dla `/login` i `/school` (Next 16)                         | Web B (Codex)               | ✅                                                                                                                                                                             |
| X8  | Dokumentacja po audycie: README, speech, decyzje i dziennik AI                      | Codex (worker dokumentacji) | ✅ etykiety sprawdzone w kodzie; migracje audytu opisane jako wdrożone na main i Cloud; 245 pgTAP w 17 plikach (strumień DB), 29/29 unit, próba Cloud 29/29 PASS (koordynator) |

## Wynik audytu DB — wdrożone na main i Supabase Cloud

- Lockout liczy tylko zdarzenia z ostatnich 10 minut do `app_now()`; przyszłe zdarzenia po cofnięciu zegara nie blokują.
- Ważny QR `BOOKING` / `SERIES` / `SERVICE` działa podczas lockoutu po pełnej walidacji; wszystkie PIN-y czekają. Tworzenie serii S4 pozostaje planem.
- `TO_RESCHEDULE` bez decyzji gracza od chwili początku → automatyczny zwrot i powiadomienie przez `expire_pending`.
- Rezerwacje, przeniesienia i dostępność: start najwyżej 21 dni od `app_now()`; seed planu szkoły obejmuje początkowe 4 tygodnie; reguła school_timetable i codzienny cron dosuwają go na 28 dni.
- Nowa blokada szkoły wypełnia tylko luki, bez scalania z lekcjami; okres w całości szkolny daje czytelny błąd.
- `remove_school_block` zdejmuje wszystkie niezakończone części jednej blokady szkoły/MOSiR, zachowuje stały plan i nie przywraca przesuniętych rezerwacji ani kodów.
- Weryfikacja po nocnych poprawkach: 245 pgTAP w 17 plikach zielonych (strumień DB), 40/40 unit PASS, próba Cloud S1/S2/S3/S6/S7 po wdrożeniu web 29/29 kroków PASS (koordynator). Próbę API/web odtwarza `pnpm rehearsal` (`scripts/rehearsal.mjs`); próba fizycznego telefonu pozostaje osobna.

## Saldo i asystent

| Zadanie                                                                | Kto           | Stan |
| ---------------------------------------------------------------------- | ------------- | ---- |
| Saldo: księga `wallet_transactions`, doładowania, płatności i zwroty   | DB            | ✅   |
| Salda mieszkańców w `/admin/salda`, źródło płatności i dokumenty salda | Codex Web A   | ✅   |
| Wybór źródła płatności i doładowanie w mobile                          | Worker mobile | ✅   |
| Asystent MCP korzystający z salda                                      | Worker MCP    | ✅   |

## Poprawki po ocenie jury (noc 10/11.12, cut-line 05:00, freeze 8:30)

Kontrakt nowych RPC: `CLAUDE.md` sekcja 5, „Kontrakt RPC – poprawki po ocenie”. Lokalną bazę (`pnpm db:reset`) resetuje **tylko strumień DB** – web i mobile testują na Cloud.

| #   | Zadanie                                                                                                                                            | Kto                  | Stan                                                                                                                                                                         |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F0  | Mobile: web fallback potwierdzeń, odświeżanie podsumowania, błąd salda, sortowanie propozycji, 3 tygodnie, bilet STAFFED                           | Mobile               | ✅ kod confirmAction, odświeżanie co 15 s, jawny błąd salda, sortowanie, 3 tygodnie i STAFFED; przegląd kodu i 10 testów mobile                                              |
| F0b | MCP: jawne błędy zamiast pustych `catch`                                                                                                           | DB                   | ✅ przegląd obsługi błędów MCP; testy zakupu, anulowania i odczytu biletu w pnpm test:unit                                                                                   |
| D9  | `demo_payments`                                                                                                                                    | DB                   | ✅ migracja demo_payments i guards.test.sql; mobile sprawdza ustawienie                                                                                                      |
| D10 | Ochrona lekcji: `remote_open` / `issue_service_code` awaryjnie z powodem                                                                           | DB                   | ✅ migracja lesson_guard, guards.test.sql i obsługa LESSON_IN_PROGRESS w web                                                                                                 |
| D11 | `pilot_report` + `settings.pilot_baseline_pct`                                                                                                     | DB                   | ✅ migracja pilot_report, report.test.sql; agregacja i CSV sprawdzone testami unit                                                                                           |
| D12 | Limit 5 nadchodzących rezerwacji                                                                                                                   | DB                   | ✅ migracje booking_limit i booking_user_lock; guards.test.sql sprawdza limity, przegląd kodu potwierdza blokadę użytkownika                                                 |
| D13 | Światło S8 (`LIGHT_ON` / `LIGHT_OFF`)                                                                                                              | DB                   | ✅ migracja light_automation i light.test.sql; przegląd stanu światła w web                                                                                                  |
| D14 | `school_timetable` + `extend_school_timetable`                                                                                                     | DB                   | ✅ migracja school_timetable, timetable.test.sql i podgląd w /school                                                                                                         |
| D15 | Retencja `purge_old_data`                                                                                                                          | DB                   | ✅ migracje retention, retention_real_clock, retention_recorded_at; retention.test.sql                                                                                       |
| W7  | Pulpit: pasek KPI; `/admin/raport` (CSV, wydruk); salda w osobnej zakładce; okno „Awaryjnie” przy otwarciu w czasie lekcji                         | Codex Web            | ✅ przegląd KPI, raportu/CSV/druku, /admin/salda i okna awaryjnego; pnpm test:unit 29/29; wcześniejszy worker potwierdził typecheck, lint, build i próbę części web na Cloud |
| W8  | `/school`: ostatnie zdarzenia, raport szkoły, podgląd planu lekcji; stan światła w pulpicie i symulatorze                                          | Codex Web            | ✅ przegląd zdarzeń szkoły, raportu, planu i światła; testy unit stanu światła; wcześniejszy worker potwierdził typecheck, lint i build                                      |
| M6  | Mobile: logika do `src/lib` z testami `node --test`, podział ekranów biletu i obiektu na komponenty, ukrycie karty demo przy `demo_payments=false` | Mobile               | ✅ logika w src/lib, podział biletu i obiektu na komponenty, ukrycie karty/doładowań; 10 testów mobile w pnpm test:unit                                                      |
| X6  | Dokumenty, speech, Q&A, DECISIONS, AI_LOG, liczby testów i próby                                                                                   | Codex (dokumentacja) | ✅ 7 plików sprawdzonych względem kodu i migracji; wspólna kolejność demo i Q&A; 29/29 unit, formatowanie Markdown                                                           |

Wynik DB dla D9–D15: 245/245 asercji pgTAP w 17 plikach według strumienia DB; podczas X6 potwierdzono liczbę w plikach bez uruchamiania bazy. Próba Cloud S1/S2/S3/S6/S7: 29/29 PASS według koordynatora; fizyczny telefon pozostaje osobną próbą.

## Pomysły (po MVP)

| ID  | Pomysł                                                                                                                                                                                                                                                                    | Jak zbudować                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Scenariusz                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| P1  | **Awaria obiektu (np. pęknięta rura) → zwrot + alternatywa w okolicy.** Obiekt nagle staje się niedostępny: gracz od razu dostaje zwrot pieniędzy **i** propozycję innego wolnego obiektu tego samego typu w pobliżu, na ten sam termin, z rezerwacją jednym kliknięciem. | Awaria = blokada awaryjna (`add_school_block` / `add_operator_block`) – już przestawia rezerwacje na `TO_RESCHEDULE` z powiadomieniem. Dodać: współrzędne obiektu (`facilities.lat/lng`), RPC `suggest_alternatives(p_entry_id)` → wolne obiekty tego samego typu w tym samym czasie, sortowane po odległości; `resolve_conflict` z opcjonalnym `p_new_facility_id` (przeniesienie na inny obiekt z dopłatą/zwrotem różnicy ceny, nowy kod). W mobile: w powiadomieniu „Zwrot” + lista „W okolicy wolne o tej godzinie”. | S3, „co gdy technologia zawodzi” |

## Kamienie milowe (11.12 freeze 8:30, repo 10:00)

- **14:00** – WA1, WA2, M1, M2; DB: D4
- **18:00** – S1 end-to-end na telefonie (M3, M4, WB1); jeśli mobile nie działa → przepływ w responsywnym Next
- **22:00** – S2 na zegarze demo (WB2), S3 (WA3, WA4, M5); DB: D5
- **02:00** – pulpit dyspozytora S6/S7 (WB3, WB4), zaproszenia (WA5)
- **08:30** – X1–X5, freeze

## Odświeżenie UI według makiety

| Zadanie                                                          | Kto            | Stan                                                                                                             |
| ---------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Wspólne modele izometryczne i mobile UI                          | Codex (mobile) | ✅ typecheck, lint, bundle iOS; Expo Web: logowanie, filtr, slot, rezerwacje i bilet; test telefonu do wykonania |
| Web: tokeny, nagłówek, ekrany demo i modele izometryczne         | Codex Web      | ✅                                                                                                               |
| Publiczny landing `/`, nawigacja sesji i weryfikacja 1440/390 px | Codex Web A    | ✅ typecheck, lint, build, HTTP 200 bez sesji, CTA MOSiR, zrzuty 1440/390 px                                     |
