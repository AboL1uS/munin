// Проверяет программу для компьютера целиком: npm run build && npm run test:electron
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** Собранная программа (для проверки установщика). Не задана: запускаем из исходников. */
const packaged = process.env.MUNIN_APP;
const userData = mkdtempSync(path.join(tmpdir(), 'munin-test-'));
const dataDir = path.join(userData, 'Munin');
const planFile = path.join(dataDir, 'plan.json');
let app;
let page;

async function launch() {
  const args = [`--user-data-dir=${userData}`];
  if (process.platform === 'linux') args.unshift('--no-sandbox');
  if (!packaged) args.push(root);
  app = await electron.launch({ args, ...(packaged ? { executablePath: packaged } : {}) });
  page = await app.firstWindow();
  await page.waitForSelector('header');
}
const readPlan = () => JSON.parse(readFileSync(planFile, 'utf8'));
const copies = (kind) => readdirSync(dataDir).filter((f) => f.startsWith(kind));
async function until(what, check, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      if (await check()) return;
    } catch {
      // ещё не готово
    }
    if (Date.now() > end) assert.fail(`Не дождались: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

before(async () => {
  // Папка данных внутри временной: настоящие «Документы» не трогаем
  writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ dataDir }));
  await launch();
});
after(async () => {
  const exited = new Promise((r) => (app ? app.process().once('exit', r) : r()));
  await app?.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await exited;
  // Windows отпускает файлы не сразу после выхода программы
  rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

test('знакомство, plan.json и копия за сегодня', async () => {
  await page.getByLabel('Как тебя зовут?').fill('Тест');
  await page.getByText('Готовые ветки обучения').click();
  await page.getByRole('button', { name: 'Начать' }).click();
  await until('plan.json', () => readPlan().tracks.length === 2 && readPlan().schedule.length === 1);
  await until('копия', () => copies('munin-').length === 1);
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  assert.deepEqual(copies('munin-'), [`munin-${today}.json`]);
  assert.equal(await page.evaluate(() => navigator.language), 'ru');
});

test('правка plan.json подхватывается, перед ней сохраняется копия', async () => {
  const plan = readPlan();
  plan.schedule.push({ title: 'Дело из файла', category: 'review', days: [1, 2, 3, 4, 5, 6, 7], start: '10:00', duration: 30 });
  writeFileSync(planFile, `\uFEFF${JSON.stringify(plan)}`);
  await page.getByText('Дело из файла').waitFor();
  assert.equal(copies('munin-before-file').length, 1);
  await until('id у нового дела', () => readPlan().schedule.every((b) => b.id));
  await page.getByRole('button', { name: 'Отменить' }).click();
  await until('отмена', () => readPlan().schedule.length === 1);
});

test('ошибка в plan.json ничего не ломает, файл с ошибкой сохраняется рядом', async () => {
  const good = readFileSync(planFile, 'utf8');
  writeFileSync(planFile, good.replace('"tracks"', 'tracks'));
  await page.getByRole('alertdialog').getByText('В plan.json ошибка').waitFor();
  await page.getByRole('button', { name: 'Понятно' }).click();
  assert.ok(existsSync(path.join(dataDir, 'plan-oshibka.json')));
  await until('план снова целый', () => readFileSync(planFile, 'utf8') === good);
});

test('чужая правка не теряется, если Munin пишет файл в ту же секунду', async () => {
  const plan = readPlan();
  plan.tracks[0].title = 'Правка из файла';
  writeFileSync(planFile, JSON.stringify(plan));
  // Меняем план в Munin раньше, чем он заметил файл
  await page.keyboard.press('n');
  await page.getByLabel('Название').fill('Моё дело');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await until('правка из файла', () => readPlan().tracks[0].title === 'Правка из файла' && readPlan().tracks[0].id === plan.tracks[0].id);
  await page.getByLabel('Меню', { exact: true }).click();
  await page.getByRole('button', { name: 'Ветки обучения' }).click();
  await page.getByText('Правка из файла').first().waitFor();
});

test('размер окна запоминается, данные на месте после перезапуска', async () => {
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.setBounds({ x: 40, y: 30, width: 910, height: 640 });
    w.close();
  });
  await until('окно спрятано или закрыто', async () =>
    app.evaluate(({ BrowserWindow }) => !BrowserWindow.getAllWindows().some((w) => w.isVisible())).catch(() => true));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  await launch();
  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds());
  assert.equal(size.width, 910);
  await page.getByLabel('Меню', { exact: true }).click();
  await page.getByRole('button', { name: 'Ветки обучения' }).click();
  await page.getByText('Правка из файла').first().waitFor();
});

test('полный сброс сохраняет копию и начинает заново', async () => {
  await page.getByLabel('Меню', { exact: true }).click();
  await page.getByRole('button', { name: 'Тест' }).click();
  await page.getByRole('button', { name: 'Сбросить всё' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Сбросить всё' }).click();
  await page.getByText('Привет! Это Munin').waitFor();
  const [copy] = copies('munin-before-reset');
  assert.equal(JSON.parse(readFileSync(path.join(dataDir, copy), 'utf8')).tracks.length, 2);
  await page.getByRole('button', { name: 'Начать' }).click();
  // Старый план не возвращается: его заменил новый
  await until('чистый план', () => readPlan().tracks.length === 0);
});
