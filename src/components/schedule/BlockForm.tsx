import React, { useMemo, useState } from 'react';
import { CalendarOff, Trash2 } from 'lucide-react';
import { LearningTrack } from '../../types';
import { hasAlarm } from '../../utils/alarm';
import { isoDay, isTime, longDate, parseKey } from '../../utils/dates';
import {
  allCategories, CATEGORY_COLORS, categoryMeta, CustomCategory, DAY_NAMES, ScheduleBlock, ScheduleState, trackIdOf, weekType,
} from '../../utils/schedule';
import { Button } from '../ui/Button';
import { Field, inputClass, Switch } from '../ui/controls';
import { askConfirm } from '../ui/Dialog';
import { Modal } from '../ui/Modal';

interface Props {
  schedule: ScheduleState;
  tracks: LearningTrack[];
  initial: ScheduleBlock;
  /** День, на котором открыли форму */
  dateKey: string;
  onSave: (block: ScheduleBlock) => void;
  onDelete: () => void;
  /** Отменить повторяющееся дело только на этот день. Для прошедших дней нет. */
  onSkip?: () => void;
  onAddCategory: (c: CustomCategory) => void;
  onRemoveCategory: (id: string) => void;
  onClose: () => void;
}

const DURATIONS = [15, 25, 45, 60, 90];

