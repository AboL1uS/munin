import { DayCounts } from '../types';
import { todayKey } from './dates';
import { parseDayCounts } from './parse';
import { readJson, STORAGE_KEYS } from './storage';

/** Минуты фокуса по дням */
export const loadFocus = (): DayCounts => readJson(STORAGE_KEYS.focus, parseDayCounts, () => ({}));

export const addFocus = (log: DayCounts, minutes: number, key = todayKey()): DayCounts => ({
  ...log,
  [key]: (log[key] ?? 0) + minutes,
});
