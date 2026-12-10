#!/usr/bin/env node
// Próba generalna scenariuszy S1, S2, S3, S6, S7 na działającym backendzie (Supabase) i web (Next).
// Idzie tymi samymi drogami co demo: RPC w bazie (także płatność z aplikacji) + route handlery symulatora zamków.
// Konfiguracja: apps/mobile/.env.local (EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY) i REHEARSAL_WEB_URL
// (adres web z symulatorem zamków) albo te same zmienne w środowisku. Klucze nie są nigdzie wypisywane.
// Skrypt zmienia dane (rezerwacje, blokady, zdarzenia), a na końcu sprząta: anuluje swoje rezerwacje,
// zdejmuje swoje blokady, zamyka swoje alerty i cofa zegar demo. Uruchomienie: `pnpm rehearsal`.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'apps/web/package.json'));
const { createClient } = require('@supabase/supabase-js');
const { createServerClient } = require('@supabase/ssr');

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.includes('=') && !line.trim().startsWith('#'))
      .map((line) => {
        const i = line.indexOf('=');
        return [
          line.slice(0, i).trim(),
          line
            .slice(i + 1)
            .trim()
            .replace(/^["']|["']$/g, ''),
        ];
      }),
  );
}
const fileEnv = readEnvFile(path.join(ROOT, 'apps/mobile/.env.local'));
const env = (name) => process.env[name] ?? fileEnv[name];
const SB_URL = env('EXPO_PUBLIC_SUPABASE_URL');
const ANON = env('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const WEB = env('REHEARSAL_WEB_URL')?.replace(/\/$/, '');
if (!SB_URL || !ANON || !WEB) {
  console.error(
    'Brak EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY (apps/mobile/.env.local) lub REHEARSAL_WEB_URL (adres web z symulatorem zamków).',
  );
  process.exit(2);
}
const PASSWORD = process.env.REHEARSAL_PASSWORD ?? 'demo1234';
const S3_REASON = 'Dzień otwarty (próba S3)';

const results = [];
const check = (ok, msg) => {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
};
const t = (iso) => new Date(iso).getTime();

// ── czas Europe/Warsaw ──
function warsawOffsetMinutes(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return Math.round(
    (Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute')) -
      date.getTime()) /
      60000,
  );
}
/** ISO instant for local Warsaw `day` (YYYY-MM-DD) at `hour`:00. */
function at(day, hour) {
  const guess = new Date(`${day}T${String(hour).padStart(2, '0')}:00:00Z`);
  return new Date(guess.getTime() - warsawOffsetMinutes(guess) * 60e3).toISOString();
}
const warsawDay = (ms) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date(ms));
/** Najbliższy dzień tygodnia (1 = pn … 7 = nd) co najmniej `minDays` dni od `fromMs`. */
function nextWeekday(fromMs, isoDow, minDays) {
  for (let i = minDays; i < minDays + 7; i += 1) {
    const day = warsawDay(fromMs + i * 86400e3);
    if (((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 === isoDow) return day;
  }
  throw new Error('nie znaleziono dnia tygodnia');
}
const plusDays = (day, n) => warsawDay(t(`${day}T12:00:00Z`) + n * 86400e3);

// ── klienci ──
async function login(email) {
  const client = createClient(SB_URL, ANON, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`logowanie ${email}: ${error.message}`);
  return client;
}
/** Ciasteczka sesji w formacie @supabase/ssr – do route handlerów web wymagających super admina. */
async function webCookie(email) {
  const jar = new Map();
  const client = createServerClient(SB_URL, ANON, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies) => {
        for (const c of cookies) {
          if (c.value) jar.set(c.name, c.value);
          else jar.delete(c.name);
        }
      },
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sesja web ${email}: ${error.message}`);
  return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
}
async function rpc(client, fn, args) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${fn}: [${error.code}] ${error.message}`);
  return data;
}
// W czasie lekcji (np. próba rano) MOSiR otwiera i wydaje kod tylko awaryjnie, z powodem – jak na scenie.
async function mosirOps(client, fn, args) {
  const first = await client.rpc(fn, args);
  if (first.error?.hint === 'LESSON_IN_PROGRESS') {
    console.log(`  (trwają lekcje – ${fn} w trybie awaryjnym)`);
    return rpc(client, fn, { ...args, p_emergency: true, p_reason: args.p_reason ?? 'próba S7' });
  }
  if (first.error) throw new Error(`${fn}: [${first.error.code}] ${first.error.message}`);
  return first.data;
}
async function rows(query) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
async function post(route, body, cookie) {
  const res = await fetch(WEB + route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 120) };
  }
  return { status: res.status, body: json };
}
/** Płatność w aplikacji mobilnej (bez bramki): organizator wywołuje `pay_reservation`. */
async function pay(client, paymentId) {
  const { data, error } = await client.rpc('pay_reservation', { p_payment_id: paymentId });
  return { status: error ? null : data?.[0]?.payment_status, error };
}
const isFree = (slots, iso) => slots.some((s) => t(s.slot_start) === t(iso));

