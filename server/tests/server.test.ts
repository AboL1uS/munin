import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { connect, migrate, type Pool } from '../src/db.ts';
import type { Change } from '../src/records.ts';
import { testDatabase } from './database.ts';

const INVITE = 'test-invite';
let database: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool;
let server: Server;

before(async () => {
  database = await testDatabase();
  pool = connect(database.url);
  await migrate(pool);
  await migrate(pool); // повторный запуск сервера ничего не ломает
  server = createApp(pool, INVITE).listen(0);
});
after(async () => {
  server?.close();
  server?.closeAllConnections();
  await pool?.end();
  await database?.drop();
});

async function call(path: string, { token, body, method = 'POST' }: { token?: string; body?: unknown; method?: string } = {}) {
  const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
  return { status: res.status, data: (await res.json()) as any };
}

let people = 0;
async function newPerson() {
  const login = `person${++people}`;
  const { data } = await call('/register', { body: { login, password: 'password-1', invite: INVITE, device: 'Ноутбук' } });
  const signIn = async (device = 'Телефон', password = 'password-1') => (await call('/login', { body: { login, password, device } })).data.token as string;
  return { login, token: data.token as string, signIn };
}
const sync = async (token: string, cursor = 0, changes: Partial<Change>[] = []) => (await call('/sync', { token, body: { cursor, changes } })).data;
const T = Date.now() - 1_000_000;

test('регистрация: код, длина пароля, занятый логин', async () => {
  const body = { login: 'Fresh', password: 'password-1', invite: INVITE };
  assert.equal((await call('/register', { body: { ...body, invite: 'wrong' } })).status, 403);
  assert.equal((await call('/register', { body: { ...body, password: 'short' } })).status, 400);
  assert.equal((await call('/register', { body: { ...body, login: 'a b c' } })).status, 400);
  const ok = await call('/register', { body });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.login, 'fresh');
  assert.deepEqual(await call('/register', { body }), { status: 409, data: { error: 'Такой логин уже занят' } });
});

test('вход: пароль проверяется, логин без учёта регистра, без ключа не пускает', async () => {
  const { login } = await newPerson();
  assert.equal((await call('/login', { body: { login: login.toUpperCase(), password: 'password-1' } })).status, 200);
  const wrong = await call('/login', { body: { login, password: 'password-2' } });
  const nobody = await call('/login', { body: { login: 'nobody', password: 'password-2' } });
  assert.deepEqual(wrong, nobody);
  assert.equal(wrong.status, 403);
  for (const token of [undefined, 'made-up']) assert.equal((await call('/sync', { token, body: { cursor: 0, changes: [] } })).status, 401);
});

test('подбор пароля останавливается, даже верный пароль потом ждёт', async () => {
  const { login } = await newPerson();
  for (let i = 0; i < 10; i++) assert.equal((await call('/login', { body: { login, password: `password-x${i}` } })).status, 403);
  assert.equal((await call('/login', { body: { login, password: 'password-1' } })).status, 429);
});

test('пароли и ключи в базе не лежат открыто', async () => {
  const { token } = await newPerson();
  const { rows } = await pool.query('SELECT password_hash AS secret FROM users UNION ALL SELECT token_hash FROM sessions');
  assert.ok(rows.length > 1);
  assert.ok(rows.every((r) => !r.secret.includes('password-1') && !r.secret.includes(token)));
});

test('запись доходит до другого устройства, своя обратно не приходит', async () => {
  const { token, signIn } = await newPerson();
  const phone = await signIn();
  const sent = [
    { key: 'track/1', value: { title: 'Java «основы»', order: 1.5 }, time: T },
    { key: 'done/2026-12-23/wake', value: 1, time: T },
    { key: 'odd', value: { zero: '\u0000', half: '\ud83d', quote: '"\\' }, time: T },
  ];
  const first = await sync(token, 0, sent);
  assert.deepEqual([first.records, first.cursor, first.more], [[], 3, false]);
  const got = await sync(phone);
  assert.deepEqual(got.records, sent);
  assert.deepEqual((await sync(phone, got.cursor)).records, []);
  // Удаление тоже запись
  await sync(token, 3, [{ key: 'track/1', value: null, time: T + 1 }]);
  assert.deepEqual((await sync(phone, got.cursor)).records, [{ key: 'track/1', value: null, time: T + 1 }]);
});

test('побеждает поздняя правка, проигравшее устройство сразу получает победившую', async () => {
  const { token, signIn } = await newPerson();
  const phone = await signIn();
  await sync(token, 0, [{ key: 'a', value: 'ноутбук', time: T + 10 }]);
  const late = await sync(phone, 0, [{ key: 'a', value: 'телефон раньше', time: T + 5 }]);
  assert.deepEqual(late.records, [{ key: 'a', value: 'ноутбук', time: T + 10 }]);
  const same = await sync(phone, late.cursor, [{ key: 'a', value: 'в ту же миллисекунду', time: T + 10 }]);
  assert.equal(same.records[0].value, 'ноутбук');
  await sync(phone, late.cursor, [{ key: 'a', value: 'телефон позже', time: T + 20 }]);
  assert.equal((await sync(token, 1)).records[0].value, 'телефон позже');
});

