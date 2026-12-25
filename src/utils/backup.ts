import { DayCounts, LearningTrack, ThemeId, UserProfile } from '../types';
import { AlarmSettings, parseAlarm } from './alarm';
import { formatDateKey } from './dates';
import { isAndroidApp } from './nativeAlarm';
import { isObj, parseDayCounts, parseProfile, parseTracks } from './parse';
import { parseSchedule, ScheduleState } from './schedule';
import { readText, STORAGE_KEYS } from './storage';
import { isThemeId } from './theme';
import { parseWallpaper, WallpaperSettings } from './wallpaper';

export type BackupKind = 'daily' | 'before-import' | 'before-reset' | 'before-file' | 'before-sync';

/** Всё, что попадает в копию */
export interface MuninData {
  theme: ThemeId;
  wallpaper: WallpaperSettings;
  focus: DayCounts;
  profile: UserProfile;
  tracks: LearningTrack[];
  schedule: ScheduleState;
  alarm: AlarmSettings;
}

export const serializeBackup = (data: MuninData) =>
  JSON.stringify({ appName: 'Munin', version: 5, exportedAt: new Date().toISOString(), ...data }, null, 2);

/**
 * Проверяет файл копии до того, как он что-то перезапишет.
 * Старая копия без графика (версии 1.0) вернёт schedule: undefined.
 */
export function parseBackup(
  json: string
): { error: string } | { data: Partial<MuninData> & { tracks: LearningTrack[] }; issues: string[] } {
  let raw: unknown;
  try {
    raw = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    return { error: 'Не получилось прочитать файл: это не JSON.' };
  }
  if (!isObj(raw) || !Array.isArray(raw.tracks)) return { error: 'Это не файл копии Munin.' };
  const issues: string[] = [];
  return {
    data: {
      tracks: parseTracks(raw.tracks, issues),
      ...(raw.schedule !== undefined ? { schedule: parseSchedule(raw.schedule, issues) } : {}),
      ...(isObj(raw.profile) ? { profile: parseProfile(raw.profile) } : {}),
      ...(isObj(raw.focus) ? { focus: parseDayCounts(raw.focus) } : {}),
      ...(isThemeId(raw.theme) ? { theme: raw.theme } : {}),
      ...(isObj(raw.wallpaper) ? { wallpaper: parseWallpaper(raw.wallpaper) } : {}),
      ...(isObj(raw.alarm) ? { alarm: parseAlarm(raw.alarm) } : {}),
    },
    issues,
  };
}

const KEEP = 7;
const FOLDER = 'Munin';

/** Телефон: «Документы/Munin», как на компьютере. По 7 последних копий каждого вида. */
async function saveOnPhone(json: string, kind: BackupKind): Promise<string> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')}`;
  const prefix = kind === 'daily' ? 'munin-' : `munin-${kind}-`;
  const name = kind === 'daily' ? `munin-${formatDateKey(now)}.json` : `${prefix}${formatDateKey(now)}_${time}.json`;
  const path = `${FOLDER}/${name}`;
  const directory = Directory.Documents;
  await Filesystem.writeFile({ path, data: json, directory, encoding: Encoding.UTF8, recursive: true });
  try {
    const { files } = await Filesystem.readdir({ path: FOLDER, directory });
    const same = files
      .map((f) => f.name)
      .filter((f) => (kind === 'daily' ? /^munin-\d{4}-\d{2}-\d{2}\.json$/.test(f) : f.startsWith(prefix)))
      .sort()
      .reverse();
    await Promise.all(same.slice(KEEP).map((f) => Filesystem.deleteFile({ path: `${FOLDER}/${f}`, directory })));
  } catch (e) {
    // Старые копии не удалились: новая уже на месте, это не ошибка
    console.debug('Старые копии не удалены:', e);
  }
  return `Документы/${path}`;
}

/** Сохраняет копию. Вернёт, где она лежит, или null, если не получилось. */
export async function saveBackup(json: string, kind: BackupKind): Promise<string | null> {
  try {
    if (window.munin?.saveBackup) return await window.munin.saveBackup(json, kind);
    if (isAndroidApp) return await saveOnPhone(json, kind);
    // В браузере писать в папку нельзя: перед опасным шагом просто скачиваем копию
    if (kind === 'daily') return null;
    await exportBackup(json);
    return 'загрузки браузера';
  } catch (e) {
    console.error('Копия не сохранилась:', e);
    return null;
  }
}

/** Отдаёт копию человеку: на телефоне через «Поделиться», на компьютере скачивает файл */
export async function exportBackup(json: string, name = `munin-${formatDateKey(new Date())}.json`): Promise<void> {
  if (isAndroidApp) {
    const [{ Filesystem, Directory, Encoding }, { Share }] = await Promise.all([
      import('@capacitor/filesystem'),
      import('@capacitor/share'),
    ]);
    const { uri } = await Filesystem.writeFile({
      path: name, data: json, directory: Directory.Cache, encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ title: 'Копия Munin', files: [uri], dialogTitle: 'Куда сохранить копию' });
    } catch (e) {
      // Человек закрыл окно «Поделиться»: это не ошибка
      if (!/cancel/i.test(String(e))) throw e;
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Копия прямо из хранилища, без разбора: для экрана ошибки, когда само приложение не запускается.
 * Её можно восстановить как обычную.
 */
export function exportRaw(): Promise<void> {
  const read = (key: string): unknown => {
    try {
      return JSON.parse(readText(key) ?? 'null') ?? undefined;
    } catch {
      return readText(key);
    }
  };
  const raw = {
    appName: 'Munin', version: 5, exportedAt: new Date().toISOString(),
    profile: read(STORAGE_KEYS.profile), tracks: read(STORAGE_KEYS.tracks) ?? [], schedule: read(STORAGE_KEYS.schedule),
    focus: read(STORAGE_KEYS.focus), alarm: read(STORAGE_KEYS.alarm), wallpaper: read(STORAGE_KEYS.wallpaper),
  };
  return exportBackup(JSON.stringify(raw, null, 2), `munin-avariya-${formatDateKey(new Date())}.json`);
}
