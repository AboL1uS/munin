import React, { useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { DayCounts, LearningTrack } from '../../types';
import { addDays, count, formatDateKey, formatMinutes, isoDay, longDate, mondayOf, parseKey, plural } from '../../utils/dates';
import {
  BlockCategory, categoryMeta, DAY_NAMES, dayResult, percentColor, planFor, ScheduleState, scheduleStreak, trackingStart,
} from '../../utils/schedule';
import { DayRing } from '../schedule/DayRing';
import { IconButton } from '../ui/Button';
import { ProgressBar } from '../ui/controls';
import { FormattedText } from '../ui/FormattedText';

interface Props {
  schedule: ScheduleState;
  tracks: LearningTrack[];
  focus: DayCounts;
  now: Date;
  onOpenDay: (dateKey: string) => void;
}

const DAYS = 14;

const Stat: React.FC<{ value: string; label: string }> = ({ value, label }) => (
  <div>
    <div className="text-xl sm:text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
    <div className="text-sm text-muted">{label}</div>
  </div>
);

export const ResultsPanel: React.FC<Props> = ({ schedule: s, tracks, focus, now, onOpenDay }) => {
  const today = formatDateKey(now);
  const start = trackingStart(s, now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [picked, setPicked] = useState(today);
  const [hovered, setHovered] = useState<string | null>(null);

  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = addDays(now, i - DAYS + 1);
    return { date, key: formatDateKey(date), result: dayResult(s, date, now, start) };
  });
  const tracked = days.filter((d) => d.result.tracked);
  const done = tracked.reduce((n, d) => n + d.result.done, 0);
  const total = tracked.reduce((n, d) => n + d.result.total, 0);
  const focusMinutes = days.reduce((n, d) => n + (focus[d.key] ?? 0), 0);
  const streak = scheduleStreak(s, now);
  const shown = days.find((d) => d.key === hovered);

  // По направлениям за те же дни
  const byCategory = new Map<BlockCategory, { done: number; total: number }>();
  tracked.forEach((d) =>
    planFor(s, d.date, now).forEach((b) => {
      const row = byCategory.get(b.category) ?? { done: 0, total: 0 };
      row.total++;
      if (s.done[d.key]?.includes(b.id)) row.done++;
      byCategory.set(b.category, row);
    })
  );

  // Шаги веток, пройденные в выбранный день
  const steps = useMemo(
    () => tracks.flatMap((t) => t.topics.flatMap((g) => g.tasks))
      .filter((k) => k.completedAt && formatDateKey(new Date(k.completedAt)) === picked),
    [tracks, picked]
  );

  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const cells = Array.from({ length: isoDay(month) - 1 + last.getDate() }, (_, i) => addDays(mondayOf(month), i));
  const pickedDate = parseKey(picked);
  const pickedResult = dayResult(s, pickedDate, now, start);
  const visible = pickedResult.tracked || picked > today;
  const pickedPlan = visible ? planFor(s, pickedDate, now) : [];
  const moveMonth = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <>
      <section className="card p-5 sm:p-6 rounded-3xl" aria-labelledby="results-title">
        <h2 id="results-title" className="text-lg font-semibold">Последние 14 дней</h2>
        <div className="grid grid-cols-3 sm:flex gap-x-4 sm:gap-x-10 mt-4">
          <Stat value={`${total ? Math.round((done / total) * 100) : 0}%`} label={total ? `сделано ${done} из ${total}` : 'дел ещё не было'} />
          <Stat value={String(streak)} label={`${plural(streak, 'день', 'дня', 'дней')} подряд`} />
          <Stat value={formatMinutes(focusMinutes)} label="в фокусе" />
        </div>

        <p className="text-sm text-muted mt-6 h-5 first-letter:uppercase" aria-live="polite">
          {shown && `${longDate(shown.date)}: ${shown.result.tracked ? `${shown.result.done} из ${shown.result.total}` : 'учёта ещё не было'}`}
        </p>
        <div className="flex gap-2 mt-2">
          <div aria-hidden className="h-32 -my-2 w-10 flex flex-col justify-between text-xs text-faint text-right">
            <span>100%</span><span>50%</span><span>0%</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-28 flex">
              {[0, 50, 100].map((p) => <div key={p} aria-hidden className="absolute inset-x-0 border-t border-line" style={{ bottom: `${p}%` }} />)}
              {days.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  aria-label={`${longDate(d.date)}: ${d.result.tracked ? `сделано ${d.result.done} из ${d.result.total}` : 'нет данных'}`}
                  onMouseEnter={() => setHovered(d.key)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(d.key)}
                  onBlur={() => setHovered(null)}
                  onClick={() => {
                    setPicked(d.key);
                    setMonth(new Date(d.date.getFullYear(), d.date.getMonth(), 1));
                  }}
                  className="relative flex-1 h-full flex items-end justify-center rounded-t"
                >
                  {d.result.tracked && (
                    <span
                      className="block w-3/5 max-w-6 min-h-0.5 rounded-t transition-[height,background-color,opacity] duration-300"
                      style={{ height: `${d.result.percent}%`, background: percentColor(d.result.percent), opacity: hovered && hovered !== d.key ? 0.45 : 1 }}
                    />
                  )}
                </button>
              ))}
            </div>
            <div aria-hidden className="flex mt-2 text-xs text-faint tabular-nums">
              {days.map((d) => (
                <span key={d.key} className={`flex-1 text-center ${d.key === today ? 'text-fg font-bold' : ''}`}>{d.date.getDate()}</span>
              ))}
            </div>
          </div>
        </div>

        {byCategory.size > 0 && (
          <div className="grid sm:grid-cols-2 gap-x-10 gap-y-3 mt-7">
            {[...byCategory].sort((a, b) => b[1].total - a[1].total).map(([id, row]) => {
              const { label } = categoryMeta(s, id);
              return (
                <div key={id} className="flex items-center gap-3 text-sm">
                  <span className="w-28 shrink-0 truncate">{label}</span>
                  <ProgressBar percent={Math.round((row.done / row.total) * 100)} label={label} className="h-2 flex-1" />
                  <span className="min-w-10 text-right text-muted tabular-nums">{row.done}/{row.total}</span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="card p-5 sm:p-6 rounded-3xl grid md:grid-cols-[1fr_280px] gap-6 md:gap-8" aria-label="Календарь">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-lg font-semibold first-letter:uppercase">
              {month.toLocaleDateString('ru-RU', { month: 'long' })} {month.getFullYear()}
            </h2>
            <div className="flex -mr-2">
              <IconButton label="Прошлый месяц" onClick={() => moveMonth(-1)}><ChevronLeft className="w-5 h-5" /></IconButton>
              <IconButton label="Следующий месяц" onClick={() => moveMonth(1)}><ChevronRight className="w-5 h-5" /></IconButton>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {DAY_NAMES.map((n) => <div key={n} className="text-xs text-muted pb-1">{n}</div>)}
            {cells.map((d) => {
              const key = formatDateKey(d);
              if (d < month) return <span key={key} />;
              const r = dayResult(s, d, now, start);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPicked(key)}
                  aria-pressed={picked === key}
                  aria-label={`${longDate(d)}${r.tracked ? `, сделано ${r.done} из ${r.total}` : ''}`}
                  className={`rounded-2xl border transition-colors ${
                    picked === key ? 'border-accent bg-subtle' : key === today ? 'border-line-strong' : 'border-transparent hover:bg-subtle'
                  }`}
                >
                  <DayRing day={d.getDate()} result={r} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:border-l md:pl-8 border-line">
          <h3 className="text-[15px] font-semibold first-letter:uppercase">{longDate(pickedDate)}</h3>
          <p className="text-sm text-muted mt-1">
            {pickedResult.tracked ? `Сделано ${pickedResult.done} из ${pickedResult.total}` : picked > today ? `В плане: ${pickedResult.total}` : 'Учёта ещё не было'}
            {focus[picked] ? `, в фокусе ${formatMinutes(focus[picked])}` : ''}
          </p>
          {pickedPlan.length > 0 && (
            <ul className="space-y-2 text-sm mt-4">
              {pickedPlan.map((b) => {
                const ok = s.done[picked]?.includes(b.id);
                return (
                  <li key={b.id} className="flex gap-2.5">
                    <span className="w-4 shrink-0 pt-0.5">{ok && <Check className="w-4 h-4 text-done" strokeWidth={3} aria-label="Сделано" />}</span>
                    <span className="text-muted tabular-nums">{b.start}</span>
                    <span className={ok ? '' : 'text-muted'}>{b.title}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {steps.length > 0 && (
            <div className="mt-4 text-sm">
              <p className="font-medium">{count(steps.length, 'шаг пройден', 'шага пройдено', 'шагов пройдено')}</p>
              <ul className="space-y-1 mt-1.5 text-muted">
                {steps.slice(0, 6).map((k) => <li key={k.id} className="truncate"><FormattedText text={k.title} /></li>)}
              </ul>
            </div>
          )}
          <button type="button" onClick={() => onOpenDay(picked)} className="mt-3 min-h-10 text-sm font-medium underline underline-offset-4">Открыть день в графике</button>
        </div>
      </section>
    </>
  );
};
