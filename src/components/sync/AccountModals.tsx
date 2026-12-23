import React, { useCallback, useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { Sync } from '../../hooks/useSync';
import { SyncError } from '../../sync/api';
import { formatMoment } from '../../utils/dates';
import { isObj } from '../../utils/parse';
import { Button, IconButton } from '../ui/Button';
import { Field, inputClass } from '../ui/controls';
import { Modal } from '../ui/Modal';
import { toast } from '../ui/Toast';

interface Props {
  sync: Sync;
  onClose: () => void;
}

const reason = (e: unknown) => {
  if (e instanceof SyncError) return `${e.message}.`;
  console.error(e);
  return 'Не получилось. Попробуй ещё раз.';
};

interface Device {
  id: string;
  name: string;
  seen: number;
  current: boolean;
}

/** Где выполнен вход. Потерянный телефон можно отключить отсюда. */
export const DevicesModal: React.FC<Props> = ({ sync, onClose }) => {
  const [list, setList] = useState<Device[] | null>(null);
  const [error, setError] = useState('');
  const { call } = sync;

  const load = useCallback(async () => {
    setError('');
    try {
      const raw = await call('/devices', { method: 'GET' });
      setList((Array.isArray(raw) ? raw : []).filter((d): d is Device => isObj(d) && typeof d.id === 'string' && typeof d.name === 'string'));
    } catch (e) {
      setError(reason(e));
    }
  }, [call]);
  useEffect(() => void load(), [load]);

  const remove = async (device: Device) => {
    try {
      await call(`/devices/${device.id}`, { method: 'DELETE' });
      setList((all) => all?.filter((d) => d.id !== device.id) ?? null);
      toast(`${device.name}: вход закрыт`);
    } catch (e) {
      setError(reason(e));
    }
  };

  return (
    <Modal title="Устройства" onClose={onClose}>
      {!list && !error && <p role="status" className="text-sm text-muted">Загружаю…</p>}
      {list && (
        <ul className="space-y-2">
          {list.map((d) => (
            <li key={d.id} className="flex items-center gap-3 min-h-14 pl-4 pr-2 py-2 rounded-2xl bg-subtle">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] truncate">{d.name}</span>
                <span className="block text-sm text-muted">{d.current ? 'Это устройство' : `Последняя сверка: ${formatMoment(d.seen, new Date())}`}</span>
              </span>
              {!d.current && <IconButton label={`Отключить ${d.name}`} onClick={() => void remove(d)}><LogOut className="w-4.5 h-4.5" /></IconButton>}
            </li>
          ))}
        </ul>
      )}
      {error && (
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <p role="alert" className="flex-1 text-sm text-danger-text">{error}</p>
          <Button onClick={() => void load()}>Повторить</Button>
        </div>
      )}
    </Modal>
  );
};

/** Смена пароля или удаление аккаунта: и то и другое подтверждается текущим паролем */
export const PasswordModal: React.FC<Props & { mode: 'change' | 'delete' }> = ({ sync, mode, onClose }) => {
  const [password, setPassword] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const removing = mode === 'delete';

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      if (removing) {
        await sync.call('/account/delete', { body: { password } });
        await sync.disconnect(true);
        toast('Аккаунт удалён, данные остались на этом устройстве');
      } else {
        await sync.call('/password', { body: { password, next } });
        toast('Пароль изменён. На других устройствах нужно войти заново.');
      }
      onClose();
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={removing ? 'Удалить аккаунт' : 'Сменить пароль'} size="sm" onClose={onClose}
      subtitle={removing ? 'Данные сотрутся с сервера, другие устройства отключатся. На самих устройствах всё останется.' : 'Другие устройства попросят войти заново.'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant={removing ? 'danger' : 'primary'} type="submit" form="password-form" disabled={busy}>
            {removing ? 'Удалить' : 'Сменить'}
          </Button>
        </div>
      }>
      <form id="password-form" className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}>
        <Field label={removing ? 'Пароль' : 'Текущий пароль'}>
          <input type="password" data-autofocus value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" className={inputClass} />
        </Field>
        {!removing && (
          <Field label="Новый пароль" hint="Не короче 8 символов">
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} maxLength={200} autoComplete="new-password" className={inputClass} />
          </Field>
        )}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      </form>
    </Modal>
  );
};
