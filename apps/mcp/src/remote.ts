/**
 * Zdalny asystent MCP (Streamable HTTP) dla Claude w przeglądarce i w aplikacji na telefon.
 * Każdy mieszkaniec łączy się własnym kontem: serwer prowadzi logowanie OAuth 2.1 (PKCE, dynamiczna rejestracja
 * klienta), a po zalogowaniu działa jako ten mieszkaniec – klucz anon + jego sesja Supabase, RLS, nigdy service role.
 * Stan (klienci, kody, tokeny, sesje) jest w pamięci procesu: restart wymaga ponownego połączenia w Claude.
 */
import { randomBytes, randomUUID } from 'node:crypto';
import express, { type Request, type Response } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@mosir/shared';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import {
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthRouter,
} from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidTokenError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type {
  OAuthClientInformationFull,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { isAllowedRedirect } from './logic.js';
import { createServer, type QuoteStore } from './server.js';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Brak zmiennej ${name}. Sprawdź konfigurację zdalnego serwera MCP.`);
  return value;
}

const SUPABASE_URL = required('MOSIR_SUPABASE_URL');
const SUPABASE_KEY = required('MOSIR_SUPABASE_ANON_KEY');
const PUBLIC_URL = new URL(required('MOSIR_MCP_PUBLIC_URL'));
const MCP_URL = new URL('/mcp', PUBLIC_URL);
const MAX_PLN = Number(process.env.MOSIR_MCP_MAX_PLN ?? '300');
if (!Number.isFinite(MAX_PLN) || MAX_PLN <= 0) {
  throw new Error('MOSIR_MCP_MAX_PLN musi być dodatnią kwotą.');
}

const ACCESS_TTL_S = 3600;
const CODE_TTL_MS = 5 * 60 * 1000;
const LOGIN_TTL_MS = 10 * 60 * 1000;
// Limity /login (rejestrację, autoryzację i token ogranicza już router SDK).
const MAX_TRIES_PER_LOGIN = 5;
const IP_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 20;
const token = () => randomBytes(32).toString('base64url');

type Resident = {
  userId: string;
  email: string;
  db: SupabaseClient<Database>;
  quotes: QuoteStore;
};

const clients = new Map<string, OAuthClientInformationFull>();
const pendingLogins = new Map<
  string,
  { client: OAuthClientInformationFull; params: AuthorizationParams; at: number; tries: number }
>();
const failuresByIp = new Map<string, { count: number; since: number }>();

function ipLimited(ip: string): boolean {
  const entry = failuresByIp.get(ip);
  return !!entry && Date.now() - entry.since < IP_WINDOW_MS && entry.count >= MAX_FAILS_PER_IP;
}

function recordFailure(ip: string) {
  const entry = failuresByIp.get(ip);
  if (!entry || Date.now() - entry.since >= IP_WINDOW_MS) {
    failuresByIp.set(ip, { count: 1, since: Date.now() });
  } else {
    entry.count += 1;
  }
}

function forgiveFailure(ip: string) {
  const entry = failuresByIp.get(ip);
  if (entry && entry.count > 0) entry.count -= 1;
}
const codes = new Map<
  string,
  { clientId: string; params: AuthorizationParams; userId: string; at: number }
>();
const accessTokens = new Map<string, { clientId: string; userId: string; expiresAt: number }>();
const refreshTokens = new Map<string, { clientId: string; userId: string }>();
const residents = new Map<string, Resident>();

const clientsStore: OAuthRegisteredClientsStore = {
  getClient: (clientId) => clients.get(clientId),
  registerClient: (client) => {
    const rejected = client.redirect_uris.find((uri) => !isAllowedRedirect(uri));
    if (rejected !== undefined || client.redirect_uris.length === 0) {
      throw new InvalidClientMetadataError(
        'Dozwolone są tylko adresy powrotu Claude (claude.ai, claude.com) i lokalne (localhost).',
      );
    }
    const full: OAuthClientInformationFull = {
      ...client,
      client_id: randomUUID(),
      client_id_issued_at: Math.floor(Date.now() / 1000),
    };
    clients.set(full.client_id, full);
    return full;
  },
};

function issueTokens(clientId: string, userId: string): OAuthTokens {
  const access = token();
  const refresh = token();
  accessTokens.set(access, {
    clientId,
    userId,
    expiresAt: Math.floor(Date.now() / 1000) + ACCESS_TTL_S,
  });
  refreshTokens.set(refresh, { clientId, userId });
  return {
    access_token: access,
    token_type: 'bearer',
    expires_in: ACCESS_TTL_S,
    refresh_token: refresh,
    scope: 'mosir',
  };
}

const provider: OAuthServerProvider = {
  get clientsStore() {
    return clientsStore;
  },
  async authorize(client, params, res) {
    const id = token();
    pendingLogins.set(id, { client, params, at: Date.now(), tries: 0 });
    res
      .status(200)
      .type('html')
      .send(loginPage(id, new URL(params.redirectUri).host, null));
  },
  async challengeForAuthorizationCode(_client, code) {
    const entry = codes.get(code);
    if (!entry) throw new InvalidGrantError('Kod logowania wygasł albo był już użyty.');
    return entry.params.codeChallenge;
  },
  async exchangeAuthorizationCode(client, code) {
    const entry = codes.get(code);
    codes.delete(code);
    if (!entry || entry.clientId !== client.client_id || Date.now() - entry.at > CODE_TTL_MS) {
      throw new InvalidGrantError('Kod logowania wygasł albo był już użyty.');
    }
    return issueTokens(client.client_id, entry.userId);
  },
  async exchangeRefreshToken(client, refresh) {
    const entry = refreshTokens.get(refresh);
    if (!entry || entry.clientId !== client.client_id || !residents.has(entry.userId)) {
      throw new InvalidGrantError('Sesja wygasła – połącz się ponownie.');
    }
    refreshTokens.delete(refresh);
    return issueTokens(client.client_id, entry.userId);
  },
  async verifyAccessToken(accessToken): Promise<AuthInfo> {
    const entry = accessTokens.get(accessToken);
    if (!entry || entry.expiresAt < Date.now() / 1000 || !residents.has(entry.userId)) {
      throw new InvalidTokenError('Token wygasł – połącz się ponownie.');
    }
    return {
      token: accessToken,
      clientId: entry.clientId,
      scopes: ['mosir'],
      expiresAt: entry.expiresAt,
      resource: MCP_URL,
      extra: { userId: entry.userId },
    };
  },
};

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

function loginPage(id: string, redirectHost: string, error: string | null): string {
  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Połącz z MosirManager</title>
<style>
body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#f1efe8;color:#14332b;display:grid;place-items:center;min-height:100vh}
main{width:min(420px,92vw);background:#fff;border-radius:24px;box-shadow:0 10px 40px #0001;overflow:hidden}
header{background:#0b2e2a;color:#fff;padding:24px}
header p{margin:0;color:#d9f26b;font:700 12px/1 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase}
header h1{margin:10px 0 0;font-size:24px}
form{padding:24px;display:grid;gap:14px}
label{font-weight:600;font-size:14px;display:grid;gap:6px}
input{font-size:16px;padding:12px 14px;border:1px solid #cfd8d2;border-radius:12px}
button{font-size:16px;font-weight:700;padding:14px;border:0;border-radius:999px;background:#1d5c46;color:#fff}
.note{font-size:13px;color:#4d6a60;line-height:1.5;margin:0}
.err{background:#fde3df;color:#8f2a1c;padding:10px 12px;border-radius:12px;font-size:14px}
</style></head><body><main>
<header><p>MosirManager / Lublin</p><h1>Połącz asystenta z kontem</h1></header>
<form method="post" action="/login">
<p class="note">Asystent Claude będzie mógł sprawdzać terminy, Twoje saldo i rezerwacje oraz kupować z salda (jednorazowo najwyżej ${MAX_PLN} zł), zawsze po Twoim potwierdzeniu kwoty.</p>
${error ? `<div class="err">${escapeHtml(error)}</div>` : ''}
<input type="hidden" name="id" value="${escapeHtml(id)}">
<label>E-mail<input name="email" type="email" autocomplete="username" required></label>
<label>Hasło<input name="password" type="password" autocomplete="current-password" required></label>
<button type="submit">Zaloguj i połącz</button>
<p class="note">Po zalogowaniu wrócisz do: <strong>${escapeHtml(redirectHost)}</strong>. Jeśli to nie jest Claude, przerwij.</p>
<p class="note">Hasło trafia tylko do logowania MosirManager; asystent działa z uprawnieniami Twojego konta.</p>
</form></main></body></html>`;
}

