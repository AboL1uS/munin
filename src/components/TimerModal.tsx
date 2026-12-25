import React from 'react';
import { Coffee, Minus, PartyPopper, Pause, Play, Plus, RotateCcw } from 'lucide-react';
import { PomodoroMode } from '../types';
import { SOUND_NAMES } from '../utils/alarm';
import { formatMinutes } from '../utils/dates';
import { formatClock, isIdle, MODE_MINUTES, secondsLeft } from '../utils/timer';
import type { Timer, TimerSound } from '../hooks/useTimer';
import { useSecond } from '../hooks/useNow';
import { isAndroidApp } from '../utils/nativeAlarm';
import { Button, IconButton } from './ui/Button';
import { inputClass } from './ui/controls';
import { Modal } from './ui/Modal';

const MODES: { id: PomodoroMode; label: string }[] = [
  { id: 'focus', label: 'Фокус' },
  { id: 'short_break', label: 'Отдых' },
  { id: 'long_break', label: 'Перерыв' },
];

const R = 88;
const LENGTH = 2 * Math.PI * R;

interface Props {
  timer: Timer;
  /** Сколько минут фокуса уже набралось сегодня */
  focusToday: number;
  onClose: () => void;
}

export const TimerModal: React.FC<Props> = ({ timer, focusToday, onClose }) => {
  const { state, begin } = timer;
  const running = state.endsAt !== null;
  const now = useSecond(running);
  const left = secondsLeft(state, now);
  const close = () => {
    timer.silence();
    // Итог посмотрели: при следующем открытии таймер готов к новому кругу
    if (state.finished) begin('focus', false);
    onClose();
  };

  const isFocus = state.mode === 'focus';
  const task = isFocus && state.target ? state.target.title : null;

  return (
    <Modal title="Таймер" subtitle={focusToday ? `Сегодня в фокусе ${formatMinutes(focusToday)}` : undefined} size="sm" onClose={close}>
      {state.finished ? (
        <div className="text-center py-4">
          {isFocus ? <PartyPopper className="w-10 h-10 mx-auto" aria-hidden /> : <Coffee className="w-10 h-10 mx-auto" aria-hidden />}
          <p className="text-xl font-semibold mt-4" role="status">{isFocus ? 'Фокус окончен' : 'Перерыв окончен'}</p>
          <p className="text-[15px] text-muted mt-1.5">
            {!isFocus ? 'Продолжим?' : state.target ? `«${state.target.title}» отмечено сделанным` : `${formatMinutes(Math.round(state.duration / 60))} засчитано`}
          </p>
          <div className="flex flex-col gap-2 mt-7">
            {isFocus ? (
              <>
                <Button variant="primary" data-autofocus className="min-h-12" onClick={() => begin('short_break', true)}>Отдохнуть 5 минут</Button>
                <Button className="min-h-12" onClick={() => begin('focus', true)}>Ещё 25 минут</Button>
              </>
            ) : (
              <Button variant="primary" data-autofocus className="min-h-12" onClick={() => begin('focus', true)}>Начать фокус</Button>
            )}
            <Button variant="ghost" onClick={close}>Хватит на сейчас</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-subtle" role="group" aria-label="Что засекаем">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={state.mode === m.id} onClick={() => state.mode !== m.id && begin(m.id, false)}
                className={`min-h-11 rounded-xl text-sm transition-colors ${state.mode === m.id ? 'bg-accent text-on-accent font-semibold' : 'text-muted hover:text-fg'}`}>
                {m.label} <span className="tabular-nums opacity-75">{MODE_MINUTES[m.id]}</span>
              </button>
            ))}
          </div>

          <div className="relative w-56 h-56 mx-auto my-6">
            <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90" aria-hidden>
              <circle cx="100" cy="100" r={R} fill="none" strokeWidth="6" stroke="var(--bg-track)" />
              <circle cx="100" cy="100" r={R} fill="none" strokeWidth="6" stroke="var(--accent)" strokeLinecap="round"
                strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - left / state.duration)}
                style={{ transition: 'stroke-dashoffset 0.5s linear' }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
              <span role="timer" className="text-5xl font-medium tabular-nums tracking-tight">{formatClock(left)}</span>
              {task && <span className="text-sm text-muted mt-2 line-clamp-2">{task}</span>}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2">
            <IconButton label="Убавить 5 минут" onClick={() => timer.adjust(-5)} disabled={left <= 300} className="border border-line"><Minus className="w-4 h-4" /></IconButton>
            <Button variant="primary" data-autofocus onClick={timer.toggle} className="min-h-12 px-7 !text-base">
              {running ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
              {running ? 'Пауза' : isIdle(state) ? 'Начать' : 'Продолжить'}
            </Button>
            <IconButton label="Прибавить 5 минут" onClick={() => timer.adjust(5)} className="border border-line"><Plus className="w-4 h-4" /></IconButton>
          </div>
          <div className="h-10 mt-1 text-center">
            {!isIdle(state) && (
              <Button variant="ghost" onClick={() => begin(state.mode, false)}><RotateCcw className="w-4 h-4" /> Сбросить</Button>
            )}
          </div>
        </>
      )}

      {/* На телефоне в конце звучит обычное уведомление */}
      <label className="flex items-center gap-3 mt-4 pt-4 border-t border-line text-[15px]">
        <span className="flex-1">Звук в конце</span>
        <select value={timer.sound} onChange={(e) => timer.setSound(e.target.value as TimerSound)} className={`${inputClass} !w-auto max-w-44`}>
          {isAndroidApp ? (
            <option value={timer.sound === 'none' ? 'soft' : timer.sound}>Как у уведомлений</option>
          ) : (
            <>
              {Object.entries(SOUND_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              {timer.sound === 'custom' && <option value="custom">Свой файл</option>}
            </>
          )}
          <option value="none">Без звука</option>
        </select>
      </label>
    </Modal>
  );
};
