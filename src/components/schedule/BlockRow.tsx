import React from 'react';
import { AlarmClock, Pencil, Play } from 'lucide-react';
import { LearningTrack } from '../../types';
import { formatMinutes, toMinutes } from '../../utils/dates';
import { categoryMeta, endOf, isGoal, ScheduleBlock, ScheduleState } from '../../utils/schedule';
import { nextStep } from '../../utils/tracks';
import { FormattedText } from '../ui/FormattedText';
import { Button, IconButton } from '../ui/Button';
import { CheckButton } from '../ui/controls';

interface Props {
  schedule: ScheduleState;
  block: ScheduleBlock;
  done: boolean;
  /** Идёт сейчас / следующее сегодня */
  state: 'active' | 'next' | null;
  /** Минута дня, чтобы посчитать, сколько осталось */
  minute: number;
  rings: boolean;
  isFuture: boolean;
  /** Для этого дела уже идёт таймер */
  timerRunning: boolean;
  track?: LearningTrack;
  onToggle: () => void;
  /** Нет, если дело осталось только в истории */
  onEdit?: () => void;
  onStartTimer?: () => void;
  onStepDone: (stepId: string) => void;
  onOpenTrack: () => void;
}

export const BlockRow: React.FC<Props> = ({
  schedule, block: b, done, state, minute, rings, isFuture, timerRunning, track,
  onToggle, onEdit, onStartTimer, onStepDone, onOpenTrack,
}) => {
  const meta = categoryMeta(schedule, b.category);
  const step = track && nextStep(track);
  const start = toMinutes(b.start);
  const goal = isGoal(b);
  const when =
    done ? null
      : state === 'active' ? `Идёт, осталось ${formatMinutes(start + b.duration - minute)}`
        : state === 'next' ? `Через ${formatMinutes(start - minute)}`
          : null;

  return (
    <li className={`card relative rounded-2xl pl-1.5 pr-2 sm:pr-3 py-2 flex items-start gap-1.5 overflow-hidden ${state === 'active' && !done ? '!border-line-strong' : ''}`}>
      <CheckButton round checked={done} disabled={isFuture} onClick={onToggle}
        label={isFuture ? `${b.title}: отметить можно будет в этот день` : b.title} />

      <div className="w-12 shrink-0 pt-2 tabular-nums">
        <div className={`text-[15px] leading-5 font-semibold ${done ? 'text-muted' : ''}`}>{b.start}</div>
        {b.category !== 'routine' && <div className="text-xs text-faint mt-0.5">{endOf(b)}</div>}
      </div>

      <div className="flex-1 min-w-0 pt-2 pb-1.5">
        <div className={`text-[15px] leading-5 ${goal ? 'font-medium' : ''} ${done ? 'line-through text-muted' : ''}`}>{b.title}</div>
        <div className="text-[13px] text-muted mt-1 flex items-center gap-x-2.5 gap-y-1 flex-wrap">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-2 h-2 rounded-full" style={{ background: meta.color }} />
            {meta.label}
          </span>
          {rings && <AlarmClock className="w-3.5 h-3.5" aria-label="Звонит как будильник" />}
          {when && <span className="text-fg font-medium">{when}</span>}
        </div>

        {track && !done && (
          <div className="mt-1.5 flex items-start -ml-2.5">
            {step && <CheckButton checked={false} label={`Шаг пройден: ${step.title}`} onClick={() => onStepDone(step.id)} />}
            <button
              type="button"
              className={`min-h-10 py-1.5 text-left text-sm hover:underline underline-offset-4 ${step ? '' : 'pl-2.5 text-muted'}`}
              onClick={onOpenTrack}
              title={`Открыть ветку «${track.title}»`}
            >
              {step ? <FormattedText text={step.title} /> : `Ветка «${track.title}» пройдена`}
            </button>
          </div>
        )}
        {b.notes && <p className="text-[13px] text-muted mt-1.5 whitespace-pre-line leading-relaxed">{b.notes}</p>}
      </div>

      <div className="flex items-center">
        {onStartTimer && !done && (state === 'active' ? (
          <Button variant="primary" onClick={onStartTimer} className="!px-3.5" aria-label={timerRunning ? 'Открыть таймер' : `Таймер на 25 минут: ${b.title}`}>
            <Play className="w-4 h-4 fill-current" /> <span className="tabular-nums">{timerRunning ? 'Идёт' : '25 мин'}</span>
          </Button>
        ) : (
          <IconButton label={timerRunning ? 'Открыть таймер' : `Таймер на 25 минут: ${b.title}`} onClick={onStartTimer}>
            <Play className={`w-4.5 h-4.5 ${timerRunning ? 'fill-current text-fg' : ''}`} />
          </IconButton>
        ))}
        {onEdit && <IconButton label={`Изменить: ${b.title}`} onClick={onEdit}><Pencil className="w-4 h-4" /></IconButton>}
      </div>

      {state === 'active' && !done && (
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-track">
          <div className="h-full bg-accent" style={{ width: `${Math.min(100, ((minute - start) / b.duration) * 100)}%` }} />
        </div>
      )}
    </li>
  );
};
