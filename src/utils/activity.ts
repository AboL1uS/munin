import { ActivityMap } from '../types';

export const ACTIVITY_STORAGE_KEY = 'odin_activity_log_v1';

export function getTodayKey(): string {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function loadActivityLog(): ActivityMap {
  try {
    const saved = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (saved) {
      return stripSampleActivity(JSON.parse(saved));
    }
  } catch (e) {
    console.error('Error loading activity log:', e);
  }

  return {};
}

/**
 * Раньше при первом запуске журнал заполнялся случайными «активными» днями.
 * Если этот узор на месте, убираем его. Настоящих записей до первого запуска быть не может.
 */
export function stripSampleActivity(log: ActivityMap): ActivityMap {
  const keys = Object.keys(log).sort();
  if (!keys.length) return log;
  const [y, m, d] = keys[0].split('-').map(Number);
  const dayKey = (offset: number) => formatDateKey(new Date(y, m - 1, d + 21 - offset));
  const sample = [1, 2, 4, 5, 7, 8, 9, 11, 12, 14, 15, 16, 18, 19, 21].map(dayKey);
  const firstRun = dayKey(0);
  const before = keys.filter((k) => k < firstRun);
  const matches =
    before.length === sample.length && sample.every((k) => log[k] >= 2 && log[k] <= 5);
  return matches ? Object.fromEntries(Object.entries(log).filter(([k]) => k >= firstRun)) : log;
}

export function saveActivityLog(log: ActivityMap): void {
  try {
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(log));
  } catch (e) {
    console.error('Error saving activity log:', e);
  }
}

export function logActivityIncrement(delta: number = 1): ActivityMap {
  const current = loadActivityLog();
  const today = getTodayKey();
  const nextVal = Math.max(0, (current[today] || 0) + delta);
  current[today] = nextVal;
  saveActivityLog(current);
  return { ...current };
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalActiveDays: number;
  totalActions: number;
}

export function calculateStreaks(activity: ActivityMap): StreakStats {
  const dates = Object.keys(activity).sort();
  if (dates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, totalActiveDays: 0, totalActions: 0 };
  }

  const todayStr = getTodayKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatDateKey(yesterday);

  let totalActions = 0;
  let totalActiveDays = 0;
  for (const count of Object.values(activity)) {
    if (count > 0) {
      totalActions += count;
      totalActiveDays += 1;
    }
  }

  // Calculate current streak
  let currentStreak = 0;
  const checkDate = new Date();
  // If today has activity, start from today. Else if yesterday has activity, start from yesterday.
  if ((activity[todayStr] || 0) > 0) {
    // start from today
  } else if ((activity[yesterdayStr] || 0) > 0) {
    checkDate.setDate(checkDate.getDate() - 1);
  } else {
    // streak broken
    checkDate.setDate(checkDate.getDate() - 1000);
  }

  while (true) {
    const key = formatDateKey(checkDate);
    if ((activity[key] || 0) > 0) {
      currentStreak++;
      checkDate.setDate(checkDate.getDate() - 1);
    } else {
      break;
    }
  }

  // Calculate longest streak
  let longestStreak = 0;
  let tempStreak = 0;
  const sortedDates = Object.keys(activity)
    .filter((k) => activity[k] > 0)
    .sort();

  if (sortedDates.length > 0) {
    tempStreak = 1;
    longestStreak = 1;
    for (let i = 1; i < sortedDates.length; i++) {
      const prev = new Date(sortedDates[i - 1]);
      const curr = new Date(sortedDates[i]);
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) {
        tempStreak++;
        if (tempStreak > longestStreak) longestStreak = tempStreak;
      } else {
        tempStreak = 1;
      }
    }
  }

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    totalActiveDays,
    totalActions,
  };
}
