import React, { useEffect, useRef } from 'react';
import { useFocusTrap } from '../ui/Modal';
import { AlarmClock } from 'lucide-react';
import { AlarmSettings, playAlarm } from '../../utils/alarm';
import { clockOf } from '../../utils/dates';
import { Button } from '../ui/Button';

interface Props {
  title: string;
  now: Date;
  settings: AlarmSettings;
  onStop: () => void;
  onSnooze: () => void;
}

export const AlarmRinging: React.FC<Props> = ({ title, now, settings, onStop, onSnooze }) => {
  const initial = useRef(settings);
  const snooze = useRef(onSnooze);
  snooze.current = onSnooze;
  const panel = useRef<HTMLDivElement>(null);
  useFocusTrap(panel);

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
    <div ref={panel} tabIndex={-1} role="alertdialog" aria-modal="true" aria-label={title}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-10 p-6 text-center bg-(--bg-panel) outline-none">
      <AlarmClock className="w-12 h-12 animate-bounce motion-reduce:animate-none" aria-hidden />
      <div>
        <div className="text-7xl sm:text-8xl font-light tabular-nums tracking-tight">{clockOf(now)}</div>
        <div className="text-xl mt-3 text-muted">{title}</div>
      </div>
      <div className="flex flex-col gap-3 w-full max-w-xs">
        <Button variant="primary" onClick={onStop} data-autofocus className="min-h-16 !text-lg">Встал</Button>
        <Button onClick={onSnooze} className="min-h-13 !text-base">Ещё 5 минут</Button>
      </div>
    </div>
  );
};
