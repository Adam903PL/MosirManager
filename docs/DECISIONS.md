# Decyzje projektowe – MosirManager

Dokument odpowiada na pytania z briefu: jak dzielimy czas szkoły i operatora, jak powstają i giną kody,
co robimy, gdy technologia zawodzi, i z czego świadomie zrezygnowaliśmy.
Każda reguła poniżej jest pilnowana **w bazie danych** (constraint lub funkcja RPC) i ma test pgTAP w `supabase/tests/database/`.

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
- **Gra przerwana blokadą awaryjną** (rezerwacja w trakcie) też trafia do „przenieś albo zwrot” z pełnym zwrotem.
  Decyzja świadoma: przerwanie inicjuje szkoła, nie gracz, więc gracz nie może tego nadużyć; zwrot proporcjonalny to
  następny krok.
- **Gracz rozwiązuje konflikt sam** (`resolve_conflict`): nowy wolny termin tej samej długości (nowy kod) albo zwrot.
- **MOSiR** (super admin) może dodać blokadę serwisową/turniejową, ale **nie w czasie szkoły**.
- Okno operatora (`operator_hours`) to godziny, w których MOSiR w ogóle sprzedaje obiekt (seed: pn–pt 16–22, weekend 8–22).

## 2. Rezerwacja i blokada 15 minut

- `create_reservation` bierze `pg_advisory_xact_lock` na obiekt → dwie osoby klikające ten sam slot są
  obsługiwane po kolei; przegrany dostaje „Termin właśnie zajęty – wybierz inny.” (kod `23P01`). Nawet gdyby lock
  zawiódł, constraint EXCLUDE nie przepuści drugiego wpisu.
- Rezerwacja startuje jako `PENDING` z `expires_at = teraz + 15 min`. Wygaszanie (`expire_pending`) jest **leniwe**
  (wołane przy każdej rezerwacji/odczycie dostępności) i dodatkowo co minutę przez `pg_cron`. Po wygaśnięciu slot
  wraca do puli, a rezerwacja ma status `EXPIRED` (scenariusz S2).
- **Max 2 nieopłacone rezerwacje na konto** – nie da się „zablokować” całego tygodnia bez płacenia.
- Timer w aplikacji liczy się z `expires_at` i `server_now` z serwera, nie z zegara telefonu.
- Płatność po czasie (bramka potwierdza po wygaśnięciu) → automatyczny zwrot (`REFUNDED`), bez kodu.
- Cena: za obiekt za godzinę, nie za osobę. Organizator odpowiada za grupę.

## 3. Kody dostępu: generowanie i unieważnianie

- **Kod powstaje dopiero po opłaceniu** (`confirm_payment` → `issue_credential`). Nieopłacona rezerwacja nie ma
  czego unieważniać.
- Jeden kod na rezerwację: **PIN 6 cyfr** (klawiatura zamka) + **token QR 192 bity** (czytnik). Organizator udostępnia go
  znajomym – uczestnicy nie są w systemie (RODO: zero danych uczestników).
- Ważny od **10 min przed startem do końca rezerwacji**; poza oknem zamek odpowiada tak samo jak na zły kod.
- Kod otwiera **tylko zamki ze ścieżki obiektu** (`access_paths`), np. brama → zaplecze. Nie otworzy reszty szkoły.
- Ten sam PIN nie może być ważny jednocześnie dwa razy na jednym obiekcie (constraint).
- **Unieważnienie** (`revoked_at`): anulowanie rezerwacji, blokada szkoły, przeniesienie (stary kod ginie, nowy powstaje).
- `confirm_payment` i `issue_credential` może wywołać **tylko serwer** (service role w route handlerze `/pay`).
  Zwykły użytkownik nie wygeneruje sobie kodu – test w `booking.test.sql`.

### Ochrona przed zgadywaniem (S6)
- Każdy nieważny kod → ten sam komunikat „Nieprawidłowy kod.” – zamek nie zdradza, czy PIN istnieje.
- **5 błędnych prób na obiekcie w 10 min → alert `ALERT_BRUTE_FORCE` u dyspozytora + lockout całego obiektu.**
  Licznik jest per obiekt (nie per drzwi) i serializowany blokadą doradczą (brak wyścigu przy równoległych próbach).
- W lockoucie działa tylko **token QR kodu serwisowego** (PIN serwisowy też jest blokowany – inaczej dałoby się go
  zgadywać bez limitu).

## 4. Co gdy technologia zawodzi

