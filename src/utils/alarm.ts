import { formatDateKey } from './activity';
import { addDays, blocksFor, ScheduleBlock, ScheduleState, startOf } from './schedule';

export type BuiltinSound = 'classic' | 'bells' | 'soft' | 'siren';
/** system — мелодия будильника из телефона (только Android) */
export type AlarmSound = BuiltinSound | 'custom' | 'system';

export interface AlarmSettings {
  enabled: boolean;
  sound: AlarmSound;
  customName?: string;
  /** Android: адреса своего файла и мелодии телефона */
  customUri?: string;
  systemName?: string;
  systemUri?: string;
  /** Android: вибрация вместе со звуком */
  vibrate?: boolean;
  volume: number; // 10–100
  /** Окно закрыто, но Munin остаётся в трее */
  background: boolean;
  /** Не давать компьютеру уснуть, если будильник в ближайшие 12 часов */
  keepAwake: boolean;
}

export const ALARM_STORAGE_KEY = 'munin_alarm_v1';
export const SOUND_NAMES: Record<BuiltinSound, string> = {
  classic: 'Классический',
  bells: 'Колокольчики',
  soft: 'Мягкий',
  siren: 'Сирена',
};

export function loadAlarm(): AlarmSettings {
  const base: AlarmSettings = {
    enabled: true, sound: 'classic', volume: 80, background: true, keepAwake: true,
  };
  try {
    return { ...base, ...JSON.parse(localStorage.getItem(ALARM_STORAGE_KEY) || '{}') };
  } catch {
    return base;
  }
}

export const hasAlarm = (b: ScheduleBlock) => b.alarm ?? b.id.startsWith('wake');

export const dateAt = (day: Date, time: string) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), Number(time.slice(0, 2)), Number(time.slice(3)));

export function nextAlarm(s: ScheduleState, now: Date): { at: Date; block: ScheduleBlock } | null {
  for (let i = 0; i < 14; i++) {
    const day = addDays(now, i);
    const done = s.done[formatDateKey(day)] || [];
    const block = blocksFor(s, day).find(
      (b) => hasAlarm(b) && !done.includes(b.id) && dateAt(day, startOf(s, b)) > now
    );
    if (block) return { at: dateAt(day, startOf(s, block)), block };
  }
  return null;
}

// --- Свой файл хранится в IndexedDB: в localStorage музыка не помещается ---
const withStore = <T,>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('munin', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const request = run(tx.objectStore('files'));
      tx.oncomplete = () => {
        open.result.close();
        resolve(request.result);
      };
      tx.onerror = () => reject(tx.error);
    };
  });
export const saveCustomSound = (file: Blob) => withStore('readwrite', (s) => s.put(file, 'alarm'));
const loadCustomSound = () => withStore<Blob | undefined>('readonly', (s) => s.get('alarm'));

/** [начало, частота, длительность] в секундах, рисунок повторяется каждые period */
const PATTERNS: Record<BuiltinSound, { wave: OscillatorType; period: number; notes: number[][] }> = {
  classic: { wave: 'square', period: 1, notes: [[0, 880, 0.1], [0.15, 880, 0.1], [0.3, 880, 0.1], [0.45, 880, 0.1]] },
  bells: { wave: 'triangle', period: 2, notes: [[0, 1047, 0.9], [0.3, 1319, 0.9], [0.6, 1568, 0.9], [0.9, 2093, 1]] },
  soft: { wave: 'sine', period: 3, notes: [[0, 440, 1.2], [0.7, 554, 1.2], [1.4, 659, 1.4]] },
  siren: { wave: 'sawtooth', period: 1, notes: [[0, 700, 0.48], [0.5, 1050, 0.48]] },
};

/** Играет по кругу, пока не вызвать возвращённую функцию. */
export function playAlarm(settings: AlarmSettings, gradual: boolean): () => void {
  let stopped = false;
  let stopCurrent = () => {};
  const volume = settings.volume / 100;

  const playPattern = (id: BuiltinSound) => {
    const ctx = new AudioContext();
    void ctx.resume();
    const master = ctx.createGain();
    master.connect(ctx.destination);
    master.gain.setValueAtTime(gradual ? volume * 0.3 : volume, ctx.currentTime);
    master.gain.linearRampToValueAtTime(volume, ctx.currentTime + 15);
    const { wave, period, notes } = PATTERNS[id];
    const loop = () =>
      notes.forEach(([at, frequency, length]) => {
        const start = ctx.currentTime + 0.05 + at;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.6, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
        osc.connect(gain).connect(master);
        osc.start(start);
        osc.stop(start + length);
      });
    loop();
    const timer = setInterval(loop, period * 1000);
    stopCurrent = () => {
      clearInterval(timer);
      void ctx.close();
    };
  };

  const playFile = async () => {
    const blob = await loadCustomSound();
    if (!blob) throw new Error('no file');
    if (stopped) return;
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = gradual ? volume * 0.3 : volume;
    const ramp = setInterval(() => {
      audio.volume = Math.min(volume, audio.volume + volume * 0.05);
    }, 1000);
    stopCurrent = () => {
      clearInterval(ramp);
      audio.pause();
      URL.revokeObjectURL(url);
    };
    await audio.play();
  };

  if (settings.sound === 'custom') {
    playFile().catch(() => {
      // Файл не открылся: будильник всё равно должен прозвенеть
      stopCurrent();
      if (!stopped) playPattern('classic');
    });
  } else {
    playPattern(settings.sound === 'system' ? 'classic' : settings.sound);
  }

  return () => {
    stopped = true;
    stopCurrent();
  };
}
