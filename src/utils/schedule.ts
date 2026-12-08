import { formatDateKey } from './activity';

export type BuiltinCategory =
  | 'java' | 'self' | 'english' | 'gym' | 'review' | 'class' | 'curator' | 'routine';
/** Встроенный тип или свой (id вида `c-1712345678`) */
export type BlockCategory = BuiltinCategory | (string & {});

/** Свой тип дела, который человек добавил сам */
export interface CustomCategory {
  id: string;
  label: string;
  color: string;
}

export interface ScheduleBlock {
  id: string;
  title: string;
  category: BlockCategory;
  /** 1 = Пн … 7 = Вс */
  days: number[];
  /** Разовое дело на конкретную дату (тогда days не используется) */
  date?: string;
  start: string; // HH:MM
  duration: number; // минуты
  /** 1 или 2, если блок идёт через неделю */
  week?: 1 | 2;
  from?: string;
  until?: string;
  notes?: string;
  /** Ветка обучения, из которой берётся следующий шаг */
  trackId?: string;
  /** Звонит как будильник. По умолчанию звонит только подъём */
  alarm?: boolean;
}

export interface ScheduleState {
  blocks: ScheduleBlock[];
  /** Дата -> id выполненных дел */
  done: Record<string, string[]>;
  /** Сколько дел было в плане в отмеченный день: правка графика не меняет прошлое */
  totals?: Record<string, number>;
  /** Понедельник любой недели типа 1 */
  week1Monday: string;
  /** Устарело: сдвиг пар убран, время ставится вручную */
  classShift?: 0 | 60;
  /** Учебная неделя: понедельник, у которого известен номер */
  studyWeek?: { monday: string; number: number };
  /** Свои типы дел */
  categories?: CustomCategory[];
  notify: boolean;
}

export const SCHEDULE_STORAGE_KEY = 'munin_schedule_v1';

export const CATEGORY_META: Record<BuiltinCategory, { label: string; color: string }> = {
  java: { label: 'Java', color: '#f59e0b' },
  self: { label: 'Самообучение', color: '#38bdf8' },
  english: { label: 'Английский', color: '#a78bfa' },
  gym: { label: 'Зал', color: '#22c55e' },
  review: { label: 'Дело', color: '#f472b6' },
  class: { label: 'Пары', color: '#94a3b8' },
  curator: { label: 'Куратор', color: '#94a3b8' },
  routine: { label: 'Режим', color: '#64748b' },
};

/** Цвета для своих типов */
export const CATEGORY_COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#38bdf8', '#6366f1', '#a78bfa', '#f472b6', '#94a3b8',
];

/** Название и цвет типа: встроенного или своего */
export const categoryMeta = (s: ScheduleState, id: BlockCategory): { label: string; color: string } =>
  CATEGORY_META[id as BuiltinCategory] ??
  s.categories?.find((c) => c.id === id) ?? { label: 'Дело', color: CATEGORY_META.review.color };

/** Все типы для выбора в форме */
export const allCategories = (s: ScheduleState) => [
  ...Object.entries(CATEGORY_META).map(([id, m]) => ({ id, ...m, custom: false })),
  ...(s.categories || []).map((c) => ({ ...c, custom: true })),
];

/** Цвет выполнения: 0% красный, 50% жёлтый, 100% зелёный */
export const percentColor = (percent: number) =>
  `hsl(${Math.round(Math.max(0, Math.min(100, percent)) * 1.2)} 75% 48%)`;

export const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

/** Свои дела: по ним считается серия дней. */
export const isGoal = (b: ScheduleBlock) => !['class', 'curator', 'routine'].includes(b.category);

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const parseKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d: Date, n: number) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const isoDay = (d: Date) => d.getDay() || 7;
export const mondayOf = (d: Date) => addDays(d, 1 - isoDay(d));

export const weekType = (s: ScheduleState, d: Date): 1 | 2 => {
  const weeks = Math.round(
    (mondayOf(d).getTime() - parseKey(s.week1Monday).getTime()) / (7 * 86400000)
  );
  return Math.abs(weeks) % 2 === 0 ? 1 : 2;
};

/** Номер учебной недели на дату (14, 15, 16…), если он задан */
export const studyWeekNumber = (s: ScheduleState, d: Date): number | null => {
  if (!s.studyWeek) return null;
  const weeks = Math.round((mondayOf(d).getTime() - parseKey(s.studyWeek.monday).getTime()) / (7 * 86400000));
  const n = s.studyWeek.number + weeks;
  return n > 0 ? n : null;
};

export const startOf = (s: ScheduleState, b: ScheduleBlock) =>
  b.start;
export const endOf = (s: ScheduleState, b: ScheduleBlock) =>
  toTime(toMin(startOf(s, b)) + b.duration);