const mosir = await login('mosir@demo.pl');
const jan = await login('jan@demo.pl');
const ola = await login('ola@demo.pl');
const dyr = await login('dyrektor.a@demo.pl');
const cookie = await webCookie('mosir@demo.pl');

const realNow = t(await rpc(mosir, 'set_demo_time', { p_offset: '0' }));
const setClock = (iso) =>
  rpc(mosir, 'set_demo_time', { p_offset: `${Math.round((t(iso) - realNow) / 1000)} seconds` });

const facilities = await rows(mosir.from('facilities').select('id,name'));
const facilityId = (name) => facilities.find((f) => f.name === name)?.id;
const H = facilityId('Orlik ul. Husarska');
const O2 = facilityId('Orlik nr 2');
const path_ = await rows(
  mosir.from('access_paths').select('position,device_id').eq('facility_id', H).order('position'),
);
const gate = path_[0].device_id;
const backroom = path_[1]?.device_id;
const o2lock = (
  await rows(
    mosir
      .from('devices')
      .select('id,name')
      .eq('facility_id', O2)
      .eq('kind', 'PADLOCK')
      .order('battery_pct'),
  )
)[0];
const openAlertsBefore = new Set(
  (await rows(mosir.from('alerts').select('id').eq('status', 'OPEN'))).map((a) => a.id),
);
const toCancel = [];

const tuesday = nextWeekday(realNow, 2, 1);
const wednesday = nextWeekday(realNow, 3, 1);
const saturday = nextWeekday(realNow, 6, 4);

// ── S1 ──
try {
  console.log(`\n== S1 Godzina na Orliku (Jan, Husarska ${tuesday} 19:00)`);
  const slots = await rpc(jan, 'get_availability', {
    p_facility_id: H,
    p_from: at(tuesday, 16),
    p_to: at(tuesday, 22),
  });
  let start = at(tuesday, 19);
  check(isFree(slots, start), `slot 19:00 wolny (wolnych tego dnia: ${slots.length})`);
  if (!isFree(slots, start))
    start = slots.find((s) => t(s.slot_start) >= t(at(tuesday, 17)))?.slot_start ?? start;
  const [r] = await rpc(jan, 'create_reservation', {
    p_facility_id: H,
    p_start: start,
    p_hours: 1,
    p_people: 10,
  });
  toCancel.push(r.entry_id);
  const hold = (t(r.expires_at) - t(r.server_now)) / 1000;
  check(Math.abs(hold - 900) < 5, `PENDING z blokadą ${hold} s, kwota ${r.amount_pln} zł`);
  const paid = await pay(jan, r.payment_id);
  check(paid.status === 'PAID', `płatność w aplikacji → ${paid.status ?? paid.error?.message}`);
  const [cred] = await rows(
    jan
      .from('access_credentials')
      .select('pin,qr_token,valid_from,valid_to')
      .eq('entry_id', r.entry_id),
  );
  check(
    /^\d{6}$/.test(cred?.pin ?? ''),
    `kod wydany po płatności, ważny ${cred?.valid_from} → ${cred?.valid_to}`,
  );
  const early = await post('/api/simulator/validate', { deviceId: gate, code: cred.pin }, cookie);
  check(early.body?.granted === false, `przed czasem brama odmawia: ${early.body?.reason}`);
  await setClock(new Date(t(start) - 5 * 60e3).toISOString());
  const g1 = await post('/api/simulator/validate', { deviceId: gate, code: cred.pin }, cookie);
  check(
    g1.body?.granted === true,
    `5 min przed startem PIN na bramie → ${JSON.stringify(g1.body)}`,
  );
  if (backroom) {
    const g2 = await post(
      '/api/simulator/validate',
      { deviceId: backroom, code: cred.qr_token },
      cookie,
    );
    check(g2.body?.granted === true, `QR na zapleczu → ${JSON.stringify(g2.body)}`);
  }
  const events = await rows(mosir.from('events').select('type').eq('entry_id', r.entry_id));
  check(
    events.some((e) => e.type === 'OPEN_OK'),
    `wejścia w logu dyspozytora: ${events.map((e) => e.type).join(', ')}`,
  );
} catch (e) {
  check(false, `S1 przerwane: ${e.message}`);
}

