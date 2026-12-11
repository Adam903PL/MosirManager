# Decyzje projektowe – MosirManager

Dokument odpowiada na pytania z briefu: jak dzielimy czas szkoły i operatora, jak powstają i giną kody,
co robimy, gdy technologia zawodzi, i z czego świadomie zrezygnowaliśmy.
Testy pgTAP sprawdzają kolizje, wygasanie, płatności, okna kodów, lockout, blokady szkoły,
uprawnienia, zaproszenia i obsługę urządzeń. Timer UI sprawdzamy osobno w aplikacji;
pgTAP nie sprawdza działania harmonogramu crona ani fizycznego wyjścia ewakuacyjnego.
Po poprawkach z nocy 10/11.12: **245 testów pgTAP w 17 plikach, wszystkie zielone** (wynik strumienia DB).
Sprawdzenie `pnpm test:unit`: **40/40 PASS**, w tym 18 testów logiki mobile. Próba S1, S2, S3, S6 i S7
na Supabase Cloud po wdrożeniu web: **29/29 kroków PASS** (wynik koordynatora). Integracja sprzętowa pozostaje projektem.

---

## 1. Podział czasu: szkoła ↔ MOSiR

**Jedna tabela kalendarza, dwie warstwy.** `calendar_entries` trzyma czas szkoły (`SCHOOL_BLOCK`), blokady MOSiR
(`OPERATOR_BLOCK`) i rezerwacje (`RESERVATION`). Kolizje wyklucza constraint Postgresa:

```sql
EXCLUDE USING gist (facility_id WITH =, period WITH &&)
  WHERE (status IN ('ACTIVE','PENDING','PAID'))
```

- **Rezerwacja w czasie szkoły jest niemożliwa bez wyjątków.** Nie pilnuje tego aplikacja, tylko baza. Nawet
  super admin z bezpośrednim `insert` dostaje błąd. Test: `booking.test.sql` („nie da się zarezerwować w czasie szkoły”).
- **Szkoła ma pierwszeństwo.** Dyrektor dodaje blokadę (np. dzień otwarty w sobotę 9–14). Najpierw widzi **podgląd
  kolizji** (`preview_school_block`: termin, status, liczba osób – bez danych organizatora, RODO). Potem zatwierdza
  (`add_school_block`). W jednej transakcji:
  - opłacone rezerwacje → `TO_RESCHEDULE`, kod unieważniony, powiadomienie in-app, zdarzenie `BLOCK_CONFLICT`;
  - nieopłacone → `CANCELLED`;
  - dopiero potem wpis blokady.
- **72 godziny wyprzedzenia** dla zwykłej blokady (gracz ma czas się przenieść), **awaryjna** działa od razu
  (awaria, ewakuacja). Blokada nigdy nie sięga w przeszłość – zakończonych rezerwacji nie przestawiamy.
- **Gra przerwana blokadą awaryjną** trafia do wyboru przeniesienia albo pełnego zwrotu.
  Nierozwiązana rezerwacja `TO_RESCHEDULE` w chwili swojego początku podlega automatycznemu pełnemu
  zwrotowi i powiadomieniu przez `expire_pending` (leniwe wywołania, cron i zegar demo).
  Zwrot proporcjonalny pozostaje planem.
- **Gracz rozwiązuje konflikt sam** (`resolve_conflict`): nowy wolny termin tej samej długości (nowy kod) albo zwrot.
- **MOSiR** (super admin) może dodać blokadę serwisową/turniejową, ale **nie w czasie szkoły**.
- Okno operatora (`operator_hours`) to godziny, w których MOSiR w ogóle sprzedaje obiekt (seed: pn–pt 16–22, weekend 8–22).
- **Czas szkoły wynika z reguły tygodniowej `school_timetable`.** Codzienny cron wywołuje
  `extend_school_timetable(28)`, wypełniając luki blokadami na 28 dni do przodu. Seed daje początkowe
  4 tygodnie; plan nie kończy się wraz z seedem. Sprzedaż i przeniesienia mają horyzont 21 dni,
  mobile pokazuje 3 tygodnie, a szkoła widzi reguły bez możliwości ich edycji.
