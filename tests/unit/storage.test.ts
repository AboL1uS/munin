import { beforeEach, describe, expect, it, vi } from 'vitest';
import { brokenKey, readJson, setWriteErrorHandler, takeStorageProblems, writeJson } from '../../src/utils/storage';

const memory = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new DOMException('нет места', 'QuotaExceededError');
    memory.set(k, v);
  },
  removeItem: (k: string) => memory.delete(k),
});
vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  memory.clear();
  full = false;
  takeStorageProblems();
});

const list = (raw: unknown, issues: string[]) => {
  if (Array.isArray(raw)) return raw as number[];
  issues.push('не список');
  return [];
};

describe('хранилище', () => {
  it('битую запись откладывает, а не затирает', () => {
    memory.set('k', '[1,2');
    expect(readJson('k', list, () => [])).toEqual([]);
    writeJson('k', []);
    expect(memory.get(brokenKey('k'))).toBe('[1,2');
    expect(takeStorageProblems()).toMatchObject([{ key: 'k' }]);
    expect(takeStorageProblems()).toEqual([]);
  });
  it('целую запись читает молча', () => {
    memory.set('k', '[1]');
    expect(readJson('k', list, () => [])).toEqual([1]);
    expect(takeStorageProblems()).toEqual([]);
  });
  it('нет места: сообщает и не падает', () => {
    const warn = vi.fn();
    setWriteErrorHandler(warn);
    full = true;
    expect(writeJson('k', [1])).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });
});
