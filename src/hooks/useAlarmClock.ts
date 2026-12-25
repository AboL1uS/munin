import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlarmSettings, hasAlarm, nextAlarm } from '../utils/alarm';
import { dateAt, formatDateKey } from '../utils/dates';
import { isAndroidApp, MuninAlarm, syncNativeAlarms } from '../utils/nativeAlarm';
import { showNotification } from '../utils/notify';
import { isObj } from '../utils/parse';
import { blocksFor, ScheduleState } from '../utils/schedule';
import { readJson, STORAGE_KEYS } from '../utils/storage';
import { useStore } from './useStore';

export interface Ringing {
  dateKey: string;
  id: string;
  title: string;
}

const SNOOZE = 5 * 60_000;
/** Дольше этого опоздавший звонок уже не нужен: ноутбук спал */
const LATE = 10 * 60_000;

const loadSnooze = () =>
  readJson<(Ringing & { until: number }) | null>(
    STORAGE_KEYS.snooze,
    (raw) =>
      isObj(raw) && typeof raw.until === 'number' && Date.now() - raw.until < LATE
        ? { dateKey: String(raw.dateKey), id: String(raw.id), title: String(raw.title), until: raw.until }
        : null,
    () => null
  );

/** Будильник и напоминания о делах. На Android звонит телефон, здесь только передаём ему список. */
export function useAlarmClock(
  schedule: ScheduleState,
  alarm: AlarmSettings,
  now: Date,
  markDone: (dateKey: string, blockId: string) => void
) {
  /** Очередь: два дела могут начаться в одну минуту */
  const [queue, setQueue] = useState<Ringing[]>([]);
  const snooze = useStore(STORAGE_KEYS.snooze, loadSnooze);
  const ringing = queue[0] ?? null;

  const live = useRef({ schedule, alarm, markDone });
  live.current = { schedule, alarm, markDone };
  const lastCheck = useRef(Date.now());

  useEffect(() => {
    const check = () => {
      const { schedule: s, alarm: a } = live.current;
      const current = new Date();
      const since = lastCheck.current;
      lastCheck.current = current.getTime();

      const waiting = snooze.get();
      if (waiting && current.getTime() >= waiting.until) {
        snooze.update(() => null);
        if (a.enabled) setQueue((q) => [...q, { dateKey: waiting.dateKey, id: waiting.id, title: waiting.title }]);
      }

      const key = formatDateKey(current);
      const done = s.done[key] ?? [];
      for (const b of blocksFor(s, current)) {
        const at = dateAt(current, b.start).getTime();
        if (at <= since || at > current.getTime() || done.includes(b.id)) continue;
        const rings = a.enabled && hasAlarm(b) && !isAndroidApp;
        if (current.getTime() - at > LATE) {
          if (rings) showNotification(`Пропущен будильник ${b.start}`, `${b.title}. Ноутбук в это время спал.`);
          continue;
        }
        if (rings) setQueue((q) => (q.some((r) => r.id === b.id) ? q : [...q, { dateKey: key, id: b.id, title: b.title }]));
        if (s.notify) showNotification(b.title, `${b.start} · пора начинать`);
      }
    };
    check();
    const timer = window.setInterval(check, 5000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stop = useCallback(() => {
    if (!ringing) return;
    live.current.markDone(ringing.dateKey, ringing.id);
    setQueue((q) => q.slice(1));
  }, [ringing]);

  const { update: updateSnooze } = snooze;
  const later = useCallback(() => {
    if (!ringing) return;
    updateSnooze(() => ({ ...ringing, until: Date.now() + SNOOZE }));
    setQueue((q) => q.slice(1));
  }, [ringing, updateSnooze]);

  const upcoming = useMemo(() => nextAlarm(schedule, now), [schedule, now]);

  // Компьютер не засыпает, только если будильник в ближайшие 12 часов
  const soon = Boolean(upcoming && upcoming.at.getTime() - now.getTime() < 12 * 3600_000);
  const keepAwake = alarm.enabled && alarm.keepAwake && (Boolean(ringing || snooze.value) || soon);
  useEffect(() => {
    window.munin?.setPower({ background: alarm.background, keepAwake });
  }, [alarm.background, keepAwake]);

  // Android: отдаём список звонков при каждой правке графика или настроек
  useEffect(() => {
    if (!isAndroidApp) return;
    syncNativeAlarms(schedule, alarm).catch((e) => console.error('Будильник не передан телефону:', e));
  }, [schedule, alarm]);

  // Без уведомлений Android не покажет звонок: спрашиваем, когда есть чему звонить
  const willRing = alarm.enabled && upcoming !== null;
  useEffect(() => {
    if (isAndroidApp && willRing) void MuninAlarm.requestNotifications().catch(() => {});
  }, [willRing]);

  // «Встал» на телефоне отмечает дело в графике, даже если Munin был закрыт
  useEffect(() => {
    if (!isAndroidApp) return;
    const pull = () =>
      MuninAlarm.consumeEvents()
        .then(({ events }) =>
          events.forEach((e) => e.type === 'done' && e.blockId && live.current.markDone(e.dateKey, e.blockId))
        )
        .catch((e) => console.error('События будильника не прочитались:', e));
    const onVisible = () => document.visibilityState === 'visible' && void pull();
    void pull();
    const listener = MuninAlarm.addListener('alarmEvent', () => void pull());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      void listener.then((l) => l.remove());
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return { ringing, stop, later, nextAt: upcoming?.at ?? null };
}