- **Nowa blokada szkoły wypełnia tylko luki** w istniejącym czasie szkoły, zachowując wcześniejsze wpisy.
  Okres w całości szkolny daje błąd „W tym czasie obiekt już należy do szkoły.”. Scalanie było błędem AI
  poprawionym w migracji `20261210223000_school_block_pieces.sql` (zob. [AI_LOG.md](AI_LOG.md)).
- `remove_school_block` pozwala uprawnionemu administratorowi zdjąć wszystkie niezakończone części
  jednej blokady dodanej przez szkołę/MOSiR. Stałego planu lekcji nie zdejmie. Zdjęcie blokady
  nie przywraca wypartych rezerwacji ani ich kodów.

## 2. Rezerwacja i blokada 15 minut

- `create_reservation` bierze `pg_advisory_xact_lock` na obiekt → dwie osoby klikające ten sam slot są
  obsługiwane po kolei; przegrany dostaje „Termin właśnie zajęty – wybierz inny.” (kod `23P01`). Nawet gdyby lock
  zawiódł, constraint EXCLUDE nie przepuści drugiego wpisu.
- Rezerwacja startuje jako `PENDING` z `expires_at = teraz + 15 min`. Wygaszanie (`expire_pending`) jest **leniwe**
  (wołane przy każdej rezerwacji/odczycie dostępności) i dodatkowo co minutę przez `pg_cron`. Po wygaśnięciu slot
  wraca do puli, a rezerwacja ma status `EXPIRED` (scenariusz S2).
- **Max 2 nieopłacone i 5 nadchodzących rezerwacji na konto** (PENDING/PAID z końcem w przyszłości).
  `create_reservation` blokuje najpierw użytkownika, potem obiekt: równoległe żądania na różne obiekty
  nie omijają limitu. Aplikacje mają logowanie na konta demo, bez ekranu rejestracji; konto można
  utworzyć przez API Supabase, więc wiele kont pozostaje ograniczeniem MVP. Następne kroki:
  OAuth, limity żądań i zasady zwrotu tylko do 24 h przed startem.
- Timer w aplikacji liczy się z `expires_at` i `server_now` z serwera, nie z zegara telefonu.
- Płatność w aplikacji mobilnej: „Zapłać” → animacja płatności symulowanej →
  RPC `pay_reservation(p_payment_id, p_source)` → bilet (`CARD` albo `WALLET`). Web nie udostępnia bramki ani endpointu potwierdzania płatności.
- `pay_reservation` sprawdza właściciela, blokadę konta i termin płatności; opłaca tylko własną rezerwację.
  Próba po wygaśnięciu nie wydaje kodu. `confirm_payment` pozostaje kontraktem webhooka przyszłej prawdziwej bramki:
  jej potwierdzenie po czasie daje automatyczny zwrot (`REFUNDED`), bez kodu.
- **Saldo jest księgą**, a nie edytowalną kolumną profilu: suma `wallet_transactions` (`TOP_UP`, `PAYMENT`, `REFUND`). Zapis wyłącznie przez RPC; mieszkaniec czyta własne operacje, MOSiR wszystkie. `list_wallets()` jest dostępne tylko super adminowi.
- `top_up_wallet` przyjmuje **10–2000 zł**; saldo po doładowaniu nie może przekroczyć **5000 zł**. Seed daje Janowi 1000 zł. Doładowanie i karta są symulowane, bez bramki i bez danych kart.
- `pay_reservation` obciąża saldo i opłaca rezerwację w jednej transakcji; brak środków odrzuca płatność. Prefiks `provider_tx_id` rozróżnia `wallet-` i `card-`; panel MOSiR pokazuje „Saldo” / „Karta demo”.
- **Zwrot zapewnia trigger** przy przejściu płatności z salda w `REFUNDED`: anulowanie, rezygnacja po kolizji i automatyczny zwrot dopisują `REFUND` do księgi. Unikalność zwrotu dla płatności zapobiega podwójnemu uznaniu salda; karta demo nie zasila portfela. Limit 5000 zł dotyczy doładowań i nie blokuje należnego zwrotu.
- **Asystent MCP działa** jako zalogowany mieszkaniec, przez te same RPC i RLS, bez service role.
  Kupuje wyłącznie z salda po wycenie z tej sesji (do 5 min), potwierdzeniu dokładnej kwoty
  i sprawdzeniu limitu transakcji (domyślnie 300 zł). Błędy płatności, anulowania i odczytu biletu są jawne.

