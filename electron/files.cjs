// Файлы на диске: копии данных и план для Claude. Здесь нет Electron, поэтому это легко проверять тестами.
const fs = require('fs');
const path = require('path');

const KEEP = 7;
const KINDS = ['daily', 'before-import', 'before-reset', 'before-file', 'before-sync'];

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Сначала пишет рядом, потом подменяет: оборванная запись не испортит старый файл */
function writeSafely(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, text);
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch (err) {
      // На Windows файл мог на миг занять антивирус или OneDrive
      if (attempt < 5 && ['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) {
        sleep(60);
        continue;
      }
      fs.rmSync(tmp, { force: true });
      throw err;
    }
  }
}

const two = (n) => String(n).padStart(2, '0');
const dateOf = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const timeOf = (d) => `${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`;

/** Сохраняет копию и оставляет по 7 последних каждого вида. Возвращает путь к файлу. */
function saveBackup(dir, json, kind, now = new Date()) {
  if (typeof json !== 'string' || !KINDS.includes(kind)) throw new Error(`Неизвестная копия: ${kind}`);
  JSON.parse(json);
  const prefix = kind === 'daily' ? 'munin-' : `munin-${kind}-`;
  const file = path.join(dir, kind === 'daily' ? `${prefix}${dateOf(now)}.json` : `${prefix}${dateOf(now)}_${timeOf(now)}.json`);
  writeSafely(file, json);
  const mine = kind === 'daily' ? /^munin-\d{4}-\d{2}-\d{2}\.json$/ : new RegExp(`^${prefix}.*\\.json$`);
  const old = fs.readdirSync(dir).filter((f) => mine.test(f)).sort().reverse().slice(KEEP);
  for (const f of old) fs.rmSync(path.join(dir, f), { force: true });
  return file;
}

const readOrNull = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/**
 * plan.json: Munin пишет туда ветки и дела графика при каждом изменении.
 * Если файл поменял кто-то другой, onExternal получает новое содержимое.
 */
class PlanFile {
  constructor({ getDir, onExternal, log = () => {} }) {
    this.getDir = getDir;
    this.onExternal = onExternal;
    this.log = log;
    /** Содержимое, которое Munin уже видел или записал сам */
    this.known = null;
    this.mark = null;
    this.pending = null;
  }

  get file() {
    return path.join(this.getDir(), 'plan.json');
  }

  read() {
    this.known = readOrNull(this.file);
    return this.known;
  }

  /** Без force не затирает чужую правку, которую Munin ещё не видел: сначала отдаёт её */
  write(json, force = false) {
    JSON.parse(json);
    const current = readOrNull(this.file);
    if (!force && current !== null && current !== this.known) {
      this.known = current;
      this.onExternal(current);
      return false;
    }
    if (current !== json) writeSafely(this.file, json);
    this.known = json;
    return true;
  }

  /** Файл с ошибкой откладываем рядом, чтобы правки не пропали. Возвращает путь. */
  keepBroken(json) {
    const file = path.join(this.getDir(), 'plan-oshibka.json');
    writeSafely(file, json);
    return file;
  }

  /** Вызывается раз в секунду: отдаёт правку, когда файл дописали до конца */
  async poll() {
    let mark;
    try {
      const { mtimeMs, size } = await fs.promises.stat(this.file);
      mark = `${this.file}:${mtimeMs}:${size}`;
    } catch {
      return; // файла пока нет
    }
    if (mark === this.mark) return;
    if (mark !== this.pending) {
      this.pending = mark;
      return;
    }
    this.mark = mark;
    const text = readOrNull(this.file);
    if (text === null || text === this.known) return;
    this.known = text;
    this.onExternal(text);
  }

  watch(interval = 1000) {
    let busy = false;
    return setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await this.poll();
      } catch (err) {
        this.log('plan poll failed', err && err.stack);
      }
      busy = false;
    }, interval);
  }

  /** Папку сменили. Есть там план (например, с другого компьютера): берём его, нет: переносим текущий. */
  moved(previous) {
    const existing = readOrNull(this.file);
    if (existing === null) {
      if (previous !== null) writeSafely(this.file, previous);
      this.known = previous;
    } else if (existing !== previous) {
      this.known = existing;
      this.onExternal(existing);
    }
  }
}

/** Проверяет, что в папку можно писать */
function isWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.munin-test');
    fs.writeFileSync(probe, '');
    fs.rmSync(probe);
    return true;
  } catch {
    return false;
  }
}

module.exports = { saveBackup, PlanFile, isWritable, writeSafely };