const NewCategory: React.FC<{ used: string[]; onAdd: (c: CustomCategory) => void; onCancel: () => void }> = ({ used, onAdd, onCancel }) => {
  const [label, setLabel] = useState('');
  const [color, setColor] = useState(CATEGORY_COLORS.find((c) => !used.includes(c)) ?? CATEGORY_COLORS[0]);
  const add = () => label.trim() && onAdd({ id: `c-${Date.now()}`, label: label.trim(), color });
  return (
    <div className="rounded-2xl p-4 space-y-3 bg-subtle border border-line">
      <Field label="Новый тип">
        <input autoFocus className={inputClass} placeholder="Например, Чтение" value={label} maxLength={24}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            add();
          }} />
      </Field>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Цвет">
        {CATEGORY_COLORS.map((c, i) => (
          <button type="button" key={c} role="radio" aria-checked={color === c} aria-label={`Цвет ${i + 1}`} onClick={() => setColor(c)}
            className="w-9 h-9 rounded-full flex items-center justify-center">
            <span className={`w-7 h-7 rounded-full transition-shadow ${color === c ? 'ring-2 ring-offset-2 ring-fg ring-offset-(--bg-panel)' : ''}`} style={{ background: c }} />
          </button>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Отмена</Button>
        <Button variant="primary" disabled={!label.trim()} onClick={add}>Добавить тип</Button>
      </div>
    </div>
  );
};

export const BlockForm: React.FC<Props> = ({
  schedule: s, tracks, initial, dateKey, onSave, onDelete, onSkip, onAddCategory, onRemoveCategory, onClose,
}) => {
  const [draft, setDraft] = useState(initial);
  const [duration, setDuration] = useState(String(initial.duration));
  const [addingCategory, setAddingCategory] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const selected = parseKey(dateKey);
  const exists = s.blocks.some((b) => b.id === initial.id);
  const patch = (p: Partial<ScheduleBlock>) => setDraft((d) => ({ ...d, ...p }));

  const minutes = Math.round(Number(duration));
  const errors = {
    title: draft.title.trim() ? undefined : 'Напиши название',
    start: isTime(draft.start) ? undefined : 'Укажи время',
    duration: minutes >= 5 && minutes <= 720 ? undefined : 'От 5 до 720 минут',
    days: draft.date || draft.days.length ? undefined : 'Выбери хотя бы один день',
  };
  const valid = !Object.values(errors).some(Boolean);
  const error = (key: keyof typeof errors) => (showErrors ? errors[key] : undefined);

  const dirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(initial) || duration !== String(initial.duration),
    [draft, initial, duration]
  );
  const close = async () => {
    if (!dirty || (await askConfirm('Закрыть и не сохранять изменения?', 'Не сохранять'))) onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      setShowErrors(true);
      return;
    }
    onSave({ ...draft, title: draft.title.trim(), duration: minutes, notes: draft.notes?.trim() || undefined });
  };

  const isCustom = s.categories?.some((c) => c.id === draft.category);
  const usedElsewhere = s.blocks.some((b) => b.category === draft.category && b.id !== draft.id);

  return (
    <Modal
      title={exists ? 'Изменить дело' : 'Новое дело'}
      onClose={() => void close()}
      footer={
        <div className="flex items-center justify-between gap-2">
          {exists ? (
            <Button variant="ghost" onClick={onDelete} className="-ml-3 !text-danger-text"><Trash2 className="w-4 h-4" /> Удалить</Button>
          ) : (
            <Button variant="ghost" onClick={() => void close()} className="-ml-3">Отмена</Button>
          )}
          <Button variant="primary" type="submit" form="block-form" className="px-6">Сохранить</Button>
        </div>
      }
    >
      <form id="block-form" noValidate onSubmit={submit} className="space-y-5">
        <Field label="Название" error={error('title')}>
          <input data-autofocus={exists ? undefined : true} autoFocus={!exists} className={inputClass} value={draft.title} maxLength={120}
            placeholder="Например, Английский" onChange={(e) => patch({ title: e.target.value })} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Начало" error={error('start')}>
            <input type="time" className={inputClass} value={draft.start} onChange={(e) => patch({ start: e.target.value })} />
          </Field>
          <Field label="Минут" error={error('duration')}>
            <input type="number" inputMode="numeric" min={5} max={720} className={inputClass} value={duration}
              onChange={(e) => setDuration(e.target.value)} />
          </Field>
          <div className="col-span-2 -mt-1 flex gap-1.5" role="group" aria-label="Готовая длительность">
            {DURATIONS.map((d) => (
              <button type="button" key={d} aria-pressed={minutes === d} onClick={() => setDuration(String(d))}
                className={`flex-1 min-h-9 rounded-xl text-sm tabular-nums transition-colors ${
                  minutes === d ? 'bg-accent text-on-accent font-semibold' : 'bg-subtle text-muted hover:bg-hover'
                }`}>
                {d}
              </button>
            ))}
          </div>
        </div>

        <div>
          <Switch label="Повторять каждую неделю" checked={!draft.date}
            onChange={(on) => patch({ date: on ? undefined : dateKey, days: draft.days.length ? draft.days : [isoDay(selected)] })} />
          {draft.date ? (
            <p className="text-sm text-muted">Только один раз: {longDate(parseKey(draft.date))}</p>
          ) : (
            <div className="space-y-3 mt-2">
              <div className="grid grid-cols-7 gap-1" role="group" aria-label="Дни недели">
                {DAY_NAMES.map((name, i) => {
                  const on = draft.days.includes(i + 1);
                  return (
                    <button type="button" key={name} aria-pressed={on}
                      onClick={() => patch({ days: on ? draft.days.filter((d) => d !== i + 1) : [...draft.days, i + 1].sort() })}
                      className={`min-h-11 rounded-xl text-sm transition-colors ${on ? 'bg-accent text-on-accent font-semibold' : 'bg-subtle text-muted hover:bg-hover'}`}>
                      {name}
                    </button>
                  );
                })}
              </div>
              {error('days') && <p role="alert" className="text-sm text-danger-text">{error('days')}</p>}
              <select aria-label="Как часто" className={inputClass} value={draft.week || 0}
                onChange={(e) => {
                  const w = Number(e.target.value);
                  patch({ week: w === 1 || w === 2 ? w : undefined });
                }}>
                <option value={0}>Каждую неделю</option>
                <option value={1}>Через неделю: неделя 1{weekType(s, selected) === 1 ? ' (эта)' : ''}</option>
                <option value={2}>Через неделю: неделя 2{weekType(s, selected) === 2 ? ' (эта)' : ''}</option>
              </select>
            </div>
          )}
        </div>

        <Switch label="Звонить как будильник" checked={hasAlarm(draft)} onChange={(alarm) => patch({ alarm })} />

        <Field label="Тип">
          <select className={inputClass} value={addingCategory ? '__new' : draft.category}
            onChange={(e) => {
              setAddingCategory(e.target.value === '__new');
              if (e.target.value !== '__new') patch({ category: e.target.value });
            }}>
            {allCategories(s).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            <option value="__new">+ Новый тип…</option>
          </select>
        </Field>
        {addingCategory && (
          <NewCategory
            used={allCategories(s).map((c) => c.color)}
            onCancel={() => setAddingCategory(false)}
            onAdd={(c) => {
              onAddCategory(c);
              patch({ category: c.id });
              setAddingCategory(false);
            }}
          />
        )}
        {isCustom && !usedElsewhere && !addingCategory && (
          <button type="button" className="text-sm text-muted hover:text-danger-text underline underline-offset-4"
            onClick={() => {
              onRemoveCategory(draft.category);
              patch({ category: 'review' });
            }}>
            Удалить тип «{categoryMeta(s, draft.category).label}»
          </button>
        )}

        <Field label="Ветка обучения" hint="В деле будет виден следующий шаг ветки">
          <select className={inputClass} value={tracks.some((t) => t.id === trackIdOf(draft)) ? trackIdOf(draft) : ''}
            onChange={(e) => patch({ trackId: e.target.value })}>
            <option value="">Без ветки</option>
            {tracks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </Field>
        <Field label="Заметка">
          <textarea rows={3} className={`${inputClass} resize-y`} value={draft.notes || ''} onChange={(e) => patch({ notes: e.target.value })} />
        </Field>

        {exists && !initial.date && onSkip && (
          <Button onClick={onSkip} className="w-full"><CalendarOff className="w-4 h-4" /> Отменить только {selected.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</Button>
        )}
      </form>
    </Modal>
  );
};
