import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react';
import { TaskItem } from '../../types';
import { CheckButton } from '../ui/controls';
import { FormattedText } from '../ui/FormattedText';
import { MenuButton } from '../ui/Menu';

interface Props {
  task: TaskItem;
  isFirst: boolean;
  isLast: boolean;
  /** Меняется, когда на шаг пришли из поиска */
  flash: number | null;
  onToggle: () => void;
  onRename: (title: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}

export const TaskRow: React.FC<Props> = ({ task, isFirst, isLast, flash, onToggle, onRename, onMove, onDelete }) => {
  const [editing, setEditing] = useState<string | null>(null);
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (flash) row.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [flash]);

  const save = () => {
    const title = editing?.trim();
    if (title && title !== task.title) onRename(title);
    setEditing(null);
  };

  return (
    <li ref={row} key={flash} className={`flex items-start -mx-2 rounded-xl hover:bg-subtle transition-colors ${flash ? 'flash' : ''}`}>
      <CheckButton checked={task.completed} label={task.title} onClick={onToggle} />
      {editing !== null ? (
        <textarea
          autoFocus
          rows={Math.max(1, Math.ceil(editing.length / 34))}
          value={editing}
          aria-label="Текст шага"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setEditing(e.target.value.replace(/\n/g, ' '))}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            } else if (e.key === 'Escape') {
              e.stopPropagation();
              setEditing(null);
            }
          }}
          className="flex-1 min-w-0 my-1 px-2 py-1 rounded-lg bg-subtle border border-accent text-[15px] leading-6 outline-none resize-none"
        />
      ) : (
        <button type="button" tabIndex={-1} aria-hidden onClick={onToggle}
          className={`flex-1 min-w-0 min-h-10 py-2 text-left text-[15px] leading-6 [overflow-wrap:anywhere] ${task.completed ? 'line-through text-faint' : ''}`}>
          <FormattedText text={task.title} />
        </button>
      )}
      <MenuButton
        label={`Действия: ${task.title}`}
        items={[
          { label: 'Изменить', icon: <Pencil className="w-4 h-4" />, onSelect: () => setEditing(task.title) },
          { label: 'Выше', icon: <ArrowUp className="w-4 h-4" />, onSelect: () => onMove(-1), disabled: isFirst },
          { label: 'Ниже', icon: <ArrowDown className="w-4 h-4" />, onSelect: () => onMove(1), disabled: isLast },
          { label: 'Удалить', icon: <Trash2 className="w-4 h-4" />, onSelect: onDelete, danger: true },
        ]}
      />
    </li>
  );
};
