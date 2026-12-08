import React, { useState } from 'react';
import { RavenLogo } from './RavenLogo';

export interface WelcomeChoice {
  name: string;
  /** Время подъёма в будни, пусто = без будильника */
  wake: string;
  /** Начать с примера графика */
  template: boolean;
  /** Добавить готовые ветки обучения */
  starterTracks: boolean;
}

/** Первый запуск: человек сам решает, с чего начать */
export const WelcomeModal: React.FC<{ onDone: (c: WelcomeChoice) => void }> = ({ onDone }) => {
  const [name, setName] = useState('');
  const [wakeOn, setWakeOn] = useState(true);
  const [wake, setWake] = useState('08:00');
  const [template, setTemplate] = useState(false);
  const [starterTracks, setStarterTracks] = useState(false);

  const field =
    'w-full px-3 py-2 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-sm text-[var(--text-main)] outline-none focus:border-[var(--accent)]';
  const check = (label: string, value: boolean, set: (v: boolean) => void, hint?: string) => (
    <label className="flex items-start gap-2.5 text-sm cursor-pointer">
      <input type="checkbox" checked={value} onChange={(e) => set(e.target.checked)} className="mt-1" />
      <span>
        {label}
        {hint && <span className="block text-xs text-[var(--text-muted)]">{hint}</span>}
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onDone({ name: name.trim(), wake: wakeOn && !template ? wake : '', template, starterTracks });
        }}
        className="w-full max-w-md rounded-3xl bg-[var(--bg-card)] border border-[var(--border-card)] p-7 shadow-2xl space-y-5 text-[var(--text-main)]"
      >
        <div className="flex items-center gap-3">
          <RavenLogo className="w-9 h-9" />
          <div>
            <h2 className="text-lg font-semibold">Привет! Это Munin</h2>
            <p className="text-xs text-[var(--text-muted)]">Пара вопросов, и можно начинать</p>
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs text-[var(--text-muted)]">Как тебя зовут?</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Имя" className={field} />
        </label>

        {!template && (
          <div className="space-y-2">
            {check('Будить меня по будням', wakeOn, setWakeOn)}
            {wakeOn && (
              <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} required className={field} />
            )}
          </div>
        )}

        <div className="space-y-3 pt-1">
          {check('Готовые ветки обучения', starterTracks, setStarterTracks, 'Java и frontend по шагам, можно удалить потом')}
          {check('Начать с примера графика', template, setTemplate, 'Пары, учёба, спорт. Посмотреть, как всё работает, и поменять под себя')}
        </div>

        <p className="text-xs text-[var(--text-muted)]">
          Всё хранится только на этом устройстве, без регистрации.
          {window.munin?.saveBackup && ' Раз в день Munin сам сохраняет копию в «Документы/Munin».'}
        </p>

        <button
          type="submit"
          className="w-full py-2.5 rounded-full bg-[var(--accent)] text-[var(--accent-text)] text-sm font-semibold"
        >
          Начать
        </button>
      </form>
    </div>
  );
};
