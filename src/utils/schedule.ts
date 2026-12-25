import { addDays, addDaysToKey, clockOf, formatDateKey, isDateKey, isoDay, mondayOf, parseKey, toMinutes, toTime } from './dates';
import { isObj, parseBlocks, parseCategories, parseDayCounts, parseDayLists, parseHistory } from './parse';
import { readJson, readText, STORAGE_KEYS } from './storage';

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

/** Дело, каким оно было в прошедший день */
export type PlannedItem = Pick<ScheduleBlock, 'id' | 'title' | 'category' | 'start' | 'duration'>;

export interface ScheduleState {
  blocks: ScheduleBlock[];
  /** Дата -> id выполненных дел */
  done: Record<string, string[]>;
  /** Дата -> id дел, которые на этот день отменили */
  skipped: Record<string, string[]>;
  /** План прошедших дней: правка графика не меняет прошлое */
  history: Record<string, PlannedItem[]>;
  /** До версии 6: сколько дел было в плане в отмеченный день */
  totals?: Record<string, number>;
  /** Понедельник любой недели типа 1 */
  week1Monday: string;
  /** Учебная неделя: понедельник, у которого известен номер */
  studyWeek?: { monday: string; number: number };
  /** Свои типы дел */
  categories?: CustomCategory[];
  notify: boolean;
}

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
export const isGoal = (b: Pick<ScheduleBlock, 'category'>) => !['class', 'curator', 'routine'].includes(b.category);

export const endOf = (b: Pick<ScheduleBlock, 'start' | 'duration'>) => toTime(toMinutes(b.start) + b.duration);

const weeksBetween = (fromMonday: string, d: Date) =>
  Math.round((mondayOf(d).getTime() - parseKey(fromMonday).getTime()) / (7 * 86400000));

export const weekType = (s: ScheduleState, d: Date): 1 | 2 =>
  Math.abs(weeksBetween(s.week1Monday, d)) % 2 === 0 ? 1 : 2;

/** Номер учебной недели на дату (14, 15, 16…), если он задан */
export const studyWeekNumber = (s: ScheduleState, d: Date): number | null => {
  if (!s.studyWeek) return null;
  const n = s.studyWeek.number + weeksBetween(s.studyWeek.monday, d);
  return n > 0 ? n : null;
};

/** Дела по текущему графику на любой день, включая отменённые */
function plannedBlocks(s: ScheduleState, d: Date): ScheduleBlock[] {
  const key = formatDateKey(d);
  return s.blocks
    .filter((b) => {
      if (b.date) return b.date === key;
      if (!b.days.includes(isoDay(d))) return false;
      if (b.from && key < b.from) return false;
      if (b.until && key > b.until) return false;
      return !b.week || b.week === weekType(s, d);
    })
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Дела по текущему графику без отменённых на этот день */
export const blocksFor = (s: ScheduleState, d: Date): ScheduleBlock[] => {
  const skipped = s.skipped[formatDateKey(d)] ?? [];
  return plannedBlocks(s, d).filter((b) => !skipped.includes(b.id));
};

export const skippedFor = (s: ScheduleState, d: Date): ScheduleBlock[] => {
  const skipped = s.skipped[formatDateKey(d)] ?? [];
  return skipped.length ? plannedBlocks(s, d).filter((b) => skipped.includes(b.id)) : [];
};

/**
 * План дня для показа и итогов. Прошедший день берём из истории:
 * дело могли потом перенести или удалить, но в тот день оно было.
 */
export function planFor(s: ScheduleState, d: Date, today = new Date()): ScheduleBlock[] {
  const key = formatDateKey(d);
  const past = key < formatDateKey(today) ? s.history[key] : undefined;
  if (!past) return blocksFor(s, d);
  return past.map((item) => ({ ...s.blocks.find((b) => b.id === item.id), days: [], ...item }));
}

export interface DayResult {
  done: number;
  total: number;
  percent: number;
  /** false: день в будущем или до начала учёта */
  tracked: boolean;
}

/** Первый день с отметкой: раньше него итоги не считаются */
export const trackingStart = (s: ScheduleState, today: Date) =>
  Object.keys(s.done).filter((k) => s.done[k].length).sort()[0] || formatDateKey(today);

export function dayResult(s: ScheduleState, d: Date, today: Date, start = trackingStart(s, today)): DayResult {
  const key = formatDateKey(d);
  const now = formatDateKey(today);
  const doneIds = s.done[key] || [];
  const planned = planFor(s, d, today);
  const isPast = key < now;
  const done = isPast ? doneIds.length : planned.filter((b) => doneIds.includes(b.id)).length;
  const total = Math.max(done, (isPast && s.totals?.[key]) || planned.length);
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    tracked: key <= now && key >= start,
  };
}

