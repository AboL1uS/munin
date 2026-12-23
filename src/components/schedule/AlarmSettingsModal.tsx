import React, { useEffect, useRef, useState } from 'react';
import { BellRing, Music, Play, Square, Upload } from 'lucide-react';
import { AlarmSettings, AlarmSound, playAlarm, saveCustomSound, SOUND_NAMES } from '../../utils/alarm';
import { clockOf } from '../../utils/dates';
import { Button } from '../ui/Button';
import { Switch } from '../ui/controls';
import { showMessage } from '../ui/Dialog';
import { Modal } from '../ui/Modal';
import { AndroidStatus, isAndroidApp, MuninAlarm, soundUriOf } from '../../utils/nativeAlarm';

interface Props {
  settings: AlarmSettings;
  nextAt: Date | null;
  onChange: (next: AlarmSettings) => void;
  onClose: () => void;
}

export const AlarmSettingsModal: React.FC<Props> = ({ settings, nextAt, onChange, onClose }) => {
  const [playing, setPlaying] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void window.munin?.getAutostart().then(setAutostart);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let stop: () => void;
    if (isAndroidApp) {
      // На телефоне проверяем тем же звуком и потоком, что и настоящий звонок
      void MuninAlarm.preview({ sound: settings.sound, uri: soundUriOf(settings), volume: settings.volume });
      stop = () => void MuninAlarm.stopPreview();
    } else {
      stop = playAlarm(settings, false);
    }
    const timer = setTimeout(() => setPlaying(false), 10000);
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [playing, settings]);

  // --- Android: разрешения телефона ---
  const [phone, setPhone] = useState<AndroidStatus | null>(null);
  const [testAt, setTestAt] = useState<number | null>(null);
  useEffect(() => {
    if (!isAndroidApp) return;
    const load = () => void MuninAlarm.status().then(setPhone);
    // Вернулись из настроек телефона: обновить галочки
    const onVisible = () => document.visibilityState === 'visible' && load();
    load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const pickNative = async (kind: 'custom' | 'system') => {
    try {
      const { uri, name } = kind === 'custom'
        ? await MuninAlarm.pickFile()
        : await MuninAlarm.pickSystemSound({ uri: settings.systemUri });
      onChange(kind === 'custom'
        ? { ...settings, sound: 'custom', customName: name, customUri: uri }
        : { ...settings, sound: 'system', systemName: name, systemUri: uri });
      setPlaying(true);
    } catch {
      // Передумали выбирать
    }
  };

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && !file.type.startsWith('audio/')) {
      void showMessage('Это не звук. Подойдёт MP3, WAV, OGG или M4A.');
      return;
    }
    try {
      await saveCustomSound(file);
      onChange({ ...settings, sound: 'custom', customName: file.name });
      setPlaying(true);
    } catch {
      void showMessage('Не получилось сохранить файл.');
    }
  };

  const option = (id: AlarmSound, name: string) => (
    <label key={id} className={`flex items-center gap-3 min-h-11 px-3.5 rounded-xl border cursor-pointer text-[15px] transition-colors ${
      settings.sound === id ? 'border-accent bg-subtle font-medium' : 'border-line hover:bg-subtle'
    }`}>
      <input type="radio" name="alarm-sound" className="accent-(--accent)" checked={settings.sound === id}
        onChange={() => { onChange({ ...settings, sound: id }); setPlaying(true); }} />
      <span className="truncate">{name}</span>
    </label>
  );
  const pick = 'flex items-center gap-2 min-h-11 px-3.5 rounded-xl border border-dashed border-line-strong text-[15px] text-muted hover:text-fg hover:bg-subtle transition-colors';

  /** Чего не хватает на телефоне, чтобы будильник точно прозвенел */
  const fix = (missing: boolean, text: string, action: string, run: () => void) =>
    missing && (
      <div className="flex items-center gap-3 pl-4 pr-2 py-2 rounded-2xl bg-subtle">
        <span className="flex-1 text-sm">{text}</span>
        <Button variant="primary" onClick={run}>{action}</Button>
      </div>
    );
  const openSettings = (which: Parameters<typeof MuninAlarm.openSettings>[0]['which']) =>
    void MuninAlarm.openSettings({ which }).catch(() => void showMessage('Настройки телефона не открылись.'));

  const subtitle = !settings.enabled ? 'Выключен'
    : nextAt ? `Следующий: ${nextAt.toLocaleString('ru-RU', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`
      : 'Ни у одного дела нет звонка. Включи «Звонить как будильник» в нужном деле.';

  return (
    <Modal title="Будильник" subtitle={subtitle} onClose={onClose}>
      <div className="space-y-5">
        <Switch label="Включён" checked={settings.enabled} onChange={(enabled) => onChange({ ...settings, enabled })} />

        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Звук">
          {(Object.keys(SOUND_NAMES) as (keyof typeof SOUND_NAMES)[]).map((id) => option(id, SOUND_NAMES[id]))}
          {settings.systemName && isAndroidApp && option('system', settings.systemName)}
          {settings.customName && (!isAndroidApp || settings.customUri) && option('custom', settings.customName)}
          {isAndroidApp && (
            <button type="button" onClick={() => void pickNative('system')} className={pick}><Music className="w-4 h-4" /> Мелодия телефона</button>
          )}
          <button type="button" onClick={() => (isAndroidApp ? void pickNative('custom') : fileRef.current?.click())} className={pick}>
            <Upload className="w-4 h-4" /> Свой файл
          </button>
          <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(e) => void pickFile(e)} />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <label className="flex-1 basis-56 flex items-center gap-3 min-h-10 text-[15px]">
            Громкость
            <input type="range" min={10} max={100} step={5} value={settings.volume} className="flex-1 min-w-0"
              aria-valuetext={`${settings.volume}%`} onChange={(e) => onChange({ ...settings, volume: Number(e.target.value) })} />
          </label>
          <Button onClick={() => setPlaying(!playing)}>
            {playing ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            {playing ? 'Стоп' : 'Послушать'}
          </Button>
        </div>

        {window.munin && (
          <div className="pt-3 border-t border-line">
            <Switch label="Работать в трее после закрытия окна" checked={settings.background} onChange={(background) => onChange({ ...settings, background })} />
            <Switch label="Не давать ноутбуку уснуть перед звонком" checked={settings.keepAwake} onChange={(keepAwake) => onChange({ ...settings, keepAwake })} />
            <Switch label="Запускать вместе с компьютером" checked={autostart} onChange={(on) => void window.munin?.setAutostart(on).then(setAutostart)} />
          </div>
        )}
        {isAndroidApp && <Switch label="Вибрация" checked={settings.vibrate ?? true} onChange={(vibrate) => onChange({ ...settings, vibrate })} />}

        {isAndroidApp && phone && (
          <div className="space-y-2 pt-4 border-t border-line">
            {fix(!phone.notifications, 'Уведомления выключены: окно звонка не покажется', 'Включить',
              () => void MuninAlarm.requestNotifications().then((st) => {
                setPhone(st);
                if (!st.notifications) openSettings('notifications');
              }))}
            {fix(!phone.exactAlarms, 'Нет разрешения на точный будильник', 'Разрешить', () => openSettings('exactAlarms'))}
            {fix(!phone.fullScreen, 'Нельзя показывать окно поверх блокировки', 'Разрешить', () => openSettings('fullScreen'))}
            {fix(!phone.battery, 'Экономия батареи может усыпить Munin', 'Снять', () => openSettings('battery'))}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={() => void MuninAlarm.test({ seconds: 60 }).then(() => setTestAt(Date.now() + 60000))}>
                <BellRing className="w-4 h-4" /> Проверка через минуту
              </Button>
              <Button onClick={() => openSettings('app')}>Настройки приложения</Button>
            </div>
            {testAt && <p role="status" className="text-sm text-muted">Позвонит в {clockOf(new Date(testAt))}. Закрой Munin и заблокируй экран.</p>}
          </div>
        )}

        <p className="text-sm text-muted leading-relaxed">
          {isAndroidApp
            ? `Звонит, даже если Munin закрыт и экран заблокирован. В «Не беспокоить» должны быть разрешены будильники.${
                phone && /vivo|iqoo/i.test(phone.maker)
                  ? ' На vivo открой «Настройки приложения» и разреши автозапуск, работу в фоне и показ поверх других окон и на экране блокировки.'
                  : ''
              } Пока будильник не проверен несколько утр подряд, не выключай обычный.`
            : 'Звонит, только если ноутбук включён, крышка открыта, а звук не выключен и не уходит в наушники. Оставляй его на зарядке.'}
        </p>
      </div>
    </Modal>
  );
};