const app = express();
app.set('trust proxy', 1);
app.use(
  mcpAuthRouter({
    provider,
    issuerUrl: PUBLIC_URL,
    resourceServerUrl: MCP_URL,
    scopesSupported: ['mosir'],
    resourceName: 'MosirManager – rezerwacje obiektów',
  }),
);

app.post('/login', express.urlencoded({ extended: false }), async (req: Request, res: Response) => {
  const { id, email, password } = req.body as Record<string, string | undefined>;
  const pending = id ? pendingLogins.get(id) : undefined;
  if (!id || !pending || Date.now() - pending.at > LOGIN_TTL_MS) {
    res.status(400).type('text').send('Logowanie wygasło. Wróć do Claude i połącz się ponownie.');
    return;
  }
  const ip = req.ip ?? 'unknown';
  if (ipLimited(ip)) {
    res
      .status(429)
      .type('text')
      .send('Zbyt wiele nieudanych logowań. Spróbuj ponownie za 15 minut.');
    return;
  }
  const redirectHost = new URL(pending.params.redirectUri).host;
  const fail = (status: number, message: string) => {
    if (pending.tries >= MAX_TRIES_PER_LOGIN) {
      pendingLogins.delete(id);
      res.status(429).type('text').send('Zbyt wiele prób. Wróć do Claude i połącz się ponownie.');
      return;
    }
    res
      .status(status)
      .type('html')
      .send(loginPage(id, redirectHost, message));
  };
  if (!email || !password) {
    res
      .status(400)
      .type('html')
      .send(loginPage(id, redirectHost, 'Podaj e-mail i hasło.'));
    return;
  }
  // Próbę liczymy przed await: równoległe żądania nie mogą ominąć limitów. Udane logowanie zwraca ją adresowi IP.
  if (pending.tries >= MAX_TRIES_PER_LOGIN) {
    pendingLogins.delete(id);
    res.status(429).type('text').send('Zbyt wiele prób. Wróć do Claude i połącz się ponownie.');
    return;
  }
  pending.tries += 1;
  recordFailure(ip);
  const db = createClient<Database>(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: true },
  });
  const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error || !data.user) {
    fail(401, 'Nieprawidłowy e-mail lub hasło.');
    return;
  }
  const { data: profile, error: profileError } = await db
    .from('profiles')
    .select('blocked_at')
    .eq('id', data.user.id)
    .maybeSingle();
  if (profileError) {
    await db.auth.signOut({ scope: 'local' });
    console.error('Odczyt profilu przy logowaniu MCP nie powiódł się:', profileError.message);
    res
      .status(503)
      .type('html')
      .send(loginPage(id, redirectHost, 'Nie udało się sprawdzić konta. Spróbuj ponownie.'));
    return;
  }
  if (!profile || profile.blocked_at) {
    // Ten sam komunikat co przy złym haśle: strona nie zdradza, że hasło do zablokowanego konta było poprawne.
    await db.auth.signOut({ scope: 'local' });
    fail(401, 'Nieprawidłowy e-mail lub hasło.');
    return;
  }

  forgiveFailure(ip);
  const previous = residents.get(data.user.id);
  residents.set(data.user.id, {
    userId: data.user.id,
    email: data.user.email ?? email,
    db,
    quotes: previous?.quotes ?? new Map(),
  });
  pendingLogins.delete(id);
  const code = token();
  codes.set(code, {
    clientId: pending.client.client_id,
    params: pending.params,
    userId: data.user.id,
    at: Date.now(),
  });
  const target = new URL(pending.params.redirectUri);
  target.searchParams.set('code', code);
  if (pending.params.state !== undefined) target.searchParams.set('state', pending.params.state);
  res.redirect(target.toString());
});

