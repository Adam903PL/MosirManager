# MosirManager — speech i plan demo

Materiał dla prezentera i operatora na hackathon „Sport po dzwonku”. Narracja zajmuje około 5 minut;
czas klikania trzeba zmierzyć na próbie. Instrukcji i Q&A nie czytamy w głównej prezentacji.
Kolejność poniżej jest wspólna z §9 [CLAUDE.md](../CLAUDE.md).

Stan po poprawkach z nocy 10/11.12: **245 testów pgTAP w 17 plikach, wszystkie zielone** (wynik strumienia DB),
**40/40 testów jednostkowych PASS** (`pnpm test:unit`, w tym 18 testów logiki mobile).
Próba Cloud po wszystkich zmianach i wdrożeniu web: **29/29 kroków PASS — S1, S2, S3, S6, S7**
(wynik koordynatora). Wynik nie zastępuje testu fizycznego telefonu, zamków ani prawdziwej bramki płatniczej.

## Tekst do powiedzenia

### Problem i rozwiązanie

Po lekcjach szkolne boiska i sale stoją puste, a mieszkańcy szukają miejsca do wspólnego sportu.
Każda szkoła ma inne zasady: telefon, mail, klucz u woźnego. Samo znalezienie wolnej godziny wymaga ustaleń.

MosirManager daje jeden proces: wybieram obiekt i termin, płacę, dostaję PIN i QR w telefonie.
Rezerwuję cały obiekt dla grupy, płacę za godzinę, a jako organizator odpowiadam za grupę.
Mamy aplikację mieszkańca, panel szkoły i pulpit MOSiR. Szkoła zachowuje pierwszeństwo:
rezerwacja komercyjna w czasie szkoły jest niemożliwa, również dla administratora MOSiR. Pilnuje tego baza.

### 1. S1 — rezerwacja, płatność, wejście

Jan wybiera Orlik przy Husarskiej we wtorek od dziewiętnastej do dwudziestej.
Płaci osiemdziesiąt złotych z salda i dostaje bilet z PIN-em i QR.
Przesuwamy zegar na osiemnastą pięćdziesiąt pięć: PIN otwiera bramę w symulatorze, a MOSiR widzi zdarzenie.
Kod obejmuje tylko ścieżkę tego obiektu i działa od dziesięciu minut przed grą do jej końca.

### 2. S8 — światło

Przesuwamy zegar na start gry: światło się włącza. Pięć minut po końcu gaśnie.
Przy rezerwacjach jedna po drugiej zostaje włączone. Dyspozytor widzi stan w pulpicie.

### 3. S2 — porzucona płatność

Ola rezerwuje termin i nie płaci. Przesuwamy zegar o piętnaście minut, odświeżamy status:
rezerwacja wygasła, termin wrócił do puli, kod nigdy nie powstał.

### 4. S3 — pierwszeństwo szkoły

Dyrektor dodaje dzień otwarty w sobotę od dziewiątej do czternastej. Przed zapisem widzi kolizje.
Jan dostaje powiadomienie, stary kod traci ważność, a Jan wybiera przeniesienie albo zwrot.
Zwrot płatności z salda wraca na saldo. Bez decyzji przed początkiem rezerwacji system zwróci ją automatycznie.

### 5. S6 — próby zgadywania kodu

Pięć błędnych PIN-ów daje alert MOSiR i blokadę PIN-ów całego obiektu. Dyspozytor widzi historię prób.

### 6. S7 — słaba bateria

Raportujemy osiemnaście procent baterii: powstaje alert i zadanie serwisu.
Dyspozytor może zdalnie otworzyć urządzenie online albo wydać czasowy kod serwisowy.

### 7. Ochrona lekcji

W czasie lekcji zwykłe zdalne otwarcie zostaje odrzucone. MOSiR musi wybrać działanie awaryjne i podać powód.
Dyrektor widzi tę interwencję na czerwono w swoim panelu. Dotyczy to także wydania kodu serwisowego na czas lekcji.

### 8. Raport dla gminy i wartość

Raport pokazuje godziny udostępnione i zarezerwowane, wykorzystanie, przychód i incydenty.
Na czterech tygodniach danych demonstracyjnych wykorzystanie popołudni to około trzydziestu sześciu procent.
Możemy wyeksportować CSV albo go wydrukować. Cel pilotażu to wzrost wykorzystania o pięćdziesiąt procent:
przy założonej bazie trzydziestu procent cel wynosi czterdzieści pięć. Bazę trzeba potwierdzić z gminą;
nie przedstawiamy jej jako zmierzonego wyniku.