// ── S2 ──
try {
  console.log(`\n== S2 Porzucona płatność (Ola, Husarska ${wednesday})`);
  const free = await rpc(ola, 'get_availability', {
    p_facility_id: H,
    p_from: at(wednesday, 16),
    p_to: at(wednesday, 22),
  });
  const start = free[0].slot_start;
  const [r] = await rpc(ola, 'create_reservation', {
    p_facility_id: H,
    p_start: start,
    p_hours: 1,
    p_people: 6,
  });
  const busy = await rpc(ola, 'get_availability', {
    p_facility_id: H,
    p_from: at(wednesday, 16),
    p_to: at(wednesday, 22),
  });
  check(!isFree(busy, start), 'slot zablokowany na czas oczekiwania na płatność');
  const clash = await jan.rpc('create_reservation', {
    p_facility_id: H,
    p_start: start,
    p_hours: 1,
    p_people: 4,
  });
  check(
    clash.error?.code === '23P01',
    `drugi chętny: [${clash.error?.code}] ${clash.error?.message}`,
  );
  await setClock(new Date(t(r.expires_at) + 60e3).toISOString());
  const [entry] = await rows(ola.from('calendar_entries').select('status').eq('id', r.entry_id));
  const [payment] = await rows(ola.from('payments').select('status').eq('id', r.payment_id));
  const creds = await rows(ola.from('access_credentials').select('id').eq('entry_id', r.entry_id));
  check(
    entry.status === 'EXPIRED' && payment.status === 'EXPIRED' && creds.length === 0,
    `po 16 min: rezerwacja ${entry.status}, płatność ${payment.status}, kodów ${creds.length}`,
  );
  const back = await rpc(ola, 'get_availability', {
    p_facility_id: H,
    p_from: at(wednesday, 16),
    p_to: at(wednesday, 22),
  });
  check(isFree(back, start), 'slot wrócił do puli');
  const late = await pay(ola, r.payment_id);
  check(
    late.error?.code === 'P0001',
    `spóźniona płatność odrzucona: ${late.error?.message ?? late.status}`,
  );
} catch (e) {
  check(false, `S2 przerwane: ${e.message}`);
}

await rpc(mosir, 'set_demo_time', { p_offset: '0' });

