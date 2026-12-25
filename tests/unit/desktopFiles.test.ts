import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface Plan {
  known: string | null;
  read(): string | null;
  write(json: string, force?: boolean): boolean;
  poll(): Promise<void>;
  moved(previous: string | null): void;
}
const { saveBackup, PlanFile } = createRequire(import.meta.url)('../../electron/files.cjs') as {
  saveBackup(dir: string, json: string, kind: string, now?: Date): string;
  PlanFile: new (o: { getDir: () => string; onExternal: (json: string) => void }) => Plan;
};

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'munin-files-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('копии на диске', () => {
  it('имя по местной дате, хранит 7 последних каждого вида и не трогает чужие файлы', () => {
    writeFileSync(path.join(dir, 'munin-notes.json'), '{}');
    for (let d = 1; d <= 9; d++) saveBackup(dir, '{}', 'daily', new Date(2026, 11, d, 0, 30));
    saveBackup(dir, '{}', 'before-reset', new Date(2026, 11, 9, 1, 2, 3));
    const files = readdirSync(dir);
    expect(files.filter((f) => /^munin-\d/.test(f))).toEqual([3, 4, 5, 6, 7, 8, 9].map((d) => `munin-2026-12-0${d}.json`));
    expect(files).toContain('munin-before-reset-2026-12-09_01-02-03.json');
    expect(files).toContain('munin-notes.json');
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
  });
  it('испорченные данные не затирают хорошую копию', () => {
    const now = new Date(2026, 11, 9);
    const file = saveBackup(dir, '{"a":1}', 'daily', now);
    expect(() => saveBackup(dir, '{', 'daily', now)).toThrow();
    expect(() => saveBackup(dir, '{}', '../../x', now)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('{"a":1}');
  });
});

describe('plan.json на диске', () => {
  const setup = () => {
    const onExternal = vi.fn();
    return { onExternal, plan: new PlanFile({ getDir: () => dir, onExternal }), file: path.join(dir, 'plan.json') };
  };
  it('чужую правку не затирает, а отдаёт', () => {
    const { plan, onExternal, file } = setup();
    expect(plan.write('{"v":1}')).toBe(true);
    writeFileSync(file, '{"v":"чужая"}');
    expect(plan.write('{"v":2}')).toBe(false);
    expect(onExternal).toHaveBeenCalledWith('{"v":"чужая"}');
    expect(plan.write('{"v":3}', true)).toBe(true);
    expect(readFileSync(file, 'utf8')).toBe('{"v":3}');
  });
  it('ждёт, пока файл допишут, и сообщает один раз', async () => {
    const { plan, onExternal, file } = setup();
    plan.write('{}');
    await plan.poll();
    await plan.poll();
    writeFileSync(file, '{"a"');
    await plan.poll();
    writeFileSync(file, '{"a":1}');
    await plan.poll();
    expect(onExternal).not.toHaveBeenCalled();
    await plan.poll();
    await plan.poll();
    expect(onExternal.mock.calls).toEqual([['{"a":1}']]);
  });
  it('новая папка: свой план переносит, чужой подхватывает', () => {
    const { plan, onExternal } = setup();
    plan.write('{"v":1}');
    const old = dir;
    dir = mkdtempSync(path.join(tmpdir(), 'munin-files-'));
    plan.moved(plan.known);
    expect(readFileSync(path.join(dir, 'plan.json'), 'utf8')).toBe('{"v":1}');
    writeFileSync(path.join(old, 'plan.json'), '{"v":"старый"}');
    rmSync(dir, { recursive: true });
    dir = old;
    plan.moved('{"v":1}');
    expect(onExternal).toHaveBeenCalledWith('{"v":"старый"}');
    expect(existsSync(path.join(dir, 'plan.json'))).toBe(true);
  });
});
