# MosirManager — speech i plan demo

Materiał dla osoby prezentującej i operatora demo na hackathonie „Sport po dzwonku”. Na narrację przeznaczamy około 5 minut; czas klikania i oczekiwania na odświeżenie ekranów należy doliczyć. Nagłówków, instrukcji operatora i odpowiedzi dla jury nie czytamy w głównej prezentacji. Przed wystąpieniem robimy próbę ze stoperem.

Próba scenariuszy S1, S2, S3, S6 i S7 na Supabase Cloud: **30/30 kroków przez API i web po migracjach audytu**.
**151 testów pgTAP zielonych; CI na GitHubie zielone**.
Próbę API/web odtwarza `pnpm rehearsal` (`scripts/rehearsal.mjs`), z konfiguracją mobile i działającym web.
Ten wynik nie zastępuje próby na fizycznym telefonie z Expo Go ani testu prawdziwych zamków i płatności.

## Tekst do powiedzenia

### Problem

Po lekcjach szkolne boiska i sale stoją puste, a mieszkańcy szukają miejsca do wspólnego sportu. Każda szkoła ma inne zasady: telefon, mail, klucz u woźnego. Samo znalezienie wolnej godziny wymaga ustaleń, a szkoła musi jeszcze zorganizować otwarcie i zamknięcie obiektu.

### Rozwiązanie

MosirManager łączy te potrzeby w jednym procesie. Mieszkaniec wybiera obiekt i termin, rezerwuje cały obiekt dla grupy, płaci i dostaje w telefonie PIN oraz QR. Na obiekcie samoobsługowym wchodzi bez recepcji. Cena dotyczy godziny wynajmu obiektu, a organizator odpowiada za grupę.

Mamy trzy panele: aplikację mieszkańca, panel szkoły zarządzającej swoim czasem oraz pulpit MOSiR z rezerwacjami, urządzeniami i alertami. Szkoła zachowuje pierwszeństwo. W czasie szkolnym nikt nie może zrobić rezerwacji komercyjnej, również administrator MOSiR. Pilnuje tego baza danych.

### Demo — S1: godzina na Orliku

Zaczynamy od publicznej strony MosirManager pod `/`: pokazuje usługę i wejścia do paneli.

Jan ma na koncie tysiąc złotych salda. Rezerwuje Orlik przy Husarskiej we wtorek od dziewiętnastej do dwudziestej, wybiera płatność z salda w aplikacji mobilnej, ogląda animację płatności symulowanej i otrzymuje bilet z PIN-em oraz QR. Przesuwamy zegar na osiemnastą pięćdziesiąt pięć: PIN otwiera bramę w symulatorze, a MOSiR widzi zdarzenie.

Po demonstracji wejścia możemy anulować tę rezerwację w panelu MOSiR i pokazać powrót salda Jana z 920 do 1000 zł.

### Demo — S2: porzucona płatność

Ola wybiera termin i zamyka płatność w aplikacji bez potwierdzania; przesuwamy zegar o piętnaście minut. Rezerwacja wygasa, termin wraca do puli, a kod dostępu nigdy nie powstaje.

### Demo — S3: szkoła zmienia plan

Dyrektor dodaje dzień otwarty w sobotę od dziewiątej do czternastej i przed zatwierdzeniem widzi kolizje. Jan dostaje powiadomienie, jego stary kod traci ważność, a on wybiera przeniesienie rezerwacji albo zwrot. Jeśli nie zdecyduje przed początkiem rezerwacji, system automatycznie zwróci pieniądze i wyśle powiadomienie.

### Demo — S6: próby zgadywania kodu

Wpisujemy pięć błędnych PIN-ów w symulatorze. MOSiR dostaje alert, a blokada prób obejmuje cały obiekt, więc zmiana drzwi nie omija zabezpieczenia. Ważny QR biletu nadal wpuszcza gracza; sześciocyfrowy PIN czeka na koniec blokady.

### Demo — S7: słaba bateria

W symulatorze wysyłamy raport baterii na poziomie osiemnastu procent: powstaje alert i zadanie serwisu. Dyspozytor rozwija „Urządzenia i dostęp” i może zdalnie otworzyć urządzenie będące online albo wydać czasowy kod serwisowy.

### Wartość

Mieszkaniec zyskuje czytelny termin, cenę i dostęp w telefonie. Szkoła zachowuje kontrolę nad swoim kalendarzem. MOSiR ma wspólny pulpit do obsługi obiektów i awarii. Gmina otrzymuje podstawę do oceny wykorzystania infrastruktury. Wzrost wykorzystania popołudni o pięćdziesiąt procent jest celem pilotażu z briefu, jeszcze nie wynikiem pomiarów.

### Bezpieczeństwo i awarie

