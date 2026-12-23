import React, { useEffect, useRef, useState } from 'react';
import { Camera, Pencil, Trash2 } from 'lucide-react';
import { Sync } from '../../hooks/useSync';
import { DayCounts, LearningTrack, UserProfile } from '../../types';
import { resizeAvatar } from '../../utils/image';
import { isAndroidApp } from '../../utils/nativeAlarm';
import { DEFAULT_PROFILE } from '../../utils/parse';
import { ScheduleState } from '../../utils/schedule';
import { SyncCard } from '../sync/SyncCard';
import { Button } from '../ui/Button';
import { Field, inputClass } from '../ui/controls';
import { showMessage } from '../ui/Dialog';
import { MenuButton } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { ResultsPanel } from './ResultsPanel';

interface Props {
  profile: UserProfile;
  tracks: LearningTrack[];
  schedule: ScheduleState;
  focus: DayCounts;
  now: Date;
  sync: Sync;
  onUpdateProfile: (updated: Partial<UserProfile>) => void;
  onOpenDay: (dateKey: string) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  onReset: () => void;
}

const EditProfile: React.FC<{ profile: UserProfile; onSave: (p: Partial<UserProfile>) => void; onClose: () => void }> = ({ profile, onSave, onClose }) => {
  const [name, setName] = useState(profile.name);
  const [role, setRole] = useState(profile.role);
  return (
    <Modal title="Профиль" size="sm" onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant="primary" type="submit" form="profile-form">Сохранить</Button>
        </div>
      }>
      <form id="profile-form" className="space-y-5" onSubmit={(e) => {
        e.preventDefault();
        onSave({ name: name.trim() || DEFAULT_PROFILE.name, role: role.trim() });
        onClose();
      }}>
        <Field label="Имя"><input autoFocus className={inputClass} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Чем занимаешься" hint="Необязательно"><input className={inputClass} value={role} maxLength={60} onChange={(e) => setRole(e.target.value)} /></Field>
      </form>
    </Modal>
  );
};

export const ProfileView: React.FC<Props> = ({
  profile, tracks, schedule, focus, now, sync, onUpdateProfile, onOpenDay, onExport, onImport, onReset,
}) => {
  const [editing, setEditing] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const [dataDir, setDataDir] = useState<string | null>(null);

  useEffect(() => {
    void window.munin?.getDataDir().then(setDataDir);
  }, []);

  const chooseDir = async () => {
    const res = await window.munin?.chooseDataDir();
    if (!res) return;
    if ('error' in res) {
      void showMessage(res.error);
      return;
    }
    setDataDir(res.dir);
    void showMessage(`Готово: копии и plan.json теперь в папке ${res.dir}. Старые копии остались в прежней папке.`);
  };

  /** Берёт выбранный файл и сбрасывает поле: иначе тот же файл второй раз не выбрать */
  const takeFile = (use: (file: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) use(file);
  };
  const setPhoto = async (file: File) => {
    try {
      onUpdateProfile({ avatar: await resizeAvatar(file) });
    } catch (e) {
      console.error(e);
      void showMessage('Это фото не открылось. Попробуй JPG, PNG или WebP.');
    }
  };

  const link = 'min-h-10 underline underline-offset-4 hover:text-fg transition-colors';

  return (
    <div className="space-y-5 max-w-4xl w-full mx-auto">
      <div className="flex items-center gap-4 on-wallpaper">
        <button type="button" onClick={() => photoInput.current?.click()} aria-label={profile.avatar ? 'Сменить фото' : 'Добавить фото'}
          className="card group relative shrink-0 w-18 h-18 rounded-full overflow-hidden flex items-center justify-center">
          {profile.avatar
            ? <img src={profile.avatar} alt="" className="w-full h-full object-cover" />
            : <span className="text-2xl font-semibold text-muted">{[...profile.name][0]?.toUpperCase()}</span>}
          <span className="absolute inset-0 flex items-center justify-center bg-black/60 text-white opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity">
            <Camera className="w-5 h-5" aria-hidden />
          </span>
        </button>
        <input ref={photoInput} type="file" accept="image/*" className="hidden" onChange={takeFile((f) => void setPhoto(f))} />
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight truncate">{profile.name}</h1>
          {profile.role && <p className="text-[15px] text-muted mt-0.5 truncate">{profile.role}</p>}
        </div>
        <MenuButton
          label="Изменить профиль"
          items={[
            { label: 'Изменить имя', icon: <Pencil className="w-4 h-4" />, onSelect: () => setEditing(true) },
            { label: profile.avatar ? 'Сменить фото' : 'Добавить фото', icon: <Camera className="w-4 h-4" />, onSelect: () => photoInput.current?.click() },
            ...(profile.avatar ? [{ label: 'Убрать фото', icon: <Trash2 className="w-4 h-4" />, onSelect: () => onUpdateProfile({ avatar: null }), danger: true }] : []),
          ]}
        />
      </div>

      <ResultsPanel schedule={schedule} tracks={tracks} focus={focus} now={now} onOpenDay={onOpenDay} />

      <SyncCard sync={sync} now={now} />

      <footer className="px-2 text-sm text-muted on-wallpaper">
        <p className="[overflow-wrap:anywhere]">
          Munin {__APP_VERSION__}
          {dataDir ? `. Копии и plan.json: ${dataDir}` : isAndroidApp ? '. Копия сохраняется раз в день в «Документы/Munin»' : ''}
        </p>
        <div className="flex flex-wrap gap-x-5 mt-1">
          <button type="button" className={link} onClick={onExport}>{isAndroidApp ? 'Отправить копию' : 'Сохранить копию'}</button>
          <button type="button" className={link} onClick={() => importInput.current?.click()}>Восстановить из файла</button>
          <input ref={importInput} type="file" accept=".json,application/json" className="hidden" onChange={takeFile(onImport)} />
          {window.munin && (
            <>
              <button type="button" className={link} onClick={() => window.munin?.openBackups()}>Открыть папку</button>
              <button type="button" className={link} onClick={() => void chooseDir()}>Сменить папку</button>
            </>
          )}
          <button type="button" className={`${link} hover:!text-danger-text`} onClick={onReset}>Сбросить всё</button>
        </div>
      </footer>

      {editing && <EditProfile profile={profile} onSave={onUpdateProfile} onClose={() => setEditing(false)} />}
    </div>
  );
};