- **Płatności demonstracyjne mają przełącznik `settings.demo_payments`** (seed `true`, brak klucza = wyłączone).
  Przy `false` baza odrzuca `CARD` i doładowania, mobile ukrywa te opcje, a płatność `WALLET` nadal działa.
  Produkcyjna droga płatności kartą to webhook operatora → `confirm_payment` (service role); integracja bramki
  i rzeczywisty zwrot na kartę pozostają do wdrożenia. Karta demo nie pobiera ani nie zwraca prawdziwych pieniędzy.
- Cena: za obiekt za godzinę, nie za osobę. Organizator odpowiada za grupę.

## 3. Kody dostępu: generowanie i unieważnianie

- **Kod powstaje dopiero po opłaceniu** (`pay_reservation` → `confirm_payment` → `issue_credential` w bazie). Nieopłacona rezerwacja nie ma
  czego unieważniać.
- Jeden kod na rezerwację: **PIN 6 cyfr** (klawiatura zamka) + **token QR 192 bity** (czytnik). Organizator udostępnia go
  znajomym – uczestnicy nie są w systemie (RODO: zero danych uczestników).
- Ważny od **10 min przed startem do końca rezerwacji**; poza oknem zamek odpowiada tak samo jak na zły kod.
- Kod otwiera **tylko zamki ze ścieżki obiektu** (`access_paths`), np. brama → zaplecze. Nie otworzy reszty szkoły.
- Ten sam PIN nie może być ważny jednocześnie dwa razy na jednym obiekcie (constraint).
- **Unieważnienie** (`revoked_at`): anulowanie rezerwacji, blokada szkoły, przeniesienie (stary kod ginie, nowy powstaje).
- Użytkownik wywołuje wyłącznie `pay_reservation` dla swojej rezerwacji. `confirm_payment` i `issue_credential`
  pozostają niedostępne bezpośrednio dla klienta; `confirm_payment` to kontrakt przyszłego webhooka (service role).
  Kod wydaje baza dopiero po skutecznym opłaceniu rezerwacji. Testy uprawnień pozostają w `booking.test.sql`.

### Ochrona przed zgadywaniem (S6)

- Każdy nieważny kod → ten sam komunikat „Nieprawidłowy kod.” – zamek nie zdradza, czy PIN istnieje.
- **5 błędnych prób na obiekcie w 10 min → alert `ALERT_BRUTE_FORCE` u dyspozytora + lockout PIN-ów na całym obiekcie.**
  Licznik jest per obiekt (nie per drzwi) i serializowany blokadą doradczą (brak wyścigu przy równoległych próbach).
- Licznik uwzględnia wyłącznie zdarzenia w oknie `(app_now() - 10 min, app_now()]`.
  Przyszłe zdarzenia po cofnięciu zegara demo nie blokują obiektu.
- Podczas lockoutu działa **ważny token QR rezerwacji, serii lub kodu serwisowego**
  (`BOOKING` / `SERIES` / `SERVICE`), po pełnej walidacji opłacenia, czasu, ścieżki i unieważnienia.
  Obsługa tokenu serii nie oznacza wdrożenia `create_series` — S4 pozostaje planem.
- Token QR ma 192 bity; wszystkie sześciocyfrowe PIN-y, także serwisowe, czekają na koniec lockoutu.
  Odrzucone próby podczas lockoutu nadal liczą się do limitu i mogą go podtrzymać.

## 4. Co gdy technologia zawodzi

