import { useCallback, useEffect, useRef, useState } from 'react';
import { PomodoroMode } from '../types';
import { AlarmSound, playAlarm } from '../utils/alarm';
import { isAndroidApp, MuninAlarm } from '../utils/nativeAlarm';
import { showNotification } from '../utils/notify';
import { readText, STORAGE_KEYS, writeText } from '../utils/storage';
import {
  adjustTimer, finishTimer, focusedMinutes, idleTimer, loadTimer, pauseTimer, startTimer, TimerState, TimerTarget,
} from '../utils/timer';
import { useStore } from './useStore';

export type TimerSound = AlarmSound | 'none';
/** Меньше пяти минут фокусом не считаем */
const MIN_FOCUS = 5;

const loadSound = (): TimerSound => (readText(STORAGE_KEYS.timerSound) as TimerSound | null) || 'soft';

/** Короткий сигнал выбранным звуком: несколько секунд, без резкого старта */
function playTimerSound(sound: TimerSound, volume: number, seconds: number) {
  if (sound === 'none') return () => {};
  const stop = playAlarm({ enabled: true, sound, volume, background: false, keepAwake: false }, true);
  const timer = window.setTimeout(stop, seconds * 1000);
  return () => {
    window.clearTimeout(timer);
    stop();
  };
}

interface Options {
  /** Громкость из настроек будильника, 10–100 */
  volume: number;
  /** Прошло столько минут фокуса. target есть, если отсчёт дошёл до конца по делу из графика */
  onFocus: (minutes: number, target: TimerTarget | null) => void;
  /** Отсчёт закончился: показать окно таймера */
  onFinish: () => void;
}

export function useTimer(options: Options) {
  const { value: state, get, update } = useStore<TimerState>(STORAGE_KEYS.timer, loadTimer);
  const [sound, setSoundState] = useState<TimerSound>(loadSound);
  const opts = useRef({ ...options, sound });
  opts.current = { ...options, sound };
  const stopSound = useRef<() => void>(() => {});

  const silence = useCallback(() => stopSound.current(), []);
  useEffect(() => silence, [silence]);

  // Конец отсчёта. После сна или перезапуска время могло уже выйти: тогда сработает сразу
  const { endsAt } = state;
  useEffect(() => {
    if (endsAt === null) return;
    const check = () => {
      const current = get();
      if (current.endsAt === null || Date.now() < current.endsAt) return;
      const late = Date.now() - current.endsAt;
      update(finishTimer);
      const isFocus = current.mode === 'focus';
      if (isFocus) opts.current.onFocus(Math.round(current.duration / 60), current.target);
      // На телефоне со звуком напоминает сама система. Давно закончившийся таймер не шумит.
      if (!isAndroidApp && late < 60_000) {
        stopSound.current();
        stopSound.current = playTimerSound(opts.current.sound, opts.current.volume, 4);
        showNotification('Munin', isFocus ? 'Фокус окончен. Отдохнёшь?' : 'Перерыв окончен');
      }
      opts.current.onFinish();
    };
    check();
    const timer = window.setInterval(check, 500);
    return () => window.clearInterval(timer);
  }, [endsAt, get, update]);

  // Телефон: просим систему подать сигнал, даже если экран выключен
  useEffect(() => {
    if (!isAndroidApp) return;
    const { mode, target, finished } = get();
    // Дошёл до конца сам: уведомление вот-вот покажет система, отменять его нельзя
    if (finished) return;
    if (endsAt !== null) void MuninAlarm.requestNotifications().catch(() => {});
    const request =
      endsAt === null
        ? MuninAlarm.cancelTimer()
        : MuninAlarm.startTimer({
            at: endsAt,
            title: mode === 'focus' ? 'Фокус окончен' : 'Перерыв окончен',
            text: mode === 'focus' ? target?.title ?? 'Можно отдохнуть 5 минут' : 'Продолжим?',
            silent: sound === 'none',
          });
    request.catch((e) => console.error('Таймер на телефоне не завёлся:', e));
  }, [endsAt, sound, get]);

  /** Прервали фокус раньше: прошедшие минуты не теряем */
  const creditPartial = useCallback(() => {
    const minutes = focusedMinutes(get(), Date.now());
    if (minutes >= MIN_FOCUS) opts.current.onFocus(minutes, null);
  }, [get]);

  const begin = useCallback(
    (mode: PomodoroMode, start: boolean, target: TimerTarget | null = null) => {
      silence();
      creditPartial();
      update(() => (start ? startTimer(idleTimer(mode, target), Date.now()) : idleTimer(mode, target)));
    },
    [silence, creditPartial, update]
  );

  return {
    state,
    sound,
    silence,
    begin,
    toggle: () => update((t) => (t.endsAt === null ? startTimer(t, Date.now()) : pauseTimer(t, Date.now()))),
    adjust: (minutes: number) => update((t) => adjustTimer(t, minutes * 60, Date.now())),
    setSound: (next: TimerSound) => {
      setSoundState(next);
      writeText(STORAGE_KEYS.timerSound, next);
      silence();
      stopSound.current = playTimerSound(next, options.volume, 2.5);
    },
  };
}

export type Timer = ReturnType<typeof useTimer>;