export function blocksFor(s: ScheduleState, d: Date): ScheduleBlock[] {
  const key = formatDateKey(d);
  return s.blocks
    .filter((b) => {
      if (b.date) return b.date === key;
      if (!b.days.includes(isoDay(d))) return false;
      if (b.from && key < b.from) return false;
      if (b.until && key > b.until) return false;
      return !b.week || b.week === weekType(s, d);
    })
    .sort((a, b) => startOf(s, a).localeCompare(startOf(s, b)));
}

export interface DayResult {
  done: number;
  total: number;
  percent: number;
  /** false: день в будущем или до начала учёта */
  tracked: boolean;
}

export const trackingStart = (s: ScheduleState, today: Date) =>
  Object.keys(s.done).filter((k) => s.done[k].length).sort()[0] || formatDateKey(today);

export function dayResult(s: ScheduleState, d: Date, today: Date): DayResult {
  const key = formatDateKey(d);
  const todayKey = formatDateKey(today);
  const doneIds = s.done[key] || [];
  const planned = blocksFor(s, d);
  const isPast = key < todayKey;
  const done = isPast ? doneIds.length : planned.filter((b) => doneIds.includes(b.id)).length;
  const total = Math.max(done, (isPast && s.totals?.[key]) || planned.length);
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    tracked: key <= todayKey && key >= trackingStart(s, today),
  };
}

const DEFAULT_TRACKS: Partial<Record<string, string>> = {
  java: 'starter-java',
  self: 'starter-frontend',
};
export const trackIdOf = (b: ScheduleBlock) => b.trackId ?? DEFAULT_TRACKS[b.category] ?? '';

/**
 * Считает дни, где сделано хотя бы одно своё дело. Один пропуск серию не рвёт,
 * два подряд рвут. Дни без своих дел (например, среда) не учитываются.
 */
export function scheduleStreak(s: ScheduleState, today = new Date()): number {
  const otherIds = new Set(s.blocks.filter((b) => !isGoal(b)).map((b) => b.id));
  const counted = (key: string) => (s.done[key] || []).some((id) => !otherIds.has(id));
  const keys = Object.keys(s.done).filter(counted).sort();
  if (!keys.length) return 0;
  let streak = 0;
  let missed = 0;
  for (let d = today; formatDateKey(d) >= keys[0]; d = addDays(d, -1)) {
    const key = formatDateKey(d);
    if (counted(key)) {
      streak++;
      missed = 0;
    } else if (key !== formatDateKey(today) && blocksFor(s, d).some(isGoal)) {
      if (++missed === 2) break;
    }
  }
  return streak;
}

const block = (
  id: string, title: string, category: BlockCategory, days: number[],
  start: string, duration: number, extra: Partial<ScheduleBlock> = {}
): ScheduleBlock => ({ id, title, category, days, start, duration, ...extra });

/** Пример графика студента: предлагается при знакомстве, чтобы посмотреть, как всё работает */
export const exampleSchedule = (): ScheduleState => ({
  ...emptySchedule(),
  blocks: [
    block('wake-week', 'Подъём', 'routine', [1, 2, 3, 4, 5], '08:00', 15, { alarm: true }),
    block('ex-class', 'Пары', 'class', [1, 2, 3, 4], '09:00', 300),
    block('ex-self', 'Учёба: следующий шаг', 'self', [1, 3, 5], '16:00', 45, {
      notes: 'Минимум 25 минут уже засчитывается.',
    }),
    block('ex-english', 'Английский', 'english', [2, 4], '17:00', 20),
    block('ex-gym', 'Спорт', 'gym', [2, 6], '18:00', 60),
    block('ex-review', 'Итоги недели', 'review', [7], '18:00', 15, {
      notes: 'Что получилось, что мешало, что поменять на следующей неделе.',
    }),
  ],
});

export function loadSchedule(): ScheduleState {
  try {
    const saved = JSON.parse(localStorage.getItem(SCHEDULE_STORAGE_KEY) || 'null');
    if (saved && Array.isArray(saved.blocks)) {
      return { ...emptySchedule(), ...saved };
    }
  } catch (e) {
    console.error('Error loading schedule:', e);
  }
  return emptySchedule();
}

/** Новый человек начинает с чистого графика */
export const emptySchedule = (): ScheduleState => ({
  week1Monday: formatDateKey(mondayOf(new Date())),
  notify: true,
  done: {},
  blocks: [],
});

/** Подъём в будни: звонит как будильник */
export const wakeBlock = (time: string): ScheduleBlock =>
  block('wake-start', 'Подъём', 'routine', [1, 2, 3, 4, 5], time, 15, { alarm: true });


/** Есть ли уже сохранённые данные (тогда знакомство не показываем) */
export const hasSavedData = () =>
  ['munin_schedule_v1', 'study_tracker_tracks_v2', 'study_tracker_profile_v2'].some(
    (k) => localStorage.getItem(k) !== null
  );

export function showNotification(title: string, body: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, { body });
  } catch (e) {
    console.debug('Notification failed:', e);
  }
}
