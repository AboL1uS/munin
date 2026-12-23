import { newId } from '../utils/ids';
import { isObj } from '../utils/parse';
import { readJson, removeKey, STORAGE_KEYS, writeJson } from '../utils/storage';
import { SyncState } from './engine';
import { Records } from './records';

/** signedOut: человек вышел сам. Записи помним, чтобы после входа отправить только то, что поменялось. */
export type SavedSync = SyncState & { signedOut?: boolean };

function parseSync(raw: unknown, issues: string[]): SavedSync | null {
  if (raw === null) return null;
  const text = (v: unknown): v is string => typeof v === 'string' && v !== '';
  const number = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  if (!isObj(raw) || !isObj(raw.records) || !text(raw.server) || !text(raw.login) || !text(raw.account) || !text(raw.device)) {
    issues.push('синхронизация не читается');
    return null;
  }
  const records: Records = {};
  for (const [key, r] of Object.entries(raw.records)) {
    if (isObj(r) && r.value !== undefined && typeof r.time === 'number') records[key] = { value: r.value, time: r.time };
  }
  return {
    server: raw.server, login: raw.login, account: raw.account, device: raw.device,
    token: text(raw.token) ? raw.token : null,
    cursor: number(raw.cursor), clock: number(raw.clock), offset: number(raw.offset),
    syncedAt: number(raw.syncedAt) || null,
    records,
    pending: Array.isArray(raw.pending) ? raw.pending.filter((key): key is string => typeof key === 'string' && key in records) : [],
    ...(raw.signedOut === true ? { signedOut: true } : {}),
  };
}

export const loadSync = () => readJson<SavedSync | null>(STORAGE_KEYS.sync, parseSync, () => null);
export const saveSync = (state: SavedSync) => writeJson(STORAGE_KEYS.sync, state);
export const forgetSync = () => removeKey(STORAGE_KEYS.sync);
export const newDevice = () => newId('device');

/** Как назвать это устройство в списке */
export async function deviceName(): Promise<string> {
  const host = await window.munin?.getDeviceName().catch(() => '');
  if (host) return host;
  const model = /Android [\d.]+; ([^;)]+?)(?: Build|\))/.exec(navigator.userAgent)?.[1];
  if (model) return model.length > 2 ? `Телефон ${model}` : 'Телефон';
  return 'Браузер';
}