Kod działa od dziesięciu minut przed grą do jej końca i tylko na ścieżce wejścia do wybranego obiektu. Nie zbieramy danych uczestników ani kart płatniczych. Uprawnienia sprawdzamy w bazie, działania operatora zapisujemy w dzienniku. Zamek offline wywołuje alert i wymaga interwencji; nie obiecujemy zdalnego otwarcia bez łączności. Awaryjnie pozostaje klucz, a wyjście musi być zawsze wolne. Basen i obiekty wymagające obsługi pozostają obsługiwane przez personel.

### Rola AI

AI pomagało tworzyć szkielet projektu, migracje, funkcje bazy, testy i ekrany. Wyniki sprawdzaliśmy testami pgTAP, próbami API oraz przeglądami bezpieczeństwa. Test wykrył możliwość samodzielnego potwierdzenia płatności przez użytkownika. Przeglądy znalazły komunikaty zdradzające istnienie PIN-u oraz zaproszenia mogące nadać rolę dyrektora wcześniej zarejestrowanemu kontu mieszkańca. Najciekawsza pomyłka: testy zaproszeń przechodziły, bo AI założyło w teście, jak działa logowanie Supabase. Dopiero próba na prawdziwym systemie logowania pokazała, że zaproszony dyrektor dostaje zwykłe konto. Poprawiliśmy uprawnienia, odpowiedzi zamka i zasady zaproszeń, dodając testy regresji.

### Następny krok

Pokazujemy płatności i urządzenia symulowane. Pierwszy kierunek rozwoju, P1, to awaria obiektu: zwrot i propozycja wolnego obiektu w okolicy. Mamy już saldo: Jan płaci za godzinę z wcześniej doładowanego konta, a anulowanie oddaje środki na saldo. Wyróżnikiem jest połączenie salda z rozwijanym asystentem MCP, który pomoże znaleźć termin i rezerwować w granicach uprawnień mieszkańca. Kolejne kroki to rezerwacje cykliczne dla klubów, osobne tory basenu, OAuth Google i Apple, prawdziwy operator płatności oraz zamki z lokalną obsługą kodów offline. Przejście z pięciu do czterdziestu obiektów wymaga sprawdzenia obciążenia, limitów dostawcy zamków i organizacji dyspozytorni.

## Plan demo dla operatora

### Przygotowanie przed wejściem na scenę

- Uruchom aplikację na telefonie i web dostępny z telefonu. Przygotuj sesje Jana, Oli, dyrektora A i MOSiR; użyj osobnych profili przeglądarki, żeby nie nadpisywać logowania.
- Przygotuj karty panelu szkoły, pulpitu MOSiR i symulatora. Zegar ustawiaj w strefie Europe/Warsaw; przed próbą zresetuj przesunięcie.
- Sprawdź saldo Jana: na świeżym seedzie 1000 zł; godzina Husarskiej z salda kosztuje 80 zł, anulowanie zwraca 80 zł.
- Na świeżych danych wybierz przyszły wtorek z wolnym terminem Husarska 19–20. Sprawdź opłaconą rezerwację Jana w sobotę za tydzień, kolidującą z zakresem 9–14, co najmniej 72 godziny po czasie demo.
- Przećwicz formularz „Nowa blokada szkoły” i zaproszenie nowego dyrektora na wersji używanej na scenie.
- Sprawdź, że Husarska nie ma aktywnego lockoutu, a urządzenie Orlika nr 2 jest online. Zamknij poprzednie zadanie baterii, jeśli istnieje; w S7 wyślij raport 18%, aby utworzyć alert i nowe zadanie.
- Zapewnij łączność telefonu z backendem i płatnością demonstracyjną. Nie resetuj danych w trakcie wystąpienia. Plan B: `pnpm --filter @mosir/mobile web`, te same konta w Expo Web i działający Next z symulatorem; rezerwacja i płatność pozostają w aplikacji mieszkańca. W razie braku sieci pokaż przygotowane zrzuty, nazywając je zapisem wcześniejszej próby.

### Kolejność i punkty kontrolne

Narrację S1–S7 czytamy z głównego tekstu powyżej — po 1–2 zdania przy każdym scenariuszu.

