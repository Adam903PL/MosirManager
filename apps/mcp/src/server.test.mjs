import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';

const require = createRequire(import.meta.url);
const { createServer } = require('../dist/apps/mcp/src/server.js');
const facility = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Orlik ul. Husarska',
  price_per_hour_pln: 80,
  capacity: 30,
  access_mode: 'SELF_SERVICE',
  type: 'orlik',
};
const booking = { facility: 'husarska', date: '2026-12-15', start_hour: 19, hours: 1, people: 10 };
const entryId = '00000000-0000-4000-8000-000000000002';

async function setup(t, options = {}) {
  const calls = [];
  let funds = 1000;
  const db = {
    from(table) {
      const result =
        table === 'facilities'
          ? { data: [facility], error: null }
          : options.ticketError
            ? { data: null, error: { message: 'Błąd odczytu biletu.' } }
            : {
                data: {
                  pin: '123456',
                  valid_from: '2026-12-15T17:50:00Z',
                  valid_to: '2026-12-15T19:00:00Z',
                },
                error: null,
              };
      const query = {
        select() {
          return this;
        },
        order() {
          return this;
        },
        eq() {
          return this;
        },
        is() {
          return this;
        },
        maybeSingle() {
          return this;
        },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
    async rpc(name, args) {
      calls.push({ name, args });
      if (name === 'wallet_balance') return { data: funds, error: null };
      if (name === 'get_availability')
        return {
          data: [{ slot_start: '2026-12-15T18:00:00Z', slot_end: '2026-12-15T19:00:00Z' }],
          error: null,
        };
      if (name === 'create_reservation')
        return {
          data: [
            { entry_id: entryId, payment_id: 'payment', amount_pln: options.createdAmount ?? 80 },
          ],
          error: null,
        };
      if (name === 'pay_reservation') {
        assert.equal(args.p_source, 'WALLET');
        if (options.paymentError)
          return { data: null, error: { message: 'Za mało środków na saldzie.' } };
        funds -= 80;
        return { data: [{ entry_id: entryId, payment_status: 'PAID' }], error: null };
      }
      if (name === 'cancel_reservation') {
        if (options.cancelError) return { data: null, error: { message: 'Brak połączenia.' } };
        funds = 1000;
        return { data: 'CANCELLED', error: null };
      }
      throw new Error(`Unexpected RPC ${name}`);
    },
  };
  const server = createServer(db, 'jan', options.maxPln ?? 300);
  const client = new Client({ name: 'unit', version: '1' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  t.after(async () => {
    await client.close();
    await server.close();
  });
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  return { call, calls };
}

test('purchase without a quote, with wrong confirmation, or above the limit never creates a booking', async (t) => {
  const { call, calls } = await setup(t);
  const buy = () => call('book_and_pay', { ...booking, confirm_amount_pln: 80 });
  assert.equal((await buy()).isError, true);
  await call('quote_booking', booking);
  assert.equal((await call('book_and_pay', { ...booking, confirm_amount_pln: 81 })).isError, true);
  assert.equal(calls.filter((c) => c.name === 'create_reservation').length, 0);
  const limited = await setup(t, { maxPln: 50 });
  await limited.call('quote_booking', booking);
  assert.equal(
    (await limited.call('book_and_pay', { ...booking, confirm_amount_pln: 80 })).isError,
    true,
  );
  assert.equal(limited.calls.filter((c) => c.name === 'create_reservation').length, 0);
});

test('payment failure cancels exactly the created booking, preserving the Polish business error', async (t) => {
  const { call, calls } = await setup(t, { paymentError: true });
  await call('quote_booking', booking);
  const result = await call('book_and_pay', { ...booking, confirm_amount_pln: 80 });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /Za mało środków.*anulowana/s);
  assert.deepEqual(
    calls.filter((c) => c.name === 'cancel_reservation').map((c) => c.args),
    [{ p_entry_id: entryId }],
  );
});

test('a price change after creating the reservation cancels before any payment', async (t) => {
  const { call, calls } = await setup(t, { createdAmount: 120 });
  await call('quote_booking', booking);
  const result = await call('book_and_pay', { ...booking, confirm_amount_pln: 80 });
  assert.equal(result.isError, true);
  assert.equal(calls.filter((c) => c.name === 'pay_reservation').length, 0);
  assert.equal(calls.filter((c) => c.name === 'cancel_reservation').length, 1);
});

test('failed cleanup reports the entry ID and recovery instructions', async (t) => {
  const { call } = await setup(t, { paymentError: true, cancelError: true });
  await call('quote_booking', booking);
  const result = await call('book_and_pay', { ...booking, confirm_amount_pln: 80 });
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.entry_id, entryId);
  assert.equal(result.structuredContent.cleanup_required, true);
  assert.match(result.content[0].text, /cancel_booking/);
});

test('a ticket read failure after a successful payment remains a successful purchase', async (t) => {
  const { call, calls } = await setup(t, { ticketError: true });
  await call('quote_booking', booking);
  const result = await call('book_and_pay', { ...booking, confirm_amount_pln: 80 });
  assert.ok(!result.isError);
  assert.equal(result.structuredContent.status, 'PAID');
  assert.equal(result.structuredContent.entry_id, entryId);
  assert.equal(calls.filter((c) => c.name === 'cancel_reservation').length, 0);
});

test('one quote can be consumed only once even by concurrent purchases', async (t) => {
  const { call, calls } = await setup(t);
  await call('quote_booking', booking);
  const results = await Promise.all([
    call('book_and_pay', { ...booking, confirm_amount_pln: 80 }),
    call('book_and_pay', { ...booking, confirm_amount_pln: 80 }),
  ]);
  assert.equal(results.filter((result) => !result.isError).length, 1);
  assert.equal(calls.filter((c) => c.name === 'create_reservation').length, 1);
  assert.equal(calls.filter((c) => c.name === 'pay_reservation').length, 1);
});
