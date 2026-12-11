import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  bookingWindow,
  findFacility,
  checkPurchase,
  readConfig,
  isAllowedRedirect,
} = require('../dist/apps/mcp/src/logic.js');

test('Warsaw time is independent of host timezone, including DST boundaries', () => {
  assert.equal(bookingWindow('2026-12-15', 19, 1).start, '2026-12-15T18:00:00.000Z');
  assert.equal(bookingWindow('2027-03-28', 3, 1).start, '2027-03-28T01:00:00.000Z');
  assert.equal(bookingWindow('2027-03-28', 1, 2).end, '2027-03-28T02:00:00.000Z');
  assert.throws(() => bookingWindow('2027-03-28', 2, 1), /nie istnieje/);
  assert.throws(() => bookingWindow('2027-10-31', 2, 1), /dwuznaczna/);
});

test('date, whole hours and reservation lengths are validated', () => {
  for (const date of ['2026-02-29', '2026-13-01', '2026-04-31', '15.12.2026']) {
    assert.throws(() => bookingWindow(date, 19, 1));
  }
  for (const hour of [-1, 24, 19.5, NaN]) assert.throws(() => bookingWindow('2026-12-15', hour, 1));
  for (const hours of [0, 4, 1.5]) assert.throws(() => bookingWindow('2026-12-15', 19, hours));
});

const facilities = [
  { id: 'a', name: 'Orlik ul. Husarska' },
  { id: 'b', name: 'Orlik nr 2' },
  { id: 'c', name: 'Sala SP A' },
];

test('facility resolution accepts ID, exact name and unique case-insensitive substring', () => {
  assert.equal(findFacility(facilities, 'b').id, 'b');
  assert.equal(findFacility(facilities, ' ORLIK UL. HUSARSKA ').id, 'a');
  assert.equal(findFacility(facilities, 'husarska').id, 'a');
  assert.throws(() => findFacility(facilities, 'orlik'), /Husarska.*nr 2/);
  assert.throws(() => findFacility(facilities, 'tenis'), /Nie znaleziono/);
  assert.throws(() => findFacility(facilities, ' '), /Podaj/);
});

test('identical full facility names remain ambiguous and require an ID', () => {
  const sameNames = [
    { id: 'one', name: 'Sala SP A' },
    { id: 'two', name: 'Sala SP A' },
  ];
  assert.throws(() => findFacility(sameNames, 'sala sp a'), /one.*two/);
  assert.equal(findFacility(sameNames, 'two').id, 'two');
});

test('purchase requires the exact quoted amount, stays within a per-purchase limit', () => {
  assert.doesNotThrow(() => checkPurchase(240, 240, 300));
  assert.doesNotThrow(() => checkPurchase(300, 300, 300));
  for (const amount of [80, 240.001, NaN, Infinity]) {
    assert.throws(() => checkPurchase(240, amount, 300), /Najpierw pokaż użytkownikowi wycenę/);
  }
  assert.throws(() => checkPurchase(360, 360, 300), /limit/);
});

test('startup checks missing environment, forbids privileged keys, validates the limit', () => {
  assert.throws(() => readConfig({}), /MOSIR_SUPABASE_URL/);
  const env = {
    MOSIR_SUPABASE_URL: 'http://127.0.0.1:55321',
    MOSIR_SUPABASE_ANON_KEY: 'sb_publishable_demo',
    MOSIR_EMAIL: 'jan@demo.pl',
    MOSIR_PASSWORD: 'demo1234',
  };
  assert.equal(readConfig(env).maxPln, 300);
  assert.equal(readConfig({ ...env, MOSIR_MCP_MAX_PLN: '80' }).maxPln, 80);
  for (const value of ['0', '-1', 'Infinity', 'abc', '1.001']) {
    assert.throws(() => readConfig({ ...env, MOSIR_MCP_MAX_PLN: value }), /MOSIR_MCP_MAX_PLN/);
  }
  const privileged = `x.${Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url')}.x`;
  assert.throws(() => readConfig({ ...env, MOSIR_SUPABASE_ANON_KEY: privileged }), /anon/);
  assert.throws(() => readConfig({ ...env, MOSIR_SUPABASE_ANON_KEY: 'sb_secret_nope' }), /anon/);
  assert.throws(() => readConfig({ ...env, MOSIR_SUPABASE_URL: 'http://example.com' }), /HTTPS/);
});

test('remote OAuth accepts only Claude and local redirect URIs', () => {
  for (const uri of [
    'https://claude.ai/api/mcp/auth_callback',
    'https://claude.com/api/mcp/auth_callback',
    'http://localhost:33418/callback',
    'http://127.0.0.1:6274/oauth/callback',
  ]) {
    assert.equal(isAllowedRedirect(uri), true, uri);
  }
  for (const uri of [
    'https://evil.example/cb',
    'http://claude.ai/api/mcp/auth_callback',
    'https://claude.ai.evil.example/cb',
    'https://evilclaude.ai/cb',
    'javascript:alert(1)',
    'nie-adres',
  ]) {
    assert.equal(isAllowedRedirect(uri), false, uri);
  }
});