| Krok                             | Czynności operatora                                                                                                                                                                                                                                                                                                                                             | Co ma zobaczyć jury                                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0. Landing**                   | Otwórz publiczne `/` na Railway bez logowania. Pokaż usługę i wejścia do paneli.                                                                                                                                                                                                                                                                                | Punkt startu mieszkańca, szkoły i operatora we wspólnym wyglądzie.                                                                                                     |
| **1. S1 — rezerwacja i wejście** | Jan: Husarska, przyszły wtorek 19–20, 1 godzina, liczba osób w limicie. W „Wybierz termin” wybierz dzień i godzinę. Utwórz rezerwację, pokaż timer, wybierz „Zapłać” w aplikacji i potwierdź płatność z salda. Pokaż animację, a potem bilet. MOSiR: skocz do tego wtorku 18:55. W symulatorze wybierz bramę Husarskiej i podaj PIN z biletu w „Czytnik / PIN”. | Bilet z PIN/QR po płatności, zielony wynik otwarcia i „Otwarcie kodem” (`OPEN_OK`) w pulpicie. Kod obejmuje bramę i zaplecze obiektu.                                  |
| **2. S2 — brak płatności**       | Ola: wybierz inny przyszły wolny slot, utwórz rezerwację i zamknij płatność w aplikacji bez potwierdzania. MOSiR: „+15 min”. Odśwież rezerwacje i dostępność.                                                                                                                                                                                                   | Status „wygasła”, ponownie wolny slot i brak biletu z aktywnym kodem. Nie czekamy kwadransa na scenie.                                                                 |
| **3. S3 — pierwszeństwo szkoły** | Zresetuj zegar po S2, żeby zwykła blokada zachowała wymagane 72 h wyprzedzenia. Dyrektor A: Husarska, sobota za tydzień 9–14, powód „dzień otwarty”, podgląd kolizji, zatwierdzenie. Jan: powiadomienie → wybierz przeniesienie na wolny termin albo zwrot.                                                                                                     | Kolizja przed zapisem, zablokowany czas szkoły, unieważnienie starego kodu i rozwiązanie konfliktu przez mieszkańca. W jednym przebiegu wykonaj jedną z dwóch decyzji. |
| **4. S6 — pięć złych PIN-ów**    | Husarska: wpisz pięć razy kod, który podczas przygotowania potwierdzono jako nieważny; wszystkie próby w ciągu 10 minut czasu demo. Otwórz alerty MOSiR.                                                                                                                                                                                                        | Alert `ALERT_BRUTE_FORCE`, historia prób i blokada PIN-ów na obiekcie; ważny QR nadal działa. Wykonujemy po S1, by nie blokować wcześniejszego wejścia Jana.           |
| **5. S7 — bateria i reakcja**    | Przełącz na Orlik nr 2 i wyślij raport baterii 18% w symulatorze. W pulpicie rozwiń „Urządzenia i dostęp”. Pokaż alert i zadanie; kliknij „Potwierdź”. Dla urządzenia online wykonaj zdalne otwarcie albo wydaj kod serwisowy; pokaż obsługę zadania.                                                                                                           | Alert `ALERT_BATTERY`, zadanie oraz zapis reakcji dyspozytora. Nie zakładamy otwartego alertu z seeda.                                                                 |
| **6. Bonus — role**              | Jeśli jest czas: MOSiR zaprasza nowy, nieużywany adres jako dyrektora wybranej szkoły. Skopiuj link, otwórz incognito, ustaw hasło i pokaż dostępny zakres.                                                                                                                                                                                                     | Nowy dyrektor widzi swoją szkołę; nie dostaje uprawnień MOSiR ani dostępu do pozostałych szkół.                                                                        |
| **7. S4 — tylko plan rozwoju**   | Nie wykonuj rezerwacji cyklicznej: `create_series` nie jest zaimplementowane. Ewentualnie powiedz o planie dla klubów.                                                                                                                                                                                                                                          | Jasna granica MVP; nie przedstawiamy planowanej funkcji jako działającej.                                                                                              |

**Narracja bonusu — role:** „MOSiR zaprasza dyrektora linkiem. Po przyjęciu zaproszenia dyrektor widzi wyłącznie przypisaną szkołę”.

**Narracja S4 — plan:** „Kolejnym rozszerzeniem będzie rezerwacja sali na semestr z kodem trenera działającym tylko w opłaconych terminach. Tego scenariusza jeszcze nie implementowaliśmy”.

Priorytet przy ograniczeniu czasu: pełne S1 i S2. Następnie S3, S6 i S7 w tej kolejności; bonus ról tylko po przećwiczeniu, S4 wyłącznie opisowo. Po demo zresetuj zegar, aby nie zostawić zmienionego czasu kolejnemu prezenterowi.

## Pytania jury

**Dwie osoby klikają ten sam slot — kto wygrywa?** Baza serializuje rezerwacje blokadą doradczą na obiekt, a constraint EXCLUDE GiST na zakresach czasu wyklucza nakładanie aktywnych wpisów. Druga osoba dostaje „Termin właśnie zajęty”; reguła ma test pgTAP.

