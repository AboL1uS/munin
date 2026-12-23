/** Даты в местном времени. Ключ дня всегда ГГГГ-ММ-ДД. */
export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export const todayKey = () => formatDateKey(new Date());

export const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addDaysToKey = (key: string, n: number) => formatDateKey(addDays(parseKey(key), n));
/** 1 = понедельник … 7 = воскресенье */
export const isoDay = (d: Date) => d.getDay() || 7;
export const mondayOf = (d: Date) => addDays(d, 1 - isoDay(d));

export const isTime = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Настоящая дата: 2026-02-31 не пройдёт */
export const isDateKey = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && formatDateKey(parseKey(v)) === v;

export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const toTime = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const clockOf = (d: Date) => toTime(d.getHours() * 60 + d.getMinutes());

/** Время дня `time` в день `day` */
export const dateAt = (day: Date, time: string) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(time.slice(0, 2)), Number(time.slice(3)));

/** Выбирает форму слова: plural(3, 'тема', 'темы', 'тем') */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  return last >= 2 && last <= 4 ? few : many;
}

/** «1 тема», «3 темы», «5 тем» */
export const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`;

/** 95 → «1 ч 35 мин» */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = Math.round(total % 60);
  if (!h) return `${m} мин`;
  return m ? `${h} ч ${m} мин` : `${h} ч`;
}

export const longDate = (d: Date) =>
  d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

/** «только что», «в 14:20», «вчера в 14:20», «21 декабря» */
export function formatMoment(at: number, now: Date): string {
  if (now.getTime() - at < 60_000) return 'только что';
  const date = new Date(at);
  const key = formatDateKey(date);
  if (key === formatDateKey(now)) return `в ${clockOf(date)}`;
  if (key === formatDateKey(addDays(now, -1))) return `вчера в ${clockOf(date)}`;
  return longDate(date);
}
