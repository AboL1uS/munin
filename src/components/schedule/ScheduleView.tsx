import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlarmClock, Bell, BellOff, Flame, Plus } from 'lucide-react';
import { LearningTrack } from '../../types';
import { AlarmSettings, hasAlarm } from '../../utils/alarm';
import { addDays, clockOf, formatDateKey, isoDay, longDate, mondayOf, parseKey, plural, toMinutes } from '../../utils/dates';
import { newId } from '../../utils/ids';
import { isAndroidApp } from '../../utils/nativeAlarm';
import { canNotify, showNotification } from '../../utils/notify';
import {
  currentOrNext, dayResult, freeSlot, isGoal, planFor, removeBlock, ScheduleBlock, ScheduleState, scheduleStreak,
  setSkipped, skippedFor, studyWeekNumber, trackIdOf, upsertBlock,
} from '../../utils/schedule';
import { TimerState, TimerTarget } from '../../utils/timer';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/controls';
import { showMessage } from '../ui/Dialog';
import { hasOpenLayer } from '../ui/layers';
import { toast } from '../ui/Toast';
import { AlarmSettingsModal } from './AlarmSettingsModal';
import { BlockForm } from './BlockForm';
import { BlockRow } from './BlockRow';
import { slide, useSwipe } from './motion';
import { WeekStrip } from './WeekStrip';

interface Props {
  schedule: ScheduleState;
  now: Date;
  /** Выбранный день, null = сегодня */
  day: string | null;
  onPickDay: (key: string | null) => void;
  onChange: (updater: (s: ScheduleState) => ScheduleState) => void;
  onToggle: (dateKey: string, blockId: string) => void;
  timer: TimerState;
  onStartTimer: (target: TimerTarget) => void;
  alarm: AlarmSettings;
  onAlarmChange: (next: AlarmSettings) => void;
  nextAlarmAt: Date | null;
  tracks: LearningTrack[];
  onStepDone: (trackId: string, taskId: string) => void;
  onOpenTrack: (trackId: string) => void;
}

/** Номер учебной недели: нажать, чтобы задать. 0 убирает номер. */
const WeekNumber: React.FC<{ schedule: ScheduleState; selected: Date; onChange: Props['onChange'] }> = ({ schedule, selected, onChange }) => {
  const [edit, setEdit] = useState<string | null>(null);
  const number = studyWeekNumber(schedule, selected);
  if (edit === null) {
    return (
      <button type="button" className="min-h-8 underline decoration-dotted underline-offset-4 hover:text-fg"
        title="Номер учебной недели. 0 убирает номер." onClick={() => setEdit(String(number ?? ''))}>
        {number ? `${number}-я неделя` : 'номер недели'}
      </button>
    );
  }
  const save = () => {
    const n = Math.round(Number(edit));
    onChange((p) => ({ ...p, studyWeek: n > 0 ? { monday: formatDateKey(mondayOf(selected)), number: n } : undefined }));
    setEdit(null);
  };
  return (
    <form className="inline-flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <input autoFocus type="number" inputMode="numeric" min={0} max={60} value={edit} aria-label="Номер учебной недели"
        onChange={(e) => setEdit(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEdit(null); } }}
        className="w-16 h-8 px-2 rounded-lg bg-subtle border border-line text-fg" />
      <span>-я неделя</span>
    </form>
  );
};

const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && Boolean(e.target.closest('input, textarea, select, [contenteditable]'));

