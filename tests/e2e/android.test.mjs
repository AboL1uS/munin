// Поведение на телефоне с подставными плагинами: что Munin просит у Android и как отвечает на его события
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { launchBrowser, openApp, seed, serveDist } from './helpers.mjs';

let browser;
let server;
before(async () => {
  [browser, server] = await Promise.all([launchBrowser(), serveDist()]);
});
after(async () => {
  await browser?.close();
  server?.close();
});

/** Мост Capacitor понарошку: запоминает вызовы и умеет слать события */
const fakeAndroid = () => {
  const calls = [];
  const listeners = {};
  const files = {};
  window.phone = { calls, files, events: [], emit: (name, data = {}) => (listeners[name] ?? []).forEach((cb) => cb(data)) };
  const status = { notifications: true, exactAlarms: true, battery: true, fullScreen: true, android: '16', maker: 'vivo' };
  const answers = {
    consumeEvents: () => ({ events: window.phone.events.splice(0) }),
    status: () => status,
    requestNotifications: () => status,
    writeFile: (o) => {
      if (window.phone.diskFull) throw new Error('ENOSPC');
      files[o.path] = o.data;
      return { uri: `file:///${o.path}` };
    },
    readdir: (o) => ({ files: Object.keys(files).filter((f) => f.startsWith(o.path)).map((f) => ({ name: f.split('/').pop() })) }),
    deleteFile: (o) => void delete files[o.path],
  };
  const plugin = (name, methods) => ({
    name,
    methods: [
      ...methods.map((m) => ({ name: m, rtype: 'promise' })),
      { name: 'addListener', rtype: 'callback' }, { name: 'removeListener' },
    ],
  });
  window.androidBridge = { postMessage() {} };
  window.Capacitor = {
    PluginHeaders: [
      plugin('MuninAlarm', ['sync', 'consumeEvents', 'test', 'status', 'requestNotifications', 'openSettings', 'startTimer', 'cancelTimer', 'preview', 'stopPreview']),
      plugin('App', ['minimizeApp']),
      plugin('SystemBars', ['setStyle']),
      plugin('Filesystem', ['writeFile', 'readdir', 'deleteFile']),
      plugin('Share', ['share']),
    ],
    nativePromise: async (name, method, options) => {
      calls.push({ method, options });
      return answers[method]?.(options) ?? {};
    },
    nativeCallback: (_name, method, options, callback) => {
      if (method === 'addListener') (listeners[options.eventName] ??= []).push(callback);
      return 'id';
    },
  };
};

const scenario = (name, run, options = {}) =>
  it(name, async () => {
    const app = await openApp(browser, server.url, { phone: true, init: fakeAndroid, ...options });
    const { page } = app;
    const calls = (method) => page.evaluate((m) => window.phone.calls.filter((c) => c.method === m).map((c) => c.options), method);
    const until = async (what, check) => {
      for (let i = 0; i < 50; i++) {
        if (await check()) return;
        await page.waitForTimeout(100);
      }
      assert.fail(`Не дождались: ${what}`);
    };
    try {
      await run({ ...app, calls, until });
      if (!options.allowErrors) assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  });

describe('Munin на Android', { concurrency: 4 }, () => {
  scenario('отдаёт телефону список звонков и обновляет его после правок', async ({ page, calls, until }) => {
    await until('список', async () => (await calls('sync')).length > 0);
    const first = (await calls('sync')).at(-1);
    assert.equal(first.alarms[0].title, 'Подъём');
    assert.equal(new Date(first.alarms[0].at).getHours(), 8);
    assert.equal((await calls('requestNotifications')).length > 0, true);
    await page.getByRole('button', { name: /Будильник/ }).click();
    await page.getByText('Включён').click();
    await until('звонки сняты', async () => (await calls('sync')).at(-1).alarms.length === 0);
  });

  scenario('«Встал» на экране блокировки отмечает дело', async ({ page, saved, until }) => {
    await page.evaluate(() => {
      window.phone.events.push({ type: 'done', dateKey: '2026-12-23', blockId: 'wake-week' });
      window.phone.emit('alarmEvent');
    });
    await until('галочка', async () => (await saved('munin_schedule_v1')).done['2026-12-23']?.includes('wake-week'));
  });

  scenario('таймер: сигнал заводит система, пауза его снимает, конец не снимает', async ({ page, calls, until }) => {
    await page.getByRole('button', { name: 'Таймер на 25 минут: Frontend' }).click();
    await until('таймер у системы', async () => (await calls('startTimer')).length === 1);
    const [timer] = await calls('startTimer');
    assert.equal(timer.title, 'Фокус окончен');
    assert.equal(timer.text, 'Frontend');
    const before = (await calls('cancelTimer')).length;
    await page.getByRole('button', { name: 'Пауза' }).click();
    await until('снят', async () => (await calls('cancelTimer')).length === before + 1);
    await page.getByRole('button', { name: /Продолжить|Начать/ }).click();
    await until('снова заведён', async () => (await calls('startTimer')).length === 2);
    await page.clock.fastForward(26 * 60_000);
    await page.getByText('Фокус окончен').waitFor();
    assert.equal((await calls('cancelTimer')).length, before + 1);
  });

  scenario('«Назад»: окно, раздел, потом сворачивает приложение', async ({ page, go, calls, until }) => {
    const back = () => page.evaluate(() => window.phone.emit('backButton'));
    await go('Ветки обучения');
    await page.getByText('Frontend с нуля').click();
    await page.getByRole('button', { name: 'Новая тема' }).click();
    await back();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    await back();
    await page.getByRole('heading', { name: 'Ветки обучения' }).waitFor();
    await back();
    await page.getByRole('heading', { name: 'Сегодня' }).waitFor();
    assert.equal((await calls('minimizeApp')).length, 0);
    await back();
    await until('свёрнут', async () => (await calls('minimizeApp')).length === 1);
  });

  scenario('копия за день в «Документы/Munin», вручную через «Поделиться»', async ({ page, go, calls, until }) => {
    await until('копия', () => page.evaluate(() => 'Munin/munin-2026-12-23.json' in window.phone.files));
    await go('Али');
    await page.getByRole('button', { name: 'Отправить копию' }).click();
    await until('поделиться', async () => (await calls('share')).length === 1);
  });

  scenario('копия не записалась: сброс предупреждает и ничего не стирает без согласия', async ({ page, go, saved }) => {
    await page.evaluate(() => {
      window.phone.diskFull = true;
    });
    await go('Али');
    await page.getByRole('button', { name: 'Сбросить всё' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Сбросить всё' }).click();
    await page.getByText('Копия текущих данных не сохранилась').waitFor();
    await page.getByRole('button', { name: 'Отмена' }).click();
    assert.equal((await saved('study_tracker_tracks_v2')).length, 2);
  }, { allowErrors: true, store: seed() });
});
