# MosirManager

System, przez który MOSiR Lublin po lekcjach udostępnia mieszkańcom szkolne obiekty sportowe (Orliki, sale, basen).
Mieszkaniec rezerwuje cały obiekt na godzinę, płaci z salda lub kartą demo (mock), dostaje kod PIN/QR i wchodzi bez recepcji przez symulowane zamki.
Przy włączonych płatnościach demo saldo można doładować kwotą 10–2000 zł (maksymalne saldo po doładowaniu: 5000 zł); anulowanie opłaconej z salda rezerwacji zwraca środki na saldo.
Szkoła zarządza swoim czasem, MOSiR jest operatorem i dyspozytorem.

Projekt na hackathon „Sport po dzwonku” (MOSiR Lublin × Techni Schools, 10–11.12.2026).

## 🥈 2. miejsce na Techni CodeCamp #7

MosirManager zajął **2. miejsce** w hackathonie Techni CodeCamp #7 „Sport po dzwonku”
(Techni Schools × MOSiR Lublin, 10–11.12.2026). Nagroda: **1200 zł**.

Wyniki i relacja organizatora: [post Techni Schools na LinkedIn](https://www.linkedin.com/posts/technischools_technischools-technikumprogramistyczne-hackathon-activity-7537205055830126592-qwjC).

<p align="center">
  <img src="docs/hackathon/podium.jpg" alt="Laureaci trzech pierwszych miejsc z czekami na 1000, 1200 i 1500 zł" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/hackathon/nagroda.jpg" alt="Członek zespołu z czekiem na 1200 zł za zajęcie II miejsca"></td>
    <td width="50%"><img src="docs/hackathon/czek.jpg" alt="Czek Techni CodeCamp #7 na 1200 zł za zajęcie II miejsca, z podpisami"></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/hackathon/zespol.jpg" alt="Zespół z laptopem na widowni"></td>
    <td width="50%"><img src="docs/hackathon/kawa.jpg" alt="Laptop z ekranem blokady o 9:05 i kawa na stoliku"></td>
  </tr>
</table>

## Panele i adresy

| Panel      | Dla kogo i do czego                                                                       | Uruchomienie / adres                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Użytkownik | Mieszkaniec rezerwuje cały obiekt, płaci i otrzymuje bilet z PIN/QR.                      | [Aplikacja w przeglądarce](https://mobile-web-production-c2bc0193.up.railway.app) (telefon lub komputer); lokalnie `pnpm dev:mobile` + Expo Go |
| Szkoła     | Dyrektor widzi kalendarz swoich obiektów i dodaje blokady z podglądem kolizji.            | [Panel szkoły](https://web-production-bde6afe4.up.railway.app/school)                                                                          |
| MOSiR      | Dyspozytor obserwuje urządzenia, alerty, zdarzenia i salda mieszkańców; obsługuje dostęp. | [Panel MOSiR](https://web-production-bde6afe4.up.railway.app/admin)                                                                            |

Aplikację mieszkańca można otworzyć bez instalacji pod adresem
**https://mobile-web-production-c2bc0193.up.railway.app** (Expo Web, ten sam kod co w Expo Go; konto `jan@demo.pl`).
Plik instalacyjny na Androida (APK, podgląd przez EAS Build): [strona budowania w Expo](https://expo.dev/accounts/adam903pl/projects/mosir-manager/builds/c9b1fce4-3b43-41a6-aaf4-742a28b41752).
Na iPhone'a w MVP działa wersja w przeglądarce albo Expo Go; TestFlight wymaga konta Apple Developer i przeglądu.

Web: [logowanie](https://web-production-bde6afe4.up.railway.app/login) oraz
[symulator urządzeń](https://web-production-bde6afe4.up.railway.app/simulator).
Publiczny [landing `/`](https://web-production-bde6afe4.up.railway.app/) przedstawia usługę i prowadzi do paneli.
Web i mobile mają wspólny jasny motyw oraz modele izometryczne według [makiety UI](docs/design/makieta-ui.html);
tokeny kolorów i dane modeli są współdzielone w `@mosir/shared`.
Po zalogowaniu dyrektor trafia do `/school`, MOSiR do `/admin`, a mieszkaniec do `/rezerwacje` z informacją o aplikacji mobilnej.
Rezerwacja i płatność są dostępne w aplikacji mobilnej oraz przez asystenta MCP (tylko saldo). „Zapłać” pozwala wybrać saldo lub kartę demo i uruchamia animację płatności symulowanej
i RPC `pay_reservation`, po którym aplikacja pokazuje bilet; bez otwierania bramki w przeglądarce.

## Architektura

```mermaid
flowchart LR
  M[apps/mobile<br/>Expo · mieszkaniec] -->|supabase-js + RLS| DB[(Supabase<br/>Postgres + Auth)]
  W[apps/web<br/>Next.js · /admin /school /simulator] -->|@supabase/ssr + RLS| DB
  W -->|service role: zaproszenia, symulator| DB
  A[apps/mcp<br/>asystent mieszkańca · stdio] -->|sesja mieszkańca + RLS · saldo| DB
  S[packages/shared<br/>typy DB, stałe] -.-> M
  S -.-> W
```

- **Logika biznesowa w Postgresie** (funkcje RPC) – jedno źródło prawdy dla web, mobile i MCP.
- **Kolizje pilnuje baza:** constraint `EXCLUDE USING gist` na `tstzrange` – dwa aktywne wpisy na jednym obiekcie
  nie mogą się nakładać, a czas szkoły to aktywny `SCHOOL_BLOCK`, więc rezerwacja w czasie lekcji jest niemożliwa.
- **RLS na każdej tabeli.** Zmiany biznesowe idą przez RPC sprawdzające uprawnienia; klient może bezpośrednio zmienić tylko własną nazwę i oznaczyć powiadomienie jako przeczytane.
- Monorepo pnpm: `apps/web`, `apps/mobile`, `apps/mcp`, `packages/shared`, `supabase/`.

## Co nowego po ocenie

- **Płatności demo za przełącznikiem:** `settings.demo_payments` ma w seedzie `true`.
  Przy `false` baza odrzuca kartę demo i doładowania, a mobile je ukrywa; płatność z salda działa.
  Produkcyjna integracja karty wymaga webhooka bramki wywołującego `confirm_payment` jako service role.
- **Ochrona lekcji:** zdalne otwarcie i kod serwisowy nachodzący na czas szkoły wymagają trybu
  „Awaryjnie” i powodu. Szkoła widzi takie zdarzenie na czerwono w `/school`, bez danych organizatorów.
- **Limity:** najwyżej 5 nadchodzących rezerwacji PENDING/PAID z końcem w przyszłości,
  w tym najwyżej 2 nieopłacone. Blokada per użytkownik chroni limit przy równoległych zakupach na różnych obiektach.
- **Raport dla gminy:** `/admin/raport`, zakres do 92 dni, CSV i druk; KPI pulpitu za dziś i 7 dni.
  Godziny udostępnione to okno operatora minus czas szkoły i blokady. Wykorzystanie sumy to
  suma godzin opłaconych rezerwacji / suma godzin udostępnionych, a nie średnia procentów obiektów.
  Raport pokazuje też przychód, opłacone/anulowane/wygasłe rezerwacje, otwarcia kodem i incydenty (alerty).
  Cel +50% oznacza bazę × 1,5: seed 30% → cel 45%. Baza jest założeniem do potwierdzenia z gminą,
  nie wynikiem pomiaru. Dyrektor ma raport swoich obiektów w `/school`; salda są w `/admin/salda`.
  Seed ma 4 tygodnie historii pilotażu (opłacone godziny i otwarcia kodem, organizator `mieszkancy@demo.pl`,
  żeby nie zaśmiecać biletów kont z demo): raport „ostatnie 30 dni” pokazuje ok. 36% wobec celu 45%.
- **Światło S8:** start opłaconej rezerwacji włącza światło, 5 min po końcu ostatniej wyłącza.
  Rezerwacje jedna po drugiej nie gaszą światła. Automatykę woła `expire_pending` (cron co minutę,
  operacje rezerwacji i zegar demo); stan widać na kafelkach i w symulatorze.
- **Plan lekcji:** reguła tygodniowa i codzienny cron dosuwający blokady na 28 dni, podgląd w `/school`.
- **Retencja:** codzienny `purge_old_data()` anonimizuje zdarzenia po 12 mies., usuwa przeczytane
  powiadomienia po 90 dniach; audit log po 24 mies. usuwa tylko cron. Każde uruchomienie zostawia ślad.
  Granice liczone są od `recorded_at` i prawdziwego `now()` — świadomy wyjątek od zegara demo,
  aby jego przesunięcie nie usuwało śladów działań.

## Uruchomienie

Wymagania: Node 22+, pnpm 12, Docker (lokalna baza), Supabase CLI, Expo Go na telefonie.

```bash
pnpm install
cp .env.example apps/web/.env.local      # uzupełnij sekcję web
cp .env.example apps/mobile/.env.local   # uzupełnij sekcję mobile
pnpm dev:web                             # http://localhost:3000
pnpm dev:mobile                          # zeskanuj QR w Expo Go
```

Aplikacje demo łączą się z **Supabase Cloud**. Można uruchomić cały system także bez dostępu do naszego Cloud:

1. Uruchom Docker, potem `supabase start` (lub `pnpm db:start`) i `supabase status`.
   Z wyniku statusu odczytaj lokalny API URL, klucz `anon` i klucz `service_role`.
2. W `apps/web/.env.local`, zgodnie z sekcją web w `.env.example`, ustaw
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` i `SUPABASE_SERVICE_ROLE_KEY`.
   Klucz service role trafia wyłącznie do web, nigdy do mobile.
3. W `apps/mobile/.env.local`, zgodnie z sekcją mobile w `.env.example`, ustaw
   `EXPO_PUBLIC_SUPABASE_URL` i `EXPO_PUBLIC_SUPABASE_ANON_KEY` (płatność jest w aplikacji, adres web nie jest potrzebny).
   Dla telefonu w tej samej sieci Wi-Fi użyj adresu LAN komputera zamiast `127.0.0.1`:
   np. `http://192.168.1.10:55321` dla Supabase. Dopuść połączenia do tego portu w zaporze.
   Mobile nie wymaga adresu Next. Panel operatora otwierany na telefonie ma osobny adres
   `http://192.168.1.10:3000`. Na komputerze można użyć lokalnego API URL ze statusu.
4. Wykonaj `pnpm db:reset`, następnie uruchom `pnpm dev:web` i `pnpm dev:mobile`.
   Zaloguj się kontami demo z tabeli poniżej. Po zmianie zmiennych zrestartuj aplikacje.

Migracje i testy lokalne:

```bash
pnpm db:start      # lokalny Supabase (porty 553xx, Studio: http://127.0.0.1:55323)
pnpm db:reset      # migracje + seed od zera
pnpm test          # testy pgTAP (supabase/tests)
pnpm db:types      # typy TS z lokalnej bazy → packages/shared
supabase db push --linked -p "$MOSIR_CLOUD_DB_PASSWORD"   # migracje do Cloud
```

Kontrola jakości: `pnpm lint`, `pnpm typecheck`.
Migracje do wspólnego Cloud wypycha tylko osoba odpowiedzialna za DB.

### Plan B na scenę

Jeśli telefon lub Expo Go zawiedzie, uruchom `pnpm --filter @mosir/mobile web` i otwórz
adres Expo Web z terminala w przeglądarce. To ten sam panel mieszkańca; zostaw działający
web Next z symulatorem. Przećwicz rezerwację i symulowaną płatność w Expo Web przed wystąpieniem.

### Deploy (Railway)

Web działa na **https://web-production-bde6afe4.up.railway.app** (projekt Railway `mosir-manager`, serwis `web`).
Railpack instaluje cały workspace i uruchamia główne skrypty `pnpm build` / `pnpm start` (→ `@mosir/web`).
Zmienne serwisu: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAILPACK_NODE_VERSION=22`.
Nowa wersja: `railway up --service web --ci` z katalogu głównego repo.

## Konta demo

Hasło dla wszystkich kont: `demo1234`.

| E-mail                       | Rola                                           |
| ---------------------------- | ---------------------------------------------- |
| `mosir@demo.pl`              | super admin (MOSiR)                            |
| `dyrektor.a@demo.pl`         | admin szkoły A (Orlik ul. Husarska, Sala SP A) |
| `dyrektor.b@demo.pl`         | admin szkoły B (Orlik nr 2, Sala SP B)         |
| `jan@demo.pl`, `ola@demo.pl` | mieszkańcy                                     |
| `klub.siatka@demo.pl`        | klub sportowy                                  |

Seed (daty względem dnia uruchomienia): 5 obiektów z urządzeniami i ścieżkami wejścia, czas szkoły pn–pt 7:30–16:00
na początkowe 4 tygodnie i reguły tygodniowe `school_timetable`, rezerwacje PAID / PENDING / EXPIRED z kodami oraz otwarty alert baterii (Orlik nr 2, 18%).
Start rezerwacji i przeniesienia jest ograniczony w bazie do 21 dni od czasu serwera (`app_now()`);
dostępność stosuje ten sam limit, a mobile pokazuje 3 tygodnie. Codzienny cron wywołuje
`extend_school_timetable(28)`, więc plan lekcji jest stale dosuwany do przodu; `/school` pokazuje reguły bez edytora.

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
2. **Jan, ekran obiektu:** w **„Wybierz termin”** wybierz dzień (przyszły wtorek), potem **19:00**,
   **„1h”** i liczbę osób przyciskami **„−” / „+”**, następnie **„Rezerwuj (80 zł)”**.
   Zobaczysz podsumowanie i odliczanie 15 minut.
   Jeśli termin jest już zajęty, wybierz inny wolny slot i dostosuj datę zegara w kroku 4.
3. **Jan, podsumowanie w aplikacji mobilnej:** kliknij **„Zapłać 80 zł”** i potwierdź płatność
   symulowaną w aplikacji. Zobaczysz animację płatności, a po potwierdzeniu przez RPC `pay_reservation`
   aplikacja otworzy bilet. Bilet zawiera PIN, QR i **„Udostępnij kod”**.
4. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** w zegarze wpisz datę tej rezerwacji,
   godzinę **18:55**, kliknij **„Skocz”**. Wybierz **„Orlik ul. Husarska” → „Kłódka bramy”**
   i wpisz sześciocyfrowy PIN na **„Czytnik / PIN”**; szósta cyfra automatycznie wysyła próbę.
   Zobaczysz zielone **„OTWARTE”**. Ten sam PIN zadziała na **„Kłódka zaplecza”**.
   Bilet pokazuje również QR; do tego przejścia demonstracyjnego wystarczy PIN.
5. **MOSiR, web `/admin`:** w logu zdarzeń zobaczysz **„Otwarcie kodem”** (`OPEN_OK`) po odświeżeniu pulpitu
   (polling co 3 sekundy). Kod działa od 10 minut przed startem do końca rezerwacji,
   wyłącznie na ścieżce tego obiektu.

### Saldo – płatność i zwrot

1. Na świeżym seedzie Jan (`jan@demo.pl`) ma **1000 zł**. MOSiR otwiera `/admin/salda` → **„Salda mieszkańców”**: e-mail, nazwa, saldo i czas ostatniej operacji w Europe/Warsaw.
2. Jan rezerwuje przyszłą wolną godzinę Husarskiej za 80 zł i wybiera płatność **z salda**. Po opłaceniu ma bilet z PIN/QR, a saldo wynosi **920 zł**. MOSiR widzi źródło **„Saldo”** w `/admin/reservations` (dla karty: **„Karta demo”**).
3. MOSiR w `/admin/reservations` anuluje tę rezerwację i potwierdza zwrot. Kod traci ważność; po odświeżeniu `/admin/salda` saldo Jana znów wynosi **1000 zł**. W bazie zwrot dopisuje operację do księgi, zamiast usuwać obciążenie.

### S2 – porzucona płatność i zwolnienie terminu

1. **Ola (`ola@demo.pl`, `demo1234`), mobile:** w **„Konto”** wyloguj Jana przyciskiem
   **„Wyloguj się”**, zaloguj Olę przez **„Zaloguj się”** lub **„Ola (mieszkanka)”**.
   W **„Obiekty”** wybierz **„Orlik nr 2”**, wolny przyszły slot, **„1h”** i **„Rezerwuj (…)”**.
   Zobaczysz **„Oczekuje na płatność”** i timer; zapamiętaj termin.
2. **Ola, podsumowanie w aplikacji mobilnej:** otwórz płatność przyciskiem **„Zapłać …”**,
   potem zamknij płatność bez potwierdzania. Rezerwacja nadal oczekuje na płatność i wygaśnie po 15 minutach.
   Nie używaj mobilnego **„Anuluj rezerwację”**: ten przycisk od razu anuluje wpis, zamiast pokazać wygaśnięcie.
3. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator` lub `/admin`:** kliknij
   **„+15 min”**. **Ola, mobile:** kliknij **„Odśwież status”** albo odśwież
   zakładkę **„Bilety”** (ekran **„Moje rezerwacje”**) gestem przeciągnięcia w dół. Zobaczysz **„Wygasła”** i informację,
   że nie wydano kodu dostępu. Podsumowanie obsługuje też przeciągnięcie w dół
   i samo synchronizuje stan oraz czas serwera co 15 sekund.
4. **Ola, mobile → „Obiekty” → „Orlik nr 2”:** odśwież dostępność gestem w dół.
   Ten sam termin znów będzie wolny. Użyj świeżej rezerwacji, jeśli seedowa oczekująca płatność już wygasła.

### S3 – szkoła dodaje blokadę, mieszkaniec przenosi rezerwację lub bierze zwrot

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/admin` lub `/simulator`:** kliknij **„Reset”**.
   **Jan (`jan@demo.pl`, `demo1234`), mobile → „Bilety” → „Moje rezerwacje”:** znajdź seedową,
   opłaconą rezerwację Husarskiej **w sobotę za tydzień, 10:00–12:00**; zapamiętaj datę.
   Potrzebna jest przyszła opłacona rezerwacja, której nie zmieniono podczas wcześniejszej próby.
2. **Dyrektor A (`dyrektor.a@demo.pl`, `demo1234`), osobna sesja web `/login` → `/school`:**
   wybierz **„Orlik ul. Husarska”** w polu **„Obiekt”** i kliknij **„Pokaż”**.
   Używaj **„Następny tydzień →”**, aż zobaczysz sobotnią rezerwację.
3. **Dyrektor A, `/school`:** w sekcji **„Nowa blokada szkoły”** (rozwiń, jeśli zwinięta) ustaw **„Początek”**
   na tę sobotę **09:00**, **„Koniec”** na **14:00**, **„Powód”** na „Dzień otwarty”.
   Zostaw **„Blokada awaryjna”** niezaznaczoną, jeśli do początku pozostały co najmniej 72 godziny.
   Kliknij **„Pokaż kolizje”**: lista ma zawierać opłaconą rezerwację 10:00–12:00;
   sam podgląd niczego jeszcze nie zmienia.
4. **Dyrektor A, `/school`:** kliknij **„Zatwierdź blokadę”**. Zobaczysz liczbę kolizji
   i szary **„Czas szkoły”** w kalendarzu. Gdy do blokady pozostało mniej niż 72 godziny,
   zwykła blokada zostanie odrzucona; do demonstracji awarii zaznacz **„Blokada awaryjna”**
   i ponownie wykonaj podgląd oraz zatwierdzenie.
5. **Jan, mobile → zakładka „Powiadomienia”** (plakietka z liczbą nowych, odświeżana co 15 s):
   karta **„Odwołany termin”** z obiektem, terminem i powodem, a pod nią
   **„Zobacz, co się stało, i wybierz nowy termin →”**. W „Bilety” rezerwacja ma status
   **„Wymaga przeniesienia”**. Otwórz powiadomienie lub rezerwację: poprzedni kod jest unieważniony.
6. **Jan, ekran biletu:** wybierz jedną z **„Proponowane terminy”**, kliknij
   **„Przenieś na wybrany termin”**. Zobaczysz nowy termin, status **„Opłacona”** i nowy kod.
   Gdy terminy tego obiektu nie pasują, karta **„Nie pasuje? Inny obiekt”** pokazuje wolne terminy tej samej
   długości w innych obiektach, które mieszczą grupę (najpierw ten sam typ, najbliżej pierwotnej godziny).
   Wybór najpierw trzyma nowy termin (15 min), potem zwraca pieniądze za odwołany i otwiera płatność po cenie
   nowego obiektu.
   Alternatywnie kliknij **„Chcę zwrot pieniędzy”**, potem **„Tak, chcę zwrot”**:
   status zmieni się na **„Zwrócona”**.
   To dwie alternatywy dla jednej kolizji; do pokazania obu potrzebne są dwie rezerwacje.
   Bez decyzji Jana rezerwacja `TO_RESCHEDULE` w chwili swojego początku podlega automatycznemu
   zwrotowi z powiadomieniem (przez `expire_pending`, cron lub zmianę zegara demo).

Nowa blokada szkoły wypełnia tylko luki w istniejącym czasie szkoły; wcześniejsze wpisy pozostają.
Zakres już w całości szkolny daje błąd „W tym czasie obiekt już należy do szkoły.”.
RPC `remove_school_block` zdejmuje wszystkie niezakończone części jednej blokady dodanej przez szkołę/MOSiR,
zachowując stały plan lekcji. Zdjęcie nie przywraca przesuniętych rezerwacji ani kodów.
W `/school` lista **„Dodane blokady szkoły”** pokazuje takie blokady (części jednej blokady jako jedną pozycję);
**„Zdejmij blokadę”** otwiera potwierdzenie z powodem i okresami, a po zatwierdzeniu kalendarz wraca do stanu sprzed blokady.

### S6 – pięć błędnych kodów i alert dyspozytora

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** wybierz **„Orlik ul. Husarska” →
   „Kłódka bramy”**. Na **„Czytnik / PIN”** wpisz celowo nieprawidłowy sześciocyfrowy kod,
   odmienny od PIN-u na bilecie, pięć razy. Każda próba wysyła się po szóstej cyfrze,
   a klawiatura czyści się po odpowiedzi. Zobaczysz czerwone **„ODMOWA”**.
2. **MOSiR, web `/admin`:** po maksymalnie kilku sekundach zobaczysz **„Alert: seria błędnych kodów”**
   (`ALERT_BRUTE_FORCE`) oraz zdarzenia w logu. Kliknij **„Potwierdź”**: alert otrzyma status ACK.
   Kliknięcie **„Rozwiąż”** zamyka alert, ale nie skraca blokady prób na obiekcie.
   Licznik obejmuje wyłącznie ostatnie 10 minut do teraz: `(app_now() - 10 min, app_now()]`.
   Po cofnięciu zegara demo zdarzenia z przyszłości nie podtrzymują lockoutu. Ważny QR rezerwacji,
   serii lub kodu serwisowego nadal przechodzi pełną walidację i otwiera właściwe urządzenie;
   wszystkie PIN-y czekają. S4 (tworzenie serii) pozostaje poza MVP.
3. **MOSiR, `/simulator` lub `/admin`:** po pokazaniu alertu kliknij **„+15 min”**,
   aby minęło dziesięciominutowe okno lockoutu przed kolejnymi próbami wejścia.

### S7 – bateria 18%, zadanie serwisu i wejście awaryjne

1. **MOSiR (`mosir@demo.pl`, `demo1234`), web `/simulator`:** wybierz **„Orlik nr 2” →
   „Kłódka bramy”**. W **„Stan urządzenia”** ustaw suwak **„Bateria”** na **18%**,
   pozostaw zaznaczone **„Online”** i kliknij **„Wyślij status”**. Raport tworzy alert niskiej baterii
   i zadanie serwisu. Jeśli po wcześniejszej próbie lub seedzie alert już istnieje, drugi nie powstanie;
   przed pokazaniem powstania nowego alertu zamknij poprzednie zadanie serwisu.
2. **MOSiR, web `/admin`:** na kafelku Orlika nr 2 rozwiń **„Urządzenia i dostęp”**, aby zobaczyć
   **18%** przy kłódce. W sekcji **„Alerty”** znajdziesz **„Alert: niska bateria”**, a w **„Zadania serwisu”**
   zadanie wymiany baterii. Przy alercie kliknij **„Potwierdź”**.
3. **MOSiR, `/admin`, rozwinięte „Urządzenia i dostęp”:** przy kłódce kliknij **„Otwórz zdalnie”**. Dla urządzenia online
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
pnpm test:unit     # logika mobile, web i MCP (bez resetu bazy)
pnpm typecheck     # TypeScript w workspace
pnpm lint          # lint web i mobile
pnpm build         # produkcyjny build web
```

Po poprawkach z nocy 10/11.12: **245 testów pgTAP w 17 plikach, wszystkie zielone**
(wynik strumienia DB; liczba asercji potwierdzona w plikach). `pnpm test:unit`: **40/40 PASS**,
w tym 18 testów logiki mobile. Próba S1, S2, S3, S6 i S7 na Supabase Cloud po wdrożeniu web:
**29/29 kroków PASS** (wynik koordynatora; nie zastępuje próby fizycznego telefonu).
Powtórzenie próby: `pnpm rehearsal` uruchamia `scripts/rehearsal.mjs`, korzystając z konfiguracji
`apps/mobile/.env.local` (lub tych samych zmiennych środowiskowych) i działającego web z symulatorem zamków:
`REHEARSAL_WEB_URL=https://web-production-bde6afe4.up.railway.app pnpm rehearsal`.
Skrypt tworzy dane scenariuszy, po czym sprząta swoje rezerwacje, blokady i alerty oraz cofa zegar demo.

Testy pgTAP sprawdzają logikę bazy i uprawnienia:

- kolizję dwóch rezerwacji jednego terminu, cenę i limit oczekujących rezerwacji;
- wygaśnięcie po 15 minutach, powrót slotu do puli i zwrot płatności po wygaśnięciu;
- zakaz rezerwacji w czasie szkoły, także po rozszerzeniu okna operatora;
- kod dopiero po płatności, idempotencję potwierdzenia, ważność kodu i ścieżkę urządzeń;
- pięć błędnych prób, okno lockoutu bez przyszłych zdarzeń i ważne QR podczas blokady PIN-ów;
- blokady szkoły wypełniające luki, zdejmowanie ich części z ochroną planu lekcji, kolizje i unieważnienie kodu;
- powiadomienia, przeniesienie, automatyczny zwrot nierozwiązanej kolizji oraz limit startu 21 dni;
- zaproszenia, przypisania i blokowanie administratorów oraz ochronę przed przejęciem roli;
- RLS: izolację szkół, prywatność rezerwacji i kodów oraz odmowę bezpośredniego wywołania `confirm_payment` przez mieszkańca;
- raportowanie baterii i łączności, alerty, zdalne otwarcie i zadania serwisowe;
- przełącznik płatności demo, ochronę lekcji, limit 5 rezerwacji i blokadę per użytkownik;
- raport pilotażu, światło, dosuwanie planu lekcji i retencję na prawdziwym zegarze;
- basen: tryb STAFFED, limit 6 osób, 60 zł/h, brak ścieżki zamków i odmowę otwarcia innego obiektu.

Scenariusze powyżej służą osobnej próbie całego przepływu na telefonie i w przeglądarce;
pgTAP nie sprawdza samych kliknięć ani renderowania ekranów.

## Dokumenty

- [`docs/SPEECH.md`](docs/SPEECH.md) – polski speech, plan demo i pytania jury
- [`CLAUDE.md`](CLAUDE.md) – pełny kontekst projektu i plan (czytany też przez agentów AI)
- [Decyzje projektowe](docs/DECISIONS.md) – podział czasu, kody dostępu, awarie i świadome ograniczenia zakresu.
- [Dziennik użycia AI](docs/AI_LOG.md) – co wygenerowało AI, jak sprawdziliśmy wyniki i jakie błędy poprawiliśmy.

## Asystent MCP

Rezerwacja i płatność z salda w rozmowie z Claude Code lub Claude Desktop: [konfiguracja, bezpieczeństwo i demo](apps/mcp/README.md).