export const ScheduleView: React.FC<Props> = ({
  schedule: s, now, day, onPickDay, onChange, onToggle, timer, onStartTimer, tracks, onStepDone, onOpenTrack,
  alarm, onAlarmChange, nextAlarmAt,
}) => {
  const today = formatDateKey(now);
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [draft, setDraft] = useState<ScheduleBlock | null>(null);
  /** Куда листаем: 1 — вперёд, -1 — назад (для анимации) */
  const [dir, setDir] = useState(1);
  /** Разрешение на уведомления браузер хранит сам, поэтому перечитываем после ответа */
  const [allowed, setAllowed] = useState(canNotify);

  const key = day ?? today;
  const selected = parseKey(key);
  const isToday = key === today;
  const plan = planFor(s, selected, now);
  const skipped = key >= today ? skippedFor(s, selected) : [];
  const result = dayResult(s, selected, now);
  const doneIds = s.done[key] ?? [];
  const focus = isToday ? currentOrNext(s, now) : null;
  const streak = scheduleStreak(s, now);

  const go = (d: Date) => {
    const k = formatDateKey(d);
    setDir(k >= key ? 1 : -1);
    onPickDay(k === today ? null : k);
  };
  const swipe = useSwipe((step) => go(addDays(selected, step)));

  const addNew = () => setDraft({
    id: newId('b'), title: '', category: 'review', days: [isoDay(selected)], date: key,
    start: freeSlot(s, selected, now, 25), duration: 25,
  });

  // Стрелки листают дни, N — новое дело, T — сегодня (и в русской раскладке)
  const shortcuts = { go, addNew, selected };
  const live = useRef(shortcuts);
  live.current = shortcuts;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typing(e) || hasOpenLayer()) return;
      const { selected: d } = live.current;
      if (e.code === 'ArrowLeft') live.current.go(addDays(d, -1));
      else if (e.code === 'ArrowRight') live.current.go(addDays(d, 1));
      else if (e.code === 'KeyT') live.current.go(new Date());
      else if (e.code === 'KeyN') {
        e.preventDefault();
        live.current.addNew();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleNotify = async () => {
    if (s.notify && allowed) {
      onChange((p) => ({ ...p, notify: false }));
      return;
    }
    if (!('Notification' in window)) {
      void showMessage('Здесь уведомления не поддерживаются.');
      return;
    }
    const granted = (await Notification.requestPermission()) === 'granted';
    setAllowed(granted);
    if (granted) {
      onChange((p) => ({ ...p, notify: true }));
      showNotification('Munin', 'Уведомления включены');
    } else {
      void showMessage('Уведомления запрещены в настройках системы или браузера. Разреши их там и нажми ещё раз.');
    }
  };

  const deleteBlock = (block: ScheduleBlock) => {
    onChange((p) => removeBlock(p, block.id));
    setDraft(null);
    toast(`«${block.title}» удалено из графика`, { label: 'Вернуть', run: () => onChange((p) => upsertBlock(p, block)) });
  };
  const skipBlock = (block: ScheduleBlock) => {
    onChange((p) => setSkipped(p, key, block.id, true));
    setDraft(null);
    toast(`«${block.title}» отменено на этот день`, {
      label: 'Вернуть', run: () => onChange((p) => setSkipped(p, key, block.id, false)),
    });
  };

  const notifyOn = s.notify && allowed;

  return (
    <div className="max-w-3xl w-full mx-auto space-y-5">
      <div className="flex items-start justify-between gap-4 on-wallpaper">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight first-letter:uppercase">
            {isToday ? 'Сегодня' : longDate(selected)}
          </h1>
          <div className="text-sm text-muted mt-1.5 flex items-center gap-x-4 flex-wrap">
            {isToday && <span className="first-letter:uppercase">{longDate(selected)}</span>}
            <span>{result.total ? (key > today ? `В плане: ${result.total}` : `Сделано ${result.done} из ${result.total}`) : 'Дел нет'}</span>
            <WeekNumber key={key} schedule={s} selected={selected} onChange={onChange} />
          </div>
        </div>
        {isToday ? (
          <div className="card rounded-2xl px-4 h-11 shrink-0 flex items-center gap-2"
            title="Дни, где сделано хотя бы одно дело. Один пропуск серию не рвёт, два подряд рвут.">
            <Flame className={`w-4.5 h-4.5 ${streak ? 'text-amber-500 fill-amber-500/30' : 'text-faint'}`} aria-hidden />
            <span className="text-base font-semibold tabular-nums">{streak}</span>
            <span className="text-sm text-muted">{plural(streak, 'день', 'дня', 'дней')}</span>
          </div>
        ) : (
          <Button onClick={() => go(now)}>Сегодня</Button>
        )}
      </div>

      <WeekStrip schedule={s} selected={selected} now={now} dir={dir} onGo={go} />

      <div className="overflow-x-hidden -mx-2 px-2 min-h-32" {...swipe}>
        <AnimatePresence mode="wait" initial={false} custom={dir}>
          <motion.div key={key} {...slide(dir)} className="space-y-2">
            {plan.length === 0 && (
              s.blocks.length === 0 ? (
                <EmptyState title="График пока пустой" text="Добавь первое дело: разовое или на каждую неделю.">
                  <Button variant="primary" onClick={addNew}><Plus className="w-4 h-4" /> Добавить дело</Button>
                </EmptyState>
              ) : (
                <EmptyState title="На этот день ничего нет" text={key >= today ? 'Можно отдохнуть или добавить дело.' : undefined} />
              )
            )}
            <ul className="space-y-2">
              {plan.map((b) => {
                const track = tracks.find((t) => t.id === trackIdOf(b));
                const original = s.blocks.find((x) => x.id === b.id);
                const timerRunning = timer.endsAt !== null && timer.target?.id === b.id && timer.target.dateKey === key;
                return (
                  <BlockRow
                    key={b.id}
                    schedule={s}
                    block={b}
                    done={doneIds.includes(b.id)}
                    state={focus?.block.id === b.id ? (focus.active ? 'active' : 'next') : null}
                    minute={toMinutes(clockOf(now))}
                    rings={alarm.enabled && hasAlarm(b) && key >= today}
                    isFuture={key > today}
                    timerRunning={timerRunning}
                    track={key >= today ? track : undefined}
                    onToggle={() => onToggle(key, b.id)}
                    onEdit={original && (() => setDraft(original))}
                    onStartTimer={isToday && isGoal(b) && b.category !== 'gym'
                      ? () => onStartTimer({ dateKey: key, id: b.id, title: b.title })
                      : undefined}
                    onStepDone={(stepId) => track && onStepDone(track.id, stepId)}
                    onOpenTrack={() => track && onOpenTrack(track.id)}
                  />
                );
              })}
            </ul>
            {skipped.length > 0 && (
              <ul className="px-3 text-sm text-muted on-wallpaper">
                {skipped.map((b) => (
                  <li key={b.id} className="flex items-center gap-2">
                    <span className="truncate">Отменено: {b.title}, {b.start}</span>
                    <button type="button" className="min-h-10 px-2 font-medium text-fg underline underline-offset-4"
                      onClick={() => onChange((p) => setSkipped(p, key, b.id, false))}>
                      Вернуть
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className="flex flex-wrap gap-2">
        {s.blocks.length > 0 && (
          <Button onClick={addNew} title="Клавиша N"><Plus className="w-4 h-4" /> Добавить дело</Button>
        )}
        <Button onClick={() => setAlarmOpen(true)}>
          <AlarmClock className="w-4 h-4" />
          {!alarm.enabled ? 'Будильник выключен'
            : nextAlarmAt ? `Будильник: ${nextAlarmAt.toLocaleString('ru-RU', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`
              : 'Будильник не заведён'}
        </Button>
        {/* На телефоне веб-уведомления не работают, там звонит нативный будильник */}
        {!isAndroidApp && (
          <Button onClick={() => void toggleNotify()} aria-pressed={notifyOn}>
            {notifyOn ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
            {notifyOn ? 'Уведомления включены' : 'Включить уведомления'}
          </Button>
        )}
      </div>

      {alarmOpen && (
        <AlarmSettingsModal settings={alarm} nextAt={nextAlarmAt} onChange={onAlarmChange} onClose={() => setAlarmOpen(false)} />
      )}
      {draft && (
        <BlockForm
          key={draft.id}
          schedule={s}
          tracks={tracks}
          initial={draft}
          dateKey={key}
          onClose={() => setDraft(null)}
          onSave={(block) => {
            onChange((p) => upsertBlock(p, block));
            setDraft(null);
          }}
          onDelete={() => deleteBlock(draft)}
          onSkip={key >= today ? () => skipBlock(draft) : undefined}
          onAddCategory={(c) => onChange((p) => ({ ...p, categories: [...(p.categories ?? []), c] }))}
          onRemoveCategory={(id) => onChange((p) => ({ ...p, categories: p.categories?.filter((c) => c.id !== id) }))}
        />
      )}
    </div>
  );
};
