import React, { useState } from 'react';
import { Cloud, CloudOff, KeyRound, LogOut, MonitorSmartphone, RefreshCw, Trash2 } from 'lucide-react';
import { Sync } from '../../hooks/useSync';
import { count, formatMoment } from '../../utils/dates';
import { isAndroidApp } from '../../utils/nativeAlarm';
import { Button, IconButton } from '../ui/Button';
import { askConfirm } from '../ui/Dialog';
import { MenuButton } from '../ui/Menu';
import { DevicesModal, PasswordModal } from './AccountModals';
import { ConnectModal } from './ConnectModal';

function statusText({ phase, message, syncedAt, waiting }: Sync, now: Date): string {
  const changes = waiting ? count(waiting, 'правка ждёт', 'правки ждут', 'правок ждут') : '';
  switch (phase) {
    case 'off': return 'График и ветки будут одинаковыми на всех твоих устройствах';
    case 'login': return `Нужно войти заново${changes ? `, ${changes} отправки` : ''}`;
    case 'busy': return 'Сверяю…';
    case 'waking': return 'Сервер просыпается, это до минуты';
    case 'offline': return `${message}. ${changes ? `Пока всё сохранено здесь, ${changes} отправки` : 'Попробую ещё раз сам'}`;
    case 'refused': return message;
    case 'idle': return waiting ? 'Отправляю правки…' : syncedAt ? `Всё сохранено, сверка ${formatMoment(syncedAt, now)}` : 'Подключаюсь…';
  }
}

/** Строка в профиле: состояние синхронизации и действия с аккаунтом */
export const SyncCard: React.FC<{ sync: Sync; now: Date }> = ({ sync, now }) => {
  const [open, setOpen] = useState<'connect' | 'devices' | 'change' | 'delete' | null>(null);
  const close = () => setOpen(null);
  const { phase } = sync;
  const connected = phase !== 'off' && phase !== 'login';
  const busy = phase === 'busy' || phase === 'waking';
  const Icon = phase === 'off' || phase === 'login' || phase === 'offline' || phase === 'refused' ? CloudOff : Cloud;

  const signOut = async () => {
    const text = 'Данные останутся и здесь, и в облаке, но правки с этого устройства перестанут попадать на другие.';
    if (await askConfirm(text, 'Выйти')) await sync.disconnect();
  };

  return (
    <section aria-label="Синхронизация" className="card rounded-3xl p-5 sm:px-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      <Icon className={`w-6 h-6 shrink-0 ${connected && phase !== 'offline' && phase !== 'refused' ? 'text-accent' : 'text-muted'}`} aria-hidden />
      <div className="flex-1 min-w-40">
        <h2 className="text-[15px] font-medium truncate">Синхронизация{connected ? `: ${sync.login}` : ''}</h2>
        <p role="status" className="text-sm text-muted mt-0.5">{statusText(sync, now)}</p>
      </div>
      {connected ? (
        <div className="flex">
          <IconButton label="Сверить сейчас" onClick={sync.syncNow} disabled={busy}>
            <RefreshCw className={`w-4.5 h-4.5 ${busy ? 'motion-safe:animate-spin' : ''}`} />
          </IconButton>
          <MenuButton label="Аккаунт" items={[
            { label: 'Устройства', icon: <MonitorSmartphone className="w-4 h-4" />, onSelect: () => setOpen('devices') },
            { label: 'Сменить пароль', icon: <KeyRound className="w-4 h-4" />, onSelect: () => setOpen('change') },
            { label: 'Выйти', icon: <LogOut className="w-4 h-4" />, onSelect: () => void signOut() },
            { label: 'Удалить аккаунт', icon: <Trash2 className="w-4 h-4" />, onSelect: () => setOpen('delete'), danger: true },
          ]} />
        </div>
      ) : (
        <Button variant={phase === 'login' ? 'primary' : 'soft'} onClick={() => setOpen('connect')}>{phase === 'login' ? 'Войти' : 'Подключить'}</Button>
      )}
      {connected && isAndroidApp && (
        <p className="basis-full text-sm text-faint">Если сдвинуть подъём на компьютере, будильник здесь узнает об этом, когда откроешь Munin на телефоне.</p>
      )}

      {open === 'connect' && <ConnectModal sync={sync} onClose={close} />}
      {open === 'devices' && <DevicesModal sync={sync} onClose={close} />}
      {(open === 'change' || open === 'delete') && <PasswordModal sync={sync} mode={open} onClose={close} />}
    </section>
  );
};