Mieszkaniec zyskuje termin, cenę i dostęp w telefonie. Szkoła kontroluje swój czas i widzi interwencje.
MOSiR ma wspólny pulpit, a gmina dane do oceny pilotażu.

### AI, granice MVP i następny krok

AI tworzyło migracje, funkcje, testy i ekrany. Sprawdzaliśmy je testami, próbą całego przepływu i przeglądami bezpieczeństwa.
Zewnętrzna ocena znalazła niedziałające potwierdzenia w Expo Web, a przegląd bezpieczeństwa wyścig limitu rezerwacji
oraz ryzyko usuwania śladów przez zegar demo. Poprawki i sposób ich sprawdzenia zapisaliśmy w dzienniku AI.

Płatności i urządzenia są symulowane. Dalej: prawdziwa bramka i zamki, rezerwacje klubowe na semestr,
OAuth oraz propozycja innego obiektu w razie awarii. Pełny przepływ jednorazowej rezerwacji jest podstawą tego rozwoju.

### 9. Bonus MCP — 30 sekund na końcu

Asystent może znaleźć termin i kupić go jako zalogowany mieszkaniec, wyłącznie z salda.
Najpierw wycenia, potem wymaga potwierdzenia dokładnej kwoty, z limitem domyślnie trzystu złotych.
Rezerwację widzimy w tej samej aplikacji i panelu MOSiR.

## Plan demo dla operatora

### Przygotowanie

- Przygotuj osobne sesje Jana, Oli, dyrektora A i MOSiR; karty `/school`, `/admin`, `/admin/raport`, `/simulator`.
- Zresetuj przesunięcie zegara. Reset nie odtwarza wygaszonych rezerwacji, kodów ani blokad. Nie resetuj danych w trakcie występu.
- Wybierz przyszły wolny wtorek Husarska 19–20 i sprawdź saldo Jana (świeży seed: 1000 zł, godzina: 80 zł).
  Sprawdź brak kolejnej rezerwacji do 20:06, aby pokazać zgaszenie światła. Nie anuluj S1 przed S8.
- Sprawdź przyszłą opłaconą rezerwację Jana w sobotę za tydzień 10–12 dla S3; zwykła blokada wymaga 72 h wyprzedzenia.
- Przygotuj online bramę Orlika nr 2, zamknij stare zadanie niskiej baterii i usuń przeszkody z poprzednich prób.
  Husarska nie może mieć aktywnego lockoutu przed S1. Wybierz też dzień roboczy o 10:00 do pokazania ochrony lekcji.
- Seed zawiera także 28 dni przykładowej historii pilotażu, na osobnym koncie `mieszkancy@demo.pl`.
  W raporcie wybierz ostatnie 28 dni albo zakres obejmujący pokazane rezerwacje; jasno nazwij je danymi demo.
  Przygotuj wolny termin i środki na opcjonalny zakup MCP.
- Plan B dla telefonu: `pnpm --filter @mosir/mobile web`, te same konta w Expo Web i Next z symulatorem.
  Mobile łączy się bezpośrednio z Supabase; nie wymaga adresu web do płatności. Bez sieci pokaż podpisany zapis wcześniejszej próby.

### Kolejność i punkty kontrolne

