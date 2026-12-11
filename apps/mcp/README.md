# Asystent rezerwacji MCP

Serwer stdio dla Claude Code, Claude Desktop i innych klientów MCP. Mieszkaniec wybiera obiekt i termin w rozmowie, ogląda wycenę, potwierdza kwotę, a asystent rezerwuje cały obiekt i płaci z salda. Korzysta z oficjalnego `@modelcontextprotocol/sdk` i tych samych RPC co aplikacja mobilna.

## Uruchomienie

Wymagane: Node.js 22.15+ i pnpm w PATH, zainstalowane zależności (`pnpm install`) oraz konto mieszkańca. Z katalogu głównego repo:

```sh
export MOSIR_SUPABASE_URL='https://<project-ref>.supabase.co'
export MOSIR_SUPABASE_ANON_KEY='<anon lub publishable key>'
export MOSIR_EMAIL='jan@demo.pl'
export MOSIR_PASSWORD='<hasło konta>'
export MOSIR_MCP_MAX_PLN='300'
pnpm --filter @mosir/mcp start
```

Zmienne należy przekazać w środowisku procesu; serwer nie czyta automatycznie plików `.env`. Brak wymaganej zmiennej kończy start czytelnym komunikatem, bez wypisywania jej wartości. `MOSIR_MCP_MAX_PLN` jest opcjonalny (domyślnie 300 zł); musi być dodatnią kwotą z maksymalnie dwoma miejscami po przecinku.

Start kompiluje TypeScript przez istniejący `tsc`, a następnie uruchamia serwer. Nie wymaga `tsx` ani dodatkowego runtime. Helpery czasu z `packages/shared` są kompilowane razem z pakietem; typ `Database` pochodzi z `@mosir/shared`. W integracjach MCP użyj `pnpm --silent`, aby komunikaty pnpm nie trafiały do strumienia JSON-RPC. Sam serwer rezerwuje stdout wyłącznie dla protokołu, diagnostykę kieruje na stderr.

## Zdalnie: Claude w przeglądarce i na telefonie (każdy mieszkaniec swoim kontem)

Wdrożony serwer: **https://mcp-production-babb3c3a.up.railway.app/mcp** (Railway, serwis `mcp`).

1. claude.ai → Ustawienia → Konektory → „Dodaj własny konektor”: nazwa `MosirManager`, adres powyżej.
2. „Połącz” otwiera stronę logowania MosirManager: e-mail i hasło własnego konta (np. `jan@demo.pl`).
3. Konektor jest przypięty do konta Claude, więc działa też w aplikacji Claude na telefonie (włącz go w rozmowie).

Serwer (`src/remote.ts`, Streamable HTTP) sam prowadzi OAuth 2.1: dynamiczna rejestracja klienta, PKCE, kody
5 min, tokeny 1 h z odświeżaniem. Po zalogowaniu działa jako ten mieszkaniec: klucz anon + jego sesja Supabase,
RLS, nigdy service role; te same narzędzia i limit `MOSIR_MCP_MAX_PLN` co wersja lokalna. Stan logowań jest w pamięci
procesu – po restarcie trzeba połączyć się ponownie (następny krok: trwałe sesje albo serwer OAuth Supabase).

Zabezpieczenia: rejestracja klienta przyjmuje tylko adresy powrotu Claude (`https://claude.ai`, `https://claude.com`)
i lokalne (`localhost`, dla Claude Desktop i Claude Code); strona logowania pokazuje host, do którego wróci kod.
`/login`: 5 prób na jedno logowanie, 20 nieudanych na IP w 15 min, ten sam komunikat dla złego hasła i zablokowanego
konta. Rejestrację, autoryzację i token limituje router SDK.

Uruchomienie: `MOSIR_SUPABASE_URL`, `MOSIR_SUPABASE_ANON_KEY`, `MOSIR_MCP_PUBLIC_URL` (publiczny adres HTTPS),
opcjonalnie `MOSIR_MCP_MAX_PLN` i `PORT`, potem `pnpm --filter @mosir/mcp start:remote`.

## Claude Code

Uruchom w katalogu repo po ustawieniu zmiennych powyżej:

