import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createClient } from '@supabase/supabase-js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const cloud = process.argv.includes('--cloud');
let env;
if (cloud) {
  const file = parseEnv(
    await readFile(new URL('../../mobile/.env.local', import.meta.url), 'utf8'),
  );
  env = {
    MOSIR_SUPABASE_URL: file.EXPO_PUBLIC_SUPABASE_URL,
    MOSIR_SUPABASE_ANON_KEY: file.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  };
} else {
  let local;
  try {
    local = JSON.parse(
      execFileSync('supabase', ['status', '-o', 'json'], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    );
  } catch {
    throw new Error(
      'Nie można odczytać lokalnej konfiguracji. Uruchom pnpm db:start i pnpm db:reset.',
    );
  }
  env = { MOSIR_SUPABASE_URL: local.API_URL, MOSIR_SUPABASE_ANON_KEY: local.ANON_KEY };
}
assert.ok(
  env.MOSIR_SUPABASE_URL && env.MOSIR_SUPABASE_ANON_KEY,
  'Brak URL lub klucza anon w konfiguracji testu.',
);
env.MOSIR_EMAIL = 'jan@demo.pl';
env.MOSIR_PASSWORD = process.env.MOSIR_PASSWORD ?? 'demo1234';
env.MOSIR_MCP_MAX_PLN = '300';

// Only anon + Jan's session, even in the smoke script. Read the actual demo clock.
const db = createClient(env.MOSIR_SUPABASE_URL, env.MOSIR_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const auth = await db.auth.signInWithPassword({
  email: env.MOSIR_EMAIL,
  password: env.MOSIR_PASSWORD,
});
assert.equal(auth.error, null, 'Logowanie Jana nie powiodło się.');
const now = await db.rpc('app_now');
assert.equal(now.error, null, 'Nie udało się odczytać zegara demo.');

const client = new Client({ name: 'mosir-smoke', version: '0.1.0' });
const transport = new StdioClientTransport({
  command: 'pnpm',
  args: ['--silent', '--filter', '@mosir/mcp', 'start'],
  cwd: root,
  env,
  stderr: 'pipe',
});
// Never echo subprocess output: it may contain third-party diagnostics.
transport.stderr?.on('data', () => {});
let entryId;
let balanceBefore;
const call = async (name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  if (name === 'book_and_pay' && result.structuredContent?.entry_id)
    entryId = result.structuredContent.entry_id;
  assert.ok(
    !result.isError,
    `${name}: ${result.content
      ?.filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join(' ')}`,
  );
  assert.ok(result.structuredContent, `${name} nie zwróciło structuredContent.`);
  return result.structuredContent;
};

try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 7);
  const buy = tools.find((tool) => tool.name === 'book_and_pay');
  assert.equal(buy.annotations.destructiveHint, true);
  assert.equal(buy.annotations.idempotentHint, false);

  const { facilities } = await call('list_facilities');
  assert.equal(facilities.length, 5);
  const facility = facilities.find((item) => item.name.includes('Husarska'));
  assert.ok(facility);
  balanceBefore = (await call('get_wallet')).balance_pln;
  if (!cloud) assert.equal(balanceBefore, 1000, 'Po resecie seed powinien dać Janowi 1000 zł.');

  const dateParts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const base = new Date(now.data);
  let slot;
  let date;
  for (let day = 1; day <= 7 && !slot; day++) {
    date = dateParts.format(new Date(base.getTime() + day * 86_400_000));
    const result = await call('find_free_slots', {
      facility: 'husarska',
      date,
      from_hour: 16,
      to_hour: 22,
    });
    slot = result.slots[0];
  }
  assert.ok(slot, 'Nie znaleziono wolnego slotu w ciągu tygodnia.');
  const startHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Warsaw',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(slot.slot_start)),
  );
  const booking = { facility: facility.id, date, start_hour: startHour, hours: 1, people: 10 };

  // No quote and wrong amount must both leave the account untouched.
  const missingQuote = await client.callTool({
    name: 'book_and_pay',
    arguments: { ...booking, confirm_amount_pln: facility.price_per_hour_pln },
  });
  assert.equal(missingQuote.isError, true);
  const quote = await call('quote_booking', booking);
  assert.equal(quote.balance_before_pln, balanceBefore);
  const rejected = await client.callTool({
    name: 'book_and_pay',
    arguments: { ...booking, confirm_amount_pln: quote.amount_pln + 1 },
  });
  assert.equal(rejected.isError, true);
  assert.equal((await call('get_wallet')).balance_pln, balanceBefore);

  const paid = await call('book_and_pay', { ...booking, confirm_amount_pln: quote.amount_pln });
  entryId = paid.entry_id;
  assert.ok(entryId);
  assert.equal(paid.status, 'PAID');
  assert.match(paid.credential?.pin ?? '', /^\d{6}$/);
  assert.equal(paid.balance_pln, balanceBefore - quote.amount_pln);
  assert.equal((await call('get_wallet')).balance_pln, balanceBefore - quote.amount_pln);
  const mine = await call('my_reservations');
  const reservation = mine.reservations.find((entry) => entry.entry_id === entryId);
  assert.equal(reservation?.status, 'PAID');
  assert.equal(reservation?.credential?.pin, paid.credential.pin);

  const cancelled = await call('cancel_booking', { entry_id: entryId });
  assert.equal(cancelled.status, 'CANCELLED');
  assert.equal(cancelled.balance_pln, balanceBefore);
  const cancelledId = entryId;
  entryId = undefined;
  assert.equal((await call('get_wallet')).balance_pln, balanceBefore);
  const after = await call('my_reservations');
  const entry = after.reservations.find((item) => item.entry_id === cancelledId);
  assert.equal(entry?.status, 'CANCELLED');
  assert.equal(entry?.credential, null);
  const freed = await call('find_free_slots', { facility: facility.id, date });
  assert.ok(
    freed.slots.some((item) => item.slot_start === slot.slot_start),
    'Slot nie wrócił do puli.',
  );
  console.log(
    `MCP smoke ${cloud ? 'Cloud' : 'local'} OK: 7 narzędzi, zakup, PIN, anulowanie, zwrot pełnej kwoty, wolny slot.`,
  );
} finally {
  try {
    if (entryId) {
      const cleanup = await call('cancel_booking', { entry_id: entryId });
      assert.equal(cleanup.balance_pln, balanceBefore, 'Sprzątanie nie przywróciło salda.');
      console.log('Rezerwacja testowa anulowana; saldo przywrócone.');
    }
  } finally {
    await client.close();
    db.auth.stopAutoRefresh();
  }
}
