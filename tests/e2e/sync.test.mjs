// Синхронизация целиком: настоящий сервер, настоящая база и несколько устройств.
// npm run build && npm --prefix server ci && DATABASE_URL=postgresql://... npm run test:sync
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../../server/src/app.ts';
import { connect, migrate } from '../../server/src/db.ts';
import { testDatabase } from '../../server/tests/database.ts';
import { launchBrowser, openApp, seed, serveDist } from './helpers.mjs';

const INVITE = 'test-invite';
const PASSWORD = 'password-1';
let browser, site, database, pool, api, address;

before(async () => {
  [browser, site, database] = await Promise.all([launchBrowser(), serveDist(), testDatabase()]);
  pool = connect(database.url);
  await migrate(pool);
  api = createApp(pool, INVITE).listen(0, '127.0.0.1');
  await new Promise((r) => api.once('listening', r));
  address = `localhost:${api.address().port}`;
});
after(async () => {
  await browser?.close();
  site?.close();
  api?.close();
  api?.closeAllConnections();
  await pool?.end();
  await database?.drop();
});

const card = (page) => page.getByRole('region', { name: 'Синхронизация' });
const track = (page, title) => page.getByRole('main').getByText(title, { exact: true });
async function fill(page, login, { isNew = false } = {}) {
  if (isNew) await page.getByRole('radio', { name: 'Новый аккаунт' }).click();
  await page.getByLabel('Адрес сервера').fill(address);
  await page.getByLabel('Логин').fill(login);
  await page.getByLabel('Пароль').fill(PASSWORD);
  if (isNew) await page.getByLabel('Код приглашения').fill(INVITE);
  await page.getByRole('button', { name: isNew ? 'Создать аккаунт' : 'Войти', exact: true }).click();
}
async function connectFromProfile({ page, go }, login, options) {
  await go('Али');
  await card(page).getByRole('button', { name: 'Подключить' }).click();
  await fill(page, login, options);
}
const saved = (page) => card(page).getByText(/Всё сохранено/).waitFor();
const syncNow = async (page) => {
  const answer = page.waitForResponse((r) => r.url().endsWith('/sync') && r.request().method() === 'POST');
  await card(page).getByRole('button', { name: 'Сверить сейчас' }).click();
  await answer;
  await saved(page);
};
/** Ждём, пока правка запомнится: она записывается через 0,3 с */
const waitPending = (page) => page.waitForFunction(() => JSON.parse(localStorage.getItem('munin_sync_v1')).pending.length > 0);

let people = 0;
/** Компьютер с данными, аккаунт создан */
async function firstDevice() {
  const login = `person${++people}`;
  const pc = await openApp(browser, site.url);
  await connectFromProfile(pc, login, { isNew: true });
  await saved(pc.page);
  return { login, pc };
}