const toPlanned = ({ id, title, category, start, duration }: ScheduleBlock): PlannedItem =>
  ({ id, title, category, start, duration });

/**
 * Записывает план всех прошедших дней, которых ещё нет в истории.
 * Вызывается при запуске и в полночь, до любых правок графика.
 */
export function closePastDays(s: ScheduleState, today = new Date()): ScheduleState {
  const now = formatDateKey(today);
  const history = { ...s.history };
  let changed = false;
  // Часы на компьютере могли временно уйти вперёд: сегодня и будущее в истории быть не должны
  for (const key of Object.keys(history)) {
    if (key < now) continue;
    delete history[key];
    changed = true;
  }
  for (let key = trackingStart(s, today); key < now; key = addDaysToKey(key, 1)) {
    if (history[key]) continue;
    history[key] = blocksFor(s, parseKey(key)).map(toPlanned);
    changed = true;
  }
  return changed ? { ...s, history } : s;
}

export function toggleDone(s: ScheduleState, key: string, id: string, on?: boolean): ScheduleState {
  const list = s.done[key] ?? [];
  const next = on ?? !list.includes(id);
  if (next === list.includes(id)) return s;
  return { ...s, done: { ...s.done, [key]: next ? [...list, id] : list.filter((x) => x !== id) } };
}

export function setSkipped(s: ScheduleState, key: string, id: string, on: boolean): ScheduleState {
  const list = (s.skipped[key] ?? []).filter((x) => x !== id);
  const skipped = { ...s.skipped, [key]: on ? [...list, id] : list };
  if (!skipped[key].length) delete skipped[key];
  return { ...s, skipped };
}

/** Разовое дело в прошедшем дне меняет и историю этого дня */
function syncHistory(s: ScheduleState, id: string, block: ScheduleBlock | null): ScheduleState['history'] {
  const old = s.blocks.find((b) => b.id === id);
  const history = { ...s.history };
  if (old?.date && history[old.date]) history[old.date] = history[old.date].filter((i) => i.id !== id);
  if (block?.date && history[block.date]) {
    history[block.date] = [...history[block.date].filter((i) => i.id !== id), toPlanned(block)]
      .sort((a, b) => a.start.localeCompare(b.start));
  }
  return history;
}

/** Добавляет дело или заменяет дело с тем же id */
export function upsertBlock(s: ScheduleState, block: ScheduleBlock): ScheduleState {
  const exists = s.blocks.some((b) => b.id === block.id);
  return {
    ...s,
    history: syncHistory(s, block.id, block),
    blocks: exists ? s.blocks.map((b) => (b.id === block.id ? block : b)) : [...s.blocks, block],
  };
}

export const removeBlock = (s: ScheduleState, id: string): ScheduleState => ({
  ...s,
  history: syncHistory(s, id, null),
  blocks: s.blocks.filter((b) => b.id !== id),
});

/** Дело, которое идёт сейчас, или ближайшее сегодня. Выполненные пропускаем. */
export function currentOrNext(s: ScheduleState, now: Date): { block: ScheduleBlock; active: boolean } | null {
  const done = s.done[formatDateKey(now)] ?? [];
  const list = blocksFor(s, now).filter((b) => !done.includes(b.id));
  const minute = now.getHours() * 60 + now.getMinutes();
  const active = list.filter((b) => {
    const start = toMinutes(b.start);
    return start <= minute && minute < start + b.duration;
  });
  // Если дела пересеклись, важнее то, что началось позже
  const block = active[active.length - 1];
  if (block) return { block, active: true };
  const next = list.find((b) => b.start > clockOf(now));
  return next ? { block: next, active: false } : null;
}