| Sytuacja | Co się dzieje |
|---|---|
| Zamek offline | Zdarzenie + alert `ALERT_OFFLINE` w pulpicie MOSiR. Zdalne otwarcie zablokowane z komunikatem: użyj kodu serwisowego albo klucza awaryjnego. Docelowo zamki trzymają kody czasowe offline (wgrywane z wyprzedzeniem) – dlatego kody są krótkie i wydawane blisko terminu. |
| Bateria < 20% (S7) | Alert `ALERT_BATTERY` + zadanie dla serwisu. Dyspozytor może otworzyć zdalnie albo wydać **kod serwisowy** (domyślnie 30 min). |
| Gracz nie może wejść | Telefon/domofon do dyspozytora → zdalne otwarcie (`remote_open`, zdarzenie `REMOTE_OPEN` + wpis w `audit_log`). Domofon jako urządzenie (`INTERCOM_CALL`) jest w modelu danych, w MVP bez logiki. |
| Płatność nie dochodzi | Rezerwacja wygasa po 15 min, slot wraca do puli. Płatność spóźniona → zwrot. Webhook jest idempotentny (`provider_tx_id unique`). |
| Szkoła nagle potrzebuje sali | Blokada awaryjna → gracze dostają powiadomienie i wybierają nowy termin albo zwrot. |
| Wyjście ewakuacyjne | Blokujemy tylko wejście; wyjście zawsze wolne. |

**Bezpieczna transmisja do zamków (projekt, nie MVP):** klucz per urządzenie, komendy szyfrowane AES-128, podpis
SHA-256 (HMAC), nonce + znacznik czasu przeciw powtórzeniu. W MVP symulator uwierzytelnia się sekretem urządzenia
trzymanym w osobnej tabeli `device_secrets` bez dostępu dla klientów API.

## 5. Role i bezpieczeństwo

- Trzy role: mieszkaniec (`user`), dyrektor (`school_admin`, tylko swoje szkoły), MOSiR (`super_admin`).
- **Klient tylko czyta (RLS), każdy zapis idzie przez funkcję RPC** (`security definer`, `search_path = ''`, jawny
  `grant execute`). Jedno źródło logiki dla web i mobile.
- Super admina nie da się zarejestrować – tylko seed/SQL. Rola zmieniana wyłącznie przez RPC super admina.
- Dyrektor dostaje rolę tylko przez **link zaproszenia** (konto z `invited_at`); samodzielna rejestracja na zaproszony
  e-mail nie daje roli. Istniejące konto mieszkańca nie zostanie dyrektorem przez zaproszenie (mogła je założyć
  obca osoba na cudzy adres) – kolejną szkołę dostaje tylko konto, które już jest dyrektorem.
- Każda akcja super admina → `audit_log`. Zdarzenia zamków → `events`.
- Klucz service role tylko w zmiennych serwera Next (Railway), nigdy w mobile ani w repo.

## 6. Skala: 5 vs 40 obiektów

- **Baza się nie zatka:** constraint GiST i indeksy per obiekt, blokady per obiekt (rezerwacje różnych obiektów nie
  czekają na siebie), wygaszanie leniwe + cron.
- **Wąskie gardło to ludzie:** 1 dyspozytor ≈ kilka obiektów. Dlatego automatyka (kody, światło, wygaszanie) i
  priorytety alertów zamiast ręcznej obsługi.
- Drugi limit: API chmury producenta zamków – stąd kody offline w zamkach.

## 7. Z czego świadomie zrezygnowaliśmy

| Rezygnacja | Dlaczego / następny krok |
|---|---|
| Prawdziwe płatności | Mock bramki `/pay/[id]`. Następny krok: operator płatności (BLIK/karta) – nie przechowujemy danych kart. |
| OAuth Google/Apple | Logowanie e-mail + hasło na demo. Następny krok zgodny z RODO z briefu. |
| QR per uczestnik, śluzy | Jeden kod na rezerwację – Orliki nie mają czytników per osoba. |
| Push, e-maile | Powiadomienia in-app (tabela `notifications`), zaproszenia jako link do skopiowania – limity SMTP. |
| Realtime | Polling co kilka sekund – mniej ryzyka na demo. |
| CRUD szkół i obiektów, edytor harmonogramu szkoły | Dane z seeda; blokady dodaje się pojedynczo. |
| Check-in ze zdjęciem usterki (S5), raport dla gminy (S9) | Poza zakresem MVP – opis. |
| Basen i sale bez odcięcia reszty budynku | Tryb `STAFFED`: rezerwacja tak, wejście z obsługą (ratownicy). |
| Zwrot proporcjonalny za przerwaną grę | Pełny zwrot albo przeniesienie. |
| Faktury | Pole NIP do dodania. |

## 8. Zegar demo

Cała logika używa `app_now()` = `now()` + przesunięcie z `settings`. Na demo przesuwamy czas („+15 min”, „skocz do
wt 18:55”) bez czekania. Nigdzie nie ma gołego `now()`.

## 9. Wygląd mobile

Wybrana makieta jest wspólnym wzorem dla web i mobile: jasny, ciepły motyw, ciemnozielone nagłówki,
izometryczne modele opisane danymi SVG bez React w `packages/shared`. Mobile zachowuje jasny motyw
także przy ciemnym ustawieniu telefonu. Wybór terminu pokazuje statusy wolne i wybrane: obecny kontrakt
`get_availability` nie rozróżnia przyczyn niedostępności, więc UI nie zgaduje, czy termin zajmuje szkoła czy rezerwacja.
