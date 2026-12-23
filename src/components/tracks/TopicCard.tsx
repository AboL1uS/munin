import React, { useState } from 'react';
import { ArrowDown, ArrowUp, CheckCheck, ChevronDown, Pencil, Plus, Trash2, Undo2 } from 'lucide-react';
import { TopicGroup } from '../../types';
import { isComplete, topicProgress } from '../../utils/tracks';
import { ProgressBar } from '../ui/controls';
import { MenuButton } from '../ui/Menu';
import { TaskRow } from './TaskRow';

export interface TopicActions {
  onToggleTask: (topicId: string, taskId: string) => void;
  onRenameTask: (topicId: string, taskId: string, title: string) => void;
  onMoveTask: (topicId: string, taskId: string, dir: -1 | 1) => void;
  onDeleteTask: (topicId: string, taskId: string) => void;
  onAddTask: (topicId: string, title: string) => void;
  onSetAll: (topicId: string, completed: boolean) => void;
  onRenameTopic: (topicId: string, title: string) => void;
  onMoveTopic: (topicId: string, dir: -1 | 1) => void;
  onDeleteTopic: (topicId: string) => void;
  onCollapse: (topicId: string, collapsed: boolean) => void;
}

interface Props extends TopicActions {
  topic: TopicGroup;
  isFirst: boolean;
  isLast: boolean;
  /** Шаг, на который пришли из поиска */
  flash: { taskId: string; at: number } | null;
}

export const TopicCard: React.FC<Props> = ({ topic, isFirst, isLast, flash, ...on }) => {
  const [newTitle, setNewTitle] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const progress = topicProgress(topic);
  const complete = isComplete(progress);
  const open = !topic.isCollapsed;

  const saveTitle = () => {
    const title = editing?.trim();
    if (title && title !== topic.title) on.onRenameTopic(topic.id, title);
    setEditing(null);
  };

  return (
    <section aria-label={topic.title} className="card rounded-3xl px-5 pt-4 pb-3">
      <div className="flex items-start gap-1">
        {editing !== null ? (
          <input
            autoFocus
            value={editing}
            aria-label="Название темы"
            onFocus={(e) => e.target.select()}
            onChange={(e) => setEditing(e.target.value)}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveTitle();
              if (e.key === 'Escape') {
                e.stopPropagation();
                setEditing(null);
              }
            }}
            className="flex-1 min-w-0 h-10 px-3 -ml-3 rounded-lg bg-subtle border border-accent text-base font-semibold outline-none"
          />
        ) : (
          <h2 className="flex-1 min-w-0">
            <button type="button" aria-expanded={open} onClick={() => on.onCollapse(topic.id, open)}
              className="w-full min-h-10 flex items-center gap-2 text-left">
              <span className="flex-1 min-w-0 text-base font-semibold leading-snug [overflow-wrap:anywhere]">{topic.title}</span>
              <span className="text-sm text-muted tabular-nums">{progress.done}/{progress.total}</span>
              <ChevronDown className={`w-5 h-5 text-muted transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden />
            </button>
          </h2>
        )}
        <MenuButton
          label={`Действия с темой «${topic.title}»`}
          className="-mr-2"
          items={[
            complete
              ? { label: 'Снять все отметки', icon: <Undo2 className="w-4 h-4" />, onSelect: () => on.onSetAll(topic.id, false) }
              : { label: 'Отметить всю тему', icon: <CheckCheck className="w-4 h-4" />, onSelect: () => on.onSetAll(topic.id, true), disabled: !progress.total },
            { label: 'Переименовать', icon: <Pencil className="w-4 h-4" />, onSelect: () => setEditing(topic.title) },
            { label: 'Выше', icon: <ArrowUp className="w-4 h-4" />, onSelect: () => on.onMoveTopic(topic.id, -1), disabled: isFirst },
            { label: 'Ниже', icon: <ArrowDown className="w-4 h-4" />, onSelect: () => on.onMoveTopic(topic.id, 1), disabled: isLast },
            { label: 'Удалить тему', icon: <Trash2 className="w-4 h-4" />, onSelect: () => on.onDeleteTopic(topic.id), danger: true },
          ]}
        />
      </div>
      <ProgressBar percent={progress.percent} label={`Пройдено в теме «${topic.title}»`} className="h-1 mt-1 mb-2" />

      {open && (
        <>
          <ul>
            {topic.tasks.map((task, i) => (
              <TaskRow
                key={task.id}
                task={task}
                isFirst={i === 0}
                isLast={i === topic.tasks.length - 1}
                flash={flash?.taskId === task.id ? flash.at : null}
                onToggle={() => on.onToggleTask(topic.id, task.id)}
                onRename={(title) => on.onRenameTask(topic.id, task.id, title)}
                onMove={(dir) => on.onMoveTask(topic.id, task.id, dir)}
                onDelete={() => on.onDeleteTask(topic.id, task.id)}
              />
            ))}
          </ul>
          <form
            className="flex items-center -mx-2 rounded-xl focus-within:bg-subtle"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              on.onAddTask(topic.id, newTitle.trim());
              setNewTitle('');
            }}
          >
            <span className="w-10 h-10 shrink-0 flex items-center justify-center text-faint"><Plus className="w-4.5 h-4.5" aria-hidden /></span>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Добавить шаг"
              aria-label={`Новый шаг в тему «${topic.title}»`}
              enterKeyHint="done"
              className="flex-1 min-w-0 h-10 bg-transparent text-[15px] placeholder:text-faint outline-none"
            />
            {newTitle.trim() && <button type="submit" className="min-h-10 px-3 text-sm font-semibold">Добавить</button>}
          </form>
        </>
      )}
    </section>
  );
};
