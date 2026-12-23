import { useCallback, useEffect, useRef, useState } from 'react';
import { Call, callServer, SyncError } from '../sync/api';
import { createEngine, Engine, join, JoinChoice, Ports, Summary } from '../sync/engine';
import { deviceName, forgetSync, loadSync, newDevice, SavedSync, saveSync } from '../sync/state';
import { isObj } from '../utils/parse';
import { isDamaged, STORAGE_KEYS } from '../utils/storage';
import { useBackups } from './useBackups';
import { Data } from './useMuninData';

/**
 * off: не подключена, login: нужно войти заново, idle: всё сверено, busy: сверяемся,
 * waking: ждём, пока проснётся сервер, offline: нет связи, refused: сервер отказал (причина в message)
 */
export type SyncPhase = 'off' | 'login' | 'idle' | 'busy' | 'waking' | 'offline' | 'refused';

export interface Credentials {
  server: string;
  login: string;
  password: string;
  /** Код приглашения: только при создании аккаунта */
  invite?: string;
}

/** Открыт на экране: раз в минуту. Спрятан в трей: реже, чтобы бесплатный сервер мог спать. */
const EVERY = 60_000;
const EVERY_HIDDEN = 30 * 60_000;
const RETRY = [10_000, 30_000, 60_000, 5 * 60_000];
/** Ждём, пока человек допечатает, и отправляем одним запросом */
const AFTER_CHANGE = 1500;

const DATA_KEYS = [STORAGE_KEYS.schedule, STORAGE_KEYS.tracks, STORAGE_KEYS.profile, STORAGE_KEYS.focus];

