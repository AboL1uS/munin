import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { AlarmSettings, hasAlarm } from './alarm';
import { addDays, dateAt, formatDateKey } from './dates';
import { blocksFor, ScheduleState } from './schedule';

/** Munin запущен как приложение на Android: звонит нативный будильник, а не страница */
export const isAndroidApp = Capacitor.getPlatform() === 'android';

export interface NativeAlarmItem {
  key: string;
  at: number;
  title: string;
  dateKey: string;
  blockId: string;
}

export interface AndroidStatus {
  notifications: boolean;
  exactAlarms: boolean;
  battery: boolean;
  fullScreen: boolean;
  android: string;
  maker: string;
}

export interface AlarmEvent extends NativeAlarmItem {
  type: 'done';
}

type SettingsPage = 'battery' | 'exactAlarms' | 'fullScreen' | 'notifications' | 'app';

interface MuninAlarmPlugin {
  sync(o: { alarms: NativeAlarmItem[]; settings: Record<string, unknown> }): Promise<{ next: number }>;
  consumeEvents(): Promise<{ events: AlarmEvent[] }>;
  test(o: { seconds: number }): Promise<{ next: number }>;
  status(): Promise<AndroidStatus>;
  requestNotifications(): Promise<AndroidStatus>;
  openSettings(o: { which: SettingsPage }): Promise<void>;
  pickSystemSound(o: { uri?: string }): Promise<{ uri: string; name: string }>;
  pickFile(): Promise<{ uri: string; name: string }>;
  preview(o: { sound: string; uri?: string; volume: number }): Promise<void>;
  stopPreview(): Promise<void>;
  /** Таймер фокуса: уведомление со звуком в нужную минуту, даже если экран выключен */
  startTimer(o: { at: number; title: string; text: string; silent: boolean }): Promise<void>;
  cancelTimer(): Promise<void>;
  addListener(event: 'alarmEvent', fn: () => void): Promise<PluginListenerHandle>;
}

export const MuninAlarm = registerPlugin<MuninAlarmPlugin>('MuninAlarm');

/** Адрес звука, который нужен телефону для выбранного варианта */
export const soundUriOf = (a: AlarmSettings) =>
  a.sound === 'custom' ? a.customUri ?? '' : a.sound === 'system' ? a.systemUri ?? '' : '';

/**
 * Все звонки на ближайшие дни. Телефон хранит этот список сам,
 * поэтому будильник работает, даже если Munin долго не открывали (до 3 недель).
 */
export function upcomingAlarms(s: ScheduleState, now: Date, days = 21): NativeAlarmItem[] {
  const list: NativeAlarmItem[] = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(now, i);
    const dateKey = formatDateKey(day);
    const done = s.done[dateKey] || [];
    blocksFor(s, day).forEach((b) => {
      if (!hasAlarm(b) || done.includes(b.id)) return;
      const at = dateAt(day, b.start).getTime();
      if (at <= now.getTime()) return;
      // Время в ключе: если дело перенесли, это уже другой звонок
      list.push({ key: `${dateKey}|${b.id}|${at}`, at, title: b.title, dateKey, blockId: b.id });
    });
  }
  return list;
}

export function syncNativeAlarms(s: ScheduleState, a: AlarmSettings) {
  return MuninAlarm.sync({
    alarms: a.enabled ? upcomingAlarms(s, new Date()) : [],
    settings: {
      enabled: a.enabled,
      sound: a.sound,
      uri: soundUriOf(a),
      volume: a.volume,
      vibrate: a.vibrate ?? true,
    },
  });
}
