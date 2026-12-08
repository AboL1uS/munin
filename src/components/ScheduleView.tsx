import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlarmClock, Bell, BellOff, Check, ChevronLeft, ChevronRight, Flame, Pencil, Play, Plus, Trash2, X,
} from 'lucide-react';
import { formatDateKey } from '../utils/activity';
import {
  addDays, allCategories, blocksFor, CATEGORY_COLORS, categoryMeta, CustomCategory, DAY_NAMES, dayResult, endOf, isGoal,
  isoDay, mondayOf, ScheduleBlock, scheduleStreak, ScheduleState, showNotification, startOf,
  studyWeekNumber, trackIdOf, weekType,
} from '../utils/schedule';
import { LearningTrack } from '../types';
import { AlarmSettings, hasAlarm } from '../utils/alarm';
import { AlarmSettingsModal } from './AlarmSettingsModal';
import { isAndroidApp } from '../utils/nativeAlarm';
import { DayRing } from './DayRing';
import { askConfirm, showMessage } from './Dialog';

interface Props {
  schedule: ScheduleState;
  now: Date;
  onChange: (updater: (s: ScheduleState) => ScheduleState) => void;
  onToggle: (dateKey: string, blockId: string) => void;
  onStartTimer: (target: { dateKey: string; id: string; title: string }) => void;
  alarm: AlarmSettings;
  onAlarmChange: (next: AlarmSettings) => void;
  nextAlarmAt: Date | null;
  tracks: LearningTrack[];
  onToggleTrackTask: (trackId: string, taskId: string) => void;
  onOpenTrack: (trackId: string) => void;
}

const card = 'bg-[var(--bg-card)] border border-[var(--border-card)]';
const pill =
  'flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--bg-subtle)] hover:bg-[var(--bg-card-hover)] border border-[var(--border-card)] text-xs text-[var(--text-main)] transition-colors';
const icon =
  'p-2 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--bg-subtle)] transition-colors';
const input =
  'w-full mt-1 px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-card)] text-sm text-[var(--text-main)]';

