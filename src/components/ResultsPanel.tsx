import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { ActivityMap } from '../types';
import { formatDateKey } from '../utils/activity';
import {
  addDays, blocksFor, BlockCategory, categoryMeta, DAY_NAMES, percentColor, dayResult, isoDay, mondayOf,
  parseKey, scheduleStreak, ScheduleState, startOf,
} from '../utils/schedule';
import { DayRing } from './DayRing';

interface Props {
  schedule: ScheduleState;
  activity: ActivityMap;
  now: Date;
}

const card = 'p-5 sm:p-6 rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)]';
const arrow = 'p-2 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-subtle)]';

export const ResultsPanel: React.FC<Props> = ({ schedule: s, activity, now }) => {
  const todayKey = formatDateKey(now);
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [picked, setPicked] = useState(todayKey);
  const [hovered, setHovered] = useState<string | null>(null);

  // Общий график: 14 дней
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(now, i - 13);
    return { date, key: formatDateKey(date), result: dayResult(s, date, now) };
  });
  const tracked = days.filter((d) => d.result.tracked);
  const done = tracked.reduce((n, d) => n + d.result.done, 0);
  const total = tracked.reduce((n, d) => n + d.result.total, 0);
  const shown = days.find((d) => d.key === hovered);

  // По направлениям за те же дни
  const byCategory = new Map<BlockCategory, { done: number; total: number }>();
  tracked.forEach((d) =>
    blocksFor(s, d.date).forEach((b) => {
      const row = byCategory.get(b.category) || { done: 0, total: 0 };
      row.total++;
      if (s.done[d.key]?.includes(b.id)) row.done++;
      byCategory.set(b.category, row);
    })
  );

  // Календарь месяца
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const cells = Array.from({ length: isoDay(month) - 1 + last.getDate() }, (_, i) =>
    addDays(mondayOf(month), i)
  );
  const pickedDate = parseKey(picked);
  const pickedResult = dayResult(s, pickedDate, now);
  const pickedBlocks = blocksFor(s, pickedDate);
  const moveMonth = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const longDate = (d: Date) => d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <section className={card}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-medium">Общий результат</h2>
            <p className="text-xs text-[var(--text-muted)] mt-1" aria-live="polite">
              {shown
                ? `${longDate(shown.date)}: ${
                    shown.result.tracked ? `${shown.result.done} из ${shown.result.total}` : 'учёт ещё не вёлся'
                  }`
                : 'Доля выполненных дел за последние 14 дней'}
            </p>
          </div>
          <div className="flex gap-5 text-right shrink-0">
            <div>
              <div className="text-2xl font-light">{total ? Math.round((done / total) * 100) : 0}%</div>
              <div className="text-xs text-[var(--text-muted)]">{done} из {total}</div>
            </div>
            <div>
              <div className="text-2xl font-light">{scheduleStreak(s, now)}</div>
              <div className="text-xs text-[var(--text-muted)]">дней в серии</div>
            </div>
          </div>
        </div>

        <div className="flex gap-2 mt-6">
          <div className="h-32 flex flex-col justify-between text-[11px] text-[var(--text-muted)] text-right w-9 -my-2">
            <span>100%</span><span>50%</span><span>0%</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="relative h-28 flex">
              {[0, 50, 100].map((p) => (
                <div key={p} className="absolute inset-x-0 border-t border-[var(--border-card)]" style={{ bottom: `${p}%` }} />
              ))}
              {days.map((d) => (
                <div
                  key={d.key}
                  tabIndex={0}
                  role="img"
                  aria-label={`${longDate(d.date)}: ${d.result.tracked ? `${d.result.percent}%` : 'нет данных'}`}
                  onMouseEnter={() => setHovered(d.key)}
                  onMouseLeave={() => setHovered(null)}
                  onFocus={() => setHovered(d.key)}
                  onBlur={() => setHovered(null)}
                  className="relative flex-1 h-full flex items-end justify-center"
                >
                  {d.result.tracked && (
                    <div
                      className="w-3/5 max-w-6 rounded-t transition-[height,background-color] duration-500"
                      style={{ height: `${d.result.percent}%`, background: percentColor(d.result.percent), opacity: hovered && hovered !== d.key ? 0.5 : 1 }}
                    />
                  )}
                </div>
              ))}
            </div>
            <div className="flex mt-2 text-[11px] text-[var(--text-muted)]">
              {days.map((d) => (
                <span key={d.key} className={`flex-1 text-center ${d.key === todayKey ? 'text-[var(--text-main)] font-semibold' : ''}`}>
                  {d.date.getDate()}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-x-8 gap-y-3 mt-6">
          {[...byCategory].map(([id, row]) => (
            <div key={id} className="flex items-center gap-3 text-xs">
              <span className="w-24 shrink-0">{categoryMeta(s, id).label}</span>
              <div className="flex-1 h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${(row.done / row.total) * 100}%`, background: percentColor((row.done / row.total) * 100) }} />
              </div>
              <span className="w-12 text-right text-[var(--text-muted)] tabular-nums">{row.done}/{row.total}</span>
            </div>
          ))}
        </div>
      </section>

      <section className={`${card} grid md:grid-cols-[1fr_260px] gap-6`}>
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-medium first-letter:uppercase">
              {month.toLocaleDateString('ru-RU', { month: 'long' })} {month.getFullYear()}
            </h2>
            <div>
              <button className={arrow} aria-label="Прошлый месяц" onClick={() => moveMonth(-1)}><ChevronLeft className="w-4 h-4" /></button>
              <button className={arrow} aria-label="Следующий месяц" onClick={() => moveMonth(1)}><ChevronRight className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {DAY_NAMES.map((n) => <div key={n} className="text-[11px] text-[var(--text-muted)] pb-1">{n}</div>)}
            {cells.map((d) => {
              const key = formatDateKey(d);
              if (d < month) return <span key={key} />;
              const r = dayResult(s, d, now);
              return (
                <button
                  key={key}
                  onClick={() => setPicked(key)}
                  aria-pressed={picked === key}
                  aria-label={`${longDate(d)}${r.tracked ? `, сделано ${r.done} из ${r.total}` : ''}`}
                  className={`rounded-2xl border ${
                    picked === key
                      ? 'border-[var(--accent)] bg-[var(--bg-subtle)]'
                      : key === todayKey
                        ? 'border-[var(--text-muted)]'
                        : 'border-transparent hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <DayRing day={d.getDate()} result={r} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="md:border-l md:pl-6 border-[var(--border-card)]">
          <h3 className="text-sm font-medium first-letter:uppercase">{longDate(pickedDate)}</h3>
          <p className="text-xs text-[var(--text-muted)] mt-1 mb-3">
            {pickedResult.tracked
              ? `Сделано ${pickedResult.done} из ${pickedResult.total}`
              : picked > todayKey
                ? `В плане: ${pickedResult.total}`
                : 'График ещё не вёлся'}
            {activity[picked] ? ` · действий в Munin: ${activity[picked]}` : ''}
          </p>
          {(pickedResult.tracked || picked > todayKey) && (
            <ul className="space-y-2 text-xs">
              {pickedBlocks.map((b) => {
                const ok = s.done[picked]?.includes(b.id);
                return (
                  <li key={b.id} className="flex gap-2">
                    <span className="w-4 shrink-0">{ok && <Check className="w-4 h-4 text-[var(--heat-4)]" aria-label="Сделано" />}</span>
                    <span className="text-[var(--text-muted)] tabular-nums">{startOf(s, b)}</span>
                    <span>{b.title}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </>
  );
};