// ── S3 ──
try {
  console.log(`\n== S3 Szkoła zmienia plan (Jan ${saturday} 15–17, dyrektor A blokuje 14–18)`);
  const [r] = await rpc(jan, 'create_reservation', {
    p_facility_id: H,
    p_start: at(saturday, 15),
    p_hours: 2,
    p_people: 12,
  });
  toCancel.push(r.entry_id);
  check((await pay(jan, r.payment_id)).status === 'PAID', 'rezerwacja Jana opłacona');
  const preview = await rpc(dyr, 'preview_school_block', {
    p_facility_id: H,
    p_start: at(saturday, 14),
    p_end: at(saturday, 18),
  });
  check(
    preview.some((x) => x.entry_id === r.entry_id),
    `podgląd kolizji pokazuje rezerwację Jana (${preview.length})`,
  );
  const [block] = await rpc(dyr, 'add_school_block', {
    p_facility_id: H,
    p_start: at(saturday, 14),
    p_end: at(saturday, 18),
    p_reason: S3_REASON,
    p_emergency: false,
  });
  check(block.displaced >= 1, `blokada dodana, przesunięte rezerwacje: ${block.displaced}`);
  const [entry] = await rows(jan.from('calendar_entries').select('status').eq('id', r.entry_id));
  const creds = await rows(
    jan.from('access_credentials').select('revoked_at').eq('entry_id', r.entry_id),
  );
  const notes = await rows(jan.from('notifications').select('title').eq('entry_id', r.entry_id));
  check(
    entry.status === 'TO_RESCHEDULE' && creds.every((c) => c.revoked_at) && notes.length >= 1,
    `Jan: ${entry.status}, kod unieważniony, powiadomienie „${notes[0]?.title}”`,
  );
  const sunday = plusDays(saturday, 1);
  const free = await rpc(jan, 'get_availability', {
    p_facility_id: H,
    p_from: at(sunday, 8),
    p_to: at(sunday, 22),
  });
  const newStart = free.find((s) =>
    free.some((x) => t(x.slot_start) === t(s.slot_start) + 3600e3),
  ).slot_start;
  const moved = await rpc(jan, 'resolve_conflict', {
    p_entry_id: r.entry_id,
    p_new_start: newStart,
  });
  const fresh = await rows(
    jan.from('access_credentials').select('pin').eq('entry_id', r.entry_id).is('revoked_at', null),
  );
  check(
    moved === 'PAID' && fresh.length === 1,
    `przeniesienie na ${newStart} → ${moved}, nowy kod`,
  );
  const lesson = (
    await rows(
      dyr
        .from('calendar_entries')
        .select('id')
        .eq('facility_id', H)
        .eq('kind', 'SCHOOL_BLOCK')
        .eq('status', 'ACTIVE')
        .is('created_by', null)
        .limit(1),
    )
  )[0];
  if (lesson) {
    const keep = await dyr.rpc('remove_school_block', { p_block_id: lesson.id });
    check(
      keep.error?.code === 'P0001',
      `stałego planu lekcji nie da się zdjąć: ${keep.error?.message}`,
    );
  }
  const far = await jan.rpc('create_reservation', {
    p_facility_id: H,
    p_start: at(warsawDay(realNow + 30 * 86400e3), 17),
    p_hours: 1,
    p_people: 4,
  });
  check(far.error?.code === 'P0001', `horyzont rezerwacji: ${far.error?.message}`);
  const foreign = await dyr.rpc('preview_school_block', {
    p_facility_id: facilityId('Sala gimnastyczna SP B'),
    p_start: at(saturday, 9),
    p_end: at(saturday, 14),
  });
  check(
    foreign.error?.code === '42501',
    `dyrektor A nie zarządza szkołą B: [${foreign.error?.code}]`,
  );
} catch (e) {
  check(false, `S3 przerwane: ${e.message}`);
}

// ── S6 ── (na czasie rzeczywistym: brama Husarskiej jest potem zablokowana na 10 min)
try {
  console.log('\n== S6 Pięć błędnych prób kodu (brama Husarska)');
  const first = await post('/api/simulator/validate', { deviceId: gate, code: '000000' }, cookie);
  if (/Zbyt wiele/.test(first.body?.reason ?? '')) {
    console.log(
      'SKIP  brama jest jeszcze w lockoucie po poprzednim przebiegu – uruchom ponownie za 10 min',
    );
  } else {
    for (const code of ['111111', '222222', '333333', '444444']) {
      const v = await post('/api/simulator/validate', { deviceId: gate, code }, cookie);
      if (v.body?.granted !== false)
        check(false, `zły kod ${code} nie został odrzucony: ${JSON.stringify(v.body)}`);
    }
    const alerts = await rows(
      mosir
        .from('alerts')
        .select('id')
        .eq('facility_id', H)
        .eq('type', 'ALERT_BRUTE_FORCE')
        .eq('status', 'OPEN'),
    );
    check(alerts.length >= 1, 'alert „5 błędnych prób” otwarty u dyspozytora');
    const sixth = await post('/api/simulator/validate', { deviceId: gate, code: '555555' }, cookie);
    check(/Zbyt wiele/.test(sixth.body?.reason ?? ''), `szósta próba: ${sixth.body?.reason}`);
  }
} catch (e) {
  check(false, `S6 przerwane: ${e.message}`);
}