// Sprzątanie wygasłych logowań, kodów, tokenów i liczników prób.
setInterval(() => {
  const now = Date.now();
  for (const [key, value] of pendingLogins)
    if (now - value.at > LOGIN_TTL_MS) pendingLogins.delete(key);
  for (const [key, value] of codes) if (now - value.at > CODE_TTL_MS) codes.delete(key);
  for (const [key, value] of accessTokens)
    if (value.expiresAt * 1000 < now) accessTokens.delete(key);
  for (const [key, value] of failuresByIp)
    if (now - value.since >= IP_WINDOW_MS) failuresByIp.delete(key);
}, 60_000).unref();

const sessions = new Map<string, { transport: StreamableHTTPServerTransport; userId: string }>();
const bearer = requireBearerAuth({
  verifier: provider,
  resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(MCP_URL),
});

app.post('/mcp', bearer, express.json({ limit: '1mb' }), async (req: Request, res: Response) => {
  const userId = String(req.auth?.extra?.userId ?? '');
  const resident = residents.get(userId);
  if (!resident) {
    res.status(401).json({ error: 'invalid_token', error_description: 'Połącz się ponownie.' });
    return;
  }
  const sessionId = req.header('mcp-session-id');
  const existing = sessionId ? sessions.get(sessionId) : undefined;
  if (existing) {
    if (existing.userId !== userId) {
      res.status(403).json({ error: 'Sesja należy do innego użytkownika.' });
      return;
    }
    await existing.transport.handleRequest(req, res, req.body);
    return;
  }
  if (sessionId || !isInitializeRequest(req.body)) {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Brak aktywnej sesji MCP – zacznij od initialize.' },
      id: null,
    });
    return;
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: randomUUID,
    onsessioninitialized: (id) => {
      sessions.set(id, { transport, userId });
    },
  });
  transport.onclose = () => {
    if (transport.sessionId) sessions.delete(transport.sessionId);
  };
  const server = createServer(resident.db, resident.userId, MAX_PLN, resident.quotes);
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

async function existingSession(req: Request, res: Response) {
  const userId = String(req.auth?.extra?.userId ?? '');
  const sessionId = req.header('mcp-session-id');
  const session = sessionId ? sessions.get(sessionId) : undefined;
  if (!session || session.userId !== userId) {
    res.status(400).type('text').send('Nieznana sesja MCP.');
    return;
  }
  await session.transport.handleRequest(req, res);
}
app.get('/mcp', bearer, existingSession);
app.delete('/mcp', bearer, existingSession);

app.get('/', (_req, res) => {
  res
    .type('text')
    .send(
      `MosirManager – asystent MCP. Dodaj w Claude własny konektor z adresem ${MCP_URL.toString()} i zaloguj się kontem MosirManager.`,
    );
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, '0.0.0.0', () => {
  console.error(
    `MosirManager MCP (HTTP) nasłuchuje na porcie ${port}, adres: ${MCP_URL.toString()}`,
  );
});