**Jak działa blokada na 15 minut?** Rezerwacja `PENDING` ma serwerowe `expires_at`. Wygaszamy ją przy operacjach rezerwacji i dostępności oraz cyklicznie przez cron. Konto może mieć najwyżej dwie oczekujące rezerwacje. Timer korzysta z czasu serwera. Po wygaśnięciu termin wraca do puli; kod powstaje dopiero po płatności. RPC `pay_reservation` w aplikacji sprawdza właściciela i wygaśnięcie. Kontrakt przyszłego webhooka `confirm_payment` przewiduje zwrot spóźnionej płatności.

**Co obejmuje lockout?** Liczymy tylko próby z okna `(app_now() - 10 min, app_now()]`; przyszłe zdarzenia po cofnięciu zegara demo nie blokują. Wszystkie PIN-y czekają, a ważne tokeny QR rezerwacji, serii i kodów serwisowych przechodzą pełną walidację czasu, opłacenia, ścieżki i unieważnienia. Obsługa QR serii w zamku nie oznacza wdrożenia tworzenia serii S4. Odrzucone próby podczas lockoutu mogą go podtrzymać.

**Co, jeśli gracz nie odpowie na zmianę planu szkoły?** `expire_pending` automatycznie zwraca pieniądze za nierozwiązaną rezerwację `TO_RESCHEDULE` od chwili jej początku i tworzy powiadomienie. Działa leniwie przy operacjach, przez cron i zegar demo.

**Jak chronimy plan lekcji?** Nowa blokada wypełnia tylko luki w istniejącym czasie szkoły. Okres już w całości szkolny daje czytelny błąd. `remove_school_block` zdejmuje wszystkie niezakończone części danej blokady dodanej przez szkołę/MOSiR, zachowuje stały plan i nie przywraca przesuniętych rezerwacji ani kodów. Scalanie blokady z lekcjami było błędem AI, poprawionym migracją i testem regresji.

**Jak daleko można rezerwować?** Start nowej rezerwacji lub przeniesienia jest ograniczony do 21 dni od czasu serwera; dostępność stosuje ten sam limit. Harmonogram szkoły z seeda obejmuje 4 tygodnie i wymaga odnawiania.

**Co, jeśli zamek nie ma internetu?** MVP pokazuje alert offline i odmawia zdalnego otwarcia. Fizyczną drogą awaryjną jest klucz i interwencja obsługi. Docelowo zamek dostanie wcześniej kody czasowe do weryfikacji offline; trzeba obsłużyć kolejkę unieważnień i ryzyko opóźnienia ich dostarczenia. Kod serwisowy domyślnie działa 30 minut, ale samo jego wydanie w aplikacji nie zapewnia działania odłączonego fizycznego zamka. Projekt transmisji zakłada klucz per urządzenie, AES-128, HMAC-SHA-256 oraz nonce i znacznik czasu; nie jest to wdrożona integracja sprzętowa MVP.

**Co zmieni przejście z 5 do 40 obiektów?** Indeksy GiST i blokady per obiekt ograniczają wzajemne oczekiwanie rezerwacji różnych obiektów. Nie mamy jeszcze pomiarów dla 40 obiektów. Sprawdzimy obciążenie i polling, limity API zamków oraz liczbę i obsługę alertów; potrzebne będą priorytety zgłoszeń i organizacja dyżurów, docelowo także automatyka światła. Nie deklarujemy niezmierzonej liczby obiektów na dyspozytora.

**Czy kod otworzy resztę szkoły?** Kod działa tylko na ścieżce zamków przypisanej do obiektu. Orlik ma osobne wejście (`SELF_SERVICE`), sala może mieć odciętą ścieżkę (`SELF_SERVICE_PATH`). Gdy nie da się oddzielić reszty budynku albo potrzebni są ratownicy, stosujemy `STAFFED`, czyli wejście z obsługą. Wyjście ewakuacyjne pozostaje wolne.

**Co zrobiło AI i gdzie się pomyliło?** Pomagało tworzyć migracje, RPC, RLS, seed, testy, konfigurację i ekrany. Weryfikowaliśmy je pgTAP, próbami API i przeglądami bezpieczeństwa. Trzy przykłady z dziennika AI: niewłaściwe odebranie `EXECUTE` pozwalało użytkownikowi potwierdzić własną płatność; różne odpowiedzi zamka zdradzały istnienie PIN-u; zaproszenie mogło awansować istniejące konto mieszkańca. Poprawki obejmują jawne uprawnienia funkcji, jednakowe odpowiedzi i limit prób na obiekt oraz nadawanie nowej roli dyrektora wyłącznie kontu utworzonemu linkiem zaproszenia. Każda z tych poprawek wymagała testu lub ponownego przeglądu.

Podstawa do przygotowania odpowiedzi: [kontekst i scenariusze projektu](../CLAUDE.md), [decyzje projektowe](DECISIONS.md), [dziennik pracy AI](AI_LOG.md).
