import { warsawLocalToDate } from '../../../packages/shared/src/time.js';

export const TIME_ZONE = 'Europe/Warsaw';

export function localInstant(date: string, hour: number): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Podaj datę w formacie RRRR-MM-DD.');
  if (!Number.isInteger(hour) || hour < 0 || hour > 23)
    throw new Error('Podaj pełną godzinę od 0 do 23.');
  const local = `${date}T${String(hour).padStart(2, '0')}:00`;
  const instant = warsawLocalToDate(local);
  const format = (value: number) =>
    new Intl.DateTimeFormat('sv-SE', {
      timeZone: TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .format(new Date(value))
      .replace(' ', 'T');
  if ([-3_600_000, 3_600_000].some((delta) => format(instant.getTime() + delta) === local)) {
    throw new Error(
      'Podana godzina jest dwuznaczna w Europe/Warsaw (zmiana czasu). Wybierz inną godzinę.',
    );
  }
  return instant;
}

export function nextDate(date: string): string {
  localInstant(date, 12);
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function bookingWindow(date: string, hour: number, hours: number) {
  if (!Number.isInteger(hours) || hours < 1 || hours > 3)
    throw new Error('Rezerwacja trwa od 1 do 3 pełnych godzin.');
  const start = localInstant(date, hour);
  return {
    start: start.toISOString(),
    end: new Date(start.getTime() + hours * 3_600_000).toISOString(),
  };
}

export function findFacility<T extends { id: string; name: string }>(
  facilities: T[],
  query: string,
): T {
  const normalized = query.trim().toLocaleLowerCase('pl-PL');
  if (!normalized) throw new Error('Podaj nazwę lub id obiektu.');
  const byId = facilities.find((f) => f.id.toLowerCase() === normalized);
  if (byId) return byId;
  const exactNames = facilities.filter((f) => f.name.toLocaleLowerCase('pl-PL') === normalized);
  const matches = exactNames.length
    ? exactNames
    : facilities.filter((f) => f.name.toLocaleLowerCase('pl-PL').includes(normalized));
  const found = matches[0];
  if (matches.length === 1 && found) return found;
  if (matches.length > 1)
    throw new Error(
      `Nazwa jest niejednoznaczna. Wybierz obiekt: ${matches.map((f) => `${f.name} (${f.id})`).join('; ')}.`,
    );
  throw new Error('Nie znaleziono obiektu. Użyj list_facilities, aby wybrać nazwę lub id.');
}

export function checkPurchase(amount: number, confirmed: number, max: number) {
  if (!Number.isFinite(confirmed) || confirmed !== amount) {
    throw new Error(
      'Najpierw pokaż użytkownikowi wycenę z quote_booking i uzyskaj zgodę na dokładną kwotę confirm_amount_pln.',
    );
  }
  if (amount > max)
    throw new Error(
      `Kwota ${amount} zł przekracza limit jednej transakcji ${max} zł (MOSIR_MCP_MAX_PLN).`,
    );
}

export function readConfig(env: NodeJS.ProcessEnv) {
  const required = (name: string) => {
    const value = env[name];
    if (!value?.trim()) throw new Error(`Brak zmiennej ${name}. Sprawdź konfigurację serwera MCP.`);
    return value;
  };
  const url = required('MOSIR_SUPABASE_URL');
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('MOSIR_SUPABASE_URL musi być poprawnym adresem HTTPS.');
  }
  if (
    parsed.protocol !== 'https:' &&
    !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))
  ) {
    throw new Error('MOSIR_SUPABASE_URL wymaga HTTPS (HTTP tylko dla lokalnej bazy).');
  }
  const key = required('MOSIR_SUPABASE_ANON_KEY');
  let anon = key.startsWith('sb_publishable_');
  if (!anon) {
    try {
      anon =
        JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role === 'anon';
    } catch {
      /* Invalid key; report without its value. */
    }
  }
  if (!anon)
    throw new Error(
      'MOSIR_SUPABASE_ANON_KEY musi być kluczem anon lub publishable. Klucze uprzywilejowane są zabronione.',
    );
  const email = required('MOSIR_EMAIL');
  const password = required('MOSIR_PASSWORD');
  const maxPln = Number(env.MOSIR_MCP_MAX_PLN ?? '300');
  if (!Number.isFinite(maxPln) || maxPln <= 0 || Math.round(maxPln * 100) / 100 !== maxPln) {
    throw new Error(
      'MOSIR_MCP_MAX_PLN musi być dodatnią kwotą z najwyżej dwoma miejscami po przecinku.',
    );
  }
  return { url, key, email, password, maxPln };
}

export function formatTime(iso: string) {
  return new Intl.DateTimeFormat('pl-PL', {
    timeZone: TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(iso));
}

/**
 * Rejestracja dynamiczna jest otwarta, więc bez listy dozwolonych adresów ktoś mógłby zarejestrować klienta
 * z własnym adresem powrotu, podesłać mieszkańcowi link logowania i przejąć kod (zakupy z jego salda).
 * Dopuszczamy tylko callbacki Claude (web, telefon) oraz lokalne (Claude Desktop, Claude Code).
 */
const ALLOWED_REDIRECT_HOSTS = new Set(['claude.ai', 'claude.com']);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isAllowedRedirect(uri: string): boolean {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol === 'https:' && ALLOWED_REDIRECT_HOSTS.has(host)) return true;
  return (url.protocol === 'http:' || url.protocol === 'https:') && LOCAL_HOSTS.has(host);
}
