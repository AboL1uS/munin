import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CalendarCheck, CheckCircle2, Circle, CornerDownLeft, Download, FolderOpen, Layers, Palette, Plus, Search, Timer, User, X,
} from 'lucide-react';
import { AppView, LearningTrack, ThemeId } from '../types';
import { addDays, formatDateKey } from '../utils/dates';
import { blocksFor, DAY_NAMES, ScheduleBlock, ScheduleState } from '../utils/schedule';
import { THEME_OPTIONS } from '../utils/theme';
import { topicProgress } from '../utils/tracks';
import { IconButton } from './ui/Button';
import { FormattedText } from './ui/FormattedText';
import { useLayer } from './ui/layers';
import { useFocusTrap } from './ui/Modal';

interface Props {
  tracks: LearningTrack[];
  schedule: ScheduleState;
  now: Date;
  onClose: () => void;
  onOpenTrack: (trackId: string, taskId?: string) => void;
  onOpenDay: (dateKey: string) => void;
  onSelectView: (view: AppView) => void;
  onOpenTimer: () => void;
  onCreateTrack: () => void;
  onSetTheme: (themeId: ThemeId) => void;
  onExport: () => void;
}

interface Item {
  id: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  run: () => void;
}

const MAX = 40;
const size = 'w-4.5 h-4.5';

/** Когда повторяется дело: «Пн, Ср, 16:00» */
const describe = (b: ScheduleBlock) =>
  `${b.date ? b.date.split('-').reverse().join('.') : b.days.map((d) => DAY_NAMES[d - 1]).join(', ')}, ${b.start}`;

/** Ближайший день, где это дело есть в плане */
function nextDayOf(s: ScheduleState, b: ScheduleBlock, now: Date): string {
  if (b.date) return b.date;
  for (let i = 0; i < 21; i++) {
    const d = addDays(now, i);
    if (blocksFor(s, d).some((x) => x.id === b.id)) return formatDateKey(d);
  }
  return formatDateKey(now);
}

export const CommandPalette: React.FC<Props> = ({
  tracks, schedule, now, onClose, onOpenTrack, onOpenDay, onSelectView, onOpenTimer, onCreateTrack, onSetTheme, onExport,
}) => {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useLayer(true, onClose);
  useFocusTrap(panel);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const has = (...parts: (string | undefined)[]) => parts.some((p) => p?.toLowerCase().includes(q));

    const pages: Item[] = [
      { id: 'schedule', icon: <CalendarCheck className={size} />, title: 'График', run: () => onSelectView('schedule') },
      { id: 'tracks', icon: <Layers className={size} />, title: 'Ветки обучения', run: () => onSelectView('tracks') },
      { id: 'timer', icon: <Timer className={size} />, title: 'Таймер', subtitle: 'Фокус 25 минут, помидоро', run: onOpenTimer },
      { id: 'profile', icon: <User className={size} />, title: 'Профиль и итоги', subtitle: 'Результаты, календарь, копии', run: () => onSelectView('profile') },
      { id: 'theme', icon: <Palette className={size} />, title: 'Тема и обои', subtitle: 'Обои, акцентный цвет, цветовая схема', run: () => onSelectView('theme') },
      { id: 'new-track', icon: <Plus className={size} />, title: 'Новая ветка обучения', run: onCreateTrack },
      { id: 'export', icon: <Download className={size} />, title: 'Сохранить копию', subtitle: 'Экспорт всех данных в файл', run: onExport },
    ];
    if (!q) return pages;

    const found = pages.filter((p) => has(p.title, p.subtitle));
    THEME_OPTIONS.forEach((t) => {
      if (has(`Схема: ${t.name}`, 'тема')) {
        found.push({ id: `theme-${t.id}`, icon: <Palette className={size} />, title: `Схема: ${t.name}`, subtitle: t.subtitle, run: () => onSetTheme(t.id) });
      }
    });
    schedule.blocks.forEach((b) => {
      if (has(b.title, b.notes)) {
        found.push({
          id: `block-${b.id}`, icon: <CalendarCheck className={size} />, title: b.title, subtitle: `В графике: ${describe(b)}`,
          run: () => onOpenDay(nextDayOf(schedule, b, now)),
        });
      }
    });
    tracks.forEach((track) => {
      if (has(track.title, track.description, track.category)) {
        found.push({ id: track.id, icon: <Layers className={size} />, title: track.title, subtitle: `Ветка, ${track.category}`, run: () => onOpenTrack(track.id) });
      }
      track.topics.forEach((topic) => {
        const { done, total } = topicProgress(topic);
        if (has(topic.title)) {
          found.push({
            id: topic.id, icon: <FolderOpen className={size} />, title: topic.title, subtitle: `Тема в «${track.title}», ${done}/${total}`,
            run: () => onOpenTrack(track.id, topic.tasks[0]?.id),
          });
        }
        topic.tasks.forEach((task) => {
          if (!has(task.title)) return;
          found.push({
            id: task.id,
            icon: task.completed ? <CheckCircle2 className={`${size} text-done`} aria-label="Пройдено" /> : <Circle className={size} />,
            title: task.title, subtitle: `${track.title}, ${topic.title}`, run: () => onOpenTrack(track.id, task.id),
          });
        });
      });
    });
    return found.slice(0, MAX);
  }, [query, tracks, schedule, now, onOpenTrack, onOpenDay, onSelectView, onOpenTimer, onCreateTrack, onSetTheme, onExport]);

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  const pick = (item?: Item) => {
    if (!item) return;
    onClose();
    item.run();
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setIndex((i) => (items.length ? (i + step + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      pick(items[index]);
    }
  };

  return createPortal(
    <div className="overlay fixed inset-0 z-50 flex items-start justify-center p-3 pt-[max(0.75rem,var(--safe-area-inset-top,0px))] sm:pt-24"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label="Поиск" className="panel pop w-full max-w-xl rounded-3xl overflow-hidden flex flex-col max-h-[70dvh]">
        <div className="flex items-center gap-3 pl-5 pr-2 h-14 border-b border-line">
          <Search className="w-5 h-5 text-faint shrink-0" aria-hidden />
          <input
            data-autofocus
            type="text"
            value={query}
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={items[index] ? `palette-${index}` : undefined}
            aria-label="Поиск"
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="Дело, ветка, шаг или раздел"
            className="flex-1 min-w-0 h-full bg-transparent text-base outline-none placeholder:text-faint"
          />
          <IconButton label="Закрыть" onClick={onClose}><X className="w-5 h-5" /></IconButton>
        </div>
        {items.length === 0 ? (
          <p className="py-12 px-6 text-center text-[15px] text-muted">По запросу «{query}» ничего нет</p>
        ) : (
          <ul ref={list} id="palette-list" role="listbox" aria-label="Результаты" className="flex-1 overflow-y-auto p-2">
            {items.map((item, i) => (
              <li
                key={`${item.id}-${i}`}
                id={`palette-${i}`}
                role="option"
                aria-selected={i === index}
                onClick={() => pick(item)}
                onMouseMove={() => setIndex(i)}
                className={`flex items-center gap-3 min-h-12 px-3 py-1.5 rounded-2xl cursor-pointer ${i === index ? 'bg-hover' : ''}`}
              >
                <span className="text-muted shrink-0">{item.icon}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[15px] truncate"><FormattedText text={item.title} /></span>
                  {item.subtitle && <span className="block text-[13px] text-muted truncate">{item.subtitle}</span>}
                </span>
                {i === index && <CornerDownLeft className="hidden sm:block w-4 h-4 text-faint shrink-0" aria-hidden />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    document.body
  );
};
