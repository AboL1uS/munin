import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, formatDateKey, longDate, mondayOf } from '../../utils/dates';
import { DAY_NAMES, dayResult, ScheduleState, trackingStart } from '../../utils/schedule';
import { IconButton } from '../ui/Button';
import { DayRing } from './DayRing';
import { slide, useSwipe } from './motion';

interface Props {
  schedule: ScheduleState;
  selected: Date;
  now: Date;
  dir: number;
  onGo: (d: Date) => void;
}

/** Неделя кольцами: число, доля сделанного и переход на день */
export const WeekStrip: React.FC<Props> = ({ schedule: s, selected, now, dir, onGo }) => {
  const monday = mondayOf(selected);
  const key = formatDateKey(selected);
  const today = formatDateKey(now);
  const start = trackingStart(s, now);
  const swipe = useSwipe((step) => onGo(addDays(selected, step * 7)));

  return (
    <div className="flex items-center gap-1 -mx-2 sm:mx-0">
      <IconButton label="Прошлая неделя" onClick={() => onGo(addDays(selected, -7))} className="on-wallpaper">
        <ChevronLeft className="w-5 h-5" />
      </IconButton>
      <div className="flex-1 overflow-hidden p-1" {...swipe}>
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          <motion.div key={formatDateKey(monday)} {...slide(dir)} className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {DAY_NAMES.map((name, i) => {
              const d = addDays(monday, i);
              const k = formatDateKey(d);
              const r = dayResult(s, d, now, start);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={k === key}
                  aria-current={k === today ? 'date' : undefined}
                  aria-label={`${longDate(d)}${r.tracked ? `, сделано ${r.done} из ${r.total}` : ''}`}
                  onClick={() => onGo(d)}
                  className={`card py-2 rounded-2xl text-center transition-colors ${
                    k === key ? 'card-on !border-accent' : 'card-hover'
                  }`}
                >
                  <div className={`text-xs ${k === today ? 'font-bold' : 'text-muted'}`}>{name}</div>
                  <DayRing day={d.getDate()} result={r} />
                  <div className="text-xs text-muted tabular-nums">{r.tracked ? `${r.done}/${r.total}` : r.total || '–'}</div>
                </button>
              );
            })}
          </motion.div>
        </AnimatePresence>
      </div>
      <IconButton label="Следующая неделя" onClick={() => onGo(addDays(selected, 7))} className="on-wallpaper">
        <ChevronRight className="w-5 h-5" />
      </IconButton>
    </div>
  );
};
