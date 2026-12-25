import { useCallback, useEffect, useRef } from 'react';
import { showMessage } from '../components/ui/Dialog';
import { toast } from '../components/ui/Toast';
import { BackupKind } from '../utils/backup';
import { parsePlanFile, samePlan, serializePlan } from '../utils/planFile';
import { Data } from './useMuninData';

/**
 * Файл «Документы/Munin/plan.json» (только на компьютере): Munin пишет его при каждом изменении
 * и подхватывает правки, сделанные в файле. Возвращает функцию, которая перезаписывает файл своим планом.
 */
export function usePlanFile({ tracks, schedule }: Data, ready: boolean, guard: (kind: BackupKind) => Promise<boolean>) {
  const synced = useRef(false);
  const { get: getTracks, update: updateTracks } = tracks;
  const { get: getSchedule, update: updateSchedule } = schedule;

  const write = useCallback((force = false) => {
    synced.current = true;
    window.munin?.writePlanFile(serializePlan(getTracks(), getSchedule()), force);
  }, [getTracks, getSchedule]);

  const apply = useCallback(async (json: string) => {
    const { blocks, categories = [] } = getSchedule();
    const current = { tracks: getTracks(), blocks, categories };
    const next = parsePlanFile(json, current);
    if ('error' in next) {
      const saved = await window.munin?.keepBrokenPlan(json);
      // Правки человека важнее: пока их не удалось отложить, файл не трогаем
      if (saved) write(true);
      else synced.current = false;
      void showMessage(`В plan.json ошибка: ${next.error}.\n\nMunin ничего не поменял. ${
        saved ? `Файл с ошибкой лежит рядом: ${saved}` : 'Исправь файл, и Munin подхватит его снова.'}`);
      return;
    }
    if (samePlan(next, current)) return write();
    if (!(await guard('before-file'))) return write(true);
    updateTracks(() => next.tracks);
    updateSchedule((s) => ({ ...s, blocks: next.blocks, categories: next.categories }));
    write(true);
    toast('Правки из plan.json теперь в Munin', {
      label: 'Отменить',
      run: () => {
        updateTracks(() => current.tracks);
        updateSchedule((s) => ({ ...s, blocks: current.blocks, categories: current.categories }));
      },
    });
  }, [getTracks, getSchedule, updateTracks, updateSchedule, guard, write]);

  useEffect(() => {
    const api = window.munin;
    if (!ready || !api) return;
    if (!synced.current) void api.readPlanFile().then((json) => (json ? apply(json) : write()));
    return api.onPlanFile((json) => void apply(json));
  }, [ready, apply, write]);

  useEffect(() => {
    if (synced.current) write();
  }, [tracks.value, schedule.value.blocks, schedule.value.categories, write]);

  return write;
}