/** Синхронизация с сервером: без неё и без интернета Munin работает как обычно */
export function useSync(data: Data, { guard, quiet }: Pick<ReturnType<typeof useBackups>, 'guard' | 'quiet'>) {
  const live = useRef(data);
  live.current = data;

  const [ports] = useState<Ports>(() => ({
    read: () => live.current.snapshot(),
    write: (patch) => {
      live.current.restore(patch);
      return live.current.isSaved();
    },
    save: (state) => live.current.isSaved() && saveSync(state),
    send: ({ server, token }, body) => callServer(server, '/sync', { token: token ?? '', body }),
    backup: () => quiet('before-sync'),
  }));

  const [start] = useState(() => {
    const saved = loadSync();
    if (!saved || saved.signedOut) return { saved, engine: null, damaged: false };
    const damaged = isDamaged(DATA_KEYS);
    return { saved, engine: createEngine(ports, saved), damaged };
  });
  const engine = useRef<Engine | null>(start.engine);
  /** Последнее состояние после выхода: при новом входе продолжим с него */
  const rest = useRef<SavedSync | null>(start.saved);

  const view = useCallback((phase: SyncPhase, message = '') => {
    const state = engine.current?.state ?? rest.current;
    return {
      phase, message, server: state?.server ?? '', login: state?.login ?? '',
      syncedAt: state?.syncedAt ?? null, waiting: engine.current?.state.pending.length ?? 0,
    };
  }, []);
  const [info, setInfo] = useState(() => view(!start.engine ? 'off' : start.engine.state.token ? 'idle' : 'login'));

  const timer = useRef({ id: 0, at: Infinity });
  const running = useRef(false);
  const failures = useRef(0);
  const run = useRef(async () => {});
  /** Следующая сверка не позже чем через ms */
  const plan = useCallback((ms: number) => {
    const at = Date.now() + ms;
    if (timer.current.at <= at && timer.current.at > Date.now()) return;
    window.clearTimeout(timer.current.id);
    timer.current = {
      at,
      id: window.setTimeout(() => {
        timer.current.at = Infinity;
        void run.current();
      }, ms),
    };
  }, []);

  run.current = async () => {
    const current = engine.current;
    if (!current?.state.token || running.current) return;
    running.current = true;
    setInfo(view('busy'));
    const slow = window.setTimeout(() => setInfo(view('waking')), 5000);
    let phase: SyncPhase = 'idle';
    let message = '';
    let next = document.visibilityState === 'visible' ? EVERY : EVERY_HIDDEN;
    try {
      await current.sync();
      failures.current = 0;
      if (current.state.pending.length) next = AFTER_CHANGE;
    } catch (e) {
      const { kind, message: text } = e instanceof SyncError ? e : { kind: 'refused', message: 'Что-то пошло не так' } as const;
      if (!(e instanceof SyncError)) console.error('Синхронизация:', e);
      if (kind === 'login') current.setToken(null);
      phase = kind;
      message = text;
      next = Math.max(RETRY[Math.min(failures.current++, RETRY.length - 1)], next === EVERY ? 0 : next);
    }
    window.clearTimeout(slow);
    running.current = false;
    // Пока шёл запрос, человек мог выйти или войти в другой аккаунт
    if (engine.current !== current) return void (engine.current && plan(0));
    setInfo(view(phase, message));
    if (phase !== 'login') plan(next);
  };

  useEffect(() => {
    if (start.damaged) engine.current?.recover();
    plan(0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') plan(0);
      // Телефон сейчас остановит приложение: отправляем правки, пока можно
      else if (engine.current && (engine.current.collect() || engine.current.state.pending.length)) plan(0);
    };
    const online = () => plan(0);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', online);
    return () => {
      window.clearTimeout(timer.current.id);
      timer.current.at = Infinity;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', online);
    };
  }, [start, plan]);

  // Правки человека: сразу запоминаем время, отправляем чуть позже
  const { tracks, schedule, profile, focus } = data;
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (!engine.current?.collect()) return;
      setInfo((old) => view(old.phase, old.message));
      plan(AFTER_CHANGE);
    }, 300);
    return () => window.clearTimeout(id);
  }, [tracks.value, schedule.value, profile.value, focus.value, plan, view]);

  /** Вход или новый аккаунт. false: человек передумал объединять данные. */
  const connect = async (
    { server, login, password, invite }: Credentials,
    choose: (here: Summary, cloud: Summary) => Promise<JoinChoice | null>
  ): Promise<boolean> => {
    const hello = await callServer(server, '/health', { method: 'GET' });
    if (!isObj(hello) || hello.app !== 'Munin') throw new SyncError('refused', 'По этому адресу нет сервера Munin');
    const session = await callServer(server, invite === undefined ? '/login' : '/register', {
      body: { login, password, invite, device: await deviceName() },
    });
    if (!isObj(session) || typeof session.token !== 'string' || typeof session.account !== 'string') {
      throw new SyncError('refused', 'Сервер ответил непонятно');
    }
    const { token, account } = session;
    const saved = engine.current?.state ?? rest.current;
    let next: Engine | null;
    if (saved?.account === account && saved.server === server) {
      const { signedOut: _, ...state } = saved as SavedSync;
      next = createEngine(ports, { ...state, token });
      next.setToken(token);
    } else {
      const leave = () => void callServer(server, '/logout', { token }).catch(() => {});
      const device = saved?.device ?? newDevice();
      try {
        next = await join(ports, { server, login: login.trim().toLowerCase(), account, token, device }, async (here, cloud) => {
          const choice = await choose(here, cloud);
          return choice && (await guard('before-sync')) ? choice : null;
        });
      } catch (e) {
        leave();
        throw e;
      }
      if (!next) leave();
    }
    if (!next) return false;
    engine.current = next;
    failures.current = 0;
    setInfo(view('idle'));
    plan(0);
    return true;
  };

  /** Запрос от имени аккаунта: устройства, пароль */
  const call = useCallback(async (path: string, options: Omit<Call, 'token'> = {}) => {
    const { state } = engine.current ?? {};
    if (!state?.token) throw new SyncError('login', 'Нужно войти заново');
    return callServer(state.server, path, { ...options, token: state.token });
  }, []);

  /**
   * Сразу выключает синхронизацию на этом устройстве, данные остаются. forget: аккаунта больше нет.
   * Возвращает ожидание, пока об этом узнает сервер: он может спать.
   */
  const disconnect = (forget = false): Promise<unknown> => {
    const told = forget ? Promise.resolve() : call('/logout').catch(() => {});
    const { state } = engine.current ?? {};
    engine.current = null;
    rest.current = state && !forget ? { ...state, token: null, signedOut: true } : null;
    if (rest.current) saveSync(rest.current);
    else forgetSync();
    setInfo(view('off'));
    return told;
  };

  return { ...info, recovered: start.damaged, connect, disconnect, call, syncNow: () => plan(0) };
}

export type Sync = ReturnType<typeof useSync>;