| Krok              | Czynności operatora                                                                                                                                                                                            | Co ma zobaczyć jury                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1. S1             | Jan: Husarska, przyszły wtorek 19–20, 1 h, osoby w limicie → rezerwacja → timer → „Zapłać” z salda → bilet. MOSiR: skok na 18:55, PIN na bramie i zapleczu.                                                    | Bilet, zielone otwarcie, OPEN_OK w pulpicie.                                                    |
| 2. S8             | Skok na 19:00, potem 20:06 tego samego dnia; pokaż LIGHT_ON i LIGHT_OFF oraz stan światła.                                                                                                                     | Włączenie na start, zgaszenie po 5 min od końca.                                                |
| 3. S2             | Ola tworzy przyszłą rezerwację i nie potwierdza płatności. MOSiR: „+15 min”. Ola: „Odśwież status”, potem dostępność.                                                                                          | Wygasła, brak kodu, wolny slot. Podsumowanie synchronizuje się też co 15 s.                     |
| 4. S3             | Reset zegara. Dyrektor A: Husarska, sobota za tydzień 9–14, „Dzień otwarty” → „Pokaż kolizje” → „Zatwierdź blokadę”. Jan: zakładka „Powiadomienia” (plakietka) → „Odwołany termin” → przeniesienie albo zwrot. | Kolizja przed zapisem, czas szkoły, nieważny stary kod i rozwiązany konflikt.                   |
| 5. S6             | Husarska: 5 nieważnych PIN-ów w 10 min czasu demo, potem alerty MOSiR.                                                                                                                                         | ALERT_BRUTE_FORCE i historia prób.                                                              |
| 6. S7             | Orlik nr 2: bateria 18%, „Wyślij status”. MOSiR: alert, zadanie i zdalne otwarcie online lub kod serwisowy.                                                                                                    | ALERT_BATTERY i reakcja operatora.                                                              |
| 7. Ochrona lekcji | Skok na dzień roboczy 10:00 z aktywnym czasem szkoły. MOSiR: „Otwórz zdalnie” → okno „Awaryjnie”, powód interwencji → potwierdzenie. Dyrektor: „Ostatnie zdarzenia” (odświeżanie co 10 s).                     | Zwykła akcja zablokowana, działanie awaryjne i powód na czerwono u szkoły.                      |
| 8. Raport gminy   | Reset zegara; `/admin/raport`: przygotowany zakres (do 92 dni), godziny, wykorzystanie vs cel, przychód, incydenty, CSV i druk.                                                                                | Cel 30% × 1,5 = 45% jako założenie, raport wszystkich obiektów; szkoła ma własny zakres danych. |
| 9. Bonus MCP      | Tylko jeśli jest czas: wycena wolnego terminu → potwierdzenie kwoty → zakup z salda; pokaż rezerwację.                                                                                                         | Zakup jako mieszkaniec, bez service role, domyślny limit 300 zł.                                |

Przy ograniczeniu czasu wykonaj pełne S1 i S2; pozostałe punkty skróć, zachowując kolejność.
MCP jest opcjonalnym dodatkiem na końcu. Zaproszenie dyrektora można pokazać w Q&A według README;
S4 opowiadamy jako następny krok. Po pokazie zresetuj zegar.

## Pytania jury – ściąga

**1. „Mogę zawołać `pay_reservation` z CARD i mam bilet za darmo?”** W demo tak: to jawnie karta demo, bez pobrania pieniędzy. Przy `demo_payments=false` baza odrzuca CARD i doładowania, a mobilny UI je ukrywa; produkcyjna karta wymaga webhooka bramki → `confirm_payment` z service role, którego klient nie może wywołać (test uprawnień).

**2. „Gdzie klub na semestr, S4?”** Świadomie odłożony. Tabela `reservation_series` i weryfikacja kodu SERIES w zamku działają; brakuje generatora wystąpień w Europe/Warsaw z podglądem kolizji i przepływu zakupu serii.

**3. „Czy dyspozytor otworzy bramę w trakcie lekcji? Skąd dyrektor wie?”** Tylko awaryjnie, z niepustym powodem; zwykła próba daje `LESSON_IN_PROGRESS`. Zdarzenie z powodem trafia na czerwono do panelu szkoły, a także do audit logu.

**4. „Co po czterech tygodniach? Skąd system zna plan lekcji?”** `school_timetable` przechowuje reguły tygodniowe; codzienny cron dosuwa blokady na 28 dni. Sprzedaż ma horyzont 21 dni, mobile pokazuje 3 tygodnie, a szkoła ma podgląd reguł; edytora planu jeszcze nie ma.

**5. „Jak gmina oceni pilotaż i cel +50%?”** `/admin/raport` porównuje wykorzystanie godzin operatora z bazą × 1,5, pokazuje też przychód, rezerwacje, otwarcia kodem i incydenty oraz eksport CSV. Wykorzystanie sumy to suma zarezerwowanych / suma udostępnionych godzin; bazowe 30% (cel 45%) to założenie do potwierdzenia z gminą, nie wynik pomiaru.

**6. „Dlaczego zwrot idzie na saldo?”** Zwrot płatności z salda wraca na saldo, także po kolizji lub automatycznym zwrocie; karta demo nie pobiera pieniędzy i nie zasila salda przy zwrocie. W produkcji rzeczywisty zwrot na kartę musi wykonać operator płatności — ta integracja jest następnym krokiem.

