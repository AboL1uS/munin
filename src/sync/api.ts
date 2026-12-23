import { isObj } from '../utils/parse';

/** offline: попробуем ещё раз сами. login: нужно войти заново. refused: сервер отказал, причина в тексте. */
export class SyncError extends Error {
  constructor(readonly kind: 'offline' | 'login' | 'refused', message: string) {
    super(message);
  }
}

/** Бесплатный сервер засыпает, и первый запрос будит его до минуты */
const TIMEOUT = 90_000;

/** «munin.onrender.com/» → «https://munin.onrender.com». null, если это не адрес. */
export function normalizeServer(text: string): string | null {
  const address = text.trim().replace(/\/+$/, '');
  const local = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|$)/.test(address);
  try {
    const url = new URL(/^https?:\/\//.test(address) ? address : `${local ? 'http' : 'https'}://${address}`);
    if (!local && (url.protocol !== 'https:' || !url.hostname.includes('.'))) return null;
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export interface Call {
  method?: 'GET' | 'POST' | 'DELETE';
  token?: string;
  body?: unknown;
}

export async function callServer(server: string, path: string, { method = 'POST', token, body }: Call = {}): Promise<unknown> {
  let status: number;
  let text: string;
  try {
    const res = await fetch(server + path, {
      method,
      signal: AbortSignal.timeout(TIMEOUT),
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    status = res.status;
    text = await res.text();
  } catch {
    throw new SyncError('offline', 'Нет связи с сервером');
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    // Вместо сервера ответил хостинг: сервер перезапускается, или адрес не тот
    throw status >= 500
      ? new SyncError('offline', 'Сервер пока не отвечает')
      : new SyncError('refused', 'По этому адресу нет сервера Munin');
  }
  if (status === 200) return data;
  const message = isObj(data) && typeof data.error === 'string' ? data.error : `Сервер ответил ошибкой ${status}`;
  throw new SyncError(status === 401 ? 'login' : status >= 500 ? 'offline' : 'refused', message);
}
