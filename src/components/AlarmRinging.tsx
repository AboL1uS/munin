import React, { useEffect, useRef } from 'react';
import { AlarmClock } from 'lucide-react';
import { AlarmSettings, playAlarm } from '../utils/alarm';

interface Props {
  title: string;
  time: string;
  settings: AlarmSettings;
  onStop: () => void;
  onSnooze: () => void;
}

export const AlarmRinging: React.FC<Props> = ({ title, time, settings, onStop, onSnooze }) => {
  const initial = useRef(settings);
  const snooze = useRef(onSnooze);
  snooze.current = onSnooze;

  useEffect(() => {
    window.munin?.showWindow();
    const stop = playAlarm(initial.current, true);
    // Никто не подошёл за 10 минут: пауза и ещё одна попытка
    const timer = setTimeout(() => snooze.current(), 10 * 60000);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, []);

  return (
    <div role="alertdialog" aria-label={title} className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-8 p-6 text-center bg-[var(--bg-main)]">
      <AlarmClock className="w-12 h-12 animate-bounce" />
      <div>
        <div className="text-7xl sm:text-8xl font-light tabular-nums">{time}</div>
        <div className="text-xl mt-3 text-[var(--text-muted)]">{title}</div>
      </div>
      <div className="flex flex-col gap-3 w-full max-w-xs">
        <button onClick={onStop} className="py-4 rounded-full text-lg font-semibold bg-[var(--accent)] text-[var(--accent-text)]">
          Встал
        </button>
        <button onClick={onSnooze} className="py-3 rounded-full border border-[var(--border-card)] text-[var(--text-muted)]">
          Ещё 5 минут
        </button>
      </div>
    </div>
  );
};
