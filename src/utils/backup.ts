import { LearningTrack } from '../types';

export type BackupKind = 'daily' | 'before-import' | 'before-reset' | 'before-file';

export const LAST_BACKUP_KEY = 'munin_last_backup';

declare global {
  interface Window {
    munin?: {
      showWindow: () => void;
      setPower: (o: { background: boolean; keepAwake: boolean }) => void;
      getAutostart: () => Promise<boolean>;
      setAutostart: (on: boolean) => Promise<boolean>;
      /** Сохраняет копию в «Документы/Munin», хранит последние 7 каждого вида */
      saveBackup?: (json: string, kind: BackupKind) => Promise<string | null>;
      openBackups?: () => void;
      onUpdate?: (cb: (u: UpdateInfo) => void) => () => void;
      installUpdate?: () => void;
      /** Папка копий и plan.json */
      getDataDir?: () => Promise<string>;
      chooseDataDir?: (reset?: boolean) => Promise<{ dir: string } | { error: string } | null>;
      /** Файл плана «Документы/Munin/plan.json» (см. utils/planFile.ts) */
      readPlanFile?: () => Promise<string | null>;
      writePlanFile?: (json: string) => void;
      onPlanFile?: (cb: (json: string) => void) => () => void;
    };
  }
}

export interface UpdateInfo {
  version: string;
  /** downloaded: можно перезапустить; manual: скачать самому со страницы релизов */
  state: 'downloaded' | 'manual';
}

/** Сохраняет копию: в приложении в файл, в браузере в localStorage */
export async function saveBackup(json: string, kind: BackupKind) {
  try {
    if (window.munin?.saveBackup) return await window.munin.saveBackup(json, kind);
    if (kind !== 'daily') localStorage.setItem(`munin_backup_${kind}`, json);
  } catch (e) {
    console.error('Backup failed:', e);
  }
  return null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isTime = (v: unknown) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);

/** Проверяет файл копии до того, как он что-то перезапишет */
export function checkBackup(data: unknown): { error: string } | { tracks: number; blocks: number | null } {
  if (!isObj(data) || !Array.isArray(data.tracks)) return { error: 'Это не файл копии Munin.' };
  const badTrack = (data.tracks as unknown[]).some(
    (t) =>
      !isObj(t) || typeof t.id !== 'string' || typeof t.title !== 'string' || !Array.isArray(t.topics) ||
      (t.topics as unknown[]).some((g) => !isObj(g) || !Array.isArray(g.tasks))
  );
  if (badTrack) return { error: 'В файле повреждены ветки обучения.' };
  if (data.schedule === undefined) return { tracks: (data.tracks as LearningTrack[]).length, blocks: null };
  const s = data.schedule;
  if (!isObj(s) || !Array.isArray(s.blocks) || !isObj(s.done)) return { error: 'В файле повреждён график.' };
  const badBlock = (s.blocks as unknown[]).some(
    (b) => !isObj(b) || typeof b.id !== 'string' || !isTime(b.start) || !Array.isArray(b.days)
  );
  if (badBlock) return { error: 'В файле повреждены дела в графике.' };
  return { tracks: data.tracks.length, blocks: s.blocks.length };
}
