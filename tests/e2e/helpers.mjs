import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webm': 'video/webm', '.woff2': 'font/woff2' };

/** Отдаёт собранное приложение из dist */
export async function serveDist() {
  if (!existsSync(path.join(dist, 'index.html'))) throw new Error('Сначала npm run build');
  const server = createServer((req, res) => {
    const file = path.join(dist, new URL(req.url, 'http://x').pathname.replace(/\/$/, '/index.html'));
    if (!file.startsWith(dist) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

export const launchBrowser = () => {
  const local = process.env.CHROMIUM_PATH ?? '/opt/pw-browsers/chromium';
  return chromium.launch(existsSync(local) ? { executablePath: local } : { channel: 'chrome' });
};

/** Среда, 23 декабря 2026, 16:10 */
export const NOW = new Date(2026, 11, 23, 16, 10, 0);
const task = (id, title, completed = false) => ({ id, title, completed, createdAt: 1 });

/** Данные версии 5.4: так они выглядят у тех, кто обновится */
export const seed = () => ({
  munin_welcome: 'done',
  munin_starter_tracks_v2: '1',
  odin_activity_log_v1: '{"2026-12-22":3}',
  study_tracker_profile_v2: JSON.stringify({ name: 'Али', role: 'Frontend', avatar: null, joinedAt: 1 }),
  munin_schedule_v1: JSON.stringify({
    week1Monday: '2026-12-21', notify: true,
    done: { '2026-12-21': ['js', 'en'], '2026-12-22': ['js', 'en'] }, totals: { '2026-12-21': 3 },
    blocks: [
      { id: 'wake-week', title: 'Подъём', category: 'routine', days: [1, 2, 3, 4, 5], start: '08:00', duration: 15 },
      { id: 'js', title: 'Frontend', category: 'self', days: [1, 2, 3, 4, 5, 6, 7], start: '16:00', duration: 45, trackId: 't1' },
      { id: 'en', title: 'Английский', category: 'english', days: [1, 2, 3, 4, 5], start: '17:00', duration: 20 },
    ],
  }),
  study_tracker_tracks_v2: JSON.stringify([
    {
      id: 't1', title: 'Frontend с нуля', category: 'Frontend', description: '', createdAt: 1, topics: [
        { id: 'g1', title: 'Вёрстка', tasks: [task('a', 'Семантика', true), task('b', 'Сверстать страницу')] },
        { id: 'g2', title: 'JavaScript', isCollapsed: true, tasks: [task('c', 'Работа с `DOM`')] },
      ],
    },
    { id: 't2', title: 'Java: основы', category: 'Java', description: '', createdAt: 1, topics: [{ id: 'j1', title: 'Синтаксис', tasks: [task('k', 'Циклы', true)] }] },
  ]),
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/** Открывает приложение с данными. store: null — как у нового человека. */
export async function openApp(browser, url, { store = seed(), phone = false, now = NOW, permissions = [], init } = {}) {
  const context = await browser.newContext({
    ...(phone ? PHONE : { viewport: { width: 1280, height: 840 } }), locale: 'ru-RU', reducedMotion: 'reduce', acceptDownloads: true, permissions,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.clock.install({ time: now });
  if (init) await page.addInitScript(init);
  if (store) {
    await page.addInitScript((data) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      for (const key of Object.keys(data)) localStorage.setItem(key, data[key]);
    }, store);
  }
  await page.goto(url);
  await page.locator('header').waitFor();

  const go = async (name) => {
    await page.getByLabel('Меню', { exact: true }).click();
    await page.getByRole('navigation').getByRole('button', { name }).click();
  };
  const saved = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  return { page, go, saved, errors, close: () => context.close() };
}
