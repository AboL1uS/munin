import React, { useEffect, useRef, useState } from 'react';
import { CloudDownload, Combine } from 'lucide-react';
import { Sync } from '../../hooks/useSync';
import { normalizeServer, SyncError } from '../../sync/api';
import { JoinChoice, Summary } from '../../sync/engine';
import { count } from '../../utils/dates';
import { Button } from '../ui/Button';
import { Field, inputClass } from '../ui/controls';
import { Modal } from '../ui/Modal';

interface Props {
  sync: Sync;
  /** Вызывается, когда устройство подключилось */
  onConnected?: () => void;
  onClose: () => void;
}

const describe = ({ tracks, blocks }: Summary) =>
  `${count(tracks, 'ветка', 'ветки', 'веток')}, ${count(blocks, 'дело', 'дела', 'дел')}`;

/** Вход в аккаунт синхронизации или создание нового */
export const ConnectModal: React.FC<Props> = ({ sync, onConnected, onClose }) => {
  const again = sync.phase === 'login';
  const [isNew, setIsNew] = useState(false);
  const [server, setServer] = useState(sync.server.replace(/^https:\/\//, ''));
  const [login, setLogin] = useState(sync.login);
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Данные есть и здесь, и в облаке: ждём, что выберет человек */
  const [question, setQuestion] = useState<{ here: Summary; cloud: Summary; answer: (choice: JoinChoice | null) => void } | null>(null);

  // Окно закрыли, не дождавшись ответа: спрашивать уже некого, считаем, что человек передумал
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const submit = async () => {
    const address = normalizeServer(server);
    if (!address) return setError('Адрес сервера выглядит странно. Обычно он такой: munin-sync.onrender.com');
    setBusy(true);
    setError('');
    try {
      const connected = await sync.connect(
        { server: address, login, password, ...(isNew ? { invite: invite.trim() } : {}) },
        (here, cloud) => new Promise((resolve) => {
          if (open.current) setQuestion({ here, cloud, answer: resolve });
          else resolve(null);
        })
      );
      if (connected) {
        onConnected?.();
        onClose();
      }
    } catch (e) {
      if (!(e instanceof SyncError)) console.error(e);
      setError(e instanceof SyncError
        ? e.kind === 'offline' ? `${e.message}. Проверь адрес и интернет. Если сервер спал, попробуй ещё раз через минуту.` : e.message
        : 'Не получилось подключиться. Попробуй ещё раз.');
    } finally {
      setBusy(false);
      setQuestion(null);
    }
  };

  if (question) {
    const option = (choice: JoinChoice, icon: React.ReactNode, title: string, text: string) => (
      <button type="button" onClick={() => question.answer(choice)}
        className="w-full flex items-start gap-4 p-4 rounded-2xl bg-subtle border border-line hover:border-line-strong text-left transition-colors">
        <span className="mt-0.5 text-accent">{icon}</span>
        <span>
          <span className="block text-[15px] font-medium">{title}</span>
          <span className="block text-sm text-muted mt-0.5">{text}</span>
        </span>
      </button>
    );
    return (
      <Modal title="Данные есть и здесь, и в облаке" onClose={() => question.answer(null)}
        subtitle={`Здесь: ${describe(question.here)}. В облаке: ${describe(question.cloud)}. Копия того, что здесь, сохранится.`}>
        <div className="space-y-2">
          {option('merge', <Combine className="w-5 h-5" />, 'Объединить', 'В облако добавится то, чего там не было. Если записи совпали, останется вариант из облака.')}
          {option('cloud', <CloudDownload className="w-5 h-5" />, 'Взять из облака', 'Данные на этом устройстве заменятся.')}
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={again ? 'Войди заново' : 'Синхронизация'} onClose={onClose}
      subtitle="График, ветки, профиль и минуты фокуса станут общими. Вид и звук будильника у каждого устройства свои."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant="primary" type="submit" form="sync-form" disabled={busy}>
            {busy ? 'Подключаюсь…' : isNew ? 'Создать аккаунт' : 'Войти'}
          </Button>
        </div>
      }>
      <form id="sync-form" className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}>
        {!again && (
          <div role="radiogroup" aria-label="Аккаунт" className="grid grid-cols-2 gap-1 p-1 rounded-full bg-subtle">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" role="radio" aria-checked={isNew === value} onClick={() => setIsNew(value)}
                className={`min-h-10 rounded-full text-sm transition-colors ${isNew === value ? 'bg-accent text-on-accent font-semibold' : 'text-muted hover:text-fg'}`}>
                {value ? 'Новый аккаунт' : 'Уже есть аккаунт'}
              </button>
            ))}
          </div>
        )}
        <Field label="Адрес сервера">
          <input value={server} onChange={(e) => setServer(e.target.value)} required inputMode="url" autoCapitalize="none" autoCorrect="off"
            spellCheck={false} placeholder="munin-sync.onrender.com" className={inputClass} data-autofocus={!again || undefined} />
        </Field>
        <Field label="Логин">
          <input value={login} onChange={(e) => setLogin(e.target.value)} required minLength={3} maxLength={40} autoComplete="username"
            autoCapitalize="none" autoCorrect="off" spellCheck={false} className={inputClass} />
        </Field>
        <Field label="Пароль" hint={isNew ? 'Не короче 8 символов' : undefined}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} maxLength={200}
            autoComplete={isNew ? 'new-password' : 'current-password'} className={inputClass} data-autofocus={again || undefined} />
        </Field>
        {isNew && (
          <Field label="Код приглашения" hint="Его задаёт хозяин сервера в настройках: INVITE_CODE">
            <input value={invite} onChange={(e) => setInvite(e.target.value)} required autoComplete="off" autoCapitalize="none" autoCorrect="off"
              spellCheck={false} className={inputClass} />
          </Field>
        )}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
        {busy && <p role="status" className="text-sm text-muted">Если сервер спал, он просыпается до минуты.</p>}
      </form>
    </Modal>
  );
};
