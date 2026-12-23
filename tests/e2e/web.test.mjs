// Сценарии в браузере: npm run build && npm run test:e2e
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { launchBrowser, openApp, seed, serveDist } from './helpers.mjs';

const SCHEDULE = 'munin_schedule_v1';
const TRACKS = 'study_tracker_tracks_v2';
let browser;
let server;
before(async () => {
  [browser, server] = await Promise.all([launchBrowser(), serveDist()]);
});
after(async () => {
  await browser?.close();
  server?.close();
});

/** Сценарий со своим окном. В конце в консоли не должно быть ошибок. */
const scenario = (name, options, run) =>
  it(name, async () => {
    const app = await openApp(browser, server.url, options);
    try {
      await run(app);
      if (!options.allowErrors) assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  });
const seen = (locator) => locator.first().waitFor();
const gone = (locator) => locator.first().waitFor({ state: 'detached' });
const button = (page, name, exact = true) => page.getByRole('button', { name, exact });

describe('Munin', { concurrency: 4 }, () => {
  scenario('новый человек: знакомство и первый график', { store: null }, async ({ page, saved }) => {
    await page.getByLabel('Как тебя зовут?').fill('  Аня ');
    await page.getByLabel('Время подъёма').fill('07:30');
    await page.getByText('Готовые ветки обучения').click();
    await button(page, 'Начать').click();
    await seen(page.getByText('Подъём'));
    assert.equal((await saved('study_tracker_profile_v2')).name, 'Аня');
    assert.equal((await saved(TRACKS)).length, 2);
    await page.reload();
    await seen(page.getByText('Подъём'));
    assert.equal(await page.getByText('Привет! Это Munin').count(), 0);
  });

  scenario('данные 5.4 открываются без потерь', {}, async ({ page, go, saved }) => {
    await seen(page.getByText('Сделано 0 из 3'));
    await seen(page.getByText('Сверстать страницу')); // следующий шаг ветки в деле
    const s = await saved(SCHEDULE);
    assert.deepEqual(Object.keys(s.history), ['2026-12-21', '2026-12-22']);
    await go('Али');
    await seen(page.getByText('сделано 4 из 9'));
    await seen(page.getByText('2 дня подряд').or(page.getByText('дня подряд')));
  });

  scenario('дело: добавить, изменить, удалить, вернуть', {}, async ({ page, saved }) => {
    await page.keyboard.press('KeyN');
    await page.getByLabel('Название').fill('Почитать');
    await page.getByLabel('Начало').fill('21:00');
    await button(page, 'Сохранить').click();
    await seen(page.getByText('Почитать'));
    await button(page, 'Изменить: Почитать').click();
    await page.getByLabel('Название').fill('Книга');
    await button(page, 'Сохранить').click();
    await gone(page.getByText('Почитать'));
    await button(page, 'Изменить: Книга').click();
    await button(page, 'Удалить').click();
    await seen(page.getByText('удалено из графика'));
    assert.equal((await saved(SCHEDULE)).blocks.length, 3);
    await button(page, 'Вернуть').click();
    assert.equal((await saved(SCHEDULE)).blocks.at(-1).title, 'Книга');
    assert.equal((await saved(SCHEDULE)).blocks.at(-1).date, '2026-12-23');
  });

  scenario('форма дела: Esc закрывает, пустые дни объясняет', {}, async ({ page }) => {
    await button(page, 'Добавить дело').click();
    await page.keyboard.press('Escape');
    await gone(page.getByRole('dialog'));
    await button(page, 'Добавить дело').click();
    await page.getByLabel('Название').fill('Бег');
    await page.getByText('Повторять каждую неделю').click();
    const form = page.getByRole('dialog');
    await form.getByRole('button', { name: /^(Ср|среда)/i, pressed: true }).click();
    await button(page, 'Сохранить').click();
    await seen(form.getByRole('alert'));
  });

  scenario('отменить дело только на сегодня', {}, async ({ page }) => {
    await button(page, 'Изменить: Английский').click();
    await page.getByRole('button', { name: /Отменить/ }).last().click();
    await seen(page.getByText('Отменено: Английский, 17:00'));
    await seen(page.getByText('Сделано 0 из 2'));
    await page.keyboard.press('ArrowRight');
    await seen(page.getByText('В плане: 3'));
    await page.keyboard.press('KeyT');
    await button(page, 'Вернуть').first().click();
    await seen(page.getByText('Сделано 0 из 3'));
  });

  scenario('удаление дела не меняет прошлые итоги', {}, async ({ page, go }) => {
    await button(page, 'Изменить: Английский').click();
    await button(page, 'Удалить').click();
    await go('Али');
    await page.getByRole('button', { name: /вторник, 22 декабря/i }).last().click();
    await seen(page.getByRole('listitem').filter({ hasText: 'Английский' }));
  });

  scenario('поиск: Ctrl+K в русской раскладке, шаг в свёрнутой теме, дело', {}, async ({ page }) => {
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'л', code: 'KeyK', ctrlKey: true, bubbles: true })));
    await page.getByRole('combobox').fill('dom');
    await page.keyboard.press('Enter');
    await seen(page.getByRole('checkbox', { name: 'Работа с `DOM`' }));
    await page.keyboard.press('Control+KeyK');
    await page.getByRole('combobox').fill('английский');
    await page.keyboard.press('Enter');
    await seen(page.getByRole('heading', { name: 'Сегодня' }));
    await page.keyboard.press('Control+KeyK');
    await page.keyboard.press('Escape');
    await gone(page.getByRole('combobox'));
  });

  scenario('ветка: создать, темы списком, шаги', {}, async ({ page, go, saved }) => {
    await go('Ветки обучения');
    await button(page, 'Новая ветка').click();
    await page.getByLabel('Название').fill('Английский B1');
    await button(page, 'Создать').click();
    await button(page, 'Добавить тему').click();
    await page.getByLabel('Название').fill('Времена');
    await page.getByRole('dialog').getByRole('textbox').last().fill('- Present\n- Past\n\n3. Future');
    await page.getByRole('dialog').getByRole('button', { name: 'Добавить тему' }).click();
    await seen(page.getByRole('checkbox', { name: 'Future' }));
    // Форма для следующей темы пустая
    await button(page, 'Новая тема').click();
    assert.equal(await page.getByLabel('Название').inputValue(), '');
    await page.keyboard.press('Escape');

    await page.getByRole('checkbox', { name: 'Past' }).click();
    await seen(page.getByText('Пройдено 1 из 3'));
    await button(page, 'Действия: Past').click();
    await page.getByRole('menuitem', { name: 'Изменить' }).click();
    await page.getByLabel('Текст шага').fill('Не то');
    await page.keyboard.press('Escape');
    await seen(page.getByRole('checkbox', { name: 'Past' }));
    await button(page, 'Действия: Past').click();
    await page.getByRole('menuitem', { name: 'Выше' }).click();
    await button(page, 'Действия: Present').click();
    await page.getByRole('menuitem', { name: 'Удалить' }).click();
    await button(page, 'Вернуть').click();
    await page.getByLabel(/Новый шаг/).fill('Perfect');
    await page.keyboard.press('Enter');
    const tasks = (await saved(TRACKS)).at(-1).topics[0].tasks;
    assert.deepEqual(tasks.map((t) => t.title), ['Past', 'Present', 'Future', 'Perfect']);
    assert.ok(tasks[0].completedAt);
  });

  scenario('фильтр одной ветки не мешает другой, удаление можно вернуть', {}, async ({ page, go, saved }) => {
    await go('Ветки обучения');
    await page.getByText('Frontend с нуля').click();
    await page.getByLabel('Поиск по ветке').fill('нет такого');
    await seen(page.getByText('Ничего не нашлось'));
    await button(page, 'Все ветки').click();
    await page.getByText('Java: основы').click();
    await seen(page.getByRole('checkbox', { name: 'Циклы' }));
    await button(page, 'Действия с веткой').click();
    await page.getByRole('menuitem', { name: 'Удалить ветку' }).click();
    await seen(page.getByRole('heading', { name: 'Ветки обучения' }));
    assert.equal((await saved(TRACKS)).length, 1);
    await button(page, 'Вернуть').click();
    assert.deepEqual((await saved(TRACKS)).map((t) => t.id), ['t1', 't2']);
  });

  scenario('таймер дела: переживает перезапуск, ставит галочку, считает минуты', {}, async ({ page, saved }) => {
    await button(page, 'Таймер на 25 минут: Frontend').click();
    await seen(page.getByRole('timer'));
    await page.clock.fastForward(10 * 60_000);
    await page.reload();
    await page.getByRole('button', { name: /Таймер: осталось 1[45]:/ }).waitFor();
    // Ноутбук уснул и проснулся
    await page.clock.fastForward(20 * 60_000);
    await seen(page.getByText('Фокус окончен'));
    await seen(page.getByText('«Frontend» отмечено сделанным'));
    assert.deepEqual((await saved(SCHEDULE)).done['2026-12-23'], ['js']);
    assert.deepEqual(await saved('munin_focus_v1'), { '2026-12-23': 25 });
    await button(page, 'Хватит на сейчас').click();
    await gone(page.getByRole('dialog'));
  });

  scenario('таймер: прерванный фокус засчитан, замена другого спрашивает', {}, async ({ page, saved }) => {
    await button(page, 'Таймер на 25 минут: Frontend').click();
    await page.clock.fastForward(12 * 60_000);
    await button(page, 'Закрыть').click();
    await button(page, 'Таймер на 25 минут: Английский').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Отмена' }).click();
    await button(page, 'Таймер на 25 минут: Английский').click();
    await button(page, 'Начать новый').click();
    await seen(page.getByRole('dialog').getByText('Английский'));
    assert.deepEqual(await saved('munin_focus_v1'), { '2026-12-23': 12 });
    assert.equal((await saved(SCHEDULE)).done['2026-12-23'], undefined);
    await page.clock.runFor(3000);
    await button(page, 'Пауза').click();
    await seen(button(page, 'Продолжить'));
    await button(page, 'Сбросить').click();
    await seen(button(page, 'Начать'));
  });

  scenario('будильник: звонит, откладывается, «Встал» отмечает', { now: new Date(2026, 11, 24, 7, 58) }, async ({ page, saved }) => {
    await page.clock.runFor(2 * 60_000 + 6000);
    await button(page, 'Ещё 5 минут').click();
    await gone(page.getByRole('alertdialog'));
    await page.reload();
    await page.locator('header').waitFor();
    await page.clock.runFor(5 * 60_000);
    await button(page, 'Встал').click();
    await gone(page.getByRole('alertdialog'));
    assert.deepEqual((await saved(SCHEDULE)).done['2026-12-24'], ['wake-week']);
  });

  scenario('полночь: день сменился сам, вчерашний план записан', { now: new Date(2026, 11, 23, 23, 58) }, async ({ page, saved }) => {
    await page.clock.runFor(3 * 60_000);
    await seen(page.getByText(/четверг, 24 декабря/i));
    assert.equal((await saved(SCHEDULE)).history['2026-12-23'].length, 3);
  });

  const broken = { ...seed(), [TRACKS]: seed()[TRACKS].slice(0, -5) };
  scenario('испорченная запись: предупреждение, остальное на месте', { store: broken, allowErrors: true }, async ({ page, saved }) => {
    await seen(page.getByRole('alertdialog').getByText('ветки обучения'));
    await button(page, 'Понятно').click();
    await seen(page.getByText('Английский'));
    assert.equal(await page.evaluate((k) => localStorage.getItem(`${k}__broken`), TRACKS), broken[TRACKS]);
    assert.deepEqual(await saved(TRACKS), []);
  });

  scenario('одно кривое дело не роняет приложение', {
    store: { ...seed(), [SCHEDULE]: JSON.stringify({ ...JSON.parse(seed()[SCHEDULE]), blocks: [...JSON.parse(seed()[SCHEDULE]).blocks, { id: 'x', title: 'X', start: '10:00' }] }) },
    allowErrors: true,
  }, async ({ page }) => {
    await button(page, 'Понятно').click();
    await seen(page.getByText('Сделано 0 из 3'));
  });

  scenario('копия: сохранить, испортить данные, восстановить', {}, async ({ page, go, saved }) => {
    await go('Али');
    const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Сохранить копию').click()]);
    const file = await download.path();
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).tracks.length, 2);
    await go('Ветки обучения');
    await button(page, 'Действия с веткой «Java: основы»').click();
    await page.getByRole('menuitem', { name: 'Удалить' }).click();
    await go('Али');
    const input = page.locator('footer input[type=file]');
    await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await seen(page.getByText('Это не файл копии Munin'));
    await button(page, 'Понятно').click();
    await input.setInputFiles(file);
    const [before] = await Promise.all([page.waitForEvent('download'), button(page, 'Восстановить').click()]);
    assert.equal(JSON.parse(readFileSync(await before.path(), 'utf8')).tracks.length, 1);
    await seen(page.getByText('Данные восстановлены'));
    assert.equal((await saved(TRACKS)).length, 2);
  });

  scenario('полный сброс: копия и чистый старт', {}, async ({ page, go }) => {
    await go('Али');
    await button(page, 'Сбросить всё').click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Отмена' }).click();
    await button(page, 'Сбросить всё').click();
    await Promise.all([page.waitForEvent('download'), page.getByRole('alertdialog').getByRole('button', { name: 'Сбросить всё' }).click()]);
    await seen(page.getByText('Привет! Это Munin'));
    await button(page, 'Начать').click();
    await go('Ветки обучения');
    await seen(page.getByText('Веток пока нет'));
  });

  scenario('перенос на новое устройство: копия прямо из знакомства', { store: null }, async ({ page, saved }) => {
    const s = seed();
    const copy = { appName: 'Munin', version: 4, tracks: JSON.parse(s[TRACKS]), schedule: JSON.parse(s[SCHEDULE]), profile: { name: 'Али' }, activity: {} };
    await page.locator('form input[type=file]').setInputFiles({ name: 'c.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(copy)) });
    await button(page, 'Восстановить').click();
    await seen(page.getByText('Сделано 0 из 3'));
    assert.equal((await saved('study_tracker_profile_v2')).name, 'Али');
  });

  scenario('тема: схема, обои, свой файл и битый файл', { allowErrors: true }, async ({ page, go }) => {
    await go('Тема');
    await page.getByRole('button', { name: /Светлая/ }).click();
    await button(page, 'Ливень').click();
    await page.locator('html[data-theme=light][data-wallpaper]').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent')), '#ef4444');
    const png = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const x = c.getContext('2d');
      x.fillStyle = '#1060e0';
      x.fillRect(0, 0, 32, 32);
      return c.toDataURL().split(',')[1];
    });
    const input = page.locator('main input[type=file]');
    await input.setInputFiles({ name: 'моё.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    await seen(page.getByText('моё.png'));
    await page.waitForFunction(() => /^(#|rgb|hsl)/.test(document.documentElement.style.getPropertyValue('--accent')));
    await page.reload();
    await page.locator('html[data-theme=light][data-wallpaper]').waitFor();
    await go('Тема');
    await input.setInputFiles({ name: 'битое.mp4', mimeType: 'video/mp4', buffer: Buffer.from('не видео') });
    await seen(page.getByText('Эти обои не открылись'));
    await button(page, 'Понятно').click();
    await page.locator('html:not([data-wallpaper])').waitFor();
  });

  scenario('нет места в хранилище: предупреждение, а не тихая потеря', { allowErrors: true }, async ({ page }) => {
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('нет места', 'QuotaExceededError');
      };
    });
    await page.getByRole('checkbox', { name: /Английский/ }).click();
    await seen(page.getByText('в хранилище нет места'));
  });

  for (const phone of [false, true]) {
    scenario(`все экраны ${phone ? 'на телефоне' : 'на компьютере'}: ничего не вылезает, у кнопок есть имена`, { phone }, async ({ page, go }) => {
      const check = async (where) => {
        const bad = await page.evaluate(() => ({
          wide: document.documentElement.scrollWidth > window.innerWidth,
          cut: [...document.querySelectorAll('[role=dialog]')].flatMap((d) => {
            const { left, right } = d.getBoundingClientRect();
            return [...d.querySelectorAll('button, input:not(.sr-only, [type=file]), select, p')]
              .filter((e) => e.checkVisibility() && (e.getBoundingClientRect().right > right || e.getBoundingClientRect().left < left))
              .map((e) => e.outerHTML.slice(0, 120));
          }),
          nameless: [...document.querySelectorAll('button, input:not([type=file]), select, textarea')]
            .filter((e) => e.checkVisibility() && !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length || e.getAttribute('aria-hidden')))
            .map((e) => e.outerHTML.slice(0, 120)),
        }));
        assert.deepEqual(bad, { wide: false, cut: [], nameless: [] }, where);
      };
      await check('график');
      await button(page, 'Добавить дело').click();
      await check('форма дела');
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /Будильник/ }).click();
      await check('будильник');
      await page.keyboard.press('Escape');
      for (const name of ['Ветки обучения', 'Али', 'Тема', 'Таймер']) {
        await go(name);
        await check(name);
      }
      await page.keyboard.press('Escape');
      await go('Ветки обучения');
      await page.getByText('Frontend с нуля').click();
      await check('ветка');
    });
  }
});
