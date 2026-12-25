import React, { useEffect } from 'react';
import { Pause, Timer as TimerIcon } from 'lucide-react';
import { useSecond } from '../hooks/useNow';
import { formatClock, isIdle, secondsLeft, TimerState } from '../utils/timer';

/** Пока таймер заведён, остаток виден в шапке и в заголовке окна */
export const TimerPill: React.FC<{ state: TimerState; onOpen: () => void }> = ({ state, onOpen }) => {
  const running = state.endsAt !== null;
  const now = useSecond(running);
  const clock = formatClock(secondsLeft(state, now));

  useEffect(() => {
    document.title = running ? `${clock} ${state.mode === 'focus' ? 'Фокус' : 'Отдых'} · Munin` : 'Munin';
  }, [running, clock, state.mode]);

  if (isIdle(state) || state.finished) return null;
  return (
    <button type="button" onClick={onOpen} aria-label={`Таймер: осталось ${clock}`}
      className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-accent text-on-accent text-sm font-semibold tabular-nums hover:bg-accent-hover transition-colors">
      {running ? <TimerIcon className="w-4 h-4" /> : <Pause className="w-4 h-4 fill-current" />}
      {clock}
    </button>
  );
};