test('правка из будущего получает время сервера', async () => {
  const { token, signIn } = await newPerson();
  await sync(token, 0, [{ key: 'a', value: 1, time: Date.now() + 86_400_000 }]);
  const [record] = (await sync(await signIn())).records;
  assert.ok(record.time <= Date.now());
});

test('одновременные правки с двух устройств не теряются и не проскакивают мимо третьего', async () => {
  const { token, signIn } = await newPerson();
  const [phone, watcher] = [await signIn(), await signIn('Третье')];
  const seen = new Map<string, unknown>();
  let cursor = 0;
  let writing = true;
  const watch = (async () => {
    for (let last = false; !last; ) {
      last = !writing;
      const answer = await sync(watcher, cursor);
      cursor = answer.cursor;
      for (const r of answer.records) seen.set(r.key, r.value);
    }
  })();
  await Promise.all([token, phone].flatMap((t, d) =>
    Array.from({ length: 20 }, (_, i) => sync(t, 0, [0, 1, 2].map((n) => ({ key: `${d}-${i}-${n}`, value: i, time: T }))))
  ));
  writing = false;
  await watch;
  assert.equal(seen.size, 120);
});

test('много записей приходят частями', async () => {
  const { token, signIn } = await newPerson();
  for (let part = 0; part < 5; part++) {
    await sync(token, 0, Array.from({ length: 1000 }, (_, i) => ({ key: `k${part}-${i}`, value: i, time: T })));
  }
  const phone = await signIn();
  const keys = new Set<string>();
  let answer = { cursor: 0, more: true, records: [] as Change[] };
  let parts = 0;
  for (; answer.more; parts++) {
    answer = await sync(phone, answer.cursor);
    for (const r of answer.records) keys.add(r.key);
  }
  assert.deepEqual([keys.size, parts, answer.cursor], [5000, 3, 5000]);
});

test('чужие записи не видны', async () => {
  const [a, b] = [await newPerson(), await newPerson()];
  await sync(a.token, 0, [{ key: 'secret', value: 1, time: T }]);
  assert.deepEqual((await sync(b.token)).records, []);
});

test('база откатилась назад: сервер просит прислать всё заново', async () => {
  const { token } = await newPerson();
  assert.equal((await sync(token, 50)).resync, true);
});

test('кривые запросы получают 400 и ничего не записывают', async () => {
  const { token } = await newPerson();
  const good = { key: 'ok', value: 1, time: T };
  const bad = [
    'не json', { cursor: -1, changes: [] }, { cursor: 0 }, { cursor: 0, changes: [good, { ...good }] },
    ...[{ key: '' }, { key: 5 }, { key: 'x\0' }, { key: 'x'.repeat(1001) }, { time: 'вчера' }, { value: undefined }].map((patch) => ({
      cursor: 0, changes: [good, { ...good, key: 'other', ...patch }],
    })),
    { cursor: 0, changes: [null] },
  ];
  for (const body of bad) assert.equal((await call('/sync', { token, body })).status, 400, JSON.stringify(body).slice(0, 80));
  assert.deepEqual((await sync(token)).records, []);
  assert.equal((await call('/nowhere', { token })).status, 404);
});

test('устройства: список, выход на другом, выход на своём', async () => {
  const { token, signIn } = await newPerson();
  const phone = await signIn('vivo Y35');
  const { data: list } = await call('/devices', { token, method: 'GET' });
  assert.deepEqual(list.map((d: any) => [d.name, d.current]).sort(), [['vivo Y35', false], ['Ноутбук', true]]);
  assert.ok(Math.abs(list[0].seen - Date.now()) < 60_000);
  await sync(phone);
  await call(`/devices/${list.find((d: any) => !d.current).id}`, { token, method: 'DELETE' });
  assert.equal((await call('/sync', { token: phone, body: { cursor: 0, changes: [] } })).status, 401);
  await call('/logout', { token });
  assert.equal((await call('/devices', { token, method: 'GET' })).status, 401);
});

test('смена пароля выгоняет остальные устройства, удаление стирает всё', async () => {
  const { login, token, signIn } = await newPerson();
  const phone = await signIn();
  await sync(phone, 0, [{ key: 'a', value: 1, time: T }]);
  assert.equal((await call('/password', { token, body: { password: 'wrong-one', next: 'password-2' } })).status, 403);
  assert.equal((await call('/password', { token, body: { password: 'password-1', next: 'password-2' } })).status, 200);
  assert.equal((await call('/devices', { token: phone, method: 'GET' })).status, 401);
  assert.ok(await signIn('Телефон', 'password-2'));
  assert.equal((await call('/account/delete', { token, body: { password: 'password-2' } })).status, 200);
  assert.equal((await call('/sync', { token, body: { cursor: 0, changes: [] } })).status, 401);
  const { rows } = await pool.query('SELECT FROM records JOIN users ON users.id = user_id WHERE login = $1', [login]);
  assert.equal(rows.length, 0);
});

test('браузеру можно обращаться с любого адреса, проверка здоровья не требует входа', async () => {
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const preflight = await fetch(`${base}/sync`, { method: 'OPTIONS' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.match(preflight.headers.get('access-control-allow-headers')!, /Authorization/);
  assert.equal((await fetch(`${base}/health`)).status, 200);
});