```sh
claude mcp add mosir \
  --env MOSIR_SUPABASE_URL="$MOSIR_SUPABASE_URL" \
  --env MOSIR_SUPABASE_ANON_KEY="$MOSIR_SUPABASE_ANON_KEY" \
  --env MOSIR_EMAIL="$MOSIR_EMAIL" \
  --env MOSIR_PASSWORD="$MOSIR_PASSWORD" \
  --env MOSIR_MCP_MAX_PLN=300 \
  -- pnpm --silent --filter @mosir/mcp start
```

Zapisuj konfigurację lokalnie, poza repo; zawiera hasło konta. Gdy klient startuje poza repo, dodaj do argumentów pnpm `--dir /pełna/ścieżka/MosirManager` przed `--filter`.

## Claude Desktop

Przykład wpisu `mcpServers` w lokalnej konfiguracji Desktop. Zastąp ścieżki i wartości; Desktop musi widzieć pnpm i Node w PATH (można podać pełną ścieżkę do pnpm).

```json
{
  "mcpServers": {
    "mosir": {
      "command": "pnpm",
      "args": [
        "--silent",
        "--dir",
        "/pełna/ścieżka/MosirManager",
        "--filter",
        "@mosir/mcp",
        "start"
      ],
      "env": {
        "MOSIR_SUPABASE_URL": "https://<project-ref>.supabase.co",
        "MOSIR_SUPABASE_ANON_KEY": "<anon lub publishable key>",
        "MOSIR_EMAIL": "jan@demo.pl",
        "MOSIR_PASSWORD": "<hasło konta>",
        "MOSIR_MCP_MAX_PLN": "300"
      }
    }
  }
}
```

## Narzędzia

Każde narzędzie zwraca tekst dla asystenta oraz `structuredContent`. Błędy operacji mają `isError: true` i czytelny komunikat, w tym polskie komunikaty reguł biznesowych z RPC.

| Narzędzie                                                  | Zastosowanie                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `list_facilities`                                          | Nazwa/id, typ, cena/h całego obiektu, pojemność i tryb wejścia. `STAFFED` oznacza „wejście z obsługą”.                               |
| `find_free_slots(facility, date, from_hour?, to_hour?)`    | Wolne sloty 60 min w lokalnej dacie `RRRR-MM-DD`. Zakres godzin domyślnie `[0,24)`; końcowa godzina jest wyłączna.                   |
| `get_wallet`                                               | Saldo i pięć ostatnich wpłat, płatności lub zwrotów.                                                                                 |
| `quote_booking(facility, date, start_hour, hours, people)` | Dostępność całych 1–3 h, cena, saldo przed/po i limit; bez tworzenia rezerwacji.                                                     |
| `book_and_pay(..., confirm_amount_pln)`                    | Tworzy rezerwację i płaci wyłącznie z portfela. Wymaga aktualnej wyceny i potwierdzonej kwoty. Zwraca ID, PIN, ważność kodu i saldo. |
| `my_reservations`                                          | Najbliższe 25 i ostatnie 25 rezerwacji ze statusem, terminem i PIN-em opłaconych. Wynik wskazuje, czy dalsze wpisy pominięto.        |
| `cancel_booking(entry_id)`                                 | Anuluje rezerwację, unieważnia kod i zwraca płatność z portfela na saldo.                                                            |

Obiekt można wskazać przez id, pełną nazwę lub fragment bez rozróżniania wielkości liter. Niejednoznaczna nazwa zwraca listę nazw i id do wyboru. Wszystkie terminy są w `Europe/Warsaw`, niezależnie od strefy komputera. Godzina nieistniejąca lub dwuznaczna przy zmianie czasu jest odrzucana; długość jest liczona w rzeczywistych godzinach.

## Bezpieczeństwo i płatności

