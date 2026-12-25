import React from 'react';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { LearningTrack } from '../../types';
import { count } from '../../utils/dates';
import { isComplete, nextStep, totalProgress, trackProgress } from '../../utils/tracks';
import { Button } from '../ui/Button';
import { EmptyState, ProgressBar } from '../ui/controls';
import { FormattedText } from '../ui/FormattedText';
import { MenuButton } from '../ui/Menu';

interface Props {
  tracks: LearningTrack[];
  onOpen: (trackId: string) => void;
  onCreate: () => void;
  onAddStarter: () => void;
  onEdit: (track: LearningTrack) => void;
  onMove: (trackId: string, dir: -1 | 1) => void;
  onDelete: (trackId: string) => void;
}

export const TracksView: React.FC<Props> = ({ tracks, onOpen, onCreate, onAddStarter, onEdit, onMove, onDelete }) => {
  const total = totalProgress(tracks);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 on-wallpaper">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Ветки обучения</h1>
          {total.total > 0 && (
            <p className="text-sm text-muted mt-1.5">Пройдено {total.done} из {count(total.total, 'шага', 'шагов', 'шагов')}, это {total.percent}%</p>
          )}
        </div>
        {tracks.length > 0 && <Button variant="primary" onClick={onCreate}><Plus className="w-4 h-4" /> Новая ветка</Button>}
      </div>

      {tracks.length === 0 ? (
        <EmptyState title="Веток пока нет" text="Ветка — это план по одному предмету: темы, а внутри них маленькие шаги. Следующий шаг будет виден прямо в графике.">
          <Button variant="primary" onClick={onCreate}><Plus className="w-4 h-4" /> Создать ветку</Button>
          <Button onClick={onAddStarter}>Взять готовые: Java и frontend</Button>
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {tracks.map((track, i) => {
            const progress = trackProgress(track);
            const step = nextStep(track);
            return (
              <li key={track.id} className="card relative flex flex-col rounded-3xl p-5 transition-colors hover:border-line-strong focus-within:border-line-strong">
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-muted truncate">{track.category}</p>
                    <h2 className="text-lg font-semibold leading-snug mt-0.5 [overflow-wrap:anywhere]">
                      {/* Ссылка растянута на всю карточку: нажать можно в любом месте */}
                      <button type="button" className="text-left after:absolute after:inset-0 after:rounded-3xl" onClick={() => onOpen(track.id)}>{track.title}</button>
                    </h2>
                  </div>
                  <MenuButton
                    label={`Действия с веткой «${track.title}»`}
                    className="relative z-10 -mr-2 -mt-1"
                    items={[
                      { label: 'Изменить', icon: <Pencil className="w-4 h-4" />, onSelect: () => onEdit(track) },
                      { label: 'Раньше', icon: <ArrowUp className="w-4 h-4" />, onSelect: () => onMove(track.id, -1), disabled: i === 0 },
                      { label: 'Позже', icon: <ArrowDown className="w-4 h-4" />, onSelect: () => onMove(track.id, 1), disabled: i === tracks.length - 1 },
                      { label: 'Удалить', icon: <Trash2 className="w-4 h-4" />, onSelect: () => onDelete(track.id), danger: true },
                    ]}
                  />
                </div>
                {track.description && <p className="text-sm text-muted mt-1.5 line-clamp-2">{track.description}</p>}
                <p className="text-[15px] mt-4 mb-5 line-clamp-2">
                  {step ? <><span className="text-muted">Дальше: </span><FormattedText text={step.title} /></>
                    : isComplete(progress) ? <span className="inline-flex items-center gap-1.5"><Check className="w-4 h-4 text-done" strokeWidth={3} aria-hidden /> Ветка пройдена</span>
                      : <span className="text-muted">Пока нет шагов</span>}
                </p>
                <div className="mt-auto">
                  <div className="flex justify-between text-sm text-muted tabular-nums mb-2">
                    <span>{progress.done} из {progress.total}</span>
                    <span>{progress.percent}%</span>
                  </div>
                  <ProgressBar percent={progress.percent} label={`Пройдено в ветке «${track.title}»`} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