| Sytuacja                     | Co się dzieje                                                                                                                                                                                                                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Zamek offline                | Zdarzenie + alert `ALERT_OFFLINE` w pulpicie MOSiR; zdalne otwarcie jest zablokowane. Symulator nadal weryfikuje kody: modeluje zamek sprawdzający lokalnie kody wgrane z wyprzedzeniem. Nie jest to fizyczna integracja offline; docelowo potrzebna jest synchronizacja kodów i kolejka unieważnień. Awaryjnie pozostaje klucz i obsługa. |
| Bateria < 20% (S7)           | Alert `ALERT_BATTERY` + zadanie dla serwisu. Dyspozytor może otworzyć zdalnie albo wydać **kod serwisowy** (domyślnie 30 min).                                                                                                                                                                                                             |
| Gracz nie może wejść         | Telefon do dyspozytora → zdalne otwarcie online (`remote_open`, zdarzenie `REMOTE_OPEN` + wpis w `audit_log`). Domofon w MVP jest reprezentowany tylko jako zdarzenie `INTERCOM_CALL`; nie ma połączenia głosowego z obsługą.                                                                                                              |
| Płatność nie dochodzi        | Rezerwacja wygasa po 15 min, slot wraca do puli. Płatność spóźniona → zwrot. Webhook jest idempotentny (`provider_tx_id unique`).                                                                                                                                                                                                          |
| Szkoła nagle potrzebuje sali | Blokada awaryjna → gracze dostają powiadomienie i wybierają nowy termin albo zwrot.                                                                                                                                                                                                                                                        |
| Wyjście ewakuacyjne          | Wymaganie dla wdrożenia sprzętowego: blokujemy tylko wejście; wyjście musi być zawsze wolne.                                                                                                                                                                                                                                               |

**Bezpieczna transmisja do zamków (projekt, nie MVP):** klucz per urządzenie, komendy szyfrowane AES-128, podpis
SHA-256 (HMAC), nonce + znacznik czasu przeciw powtórzeniu. W MVP symulator uwierzytelnia się sekretem urządzenia
trzymanym w osobnej tabeli `device_secrets` bez dostępu dla klientów API.

### Ochrona czasu szkoły przy interwencji

`remote_open` w czasie szkoły i `issue_service_code`, którego ważność nachodzi na szkołę, odrzucają zwykłe
wywołanie z `hint = LESSON_IN_PROGRESS`. MOSiR może działać awaryjnie po podaniu niepustego powodu.
Zdarzenie i audit log zapisują `emergency`, `during_lesson`, `reason`; szkoła widzi interwencję na czerwono
w `/school`, bez nazw organizatorów. Wyjątek dotyczy interwencji, nie sprzedaży: rezerwacje w czasie szkoły są zabronione.

## 5. Role i bezpieczeństwo

- Trzy role: mieszkaniec (`user`), dyrektor (`school_admin`, tylko swoje szkoły), MOSiR (`super_admin`).
- **Zmiany biznesowe idą przez funkcje RPC** (`security definer`, `search_path = ''`, jawny
  `grant execute`), odczyty przez RLS. Wyjątki bezpośredniego zapisu to własna nazwa profilu i oznaczenie
  powiadomienia jako przeczytanego. Jedno źródło logiki dla web, mobile i MCP.
- Super admina nie da się zarejestrować – tylko seed/SQL. Rola zmieniana wyłącznie przez RPC super admina.
- Dyrektor dostaje rolę tylko przez **link zaproszenia** (konto z `invited_at`); samodzielna rejestracja na zaproszony
  e-mail nie daje roli. Istniejące konto mieszkańca nie zostanie dyrektorem przez zaproszenie (mogła je założyć
  obca osoba na cudzy adres) – kolejną szkołę dostaje tylko konto, które już jest dyrektorem.
- Każda akcja super admina → `audit_log`. Zdarzenia zamków → `events`.
- Klucz service role tylko w zmiennych serwera Next (Railway), nigdy w mobile ani w repo.

### Retencja logów — wdrożona polityka MVP