**7. „Jedno konto wykupi wszystkie terminy?”** Najwyżej 5 nadchodzących PENDING/PAID z końcem w przyszłości, w tym 2 nieopłacone; limit jest pod blokadą użytkownika, także dla zakupów na różnych obiektach. Wiele kont nadal może go obejść; następny krok to ograniczenie zwrotu do 24 h przed startem i ochrona przed nadużyciami.

**8. „Jak zabezpieczona jest komunikacja z zamkiem?”** W MVP sekret urządzenia leży w `device_secrets` z włączonym RLS i bez polityk dostępu dla klientów; sprawdza go baza, a symulator przekazuje przez serwer Next. Docelowo klucz per urządzenie, AES-128 komend i HMAC-SHA256 z nonce oraz znacznikiem czasu przeciw replay — to projekt, bez fizycznej integracji.

**9. „Basen za 60 zł/h w całości?”** Tak, to uproszczenie MVP: cały obiekt STAFFED dla najwyżej 6 osób, z ratownikami i kodem do okazania obsłudze, bez samoobsługowej ścieżki zamków. Tory jako osobne zasoby to następny krok; testy sprawdzają cenę, pojemność i brak otwierania innych obiektów kodem basenu.

**10. „5 vs 40 obiektów?”** Kolizje i lockout serializujemy per obiekt (advisory lock, GiST); limit zakupów dodatkowo per użytkownik, więc nie ma jednej globalnej blokady rezerwacji. Nie mamy pomiaru dla 40 obiektów: plan to wygaszanie w cronie i Realtime zamiast pollingu oraz pomiary API producenta zamków i obciążenia dyspozytorów; ewentualny przelicznik 1 dyspozytor na około 2 obiekty bez automatyki jest założeniem organizacyjnym, nie wynikiem testu, stąd światło, alerty i raport.

**11. „Po co MCP?”** To dodatek: asystent kupuje jako zalogowany mieszkaniec przez RLS, bez service role, wyłącznie z salda. Wymaga aktualnej wyceny z tej sesji i potwierdzenia dokładnej kwoty; domyślny limit transakcji to 300 zł, ustawiany konfiguracją serwera.

**12. „Co gdy zamek nie ma połączenia?”** Powstaje alert offline, zdalne otwarcie jest odrzucone; można wydać kod serwisowy (domyślnie 30 min) albo wysłać obsługę z kluczem. Symulator nadal sprawdza kody, ale nie dowodzi działania fizycznego zamka offline; docelowo kody trzeba wgrywać wcześniej i synchronizować unieważnienia.

**13. „Co wygenerowało AI i gdzie się myliło?”** Migracje, RPC, RLS, seed, testy i ekrany; sprawdzaliśmy je testami i próbami całego przepływu. [AI_LOG.md](AI_LOG.md) opisuje też błędy znalezione zewnętrzną oceną i nocnym przeglądem bezpieczeństwa: puste potwierdzenia Expo Web, brak przełącznika płatności demo, wyścig limitu i retencję zależną od zegara demo.

**Dwie osoby na jeden slot?** Blokada per obiekt serializuje operacje, a EXCLUDE GiST na zakresach wyklucza nakładanie aktywnych wpisów. Przegrany dostaje „Termin właśnie zajęty”; PENDING blokuje slot na 15 min i nie ma kodu przed płatnością.

**Czy lockout odcina gracza?** Wszystkie PIN-y czekają, ale ważny QR BOOKING/SERIES/SERVICE przechodzi pełną walidację czasu, opłacenia, ścieżki i unieważnienia. Liczymy próby wyłącznie z ostatnich 10 min do `app_now()`; próby odrzucone w lockoucie mogą go podtrzymać, przyszłe zdarzenia po cofnięciu zegara nie blokują.

**Jak działa retencja?** Dzienny cron anonimizuje zdarzenia po 12 mies. i usuwa przeczytane powiadomienia po 90 dniach; audit log po 24 mies. usuwa tylko wywołanie systemowe bez użytkownika. Wiek liczymy od prawdziwego `recorded_at` i `now()`, więc zegar demo nie przyspiesza usuwania śladów; każde uruchomienie zapisuje wynik w audit logu.

Podstawa odpowiedzi: [CLAUDE.md](../CLAUDE.md), [decyzje projektowe](DECISIONS.md), [dziennik AI](AI_LOG.md).
