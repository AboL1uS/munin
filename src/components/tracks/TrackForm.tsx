import React, { useState } from 'react';
import { LearningTrack } from '../../types';
import { Button } from '../ui/Button';
import { Field, inputClass } from '../ui/controls';
import { Modal } from '../ui/Modal';

export interface TrackDraft {
  title: string;
  category: string;
  description: string;
}

interface Props {
  /** Есть, если меняем готовую ветку */
  track?: LearningTrack;
  /** Категории, которые уже есть у других веток */
  categories: string[];
  onSave: (draft: TrackDraft) => void;
  onClose: () => void;
}

const SUGGESTED = ['Frontend', 'Backend', 'Java', 'Языки', 'Другое'];

export const TrackForm: React.FC<Props> = ({ track, categories, onSave, onClose }) => {
  const [draft, setDraft] = useState<TrackDraft>({
    title: track?.title ?? '', category: track?.category ?? '', description: track?.description ?? '',
  });
  const options = [...new Set([...categories, ...SUGGESTED])].slice(0, 8);
  const patch = (p: Partial<TrackDraft>) => setDraft((d) => ({ ...d, ...p }));
  return (
    <Modal
      title={track ? 'Изменить ветку' : 'Новая ветка'}
      subtitle={track ? undefined : 'Ветка состоит из тем, а темы из шагов'}
      size="lg"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant="primary" type="submit" form="track-form" disabled={!draft.title.trim()}>{track ? 'Сохранить' : 'Создать'}</Button>
        </div>
      }
    >
      <form
        id="track-form"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.title.trim()) return;
          onSave({ title: draft.title.trim(), category: draft.category.trim() || 'Другое', description: draft.description.trim() });
        }}
      >
        <Field label="Название">
          <input autoFocus className={inputClass} value={draft.title} maxLength={80} placeholder="Например, SQL" onChange={(e) => patch({ title: e.target.value })} />
        </Field>
        <div>
          <Field label="Категория">
            <input className={inputClass} value={draft.category} maxLength={40} placeholder="Своя или из списка ниже" onChange={(e) => patch({ category: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Готовые категории">
            {options.map((c) => (
              <button key={c} type="button" aria-pressed={draft.category === c} onClick={() => patch({ category: c })}
                className={`min-h-9 px-3.5 rounded-full text-sm transition-colors ${draft.category === c ? 'bg-accent text-on-accent font-semibold' : 'bg-subtle text-muted hover:bg-hover'}`}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <Field label="Зачем эта ветка" hint="Необязательно">
          <input className={inputClass} value={draft.description} maxLength={200} placeholder="Например, писать запросы к базе Munin" onChange={(e) => patch({ description: e.target.value })} />
        </Field>
      </form>
    </Modal>
  );
};