export const ScheduleView: React.FC<Props> = ({
  schedule: s, now, onChange, onToggle, onStartTimer, tracks, onToggleTrackTask, onOpenTrack,
  alarm, onAlarmChange, nextAlarmAt,
}) => {
  const todayKey = formatDateKey(now);
  const [picked, setPicked] = useState<Date | null>(null);
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [draft, setDraft] = useState<ScheduleBlock | null>(null);
  const [weekEdit, setWeekEdit] = useState<string | null>(null);
  const [newCat, setNewCat] = useState<CustomCategory | null>(null);
  /** Куда листаем: 1 — вперёд, -1 — назад (для анимации) */
  const [dir, setDir] = useState(1);
  const touch = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!draft) setNewCat(null);
  }, [draft]);

  const selected = picked ?? now;
  const key = formatDateKey(selected);
  const list = blocksFor(s, selected);
  const result = dayResult(s, selected, now);
  const doneIds = s.done[key] || [];
  const monday = mondayOf(selected);
  const go = (d: Date) => {
    setDir(d.getTime() >= selected.getTime() ? 1 : -1);
    setPicked(formatDateKey(d) === todayKey ? null : d);
  };
  // Свайп влево-вправо на телефоне: соседний день (или неделя, если листать полоску дней)
  const swipe = (step: number) => ({
    onTouchStart: (e: React.TouchEvent) => {
      touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const t = touch.current;
      touch.current = null;
      if (!t) return;
      const dx = e.changedTouches[0].clientX - t.x;
      const dy = e.changedTouches[0].clientY - t.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(addDays(selected, dx < 0 ? step : -step));
    },
  });
  const slide = {
    initial: { opacity: 0, x: dir * 36 },
    animate: { opacity: 1, x: 0 },
    exit: { opacity: 0, x: -dir * 36 },
    transition: { duration: 0.18, ease: 'easeOut' as const },
  };
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const toggleNotify = async () => {
    if (s.notify && 'Notification' in window && Notification.permission === 'granted') {
      onChange((p) => ({ ...p, notify: false }));
      return;
    }
    if (!('Notification' in window)) {
      void showMessage('Здесь уведомления не поддерживаются. Используй календарь.');
      return;
    }
    if ((await Notification.requestPermission()) === 'granted') {
      onChange((p) => ({ ...p, notify: true }));
      showNotification('Munin', 'Уведомления включены');
    } else {
      void showMessage('Уведомления запрещены в настройках системы или браузера.');
    }
  };

  const saveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !draft.title.trim() || (!draft.date && !draft.days.length)) return;
    onChange((p) => ({
      ...p,
      blocks: p.blocks.some((b) => b.id === draft.id)
        ? p.blocks.map((b) => (b.id === draft.id ? draft : b))
        : [...p.blocks, draft],
    }));
    setDraft(null);
  };

  const notifyOn =
    s.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted';

  return (
    <div className="max-w-3xl w-full mx-auto space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-light tracking-tight">
            {key === todayKey
              ? 'Сегодня'
              : selected.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1 flex items-center gap-2 flex-wrap">
            <span>{result.total ? `Сделано ${result.done} из ${result.total}` : 'На этот день дел нет'}</span>
            <span aria-hidden>·</span>
            {weekEdit !== null ? (
              <form
                className="inline-flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  const n = Math.round(Number(weekEdit));
                  onChange((p) => ({
                    ...p,
                    studyWeek: n > 0 ? { monday: formatDateKey(mondayOf(selected)), number: n } : undefined,
                  }));
                  setWeekEdit(null);
                }}
              >
                <input
                  autoFocus type="number" min={0} max={60} value={weekEdit} placeholder="№"
                  onChange={(e) => setWeekEdit(e.target.value)}
                  onBlur={(e) => !e.relatedTarget && setWeekEdit(null)}
                  className="w-14 px-2 py-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-card)] text-[var(--text-main)]"
                />
                <span className="text-xs">-я неделя</span>
                <button className="text-xs underline">ОК</button>
              </form>
            ) : (
              <button
                className="hover:text-[var(--text-main)] hover:underline"
                title="Нажми, чтобы указать номер учебной недели. 0 убирает номер."
                onClick={() => setWeekEdit(String(studyWeekNumber(s, selected) ?? ''))}
              >
                {studyWeekNumber(s, selected)
                  ? `${studyWeekNumber(s, selected)}-я неделя`
                  : 'указать номер недели'}
              </button>
            )}
          </p>
        </div>
        <div
          className={`${card} rounded-2xl px-4 py-2.5 flex items-center gap-2`}
          title="Дни, где сделано хотя бы одно дело. Один пропуск серию не рвёт, два подряд рвут."
        >
          <Flame className="w-4 h-4 text-amber-500" />
          <span className="text-lg font-mono">{scheduleStreak(s, now)}</span>
          <span className="text-xs text-[var(--text-muted)]">дней</span>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <button className={icon} aria-label="Прошлая неделя" onClick={() => go(addDays(selected, -7))}>
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex-1 overflow-hidden" {...swipe(7)}>
        <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={formatDateKey(monday)} {...slide} className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {DAY_NAMES.map((name, i) => {
            const d = addDays(monday, i);
            const k = formatDateKey(d);
            const active = k === key;
            const r = dayResult(s, d, now);
            return (
              <button
                key={name}
                aria-pressed={active}
                onClick={() => go(d)}
                className={`py-2 rounded-2xl border text-center transition-colors ${
                  active
                    ? 'bg-[var(--bg-subtle)] border-[var(--accent)]'
                    : k === todayKey
                      ? 'bg-[var(--bg-card)] border-[var(--text-muted)]'
                      : 'bg-[var(--bg-card)] border-[var(--border-card)] hover:bg-[var(--bg-card-hover)]'
                }`}
              >
                <div className="text-[11px] opacity-70">{name}</div>
                <DayRing day={d.getDate()} result={r} />
                <div className="text-[11px] opacity-70 tabular-nums">
                  {r.tracked ? `${r.done}/${r.total}` : r.total || '–'}
                </div>
              </button>
            );
          })}
        </motion.div>
        </AnimatePresence>
        </div>
        <button className={icon} aria-label="Следующая неделя" onClick={() => go(addDays(selected, 7))}>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      <div className="overflow-x-hidden -mx-2 px-2 min-h-[8rem]" {...swipe(1)}>
      <AnimatePresence mode="wait" initial={false}>
      <motion.div key={key} {...slide} className="space-y-2">
      {list.length === 0 && (
        <div className={`${card} rounded-2xl px-4 py-6 text-center text-sm text-[var(--text-muted)]`}>
          {s.blocks.length === 0
            ? 'График пока пустой. Нажми «Добавить дело» ниже, чтобы добавить первое.'
            : 'На этот день ничего нет. Можно отдохнуть или добавить дело.'}
        </div>
      )}

      <ul className="space-y-2">
        {list.map((b) => {
          const goal = isGoal(b);
          const track = tracks.find((t) => t.id === trackIdOf(b));
          const next = track?.topics.flatMap((t) => t.tasks).find((t) => !t.completed);
          const done = doneIds.includes(b.id);
          const start = startOf(s, b);
          const end = endOf(s, b);
          const current = key === todayKey && start <= clock && clock < end;
          return (
            <li
              key={b.id}
              className={`${card} rounded-2xl px-3 sm:px-4 py-3 flex items-start gap-3 ${
                current ? '!border-[var(--text-muted)]' : ''
              }`}
            >
                <button
                  role="checkbox"
                  aria-checked={done}
                  aria-label={b.title}
                  disabled={key > todayKey}
                  onClick={() => onToggle(key, b.id)}
                  className={`mt-0.5 w-6 h-6 shrink-0 rounded-full border-2 flex items-center justify-center transition-colors disabled:opacity-30 ${
                    done ? 'bg-green-600 border-green-600 text-white' : 'border-[var(--text-subtle)]'
                  }`}
                >
                  {done && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                </button>
              <div className="flex-1 min-w-0">
                <div className={`text-sm ${goal ? 'font-medium' : 'text-[var(--text-muted)]'} ${done ? 'line-through opacity-60' : ''}`}>
                  {b.title}
                </div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5 flex items-center gap-2 flex-wrap">
                  <span className="font-mono">
                    {b.category === 'routine' ? start : `${start}–${end}`}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: categoryMeta(s, b.category).color }} />
                    {categoryMeta(s, b.category).label}
                  </span>
                  {alarm.enabled && hasAlarm(b) && <AlarmClock className="w-3.5 h-3.5" aria-label="Будильник" />}
                  {current && <span className="text-[var(--text-main)] font-semibold">сейчас</span>}
                </div>
                {track && (
                  <div className="mt-2 flex items-start gap-2 text-xs">
                    {next && (
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-green-600"
                        checked={false}
                        onChange={() => onToggleTrackTask(track.id, next.id)}
                        aria-label={`Шаг пройден: ${next.title}`}
                        title="Отметить шаг в ветке"
                      />
                    )}
                    <button className="text-left hover:underline" onClick={() => onOpenTrack(track.id)} title={`Открыть ветку «${track.title}»`}>
                      {next ? next.title : `Ветка «${track.title}» пройдена`}
                    </button>
                  </div>
                )}
                {b.notes && (
                  <p className="text-xs text-[var(--text-muted)] mt-1.5 whitespace-pre-line leading-relaxed">{b.notes}</p>
                )}
              </div>
              {goal && b.category !== 'gym' && !done && key === todayKey && (
                <button onClick={() => onStartTimer({ dateKey: key, id: b.id, title: b.title })} className={icon} title="Начать: 25 минут, потом галочка" aria-label="Таймер на 25 минут">
                  <Play className="w-4 h-4" />
                </button>
              )}
              <button onClick={() => setDraft({ ...b })} className={icon} title="Изменить" aria-label={`Изменить: ${b.title}`}>
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </li>
          );
        })}
      </ul>
      </motion.div>
      </AnimatePresence>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          className={pill}
          onClick={() =>
            setDraft({
              id: `b-${Date.now()}`, title: '', category: 'review', days: [isoDay(selected)],
              date: key, start: '17:00', duration: 25,
            })
          }
        >
          <Plus className="w-3.5 h-3.5" /> Добавить дело
        </button>
        <button className={pill} onClick={() => setAlarmOpen(true)}>
          <AlarmClock className="w-3.5 h-3.5" />
          {alarm.enabled && nextAlarmAt
            ? `Будильник: ${nextAlarmAt.toLocaleString('ru-RU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
            : 'Будильник выключен'}
        </button>
        {/* На телефоне веб-уведомления не работают, там звонит нативный будильник */}
        {!isAndroidApp && <button className={pill} onClick={toggleNotify}>
          {notifyOn ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
          {notifyOn ? 'Уведомления включены' : 'Включить уведомления'}
        </button>}
      </div>

      {alarmOpen && (
        <AlarmSettingsModal
          settings={alarm}
          nextLabel={
            alarm.enabled && nextAlarmAt
              ? `Следующий: ${nextAlarmAt.toLocaleString('ru-RU', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`
              : 'Не заведён'
          }
          onChange={onAlarmChange}
          onClose={() => setAlarmOpen(false)}
        />
      )}

      {draft && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
          <form onSubmit={saveDraft} className={`${card} w-full max-w-md rounded-3xl p-6 space-y-4 max-h-[90vh] overflow-y-auto`}>
            <div className="flex items-center justify-between">
              <h2 className="font-medium">
                {s.blocks.some((b) => b.id === draft.id) ? 'Изменить' : 'Новое дело'}
              </h2>
              <button type="button" className={icon} aria-label="Закрыть" onClick={() => setDraft(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block text-xs text-[var(--text-muted)]">
              Название
              <input autoFocus required className={input} value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-xs text-[var(--text-muted)]">
                Тип
                <select className={input} value={draft.category}
                  onChange={(e) => {
                    if (e.target.value === '__new') {
                      const used = new Set(allCategories(s).map((c) => c.color));
                      setNewCat({ id: `c-${Date.now()}`, label: '', color: CATEGORY_COLORS.find((c) => !used.has(c)) ?? CATEGORY_COLORS[0] });
                    } else {
                      setDraft({ ...draft, category: e.target.value });
                    }
                  }}>
                  {allCategories(s).map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                  <option value="__new">+ Новый тип…</option>
                </select>
              </label>
              <label className="text-xs text-[var(--text-muted)]">
                Начало
                <input type="time" required className={input} value={startOf(s, draft)}
                  onChange={(e) => e.target.value && setDraft({ ...draft, start: e.target.value })} />
              </label>
              <label className="text-xs text-[var(--text-muted)]">
                Минут
                <input type="number" min={5} max={720} required className={input} value={draft.duration || ''}
                  onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })} />
              </label>
            </div>
            {newCat && (
              <div className="rounded-2xl p-3 space-y-3 bg-[var(--bg-subtle)] border border-[var(--border-card)]">
                <label className="block text-xs text-[var(--text-muted)]">
                  Новый тип
                  <input autoFocus className={input} placeholder="Например, Чтение" value={newCat.label} maxLength={24}
                    onChange={(e) => setNewCat({ ...newCat, label: e.target.value })} />
                </label>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Цвет">
                  {CATEGORY_COLORS.map((c) => (
                    <button type="button" key={c} role="radio" aria-checked={newCat.color === c} aria-label={c}
                      onClick={() => setNewCat({ ...newCat, color: c })}
                      className={`w-7 h-7 rounded-full transition-transform ${newCat.color === c ? 'ring-2 ring-offset-2 ring-[var(--text-main)] ring-offset-[var(--bg-subtle)] scale-110' : ''}`}
                      style={{ background: c }} />
                  ))}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" className="px-3 py-1.5 text-xs text-[var(--text-muted)]" onClick={() => setNewCat(null)}>
                    Отмена
                  </button>
                  <button type="button" disabled={!newCat.label.trim()}
                    className="px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--accent)] text-[var(--accent-text)] disabled:opacity-40"
                    onClick={() => {
                      const cat = { ...newCat, label: newCat.label.trim() };
                      onChange((p) => ({ ...p, categories: [...(p.categories || []), cat] }));
                      setDraft({ ...draft, category: cat.id });
                      setNewCat(null);
                    }}>
                    Добавить тип
                  </button>
                </div>
              </div>
            )}
            {s.categories?.some((c) => c.id === draft.category) &&
              !s.blocks.some((b) => b.category === draft.category && b.id !== draft.id) && !newCat && (
              <button type="button" className="text-xs text-[var(--text-muted)] hover:text-rose-400 underline"
                onClick={() => {
                  onChange((p) => ({ ...p, categories: p.categories?.filter((c) => c.id !== draft.category) }));
                  setDraft({ ...draft, category: 'review' });
                }}>
                Удалить тип «{categoryMeta(s, draft.category).label}»
              </button>
            )}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={!draft.date}
                onChange={(e) => setDraft({
                  ...draft,
                  date: e.target.checked ? undefined : key,
                  days: draft.days.length ? draft.days : [isoDay(selected)],
                })} />
              Повторять каждую неделю
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={hasAlarm(draft)}
                onChange={(e) => setDraft({ ...draft, alarm: e.target.checked })} />
              Звонить как будильник
            </label>
            {!draft.date && (
              <label className="block text-xs text-[var(--text-muted)]">
                Как часто
                <select className={input} value={draft.week || 0}
                  onChange={(e) => {
                    const w = Number(e.target.value);
                    setDraft({ ...draft, week: w === 1 || w === 2 ? w : undefined });
                  }}>
                  <option value={0}>Каждую неделю</option>
                  <option value={1}>Через неделю: неделя 1{weekType(s, selected) === 1 ? ' (эта)' : ''}</option>
                  <option value={2}>Через неделю: неделя 2{weekType(s, selected) === 2 ? ' (эта)' : ''}</option>
                </select>
              </label>
            )}
            {!draft.date && (
              <div className="grid grid-cols-7 gap-1">
                {DAY_NAMES.map((name, i) => {
                  const on = draft.days.includes(i + 1);
                  return (
                    <button type="button" key={name} aria-pressed={on}
                      onClick={() => setDraft({
                        ...draft,
                        days: on ? draft.days.filter((d) => d !== i + 1) : [...draft.days, i + 1].sort(),
                      })}
                      className={`py-2 rounded-xl text-xs ${on ? 'bg-[var(--accent)] text-[var(--accent-text)]' : 'bg-[var(--bg-subtle)]'}`}>
                      {name}
                    </button>
                  );
                })}
              </div>
            )}
            <label className="block text-xs text-[var(--text-muted)]">
              Ветка обучения
              <select className={input} value={trackIdOf(draft)}
                onChange={(e) => setDraft({ ...draft, trackId: e.target.value })}>
                <option value="">Без ветки</option>
                {tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
            <label className="block text-xs text-[var(--text-muted)]">
              Заметка
              <textarea rows={3} className={input} value={draft.notes || ''}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
            </label>
            <div className="flex justify-between">
              {s.blocks.some((b) => b.id === draft.id) ? (
                <button type="button" className={pill}
                  onClick={async () => {
                    if (!(await askConfirm('Удалить это дело из графика?', 'Удалить'))) return;
                    onChange((p) => ({ ...p, blocks: p.blocks.filter((b) => b.id !== draft.id) }));
                    setDraft(null);
                  }}>
                  <Trash2 className="w-3.5 h-3.5" /> Удалить
                </button>
              ) : <span />}
              <button className="px-5 py-2 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-sm font-semibold">
                Сохранить
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
