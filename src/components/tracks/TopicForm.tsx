import React, { useState } from 'react';
import { count } from '../../utils/dates';
import { parseLines } from '../../utils/tracks';
import { Button } from '../ui/Button';
import { Field, inputClass } from '../ui/controls';
import { Modal } from '../ui/Modal';

export const TopicForm: React.FC<{ onSave: (title: string, steps: string[]) => void; onClose: () => void }> = ({ onSave, onClose }) => {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const steps = parseLines(text);
  return (
    <Modal
      title="Новая тема"
      size="lg"
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant="primary" type="submit" form="topic-form" disabled={!title.trim()}>Добавить тему</Button>
        </div>
      }
    >
      <form
        id="topic-form"
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) onSave(title.trim(), steps);
        }}
      >
        <Field label="Название">
          <input autoFocus className={inputClass} value={title} maxLength={120} placeholder="Например, Коллекции" onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Шаги, каждый с новой строки" hint={steps.length ? `Добавится ${count(steps.length, 'шаг', 'шага', 'шагов')}` : 'Можно вставить готовый список или добавить шаги потом'}>
          <textarea rows={6} className={`${inputClass} resize-y`} value={text} placeholder={'List и ArrayList\nSet и HashSet\nMap и HashMap'} onChange={(e) => setText(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
};