Codzienny cron uruchamia `purge_old_data()`: po 12 miesiącach czyści `actor_id`, `entry_id` i cały
`payload` zdarzeń, zachowując obiekt, urządzenie, typ i czas. Przeczytane powiadomienia usuwa po 90 dniach.
`audit_log` po 24 miesiącach usuwa tylko wywołanie systemowe bez użytkownika (cron), nigdy konto MOSiR.
Każde uruchomienie zapisuje liczniki zmian w `audit_log`; płatności i księga salda pozostają.
Granice wyznacza prawdziwy `now()` i niezmienny dla klienta `recorded_at`, a nie czas zdarzenia z zegara demo.
To świadomy wyjątek od `app_now()`: ani przesunięcie zegara do przodu, ani zapis przy cofniętym zegarze
nie mogą przyspieszyć niszczenia śladów. Okresy przechowywania wymagają potwierdzenia z operatorem przed produkcją.

## 6. Skala: 5 vs 40 obiektów

- Constraint GiST, indeksy i blokady per obiekt ograniczają oczekiwanie między różnymi obiektami;
  wygaszanie jest leniwe i wspierane cronem. Nie mamy jeszcze pomiarów obciążenia dla 40 obiektów.
- Obsługa alertów i organizacja dyżurów mogą być wąskim gardłem. Potrzebne są pomiary oraz priorytety;
  automatyka światła już działa (S8).
- Drugi limit: API chmury producenta zamków – stąd kody offline w zamkach.

## 7. Raport i automatyka

`pilot_report` zwraca dane per obiekt za maksymalnie 92 dni: godziny udostępnione (okno operatora minus
czas szkoły i blokady), godziny opłaconych rezerwacji, wykorzystanie, przychód, liczby opłaconych/anulowanych/
wygasłych rezerwacji, otwarcia kodem i incydenty liczone jako alerty. Otwarcia nie są liczbą osób.
MOSiR ma wszystkie obiekty, dyrektor tylko swoje. Raport `/admin/raport` ma CSV i druk, a pulpit KPI dziś / 7 dni.
Wykorzystanie łączne liczymy jako sumę godzin zarezerwowanych / sumę udostępnionych.
Cel +50% to `pilot_baseline_pct` × 1,5: seed 30% → 45%. Baza 30% jest założeniem do potwierdzenia z gminą.

Światło S8 włącza się na start opłaconej rezerwacji, gaśnie po 5 min od końca ostatniej. Rezerwacje
jedna po drugiej nie powodują zgaszenia. `expire_pending` uruchamia automatykę co minutę przez cron
oraz przy operacjach i zmianie zegara demo. To symulacja przez zdarzenia LIGHT_ON/LIGHT_OFF; stan pokazują web i symulator.

## 8. Z czego świadomie zrezygnowaliśmy

