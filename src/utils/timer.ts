import { PomodoroMode } from '../types';
import { isObj } from './parse';
import { readJson, STORAGE_KEYS } from './storage';

export interface TimerTarget {
  dateKey: string;
  id: string;
  title: string;
}

/**
 * Состояние таймера. Пока он идёт, хранится время окончания, а не остаток:
 * сон ноутбука, свёрнутое окно и перезапуск отсчёт не сбивают.
 */
export interface TimerState {
  mode: PomodoroMode;
  /** Полная длина отсчёта, секунды */
  duration: number;
  /** Идёт: когда закончится (мс). Стоит: null */
  endsAt: number | null;
  /** Остаток на паузе, секунды */
  left: number;
  /** Дело из графика: в конце на нём появится галочка */
  target: TimerTarget | null;
  /** Чем закончился отсчёт. Пока не выбрали, что дальше, показываем итог */
  finished: PomodoroMode | null;
}

export const MODE_MINUTES: Record<PomodoroMode, number> = { focus: 25, short_break: 5, long_break: 15 };
const MIN_SECONDS = 60;
const MAX_SECONDS = 3 * 3600;

export const idleTimer = (mode: PomodoroMode = 'focus', target: TimerTarget | null = null): TimerState => ({
  mode, duration: MODE_MINUTES[mode] * 60, endsAt: null, left: MODE_MINUTES[mode] * 60, target, finished: null,
});

/** Остаток в секундах */
export const secondsLeft = (t: TimerState, now: number) =>
  t.endsAt === null ? t.left : Math.max(0, Math.ceil((t.endsAt - now) / 1000));

export const startTimer = (t: TimerState, now: number): TimerState =>
  t.endsAt !== null ? t : { ...t, finished: null, endsAt: now + t.left * 1000 };

export const pauseTimer = (t: TimerState, now: number): TimerState =>
  t.endsAt === null ? t : { ...t, left: secondsLeft(t, now), endsAt: null };

/** Прибавить или убавить время, на ходу или на паузе */
export function adjustTimer(t: TimerState, seconds: number, now: number): TimerState {
  const left = secondsLeft(t, now);
  const next = Math.min(MAX_SECONDS, Math.max(MIN_SECONDS, left + seconds));
  const duration = Math.max(MIN_SECONDS, t.duration + next - left);
  return { ...t, duration, left: next, endsAt: t.endsAt === null ? null : now + next * 1000 };
}

export const finishTimer = (t: TimerState): TimerState => ({ ...t, endsAt: null, left: 0, finished: t.mode });

/** Сколько минут фокуса уже прошло: засчитываем, если остановились раньше */
export const focusedMinutes = (t: TimerState, now: number) =>
  t.mode === 'focus' && !t.finished ? Math.floor((t.duration - secondsLeft(t, now)) / 60) : 0;

export const isIdle = (t: TimerState) => t.endsAt === null && !t.finished && t.left === t.duration;

export const formatClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function parseTimer(raw: unknown): TimerState {
  if (!isObj(raw)) return idleTimer();
  const mode = (['focus', 'short_break', 'long_break'] as const).find((m) => m === raw.mode) ?? 'focus';
  const base = idleTimer(mode);
  const seconds = (v: unknown, fallback: number) =>
    typeof v === 'number' && v >= 0 && v <= MAX_SECONDS * 2 ? Math.round(v) : fallback;
  const t = raw.target;
  return {
    mode,
    duration: seconds(raw.duration, base.duration) || base.duration,
    left: seconds(raw.left, base.left),
    endsAt: typeof raw.endsAt === 'number' ? raw.endsAt : null,
    target:
      isObj(t) && typeof t.dateKey === 'string' && typeof t.id === 'string' && typeof t.title === 'string'
        ? { dateKey: t.dateKey, id: t.id, title: t.title }
        : null,
    finished: raw.finished === mode ? mode : null,
  };
}

export const loadTimer = (): TimerState => readJson(STORAGE_KEYS.timer, parseTimer, idleTimer);
