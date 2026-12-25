import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronsDownUp, ChevronsUpDown, Pencil, Plus, Search, Trash2, Undo2, X } from 'lucide-react';
import { FilterType, LearningTrack } from '../../types';
import { filterTopics, isComplete, topicProgress, trackProgress } from '../../utils/tracks';
import { Button, IconButton } from '../ui/Button';
import { EmptyState, inputClass, ProgressBar } from '../ui/controls';
import { MenuButton } from '../ui/Menu';
import { TopicActions, TopicCard } from './TopicCard';
import { TopicForm } from './TopicForm';

interface Props extends TopicActions {
  track: LearningTrack;
  flash: { taskId: string; at: number } | null;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddTopic: (title: string, steps: string[]) => void;
  onCollapseAll: (collapsed: boolean) => void;
  onClearMarks: () => void;
}

const FILTERS: { id: FilterType; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'in_progress', label: 'В процессе' },
  { id: 'completed', label: 'Готово' },
];

/** Поиск и фильтр живут здесь, а не в App: у каждой ветки они свои (key={track.id}) */
export const TrackDetail: React.FC<Props> = ({
  track, flash, onBack, onEdit, onDelete, onAddTopic, onCollapseAll, onClearMarks, ...topicActions
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [addingTopic, setAddingTopic] = useState(false);

  // Пришли из общего поиска на конкретный шаг: фильтр не должен его спрятать
  useEffect(() => {
    if (!flash) return;
    setSearch('');
    setFilter('all');
  }, [flash]);

  const progress = trackProgress(track);
  const { topics } = track;
  const shown = filterTopics(topics, filter, search);
  const counts: Record<FilterType, number> = {
    all: topics.length,
    completed: topics.filter((t) => isComplete(topicProgress(t))).length,
    in_progress: topics.filter((t) => !isComplete(topicProgress(t))).length,
  };
  const allCollapsed = topics.length > 0 && topics.every((t) => t.isCollapsed);

  return (
    <div className="space-y-6">
      <div className="on-wallpaper">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 min-h-10 text-sm text-muted hover:text-fg transition-colors">
          <ArrowLeft className="w-4 h-4" /> Все ветки
        </button>
        <div className="flex items-start gap-3 mt-1">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{track.title}</h1>
            {track.description && <p className="text-[15px] text-muted mt-1.5 max-w-2xl">{track.description}</p>}
          </div>
          <Button variant="primary" onClick={() => setAddingTopic(true)} aria-label="Новая тема">
            <Plus className="w-4 h-4" /> <span className="hidden sm:inline">Новая тема</span><span className="sm:hidden">Тема</span>
          </Button>
          <MenuButton
            label="Действия с веткой"
            items={[
              { label: 'Изменить ветку', icon: <Pencil className="w-4 h-4" />, onSelect: onEdit },
              allCollapsed
                ? { label: 'Развернуть все темы', icon: <ChevronsUpDown className="w-4 h-4" />, onSelect: () => onCollapseAll(false) }
                : { label: 'Свернуть все темы', icon: <ChevronsDownUp className="w-4 h-4" />, onSelect: () => onCollapseAll(true), disabled: !topics.length },
              { label: 'Снять все отметки', icon: <Undo2 className="w-4 h-4" />, onSelect: onClearMarks, disabled: !progress.done },
              { label: 'Удалить ветку', icon: <Trash2 className="w-4 h-4" />, onSelect: onDelete, danger: true },
            ]}
          />
        </div>
      </div>

      {progress.total > 0 && (
        <div className="card rounded-3xl px-6 py-5">
          <div className="flex items-end justify-between gap-4 mb-3">
            <p className="text-[15px]">
              {isComplete(progress) ? 'Ветка пройдена целиком, поздравляю!' : <>Пройдено {progress.done} из {progress.total}, <span className="text-muted">осталось {progress.total - progress.done}</span></>}
            </p>
            <p className="text-3xl font-semibold tracking-tight tabular-nums leading-none">{progress.percent}%</p>
          </div>
          <ProgressBar percent={progress.percent} label="Пройдено в ветке" className="h-2" />
        </div>
      )}

      {topics.length === 0 ? (
        <EmptyState title="В ветке пока нет тем" text="Добавь первую тему. Шаги можно вставить сразу списком, каждый с новой строки.">
          <Button variant="primary" onClick={() => setAddingTopic(true)}><Plus className="w-4 h-4" /> Добавить тему</Button>
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-faint absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Найти тему или шаг" aria-label="Поиск по ветке"
                className={`${inputClass} card !rounded-full !pl-11 !pr-12`} />
              {search && (
                <IconButton label="Очистить поиск" onClick={() => setSearch('')} className="absolute right-0.5 top-0.5"><X className="w-4 h-4" /></IconButton>
              )}
            </div>
            <div className="card flex p-0.5 rounded-full self-start" role="group" aria-label="Какие темы показать">
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
                  className={`min-h-10 px-3.5 sm:px-4 rounded-full text-sm transition-colors ${filter === f.id ? 'bg-accent text-on-accent font-semibold' : 'text-muted hover:text-fg'}`}>
                  {f.label} <span className="tabular-nums opacity-75">{counts[f.id]}</span>
                </button>
              ))}
            </div>
          </div>

          {shown.length === 0 ? (
            <EmptyState title="Ничего не нашлось" text={search ? `По запросу «${search}» тем и шагов нет.` : filter === 'completed' ? 'Пройденных тем пока нет.' : 'Все темы уже пройдены.'}>
              <Button onClick={() => { setSearch(''); setFilter('all'); }}>Показать все темы</Button>
            </EmptyState>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
              {shown.map((topic) => (
                <TopicCard
                  key={topic.id}
                  topic={topic}
                  isFirst={topic.id === topics[0].id}
                  isLast={topic.id === topics[topics.length - 1].id}
                  flash={flash}
                  {...topicActions}
                />
              ))}
            </div>
          )}
        </>
      )}

      {addingTopic && (
        <TopicForm
          onClose={() => setAddingTopic(false)}
          onSave={(title, steps) => {
            onAddTopic(title, steps);
            setAddingTopic(false);
            setSearch('');
            setFilter('all');
          }}
        />
      )}
    </div>
  );
};