- Serwer loguje się jako mieszkaniec z rolą `user`. Używa wyłącznie klucza anon/publishable i sesji użytkownika; odrzuca service role i klucze secret. Sesja jest tylko w pamięci, z automatycznym odświeżaniem. Cloud wymaga HTTPS; HTTP dozwolone tylko dla lokalnej bazy.
- Odczyty podlegają RLS, a zapisy przechodzą przez istniejące RPC. Baza rozstrzyga kolizje, czas szkoły, horyzont 21 dni, pojemność, stan salda i ważność kodu.
- Asystent powinien pokazać wycenę i uzyskać zgodę na konkretną kwotę. Serwer wymaga wywołania `quote_booking` dla tych samych parametrów w tej samej sesji w ciągu 5 minut. `confirm_amount_pln` musi dokładnie równać się tej wycenie oraz cenie zwróconej przez bazę. Wycena nie blokuje slotu. Kwota potwierdzenia nie jest kryptograficznym dowodem zgody człowieka — klient MCP odpowiada za pokazanie jej użytkownikowi i zgodę na narzędzie.
- Limit jednej transakcji wynosi domyślnie 300 zł. Nie jest limitem dziennym. MCP nie udostępnia doładowania portfela ani płatności kartą.
- Błąd płatności powoduje próbę anulowania rezerwacji i zwolnienia slotu. Jeżeli anulowania nie da się potwierdzić, wynik zawiera `entry_id` i `cleanup_required`; sprawdź stan i użyj `cancel_booking`. Po sukcesie płatności błąd odczytu biletu nie zmienia wyniku zakupu; bilet i saldo można pobrać ponownie narzędziami odczytu.
- `book_and_pay` i `cancel_booking` mają adnotacje operacji zmieniających dane. Zakup jest nieidempotentny: po przerwanym połączeniu najpierw sprawdź `my_reservations`, zamiast ponawiać zakup. Anulowanie uruchamia automatyczny zwrot z bazy i unieważnia PIN.
- PIN i operacje portfela są prywatnymi danymi użytkownika przekazywanymi klientowi AI. Nie udostępniaj konfiguracji konta i sesji innym osobom.

## Rozmowa demo

> Mieszkaniec: Zarezerwuj mi Orlik Husarska we wtorek 19–20 dla 10 osób i zapłać z salda.
>
> Asystent ustala konkretną datę wtorku, wywołuje `list_facilities`, `find_free_slots` i `quote_booking`.
>
> Asystent: Orlik ul. Husarska, wtorek [data] 19:00–20:00, 10 osób. Cena: 80 zł. Saldo 1000 → 920 zł. Potwierdzasz zakup za 80 zł?
>
> Mieszkaniec: Tak, potwierdzam 80 zł.
>
> Asystent wywołuje `book_and_pay` z `confirm_amount_pln: 80`, a następnie pokazuje termin, PIN, jego ważność i saldo. Kod jest ważny od 10 minut przed początkiem do końca rezerwacji.
>
> Mieszkaniec: Anuluj tę rezerwację.
>
> Asystent potwierdza decyzję, wywołuje `cancel_booking` i informuje o zwrocie na saldo.

## Weryfikacja

Z katalogu głównego:

```sh
pnpm typecheck
pnpm lint
pnpm test:unit
pnpm db:reset
pnpm --filter @mosir/mcp smoke
pnpm --filter @mosir/mcp smoke --cloud
```

Testy jednostkowe obejmują zmianę czasu, daty i godziny, dopasowanie obiektu, potwierdzenie kwoty, limit, konfigurację i błędy transakcji przez protokół MCP. Smoke używa `Client` i `StdioClientTransport` SDK, uruchamia serwer jako `jan@demo.pl`, sprawdza siedem narzędzi, odrzucenie zakupu bez wyceny/z błędną kwotą, zakup, PIN, listę rezerwacji, anulowanie, pełny zwrot i powrót slotu do puli.

Lokalny test pobiera wyłącznie URL i anon key z `supabase status -o json`; po `db:reset` oczekuje salda Jana 1000 zł. `--cloud` czyta URL i klucz anon z ignorowanego `apps/mobile/.env.local`, bez ich wypisywania. Hasło demo to `demo1234`; można przekazać inne przez `MOSIR_PASSWORD`. Test przywraca saldo i nie pozostawia aktywnej rezerwacji ani kodu. Historia anulowania oraz para operacji płatność/zwrot pozostają zgodnie z modelem księgi i RLS.
