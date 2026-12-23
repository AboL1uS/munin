/**
 * Единая точка работы с localStorage.
 * Чтение: битую запись не затираем, а откладываем копию и сообщаем об этом.
 * Запись: если места нет, приложение не падает, а человек видит предупреждение.
 */

export const STORAGE_KEYS = {
  schedule: 'munin_schedule_v1',
  tracks: 'study_tracker_tracks_v2',
  profile: 'study_tracker_profile_v2',
  activeTrack: 'study_tracker_active_track_id',
  focus: 'munin_focus_v1',
  timer: 'munin_timer_v1',
  timerSound: 'munin_timer_sound',
  alarm: 'munin_alarm_v1',
  snooze: 'munin_snooze_v1',
  theme: 'odin_study_theme_id',
  wallpaper: 'munin_wallpaper_v1',
  welcome: 'munin_welcome',
  lastBackup: 'munin_last_backup',
  sync: 'munin_sync_v1',
} as const;

/** Сюда откладываем запись, которую не удалось прочитать целиком */
export const brokenKey = (key: string) => `${key}__broken`;

export interface StorageProblem {
  key: string;
  /** Что именно не прочиталось */
  details: string;
}

const problems: StorageProblem[] = [];
/** Проблемы, найденные при запуске: приложение показывает их один раз */
export const takeStorageProblems = () => problems.splice(0);
/** Нет ли среди этих записей пропавших или испорченных. Спрашивать до первой записи в хранилище. */
export const isDamaged = (keys: string[]) => keys.some((key) => readText(key) === null || problems.some((p) => p.key === key));

let onWriteError: (() => void) | null = null;
export const setWriteErrorHandler = (fn: (() => void) | null) => {
  onWriteError = fn;
};

export function readText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeText(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (e) {
    console.error(`Не сохранилось: ${key}`, e);
    onWriteError?.();
    return false;
  }
}

export const removeKey = (key: string) => {
  try {
    localStorage.removeItem(key);
  } catch {
    // хранилище недоступно: удалять нечего
  }
};

export const writeJson = (key: string, value: unknown) => writeText(key, JSON.stringify(value));

/**
 * Читает запись и приводит её к нужному виду.
 * `parse` складывает в issues всё, что пришлось выбросить или исправить.
 */
export function readJson<T>(key: string, parse: (raw: unknown, issues: string[]) => T, fallback: () => T): T {
  const text = readText(key);
  if (text === null) return fallback();
  const issues: string[] = [];
  let result: T;
  try {
    result = parse(JSON.parse(text), issues);
  } catch (e) {
    issues.push(e instanceof Error ? e.message : String(e));
    result = fallback();
  }
  if (issues.length) {
    console.error(`Запись ${key} повреждена:`, issues);
    try {
      localStorage.setItem(brokenKey(key), text);
    } catch {
      // нет места: исходная запись пока остаётся на своём месте
    }
    problems.push({ key, details: issues.slice(0, 5).join('; ') });
  }
  return result;
}
