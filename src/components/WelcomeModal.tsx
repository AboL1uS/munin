import React, { useRef, useState } from 'react';
import { RavenLogo } from './RavenLogo';
import { Button } from './ui/Button';
import { Field, inputClass, Switch } from './ui/controls';
import { useFocusTrap } from './ui/Modal';
import { isAndroidApp } from '../utils/nativeAlarm';

export interface WelcomeChoice {
  name: string;
  /** Время подъёма в будни, пусто = без будильника */
  wake: string;
  /** Начать с примера графика */
  template: boolean;
  /** Добавить готовые ветки обучения */
  starterTracks: boolean;
}

interface Props {
  onDone: (c: WelcomeChoice) => void;
  /** Уже пользовался Munin на другом устройстве */
  onRestore: (file: File) => void;
}

/** Первый запуск: человек сам решает, с чего начать */
export const WelcomeModal: React.FC<Props> = ({ onDone, onRestore }) => {
  const [name, setName] = useState('');
  const [wakeOn, setWakeOn] = useState(true);
  const [wake, setWake] = useState('08:00');
  const [template, setTemplate] = useState(false);
  const [starterTracks, setStarterTracks] = useState(false);
  const panel = useRef<HTMLFormElement>(null);
  const file = useRef<HTMLInputElement>(null);
  useFocusTrap(panel);

  return (
    <div className="overlay fixed inset-0 z-[60] flex items-center justify-center p-4">
      <form
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-title"
        onSubmit={(e) => {
          e.preventDefault();
          onDone({ name: name.trim(), wake: wakeOn && !template ? wake : '', template, starterTracks });
        }}
        className="panel pop w-full max-w-md max-h-full overflow-y-auto rounded-3xl p-6 sm:p-8 space-y-6"
      >
        <div className="flex items-center gap-4">
          <RavenLogo className="w-11 h-11" />
          <div>
            <h2 id="welcome-title" className="text-xl font-semibold">Привет! Это Munin</h2>
            <p className="text-sm text-muted mt-0.5">График дел, учёба по шагам и будильник</p>
          </div>
        </div>

        <Field label="Как тебя зовут?">
          <input data-autofocus={!isAndroidApp || undefined} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Имя" className={inputClass} />
        </Field>

        <div className="space-y-2">
          {!template && (
            <>
              <Switch label="Будить меня по будням" checked={wakeOn} onChange={setWakeOn} />
              {wakeOn && <input type="time" aria-label="Время подъёма" value={wake} onChange={(e) => setWake(e.target.value)} required className={inputClass} />}
            </>
          )}
          <Switch label="Пример графика" hint="Пары, учёба и спорт, чтобы посмотреть и поменять под себя" checked={template} onChange={setTemplate} />
          <Switch label="Готовые ветки обучения" hint="Java и frontend по шагам" checked={starterTracks} onChange={setStarterTracks} />
        </div>

        <div className="space-y-1">
          <Button type="submit" variant="primary" className="w-full min-h-12 !text-base">Начать</Button>
          <Button variant="ghost" className="w-full" onClick={() => file.current?.click()}>У меня есть копия с другого устройства</Button>
          <input ref={file} type="file" accept=".json,application/json" className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0];
              e.target.value = '';
              if (picked) onRestore(picked);
            }} />
        </div>
      </form>
    </div>
  );
};
