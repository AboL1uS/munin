import { useCallback, useEffect, useRef } from 'react';
import { askConfirm, showMessage } from '../components/ui/Dialog';
import { toast } from '../components/ui/Toast';
import { BackupKind, exportBackup, MuninData, parseBackup, saveBackup, serializeBackup } from '../utils/backup';
import { count } from '../utils/dates';
import { clearFiles } from '../utils/fileStore';
import { isAndroidApp } from '../utils/nativeAlarm';
import { readText, STORAGE_KEYS, writeText } from '../utils/storage';

interface Options {
  snapshot: () => MuninData;
  restore: (data: Partial<MuninData>) => void;
  today: string;
  /** false, пока идёт знакомство: копировать ещё нечего */
  ready: boolean;
}

/** Копии: раз в день сами, перед опасными шагами обязательно, и по кнопке */
export function useBackups({ snapshot, restore, today, ready }: Options) {
  const take = useRef(snapshot);
  take.current = snapshot;

  useEffect(() => {
    if (!ready || (!window.munin && !isAndroidApp) || readText(STORAGE_KEYS.lastBackup) === today) return;
    void saveBackup(serializeBackup(take.current()), 'daily').then((path) => {
      if (path) writeText(STORAGE_KEYS.lastBackup, today);
      else toast('Сегодняшняя копия не сохранилась. Проверь, доступна ли папка с копиями.');
    });
  }, [ready, today]);

  /** Копия перед опасным шагом. Не вышло: решает человек. */
  const guard = useCallback(async (kind: BackupKind): Promise<boolean> => {
    if (await saveBackup(serializeBackup(take.current()), kind)) return true;
    return askConfirm('Копия текущих данных не сохранилась. Если продолжить, вернуть их будет нельзя.', 'Всё равно продолжить', true);
  }, []);

  /** Копия без вопросов. В браузере её некуда положить молча, поэтому там пропускаем. */
  const quiet = useCallback(async (kind: BackupKind) => {
    if (window.munin || isAndroidApp) await saveBackup(serializeBackup(take.current()), kind);
  }, []);

  const exportFile = useCallback(async () => {
    try {
      await exportBackup(serializeBackup(take.current()));
    } catch (e) {
      console.error(e);
      void showMessage('Не получилось сохранить копию. Проверь, есть ли свободное место.');
    }
  }, []);

  /** Восстановление из файла. true, если данные заменились. synced: включена синхронизация. */
  const importFile = async (file: File, synced: boolean): Promise<boolean> => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      void showMessage('Файл не прочитался. Ничего не изменилось.');
      return false;
    }
    const parsed = parseBackup(text);
    if ('error' in parsed) {
      void showMessage(`${parsed.error} Ничего не изменилось.`);
      return false;
    }
    const { data, issues } = parsed;
    const tracks = count(data.tracks.length, 'ветка', 'ветки', 'веток');
    // Старый файл без графика дополняет данные, новый заменяет их целиком
    const what = data.schedule
      ? `В копии ${tracks} и ${count(data.schedule.blocks.length, 'дело', 'дела', 'дел')} в графике. Они заменят то, что есть сейчас.`
      : `Это старая копия без графика: в ней ${tracks}. Они добавятся к тому, что есть.`;
    const skipped = issues.length ? `\n\nЧасть файла испорчена и не восстановится: ${issues.slice(0, 3).join('; ')}.` : '';
    const everywhere = synced ? ' То же самое произойдёт на других твоих устройствах.' : '';
    if (!(await askConfirm(what + everywhere + skipped, 'Восстановить'))) return false;
    if (ready && !(await guard('before-import'))) return false;
    restore(
      data.schedule
        ? data
        : { ...data, tracks: [...data.tracks, ...take.current().tracks.filter((t) => !data.tracks.some((d) => d.id === t.id))] }
    );
    toast('Данные восстановлены');
    return true;
  };

  /** Полный сброс: копия, чистое хранилище и знакомство заново. signOut есть, если включена синхронизация. */
  const reset = async (signOut?: () => Promise<unknown>) => {
    const text = `Удалится всё: график, ветки, профиль, будильник и свои обои. Munin начнёт с чистого листа, а копия текущих данных сохранится.${
      signOut ? '\n\nСинхронизация здесь выключится. В облаке и на других устройствах данные останутся.' : ''}`;
    if (!(await askConfirm(text, 'Сбросить всё', true)) || !(await guard('before-reset'))) return;
    // Без связи выйти не получится, но сбросу это не мешает
    if (signOut) await Promise.race([signOut(), new Promise((r) => setTimeout(r, 3000))]);
    await clearFiles().catch((e) => console.error('Свои файлы не удалились:', e));
    localStorage.clear();
    writeText(STORAGE_KEYS.welcome, 'pending');
    window.location.reload();
  };

  return { guard, quiet, exportFile, importFile, reset };
}