describe('синхронизация', { concurrency: 3 }, () => {
  it('новый телефон входит при знакомстве и сразу получает всё, правки ходят в обе стороны', async () => {
    const { login, pc } = await firstDevice();
    const phone = await openApp(browser, site.url, { store: null, phone: true });
    await phone.page.getByRole('button', { name: 'Войти в аккаунт' }).click();
    await fill(phone.page, login);
    await phone.page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual((await phone.saved('munin_schedule_v1')).blocks.map((b) => b.id).sort(), ['en', 'js', 'wake-week']);
    await phone.page.getByRole('checkbox', { name: /Английский/ }).click();
    await waitPending(phone.page);
    await phone.go('Али');
    await saved(phone.page);

    await syncNow(pc.page);
    assert.deepEqual((await pc.saved('munin_schedule_v1')).done['2026-12-23'], ['en']);
    await pc.go('Ветки обучения');
    await pc.page.getByRole('button', { name: 'Новая ветка' }).click();
    await pc.page.getByLabel('Название').fill('Go');
    await pc.page.getByRole('button', { name: 'Создать' }).click();
    await waitPending(pc.page);
    await pc.go('Али');
    await saved(pc.page);
    await syncNow(phone.page);
    await phone.go('Ветки обучения');
    await track(phone.page, 'Go').waitFor();
    assert.deepEqual([...pc.errors, ...phone.errors], []);
    await Promise.all([pc.close(), phone.close()]);
  });

  it('данные есть и там и здесь: можно передумать, объединить или взять из облака', async () => {
    const { login, pc } = await firstDevice();
    const other = () => {
      const store = seed();
      store.study_tracker_tracks_v2 = JSON.stringify([{ id: 'own', title: 'Своя ветка', category: 'x', description: '', createdAt: 1, topics: [] }]);
      return store;
    };
    const laptop = await openApp(browser, site.url, { store: other() });
    await connectFromProfile(laptop, login);
    await laptop.page.getByText('Здесь: 1 ветка, 3 дела. В облаке: 2 ветки, 3 дела.').waitFor();
    // Пока вопрос не решён, на устройстве ничего не меняется
    await laptop.page.keyboard.press('Escape');
    await laptop.page.getByRole('button', { name: 'Войти', exact: true }).waitFor();
    assert.equal(await laptop.saved('munin_sync_v1'), null);
    await laptop.page.getByRole('button', { name: 'Войти', exact: true }).click();
    const copy = laptop.page.waitForEvent('download');
    await laptop.page.getByRole('button', { name: /Объединить/ }).click();
    await copy;
    await saved(laptop.page);
    assert.deepEqual((await laptop.saved('study_tracker_tracks_v2')).map((t) => t.id), ['t1', 't2', 'own']);

    const third = await openApp(browser, site.url, { store: other() });
    await connectFromProfile(third, login);
    await third.page.getByRole('button', { name: /Взять из облака/ }).click();
    await saved(third.page);
    await syncNow(pc.page);
    for (const d of [pc, third]) assert.deepEqual((await d.saved('study_tracker_tracks_v2')).map((t) => t.id), ['t1', 't2', 'own']);
    await Promise.all([pc.close(), laptop.close(), third.close()]);
  });

  it('без интернета всё работает, правки переживают перезапуск и уходят потом', async () => {
    const { login, pc } = await firstDevice();
    const context = pc.page.context();
    await context.route(`http://${address}/**`, (route) => route.abort());
    await pc.go('График');
    await pc.page.getByRole('checkbox', { name: /Английский/ }).click();
    await waitPending(pc.page);
    await pc.go('Али');
    await card(pc.page).getByText('Нет связи с сервером. Пока всё сохранено здесь, 1 правка ждёт отправки').waitFor();
    await pc.page.reload();
    await pc.go('Али');
    await card(pc.page).getByText(/1 правка ждёт отправки/).waitFor();
    await context.unroute(`http://${address}/**`);
    await syncNow(pc.page);
    const phone = await openApp(browser, site.url, { store: null, phone: true });
    await phone.page.getByRole('button', { name: 'Войти в аккаунт' }).click();
    await fill(phone.page, login);
    await phone.page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual((await phone.saved('munin_schedule_v1')).done['2026-12-23'], ['en']);
    await Promise.all([pc.close(), phone.close()]);
  });

  it('ошибки входа понятны, данные на месте', async () => {
    const { page, go, saved: read, close } = await openApp(browser, site.url);
    await go('Али');
    await card(page).getByRole('button', { name: 'Подключить' }).click();
    const send = page.getByRole('button', { name: 'Войти', exact: true });
    await page.getByLabel('Логин').fill('nobody');
    await page.getByLabel('Пароль').fill(PASSWORD);
    for (const [server, message] of [
      ['просто слова', /Адрес сервера выглядит странно/],
      ['localhost:9', /Нет связи с сервером/],
      [new URL(site.url).host.replace('127.0.0.1', 'localhost'), /Нет связи|нет сервера Munin/],
      [address, 'Логин или пароль не подошёл'],
    ]) {
      await page.getByLabel('Адрес сервера').fill(server);
      await send.click();
      await page.getByRole('alert').getByText(message).waitFor();
    }
    assert.equal(await read('munin_sync_v1'), null);
    assert.equal((await read('study_tracker_tracks_v2')).length, 2);
    await close();
  });

  it('отключённое устройство просит войти заново и потом досылает правки', async () => {
    const { login, pc } = await firstDevice();
    const phone = await openApp(browser, site.url, { store: null, phone: true });
    await phone.page.getByRole('button', { name: 'Войти в аккаунт' }).click();
    await fill(phone.page, login);
    await phone.page.getByRole('dialog').waitFor({ state: 'detached' });

    await card(pc.page).getByRole('button', { name: 'Аккаунт' }).click();
    await pc.page.getByRole('menuitem', { name: 'Устройства' }).click();
    await pc.page.getByText('Это устройство').waitFor();
    await pc.page.getByRole('button', { name: /^Отключить/ }).click();
    await pc.page.getByRole('button', { name: /^Отключить/ }).waitFor({ state: 'detached' });
    await pc.page.keyboard.press('Escape');

    await phone.page.getByRole('checkbox', { name: /Английский/ }).click();
    await waitPending(phone.page);
    await phone.go('Али');
    await card(phone.page).getByText('Нужно войти заново, 1 правка ждёт отправки').waitFor();
    await card(phone.page).getByRole('button', { name: 'Войти' }).click();
    await phone.page.getByLabel('Пароль').fill(PASSWORD);
    await phone.page.getByRole('dialog').getByRole('button', { name: 'Войти' }).click();
    await saved(phone.page);
    await syncNow(pc.page);
    assert.deepEqual((await pc.saved('munin_schedule_v1')).done['2026-12-23'], ['en']);
    await Promise.all([pc.close(), phone.close()]);
  });

  it('испорченные данные возвращаются из последней сверки', async () => {
    const { pc } = await firstDevice();
    await pc.page.evaluate(() => {
      const { setItem } = Storage.prototype;
      setItem.call(localStorage, 'study_tracker_tracks_v2', '[{"id":');
      localStorage.removeItem('munin_schedule_v1');
    });
    await pc.page.reload();
    await pc.page.getByText(/Munin взял их из последней сверки/).waitFor();
    await pc.page.getByRole('button', { name: 'Понятно' }).click();
    assert.equal((await pc.saved('study_tracker_tracks_v2')).length, 2);
    assert.equal((await pc.saved('munin_schedule_v1')).blocks.length, 3);
    await pc.go('Али');
    await syncNow(pc.page);
    assert.deepEqual((await pc.saved('munin_sync_v1')).pending, []);
    await pc.close();
  });

  it('выход, сброс и удаление аккаунта: данные не пропадают молча', async () => {
    const { login, pc } = await firstDevice();
    const menu = async (name) => {
      await card(pc.page).getByRole('button', { name: 'Аккаунт' }).click();
      await pc.page.getByRole('menuitem', { name }).click();
    };
    await menu('Выйти');
    await pc.page.getByRole('alertdialog').getByRole('button', { name: 'Выйти' }).click();
    await card(pc.page).getByRole('button', { name: 'Подключить' }).click();
    // Адрес и логин помним, данные те же: лишних вопросов нет
    assert.equal(await pc.page.getByLabel('Логин').inputValue(), login);
    await fill(pc.page, login);
    await saved(pc.page);

    await menu('Удалить аккаунт');
    await pc.page.getByLabel('Пароль').fill('wrong-password');
    await pc.page.getByRole('button', { name: 'Удалить', exact: true }).click();
    await pc.page.getByRole('alert').getByText('Пароль не подошёл').waitFor();
    await pc.page.getByLabel('Пароль').fill(PASSWORD);
    await pc.page.getByRole('button', { name: 'Удалить', exact: true }).click();
    await card(pc.page).getByRole('button', { name: 'Подключить' }).waitFor();
    assert.equal((await pc.saved('study_tracker_tracks_v2')).length, 2);
    const { rows } = await pool.query('SELECT FROM users WHERE login = $1', [login]);
    assert.equal(rows.length, 0);
    await pc.close();
  });
});
