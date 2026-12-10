# MosirManager

System, przez który MOSiR Lublin po lekcjach udostępnia mieszkańcom szkolne obiekty sportowe (Orliki, sale, basen).
Mieszkaniec rezerwuje cały obiekt na godzinę, płaci (mock), dostaje kod PIN/QR i wchodzi bez recepcji przez symulowane zamki.
Szkoła zarządza swoim czasem, MOSiR jest operatorem i dyspozytorem.

Projekt na hackathon „Sport po dzwonku” (MOSiR Lublin × Techni Schools, 10–11.12.2026).

## Panele i adresy

| Panel | Dla kogo i do czego | Uruchomienie / adres |
|---|---|---|
| Użytkownik | Mieszkaniec rezerwuje cały obiekt, płaci i otrzymuje bilet z PIN/QR. | `pnpm dev:mobile`, potem zeskanuj QR terminala w Expo Go. |
| Szkoła | Dyrektor widzi kalendarz swoich obiektów i dodaje blokady z podglądem kolizji. | [Panel szkoły](https://web-production-bde6afe4.up.railway.app/school) |
| MOSiR | Dyspozytor obserwuje urządzenia, alerty i zdarzenia; otwiera zamki i wydaje kody serwisowe. | [Panel MOSiR](https://web-production-bde6afe4.up.railway.app/admin) |

Web: [logowanie](https://web-production-bde6afe4.up.railway.app/login) oraz
[symulator urządzeń](https://web-production-bde6afe4.up.railway.app/simulator).
Po zalogowaniu dyrektor trafia do `/school`, MOSiR do `/admin`, a mieszkaniec do informacji o aplikacji mobilnej.
Bramkę `/pay/[id]` otwiera przycisk płatności w mobile; nie wymaga ona sesji web.

## Architektura

```mermaid
flowchart LR
  M[apps/mobile<br/>Expo · mieszkaniec] -->|supabase-js + RLS| DB[(Supabase<br/>Postgres + Auth)]
  W[apps/web<br/>Next.js · /admin /school /simulator /pay] -->|@supabase/ssr + RLS| DB
  W -->|service role: płatności, zaproszenia| DB
  S[packages/shared<br/>typy DB, stałe] -.-> M
  S -.-> W
```

- **Logika biznesowa w Postgresie** (funkcje RPC) – jedno źródło prawdy dla web i mobile.
- **Kolizje pilnuje baza:** constraint `EXCLUDE USING gist` na `tstzrange` – dwa aktywne wpisy na jednym obiekcie
  nie mogą się nakładać, a czas szkoły to aktywny `SCHOOL_BLOCK`, więc rezerwacja w czasie lekcji jest niemożliwa.
- **RLS na każdej tabeli.** Klient tylko czyta, każdy zapis idzie przez RPC sprawdzające rolę.
- Monorepo pnpm: `apps/web`, `apps/mobile`, `packages/shared`, `supabase/`.

## Uruchomienie

Wymagania: Node 22+, pnpm 12, Docker (lokalna baza), Supabase CLI, Expo Go na telefonie.

```bash
pnpm install
cp .env.example apps/web/.env.local      # uzupełnij sekcję web
cp .env.example apps/mobile/.env.local   # uzupełnij sekcję mobile
pnpm dev:web                             # http://localhost:3000
pnpm dev:mobile                          # zeskanuj QR w Expo Go
```

Aplikacje łączą się z projektem **Supabase Cloud** (telefon musi dosięgnąć backendu).
Lokalny Supabase służy do pisania migracji i testów:

```bash
pnpm db:start      # lokalny Supabase (porty 553xx, Studio: http://127.0.0.1:55323)
pnpm db:reset      # migracje + seed od zera
pnpm test          # testy pgTAP (supabase/tests)
pnpm db:types      # typy TS z lokalnej bazy → packages/shared
supabase db push --linked -p "$MOSIR_CLOUD_DB_PASSWORD"   # migracje do Cloud
```

Kontrola jakości: `pnpm lint`, `pnpm typecheck`.

### Deploy (Railway)

Web działa na **https://web-production-bde6afe4.up.railway.app** (projekt Railway `mosir-manager`, serwis `web`).
Railpack instaluje cały workspace i uruchamia główne skrypty `pnpm build` / `pnpm start` (→ `@mosir/web`).
Zmienne serwisu: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAILPACK_NODE_VERSION=22`.
Nowa wersja: `railway up --service web --ci` z katalogu głównego repo.

## Konta demo

Hasło dla wszystkich kont: `demo1234`.

| E-mail | Rola |
|---|---|
| `mosir@demo.pl` | super admin (MOSiR) |
| `dyrektor.a@demo.pl` | admin szkoły A (Orlik ul. Husarska, Sala SP A) |
| `dyrektor.b@demo.pl` | admin szkoły B (Orlik nr 2, Sala SP B) |
| `jan@demo.pl`, `ola@demo.pl` | mieszkańcy |
| `klub.siatka@demo.pl` | klub sportowy |

Seed (daty względem dnia uruchomienia): 5 obiektów z urządzeniami i ścieżkami wejścia, czas szkoły pn–pt 7:30–16:00
na 4 tygodnie, rezerwacje PAID / PENDING / EXPIRED z kodami oraz otwarty alert baterii (Orlik nr 2, 18%).

## Scenariusze demo krok po kroku

Instrukcja dla osoby prowadzącej demo. Wszystkie istniejące konta demo mają hasło **`demo1234`**.
Na telefonie uruchom Expo Go przez `pnpm dev:mobile`; web otwieraj pod adresem podanym powyżej
(lokalnie te same ścieżki są pod `http://localhost:3000`).

Przygotowanie: w web zaloguj się jako `mosir@demo.pl` przyciskiem **„Zaloguj”** na `/login`.
Otwórz `/simulator` lub `/admin`: sekcja **„Zegar demo”** pozwala użyć **„+15 min”**,
pola **„Skocz do daty i godziny”** z przyciskiem **„Skocz”** oraz **„Reset”**.
Czas jest wspólny dla wszystkich urządzeń i liczony w **Europe/Warsaw**.
Zacznij od **„Reset”**; reset cofa tylko przesunięcie zegara, nie odtwarza wygaszonych rezerwacji,
unieważnionych kodów ani blokad. Daty w seedzie zależą od dnia jego uruchomienia.

### S1 – godzina na Orliku, płatność i wejście

1. **Jan (`jan@demo.pl`, `demo1234`), mobile → logowanie:** kliknij **„Zaloguj się”**
   albo szybkie konto **„Jan (mieszkaniec)”**. W zakładce **„Obiekty”** wybierz **„Orlik ul. Husarska”**.
   Zobaczysz cenę 80 zł/h, pojemność i ścieżkę wejścia.
2. **Jan, ekran obiektu:** w **„Wolne terminy (najbliższe 7 dni)”** wybierz wtorek **19:00**,
   **„1h”** i liczbę osób przyciskami **„−” / „+”**, następnie **„Rezerwuj (80,00 zł)”**
   (format kwoty zależy od urządzenia). Zobaczysz podsumowanie i odliczanie 15 minut.
   Jeśli termin jest już zajęty, wybierz inny wolny slot i dostosuj datę zegara w kroku 4.
3. **Jan, podsumowanie → bramka `/pay/[id]`:** kliknij **„Zapłać 80,00 zł”** w mobile,
   a w otwartej przeglądarce **„Zapłać”**. Zobaczysz **„Opłacone – wróć do aplikacji po kod”**.
   Zamknij przeglądarkę; aplikacja pobierze status i otworzy bilet. W razie potrzeby użyj
   **„Odśwież status płatności”**. Bilet zawiera PIN, QR i **„Udostępnij kod”**.
4. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** w zegarze wpisz datę tej rezerwacji,
   godzinę **18:55**, kliknij **„Skocz”**. Wybierz **„Orlik ul. Husarska” → „Kłódka bramy”**
   i wpisz sześciocyfrowy PIN na **„Klawiatura PIN”**; szósta cyfra automatycznie wysyła próbę.
   Zobaczysz zielone **„OTWARTE”**. Ten sam PIN zadziała na **„Kłódka zaplecza”**.
   Bilet pokazuje również QR; do tego przejścia demonstracyjnego wystarczy PIN.
5. **MOSiR, web `/admin`:** w logu zdarzeń zobaczysz `OPEN_OK` po odświeżeniu pulpitu
   (polling co 3 sekundy). Kod działa od 10 minut przed startem do końca rezerwacji,
   wyłącznie na ścieżce tego obiektu.

### S2 – porzucona płatność i zwolnienie terminu

1. **Ola (`ola@demo.pl`, `demo1234`), mobile:** w **„Konto”** wyloguj Jana przyciskiem
   **„Wyloguj się”**, zaloguj Olę przez **„Zaloguj się”** lub **„Ola (mieszkanka)”**.
   W **„Obiekty”** wybierz **„Orlik nr 2”**, wolny przyszły slot, **„1h”** i **„Rezerwuj (…)”**.
   Zobaczysz **„Oczekuje na płatność”** i timer; zapamiętaj termin.
2. **Ola, podsumowanie → `/pay/[id]`:** kliknij **„Zapłać …”**, a w bramce **„Anuluj”**.
   Zobaczysz **„Płatność przerwana – rezerwacja wygaśnie po 15 min”**. Zamknij przeglądarkę.
   Nie używaj mobilnego **„Anuluj rezerwację”**: ten przycisk od razu anuluje wpis, zamiast pokazać wygaśnięcie.
3. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator` lub `/admin`:** kliknij
   **„+15 min”**. **Ola, mobile:** kliknij **„Odśwież status płatności”** albo odśwież
   **„Moje rezerwacje”** gestem przeciągnięcia w dół. Zobaczysz **„Wygasła”** i informację,
   że nie wydano kodu dostępu.
4. **Ola, mobile → „Obiekty” → „Orlik nr 2”:** odśwież dostępność gestem w dół.
   Ten sam termin znów będzie wolny. Użyj świeżej rezerwacji, jeśli seedowa oczekująca płatność już wygasła.

### S3 – szkoła dodaje blokadę, mieszkaniec przenosi rezerwację lub bierze zwrot

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/admin` lub `/simulator`:** kliknij **„Reset”**.
   **Jan (`jan@demo.pl`, `demo1234`), mobile → „Moje rezerwacje”:** znajdź seedową,
   opłaconą rezerwację Husarskiej **w sobotę za tydzień, 10:00–12:00**; zapamiętaj datę.
   Potrzebna jest przyszła opłacona rezerwacja, której nie zmieniono podczas wcześniejszej próby.
2. **Dyrektor A (`dyrektor.a@demo.pl`, `demo1234`), osobna sesja web `/login` → `/school`:**
   wybierz **„Orlik ul. Husarska”** w polu **„Obiekt”** i kliknij **„Pokaż”**.
   Używaj **„Następny tydzień →”**, aż zobaczysz sobotnią rezerwację.
3. **Dyrektor A, `/school`:** rozwiń **„Dodaj blokadę szkoły”**. Ustaw **„Początek”**
   na tę sobotę **09:00**, **„Koniec”** na **14:00**, **„Powód”** na „Dzień otwarty”.
   Zostaw **„Blokada awaryjna”** niezaznaczoną, jeśli do początku pozostały co najmniej 72 godziny.
   Kliknij **„Pokaż kolizje”**: lista ma zawierać opłaconą rezerwację 10:00–12:00;
   sam podgląd niczego jeszcze nie zmienia.
4. **Dyrektor A, `/school`:** kliknij **„Zatwierdź blokadę”**. Zobaczysz liczbę kolizji
   i szary **„Czas szkoły”** w kalendarzu. Gdy do blokady pozostało mniej niż 72 godziny,
   zwykła blokada zostanie odrzucona; do demonstracji awarii zaznacz **„Blokada awaryjna”**
   i ponownie wykonaj podgląd oraz zatwierdzenie.
5. **Jan, mobile → „Moje rezerwacje”:** odśwież gestem w dół. Zobaczysz powiadomienie
   **„Wybierz nowy termin lub zwrot →”** i status **„Wymaga przeniesienia”**.
   Otwórz powiadomienie lub rezerwację: poprzedni kod jest unieważniony.
6. **Jan, ekran biletu:** wybierz jedną z **„Proponowane terminy”**, kliknij
   **„Przenieś na wybrany termin”**. Zobaczysz nowy termin, status **„Opłacona”** i nowy kod.
   Alternatywnie kliknij **„Chcę zwrot pieniędzy”**, potem **„Tak, chcę zwrot”**:
   status zmieni się na **„Zwrócona”**.
   To dwie alternatywy dla jednej kolizji; do pokazania obu potrzebne są dwie rezerwacje.

### S6 – pięć błędnych kodów i alert dyspozytora

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** wybierz **„Orlik ul. Husarska” →
   „Kłódka bramy”**. Na **„Klawiatura PIN”** wpisz celowo nieprawidłowy sześciocyfrowy kod,
   odmienny od PIN-u na bilecie, pięć razy. Każda próba wysyła się po szóstej cyfrze,
   a klawiatura czyści się po odpowiedzi. Zobaczysz czerwone **„ODMOWA”**.
2. **MOSiR, web `/admin`:** po maksymalnie kilku sekundach zobaczysz **„Alert: seria błędnych kodów”**
   (`ALERT_BRUTE_FORCE`) oraz zdarzenia w logu. Kliknij **„Przyjmij (ACK)”**: alert stanie się przyjęty.
   Kliknięcie **„Rozwiąż”** zamyka alert, ale nie skraca blokady prób na obiekcie.
3. **MOSiR, `/simulator` lub `/admin`:** po pokazaniu alertu kliknij **„+15 min”**,
   aby minęło dziesięciominutowe okno lockoutu przed kolejnymi próbami wejścia.

### S7 – bateria 18%, zadanie serwisu i wejście awaryjne

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** wybierz **„Orlik nr 2” →
   „Kłódka bramy”**. W **„Stan urządzenia”** ustaw suwak **„Bateria”** na **18%**,
   pozostaw zaznaczone **„Online”** i kliknij **„Wyślij status”**. Zobaczysz potwierdzenie wysłania;
   seed ma już otwarty alert niskiej baterii, więc ponowny raport nie musi tworzyć drugiego alertu.
2. **MOSiR, web `/admin`:** na kafelku Orlika nr 2 zobaczysz **18%**, w sekcji **„Alerty”**
   alert baterii, a w **„Zadania serwisu”** zadanie wymiany baterii. Kliknij **„Przyjmij (ACK)”**.
3. **MOSiR, `/admin`:** przy kłódce kliknij **„Otwórz zdalnie”**. Dla urządzenia online
   zobaczysz potwierdzenie i zdarzenie `REMOTE_OPEN`. Alternatywnie kliknij
   **„Wydaj kod serwisowy (30 min)”**: zobaczysz PIN, token QR i termin ważności.
   W `/simulator` użyj kodu na tej samej kłódce; token wklej w **„Token QR (wklej z biletu)”**
   i kliknij **„Zbliż kod QR”**. Podczas lockoutu działa tylko token QR kodu serwisowego, nie jego PIN.
4. **MOSiR, `/simulator`:** zasymuluj wymianę baterii, ustawiając **100%**, i kliknij **„Wyślij status”**.
   W `/admin` przy zadaniu kliknij **„Zamknij zadanie”**; zamknięcie rozwiąże także powiązany alert.

### Bonus – role i zaproszenie nowego dyrektora

1. **Dyrektor A (`dyrektor.a@demo.pl`, `demo1234`), osobna sesja `/login`:** kliknij **„Zaloguj”**.
   Trafisz do `/school`; wybór obiektu zawiera Husarską i Salę SP A, bez obiektów szkoły B.
2. **Dyrektor B (`dyrektor.b@demo.pl`, `demo1234`), inna sesja `/login`:** kliknij **„Zaloguj”**.
   Trafisz do `/school` z Orlikiem nr 2 i Salą SP B. Wejście na `/admin` nie daje uprawnień MOSiR.
3. **MOSiR (`mosir@demo.pl`, `demo1234`), `/login`:** kliknij **„Zaloguj”** i zobacz `/admin`.
   W `/school` MOSiR może wybrać wszystkie pięć obiektów.

4. **MOSiR, `/admin`:** kliknij **„Administratorzy”**, aby przejść do `/admin/admins`.
   W sekcji **„Zaproś administratora”** wpisz nowy, nieużywany adres w polu **„E-mail”**,
   wybierz **„Szkoła Podstawowa A”** w polu **„Szkoła”** i kliknij **„Utwórz zaproszenie”**.
5. Przy polu **„Link zaproszenia”** kliknij **„Kopiuj”**. Link przekaż dyrektorowi;
   aplikacja nie wysyła wiadomości e-mail.
6. **Nowy dyrektor, okno incognito/prywatne:** otwórz skopiowany link. Na ekranie
   **„Przyjmij zaproszenie”** wpisz własne hasło w polach **„Nowe hasło (minimum 8 znaków)”**
   i **„Powtórz hasło”**, następnie kliknij **„Ustaw hasło i przejdź do panelu”**.
   Nowy dyrektor nie używa hasła kont demo.
7. Po przekierowaniu do `/school` wybór **„Obiekt”** zawiera tylko Orlik ul. Husarska i Salę SP A,
   czyli obiekty przypisanej szkoły. W sesji MOSiR na `/admin/admins` status nowego dyrektora
   zmienia się z **„Zaproszony”** na **„Aktywny”**.

Istniejące konto mieszkańca (np. `jan@demo.pl`) **nie zostanie dyrektorem przez zaproszenie**.
Użyj nowego adresu; zaproszenie istniejącego dyrektora może przypisać mu kolejną szkołę.

## Testy

Przy uruchomionym lokalnym Supabase (`pnpm db:start`) i bazie po migracjach oraz seedzie (`pnpm db:reset`):

```bash
pnpm test          # supabase test db – testy pgTAP
pnpm typecheck     # TypeScript w workspace
pnpm lint          # lint web i mobile
pnpm build         # produkcyjny build web
```

Testy pgTAP sprawdzają logikę bazy i uprawnienia:

- kolizję dwóch rezerwacji jednego terminu, cenę i limit oczekujących rezerwacji;
- wygaśnięcie po 15 minutach, powrót slotu do puli i zwrot płatności po wygaśnięciu;
- zakaz rezerwacji w czasie szkoły, także po rozszerzeniu okna operatora;
- kod dopiero po płatności, idempotencję potwierdzenia, ważność kodu i ścieżkę urządzeń;
- pięć błędnych prób, lockout oraz zasady kodu serwisowego;
- blokady szkoły, kolizje, unieważnienie kodu, powiadomienia, przeniesienie i zwrot;
- zaproszenia, przypisania i blokowanie administratorów oraz ochronę przed przejęciem roli;
- RLS: izolację szkół, prywatność rezerwacji i kodów oraz odmowę wywołania płatności przez mieszkańca;
- raportowanie baterii i łączności, alerty, zdalne otwarcie i zadania serwisowe.

Scenariusze powyżej służą osobnej próbie całego przepływu na telefonie i w przeglądarce;
pgTAP nie sprawdza samych kliknięć ani renderowania ekranów.

## Dokumenty

- [`docs/SPEECH.md`](docs/SPEECH.md) – polski speech, plan demo i pytania jury
- [`CLAUDE.md`](CLAUDE.md) – pełny kontekst projektu i plan (czytany też przez agentów AI)
- [Decyzje projektowe](docs/DECISIONS.md) – podział czasu, kody dostępu, awarie i świadome ograniczenia zakresu.
- [Dziennik użycia AI](docs/AI_LOG.md) – co wygenerowało AI, jak sprawdziliśmy wyniki i jakie błędy poprawiliśmy.