| Rezygnacja                                        | Dlaczego / następny krok                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prawdziwe płatności                               | Płatność symulowana z animacją w aplikacji mobilnej (`pay_reservation`). Następny krok: operator płatności (BLIK/karta) i webhook `confirm_payment` – nie przechowujemy danych kart.                                                                                                                                                                        |
| OAuth Google/Apple                                | Logowanie e-mail + hasło na demo. Następny krok zgodny z RODO z briefu.                                                                                                                                                                                                                                                                                     |
| QR per uczestnik, śluzy                           | Jeden kod na rezerwację – Orliki nie mają czytników per osoba.                                                                                                                                                                                                                                                                                              |
| Push, e-maile                                     | Powiadomienia in-app (tabela `notifications`), zaproszenia jako link do skopiowania – limity SMTP.                                                                                                                                                                                                                                                          |
| Realtime                                          | Polling co kilka sekund – mniej ryzyka na demo.                                                                                                                                                                                                                                                                                                             |
| Rezerwacje cykliczne i kod trenera (S4)           | Brief uwzględnia je w rdzeniu 01, ale nasze MVP ich nie realizuje. Priorytetem był pełny przepływ jednorazowej rezerwacji S1 i wygasania S2. Tabela `reservation_series` i weryfikacja kodu SERIES w zamku są gotowe. Brakuje generatora wystąpień w Europe/Warsaw z podglądem kolizji i przepływu zakupu serii; `create_series` nie jest zaimplementowane. |
| CRUD szkół i obiektów, edytor harmonogramu szkoły | Dane z seeda; reguła tygodniowa planu i jej podgląd działają, edytora nadal nie ma. Blokady dodaje się pojedynczo.                                                                                                                                                                                                                                          |
| Check-in ze zdjęciem usterki (S5)                 | Poza zakresem MVP – opis. Raport S9 jest wdrożony.                                                                                                                                                                                                                                                                                                          |
| Basen i sale bez odcięcia reszty budynku          | Tryb `STAFFED`: rezerwacja tak, wejście z obsługą (ratownicy).                                                                                                                                                                                                                                                                                              |
| Osobna rezerwacja torów basenu                    | Obecnie rezerwujemy cały obiekt, także basen; pojemność z seeda nie tworzy osobnych torów. Tory jako niezależne zasoby z własnymi kolizjami i cennikiem to następny krok.                                                                                                                                                                                   |
| Zwrot proporcjonalny za przerwaną grę             | Pełny zwrot albo przeniesienie.                                                                                                                                                                                                                                                                                                                             |
| Pełne szyfrowanie komend do zamków                | AES-128, HMAC-SHA256, nonce i znacznik czasu są projektem integracji; MVP używa sekretu urządzenia.                                                                                                                                                                                                                                                         |
| Ukrycie stanu zamków przed mieszkańcami           | Mobile nadal pobiera online/baterię ścieżki wejścia. Osobny publiczny widok dostępności urządzeń to następny krok.                                                                                                                                                                                                                                          |
| Sprzątanie starych migracji                       | Wypchniętych migracji nie edytujemy; poprawki dodajemy kolejnymi plikami, aby zachować zgodność Cloud i lokalnej bazy.                                                                                                                                                                                                                                      |
| Faktury                                           | Pole NIP do dodania.                                                                                                                                                                                                                                                                                                                                        |

## 9. Zegar demo

Logika rezerwacji, kodów, światła i planu używa `app_now()` = `now()` + przesunięcie z `settings`.
Na demo przesuwamy czas („+15 min”, „skocz do wt 18:55”) bez czekania. Wyjątkiem jest retencja
i jej `recorded_at`: używają prawdziwego `now()`, aby chronić ślady audytowe.

## 10. Wygląd mobile

Wybrana makieta jest wspólnym wzorem dla web i mobile: jasny, ciepły motyw, ciemnozielone nagłówki,
izometryczne modele opisane danymi SVG bez React w `packages/shared`. Mobile zachowuje jasny motyw
także przy ciemnym ustawieniu telefonu. Mobile udostępnia 3 tygodnie terminów (horyzont bazy: 21 dni).
Wybór terminu pokazuje statusy wolne i wybrane: obecny kontrakt
`get_availability` nie rozróżnia przyczyn niedostępności, więc UI nie zgaduje, czy termin zajmuje szkoła czy rezerwacja.
Konfiguracja Expo ma `userInterfaceStyle: light`, zgodnie z jasną paletą interfejsu;
ustawienie potwierdzono po pobraniu zmian porządkowych.

## Przeniesienie do innego obiektu (11.12, rano)

Po odwołaniu terminu przez szkołę mieszkaniec dostaje propozycje w tym samym obiekcie (ta sama cena, przeniesienie
bez dopłaty przez `resolve_conflict`) oraz, gdy te nie pasują, terminy w innych obiektach. Inny obiekt ma inną cenę
i pojemność, więc nie przenosimy płatności: najpierw powstaje nowa rezerwacja PENDING (termin trzymany 15 min),
potem zwrot za odwołaną i zwykła płatność. Kolejność chroni mieszkańca: jeśli nowy termin jest już zajęty, odwołana
rezerwacja zostaje nietknięta. Bez nowej funkcji w bazie – te same RPC co aplikacja; jedną transakcję z dopłatą
różnicy zostawiamy jako następny krok.
