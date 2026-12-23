import { HttpError } from './errors.ts';

const WINDOW = 15 * 60_000;

/** Не даёт подбирать пароль: не больше limit неудач за 15 минут. Хранится в памяти, сервер один. */
export function createAttempts(limit: number) {
  const failed = new Map<string, { count: number; until: number }>();
  const forgetOld = () => {
    for (const [key, { until }] of failed) if (until < Date.now()) failed.delete(key);
  };
  return {
    check(key: string) {
      const entry = failed.get(key);
      if (!entry || entry.until < Date.now() || entry.count < limit) return;
      const minutes = Math.ceil((entry.until - Date.now()) / 60_000);
      throw new HttpError(429, `Слишком много попыток. Подожди ${minutes} мин.`);
    },
    fail(key: string) {
      forgetOld();
      const entry = failed.get(key) ?? { count: 0, until: Date.now() + WINDOW };
      entry.count++;
      failed.set(key, entry);
    },
    clear: (key: string) => void failed.delete(key),
  };
}