// ── S7 ──
try {
  console.log(`\n== S7 Bateria 18% (Orlik nr 2, ${o2lock.name})`);
  const st = await post(
    '/api/simulator/status',
    { deviceId: o2lock.id, batteryPct: 18, online: true },
    cookie,
  );
  check(st.status === 200, `raport baterii przez web → ${st.status}`);
  const battery = await rows(
    mosir
      .from('alerts')
      .select('id')
      .eq('device_id', o2lock.id)
      .eq('type', 'ALERT_BATTERY')
      .eq('status', 'OPEN'),
  );
  const tasks = await rows(
    mosir.from('service_tasks').select('id').eq('device_id', o2lock.id).eq('status', 'TODO'),
  );
  check(
    battery.length >= 1 && tasks.length >= 1,
    `alert baterii (${battery.length}) + zadanie serwisu (${tasks.length})`,
  );
  check(
    Boolean(await mosirOps(mosir, 'remote_open', { p_device_id: o2lock.id, p_reason: 'próba S7' })),
    'zdalne otwarcie → zdarzenie w logu',
  );
  const [service] = await mosirOps(mosir, 'issue_service_code', {
    p_facility_id: O2,
    p_minutes: 30,
  });
  const sv = await post(
    '/api/simulator/validate',
    { deviceId: o2lock.id, code: service.pin },
    cookie,
  );
  check(sv.body?.granted === true, `kod serwisowy otwiera kłódkę → ${JSON.stringify(sv.body)}`);
  const off = await post(
    '/api/simulator/status',
    { deviceId: o2lock.id, batteryPct: 18, online: false },
    cookie,
  );
  const offline = await mosir.rpc('remote_open', { p_device_id: o2lock.id });
  check(
    off.status === 200 && offline.error,
    `zamek offline: zdalne otwarcie odmawia – „${offline.error?.message}”`,
  );
  await post(
    '/api/simulator/status',
    { deviceId: o2lock.id, batteryPct: 18, online: true },
    cookie,
  );
  for (const task of tasks) await rpc(mosir, 'complete_service_task', { p_task_id: task.id });
  const left = await rows(
    mosir.from('service_tasks').select('id').eq('device_id', o2lock.id).eq('status', 'TODO'),
  );
  check(left.length === 0, 'zadanie serwisu zamknięte');
} catch (e) {
  check(false, `S7 przerwane: ${e.message}`);
}

// ── sprzątanie ──
console.log('\n== Sprzątanie');
await rpc(mosir, 'set_demo_time', { p_offset: '0' });
for (const id of toCancel) {
  const { error } = await jan.rpc('cancel_reservation', { p_entry_id: id });
  console.log(`rezerwacja próby ${id.slice(0, 8)}: ${error ? error.message : 'anulowana'}`);
}
const blocks = await rows(
  dyr
    .from('calendar_entries')
    .select('id')
    .eq('facility_id', H)
    .eq('kind', 'SCHOOL_BLOCK')
    .eq('status', 'ACTIVE')
    .eq('reason', S3_REASON),
);
for (const b of blocks) {
  const { error } = await dyr.rpc('remove_school_block', { p_block_id: b.id });
  if (error && !/aktywną/.test(error.message)) console.log(`blokada próby: ${error.message}`);
}
console.log(`blokady próby zdjęte: ${blocks.length}`);
for (const a of (await rows(mosir.from('alerts').select('id,type').eq('status', 'OPEN'))).filter(
  (a) => !openAlertsBefore.has(a.id),
)) {
  await rpc(mosir, 'set_alert_status', { p_alert_id: a.id, p_status: 'RESOLVED' });
  console.log(`alert próby ${a.type} zamknięty`);
}
const passed = results.filter(Boolean).length;
console.log(`\nWYNIK: ${passed}/${results.length} PASS`);
process.exit(passed === results.length ? 0 : 1);