/** Первое свободное время в этот день для нового дела */
export function freeSlot(s: ScheduleState, d: Date, now: Date, duration: number): string {
  const isToday = formatDateKey(d) === formatDateKey(now);
  let at = 9 * 60;
  if (isToday) at = Math.max(at, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15);
  for (const b of blocksFor(s, d)) {
    const start = toMinutes(b.start);
    if (start - at >= duration) break;
    at = Math.max(at, start + b.duration);
  }
  // Поздний вечер: лучше предложить обычное время, чем полночь
  return at + duration <= 23 * 60 + 59 ? toTime(at) : '17:00';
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
  const counted = (key: string) => {
    const others = new Set(s.history[key]?.filter((b) => !isGoal(b)).map((b) => b.id));
    return (s.done[key] || []).some((id) => !otherIds.has(id) && !others.has(id));
  };
  const first = Object.keys(s.done).filter(counted).sort()[0];
  if (!first) return 0;
  const todayStr = formatDateKey(today);
  let streak = 0;
  let missed = 0;
  for (let d = today; formatDateKey(d) >= first; d = addDays(d, -1)) {
    const key = formatDateKey(d);
    if (counted(key)) {
      streak++;
      missed = 0;
    } else if (key !== todayStr && planFor(s, d, today).some(isGoal)) {
      if (++missed === 2) break;
    }
  }
  return streak;
}

/** Новый человек начинает с чистого графика */
export const emptySchedule = (): ScheduleState => ({
  week1Monday: formatDateKey(mondayOf(new Date())),
  notify: true,
  done: {},
  skipped: {},
  history: {},
  blocks: [],
});

/** Подъём в будни: звонит как будильник */
export const wakeBlock = (time: string): ScheduleBlock => ({
  id: 'wake-start', title: 'Подъём', category: 'routine', days: [1, 2, 3, 4, 5], start: time, duration: 15, alarm: true,
});

/** Пример графика студента: предлагается при знакомстве, чтобы посмотреть, как всё работает */
export const exampleSchedule = (): ScheduleState => ({
  ...emptySchedule(),
  blocks: [
    { ...wakeBlock('08:00'), id: 'wake-week' },
    { id: 'ex-class', title: 'Пары', category: 'class', days: [1, 2, 3, 4], start: '09:00', duration: 300 },
    {
      id: 'ex-self', title: 'Учёба: следующий шаг', category: 'self', days: [1, 3, 5], start: '16:00', duration: 45,
      notes: 'Минимум 25 минут уже засчитывается.',
    },
    { id: 'ex-english', title: 'Английский', category: 'english', days: [2, 4], start: '17:00', duration: 20 },
    { id: 'ex-gym', title: 'Спорт', category: 'gym', days: [2, 6], start: '18:00', duration: 60 },
    {
      id: 'ex-review', title: 'Итоги недели', category: 'review', days: [7], start: '18:00', duration: 15,
      notes: 'Что получилось, что мешало, что поменять на следующей неделе.',
    },
  ],
});

/** Приводит график из любого источника (хранилище, копия, сервер) к рабочему виду */
export function parseSchedule(raw: unknown, issues: string[]): ScheduleState {
  const base = emptySchedule();
  if (!isObj(raw)) {
    issues.push('график не читается');
    return base;
  }
  const week = isObj(raw.studyWeek) ? raw.studyWeek : null;
  const totals = parseDayCounts(raw.totals);
  return {
    blocks: parseBlocks(raw.blocks, issues),
    done: parseDayLists(raw.done),
    skipped: parseDayLists(raw.skipped),
    history: parseHistory(raw.history),
    ...(Object.keys(totals).length ? { totals } : {}),
    week1Monday: isDateKey(raw.week1Monday) ? raw.week1Monday : base.week1Monday,
    ...(week && isDateKey(week.monday) && typeof week.number === 'number'
      ? { studyWeek: { monday: week.monday, number: week.number } }
      : {}),
    categories: parseCategories(raw.categories),
    notify: raw.notify !== false,
  };
}

export const loadSchedule = (): ScheduleState =>
  closePastDays(readJson(STORAGE_KEYS.schedule, parseSchedule, emptySchedule));

/** Есть ли уже сохранённые данные (тогда знакомство не показываем) */
export const hasSavedData = () =>
  [STORAGE_KEYS.schedule, STORAGE_KEYS.tracks, STORAGE_KEYS.profile].some((k) => readText(k) !== null);
