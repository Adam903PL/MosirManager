# MosirManager

System, przez który MOSiR Lublin po lekcjach udostępnia mieszkańcom szkolne obiekty sportowe (Orliki, sale, basen).
Mieszkaniec rezerwuje cały obiekt na godzinę, płaci (mock), dostaje kod PIN/QR i wchodzi bez recepcji przez symulowane zamki.
Szkoła zarządza swoim czasem, MOSiR jest operatorem i dyspozytorem.

Projekt na hackathon „Sport po dzwonku” (MOSiR Lublin × Techni Schools, 10–11.12.2026).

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

## Dokumenty

- [`docs/SPEECH.md`](docs/SPEECH.md) – polski speech, plan demo i pytania jury
- [`CLAUDE.md`](CLAUDE.md) – pełny kontekst projektu i plan (czytany też przez agentów AI)
- `docs/DECISIONS.md` – decyzje projektowe *(w przygotowaniu)*
- `docs/AI_LOG.md` – co wygenerowało AI, jak sprawdziliśmy, gdzie się myliło *(w przygotowaniu)*
